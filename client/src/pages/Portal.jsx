import { useCallback, useEffect, useState } from 'react';
import {
  LogOut,
  FileText,
  ChevronRight,
  ArrowLeft,
  FileDown,
  CheckCircle2,
  Building2,
  Car,
  Home,
  CalendarDays,
  CalendarPlus,
  AlertTriangle,
  BarChart3,
  Wrench,
  Gauge,
  FileCheck2,
  History,
  ExternalLink,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { Badge, Campo, Modal, PantallaCarga, Spinner, Vacio } from '../components/ui';
import { Tabs } from '../components/ui/extra';
import { Logo } from '../components/layout/Sidebar';
import { BotonTema } from '../components/layout/AppLayout';
import Decision, { decisionesIniciales, totalesAprobados } from '../components/presupuestos/Decision';
import { ICONOS_FAMILIA } from '../config/nav';
import { ESTADO_DOC, ESTADOS_PRESUPUESTO, TIPOS_ORDEN, VIA_APROBACION } from '../lib/etiquetas';
import { cx, dinero, fecha, horas, km, numero } from '../lib/format';

/**
 * Portal de clientes: responsables de flota y particulares.
 * Vehículos, estado en el taller, historial, próximos services, vencimientos,
 * carga de km/horas, turnos online, presupuestos y costos (flota).
 */

/** Detalle de un presupuesto para el responsable de flota */
function PresupuestoFlota({ id, onVolver }) {
  const toast = useToast();
  const [p, setP] = useState(null);
  const [decisiones, setDecisiones] = useState({});
  const [comentario, setComentario] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    api
      .get(`/portal/presupuestos/${id}`)
      .then((x) => {
        setP(x);
        setDecisiones(decisionesIniciales(x.items));
      })
      .catch((e) => toast.error(e.message));
  }, [id, toast]);

  if (!p) return <PantallaCarga />;
  const pendiente = p.estado === 'enviado';
  const limite = Number(p.limite_aprobacion || 0);
  const aprobar = totalesAprobados(p.items, decisiones).total;
  const superaLimite = limite > 0 && aprobar > limite;

  const responder = async (rechazarTodo) => {
    setEnviando(true);
    try {
      const dec = rechazarTodo ? Object.fromEntries(p.items.map((i) => [i.id, 'rechazado'])) : decisiones;
      const r = await api.post(`/portal/presupuestos/${id}/responder`, { decisiones: dec, comentario });
      setP((x) => ({ ...x, ...r }));
      toast.ok(rechazarTodo ? 'Presupuesto rechazado' : 'Presupuesto aprobado');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="space-y-4">
      <button onClick={onVolver} className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
        <ArrowLeft className="h-4 w-4" /> Presupuestos
      </button>
      <div className="card p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold">
            Presupuesto #{p.numero}
            {p.version > 1 && <span className="text-slate-400"> v{p.version}</span>}
          </h1>
          <Badge tono={ESTADOS_PRESUPUESTO[p.estado]?.tono}>{ESTADOS_PRESUPUESTO[p.estado]?.nombre}</Badge>
        </div>
        {p.vehiculo && (
          <p className="mt-1">
            <span className="font-mono font-semibold">{p.vehiculo.dominio || 'S/D'}</span> · {p.vehiculo.marca} {p.vehiculo.modelo}
          </p>
        )}
        <p className="text-sm text-slate-500">
          {fecha(p.created_at)} · válido hasta {fecha(p.fecha_vencimiento)}
          {p.orden_numero && ` · OT #${p.orden_numero}`}
        </p>
        <a href={`/api/portal/presupuestos/${id}/pdf`} target="_blank" rel="noreferrer" className="btn-secondary mt-3">
          <FileDown className="h-4 w-4" /> PDF
        </a>
      </div>

      {p.notas && (
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Observaciones del taller</p>
          <p className="mt-1 whitespace-pre-line text-sm">{p.notas}</p>
        </div>
      )}

      {!pendiente && ['aprobado', 'aprobado_parcial', 'rechazado'].includes(p.estado) && (
        <div className="card flex items-center gap-3 p-4 text-sm">
          <CheckCircle2 className="h-6 w-6 text-emerald-500" />
          <span>
            {ESTADOS_PRESUPUESTO[p.estado]?.nombre} por {VIA_APROBACION[p.aprobado_via]} {p.respondido_por && `(${p.respondido_por})`} el {fecha(p.fecha_respuesta, true)}
          </span>
        </div>
      )}

      <div className="card p-4 sm:p-5">
        <Decision
          items={p.items}
          decisiones={pendiente ? decisiones : Object.fromEntries(p.items.map((i) => [i.id, i.estado === 'pendiente' ? 'aprobado' : i.estado]))}
          onCambiar={setDecisiones}
          deshabilitado={!pendiente}
        />
      </div>

      {pendiente && (
        <div className="card space-y-4 p-5">
          {limite > 0 && (
            <p className={cx('rounded-xl p-3 text-sm', superaLimite ? 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300' : 'bg-slate-50 text-slate-600 dark:bg-slate-800/50 dark:text-slate-300')}>
              Tu límite de aprobación es {dinero(limite)} (con IVA).
              {superaLimite && ' Lo seleccionado lo supera: quitá ítems o pedí autorización.'}
            </p>
          )}
          <Campo as="textarea" rows={2} label="Comentario para el taller (opcional)" value={comentario} onChange={(e) => setComentario(e.target.value)} />
          <button className="btn-primary w-full py-4" disabled={enviando || superaLimite || aprobar === 0} onClick={() => responder(false)}>
            {enviando ? <Spinner className="h-5 w-5 text-white" /> : <CheckCircle2 className="h-5 w-5" />} Aprobar seleccionados
          </button>
          <button className="btn-ghost w-full text-red-600" disabled={enviando} onClick={() => responder(true)}>
            Rechazar todo
          </button>
        </div>
      )}
    </div>
  );
}

// ================================================================ helpers
const TONO_MANT = { vencido: 'red', proximo: 'amber', ok: 'emerald', sin_datos: 'slate' };
const NOMBRE_MANT = { vencido: 'Vencido', proximo: 'Próximo', ok: 'Al día', sin_datos: 'Sin datos' };
const ESTADO_TURNO = { pendiente: ['Pedido', 'amber'], confirmado: ['Confirmado', 'emerald'], cancelado: ['Cancelado', 'slate'], convertido: ['Ingresó', 'blue'] };

function Contador({ icono: Icono, label, valor, tono, onClick }) {
  return (
    <button onClick={onClick} className="card flex items-center gap-3 p-4 text-left transition hover:border-slate-300 dark:hover:border-slate-700">
      <span className={cx('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', tono)}>
        <Icono className="h-5 w-5" />
      </span>
      <span>
        <span className="block text-2xl font-bold tabular-nums">{valor}</span>
        <span className="block text-sm text-slate-500">{label}</span>
      </span>
    </button>
  );
}

function FilaVehiculo({ v, onAbrir }) {
  const Icono = ICONOS_FAMILIA[v.familia] || Car;
  const alertas = v.mant_vencidos + v.docs_vencidos;
  const proximas = v.mant_proximos + v.docs_proximos;
  return (
    <li>
      <button onClick={() => onAbrir(v.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40">
        <Icono className="h-7 w-7 shrink-0 text-slate-400" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">
            <span className="font-mono">{v.dominio || 'S/D'}</span> · {v.marca} {v.modelo}
          </span>
          <span className="block truncate text-sm text-slate-500">
            {[v.usa_km && v.km_actual != null && km(v.km_actual), v.usa_horas && v.horas_actual != null && horas(v.horas_actual), v.centro_costo].filter(Boolean).join(' · ') || v.familia_nombre}
          </span>
        </span>
        <span className="flex flex-wrap justify-end gap-1">
          {v.orden_abierta && <Badge tono={v.orden_abierta.estado_color}>{v.orden_abierta.estado}</Badge>}
          {alertas > 0 && <Badge tono="red">{alertas} vencido{alertas > 1 ? 's' : ''}</Badge>}
          {!alertas && proximas > 0 && <Badge tono="amber">{proximas} por vencer</Badge>}
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-slate-300" />
      </button>
    </li>
  );
}

// ================================================================ pedir turno
function PedirTurno({ vehiculos, vehiculoInicial, onCerrar, onListo }) {
  const toast = useToast();
  const [servicios, setServicios] = useState([]);
  const [f, setF] = useState({ vehiculo_id: vehiculoInicial || vehiculos[0]?.id || '', servicio_id: '', fecha: '', inicio: '', notas: '' });
  const [libres, setLibres] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const veh = vehiculos.find((v) => v.id === Number(f.vehiculo_id));

  useEffect(() => {
    api.get('/portal/servicios').then(setServicios).catch(() => {});
  }, []);
  useEffect(() => {
    if (!f.vehiculo_id || !f.fecha) return setLibres(null);
    setLibres(undefined);
    api
      .get('/portal/turnos/disponibles', { vehiculo_id: f.vehiculo_id, fecha: f.fecha, servicio_id: f.servicio_id })
      .then(setLibres)
      .catch((e) => {
        toast.error(e.message);
        setLibres([]);
      });
  }, [f.vehiculo_id, f.fecha, f.servicio_id, toast]);

  const pedir = async () => {
    setEnviando(true);
    try {
      await api.post('/portal/turnos', { vehiculo_id: f.vehiculo_id, servicio_id: f.servicio_id || undefined, inicio: f.inicio, notas: f.notas });
      toast.ok('¡Turno pedido! El taller te lo va a confirmar.');
      onListo();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setEnviando(false);
    }
  };

  const serviciosVeh = servicios.filter((s) => !s.familia_id || s.familia_id === veh?.familia_id);
  const hoy = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' });

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo="Pedir turno"
      pie={
        <button className="btn-primary w-full sm:w-auto" disabled={!f.inicio || enviando} onClick={pedir}>
          {enviando ? <Spinner className="h-4 w-4" /> : <CalendarPlus className="h-4 w-4" />} Pedir turno
        </button>
      }
    >
      <div className="space-y-4">
        <Campo label="Vehículo" as="select" value={f.vehiculo_id} onChange={(e) => setF({ ...f, vehiculo_id: Number(e.target.value), servicio_id: '', inicio: '' })}>
          {vehiculos.map((v) => (
            <option key={v.id} value={v.id}>
              {v.dominio || 'S/D'} · {v.marca} {v.modelo}
            </option>
          ))}
        </Campo>
        <Campo label="¿Qué necesitás? (opcional)" as="select" value={f.servicio_id} onChange={(e) => setF({ ...f, servicio_id: e.target.value, inicio: '' })}>
          <option value="">Revisión / consulta</option>
          {serviciosVeh.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nombre}
            </option>
          ))}
        </Campo>
        <Campo label="Día" type="date" min={hoy} value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value, inicio: '' })} />
        {f.fecha && (
          <div>
            <p className="label">Horario</p>
            {libres === undefined ? (
              <Spinner />
            ) : !libres?.length ? (
              <p className="text-sm text-slate-500">No hay horarios libres ese día. Probá con otro.</p>
            ) : (
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                {libres.map((l) => (
                  <button
                    key={l.inicio}
                    type="button"
                    onClick={() => setF({ ...f, inicio: l.inicio })}
                    className={cx(
                      'min-h-[44px] rounded-lg border text-sm font-medium tabular-nums',
                      f.inicio === l.inicio ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
                    )}
                  >
                    {new Date(l.inicio).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <Campo label="Comentario (opcional)" as="textarea" rows={2} value={f.notas} onChange={(e) => setF({ ...f, notas: e.target.value })} placeholder="Ej.: hace ruido al frenar" />
      </div>
    </Modal>
  );
}

// ================================================================ detalle de vehículo
function VehiculoPortal({ id, resumen, onVolver, onTurno }) {
  const toast = useToast();
  const [v, setV] = useState(null);
  const [lectura, setLectura] = useState({ km: '', horas: '' });
  const [guardando, setGuardando] = useState(false);
  const [errores, setErrores] = useState({});

  useEffect(() => {
    api.get(`/portal/vehiculos/${id}`).then(setV).catch((e) => toast.error(e.message));
  }, [id, toast]);

  if (!v) return <PantallaCarga />;

  const cargarLectura = async () => {
    setGuardando(true);
    setErrores({});
    try {
      const n = await api.post(`/portal/vehiculos/${id}/lecturas`, { km: lectura.km || undefined, horas: lectura.horas || undefined });
      setV(n);
      setLectura({ km: '', horas: '' });
      toast.ok('Lectura guardada');
    } catch (e) {
      setErrores(e.campos || {});
      toast.error(e.message);
    } finally {
      setGuardando(false);
    }
  };

  const abierta = v.ordenes.find((o) => !o.es_final);

  return (
    <div className="space-y-4">
      <button onClick={onVolver} className="inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
        <ArrowLeft className="h-4 w-4" /> Vehículos
      </button>
      <div className="card p-5">
        <h1 className="text-xl font-bold">
          <span className="font-mono">{v.dominio || 'S/D'}</span> · {v.marca} {v.modelo} {v.anio || ''}
        </h1>
        <p className="text-sm text-slate-500">
          {[v.familia_nombre, v.usa_km && km(v.km_actual), v.usa_horas && horas(v.horas_actual), v.fecha_ultima_lectura && `última lectura ${fecha(v.fecha_ultima_lectura)}`, v.centro_costo].filter(Boolean).join(' · ')}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {resumen?.portal?.turnos_online && (
            <button className="btn-primary" onClick={() => onTurno(v.id)}>
              <CalendarPlus className="h-4 w-4" /> Pedir turno
            </button>
          )}
          {abierta?.token && (
            <a className="btn-secondary" href={`/s/${abierta.token}`} target="_blank" rel="noreferrer">
              <ExternalLink className="h-4 w-4" /> Ver orden en curso
            </a>
          )}
        </div>
      </div>

      {resumen?.portal?.carga_lecturas && (v.usa_km || v.usa_horas) && (
        <div className="card p-5">
          <h2 className="mb-3 flex items-center gap-2 font-semibold">
            <Gauge className="h-5 w-5 text-brand-600" /> Cargar kilometraje {v.usa_horas ? '/ horas' : ''}
          </h2>
          <div className="flex flex-wrap items-end gap-2">
            {v.usa_km && <Campo className="w-40" label="Km actuales" type="number" inputMode="numeric" value={lectura.km} onChange={(e) => setLectura({ ...lectura, km: e.target.value })} error={errores.km} />}
            {v.usa_horas && <Campo className="w-40" label="Horas de motor" type="number" inputMode="decimal" value={lectura.horas} onChange={(e) => setLectura({ ...lectura, horas: e.target.value })} error={errores.horas} />}
            <button className="btn-primary" disabled={guardando || (!lectura.km && !lectura.horas)} onClick={cargarLectura}>
              {guardando && <Spinner className="h-4 w-4" />} Guardar
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-500">Con la lectura actualizada calculamos cuándo te toca el próximo service.</p>
        </div>
      )}

      <div className="card">
        <h2 className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5 font-semibold dark:border-slate-800">
          <Wrench className="h-5 w-5 text-brand-600" /> Próximos services
        </h2>
        {v.mantenimiento.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">Sin plan de mantenimiento cargado.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {v.mantenimiento.map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-5 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{t.descripcion}</span>
                  <span className="block text-sm text-slate-500">
                    {[t.proximo_km != null && `a los ${km(t.proximo_km)}`, t.proximas_horas != null && `a las ${horas(t.proximas_horas)}`, t.proxima_fecha && `antes del ${fecha(t.proxima_fecha)}`].filter(Boolean).join(' · ') || '—'}
                  </span>
                </span>
                <Badge tono={TONO_MANT[t.estado]}>{NOMBRE_MANT[t.estado] || t.estado}</Badge>
              </li>
            ))}
          </ul>
        )}
      </div>

      {v.turnos.length > 0 && (
        <div className="card">
          <h2 className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5 font-semibold dark:border-slate-800">
            <CalendarDays className="h-5 w-5 text-brand-600" /> Turnos
          </h2>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {v.turnos.map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-5 py-3">
                <span className="flex-1">
                  {fecha(t.inicio, true)}
                  {t.servicio && <span className="text-slate-500"> · {t.servicio}</span>}
                </span>
                <Badge tono={ESTADO_TURNO[t.estado][1]}>{ESTADO_TURNO[t.estado][0]}</Badge>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="card">
        <h2 className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5 font-semibold dark:border-slate-800">
          <FileCheck2 className="h-5 w-5 text-brand-600" /> Documentación
        </h2>
        {v.documentos.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">Sin documentación cargada.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {v.documentos.map((d) => (
              <li key={d.id} className="flex items-center gap-3 px-5 py-3">
                <span className="flex-1">
                  <span className="block font-medium">{d.tipo}</span>
                  <span className="block text-sm text-slate-500">{[d.entidad, d.numero].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="text-sm">{fecha(d.fecha_vencimiento)}</span>
                <Badge tono={ESTADO_DOC[d.estado]?.tono}>{ESTADO_DOC[d.estado]?.nombre}</Badge>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="card">
        <h2 className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5 font-semibold dark:border-slate-800">
          <History className="h-5 w-5 text-brand-600" /> Historial en el taller
        </h2>
        {v.ordenes.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">Todavía no hay órdenes.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {v.ordenes.map((o) => (
              <li key={o.id}>
                <a href={o.token ? `/s/${o.token}` : undefined} target="_blank" rel="noreferrer" className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">
                      OT #{o.numero} · {TIPOS_ORDEN[o.tipo]}
                    </span>
                    <span className="block truncate text-sm text-slate-500">
                      {fecha(o.fecha_ingreso)}
                      {o.km_ingreso != null && ` · ${km(o.km_ingreso)}`}
                      {o.problema_reportado && ` · ${o.problema_reportado}`}
                    </span>
                  </span>
                  <Badge tono={o.estado_color}>{o.estado}</Badge>
                  {Number(o.total) > 0 && <span className="hidden font-semibold tabular-nums sm:block">{dinero(o.total)}</span>}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// ================================================================ secciones
function Inicio({ resumen, vehiculos, onAbrir, irA }) {
  const c = resumen.contadores;
  return (
    <div className="space-y-4">
      {resumen.empresas
        .filter((e) => e.tipo === 'empresa')
        .map((e) => (
          <div key={e.cliente_id} className="card flex items-center gap-3 p-4">
            <Building2 className="h-6 w-6 text-brand-600" />
            <span className="flex-1">
              <span className="block font-semibold">{e.empresa}</span>
              <span className="block text-sm text-slate-500">
                {e.centro_costo ? `Centro de costo: ${e.centro_costo} · ` : ''}
                {Number(e.limite_aprobacion) > 0 ? `Aprobás hasta ${dinero(e.limite_aprobacion)}` : 'Sin límite de aprobación'}
              </span>
            </span>
          </div>
        ))}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Contador icono={Car} label="Vehículos" valor={c.vehiculos} tono="bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" onClick={() => irA('vehiculos')} />
        <Contador icono={Wrench} label="En el taller" valor={c.en_taller} tono="bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-400" onClick={() => irA('vehiculos')} />
        <Contador icono={FileText} label="Presupuestos para aprobar" valor={c.presupuestos_pendientes} tono="bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400" onClick={() => irA('presupuestos')} />
        <Contador
          icono={AlertTriangle}
          label="Vencimientos"
          valor={c.alertas_documentacion + c.alertas_mantenimiento}
          tono="bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400"
          onClick={() => irA('vencimientos')}
        />
      </div>
      {vehiculos.some((v) => v.orden_abierta) && (
        <div className="card">
          <h2 className="border-b border-slate-100 px-4 py-3 font-semibold dark:border-slate-800">En el taller ahora</h2>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {vehiculos
              .filter((v) => v.orden_abierta)
              .map((v) => (
                <FilaVehiculo key={v.id} v={v} onAbrir={onAbrir} />
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ListaVehiculos({ vehiculos, onAbrir }) {
  const [q, setQ] = useState('');
  const filtrados = vehiculos.filter((v) => !q || `${v.dominio} ${v.marca} ${v.modelo} ${v.centro_costo || ''}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="space-y-3">
      {vehiculos.length > 6 && <input className="input" placeholder="Buscar patente, marca, modelo…" value={q} onChange={(e) => setQ(e.target.value)} />}
      <div className="card">
        {filtrados.length === 0 ? (
          <Vacio icono={Car} titulo="Sin vehículos" texto="Si falta alguno, avisale al taller." />
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtrados.map((v) => (
              <FilaVehiculo key={v.id} v={v} onAbrir={onAbrir} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function MisTurnos({ resumen, onPedir, recarga }) {
  const toast = useToast();
  const confirmar = useConfirm();
  const [turnos, setTurnos] = useState(null);
  const cargar = useCallback(() => api.get('/portal/turnos').then(setTurnos).catch((e) => toast.error(e.message)), [toast]);
  useEffect(() => {
    cargar();
  }, [cargar, recarga]);
  const cancelar = async (t) => {
    if (!(await confirmar({ titulo: 'Cancelar turno', texto: `¿Cancelás el turno del ${fecha(t.inicio, true)}?`, boton: 'Cancelar turno', peligro: true }))) return;
    try {
      await api.post(`/portal/turnos/${t.id}/cancelar`);
      toast.ok('Turno cancelado');
      cargar();
    } catch (e) {
      toast.error(e.message);
    }
  };
  const ahora = Date.now();
  return (
    <div className="space-y-3">
      {resumen.portal.turnos_online ? (
        <button className="btn-primary w-full sm:w-auto" onClick={() => onPedir()}>
          <CalendarPlus className="h-4 w-4" /> Pedir turno
        </button>
      ) : (
        <p className="card p-4 text-sm text-slate-500">Para pedir turno comunicate con el taller.</p>
      )}
      <div className="card">
        {!turnos ? (
          <PantallaCarga />
        ) : turnos.length === 0 ? (
          <Vacio icono={CalendarDays} titulo="Sin turnos" texto="Acá vas a ver los turnos de tus vehículos." />
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {turnos.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{fecha(t.inicio, true)}</span>
                  <span className="block truncate text-sm text-slate-500">
                    {t.dominio} · {t.marca} {t.modelo}
                    {t.servicio && ` · ${t.servicio}`}
                  </span>
                </span>
                <Badge tono={ESTADO_TURNO[t.estado][1]}>{ESTADO_TURNO[t.estado][0]}</Badge>
                {['pendiente', 'confirmado'].includes(t.estado) && new Date(t.inicio).getTime() > ahora && (
                  <button className="btn-ghost text-red-600" onClick={() => cancelar(t)}>
                    Cancelar
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Vencimientos({ onAbrir }) {
  const toast = useToast();
  const [d, setD] = useState(null);
  useEffect(() => {
    api.get('/portal/vencimientos').then(setD).catch((e) => toast.error(e.message));
  }, [toast]);
  if (!d) return <PantallaCarga />;
  if (!d.documentos.length && !d.mantenimiento.length)
    return (
      <div className="card">
        <Vacio icono={CheckCircle2} titulo="Todo al día" texto="No hay documentación ni services vencidos o por vencer." />
      </div>
    );
  return (
    <div className="space-y-4">
      {d.documentos.length > 0 && (
        <div className="card">
          <h2 className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 font-semibold dark:border-slate-800">
            <FileCheck2 className="h-5 w-5 text-brand-600" /> Documentación
          </h2>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {d.documentos.map((x) => (
              <li key={x.id}>
                <button onClick={() => onAbrir(x.vehiculo_id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{x.tipo}</span>
                    <span className="block text-sm text-slate-500">
                      <span className="font-mono">{x.dominio}</span> · {x.marca} {x.modelo}
                    </span>
                  </span>
                  <span className="text-right text-sm">
                    {fecha(x.fecha_vencimiento)}
                    <span className={cx('block text-xs', x.dias < 0 ? 'text-red-600' : 'text-slate-500')}>{x.dias < 0 ? `venció hace ${-x.dias} días` : x.dias === 0 ? 'vence hoy' : `en ${x.dias} días`}</span>
                  </span>
                  <Badge tono={x.estado === 'vencido' ? 'red' : x.estado === 'proximo' ? 'amber' : 'emerald'}>{x.estado === 'vencido' ? 'Vencido' : x.estado === 'proximo' ? 'Por vencer' : 'Vigente'}</Badge>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {d.mantenimiento.length > 0 && (
        <div className="card">
          <h2 className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 font-semibold dark:border-slate-800">
            <Wrench className="h-5 w-5 text-brand-600" /> Mantenimiento
          </h2>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {d.mantenimiento.map((x) => (
              <li key={x.id}>
                <button onClick={() => onAbrir(x.vehiculo_id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{x.descripcion}</span>
                    <span className="block text-sm text-slate-500">
                      <span className="font-mono">{x.dominio}</span> · {x.marca} {x.modelo}
                      {x.proximo_km != null && ` · a los ${km(x.proximo_km)}`}
                      {x.proxima_fecha && ` · ${fecha(x.proxima_fecha)}`}
                    </span>
                  </span>
                  <Badge tono={TONO_MANT[x.estado]}>{NOMBRE_MANT[x.estado]}</Badge>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function PresupuestosFlota() {
  const toast = useToast();
  const [estado, setEstado] = useState('pendientes');
  const [res, setRes] = useState(null);
  const [abierto, setAbierto] = useState(null);

  const cargar = useCallback(() => {
    setRes(null);
    api.get('/portal/presupuestos', { estado }).then(setRes).catch((e) => toast.error(e.message));
  }, [estado, toast]);
  useEffect(cargar, [cargar]);

  if (abierto) {
    return (
      <PresupuestoFlota
        id={abierto}
        onVolver={() => {
          setAbierto(null);
          cargar();
        }}
      />
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex gap-2 overflow-x-auto">
        {[
          ['pendientes', 'Para aprobar'],
          ['', 'Todos'],
        ].map(([v, l]) => (
          <button
            key={v}
            onClick={() => setEstado(v)}
            className={cx('min-h-[40px] shrink-0 rounded-full border px-4 text-sm font-medium', estado === v ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300' : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900')}
          >
            {l}
          </button>
        ))}
      </div>
      <div className="card">
        {!res ? (
          <PantallaCarga />
        ) : res.data.length === 0 ? (
          <Vacio icono={FileText} titulo={estado ? 'No hay presupuestos para aprobar' : 'Todavía no hay presupuestos'} texto="Cuando el taller te mande uno, aparece acá." />
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {res.data.map((p) => (
              <li key={p.id}>
                <button onClick={() => setAbierto(p.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <FileText className="h-6 w-6 shrink-0 text-slate-400" />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">#{p.numero}</span>
                      <Badge tono={ESTADOS_PRESUPUESTO[p.estado]?.tono}>{ESTADOS_PRESUPUESTO[p.estado]?.nombre}</Badge>
                    </span>
                    <span className="block truncate text-sm text-slate-500">
                      {p.dominio ? `${p.dominio} · ${p.marca} ${p.modelo}` : p.cliente} · {fecha(p.created_at)}
                    </span>
                  </span>
                  <span className="font-semibold tabular-nums">{dinero(p.total)}</span>
                  <ChevronRight className="h-5 w-5 text-slate-300" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function PresupuestosCliente() {
  const toast = useToast();
  const [lista, setLista] = useState(null);
  useEffect(() => {
    api.get('/portal/mis-presupuestos').then(setLista).catch((e) => toast.error(e.message));
  }, [toast]);
  return (
    <div className="card">
      {!lista ? (
        <PantallaCarga />
      ) : lista.length === 0 ? (
        <Vacio icono={FileText} titulo="Sin presupuestos" texto="Cuando el taller te mande un presupuesto, lo vas a ver acá." />
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {lista.map((p) => (
            <li key={p.id}>
              <a href={`/p/${p.token}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <FileText className="h-6 w-6 shrink-0 text-slate-400" />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">#{p.numero}</span>
                    <Badge tono={ESTADOS_PRESUPUESTO[p.estado]?.tono}>{p.estado === 'enviado' ? 'Esperando tu respuesta' : ESTADOS_PRESUPUESTO[p.estado]?.nombre}</Badge>
                  </span>
                  <span className="block truncate text-sm text-slate-500">
                    {p.dominio} · {p.marca} {p.modelo} · {fecha(p.fecha)}
                  </span>
                </span>
                <span className="font-semibold tabular-nums">{dinero(p.total)}</span>
                <ChevronRight className="h-5 w-5 text-slate-300" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Costos() {
  const toast = useToast();
  const hoy = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' });
  const [f, setF] = useState({ desde: `${hoy.slice(0, 4)}-01-01`, hasta: hoy });
  const [r, setR] = useState(null);
  useEffect(() => {
    api.get('/portal/costos', f).then(setR).catch((e) => toast.error(e.message));
  }, [f, toast]);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <input type="date" className="input w-auto" value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value })} aria-label="Desde" />
        <span className="text-slate-500">al</span>
        <input type="date" className="input w-auto" value={f.hasta} onChange={(e) => setF({ ...f, hasta: e.target.value })} aria-label="Hasta" />
      </div>
      {!r ? (
        <PantallaCarga />
      ) : r.filas.length === 0 ? (
        <div className="card">
          <Vacio icono={BarChart3} titulo="Sin trabajos en el período" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="card p-4">
              <p className="text-sm text-slate-500">Gasto total (con IVA)</p>
              <p className="text-2xl font-bold tabular-nums">{dinero(r.totales.total)}</p>
            </div>
            <div className="card p-4">
              <p className="text-sm text-slate-500">Órdenes</p>
              <p className="text-2xl font-bold tabular-nums">{r.totales.ordenes}</p>
            </div>
          </div>
          <div className="card overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Vehículo</th>
                  <th className="text-right">Órdenes</th>
                  <th className="text-right">Total</th>
                  <th className="text-right">Km</th>
                  <th className="text-right">$/km</th>
                  <th className="text-right">$/hora</th>
                </tr>
              </thead>
              <tbody>
                {r.filas.map((v) => (
                  <tr key={v.id}>
                    <td className="font-medium">{v.vehiculo}</td>
                    <td className="text-right tabular-nums">{v.ordenes}</td>
                    <td className="text-right tabular-nums">{dinero(v.total)}</td>
                    <td className="text-right tabular-nums">{v.km != null ? numero(v.km) : '—'}</td>
                    <td className="text-right tabular-nums">{v.costo_km != null ? dinero(v.costo_km) : '—'}</td>
                    <td className="text-right tabular-nums">{v.costo_hora != null ? dinero(v.costo_hora) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">{r.nota}</p>
        </>
      )}
    </div>
  );
}

// ================================================================ portal
export default function Portal() {
  const { usuario, logout } = useAuth();
  const [resumen, setResumen] = useState(null);
  const [vehiculos, setVehiculos] = useState([]);
  const [tab, setTab] = useState('inicio');
  const [vehiculo, setVehiculo] = useState(null);
  const [turno, setTurno] = useState(null);
  const [recargaTurnos, setRecargaTurnos] = useState(0);
  const [error, setError] = useState('');
  const esFlota = usuario.rol === 'flota';

  const cargar = useCallback(() => {
    Promise.all([api.get('/portal/resumen'), api.get('/portal/vehiculos')])
      .then(([r, v]) => {
        setResumen(r);
        setVehiculos(v);
      })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(cargar, [cargar]);

  const tabs = [
    { id: 'inicio', label: 'Inicio', icono: Home },
    { id: 'vehiculos', label: 'Vehículos', icono: Car },
    { id: 'turnos', label: 'Turnos', icono: CalendarDays },
    { id: 'vencimientos', label: 'Vencimientos', icono: AlertTriangle },
    { id: 'presupuestos', label: 'Presupuestos', icono: FileText, badge: resumen?.contadores.presupuestos_pendientes },
    ...(esFlota ? [{ id: 'costos', label: 'Costos', icono: BarChart3 }] : []),
  ];
  const irA = (t) => {
    setVehiculo(null);
    setTab(t);
  };

  return (
    <div className="min-h-screen">
      <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900">
        <Logo />
        <div className="flex items-center gap-1">
          <BotonTema />
          <button onClick={logout} className="btn-ghost">
            <LogOut className="h-5 w-5" /> Salir
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-6">
        <p className="mb-4 text-lg font-semibold">Hola, {usuario.nombre.split(' ')[0]}</p>
        {error ? (
          <div className="card">
            <Vacio icono={AlertTriangle} titulo="No pudimos abrir el portal" texto={error} />
          </div>
        ) : !resumen ? (
          <PantallaCarga />
        ) : (
          <>
            <Tabs tabs={tabs} activa={tab} onCambiar={irA} />
            {vehiculo ? (
              <VehiculoPortal id={vehiculo} resumen={resumen} onVolver={() => setVehiculo(null)} onTurno={(id) => setTurno({ vehiculo: id })} />
            ) : (
              <>
                {tab === 'inicio' && <Inicio resumen={resumen} vehiculos={vehiculos} onAbrir={setVehiculo} irA={irA} />}
                {tab === 'vehiculos' && <ListaVehiculos vehiculos={vehiculos} onAbrir={setVehiculo} />}
                {tab === 'turnos' && <MisTurnos resumen={resumen} onPedir={() => setTurno({})} recarga={recargaTurnos} />}
                {tab === 'vencimientos' && <Vencimientos onAbrir={setVehiculo} />}
                {tab === 'presupuestos' && (esFlota ? <PresupuestosFlota /> : <PresupuestosCliente />)}
                {tab === 'costos' && esFlota && <Costos />}
              </>
            )}
          </>
        )}
      </main>
      {turno && vehiculos.length > 0 && (
        <PedirTurno
          vehiculos={vehiculos}
          vehiculoInicial={turno.vehiculo}
          onCerrar={() => setTurno(null)}
          onListo={() => {
            setTurno(null);
            setRecargaTurnos((n) => n + 1);
            cargar();
          }}
        />
      )}
    </div>
  );
}
