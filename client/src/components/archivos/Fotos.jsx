import { useRef, useState } from 'react';
import { Camera, ImagePlus, Trash2, X, FileText } from 'lucide-react';
import { api } from '../../lib/api';
import { subirArchivo, urlArchivo } from '../../lib/archivos';
import { useToast } from '../../context/ToastContext';
import { useConfirm } from '../../context/ConfirmContext';
import { Spinner } from '../ui';

/**
 * Galería de fotos de una entidad con subida desde la cámara del celular.
 * Si no hay entidadId todavía (alta), trabaja en modo "pendiente" con onPendientes.
 */
export default function Fotos({ fotos = [], entidad, entidadId, onCambio, editable = true, pendientes, onPendientes }) {
  const [subiendo, setSubiendo] = useState(0);
  const [visor, setVisor] = useState(null);
  const inputCamara = useRef(null);
  const inputGaleria = useRef(null);
  const toast = useToast();
  const confirmar = useConfirm();
  const modoPendiente = !entidadId;

  const elegir = async (files) => {
    const lista = [...files];
    if (!lista.length) return;
    if (modoPendiente) {
      onPendientes?.([...(pendientes || []), ...lista.map((f) => ({ file: f, url: URL.createObjectURL(f) }))]);
      return;
    }
    setSubiendo(lista.length);
    for (const f of lista) {
      try {
        await subirArchivo(f, { entidad, entidad_id: entidadId, categoria: 'foto' });
      } catch (e) {
        toast.error(`${f.name}: ${e.message}`);
      }
      setSubiendo((n) => n - 1);
    }
    onCambio?.();
  };

  const eliminar = async (id) => {
    if (!(await confirmar({ titulo: 'Eliminar foto', texto: 'La foto se borra definitivamente.', boton: 'Eliminar', peligro: true }))) return;
    try {
      await api.del(`/archivos/${id}`);
      onCambio?.();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const items = modoPendiente
    ? (pendientes || []).map((p, i) => ({ key: `p${i}`, url: p.url, pendiente: i }))
    : fotos.map((f) => ({ key: f.id, id: f.id, url: urlArchivo(f.id), pdf: f.mime === 'application/pdf', nombre: f.nombre_original }));

  return (
    <div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {items.map((it) => (
          <div key={it.key} className="group relative aspect-square overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800">
            {it.pdf ? (
              <a href={it.url} target="_blank" rel="noreferrer" className="flex h-full flex-col items-center justify-center gap-1 p-2 text-center text-xs text-slate-500">
                <FileText className="h-8 w-8" />
                <span className="line-clamp-2">{it.nombre}</span>
              </a>
            ) : (
              <button type="button" onClick={() => setVisor(it.url)} className="h-full w-full">
                <img src={it.url} alt="" loading="lazy" className="h-full w-full object-cover" />
              </button>
            )}
            {editable && (
              <button
                type="button"
                onClick={() =>
                  it.pendiente != null ? onPendientes(pendientes.filter((_, i) => i !== it.pendiente)) : eliminar(it.id)
                }
                className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-lg bg-black/55 text-white opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100"
                aria-label="Eliminar"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        ))}
        {Array.from({ length: subiendo }).map((_, i) => (
          <div key={`s${i}`} className="flex aspect-square items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800">
            <Spinner />
          </div>
        ))}
        {editable && (
          <>
            <button
              type="button"
              onClick={() => inputCamara.current.click()}
              className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 text-xs font-medium text-slate-500 hover:border-brand-400 hover:text-brand-600 dark:border-slate-700"
            >
              <Camera className="h-7 w-7" /> Sacar foto
            </button>
            <button
              type="button"
              onClick={() => inputGaleria.current.click()}
              className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 text-xs font-medium text-slate-500 hover:border-brand-400 hover:text-brand-600 dark:border-slate-700"
            >
              <ImagePlus className="h-7 w-7" /> Galería
            </button>
          </>
        )}
      </div>
      {!items.length && !editable && <p className="text-sm text-slate-500">Sin fotos.</p>}

      <input ref={inputCamara} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => (elegir(e.target.files), (e.target.value = ''))} />
      <input ref={inputGaleria} type="file" accept="image/*" multiple className="hidden" onChange={(e) => (elegir(e.target.files), (e.target.value = ''))} />

      {visor && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 p-4" onClick={() => setVisor(null)}>
          <button className="absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white" aria-label="Cerrar">
            <X className="h-6 w-6" />
          </button>
          <img src={visor} alt="" className="max-h-full max-w-full rounded-lg object-contain" />
        </div>
      )}
    </div>
  );
}
