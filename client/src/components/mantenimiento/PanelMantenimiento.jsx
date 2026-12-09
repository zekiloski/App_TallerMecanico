import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Plus, Wrench, X, MessageCircle } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Badge, Campo, Modal, PantallaCarga, Spinner, Vacio } from '../ui';
import { Panel } from '../ui/extra';
import { cx, fecha, horas, km, numero } from '../../lib/format';
import ModalAviso from '../avisos/ModalAviso';

export const ESTADO_MANT = {
  vencido: { nombre: 'Vencido', tono: 'red' },
  proximo: { nombre: 'Próximo', tono: 'amber' },
  ok: { nombre: 'Al día', tono: 'emerald' },
  sin_datos: { nombre: 'Sin datos', tono: 'slate' },
};

/** "faltan 1.200 km · 20 días" / "pasado por 300 km" */
export function textoRestante(r) {
  if (!r) return '';
  const partes = [];
  if (r.km != null) partes.push(r.km >= 0 ? `faltan ${numero(r.km)} km` : `pasado ${numero(-r.km)} km`);
  if (r.horas != null) partes.push(r.horas >= 0 ? `faltan ${numero(r.horas)} h` : `pasado ${numero(-r.horas)} h`);
  if (r.dias != null) {
    if (r.dias > 0) partes.push(`${r.dias} ${r.dias === 1 ? 'día' : 'días'}`);
    else if (r.dias === 0) partes.push('vence hoy');
    else partes.push(`vencido hace ${-r.dias} ${r.dias === -1 ? 'día' : 'días'}`);
  }
  return partes.join(' · ');
}

/** Próximo service: "45.000 km · 3.000 h · 10/03/2027" */
export function textoProximo(t) {
  const p = [];
  if (t.proximo_km != null) p.push(km(t.proximo_km));
  if (t.proximas_horas != null) p.push(horas(t.proximas_horas));
  if (t.proxima_fecha) p.push(fecha(t.proxima_fecha));
  return p.join(' · ') || '—';
}

function cada(t) {
  const p = [];
  if (t.cada_km) p.push(`${numero(t.cada_km)} km`);
  if (t.cada_horas) p.push(`${numero(t.cada_horas)} h`);
  if (t.cada_meses) p.push(`${t.cada_meses} ${t.cada_meses === 1 ? 'mes' : 'meses'}`);
  return p.length ? `cada ${p.join(' / ')}` : '';
}

/**
 * Mantenimiento preventivo de un vehículo: tareas con su estado, marcar
 * como hechas (opcionalmente dentro de una orden) y planes asignados.
 */
export default function PanelMantenimiento({ vehiculoId, ordenId, kmOrden, horasOrden, compacto = false, onCambio }) {
  const { puede } = useAuth();
  const toast = useToast();
  const [datos, setDatos] = useState(null);
  const [marcadas, setMarcadas] = useState([]);
  const [modal, setModal] = useState(false);
  const [aviso, setAviso] = useState(false);

  const cargar = useCallback(() => {
    api.get(`/mantenimiento/vehiculos/${vehiculoId}`).then(setDatos).catch((e) => toast.error(e.message));
  }, [vehiculoId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(cargar, [cargar]);

  if (!datos) return <PantallaCarga />;

  const puedeMarcar = puede('mantenimiento.editar') || puede('ordenes.editar');
  const puedePlanes = puede('mantenimiento.editar');
  const alertas = datos.tareas.filter((t) => t.estado === 'vencido' || t.estado === 'proximo').length;

  const alternar = (id) => setMarcadas((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));

  const quitarPlan = async (planId) => {
    try {
      setDatos(await api.del(`/mantenimiento/vehiculos/${vehiculoId}/planes/${planId}`));
    } catch (e) {
      toast.error(e.message);
    }
  };
  const asignarPlan = async (planId) => {
    try {
      setDatos(await api.post(`/mantenimiento/vehiculos/${vehiculoId}/planes`, { plan_id: Number(planId) }));
      toast.ok('Plan asignado');
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <div className="space-y-4">
      <Panel
        titulo="Mantenimiento preventivo"
        icono={Wrench}
        sinPadding
        accion={
          <div className="flex gap-2">
            {alertas > 0 && !ordenId && (
              <button className="btn-secondary h-10" onClick={() => setAviso(true)}>
                <MessageCircle className="h-4 w-4" /> Avisar
              </button>
            )}
            {puedeMarcar && marcadas.length > 0 && (
              <button className="btn-primary h-10" onClick={() => setModal(true)}>
                <CheckCircle2 className="h-4 w-4" /> Marcar {marcadas.length} hecha{marcadas.length > 1 ? 's' : ''}
              </button>
            )}
          </div>
        }
      >
        {datos.tareas.length === 0 ? (
          <Vacio
            icono={Wrench}
            titulo="Sin plan de mantenimiento"
            texto="No hay un plan para esta familia, marca o modelo. Creá uno en Mantenimiento → Planes o asigná uno abajo."
          />
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {datos.tareas.map((t) => {
              const e = ESTADO_MANT[t.estado] || ESTADO_MANT.sin_datos;
              const sel = marcadas.includes(t.plan_tarea_id);
              return (
                <li key={t.id ?? t.plan_tarea_id}>
                  <label className={cx('flex items-start gap-3 px-5 py-3', puedeMarcar && 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40', sel && 'bg-brand-50/60 dark:bg-brand-500/10')}>
                    {puedeMarcar && (
                      <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-brand-600" checked={sel} onChange={() => alternar(t.plan_tarea_id)} />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{t.descripcion}</span>
                        <Badge tono={e.tono}>{e.nombre}</Badge>
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        {cada(t)}
                        {!compacto && ` · ${t.plan}`}
                      </span>
                      <span className="mt-1 block text-sm">
                        Próximo: <span className="font-medium">{textoProximo(t)}</span>
                        {(t.estado === 'vencido' || t.estado === 'proximo') && (
                          <span className={cx('ml-2 text-xs font-medium', t.estado === 'vencido' ? 'text-red-600' : 'text-amber-600')}>{textoRestante(t.restante)}</span>
                        )}
                      </span>
                      {t.ultima_fecha && (
                        <span className="mt-0.5 block text-xs text-slate-500">
                          Último: {fecha(t.ultima_fecha)}
                          {t.ultimo_km != null && ` · ${km(t.ultimo_km)}`}
                          {t.ultimas_horas != null && ` · ${horas(t.ultimas_horas)}`}
                          {t.ultima_orden_id && (
                            <>
                              {' · '}
                              <Link to={`/ordenes/${t.ultima_orden_id}`} className="text-brand-600 hover:underline" onClick={(ev) => ev.stopPropagation()}>
                                OT #{t.ultima_orden_numero}
                              </Link>
                            </>
                          )}
                        </span>
                      )}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {!compacto && (
        <Panel titulo="Planes">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-slate-500">Se aplican automáticamente los planes de la familia, marca y modelo.</span>
            {datos.planes_asignados.map((p) => (
              <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-sm text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">
                {p.nombre}
                {puedePlanes && (
                  <button onClick={() => quitarPlan(p.id)} aria-label={`Quitar ${p.nombre}`} className="rounded-full p-0.5 hover:bg-brand-100">
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </span>
            ))}
          </div>
          {puedePlanes && datos.planes_disponibles.length > 0 && (
            <div className="mt-3 flex items-center gap-2">
              <Plus className="h-4 w-4 text-slate-400" />
              <select className="input max-w-xs" value="" onChange={(e) => e.target.value && asignarPlan(e.target.value)}>
                <option value="">Agregar plan especial…</option>
                {datos.planes_disponibles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}
        </Panel>
      )}

      {modal && (
        <ModalRealizado
          vehiculoId={vehiculoId}
          ordenId={ordenId}
          tareas={datos.tareas.filter((t) => marcadas.includes(t.plan_tarea_id))}
          kmDefecto={kmOrden ?? datos.km_actual}
          horasDefecto={horasOrden ?? datos.horas_actual}
          onCerrar={() => setModal(false)}
          onGuardado={(d) => {
            setDatos(d);
            setMarcadas([]);
            setModal(false);
            onCambio?.();
          }}
        />
      )}
      {aviso && <ModalAviso tipo="mantenimiento" id={vehiculoId} onCerrar={() => setAviso(false)} />}
    </div>
  );
}

function ModalRealizado({ vehiculoId, ordenId, tareas, kmDefecto, horasDefecto, onCerrar, onGuardado }) {
  const toast = useToast();
  const [f, setF] = useState({ km: kmDefecto ?? '', horas: horasDefecto ?? '', fecha: new Date().toLocaleDateString('sv-SE') });
  const [guardando, setGuardando] = useState(false);
  const usaHoras = tareas.some((t) => t.cada_horas) || horasDefecto != null;

  const guardar = async () => {
    setGuardando(true);
    try {
      const d = await api.post(`/mantenimiento/vehiculos/${vehiculoId}/realizado`, {
        tarea_ids: tareas.map((t) => t.plan_tarea_id),
        km: f.km,
        horas: usaHoras ? f.horas : null,
        fecha: f.fecha,
        orden_id: ordenId ?? null,
      });
      toast.ok('Listo: se recalcularon los próximos services');
      onGuardado(d);
    } catch (e) {
      toast.error(e.message);
      setGuardando(false);
    }
  };

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo="Registrar tareas hechas"
      pie={
        <>
          <button className="btn-secondary" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="btn-primary" onClick={guardar} disabled={guardando}>
            {guardando && <Spinner className="h-4 w-4 text-white" />} Guardar
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <ul className="list-inside list-disc text-sm">
          {tareas.map((t) => (
            <li key={t.plan_tarea_id}>{t.descripcion}</li>
          ))}
        </ul>
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo label="Km" type="number" inputMode="numeric" min="0" value={f.km} onChange={(e) => setF({ ...f, km: e.target.value })} />
          {usaHoras && <Campo label="Horas de motor" type="number" inputMode="decimal" min="0" step="0.1" value={f.horas} onChange={(e) => setF({ ...f, horas: e.target.value })} />}
          <Campo label="Fecha" type="date" value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} />
        </div>
        {ordenId && <p className="text-xs text-slate-500">Queda asociado a esta orden. Al entregarla, también se marcan solas las tareas cuyo servicio esté cargado en la orden.</p>}
      </div>
    </Modal>
  );
}
