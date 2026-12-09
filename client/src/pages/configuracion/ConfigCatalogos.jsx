import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Save, ListChecks, Tags, SlidersHorizontal, Wrench, FileCheck2, Workflow, Globe, Shapes } from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { useConfirm } from '../../context/ConfirmContext';
import { useCatalogos } from '../../context/CatalogosContext';
import { Badge, Campo, Interruptor, Modal, PantallaCarga, Spinner } from '../../components/ui';
import { Panel } from '../../components/ui/extra';
import { ICONOS_FAMILIA } from '../../config/nav';
import { cx, dinero, numero } from '../../lib/format';

const COLORES = ['slate', 'sky', 'violet', 'indigo', 'blue', 'amber', 'cyan', 'green', 'emerald', 'red', 'orange'];
const TIPOS_CAMPO = { texto: 'Texto', numero: 'Número', select: 'Lista de opciones', booleano: 'Sí / No', fecha: 'Fecha' };
const TIPOS_ITEM = { ok_mal: 'Bien / Mal', si_no: 'Sí / No', nivel: 'Nivel (0 a lleno)', texto: 'Texto libre' };

/**
 * Editor genérico de un catálogo: lista + modal de alta/edición.
 * `campos(form, setForm, errores)` dibuja el formulario.
 */
function Catalogo({ titulo, icono, ruta, descripcion, vacio, render, campos, inicial, grupo, aBody = (f) => f }) {
  const toast = useToast();
  const confirmar = useConfirm();
  const { recargar } = useCatalogos();
  const [lista, setLista] = useState(null);
  const [form, setForm] = useState(null);
  const [errores, setErrores] = useState({});
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(() => api.get(`/admin-catalogos/${ruta}`).then(setLista).catch((e) => toast.error(e.message)), [ruta, toast]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const guardar = async () => {
    setGuardando(true);
    setErrores({});
    try {
      const body = aBody(form);
      if (form.id) await api.put(`/admin-catalogos/${ruta}/${form.id}`, body);
      else await api.post(`/admin-catalogos/${ruta}`, body);
      toast.ok('Guardado');
      setForm(null);
      cargar();
      recargar?.();
    } catch (e) {
      setErrores(e.campos || {});
      toast.error(e.message);
    } finally {
      setGuardando(false);
    }
  };

  const borrar = async (x) => {
    if (!(await confirmar({ titulo: 'Eliminar', texto: `¿Eliminar "${x.nombre || x.etiqueta}"? Si está en uso, se desactiva.`, boton: 'Eliminar', peligro: true }))) return;
    try {
      const r = await api.del(`/admin-catalogos/${ruta}/${x.id}`);
      toast.ok(r.mensaje || 'Eliminado');
      cargar();
      recargar?.();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const grupos = lista && grupo ? Object.entries(lista.reduce((acc, x) => ((acc[grupo(x)] ||= []).push(x), acc), {})) : [[null, lista || []]];

  return (
    <Panel
      titulo={titulo}
      icono={icono}
      sinPadding
      accion={
        <button className="btn-primary min-h-[40px]" onClick={() => setForm({ ...inicial })}>
          <Plus className="h-4 w-4" /> Agregar
        </button>
      }
    >
      {descripcion && <p className="border-b border-slate-100 px-5 py-3 text-sm text-slate-500 dark:border-slate-800">{descripcion}</p>}
      {!lista ? (
        <PantallaCarga />
      ) : lista.length === 0 ? (
        <p className="p-5 text-sm text-slate-500">{vacio}</p>
      ) : (
        <div className="max-h-[28rem] overflow-y-auto">
          {grupos.map(([g, items]) => (
            <div key={g || 'todos'}>
              {g && <p className="bg-slate-50 px-5 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-800/50">{g}</p>}
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((x) => (
                  <li key={x.id} className={cx('flex items-center gap-3 px-5 py-2.5', (x.activo === 0 || x.activo === false) && 'opacity-50')}>
                    <div className="min-w-0 flex-1">{render(x)}</div>
                    {(x.activo === 0 || x.activo === false) && <Badge>Inactivo</Badge>}
                    <button className="btn-ghost h-9 w-9 px-0" onClick={() => setForm({ ...x })} aria-label="Editar">
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button className="btn-ghost h-9 w-9 px-0 text-red-600" onClick={() => borrar(x)} aria-label="Eliminar">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {form && (
        <Modal
          abierto
          onCerrar={() => setForm(null)}
          titulo={form.id ? `Editar · ${titulo}` : `Agregar · ${titulo}`}
          ancho="max-w-xl"
          pie={
            <button className="btn-primary" disabled={guardando} onClick={guardar}>
              {guardando ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />} Guardar
            </button>
          }
        >
          <div className="space-y-3">
            {campos(form, setForm, errores)}
            {'activo' in form && <Interruptor checked={!!form.activo} onChange={(v) => setForm({ ...form, activo: v })} label="Activo" />}
          </div>
        </Modal>
      )}
    </Panel>
  );
}

function SelectFamilia({ form, setForm, errores, opcional }) {
  const { catalogos } = useCatalogos();
  return (
    <Campo label="Familia" as="select" value={form.familia_id ?? ''} onChange={(e) => setForm({ ...form, familia_id: e.target.value ? Number(e.target.value) : null })} error={errores.familia_id}>
      <option value="">{opcional ? 'Todas las familias' : 'Elegí…'}</option>
      {catalogos?.familias.map((f) => (
        <option key={f.id} value={f.id}>
          {f.nombre}
        </option>
      ))}
    </Campo>
  );
}

function useNombreFamilia() {
  const { catalogos } = useCatalogos();
  return (id) => catalogos?.familias.find((f) => f.id === id)?.nombre || 'Todas las familias';
}

// ---------------------------------------------------------------- catálogos
function TiposVehiculo() {
  const fam = useNombreFamilia();
  return (
    <Catalogo
      titulo="Tipos de vehículo"
      icono={Tags}
      ruta="tipos-vehiculo"
      descripcion="Sedán, pick-up, tractor, semirremolque… por familia."
      vacio="Sin tipos cargados."
      inicial={{ nombre: '', familia_id: null, activo: true }}
      grupo={(x) => fam(x.familia_id)}
      aBody={({ familia_id, nombre, activo }) => ({ familia_id, nombre, activo: !!activo })}
      render={(x) => <span className="font-medium">{x.nombre}</span>}
      campos={(f, set, e) => (
        <>
          <SelectFamilia form={f} setForm={set} errores={e} />
          <Campo label="Nombre" value={f.nombre} onChange={(ev) => set({ ...f, nombre: ev.target.value })} error={e.nombre} />
        </>
      )}
    />
  );
}

function CamposPersonalizados() {
  const fam = useNombreFamilia();
  return (
    <Catalogo
      titulo="Campos personalizados"
      icono={SlidersHorizontal}
      ruta="campos"
      descripcion="Datos extra que se piden al cargar un vehículo de cada familia (ej.: configuración de ejes, tipo de caja)."
      vacio="Sin campos personalizados."
      inicial={{ etiqueta: '', familia_id: null, tipo: 'texto', opciones: [], requerido: false, orden: 0, activo: true }}
      grupo={(x) => fam(x.familia_id)}
      aBody={({ familia_id, etiqueta, tipo, opciones, requerido, orden, activo }) => ({
        familia_id,
        etiqueta,
        tipo,
        opciones: tipo === 'select' ? opciones || [] : null,
        requerido: !!requerido,
        orden: Number(orden) || 0,
        activo: !!activo,
      })}
      render={(x) => (
        <>
          <span className="font-medium">{x.etiqueta}</span>
          <span className="ml-2 text-sm text-slate-500">
            {TIPOS_CAMPO[x.tipo]}
            {x.requerido ? ' · obligatorio' : ''}
            {x.tipo === 'select' && x.opciones?.length ? ` · ${x.opciones.join(', ')}` : ''}
          </span>
        </>
      )}
      campos={(f, set, e) => (
        <>
          <SelectFamilia form={f} setForm={set} errores={e} />
          <Campo label="Etiqueta" value={f.etiqueta} onChange={(ev) => set({ ...f, etiqueta: ev.target.value })} error={e.etiqueta} />
          <Campo label="Tipo de dato" as="select" value={f.tipo} onChange={(ev) => set({ ...f, tipo: ev.target.value })}>
            {Object.entries(TIPOS_CAMPO).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Campo>
          {f.tipo === 'select' && (
            <Campo
              label="Opciones (una por línea)"
              as="textarea"
              value={(f.opciones || []).join('\n')}
              onChange={(ev) => set({ ...f, opciones: ev.target.value.split('\n').map((s) => s.trim()).filter(Boolean) })}
              error={e.opciones}
            />
          )}
          <Campo label="Orden" type="number" min="0" value={f.orden ?? 0} onChange={(ev) => set({ ...f, orden: ev.target.value })} />
          <Interruptor checked={!!f.requerido} onChange={(v) => set({ ...f, requerido: v })} label="Obligatorio" />
        </>
      )}
    />
  );
}

function Checklists() {
  const fam = useNombreFamilia();
  return (
    <Catalogo
      titulo="Checklists de recepción"
      icono={ListChecks}
      ruta="checklists"
      descripcion="Lo que se revisa al recibir el vehículo. Cada familia usa un checklist activo."
      vacio="Sin checklists."
      inicial={{ nombre: '', familia_id: null, items: [{ etiqueta: '', tipo: 'ok_mal' }], activo: true }}
      grupo={(x) => fam(x.familia_id)}
      aBody={({ familia_id, nombre, items, activo }) => ({ familia_id, nombre, activo: !!activo, items: items.filter((i) => i.etiqueta.trim()).map(({ clave, etiqueta, tipo }) => ({ clave, etiqueta, tipo })) })}
      render={(x) => (
        <>
          <span className="font-medium">{x.nombre}</span>
          <span className="ml-2 text-sm text-slate-500">{x.items.length} ítems</span>
        </>
      )}
      campos={(f, set, e) => (
        <>
          <SelectFamilia form={f} setForm={set} errores={e} />
          <Campo label="Nombre" value={f.nombre} onChange={(ev) => set({ ...f, nombre: ev.target.value })} error={e.nombre} />
          <p className="label">Ítems</p>
          <ul className="space-y-2">
            {f.items.map((it, i) => (
              <li key={i} className="flex gap-2">
                <input className="input flex-1" value={it.etiqueta} placeholder="Ej.: Luces" onChange={(ev) => set({ ...f, items: f.items.map((x, j) => (j === i ? { ...x, etiqueta: ev.target.value } : x)) })} />
                <select className="input w-40" value={it.tipo} onChange={(ev) => set({ ...f, items: f.items.map((x, j) => (j === i ? { ...x, tipo: ev.target.value } : x)) })}>
                  {Object.entries(TIPOS_ITEM).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <button className="btn-ghost h-11 w-11 px-0 text-red-600" onClick={() => set({ ...f, items: f.items.filter((_, j) => j !== i) })} aria-label="Quitar">
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
          {e.items && <p className="text-sm text-red-600">{e.items}</p>}
          <button className="btn-ghost" onClick={() => set({ ...f, items: [...f.items, { etiqueta: '', tipo: 'ok_mal' }] })}>
            <Plus className="h-4 w-4" /> Agregar ítem
          </button>
        </>
      )}
    />
  );
}

function Servicios() {
  const fam = useNombreFamilia();
  return (
    <Catalogo
      titulo="Servicios y tiempos estándar"
      icono={Wrench}
      ruta="servicios"
      descripcion="Sin precio fijo, se calcula con horas × tarifa de la familia. Las horas también definen la duración del turno."
      vacio="Sin servicios."
      inicial={{ nombre: '', categoria: '', familia_id: null, horas_estandar: 1, precio: '', activo: true }}
      grupo={(x) => x.categoria || 'Sin categoría'}
      aBody={({ nombre, categoria, familia_id, horas_estandar, precio, activo }) => ({ nombre, categoria, familia_id, horas_estandar, precio: precio === null ? '' : precio, activo: !!activo })}
      render={(x) => (
        <>
          <span className="font-medium">{x.nombre}</span>
          <span className="ml-2 text-sm text-slate-500">
            {numero(x.horas_estandar)} h{x.precio != null ? ` · ${dinero(x.precio)}` : ''}
            {x.familia_id ? ` · ${fam(x.familia_id)}` : ''}
          </span>
        </>
      )}
      campos={(f, set, e) => (
        <>
          <Campo label="Nombre" value={f.nombre} onChange={(ev) => set({ ...f, nombre: ev.target.value })} error={e.nombre} />
          <Campo label="Categoría" value={f.categoria || ''} onChange={(ev) => set({ ...f, categoria: ev.target.value })} placeholder="Motor, frenos, tren delantero…" />
          <SelectFamilia form={f} setForm={set} errores={e} opcional />
          <div className="grid grid-cols-2 gap-3">
            <Campo label="Horas estándar" type="number" min="0" step="0.25" inputMode="decimal" value={f.horas_estandar} onChange={(ev) => set({ ...f, horas_estandar: ev.target.value })} error={e.horas_estandar} />
            <Campo label="Precio fijo sin IVA (opcional)" type="number" min="0" inputMode="decimal" value={f.precio ?? ''} onChange={(ev) => set({ ...f, precio: ev.target.value })} />
          </div>
        </>
      )}
    />
  );
}

function TiposDocumentacion() {
  const { catalogos } = useCatalogos();
  return (
    <Catalogo
      titulo="Tipos de documentación"
      icono={FileCheck2}
      ruta="tipos-documentacion"
      descripcion="VTV, RTO, seguro, oblea GNC, ruta… con cuántos días antes se avisa."
      vacio="Sin tipos de documentación."
      inicial={{ nombre: '', familias: [], dias_aviso: 30, activo: true }}
      aBody={({ nombre, familias, dias_aviso, activo }) => ({ nombre, familias: familias?.length ? familias : null, dias_aviso, activo: !!activo })}
      render={(x) => (
        <>
          <span className="font-medium">{x.nombre}</span>
          <span className="ml-2 text-sm text-slate-500">
            aviso {x.dias_aviso} días antes · {x.familias?.length ? x.familias.map((c) => catalogos?.familias.find((f) => f.codigo === c)?.nombre || c).join(', ') : 'todas las familias'}
          </span>
        </>
      )}
      campos={(f, set, e) => (
        <>
          <Campo label="Nombre" value={f.nombre} onChange={(ev) => set({ ...f, nombre: ev.target.value })} error={e.nombre} />
          <Campo label="Avisar con (días de anticipación)" type="number" min="0" value={f.dias_aviso} onChange={(ev) => set({ ...f, dias_aviso: ev.target.value })} />
          <p className="label">Aplica a (ninguna marcada = todas)</p>
          <div className="flex flex-wrap gap-2">
            {catalogos?.familias.map((fa) => {
              const on = (f.familias || []).includes(fa.codigo);
              return (
                <button
                  key={fa.codigo}
                  type="button"
                  onClick={() => set({ ...f, familias: on ? f.familias.filter((c) => c !== fa.codigo) : [...(f.familias || []), fa.codigo] })}
                  className={cx('min-h-[40px] rounded-lg border px-3 text-sm', on ? 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300' : 'border-slate-200 dark:border-slate-700')}
                >
                  {fa.nombre}
                </button>
              );
            })}
          </div>
        </>
      )}
    />
  );
}

function Estados() {
  return (
    <Catalogo
      titulo="Estados de orden"
      icono={Workflow}
      ruta="estados"
      descripcion="Los estados del sistema se pueden renombrar y recolorear. Podés sumar estados propios (ej.: “En tornería”)."
      vacio="Sin estados."
      inicial={{ nombre: '', color: 'slate', orden: '', es_final: false, activo: true }}
      aBody={({ nombre, color, orden, es_final, activo }) => ({ nombre, color, orden: orden === '' ? undefined : Number(orden), es_final: !!es_final, activo: !!activo })}
      render={(x) => (
        <span className="flex items-center gap-2">
          <span className="w-6 text-right text-sm tabular-nums text-slate-400">{x.orden}</span>
          <Badge tono={x.color}>{x.nombre}</Badge>
          {!!x.es_final && <span className="text-xs text-slate-500">final</span>}
        </span>
      )}
      campos={(f, set, e) => (
        <>
          <Campo label="Nombre" value={f.nombre} onChange={(ev) => set({ ...f, nombre: ev.target.value })} error={e.nombre} />
          <div>
            <p className="label">Color</p>
            <div className="flex flex-wrap gap-2">
              {COLORES.map((c) => (
                <button key={c} type="button" onClick={() => set({ ...f, color: c })} className={cx('rounded-full p-0.5', f.color === c && 'ring-2 ring-brand-500')}>
                  <Badge tono={c}>{f.nombre || 'Ejemplo'}</Badge>
                </button>
              ))}
            </div>
          </div>
          <Campo label="Orden" type="number" min="0" value={f.orden ?? ''} onChange={(ev) => set({ ...f, orden: ev.target.value })} ayuda="Posición en la barra de progreso de la orden" />
          {!f.codigo || !['recibido', 'en_diagnostico', 'presupuestado', 'aprobado', 'en_reparacion', 'esperando_repuestos', 'control_calidad', 'listo', 'entregado', 'cancelado'].includes(f.codigo) ? (
            <Interruptor checked={!!f.es_final} onChange={(v) => set({ ...f, es_final: v })} label="Estado final" descripcion="La orden queda cerrada y no se puede modificar" />
          ) : (
            <p className="text-xs text-slate-500">Estado del sistema: no se puede desactivar ni eliminar.</p>
          )}
        </>
      )}
    />
  );
}

function SiluetasFamilias() {
  const toast = useToast();
  const { catalogos, recargar } = useCatalogos();
  const [siluetas, setSiluetas] = useState([]);
  useEffect(() => {
    api.get('/admin-catalogos/siluetas').then(setSiluetas).catch(() => {});
  }, []);
  const cambiar = async (id, silueta) => {
    try {
      await api.put(`/admin-catalogos/familias/${id}`, { silueta });
      toast.ok('Silueta actualizada');
      recargar?.();
    } catch (e) {
      toast.error(e.message);
    }
  };
  return (
    <Panel titulo="Siluetas de recepción" icono={Shapes}>
      <p className="mb-3 text-sm text-slate-500">El dibujo donde se marcan los daños al recibir el vehículo.</p>
      <div className="space-y-2">
        {catalogos?.familias.map((f) => {
          const Icono = ICONOS_FAMILIA[f.codigo] || Shapes;
          return (
            <div key={f.id} className="flex items-center gap-3">
              <Icono className="h-5 w-5 text-slate-400" />
              <span className="flex-1 font-medium">{f.nombre}</span>
              <select className="input w-44" value={f.silueta} onChange={(e) => cambiar(f.id, e.target.value)} aria-label={`Silueta de ${f.nombre}`}>
                {siluetas.map((s) => (
                  <option key={s} value={s}>
                    {s.charAt(0).toUpperCase() + s.slice(1)}
                  </option>
                ))}
              </select>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

export function PortalConfig() {
  const toast = useToast();
  const [p, setP] = useState(null);
  useEffect(() => {
    api.get('/config/portal').then(setP).catch((e) => toast.error(e.message));
  }, [toast]);
  if (!p) return <PantallaCarga />;
  const guardar = async (cambios) => {
    const anterior = p;
    setP({ ...p, ...cambios });
    try {
      setP(await api.put('/config/portal', cambios));
      toast.ok('Guardado');
    } catch (e) {
      setP(anterior);
      toast.error(e.message);
    }
  };
  return (
    <Panel titulo="Portal de clientes y seguimiento" icono={Globe}>
      <div className="space-y-4">
        <Interruptor checked={p.activo} onChange={(v) => guardar({ activo: v })} label="Portal activo" descripcion="Flotas y clientes con usuario entran con su email y contraseña." />
        <Interruptor checked={p.seguimiento} onChange={(v) => guardar({ seguimiento: v })} label="Link de seguimiento de órdenes" descripcion="El cliente ve el estado, presupuestos y fotos de su orden sin usuario." />
        <Interruptor checked={p.turnos_online} onChange={(v) => guardar({ turnos_online: v })} label="Turnos online" descripcion="Pueden pedir turno en los horarios libres de la agenda. Quedan “pendientes” hasta que los confirmes." />
        <Interruptor checked={p.carga_lecturas} onChange={(v) => guardar({ carga_lecturas: v })} label="Carga de km / horas" descripcion="Las flotas cargan el odómetro y se recalculan los services." />
        <Campo
          className="max-w-xs"
          label="Turnos online hasta (días adelante)"
          type="number"
          min="1"
          max="180"
          defaultValue={p.dias_anticipacion_turno}
          onBlur={(e) => Number(e.target.value) !== p.dias_anticipacion_turno && guardar({ dias_anticipacion_turno: Number(e.target.value) })}
        />
        <p className="text-sm text-slate-500">
          Para dar acceso: en <b>Clientes</b>, abrí la flota y agregá un responsable, o abrí un cliente particular y creale un acceso al portal.
        </p>
      </div>
    </Panel>
  );
}

export default function ConfigCatalogos() {
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <Servicios />
      <Estados />
      <TiposVehiculo />
      <CamposPersonalizados />
      <Checklists />
      <TiposDocumentacion />
      <SiluetasFamilias />
    </div>
  );
}
