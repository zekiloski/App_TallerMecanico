import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ClipboardList,
  Wrench,
  Stethoscope,
  ClipboardCheck,
  Camera,
  Timer,
  History,
  Settings2,
  FileDown,
  MessageCircle,
  ArrowRight,
  Shapes,
  Phone,
  CalendarClock,
  Lock,
  FileText,
  ShoppingCart,
  Plus,
  CircleDot,
  BellRing,
  Wallet,
  Link2,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useCatalogos } from '../../context/CatalogosContext';
import { ICONOS_FAMILIA } from '../../config/nav';
import { ESTADOS_COMPRA, ESTADOS_PRESUPUESTO, linkWhatsapp, PRIORIDADES, TIPOS_ORDEN } from '../../lib/etiquetas';
import { useToast } from '../../context/ToastContext';
import { Badge, PantallaCarga, Vacio } from '../../components/ui';
import { Panel, Tabs, Volver } from '../../components/ui/extra';
import Fotos from '../../components/archivos/Fotos';
import PanelMantenimiento from '../../components/mantenimiento/PanelMantenimiento';
import PanelNeumaticos from '../../components/neumaticos/PanelNeumaticos';
import PanelCobros from '../../components/caja/PanelCobros';
import ModalAviso from '../../components/avisos/ModalAviso';
import { cx, dinero, fecha, horas, km } from '../../lib/format';
import ItemsOrden from './ItemsOrden';
import { Cronometro, ModalEstado, PanelDatos, PanelDiagnostico, PanelHistorial, PanelRecepcion, PanelTiempos } from './PanelesOrden';

/** Barra de progreso de estados (sin "Cancelado") */
function Progreso({ orden, estados }) {
  const lista = estados.filter((e) => e.codigo !== 'cancelado');
  const actual = lista.findIndex((e) => e.id === orden.estado_id);
  if (orden.estado_codigo === 'cancelado') {
    return <div className="rounded-xl bg-red-50 px-4 py-2 text-sm font-medium text-red-700 dark:bg-red-500/10 dark:text-red-300">Orden cancelada</div>;
  }
  return (
    <div className="flex gap-1" aria-label={`Estado: ${orden.estado}`}>
      {lista.map((e, i) => (
        <div key={e.id} className="flex-1" title={e.nombre}>
          <div className={cx('h-2 rounded-full', i <= actual ? 'bg-brand-500' : 'bg-slate-200 dark:bg-slate-800')} />
          <p className={cx('mt-1.5 hidden truncate text-[11px] lg:block', i === actual ? 'font-semibold text-brand-700 dark:text-brand-400' : 'text-slate-400')}>{e.nombre}</p>
        </div>
      ))}
    </div>
  );
}

/** Presupuestos de la orden y pedidos de repuestos a proveedores */
function PanelPresupuestos({ orden, editable }) {
  const { puede } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [creando, setCreando] = useState(false);

  const nuevoPresupuesto = async () => {
    setCreando(true);
    try {
      const p = await api.post('/presupuestos', { orden_id: orden.id });
      navigate(`/presupuestos/${p.id}`);
    } catch (e) {
      toast.error(e.message);
      setCreando(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel
        titulo="Presupuestos"
        icono={FileText}
        sinPadding
        accion={
          editable &&
          puede('presupuestos.editar') && (
            <button className="btn-primary min-h-[40px]" onClick={nuevoPresupuesto} disabled={creando}>
              <Plus className="h-4 w-4" /> Nuevo
            </button>
          )
        }
      >
        {orden.presupuestos.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">Armá un presupuesto con lo que encontraste en el diagnóstico. Cuando el cliente lo apruebe, los ítems pasan solos a esta orden.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {orden.presupuestos.map((p) => (
              <li key={p.id}>
                <Link to={`/presupuestos/${p.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <span className="flex-1">
                    <span className="font-medium">
                      #{p.numero}
                      {p.version > 1 && ` v${p.version}`}
                    </span>
                    <span className="block text-xs text-slate-500">{fecha(p.created_at)}</span>
                  </span>
                  <Badge tono={ESTADOS_PRESUPUESTO[p.estado]?.tono}>{ESTADOS_PRESUPUESTO[p.estado]?.nombre}</Badge>
                  {p.total != null && <span className="w-28 text-right font-semibold tabular-nums">{dinero(p.total)}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel
        titulo="Pedidos de repuestos"
        icono={ShoppingCart}
        sinPadding
        accion={
          editable &&
          puede('compras.editar') && (
            <Link to={`/compras/nueva?orden_id=${orden.id}`} className="btn-secondary min-h-[40px]">
              <Plus className="h-4 w-4" /> Pedir repuestos
            </Link>
          )
        }
      >
        {orden.compras.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">¿Falta un repuesto? Hacé un pedido urgente al proveedor: la orden pasa a "Esperando repuestos" y queda registrado cuando llega.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {orden.compras.map((c) => (
              <li key={c.id}>
                <Link to={puede('compras.ver') ? `/compras/${c.id}` : '#'} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <span className="flex-1">
                    <span className="font-medium">OC #{c.numero}</span>
                    <span className="block text-xs text-slate-500">
                      {c.proveedor} · {fecha(c.fecha)}
                    </span>
                  </span>
                  {!!c.urgente && <Badge tono="red">Urgente</Badge>}
                  <Badge tono={ESTADOS_COMPRA[c.estado]?.tono}>{ESTADOS_COMPRA[c.estado]?.nombre}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

export default function OrdenDetalle() {
  const { id } = useParams();
  const { puede } = useAuth();
  const { catalogos } = useCatalogos();
  const [orden, setOrden] = useState(null);
  const [error, setError] = useState('');
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') || 'trabajo';
  const setTab = (t) => setSp({ tab: t }, { replace: true });
  const toast = useToast();
  const [modalEstado, setModalEstado] = useState(null);
  const [aviso, setAviso] = useState(false);

  const cargar = useCallback(() => {
    api.get(`/ordenes/${id}`).then(setOrden).catch((e) => setError(e.message));
  }, [id]);
  useEffect(cargar, [cargar]);

  if (error) return <Vacio icono={ClipboardList} titulo="No se pudo abrir la orden" texto={error} accion={<Link to="/ordenes" className="btn-secondary">Volver</Link>} />;
  if (!orden || !catalogos) return <PantallaCarga />;

  const editable = !orden.es_final && puede('ordenes.editar');
  const v = orden.vehiculo;
  const Icono = ICONOS_FAMILIA[v.familia] || Shapes;
  const estadoActual = catalogos.estados.find((e) => e.id === orden.estado_id);
  const siguiente = catalogos.estados.find((e) => e.orden > (estadoActual?.orden ?? 0) && e.codigo !== 'cancelado');
  const wa = linkWhatsapp(
    orden.cliente.whatsapp || orden.cliente.telefono,
    `Hola ${orden.cliente.nombre.split(' ')[0]}, te escribimos del taller por tu ${v.marca} ${v.modelo} (${v.dominio || ''}). Estado de la orden #${orden.numero}: ${orden.estado}.`
  );

  const copiarSeguimiento = async () => {
    try {
      const { url } = await api.get(`/ordenes/${orden.id}/seguimiento`);
      await navigator.clipboard?.writeText(url).catch(() => {});
      toast.ok('Link de seguimiento copiado. Pegalo en WhatsApp o en un email.');
    } catch (e) {
      toast.error(e.message);
    }
  };

  const tabs = [
    { id: 'trabajo', label: 'Trabajos', icono: Wrench, badge: orden.items.length },
    { id: 'diagnostico', label: 'Diagnóstico', icono: Stethoscope, badge: orden.dtc.length },
    { id: 'presupuestos', label: 'Presupuestos y pedidos', icono: FileText, badge: orden.presupuestos.length + orden.compras.length },
    ...(puede('caja.ver') || puede('ordenes.precios') ? [{ id: 'cobros', label: 'Cobros', icono: Wallet }] : []),
    ...(puede('mantenimiento.ver') ? [{ id: 'mantenimiento', label: 'Mantenimiento', icono: CalendarClock }] : []),
    { id: 'neumaticos', label: 'Neumáticos', icono: CircleDot },
    { id: 'recepcion', label: 'Recepción', icono: ClipboardCheck },
    { id: 'fotos', label: 'Fotos', icono: Camera, badge: orden.fotos.length },
    { id: 'tiempos', label: 'Tiempos', icono: Timer },
    { id: 'datos', label: 'Datos', icono: Settings2 },
    { id: 'historial', label: 'Historial', icono: History },
  ];

  return (
    <>
      <Volver to="/ordenes">Órdenes</Volver>

      <div className="card mb-5 p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/10">
            <Icono className="h-8 w-8" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold">OT #{orden.numero}</h1>
              <Badge tono={orden.estado_color}>{orden.estado}</Badge>
              {orden.prioridad !== 'normal' && <Badge tono={PRIORIDADES[orden.prioridad].tono}>{PRIORIDADES[orden.prioridad].nombre}</Badge>}
              <Badge tono="slate">{TIPOS_ORDEN[orden.tipo]}</Badge>
              {!!orden.es_final && (
                <span className="flex items-center gap-1 text-xs text-slate-500">
                  <Lock className="h-3.5 w-3.5" /> Cerrada
                </span>
              )}
            </div>
            <p className="mt-1">
              <Link to={`/vehiculos/${v.id}`} className="font-medium hover:underline">
                <span className="font-mono">{v.dominio || 'S/D'}</span> · {v.marca} {v.modelo} {v.anio || ''}
              </Link>
            </p>
            <p className="text-sm text-slate-500">
              <Link to={`/clientes/${orden.cliente.id}`} className="hover:underline">
                {orden.cliente.nombre}
              </Link>
              {' · '}Ingresó {fecha(orden.fecha_ingreso, true)}
              {orden.km_ingreso != null && ` · ${km(orden.km_ingreso)}`}
              {orden.horas_ingreso != null && ` · ${horas(orden.horas_ingreso)}`}
              {orden.box && ` · ${orden.box}`}
            </p>
            {orden.fecha_prometida && !orden.es_final && (
              <p className={cx('mt-1 flex items-center gap-1 text-sm', new Date(orden.fecha_prometida) < new Date() ? 'font-medium text-red-600' : 'text-slate-500')}>
                <CalendarClock className="h-4 w-4" /> Prometida para {fecha(orden.fecha_prometida, true)}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2 lg:max-w-sm lg:justify-end">
            {puede('ordenes.editar') && siguiente && orden.estado_codigo !== 'cancelado' && orden.estado_codigo !== 'entregado' && (
              <button className="btn-primary" onClick={() => setModalEstado({ inicial: siguiente.id })}>
                {siguiente.nombre} <ArrowRight className="h-4 w-4" />
              </button>
            )}
            {puede('ordenes.editar') && orden.estado_codigo !== 'cancelado' && (
              <button className="btn-secondary" onClick={() => setModalEstado({})}>
                Cambiar estado
              </button>
            )}
            <button className="btn-secondary" onClick={copiarSeguimiento} title="Link para que el cliente siga la orden">
              <Link2 className="h-4 w-4" /> Seguimiento
            </button>
            <a href={`/api/ordenes/${orden.id}/pdf`} target="_blank" rel="noreferrer" className="btn-secondary">
              <FileDown className="h-4 w-4" /> PDF
            </a>
            {orden.estado_codigo === 'listo' && (
              <button className="btn-secondary" onClick={() => setAviso(true)}>
                <BellRing className="h-4 w-4 text-emerald-600" /> Avisar que está listo
              </button>
            )}
            {wa && (
              <a href={wa} target="_blank" rel="noreferrer" className="btn-secondary" title="Avisar por WhatsApp">
                <MessageCircle className="h-4 w-4 text-emerald-600" /> WhatsApp
              </a>
            )}
            {orden.cliente.telefono && (
              <a href={`tel:${orden.cliente.telefono}`} className="btn-secondary btn-icon" aria-label="Llamar al cliente">
                <Phone className="h-4 w-4" />
              </a>
            )}
          </div>
        </div>
        <div className="mt-5">
          <Progreso orden={orden} estados={catalogos.estados} />
        </div>
      </div>

      <Cronometro orden={orden} onCambio={setOrden} />

      <Tabs tabs={tabs} activa={tab} onCambiar={setTab} />

      {tab === 'trabajo' && <ItemsOrden orden={orden} editable={editable} onCambio={setOrden} />}
      {tab === 'diagnostico' && <PanelDiagnostico key={orden.updated_at} orden={orden} editable={editable} onCambio={setOrden} />}
      {tab === 'presupuestos' && <PanelPresupuestos orden={orden} editable={!orden.es_final} />}
      {tab === 'cobros' && <PanelCobros orden={orden} />}
      {tab === 'mantenimiento' && (
        <PanelMantenimiento vehiculoId={v.id} ordenId={orden.es_final ? undefined : orden.id} kmOrden={orden.km_egreso ?? orden.km_ingreso} horasOrden={orden.horas_egreso ?? orden.horas_ingreso} compacto />
      )}
      {tab === 'neumaticos' && <PanelNeumaticos vehiculoId={v.id} ordenId={orden.es_final ? undefined : orden.id} kmActual={orden.km_egreso ?? orden.km_ingreso} />}
      {tab === 'recepcion' && <PanelRecepcion orden={orden} editable={editable} onCambio={setOrden} />}
      {tab === 'fotos' && (
        <Panel titulo="Fotos de la orden">
          <Fotos fotos={orden.fotos} entidad="ordenes" entidadId={orden.id} onCambio={cargar} editable={editable} />
        </Panel>
      )}
      {tab === 'tiempos' && <PanelTiempos orden={orden} />}
      {tab === 'datos' && <PanelDatos key={orden.updated_at} orden={orden} editable={editable} onCambio={setOrden} />}
      {tab === 'historial' && <PanelHistorial orden={orden} />}

      {aviso && <ModalAviso tipo="orden_lista" id={orden.id} onCerrar={() => setAviso(false)} />}
      {modalEstado && (
        <ModalEstado
          orden={orden}
          inicial={modalEstado.inicial}
          onCerrar={() => setModalEstado(null)}
          onGuardado={(o) => {
            setOrden(o);
            setModalEstado(null);
          }}
        />
      )}
    </>
  );
}
