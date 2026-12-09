import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, FileText, ChevronRight, Shapes, User } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ICONOS_FAMILIA } from '../../config/nav';
import { ESTADOS_PRESUPUESTO } from '../../lib/etiquetas';
import { Badge, Campo, Modal, PageHeader, Paginacion, PantallaCarga, Spinner, Vacio } from '../../components/ui';
import { Autocompletar, Buscador } from '../../components/ui/extra';
import { cx, dinero, fecha } from '../../lib/format';

const FILTROS = [
  { valor: '', label: 'Todos' },
  { valor: 'pendientes', label: 'Pendientes' },
  { valor: 'enviado', label: 'Esperando respuesta' },
  { valor: 'aprobado', label: 'Aprobados' },
  { valor: 'aprobado_parcial', label: 'En parte' },
  { valor: 'rechazado', label: 'Rechazados' },
  { valor: 'vencido', label: 'Vencidos' },
];

/** Presupuesto suelto: se elige un vehículo (y con él el cliente) o solo el cliente */
function NuevoPresupuesto({ onCerrar }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [modo, setModo] = useState('vehiculo');
  const [vehiculo, setVehiculo] = useState(null);
  const [cliente, setCliente] = useState(null);
  const [notas, setNotas] = useState('');
  const [guardando, setGuardando] = useState(false);

  const crear = async () => {
    setGuardando(true);
    try {
      const body = modo === 'vehiculo' ? { vehiculo_id: vehiculo?.id, cliente_id: vehiculo?.cliente_id } : { cliente_id: cliente?.id };
      const p = await api.post('/presupuestos', { ...body, notas });
      navigate(`/presupuestos/${p.id}`);
    } catch (e) {
      toast.error(e.message);
      setGuardando(false);
    }
  };

  const elegido = modo === 'vehiculo' ? vehiculo : cliente;
  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo="Nuevo presupuesto"
      pie={
        <>
          <button className="btn-secondary" onClick={onCerrar}>Cancelar</button>
          <button className="btn-primary" onClick={crear} disabled={!elegido || guardando}>
            {guardando && <Spinner className="h-4 w-4 text-white" />} Crear y cargar ítems
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-500">
          Para presupuestar un vehículo que ya está en el taller, crealo desde su <b>orden de trabajo</b>: lo aprobado pasa solo a la orden.
        </p>
        <div className="grid grid-cols-2 gap-2">
          {[
            ['vehiculo', 'Para un vehículo'],
            ['cliente', 'Solo cliente'],
          ].map(([v, l]) => (
            <button
              key={v}
              type="button"
              onClick={() => setModo(v)}
              className={cx('min-h-[44px] rounded-xl border text-sm font-medium', modo === v ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300' : 'border-slate-200 dark:border-slate-700')}
            >
              {l}
            </button>
          ))}
        </div>
        {modo === 'vehiculo' ? (
          vehiculo ? (
            <Elegido texto={`${vehiculo.dominio || 'S/D'} · ${vehiculo.marca} ${vehiculo.modelo}`} sub={vehiculo.cliente} onCambiar={() => setVehiculo(null)} icono={ICONOS_FAMILIA[vehiculo.familia] || Shapes} />
          ) : (
            <Autocompletar
              autoFocus
              label="Vehículo"
              placeholder="Patente, cliente, marca o VIN"
              buscar={(q) => api.get('/vehiculos', { q, pageSize: 8 }).then((r) => r.data)}
              onElegir={setVehiculo}
              renderItem={(v) => (
                <span className="text-sm">
                  <b className="font-mono">{v.dominio || 'S/D'}</b> · {v.marca} {v.modelo}
                  <span className="block text-xs text-slate-500">{v.cliente}</span>
                </span>
              )}
            />
          )
        ) : cliente ? (
          <Elegido texto={cliente.nombre} sub={cliente.doc_numero} onCambiar={() => setCliente(null)} icono={User} />
        ) : (
          <Autocompletar
            autoFocus
            label="Cliente"
            placeholder="Nombre, DNI/CUIT o teléfono"
            buscar={(q) => api.get('/clientes', { q, pageSize: 8 }).then((r) => r.data)}
            onElegir={setCliente}
            renderItem={(c) => (
              <span className="text-sm">
                <b>{c.nombre}</b>
                <span className="block text-xs text-slate-500">{[c.doc_numero, c.telefono].filter(Boolean).join(' · ')}</span>
              </span>
            )}
          />
        )}
        <Campo as="textarea" rows={3} label="Observaciones para el cliente (opcional)" value={notas} onChange={(e) => setNotas(e.target.value)} />
      </div>
    </Modal>
  );
}

function Elegido({ texto, sub, onCambiar, icono: I }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-800/50">
      <I className="h-5 w-5 text-slate-400" />
      <span className="flex-1">
        <span className="block font-medium">{texto}</span>
        {sub && <span className="block text-xs text-slate-500">{sub}</span>}
      </span>
      <button className="btn-ghost min-h-0 px-2 py-1 text-xs" onClick={onCambiar}>
        Cambiar
      </button>
    </div>
  );
}

export default function Presupuestos() {
  const { puede } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [res, setRes] = useState(null);
  const [conteo, setConteo] = useState({});
  const [nuevo, setNuevo] = useState(false);
  const filtros = { estado: params.get('estado') || '', q: params.get('q') || '', page: Number(params.get('page')) || 1 };
  const setFiltro = (k, v) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    if (k !== 'page') p.delete('page');
    setParams(p, { replace: true });
  };

  const cargar = useCallback(() => {
    api.get('/presupuestos', filtros).then(setRes).catch((e) => toast.error(e.message));
  }, [params.toString()]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(cargar, [cargar]);
  useEffect(() => {
    api.get('/presupuestos/conteo').then(setConteo).catch(() => {});
  }, []);

  const n = (v) => (v === 'pendientes' ? (conteo.borrador || 0) + (conteo.enviado || 0) : conteo[v]);

  return (
    <>
      <PageHeader
        titulo="Presupuestos"
        subtitulo="Armalos, mandá el link y el cliente aprueba ítem por ítem"
        acciones={
          puede('presupuestos.editar') && (
            <button className="btn-primary" onClick={() => setNuevo(true)}>
              <Plus className="h-5 w-5" /> Nuevo presupuesto
            </button>
          )
        }
      />
      <div className="-mx-4 mb-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="flex gap-2">
          {FILTROS.map((f) => (
            <button
              key={f.valor}
              onClick={() => setFiltro('estado', f.valor)}
              className={cx(
                'flex min-h-[40px] shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium',
                filtros.estado === f.valor ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300' : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
              )}
            >
              {f.label}
              {f.valor && n(f.valor) > 0 && <span className="rounded-full bg-slate-100 px-1.5 text-xs dark:bg-slate-800">{n(f.valor)}</span>}
            </button>
          ))}
        </div>
      </div>
      <div className="card">
        <div className="border-b border-slate-100 p-4 dark:border-slate-800">
          <Buscador placeholder="Cliente, patente o número" valor={filtros.q} onCambiar={(q) => setFiltro('q', q)} />
        </div>
        {!res ? (
          <PantallaCarga />
        ) : res.data.length === 0 ? (
          <Vacio icono={FileText} titulo="No hay presupuestos" texto={filtros.q || filtros.estado ? 'Probá con otro filtro.' : 'Creá uno desde una orden de trabajo o con el botón "Nuevo presupuesto".'} />
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {res.data.map((p) => {
              const e = ESTADOS_PRESUPUESTO[p.estado] || {};
              const vencePronto = p.estado === 'enviado' && p.fecha_vencimiento && new Date(`${p.fecha_vencimiento}T23:59:59`) - new Date() < 2 * 864e5;
              return (
                <li key={p.id}>
                  <Link to={`/presupuestos/${p.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800">
                      <FileText className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">
                          #{p.numero}
                          {p.version > 1 && <span className="text-slate-400"> v{p.version}</span>}
                        </span>
                        <Badge tono={e.tono}>{e.nombre}</Badge>
                        {p.orden_numero && <span className="text-xs text-slate-500">OT #{p.orden_numero}</span>}
                      </span>
                      <span className="block truncate text-sm text-slate-500">
                        {p.cliente}
                        {p.dominio && ` · ${p.dominio} ${p.marca} ${p.modelo}`}
                      </span>
                      <span className={cx('block text-xs', vencePronto ? 'font-medium text-amber-600' : 'text-slate-400')}>
                        {fecha(p.created_at)}
                        {p.estado === 'enviado' && p.fecha_vencimiento && ` · vence ${fecha(p.fecha_vencimiento)}`}
                      </span>
                    </span>
                    <span className="text-right font-semibold tabular-nums">{dinero(p.total)}</span>
                    <ChevronRight className="h-5 w-5 shrink-0 text-slate-300" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {res && <Paginacion {...res} onCambiar={(page) => setFiltro('page', String(page))} />}
      </div>
      {nuevo && <NuevoPresupuesto onCerrar={() => setNuevo(false)} />}
    </>
  );
}
