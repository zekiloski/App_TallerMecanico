import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2, Play, Pause, Timer, Save, FileDown, PenLine, Check } from 'lucide-react';
import { api } from '../../lib/api';
import { subirArchivo, dataUrlAFile, urlArchivo } from '../../lib/archivos';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useConfirm } from '../../context/ConfirmContext';
import { useCatalogos } from '../../context/CatalogosContext';
import { ESTADOS_SINIESTRO, PRIORIDADES, TIPOS_ORDEN } from '../../lib/etiquetas';
import { Badge, Campo, Modal, Spinner, Vacio } from '../../components/ui';
import { Dato, Panel } from '../../components/ui/extra';
import RecepcionForm from '../../components/recepcion/RecepcionForm';
import DiagramaDanos from '../../components/recepcion/DiagramaDanos';
import FirmaCanvas from '../../components/recepcion/FirmaCanvas';
import { cx, dinero, fecha, horas, km } from '../../lib/format';

const duracion = (min) => {
  const m = Math.max(0, Math.round(min || 0));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`;
};

// =============================================================== cambio de estado
export function ModalEstado({ orden, inicial = null, onCerrar, onGuardado }) {
  const { catalogos } = useCatalogos();
  const toast = useToast();
  const [estadoId, setEstadoId] = useState(inicial);
  const [nota, setNota] = useState('');
  const [egreso, setEgreso] = useState({ km_egreso: '', horas_egreso: '' });
  const [guardando, setGuardando] = useState(false);
  const elegido = catalogos?.estados.find((e) => e.id === estadoId);

  const guardar = async () => {
    setGuardando(true);
    try {
      onGuardado(await api.post(`/ordenes/${orden.id}/estado`, { estado_id: estadoId, nota, ...(elegido?.codigo === 'entregado' ? egreso : {}) }));
      toast.ok(`Orden pasada a "${elegido.nombre}"`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo="Cambiar estado"
      pie={
        <>
          <button className="btn-secondary" onClick={onCerrar}>Cancelar</button>
          <button className={elegido?.codigo === 'cancelado' ? 'btn-danger' : 'btn-primary'} onClick={guardar} disabled={!estadoId || guardando}>
            {guardando && <Spinner className="h-4 w-4 text-white" />} Confirmar
          </button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {catalogos?.estados
          .filter((e) => e.id !== orden.estado_id)
          .map((e) => (
            <button
              key={e.id}
              onClick={() => setEstadoId(e.id)}
              className={cx(
                'flex min-h-[48px] items-center gap-3 rounded-xl border px-4 text-left text-sm font-medium transition',
                estadoId === e.id ? 'border-brand-500 ring-1 ring-brand-500' : 'border-slate-200 dark:border-slate-700'
              )}
            >
              <Badge tono={e.color}>{e.orden}</Badge>
              {e.nombre}
            </button>
          ))}
      </div>
      {elegido?.codigo === 'entregado' && (
        <div className="mt-4 grid grid-cols-2 gap-4 rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
          {orden.vehiculo.usa_km ? (
            <Campo label="Km de egreso" type="number" inputMode="numeric" value={egreso.km_egreso} onChange={(e) => setEgreso({ ...egreso, km_egreso: e.target.value })} placeholder={orden.km_ingreso ?? ''} />
          ) : null}
          {orden.vehiculo.usa_horas ? (
            <Campo label="Horas de egreso" type="number" inputMode="decimal" value={egreso.horas_egreso} onChange={(e) => setEgreso({ ...egreso, horas_egreso: e.target.value })} placeholder={orden.horas_ingreso ?? ''} />
          ) : null}
        </div>
      )}
      {elegido?.codigo === 'cancelado' && (
        <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">
          Al cancelar, los repuestos cargados vuelven al stock y la orden no se puede reabrir.
        </p>
      )}
      <Campo label="Nota (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} className="mt-4" placeholder="Ej: falta la bomba, llega el jueves" />
    </Modal>
  );
}

// =============================================================== cronómetro del mecánico
export function Cronometro({ orden, onCambio }) {
  const { usuario, puede } = useAuth();
  const toast = useToast();
  const [ahora, setAhora] = useState(Date.now());
  const [cargando, setCargando] = useState(false);
  const mio = orden.tiempos.find((t) => t.mecanico_id === usuario.id && !t.fin);
  const cerrados = orden.tiempos.filter((t) => t.mecanico_id === usuario.id && t.fin).reduce((s, t) => s + (t.minutos || 0), 0);

  useEffect(() => {
    if (!mio) return;
    const t = setInterval(() => setAhora(Date.now()), 15000);
    return () => clearInterval(t);
  }, [mio]);

  if (!puede('ordenes.tiempos') || orden.es_final) return null;

  const accion = async () => {
    setCargando(true);
    try {
      onCambio(await api.post(`/ordenes/${orden.id}/tiempos/${mio ? 'detener' : 'iniciar'}`, {}));
    } catch (e) {
      toast.error(e.message);
    } finally {
      setCargando(false);
    }
  };

  const minutosEnCurso = mio ? (ahora - new Date(mio.inicio).getTime()) / 60000 : 0;
  return (
    <div className={cx('card mb-5 flex items-center gap-4 p-4', mio && 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-500/40 dark:bg-emerald-500/5')}>
      <span className={cx('flex h-12 w-12 shrink-0 items-center justify-center rounded-xl', mio ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-500 dark:bg-slate-800')}>
        <Timer className={cx('h-6 w-6', mio && 'animate-pulse')} />
      </span>
      <div className="flex-1">
        <p className="font-semibold">{mio ? `Trabajando: ${duracion(minutosEnCurso)}` : 'Tu tiempo en esta orden'}</p>
        <p className="text-sm text-slate-500">Total acumulado: {duracion(cerrados + minutosEnCurso)}</p>
      </div>
      <button onClick={accion} disabled={cargando} className={cx('btn h-14 px-6 text-base text-white', mio ? 'bg-amber-500 hover:bg-amber-600' : 'bg-emerald-600 hover:bg-emerald-700')}>
        {cargando ? <Spinner className="h-5 w-5 text-white" /> : mio ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6" />}
        {mio ? 'Pausar' : 'Iniciar'}
      </button>
    </div>
  );
}

// =============================================================== diagnóstico y DTC
export function PanelDiagnostico({ orden, editable, onCambio }) {
  const toast = useToast();
  const confirmar = useConfirm();
  const [texto, setTexto] = useState({ problema_reportado: orden.problema_reportado || '', diagnostico: orden.diagnostico || '' });
  const [dtc, setDtc] = useState({ codigo: '', descripcion: '', sistema: '' });
  const [guardando, setGuardando] = useState(false);
  const cambiado = texto.problema_reportado !== (orden.problema_reportado || '') || texto.diagnostico !== (orden.diagnostico || '');

  const guardarTexto = async () => {
    setGuardando(true);
    try {
      onCambio(await api.put(`/ordenes/${orden.id}`, texto));
      toast.ok('Diagnóstico guardado');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setGuardando(false);
    }
  };
  const agregarDtc = async (e) => {
    e.preventDefault();
    if (!dtc.codigo.trim()) return;
    try {
      onCambio(await api.post(`/ordenes/${orden.id}/dtc`, dtc));
      setDtc({ codigo: '', descripcion: '', sistema: '' });
    } catch (err) {
      toast.error(err.message);
    }
  };
  const estadoDtc = async (d, estado) => {
    try {
      onCambio(await api.put(`/ordenes/${orden.id}/dtc/${d.id}`, { estado }));
    } catch (err) {
      toast.error(err.message);
    }
  };
  const quitarDtc = async (d) => {
    if (!(await confirmar({ titulo: 'Quitar código', texto: d.codigo, boton: 'Quitar', peligro: true }))) return;
    try {
      onCambio(await api.del(`/ordenes/${orden.id}/dtc/${d.id}`));
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <Panel titulo="Problema y diagnóstico">
        <div className="space-y-4">
          <Campo as="textarea" label="Lo que reporta el cliente" value={texto.problema_reportado} onChange={(e) => setTexto({ ...texto, problema_reportado: e.target.value })} disabled={!editable} />
          <Campo as="textarea" label="Diagnóstico técnico" value={texto.diagnostico} onChange={(e) => setTexto({ ...texto, diagnostico: e.target.value })} disabled={!editable} rows={5} />
          {editable && (
            <div className="flex justify-end">
              <button className="btn-primary" disabled={!cambiado || guardando} onClick={guardarTexto}>
                {guardando ? <Spinner className="h-4 w-4 text-white" /> : <Save className="h-4 w-4" />} Guardar
              </button>
            </div>
          )}
        </div>
      </Panel>

      <Panel titulo="Códigos de falla (OBD / DTC)" sinPadding>
        {editable && (
          <form onSubmit={agregarDtc} className="grid grid-cols-2 gap-2 border-b border-slate-100 p-4 dark:border-slate-800 sm:grid-cols-[120px_1fr_140px_auto]">
            <input className="input font-mono uppercase" placeholder="P0301" value={dtc.codigo} onChange={(e) => setDtc({ ...dtc, codigo: e.target.value })} maxLength={20} />
            <input className="input col-span-2 sm:col-span-1" placeholder="Descripción" value={dtc.descripcion} onChange={(e) => setDtc({ ...dtc, descripcion: e.target.value })} />
            <input className="input" placeholder="Sistema" value={dtc.sistema} onChange={(e) => setDtc({ ...dtc, sistema: e.target.value })} />
            <button className="btn-secondary" disabled={!dtc.codigo.trim()}>
              <Plus className="h-4 w-4" /> Agregar
            </button>
          </form>
        )}
        {orden.dtc.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">Sin códigos registrados.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {orden.dtc.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="font-mono font-bold">{d.codigo}</span>
                <span className="min-w-0 flex-1 text-sm">
                  {d.descripcion || '—'}
                  {d.sistema && <span className="text-slate-500"> · {d.sistema}</span>}
                </span>
                <select className="input w-36" value={d.estado} onChange={(e) => estadoDtc(d, e.target.value)} disabled={!editable}>
                  <option value="activo">Activo</option>
                  <option value="pendiente">Pendiente</option>
                  <option value="borrado">Borrado</option>
                </select>
                {editable && (
                  <button className="btn-ghost btn-icon text-red-600" onClick={() => quitarDtc(d)} aria-label="Quitar">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

// =============================================================== recepción
export function PanelRecepcion({ orden, editable, onCambio }) {
  const { familiaPorCodigo } = useCatalogos();
  const toast = useToast();
  const familia = familiaPorCodigo[orden.vehiculo.familia];
  const r = orden.recepcion;
  const [editando, setEditando] = useState(!r && editable);
  const [valor, setValor] = useState(() => ({
    nivel_combustible: r?.nivel_combustible ?? null,
    checklist_resultado: r?.checklist_resultado || {},
    danos: r?.danos || [],
    observaciones: r?.observaciones || '',
    entregado_por: r?.entregado_por || '',
  }));
  const [firmando, setFirmando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const firmaRef = useRef(null);

  const guardar = async () => {
    setGuardando(true);
    try {
      const o = await api.put(`/ordenes/${orden.id}/recepcion`, { ...valor, checklist_id: r?.checklist_id || familia?.checklist?.id });
      onCambio(o);
      setEditando(false);
      toast.ok('Recepción guardada');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setGuardando(false);
    }
  };

  const guardarFirma = async () => {
    const dataUrl = firmaRef.current?.obtener();
    if (!dataUrl) return toast.error('Falta la firma');
    setGuardando(true);
    try {
      await subirArchivo(dataUrlAFile(dataUrl), { entidad: 'recepciones', entidad_id: r.id, categoria: 'firma', comprimir: false });
      onCambio(await api.get(`/ordenes/${orden.id}`));
      setFirmando(false);
      toast.ok('Firma guardada');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setGuardando(false);
    }
  };

  if (editando) {
    return (
      <Panel titulo="Recepción del vehículo">
        <RecepcionForm checklist={familia?.checklist} silueta={r?.silueta || familia?.silueta} valor={valor} onCambiar={setValor} />
        <div className="mt-6 flex justify-end gap-2">
          {r && <button className="btn-secondary" onClick={() => setEditando(false)}>Cancelar</button>}
          <button className="btn-primary" onClick={guardar} disabled={guardando}>
            {guardando ? <Spinner className="h-4 w-4 text-white" /> : <Save className="h-4 w-4" />} Guardar recepción
          </button>
        </div>
      </Panel>
    );
  }
  if (!r) return <Panel titulo="Recepción"><Vacio titulo="Sin recepción registrada" /></Panel>;

  const items = (r.checklist_items || []).filter((i) => i.tipo !== 'nivel');
  const valorItem = (it) => {
    const v = r.checklist_resultado?.[it.clave];
    if (v == null || v === '') return <span className="text-slate-400">—</span>;
    if (v === 'ok' || v === 'si') return <Badge tono="emerald">{v === 'ok' ? 'OK' : 'Sí'}</Badge>;
    if (v === 'mal' || v === 'no') return <Badge tono="red">{v === 'mal' ? 'Revisar' : 'No'}</Badge>;
    return <span>{String(v)}</span>;
  };

  return (
    <div className="space-y-5">
      <Panel
        titulo="Recepción del vehículo"
        accion={
          <div className="flex gap-2">
            <a href={`/api/ordenes/${orden.id}/recepcion/pdf`} target="_blank" rel="noreferrer" className="btn-secondary min-h-[40px]">
              <FileDown className="h-4 w-4" /> Constancia PDF
            </a>
            {editable && (
              <button className="btn-secondary min-h-[40px]" onClick={() => setEditando(true)}>
                Editar
              </button>
            )}
          </div>
        }
      >
        <dl className="mb-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Dato label="Fecha">{fecha(r.fecha, true)}</Dato>
          <Dato label="Recibió">{r.recibido_por}</Dato>
          <Dato label="Combustible">{r.nivel_combustible ?? '—'}</Dato>
          <Dato label="Entregó">{r.entregado_por || orden.cliente.nombre}</Dato>
        </dl>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div>
            {items.length > 0 && (
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
                {items.map((it) => (
                  <li key={it.clave} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                    <span className="text-slate-600 dark:text-slate-300">{it.etiqueta}</span>
                    {valorItem(it)}
                  </li>
                ))}
              </ul>
            )}
            {r.observaciones && <p className="mt-4 whitespace-pre-line rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/50">{r.observaciones}</p>}
          </div>
          <DiagramaDanos silueta={r.silueta} danos={r.danos} editable={false} />
        </div>
      </Panel>

      <Panel titulo="Firma del cliente">
        {r.firma_archivo_id && !firmando ? (
          <div className="flex flex-wrap items-end gap-4">
            <img src={urlArchivo(r.firma_archivo_id)} alt="Firma del cliente" className="h-28 rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-700" />
            {editable && <button className="btn-ghost text-sm" onClick={() => setFirmando(true)}>Volver a firmar</button>}
          </div>
        ) : firmando || editable ? (
          firmando ? (
            <div>
              <FirmaCanvas ref={firmaRef} />
              <div className="mt-3 flex justify-end gap-2">
                <button className="btn-secondary" onClick={() => setFirmando(false)}>Cancelar</button>
                <button className="btn-primary" onClick={guardarFirma} disabled={guardando}>
                  {guardando ? <Spinner className="h-4 w-4 text-white" /> : <Check className="h-4 w-4" />} Guardar firma
                </button>
              </div>
            </div>
          ) : (
            <button className="btn-secondary" onClick={() => setFirmando(true)}>
              <PenLine className="h-4 w-4" /> Firmar ahora
            </button>
          )
        ) : (
          <p className="text-sm text-slate-500">Sin firma.</p>
        )}
      </Panel>
    </div>
  );
}

// =============================================================== tiempos
export function PanelTiempos({ orden }) {
  return (
    <Panel titulo="Horas por mecánico" sinPadding>
      {orden.resumenTiempos.length === 0 ? (
        <Vacio icono={Timer} titulo="Sin tiempos registrados" texto="Cada mecánico inicia y pausa su cronómetro desde la orden." />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3">
            {orden.resumenTiempos.map((r) => (
              <div key={r.mecanico_id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                <p className="flex items-center gap-2 text-sm font-medium">
                  {r.mecanico} {r.en_curso && <Badge tono="emerald">Trabajando</Badge>}
                </p>
                <p className="mt-1 text-2xl font-bold">{duracion(r.minutos)}</p>
              </div>
            ))}
          </div>
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr><th>Mecánico</th><th>Inicio</th><th>Fin</th><th className="text-right">Duración</th><th>Nota</th></tr>
              </thead>
              <tbody>
                {orden.tiempos.map((t) => (
                  <tr key={t.id}>
                    <td>{t.mecanico}</td>
                    <td>{fecha(t.inicio, true)}</td>
                    <td>{t.fin ? fecha(t.fin, true) : <Badge tono="emerald">En curso</Badge>}</td>
                    <td className="text-right">{t.fin ? duracion(t.minutos) : '—'}</td>
                    <td>{t.nota}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Panel>
  );
}

// =============================================================== historial
export function PanelHistorial({ orden }) {
  return (
    <Panel titulo="Historial de estados">
      <ol className="relative ml-2 space-y-5 border-l-2 border-slate-100 pl-6 dark:border-slate-800">
        {orden.historial.map((h) => (
          <li key={h.id} className="relative">
            <span className="absolute -left-[31px] top-1 h-3.5 w-3.5 rounded-full border-2 border-white bg-brand-500 dark:border-slate-900" />
            <div className="flex flex-wrap items-center gap-2">
              <Badge tono={h.color}>{h.estado}</Badge>
              <span className="text-sm text-slate-500">
                {fecha(h.created_at, true)} · {h.usuario || 'Sistema'}
              </span>
            </div>
            {h.nota && <p className="mt-1 text-sm">{h.nota}</p>}
          </li>
        ))}
      </ol>
    </Panel>
  );
}

// =============================================================== datos de la orden
export function PanelDatos({ orden, editable, onCambio }) {
  const { catalogos } = useCatalogos();
  const { puede } = useAuth();
  const toast = useToast();
  const conPrecios = puede('ordenes.precios');
  const [form, setForm] = useState({
    tipo: orden.tipo,
    prioridad: orden.prioridad,
    box_id: orden.box_id || '',
    fecha_prometida: '', // se completa en hora local en el efecto de abajo
    recomendaciones: orden.recomendaciones || '',
    proximo_km: orden.proximo_km ?? '',
    proximas_horas: orden.proximas_horas ?? '',
    proxima_fecha: orden.proxima_fecha?.slice(0, 10) || '',
  });
  const [mecanicos, setMecanicos] = useState(orden.mecanicos.map((m) => m.id));
  const [siniestro, setSiniestro] = useState({
    aseguradora: orden.siniestro?.aseguradora || '',
    nro_siniestro: orden.siniestro?.nro_siniestro || '',
    poliza: orden.siniestro?.poliza || '',
    franquicia: orden.siniestro?.franquicia ?? '',
    monto_aseguradora: orden.siniestro?.monto_aseguradora ?? '',
    monto_cliente: orden.siniestro?.monto_cliente ?? '',
    perito: orden.siniestro?.perito || '',
    estado: orden.siniestro?.estado || 'denunciado',
    fecha_denuncia: orden.siniestro?.fecha_denuncia || '',
    notas: orden.siniestro?.notas || '',
  });
  const [guardando, setGuardando] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const boxes = (catalogos?.boxes || []).filter((b) => !b.familias || b.familias.includes(orden.vehiculo.familia));

  // fecha_prometida: la convertimos a hora local para el input
  useEffect(() => {
    if (!orden.fecha_prometida) return;
    const d = new Date(orden.fecha_prometida);
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    setForm((f) => ({ ...f, fecha_prometida: local }));
  }, [orden.fecha_prometida]);

  const guardar = async (que, fn) => {
    setGuardando(que);
    try {
      onCambio(await fn());
      toast.ok('Cambios guardados');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setGuardando(null);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Panel titulo="Datos de la orden">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Campo as="select" label="Tipo" value={form.tipo} onChange={set('tipo')} disabled={!editable}>
            {Object.entries(TIPOS_ORDEN).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Campo>
          <Campo as="select" label="Prioridad" value={form.prioridad} onChange={set('prioridad')} disabled={!editable}>
            {Object.entries(PRIORIDADES).map(([k, v]) => <option key={k} value={k}>{v.nombre}</option>)}
          </Campo>
          <Campo as="select" label="Box / elevador / fosa" value={form.box_id} onChange={set('box_id')} disabled={!editable}>
            <option value="">Sin asignar</option>
            {boxes.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
          </Campo>
          <Campo label="Fecha prometida" type="datetime-local" value={form.fecha_prometida} onChange={set('fecha_prometida')} disabled={!editable} />
        </div>
        <p className="label mt-5">Mecánicos</p>
        <div className="flex flex-wrap gap-2">
          {catalogos?.mecanicos.map((m) => {
            const idx = mecanicos.indexOf(m.id);
            return (
              <button
                key={m.id}
                type="button"
                disabled={!editable}
                onClick={() => setMecanicos(idx >= 0 ? mecanicos.filter((x) => x !== m.id) : [...mecanicos, m.id])}
                className={cx(
                  'flex min-h-[40px] items-center gap-2 rounded-xl border px-3 text-sm',
                  idx >= 0 ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300' : 'border-slate-200 dark:border-slate-700'
                )}
              >
                {idx === 0 && <span className="text-xs">★</span>}
                {m.nombre}
              </button>
            );
          })}
        </div>
        {editable && (
          <div className="mt-5 flex justify-end">
            <button
              className="btn-primary"
              disabled={!!guardando}
              onClick={() =>
                guardar('datos', async () => {
                  await api.put(`/ordenes/${orden.id}`, { tipo: form.tipo, prioridad: form.prioridad, box_id: form.box_id, fecha_prometida: form.fecha_prometida });
                  return api.put(`/ordenes/${orden.id}/mecanicos`, { mecanicos });
                })
              }
            >
              {guardando === 'datos' ? <Spinner className="h-4 w-4 text-white" /> : <Save className="h-4 w-4" />} Guardar
            </button>
          </div>
        )}
      </Panel>

      <Panel titulo="Recomendaciones y próximo service">
        <div className="space-y-4">
          <Campo as="textarea" label="Recomendaciones para el cliente" value={form.recomendaciones} onChange={set('recomendaciones')} disabled={!editable} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {orden.vehiculo.usa_km ? <Campo label="Próximo service (km)" type="number" inputMode="numeric" value={form.proximo_km} onChange={set('proximo_km')} disabled={!editable} /> : null}
            {orden.vehiculo.usa_horas ? <Campo label="Próximo (horas)" type="number" inputMode="decimal" value={form.proximas_horas} onChange={set('proximas_horas')} disabled={!editable} /> : null}
            <Campo label="o en la fecha" type="date" value={form.proxima_fecha} onChange={set('proxima_fecha')} disabled={!editable} />
          </div>
          <dl className="grid grid-cols-2 gap-4 rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
            <Dato label="Ingreso">{[orden.km_ingreso != null && km(orden.km_ingreso), orden.horas_ingreso != null && horas(orden.horas_ingreso)].filter(Boolean).join(' · ') || '—'}</Dato>
            <Dato label="Egreso">{[orden.km_egreso != null && km(orden.km_egreso), orden.horas_egreso != null && horas(orden.horas_egreso)].filter(Boolean).join(' · ') || '—'}</Dato>
          </dl>
          {editable && (
            <div className="flex justify-end">
              <button
                className="btn-primary"
                disabled={!!guardando}
                onClick={() =>
                  guardar('reco', () =>
                    api.put(`/ordenes/${orden.id}`, {
                      recomendaciones: form.recomendaciones,
                      proximo_km: form.proximo_km,
                      proximas_horas: form.proximas_horas,
                      proxima_fecha: form.proxima_fecha,
                    })
                  )
                }
              >
                {guardando === 'reco' ? <Spinner className="h-4 w-4 text-white" /> : <Save className="h-4 w-4" />} Guardar
              </button>
            </div>
          )}
        </div>
      </Panel>

      {(orden.tipo === 'siniestro' || orden.siniestro) && conPrecios && (
        <Panel titulo="Siniestro / aseguradora" className="lg:col-span-2">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['aseguradora', 'Aseguradora', 'text'],
              ['nro_siniestro', 'N° de siniestro', 'text'],
              ['poliza', 'Póliza', 'text'],
              ['perito', 'Perito', 'text'],
              ['fecha_denuncia', 'Fecha de denuncia', 'date'],
              ['franquicia', 'Franquicia ($)', 'number'],
              ['monto_aseguradora', 'Paga la aseguradora ($)', 'number'],
              ['monto_cliente', 'Paga el cliente ($)', 'number'],
            ].map(([k, label, type]) => (
              <Campo key={k} label={label} type={type} value={siniestro[k]} onChange={(e) => setSiniestro({ ...siniestro, [k]: e.target.value })} disabled={!editable} />
            ))}
            <Campo as="select" label="Estado" value={siniestro.estado} onChange={(e) => setSiniestro({ ...siniestro, estado: e.target.value })} disabled={!editable}>
              {Object.entries(ESTADOS_SINIESTRO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Campo>
            <Campo as="textarea" className="sm:col-span-2 lg:col-span-4" label="Notas" value={siniestro.notas} onChange={(e) => setSiniestro({ ...siniestro, notas: e.target.value })} disabled={!editable} />
          </div>
          {orden.total != null && Number(orden.total) > 0 && (
            <p className="mt-3 text-sm text-slate-500">
              Total de la orden: <b>{dinero(orden.total)}</b> · Aseguradora + cliente: {dinero(Number(siniestro.monto_aseguradora || 0) + Number(siniestro.monto_cliente || 0))}
            </p>
          )}
          {editable && (
            <div className="mt-4 flex justify-end">
              <button className="btn-primary" disabled={!!guardando || !siniestro.aseguradora} onClick={() => guardar('siniestro', () => api.put(`/ordenes/${orden.id}/siniestro`, siniestro))}>
                {guardando === 'siniestro' ? <Spinner className="h-4 w-4 text-white" /> : <Save className="h-4 w-4" />} Guardar siniestro
              </button>
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
