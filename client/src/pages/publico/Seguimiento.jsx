import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Circle, ClipboardList, Image, FileText, RefreshCw } from 'lucide-react';
import { api } from '../../lib/api';
import { ESTADOS_PRESUPUESTO } from '../../lib/etiquetas';
import { Badge, PantallaCarga } from '../../components/ui';
import { cx, dinero, fecha } from '../../lib/format';
import { Encabezado } from './PresupuestoPublico';

/** Seguimiento público de una orden (link con token, sin login) */
export default function Seguimiento() {
  const { token } = useParams();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [foto, setFoto] = useState(null);

  const cargar = () =>
    api
      .get(`/publico/seguimiento/${token}`)
      .then(setD)
      .catch((e) => setError(e.message));
  useEffect(() => {
    cargar();
    // Se actualiza solo cada 2 minutos
    const t = setInterval(cargar, 120000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  if (error)
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center">
        <div>
          <ClipboardList className="mx-auto h-12 w-12 text-slate-300" />
          <p className="mt-3 font-semibold">{error}</p>
        </div>
      </div>
    );
  if (!d) return <PantallaCarga />;
  const o = d.orden;
  const actual = d.pasos.findIndex((p) => p.codigo === o.estado_codigo);
  const cancelada = o.estado_codigo === 'cancelado';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <Encabezado taller={d.taller} />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-6">
        <div className="card p-5">
          <p className="text-sm text-slate-500">Hola {o.cliente}, este es el estado de tu vehículo</p>
          <h1 className="mt-1 text-2xl font-bold">
            {o.vehiculo} {o.dominio && <span className="font-mono text-slate-500">· {o.dominio}</span>}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Badge tono={o.estado_color}>{o.estado}</Badge>
            <span className="text-sm text-slate-500">Orden #{o.numero} · ingresó el {fecha(o.fecha_ingreso)}</span>
          </div>
          {o.fecha_prometida && !o.fecha_entrega && !cancelada && <p className="mt-2 text-sm">Fecha estimada de entrega: <b>{fecha(o.fecha_prometida, true)}</b></p>}
          {o.estado_codigo === 'listo' && (
            <p className="mt-3 rounded-xl bg-emerald-50 px-4 py-3 font-medium text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">¡Tu vehículo está listo! Podés pasar a retirarlo.</p>
          )}
        </div>

        {!cancelada && (
          <div className="card p-5">
            <h2 className="mb-4 font-semibold">Avance</h2>
            <ol className="space-y-0">
              {d.pasos.map((p, i) => {
                const hecho = i <= actual;
                return (
                  <li key={p.codigo} className="relative flex gap-3 pb-5 last:pb-0">
                    {i < d.pasos.length - 1 && <span className={cx('absolute left-[11px] top-6 h-full w-0.5', i < actual ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-800')} />}
                    {hecho ? <CheckCircle2 className="relative h-6 w-6 shrink-0 text-emerald-500" /> : <Circle className="relative h-6 w-6 shrink-0 text-slate-300 dark:text-slate-700" />}
                    <div>
                      <p className={cx('font-medium', i === actual ? 'text-slate-900 dark:text-white' : hecho ? 'text-slate-600 dark:text-slate-300' : 'text-slate-400')}>{p.nombre}</p>
                      {p.fecha && hecho && <p className="text-xs text-slate-500">{fecha(p.fecha, true)}</p>}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        )}

        {o.problema_reportado && (
          <div className="card p-5">
            <h2 className="mb-1 font-semibold">Lo que nos contaste</h2>
            <p className="whitespace-pre-line text-sm text-slate-600 dark:text-slate-300">{o.problema_reportado}</p>
          </div>
        )}

        {d.presupuestos.length > 0 && (
          <div className="card p-5">
            <h2 className="mb-3 flex items-center gap-2 font-semibold">
              <FileText className="h-5 w-5 text-brand-600" /> Presupuestos
            </h2>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {d.presupuestos.map((p) => (
                <li key={`${p.numero}-${p.version}`}>
                  <a href={`/p/${p.token}`} className="flex items-center gap-3 py-3">
                    <span className="flex-1 font-medium">
                      Presupuesto #{p.numero}
                      {p.version > 1 && ` v${p.version}`}
                    </span>
                    <Badge tono={ESTADOS_PRESUPUESTO[p.estado]?.tono}>{p.estado === 'enviado' ? 'Esperando tu respuesta' : ESTADOS_PRESUPUESTO[p.estado]?.nombre}</Badge>
                    <span className="font-semibold tabular-nums">{dinero(p.total)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        {d.fotos.length > 0 && (
          <div className="card p-5">
            <h2 className="mb-3 flex items-center gap-2 font-semibold">
              <Image className="h-5 w-5 text-brand-600" /> Fotos
            </h2>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {d.fotos.map((f) => (
                <button key={f.id} onClick={() => setFoto(f.id)} className="aspect-square overflow-hidden rounded-xl bg-slate-100 dark:bg-slate-800">
                  <img src={`/api/publico/seguimiento/${token}/fotos/${f.id}`} alt={f.origen === 'recepcion' ? 'Foto de la recepción' : 'Foto del trabajo'} className="h-full w-full object-cover" loading="lazy" />
                </button>
              ))}
            </div>
          </div>
        )}

        {o.recomendaciones && (
          <div className="card p-5">
            <h2 className="mb-1 font-semibold">Recomendaciones del taller</h2>
            <p className="whitespace-pre-line text-sm text-slate-600 dark:text-slate-300">{o.recomendaciones}</p>
          </div>
        )}

        <button className="btn-ghost mx-auto flex" onClick={cargar}>
          <RefreshCw className="h-4 w-4" /> Actualizar
        </button>
      </main>

      {foto && (
        <button className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4" onClick={() => setFoto(null)} aria-label="Cerrar foto">
          <img src={`/api/publico/seguimiento/${token}/fotos/${foto}`} alt="" className="max-h-full max-w-full rounded-lg" />
        </button>
      )}
    </div>
  );
}
