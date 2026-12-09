import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Car, ClipboardCheck, PenLine, Check, UserPlus, Plus, ArrowRight, ArrowLeft, Shapes, X } from 'lucide-react';
import { api } from '../../lib/api';
import { subirArchivo, dataUrlAFile } from '../../lib/archivos';
import { useToast } from '../../context/ToastContext';
import { useCatalogos } from '../../context/CatalogosContext';
import { ICONOS_FAMILIA } from '../../config/nav';
import { PRIORIDADES, TIPOS_ORDEN } from '../../lib/etiquetas';
import { Campo, PageHeader, PantallaCarga, Spinner } from '../../components/ui';
import { Autocompletar, Opciones, Panel, Volver } from '../../components/ui/extra';
import RecepcionForm from '../../components/recepcion/RecepcionForm';
import FirmaCanvas from '../../components/recepcion/FirmaCanvas';
import Fotos from '../../components/archivos/Fotos';
import { cx, horas, km } from '../../lib/format';
import ClienteForm from '../clientes/ClienteForm';
import VehiculoForm from '../vehiculos/VehiculoForm';

const PASOS = [
  { id: 1, titulo: 'Vehículo', icono: Car },
  { id: 2, titulo: 'Ingreso', icono: ClipboardCheck },
  { id: 3, titulo: 'Recepción y firma', icono: PenLine },
];

function Pasos({ actual }) {
  return (
    <ol className="mb-6 flex items-center gap-2">
      {PASOS.map((p, i) => (
        <li key={p.id} className="flex flex-1 items-center gap-2">
          <span
            className={cx(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold',
              actual > p.id ? 'bg-emerald-500 text-white' : actual === p.id ? 'bg-brand-600 text-white' : 'bg-slate-200 text-slate-500 dark:bg-slate-800'
            )}
          >
            {actual > p.id ? <Check className="h-5 w-5" /> : p.id}
          </span>
          <span className={cx('hidden text-sm font-medium sm:block', actual === p.id ? '' : 'text-slate-500')}>{p.titulo}</span>
          {i < PASOS.length - 1 && <span className="h-0.5 flex-1 rounded bg-slate-200 dark:bg-slate-800" />}
        </li>
      ))}
    </ol>
  );
}

export default function NuevaOrden() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { catalogos, familiaPorCodigo } = useCatalogos();
  const firmaRef = useRef(null);

  const [paso, setPaso] = useState(1);
  const [vehiculo, setVehiculo] = useState(null);
  const [cargandoVehiculo, setCargandoVehiculo] = useState(!!params.get('vehiculo'));
  const [modal, setModal] = useState(null);
  const [nuevoCliente, setNuevoCliente] = useState(null);
  const [ingreso, setIngreso] = useState({
    tipo: 'reparacion',
    prioridad: 'normal',
    km_ingreso: '',
    horas_ingreso: '',
    problema_reportado: '',
    fecha_prometida: '',
    box_id: '',
    mecanicos: [],
    siniestro: { aseguradora: '', nro_siniestro: '', poliza: '', franquicia: '' },
    forzar_lectura: false,
  });
  const [recepcion, setRecepcion] = useState({ checklist_resultado: {}, danos: [] });
  const [fotos, setFotos] = useState([]);
  const [campos, setCampos] = useState({});
  const [enviando, setEnviando] = useState(false);
  const [ordenAbierta, setOrdenAbierta] = useState(null);

  // Viene de un turno: se precargan box, servicio y notas
  const turnoId = params.get('turno_id');
  useEffect(() => {
    if (!turnoId) return;
    api
      .get(`/turnos/${turnoId}`)
      .then((t) =>
        setIngreso((f) => ({
          ...f,
          box_id: t.box_id ? String(t.box_id) : f.box_id,
          tipo: t.servicio_nombre && /service|mantenimiento|preventivo/i.test(t.servicio_nombre) ? 'service' : f.tipo,
          problema_reportado: [t.servicio_nombre, t.notas].filter(Boolean).join('. ') || f.problema_reportado,
        }))
      )
      .catch(() => {});
  }, [turnoId]);

  useEffect(() => {
    const id = params.get('vehiculo');
    if (!id) return;
    api
      .get(`/vehiculos/${id}`)
      .then((v) => {
        setVehiculo(v);
        setPaso(2);
      })
      .catch((e) => toast.error(e.message))
      .finally(() => setCargandoVehiculo(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const familia = vehiculo ? familiaPorCodigo[vehiculo.familia] : null;
  const boxes = useMemo(
    () => (catalogos?.boxes || []).filter((b) => !b.familias || !vehiculo || b.familias.includes(vehiculo.familia)),
    [catalogos, vehiculo]
  );
  const set = (k) => (e) => setIngreso((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));

  const elegirVehiculo = async (v) => {
    const det = await api.get(`/vehiculos/${v.id}`).catch((e) => toast.error(e.message));
    if (!det) return;
    const abierta = det.ordenes.find((o) => !o.es_final);
    setOrdenAbierta(abierta || null);
    setVehiculo(det);
    if (!abierta) setPaso(2);
  };

  const validarIngreso = () => {
    const e = {};
    if (vehiculo.usa_km && ingreso.km_ingreso === '') e.km_ingreso = 'Ingresá los km del odómetro';
    if (vehiculo.usa_horas && ingreso.horas_ingreso === '') e.horas_ingreso = 'Ingresá las horas de motor';
    if (ingreso.tipo === 'siniestro' && !ingreso.siniestro.aseguradora.trim()) e['siniestro.aseguradora'] = 'Ingresá la aseguradora';
    setCampos(e);
    return !Object.keys(e).length;
  };

  const crear = async (conRecepcion) => {
    setEnviando(true);
    setCampos({});
    try {
      const body = {
        ...ingreso,
        vehiculo_id: vehiculo.id,
        turno_id: turnoId ? Number(turnoId) : undefined,
        siniestro: ingreso.tipo === 'siniestro' ? ingreso.siniestro : undefined,
        recepcion: conRecepcion ? { ...recepcion, checklist_id: familia?.checklist?.id } : undefined,
      };
      const orden = await api.post('/ordenes', body);

      // Firma y fotos (necesitan que la orden exista)
      const firma = conRecepcion ? firmaRef.current?.obtener() : null;
      const subidas = [];
      if (firma && orden.recepcion) {
        subidas.push(subirArchivo(dataUrlAFile(firma), { entidad: 'recepciones', entidad_id: orden.recepcion.id, categoria: 'firma', comprimir: false }));
      }
      for (const f of fotos) subidas.push(subirArchivo(f.file, { entidad: 'ordenes', entidad_id: orden.id, categoria: 'foto' }));
      const resultados = await Promise.allSettled(subidas);
      if (resultados.some((r) => r.status === 'rejected')) toast.error('La orden se creó, pero alguna foto no se pudo subir.');
      else toast.ok(`Orden #${orden.numero} creada`);
      navigate(`/ordenes/${orden.id}`, { replace: true });
    } catch (e) {
      setCampos(e.campos || {});
      toast.error(e.message);
      if (e.campos?.km_ingreso || e.campos?.horas_ingreso || e.campos?.km || e.campos?.horas) setPaso(2);
    } finally {
      setEnviando(false);
    }
  };

  if (cargandoVehiculo || !catalogos) return <PantallaCarga />;
  const Icono = vehiculo ? ICONOS_FAMILIA[vehiculo.familia] || Shapes : Car;
  const lecturaMenor = campos.km || campos.horas;

  return (
    <div className="mx-auto max-w-4xl">
      <Volver to="/ordenes">Órdenes</Volver>
      <PageHeader titulo="Nueva orden de trabajo" />
      <Pasos actual={paso} />

      {vehiculo && paso > 1 && (
        <div className="card mb-5 flex items-center gap-4 p-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10">
            <Icono className="h-7 w-7" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              <span className="font-mono">{vehiculo.dominio || 'S/D'}</span> · {vehiculo.marca} {vehiculo.modelo} {vehiculo.anio || ''}
            </p>
            <p className="truncate text-sm text-slate-500">
              {vehiculo.cliente}
              {vehiculo.km_actual != null && ` · último: ${km(vehiculo.km_actual)}`}
              {vehiculo.horas_actual != null && ` · ${horas(vehiculo.horas_actual)}`}
            </p>
          </div>
          <button className="btn-ghost" onClick={() => (setVehiculo(null), setPaso(1))}>
            Cambiar
          </button>
        </div>
      )}

      {/* ---------- Paso 1: vehículo ---------- */}
      {paso === 1 && (
        <Panel titulo="¿Qué vehículo ingresa?">
          <Autocompletar
            autoFocus
            placeholder="Buscá por patente, cliente, marca o VIN"
            buscar={(q) => api.get('/vehiculos', { q, pageSize: 8 }).then((r) => r.data)}
            onElegir={elegirVehiculo}
            renderItem={(v) => {
              const I = ICONOS_FAMILIA[v.familia] || Shapes;
              return (
                <span className="flex items-center gap-3">
                  <I className="h-5 w-5 text-slate-400" />
                  <span>
                    <span className="block text-sm font-medium">
                      <span className="font-mono">{v.dominio || 'S/D'}</span> · {v.marca} {v.modelo} {v.anio || ''}
                    </span>
                    <span className="block text-xs text-slate-500">{v.cliente}</span>
                  </span>
                </span>
              );
            }}
          />
          {ordenAbierta && vehiculo && (
            <div className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
              <p>
                <b>{vehiculo.dominio}</b> ya tiene la <b>OT #{ordenAbierta.numero}</b> abierta ({ordenAbierta.estado}).
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link to={`/ordenes/${ordenAbierta.id}`} className="btn-primary min-h-[40px]">
                  Ir a la OT #{ordenAbierta.numero}
                </Link>
                <button
                  className="btn-secondary min-h-[40px]"
                  onClick={() => {
                    setIngreso((f) => ({ ...f, permitir_duplicada: true }));
                    setOrdenAbierta(null);
                    setPaso(2);
                  }}
                >
                  Abrir otra igual
                </button>
              </div>
            </div>
          )}
          <div className="mt-6 flex flex-col gap-2 border-t border-slate-100 pt-5 dark:border-slate-800 sm:flex-row">
            <p className="flex-1 self-center text-sm text-slate-500">¿Es la primera vez que viene?</p>
            <button className="btn-secondary" onClick={() => setModal('cliente')}>
              <UserPlus className="h-4 w-4" /> Cliente nuevo
            </button>
            <button className="btn-secondary" onClick={() => setModal('vehiculo')}>
              <Plus className="h-4 w-4" /> Vehículo nuevo
            </button>
          </div>
        </Panel>
      )}

      {/* ---------- Paso 2: datos de ingreso ---------- */}
      {paso === 2 && vehiculo && (
        <Panel titulo="Datos del ingreso">
          <div className="space-y-5">
            <div>
              <p className="label">Tipo de orden</p>
              <Opciones valor={ingreso.tipo} onCambiar={set('tipo')} opciones={Object.entries(TIPOS_ORDEN).map(([valor, label]) => ({ valor, label }))} />
            </div>
            <div>
              <p className="label">Prioridad</p>
              <Opciones
                columnas="grid-cols-3"
                valor={ingreso.prioridad}
                onCambiar={set('prioridad')}
                opciones={Object.entries(PRIORIDADES).map(([valor, p]) => ({ valor, label: p.nombre }))}
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {vehiculo.usa_km ? (
                <Campo
                  label="Km del odómetro"
                  type="number"
                  inputMode="numeric"
                  value={ingreso.km_ingreso}
                  onChange={set('km_ingreso')}
                  error={campos.km_ingreso || campos.km}
                  ayuda={vehiculo.km_actual != null ? `Última lectura: ${km(vehiculo.km_actual)}` : undefined}
                  required
                />
              ) : null}
              {vehiculo.usa_horas ? (
                <Campo
                  label="Horas de motor"
                  type="number"
                  inputMode="decimal"
                  value={ingreso.horas_ingreso}
                  onChange={set('horas_ingreso')}
                  error={campos.horas_ingreso || campos.horas}
                  ayuda={vehiculo.horas_actual != null ? `Última lectura: ${horas(vehiculo.horas_actual)}` : undefined}
                  required
                />
              ) : null}
              {lecturaMenor && (
                <label className="flex items-center gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300 sm:col-span-2">
                  <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={ingreso.forzar_lectura} onChange={(e) => set('forzar_lectura')(e.target.checked)} />
                  Se cambió el tablero / odómetro: registrar igual
                </label>
              )}
              <Campo as="textarea" label="¿Qué le pasa? (lo que cuenta el cliente)" value={ingreso.problema_reportado} onChange={set('problema_reportado')} className="sm:col-span-2" />
              <Campo label="Fecha prometida de entrega" type="datetime-local" value={ingreso.fecha_prometida} onChange={set('fecha_prometida')} />
              <Campo as="select" label="Box / elevador / fosa" value={ingreso.box_id} onChange={set('box_id')}>
                <option value="">Sin asignar</option>
                {boxes.map((b) => (
                  <option key={b.id} value={b.id}>{b.nombre}</option>
                ))}
              </Campo>
            </div>

            {catalogos.mecanicos.length > 0 && (
              <div>
                <p className="label">Mecánicos asignados (el primero es el responsable)</p>
                <div className="flex flex-wrap gap-2">
                  {catalogos.mecanicos.map((m) => {
                    const idx = ingreso.mecanicos.indexOf(m.id);
                    return (
                      <button
                        type="button"
                        key={m.id}
                        onClick={() =>
                          set('mecanicos')(idx >= 0 ? ingreso.mecanicos.filter((x) => x !== m.id) : [...ingreso.mecanicos, m.id])
                        }
                        className={cx(
                          'flex min-h-[44px] items-center gap-2 rounded-xl border px-4 text-sm font-medium',
                          idx >= 0 ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300' : 'border-slate-200 dark:border-slate-700'
                        )}
                      >
                        {idx >= 0 && <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-xs text-white">{idx + 1}</span>}
                        {m.nombre}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {ingreso.tipo === 'siniestro' && (
              <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
                <p className="mb-3 text-sm font-semibold">Datos del siniestro</p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {[
                    ['aseguradora', 'Aseguradora'],
                    ['nro_siniestro', 'N° de siniestro'],
                    ['poliza', 'Póliza'],
                    ['franquicia', 'Franquicia ($)'],
                  ].map(([k, label]) => (
                    <Campo
                      key={k}
                      label={label}
                      type={k === 'franquicia' ? 'number' : 'text'}
                      value={ingreso.siniestro[k]}
                      error={campos[`siniestro.${k}`]}
                      onChange={(e) => setIngreso((f) => ({ ...f, siniestro: { ...f.siniestro, [k]: e.target.value } }))}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="mt-6 flex justify-between gap-2 border-t border-slate-100 pt-5 dark:border-slate-800">
            <button className="btn-ghost" onClick={() => setPaso(1)}>
              <ArrowLeft className="h-4 w-4" /> Atrás
            </button>
            <button className="btn-primary" onClick={() => validarIngreso() && setPaso(3)}>
              Siguiente: recepción <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </Panel>
      )}

      {/* ---------- Paso 3: recepción, fotos y firma ---------- */}
      {paso === 3 && vehiculo && (
        <div className="space-y-5">
          <Panel titulo="Checklist de recepción">
            <RecepcionForm checklist={familia?.checklist} silueta={familia?.silueta || 'auto'} valor={recepcion} onCambiar={setRecepcion} />
          </Panel>
          <Panel titulo="Fotos del vehículo">
            <Fotos pendientes={fotos} onPendientes={setFotos} />
          </Panel>
          <Panel titulo="Firma del cliente">
            <FirmaCanvas ref={firmaRef} />
            <p className="mt-2 text-xs text-slate-500">Con la firma, el cliente confirma el estado en que deja el vehículo. Se genera la constancia de ingreso en PDF.</p>
          </Panel>
          <div className="flex flex-col-reverse justify-between gap-2 sm:flex-row">
            <button className="btn-ghost" onClick={() => setPaso(2)} disabled={enviando}>
              <ArrowLeft className="h-4 w-4" /> Atrás
            </button>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button className="btn-secondary" onClick={() => crear(false)} disabled={enviando}>
                Crear sin recepción
              </button>
              <button className="btn-primary h-12 px-6 text-base" onClick={() => crear(true)} disabled={enviando}>
                {enviando ? <Spinner className="h-5 w-5 text-white" /> : <Check className="h-5 w-5" />} Crear orden
              </button>
            </div>
          </div>
        </div>
      )}

      {modal === 'cliente' && (
        <ClienteForm
          onCerrar={() => setModal(null)}
          onGuardado={(c) => {
            setNuevoCliente(c);
            setModal('vehiculo');
          }}
        />
      )}
      {modal === 'vehiculo' && (
        <VehiculoForm
          cliente={nuevoCliente || undefined}
          onCerrar={() => setModal(null)}
          onGuardado={(v) => {
            setModal(null);
            setVehiculo(v);
            setOrdenAbierta(null);
            setPaso(2);
          }}
        />
      )}
      {nuevoCliente && modal !== 'vehiculo' && paso === 1 && (
        <p className="mt-3 flex items-center gap-2 text-sm text-slate-500">
          Cliente creado: <b>{nuevoCliente.nombre}</b>
          <button className="btn-ghost min-h-0 p-1" onClick={() => setNuevoCliente(null)} aria-label="Quitar">
            <X className="h-4 w-4" />
          </button>
        </p>
      )}
    </div>
  );
}
