import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  Shapes,
  Pencil,
  Gauge,
  FileCheck2,
  History,
  Camera,
  Link2,
  Info,
  Plus,
  Trash2,
  Unlink,
  ClipboardPlus,
  AlertTriangle,
  Wrench,
  CircleDot,
  MessageCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useConfirm } from '../../context/ConfirmContext';
import { useCatalogos } from '../../context/CatalogosContext';
import { ICONOS_FAMILIA } from '../../config/nav';
import { COMBUSTIBLES, ESTADO_DOC, TIPOS_ORDEN } from '../../lib/etiquetas';
import { Badge, Campo, Modal, PantallaCarga, Spinner, Vacio } from '../../components/ui';
import { Autocompletar, Dato, Panel, Tabs, Volver } from '../../components/ui/extra';
import { DatosExtra } from '../../components/vehiculos/CamposFamilia';
import Fotos from '../../components/archivos/Fotos';
import PanelMantenimiento from '../../components/mantenimiento/PanelMantenimiento';
import PanelNeumaticos from '../../components/neumaticos/PanelNeumaticos';
import ModalAviso from '../../components/avisos/ModalAviso';
import { dinero, fecha, horas, km, numero } from '../../lib/format';
import VehiculoForm from './VehiculoForm';

function ModalLectura({ v, onCerrar, onGuardado }) {
  const [form, setForm] = useState({ km: '', horas: '', forzar: false });
  const [campos, setCampos] = useState({});
  const [guardando, setGuardando] = useState(false);
  const toast = useToast();
  const guardar = async () => {
    setGuardando(true);
    setCampos({});
    try {
      onGuardado(await api.post(`/vehiculos/${v.id}/lecturas`, form));
      toast.ok('Lectura registrada');
    } catch (e) {
      setCampos(e.campos);
      toast.error(e.message);
    } finally {
      setGuardando(false);
    }
  };
  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo="Cargar lectura"
      ancho="max-w-md"
      pie={
        <>
          <button className="btn-secondary" onClick={onCerrar}>Cancelar</button>
          <button className="btn-primary" onClick={guardar} disabled={guardando}>
            {guardando && <Spinner className="h-4 w-4 text-white" />} Guardar
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {v.usa_km ? (
          <Campo label={`Km del odómetro (último: ${km(v.km_actual)})`} type="number" inputMode="numeric" value={form.km} onChange={(e) => setForm({ ...form, km: e.target.value })} error={campos.km} autoFocus />
        ) : null}
        {v.usa_horas ? (
          <Campo label={`Horas de motor (último: ${horas(v.horas_actual)})`} type="number" inputMode="decimal" value={form.horas} onChange={(e) => setForm({ ...form, horas: e.target.value })} error={campos.horas} />
        ) : null}
        {(campos.km || campos.horas) && (
          <label className="flex items-center gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
            <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={form.forzar} onChange={(e) => setForm({ ...form, forzar: e.target.checked })} />
            Se cambió el tablero / odómetro: registrar igual
          </label>
        )}
      </div>
    </Modal>
  );
}

function ModalDocumento({ v, doc, onCerrar, onGuardado }) {
  const { catalogos } = useCatalogos();
  const tipos = (catalogos?.tiposDocumentacion || []).filter((t) => !t.familias || t.familias.includes(v.familia));
  const [form, setForm] = useState({
    tipo_documentacion_id: doc?.tipo_documentacion_id || tipos[0]?.id || '',
    numero: doc?.numero || '',
    entidad: doc?.entidad || '',
    fecha_emision: doc?.fecha_emision?.slice(0, 10) || '',
    fecha_vencimiento: doc?.fecha_vencimiento?.slice(0, 10) || '',
    notas: doc?.notas || '',
  });
  const [campos, setCampos] = useState({});
  const [guardando, setGuardando] = useState(false);
  const toast = useToast();
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const guardar = async () => {
    setGuardando(true);
    setCampos({});
    try {
      const url = `/vehiculos/${v.id}/documentos${doc ? `/${doc.id}` : ''}`;
      onGuardado(doc ? await api.put(url, form) : await api.post(url, form));
      toast.ok('Documentación guardada');
    } catch (e) {
      setCampos(e.campos);
      toast.error(e.message);
    } finally {
      setGuardando(false);
    }
  };
  const codigo = tipos.find((t) => t.id === Number(form.tipo_documentacion_id))?.codigo;
  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={doc ? 'Editar documentación' : 'Agregar documentación'}
      pie={
        <>
          <button className="btn-secondary" onClick={onCerrar}>Cancelar</button>
          <button className="btn-primary" onClick={guardar} disabled={guardando}>
            {guardando && <Spinner className="h-4 w-4 text-white" />} Guardar
          </button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Campo as="select" label="Tipo" value={form.tipo_documentacion_id} onChange={set('tipo_documentacion_id')} className="sm:col-span-2" error={campos.tipo_documentacion_id}>
          {tipos.map((t) => (
            <option key={t.id} value={t.id}>{t.nombre}</option>
          ))}
        </Campo>
        <Campo label={codigo === 'seguro' ? 'N° de póliza' : codigo === 'oblea_gnc' ? 'N° de oblea' : 'Número'} value={form.numero} onChange={set('numero')} />
        <Campo label={codigo === 'seguro' ? 'Aseguradora' : 'Entidad / planta'} value={form.entidad} onChange={set('entidad')} />
        <Campo label="Emisión" type="date" value={form.fecha_emision} onChange={set('fecha_emision')} error={campos.fecha_emision} />
        <Campo label="Vencimiento" type="date" value={form.fecha_vencimiento} onChange={set('fecha_vencimiento')} error={campos.fecha_vencimiento} />
        <Campo label="Notas" value={form.notas} onChange={set('notas')} className="sm:col-span-2" />
      </div>
    </Modal>
  );
}

function ModalEnganche({ v, onCerrar, onGuardado }) {
  const toast = useToast();
  const enganchar = async (remolque) => {
    try {
      onGuardado(await api.post(`/vehiculos/${v.id}/vinculos`, { remolque_id: remolque.id }));
      toast.ok(`${remolque.dominio || 'Unidad'} enganchado`);
    } catch (e) {
      toast.error(e.message);
    }
  };
  return (
    <Modal abierto onCerrar={onCerrar} titulo="Enganchar acoplado / semirremolque">
      <Autocompletar
        autoFocus
        placeholder="Buscá la patente del acoplado"
        buscar={(q) => api.get('/vehiculos', { q, familia: 'acoplado', pageSize: 8 }).then((r) => r.data)}
        onElegir={enganchar}
        renderItem={(r) => (
          <span>
            <span className="block text-sm font-medium">
              {r.dominio || 'S/D'} · {r.marca} {r.modelo}
            </span>
            <span className="block text-xs text-slate-500">{r.cliente}</span>
          </span>
        )}
      />
      <p className="mt-3 text-xs text-slate-500">Si el acoplado estaba enganchado a otro tractor, se desengancha de ese automáticamente.</p>
    </Modal>
  );
}

export default function VehiculoDetalle() {
  const { id } = useParams();
  const { puede } = useAuth();
  const { familiaPorCodigo } = useCatalogos();
  const toast = useToast();
  const confirmar = useConfirm();
  const [v, setV] = useState(null);
  const [error, setError] = useState('');
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'resumen';
  const setTab = (t) => setParams({ tab: t }, { replace: true });
  const [modal, setModal] = useState(null);

  const cargar = useCallback(() => {
    api.get(`/vehiculos/${id}`).then(setV).catch((e) => setError(e.message));
  }, [id]);
  useEffect(cargar, [cargar]);

  if (error) return <Vacio icono={Shapes} titulo="No se pudo abrir el vehículo" texto={error} accion={<Link to="/vehiculos" className="btn-secondary">Volver</Link>} />;
  if (!v) return <PantallaCarga />;

  const Icono = ICONOS_FAMILIA[v.familia] || Shapes;
  const editar = puede('vehiculos.editar');
  const familia = familiaPorCodigo[v.familia];
  const ordenAbierta = v.ordenes.find((o) => !o.es_final);
  const docsAlerta = v.documentos.filter((d) => d.estado === 'vencido' || d.estado === 'proximo');
  const vinculosActivos = v.vinculos.filter((l) => !l.hasta);
  const usaVinculos = ['camion', 'acoplado'].includes(v.familia);

  const eliminarDoc = async (d) => {
    if (!(await confirmar({ titulo: 'Eliminar documentación', texto: `Se elimina "${d.tipo}".`, boton: 'Eliminar', peligro: true }))) return;
    try {
      setV(await api.del(`/vehiculos/${v.id}/documentos/${d.id}`));
    } catch (e) {
      toast.error(e.message);
    }
  };
  const desenganchar = async (l) => {
    if (!(await confirmar({ titulo: 'Desenganchar unidad', texto: 'Queda registrado en el historial de enganches.', boton: 'Desenganchar' }))) return;
    try {
      setV(await api.del(`/vehiculos/${v.id}/vinculos/${l.id}`));
    } catch (e) {
      toast.error(e.message);
    }
  };
  const cambiarActivo = async () => {
    const baja = v.activo;
    if (baja && !(await confirmar({ titulo: 'Dar de baja el vehículo', texto: 'No aparece más en búsquedas, pero se conserva su historial.', boton: 'Dar de baja', peligro: true }))) return;
    try {
      await api.put(`/vehiculos/${v.id}`, { activo: !v.activo });
      cargar();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const tabs = [
    { id: 'resumen', label: 'Resumen', icono: Info },
    { id: 'historial', label: 'Historial', icono: History, badge: v.ordenes.length },
    ...(puede('mantenimiento.ver') ? [{ id: 'mantenimiento', label: 'Mantenimiento', icono: Wrench }] : []),
    { id: 'neumaticos', label: 'Neumáticos', icono: CircleDot },
    { id: 'documentos', label: 'Documentación', icono: FileCheck2, badge: docsAlerta.length || null },
    { id: 'lecturas', label: 'Km / horas', icono: Gauge },
    ...(usaVinculos ? [{ id: 'vinculos', label: 'Unidades vinculadas', icono: Link2 }] : []),
    { id: 'fotos', label: 'Fotos', icono: Camera, badge: v.fotos.length },
  ];

  return (
    <>
      <Volver to="/vehiculos">Vehículos</Volver>

      <div className="card mb-5 p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/10">
            <Icono className="h-9 w-9" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg border-2 border-slate-800 bg-white px-2 py-0.5 font-mono text-lg font-bold tracking-widest text-slate-900 dark:border-slate-300">
                {v.dominio || 'S/D'}
              </span>
              <h1 className="text-xl font-bold">
                {v.marca} {v.modelo}
              </h1>
              {!v.activo && <Badge tono="red">Dado de baja</Badge>}
            </div>
            <p className="mt-1 text-sm text-slate-500">
              {[v.familia_nombre, v.tipo, v.version, v.anio, COMBUSTIBLES[v.combustible]].filter(Boolean).join(' · ')}
            </p>
            <p className="mt-1 text-sm">
              <Link to={`/clientes/${v.cliente_id}`} className="font-medium text-brand-600 hover:underline">
                {v.cliente}
              </Link>
              {v.centro_costo && <span className="text-slate-500"> · {v.centro_costo}</span>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {ordenAbierta ? (
              <Link to={`/ordenes/${ordenAbierta.id}`} className="btn-primary">
                <Wrench className="h-4 w-4" /> Ver OT #{ordenAbierta.numero}
              </Link>
            ) : (
              puede('ordenes.editar') &&
              v.activo && (
                <Link to={`/ordenes/nueva?vehiculo=${v.id}`} className="btn-primary">
                  <ClipboardPlus className="h-4 w-4" /> Nueva orden
                </Link>
              )
            )}
            {(editar || puede('ordenes.editar')) && (
              <button className="btn-secondary" onClick={() => setModal({ tipo: 'lectura' })}>
                <Gauge className="h-4 w-4" /> Cargar km{v.usa_horas ? '/horas' : ''}
              </button>
            )}
            {editar && (
              <button className="btn-secondary" onClick={() => setModal({ tipo: 'editar' })}>
                <Pencil className="h-4 w-4" /> Editar
              </button>
            )}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 dark:border-slate-800 sm:grid-cols-4">
          {v.usa_km ? <Dato label="Odómetro">{km(v.km_actual)}</Dato> : null}
          {v.usa_horas ? <Dato label="Horas de motor">{horas(v.horas_actual)}</Dato> : null}
          <Dato label="Última lectura">{fecha(v.fecha_ultima_lectura)}</Dato>
          <Dato label="Órdenes">{v.ordenes.length}</Dato>
        </div>

        {docsAlerta.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">
            <AlertTriangle className="h-4 w-4" />
            {docsAlerta.map((d) => `${d.tipo}: ${d.estado === 'vencido' ? 'vencido' : 'vence'} el ${fecha(d.fecha_vencimiento)}`).join(' · ')}
          </div>
        )}
      </div>

      <Tabs tabs={tabs} activa={tab} onCambiar={setTab} />

      {tab === 'resumen' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Panel titulo="Identificación">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
              <Dato label="VIN / chasis">{v.vin}</Dato>
              <Dato label="N° de motor">{v.nro_motor}</Dato>
              <Dato label="Color">{v.color}</Dato>
              <Dato label="Titular">{v.titular || v.cliente}</Dato>
            </dl>
            {v.notas && <p className="mt-4 whitespace-pre-line rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/50">{v.notas}</p>}
          </Panel>
          <Panel titulo={`Datos técnicos · ${v.familia_nombre}`}>
            <DatosExtra campos={familia?.campos} valores={v.datos_extra} />
          </Panel>
          <Panel titulo="Fallas registradas (DTC)" className="lg:col-span-2" sinPadding>
            {v.fallas.length === 0 ? (
              <p className="p-5 text-sm text-slate-500">Sin códigos de falla registrados.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="table-base">
                  <thead>
                    <tr><th>Código</th><th>Descripción</th><th>Estado</th><th>OT</th><th>Fecha</th></tr>
                  </thead>
                  <tbody>
                    {v.fallas.map((f, i) => (
                      <tr key={i}>
                        <td className="font-mono font-semibold">{f.codigo}</td>
                        <td>{f.descripcion}</td>
                        <td><Badge tono={f.estado === 'activo' ? 'red' : f.estado === 'borrado' ? 'emerald' : 'amber'}>{f.estado}</Badge></td>
                        <td>#{f.numero}</td>
                        <td>{fecha(f.fecha_ingreso)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      )}

      {tab === 'historial' && (
        <Panel titulo="Historial de órdenes" sinPadding>
          {v.ordenes.length === 0 ? (
            <Vacio icono={History} titulo="Sin órdenes todavía" />
          ) : (
            <ol className="relative ml-6 border-l-2 border-slate-100 py-2 dark:border-slate-800">
              {v.ordenes.map((o) => (
                <li key={o.id} className="relative -ml-px pb-2">
                  <span className="absolute -left-[7px] top-6 h-3 w-3 rounded-full border-2 border-white bg-brand-500 dark:border-slate-900" />
                  <Link to={`/ordenes/${o.id}`} className="ml-4 mr-2 flex flex-col gap-1 rounded-xl px-3 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 sm:flex-row sm:items-center sm:gap-4">
                    <span className="flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">OT #{o.numero}</span>
                        <Badge tono={o.estado_color}>{o.estado}</Badge>
                        <span className="text-sm text-slate-500">{TIPOS_ORDEN[o.tipo]}</span>
                      </span>
                      <span className="mt-0.5 line-clamp-1 block text-sm text-slate-500">{o.problema_reportado || 'Sin descripción'}</span>
                    </span>
                    <span className="text-sm text-slate-500 sm:text-right">
                      <span className="block">{fecha(o.fecha_ingreso)}</span>
                      <span className="block">
                        {[o.km_ingreso != null && km(o.km_ingreso), o.horas_ingreso != null && horas(o.horas_ingreso)].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    {o.total != null && <span className="text-sm font-semibold sm:w-32 sm:text-right">{dinero(o.total)}</span>}
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      )}

      {tab === 'documentos' && (
        <Panel
          titulo="Documentación con vencimiento"
          sinPadding
          accion={
            <div className="flex gap-2">
              {docsAlerta.length > 0 && (
                <button className="btn-secondary min-h-[40px]" onClick={() => setModal({ tipo: 'aviso_docs' })}>
                  <MessageCircle className="h-4 w-4" /> Avisar
                </button>
              )}
              {editar && (
                <button className="btn-secondary min-h-[40px]" onClick={() => setModal({ tipo: 'documento' })}>
                  <Plus className="h-4 w-4" /> Agregar
                </button>
              )}
            </div>
          }
        >
          {v.documentos.length === 0 ? (
            <Vacio icono={FileCheck2} titulo="Sin documentación cargada" texto="VTV, seguro, oblea de GNC, RUTA… El sistema avisa antes del vencimiento." />
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {v.documentos.map((d) => (
                <li key={d.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{d.tipo}</span>
                      <Badge tono={ESTADO_DOC[d.estado].tono}>{ESTADO_DOC[d.estado].nombre}</Badge>
                    </span>
                    <span className="block text-sm text-slate-500">
                      {[d.numero && `N° ${d.numero}`, d.entidad, d.fecha_vencimiento && `Vence ${fecha(d.fecha_vencimiento)}`].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  {editar && (
                    <>
                      <button className="btn-ghost btn-icon" onClick={() => setModal({ tipo: 'documento', item: d })} aria-label="Editar">
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button className="btn-ghost btn-icon text-red-600" onClick={() => eliminarDoc(d)} aria-label="Eliminar">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      {tab === 'lecturas' && (
        <Panel titulo="Lecturas de km y horas" sinPadding>
          {v.lecturas.length === 0 ? (
            <Vacio icono={Gauge} titulo="Sin lecturas" />
          ) : (
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    {v.usa_km ? <th className="text-right">Km</th> : null}
                    {v.usa_horas ? <th className="text-right">Horas</th> : null}
                    <th>Origen</th>
                    <th>Usuario</th>
                  </tr>
                </thead>
                <tbody>
                  {v.lecturas.map((l) => (
                    <tr key={l.id}>
                      <td>{fecha(l.fecha, true)}</td>
                      {v.usa_km ? <td className="text-right tabular-nums">{numero(l.km)}</td> : null}
                      {v.usa_horas ? <td className="text-right tabular-nums">{numero(l.horas)}</td> : null}
                      <td className="capitalize">{l.origen}</td>
                      <td>{l.usuario || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {tab === 'vinculos' && usaVinculos && (
        <Panel
          titulo={v.familia === 'acoplado' ? 'Tractores que lo llevaron' : 'Acoplados / semirremolques'}
          sinPadding
          accion={
            editar &&
            v.familia !== 'acoplado' && (
              <button className="btn-secondary min-h-[40px]" onClick={() => setModal({ tipo: 'enganche' })}>
                <Link2 className="h-4 w-4" /> Enganchar
              </button>
            )
          }
        >
          {v.vinculos.length === 0 ? (
            <Vacio icono={Link2} titulo="Sin unidades vinculadas" />
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {v.vinculos.map((l) => {
                const otro =
                  l.tractor_id === v.id
                    ? { id: l.remolque_id, dominio: l.remolque_dominio, desc: `${l.remolque_marca} ${l.remolque_modelo}` }
                    : { id: l.tractor_id, dominio: l.tractor_dominio, desc: `${l.tractor_marca} ${l.tractor_modelo}` };
                return (
                  <li key={l.id} className="flex items-center gap-3 px-4 py-3">
                    <Link to={`/vehiculos/${otro.id}`} className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="font-mono font-bold">{otro.dominio || 'S/D'}</span>
                        <span className="truncate">{otro.desc}</span>
                        {!l.hasta && <Badge tono="emerald">Enganchado</Badge>}
                      </span>
                      <span className="block text-sm text-slate-500">
                        Desde {fecha(l.desde)}
                        {l.hasta && ` hasta ${fecha(l.hasta)}`}
                      </span>
                    </Link>
                    {editar && !l.hasta && (
                      <button className="btn-ghost" onClick={() => desenganchar(l)}>
                        <Unlink className="h-4 w-4" /> Desenganchar
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {vinculosActivos.length === 0 && v.familia === 'acoplado' && v.vinculos.length > 0 && (
            <p className="px-4 pb-4 text-sm text-slate-500">Actualmente no está enganchado.</p>
          )}
        </Panel>
      )}

      {tab === 'mantenimiento' && <PanelMantenimiento vehiculoId={v.id} onCambio={cargar} />}
      {tab === 'neumaticos' && <PanelNeumaticos vehiculoId={v.id} kmActual={v.km_actual} />}

      {tab === 'fotos' && (
        <Panel titulo="Fotos y documentos del vehículo">
          <Fotos fotos={v.fotos} entidad="vehiculos" entidadId={v.id} onCambio={cargar} editable={editar} />
        </Panel>
      )}

      {editar && (
        <div className="mt-6 text-center">
          <button className="btn-ghost text-sm text-slate-500" onClick={cambiarActivo}>
            {v.activo ? 'Dar de baja este vehículo' : 'Reactivar este vehículo'}
          </button>
        </div>
      )}

      {modal?.tipo === 'editar' && <VehiculoForm vehiculo={v} onCerrar={() => setModal(null)} onGuardado={(r) => (setV(r), setModal(null))} />}
      {modal?.tipo === 'lectura' && <ModalLectura v={v} onCerrar={() => setModal(null)} onGuardado={(r) => (setV(r), setModal(null))} />}
      {modal?.tipo === 'documento' && <ModalDocumento v={v} doc={modal.item} onCerrar={() => setModal(null)} onGuardado={(r) => (setV(r), setModal(null))} />}
      {modal?.tipo === 'aviso_docs' && <ModalAviso tipo="documentos" id={v.id} onCerrar={() => setModal(null)} />}
      {modal?.tipo === 'enganche' && <ModalEnganche v={v} onCerrar={() => setModal(null)} onGuardado={(r) => (setV(r), setModal(null))} />}
    </>
  );
}
