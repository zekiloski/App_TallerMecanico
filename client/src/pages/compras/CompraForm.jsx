import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Plus, Trash2, Truck, AlertTriangle, ClipboardList, PencilLine } from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { Campo, Interruptor, PageHeader, PantallaCarga, Spinner } from '../../components/ui';
import { Autocompletar, Panel, Volver } from '../../components/ui/extra';
import { dinero, numero } from '../../lib/format';
import { RepuestoOpcion } from '../ordenes/ItemsOrden';
import ProveedorForm from './ProveedorForm';

const hoy = () => new Date().toLocaleDateString('sv-SE');

/** Alta y edición (en borrador) de una orden de compra */
export default function CompraForm() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const editando = !!id;
  const ordenId = params.get('orden_id');

  const [cargando, setCargando] = useState(editando || !!ordenId);
  const [proveedor, setProveedor] = useState(null);
  const [orden, setOrden] = useState(null);
  const [form, setForm] = useState({ fecha: hoy(), moneda: 'ARS', urgente: !!ordenId, notas: '', marcar_orden_esperando: true });
  const [items, setItems] = useState([]);
  const [campos, setCampos] = useState({});
  const [guardando, setGuardando] = useState(false);
  const [nuevoProveedor, setNuevoProveedor] = useState(false);
  const [buscandoSug, setBuscandoSug] = useState(false);

  useEffect(() => {
    if (editando) {
      api
        .get(`/compras/${id}`)
        .then((c) => {
          if (c.estado !== 'borrador') return navigate(`/compras/${id}`, { replace: true });
          setProveedor(c.proveedor);
          setForm({ fecha: c.fecha, moneda: c.moneda, urgente: !!c.urgente, notas: c.notas || '', marcar_orden_esperando: false });
          if (c.orden_id) setOrden({ id: c.orden_id, numero: c.orden_numero, dominio: c.orden_dominio });
          setItems(c.items.map((i) => ({ key: i.id, repuesto_id: i.repuesto_id, codigo_interno: i.codigo_interno, descripcion: i.descripcion, cantidad: i.cantidad, costo_unitario: i.costo_unitario, stock_actual: i.stock_actual, unidad: i.unidad })));
        })
        .catch((e) => toast.error(e.message))
        .finally(() => setCargando(false));
    } else if (ordenId) {
      api
        .get(`/ordenes/${ordenId}`)
        .then((o) => setOrden({ id: o.id, numero: o.numero, dominio: o.vehiculo.dominio, vehiculo: `${o.vehiculo.marca} ${o.vehiculo.modelo}` }))
        .catch((e) => toast.error(e.message))
        .finally(() => setCargando(false));
    }
  }, [id, ordenId]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));
  const setItem = (key, k, v) => setItems((l) => l.map((x) => (x.key === key ? { ...x, [k]: v } : x)));

  const agregarRepuesto = (r, cantidad = 1) => {
    setItems((l) => {
      const ya = l.find((x) => x.repuesto_id === r.id);
      if (ya) return l.map((x) => (x === ya ? { ...x, cantidad: Number(x.cantidad) + cantidad } : x));
      const costo = r.costo != null && (r.moneda_costo || 'ARS') === form.moneda ? r.costo : '';
      return [...l, { key: `r${r.id}-${Date.now()}`, repuesto_id: r.id, codigo_interno: r.codigo_interno, descripcion: r.descripcion, cantidad, costo_unitario: costo, stock_actual: r.stock_actual, unidad: r.unidad }];
    });
  };

  const agregarLibre = () => setItems((l) => [...l, { key: `l${Date.now()}`, repuesto_id: null, descripcion: '', cantidad: 1, costo_unitario: '' }]);

  const agregarFaltantes = async () => {
    setBuscandoSug(true);
    try {
      const sug = await api.get('/compras/sugerencias', { proveedor_id: proveedor?.id });
      if (!sug.length) toast.ok(proveedor ? 'No hay faltantes de lo que se le compra a este proveedor' : 'No hay repuestos con stock bajo');
      sug.forEach((r) => agregarRepuesto(r, r.sugerido));
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBuscandoSug(false);
    }
  };

  const total = items.reduce((s, i) => s + Number(i.cantidad || 0) * Number(i.costo_unitario || 0), 0);

  const guardar = async () => {
    if (!proveedor) return setCampos({ proveedor_id: 'Elegí un proveedor' });
    setGuardando(true);
    setCampos({});
    try {
      const body = {
        ...form,
        proveedor_id: proveedor.id,
        orden_id: orden?.id || null,
        items: items.map(({ repuesto_id, descripcion, cantidad, costo_unitario }) => ({ repuesto_id, descripcion, cantidad, costo_unitario })),
      };
      if (editando) delete body.marcar_orden_esperando;
      const c = editando ? await api.put(`/compras/${id}`, body) : await api.post('/compras', body);
      toast.ok(editando ? 'Compra actualizada' : `OC #${c.numero} creada`);
      navigate(`/compras/${c.id}`, { replace: true });
    } catch (e) {
      setCampos(e.campos);
      toast.error(e.message);
      setGuardando(false);
    }
  };

  if (cargando) return <PantallaCarga />;

  return (
    <>
      <Volver to={editando ? `/compras/${id}` : orden ? `/ordenes/${orden.id}` : '/compras'}>{editando ? 'Compra' : orden ? `OT #${orden.numero}` : 'Compras'}</Volver>
      <PageHeader titulo={editando ? 'Editar compra' : orden ? 'Pedido de repuestos para una orden' : 'Nueva orden de compra'} />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Panel titulo="Proveedor" icono={Truck}>
            {proveedor ? (
              <div className="flex items-center gap-3 rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-800/50">
                <span className="flex-1">
                  <span className="block font-medium">{proveedor.razon_social}</span>
                  <span className="block text-xs text-slate-500">{[proveedor.rubro, proveedor.telefono].filter(Boolean).join(' · ')}</span>
                </span>
                <button className="btn-ghost min-h-0 px-2 py-1 text-xs" onClick={() => setProveedor(null)}>
                  Cambiar
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <Autocompletar
                  autoFocus
                  placeholder="Buscá el proveedor"
                  error={campos.proveedor_id}
                  minimo={1}
                  buscar={(q) => api.get('/compras/proveedores', { q, pageSize: 8 }).then((r) => r.data)}
                  onElegir={setProveedor}
                  renderItem={(p) => (
                    <span className="text-sm">
                      <b>{p.razon_social}</b>
                      <span className="block text-xs text-slate-500">{[p.rubro, p.contacto].filter(Boolean).join(' · ')}</span>
                    </span>
                  )}
                />
                <button className="text-sm font-medium text-brand-700 hover:underline dark:text-brand-400" onClick={() => setNuevoProveedor(true)}>
                  + Cargar un proveedor nuevo
                </button>
              </div>
            )}
          </Panel>

          <Panel
            titulo="Ítems"
            sinPadding
            accion={
              <button className="btn-ghost min-h-[40px] px-3 text-sm" onClick={agregarFaltantes} disabled={buscandoSug}>
                {buscandoSug ? <Spinner className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4 text-amber-500" />} Agregar faltantes
              </button>
            }
          >
            <div className="space-y-3 p-5">
              <Autocompletar
                placeholder="Buscá en el inventario por código o descripción"
                buscar={(q) => api.get('/repuestos/buscar', { q })}
                onElegir={(r) => agregarRepuesto(r)}
                renderItem={(r) => <RepuestoOpcion r={r} conPrecios={false} />}
              />
              <button className="flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline dark:text-brand-400" onClick={agregarLibre}>
                <PencilLine className="h-4 w-4" /> Agregar algo que no está en el inventario (no ingresa stock)
              </button>
            </div>
            {items.length > 0 && (
              <ul className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800 dark:border-slate-800">
                {items.map((it) => (
                  <li key={it.key} className="grid grid-cols-[1fr_auto] gap-3 px-5 py-3 sm:grid-cols-[1fr_7rem_9rem_auto] sm:items-center">
                    <div className="min-w-0">
                      {it.repuesto_id ? (
                        <>
                          <p className="truncate font-medium">{it.descripcion}</p>
                          <p className="text-xs text-slate-500">
                            <span className="font-mono">{it.codigo_interno}</span> · stock {numero(it.stock_actual)}
                          </p>
                        </>
                      ) : (
                        <input className="input" placeholder="Descripción" value={it.descripcion} onChange={(e) => setItem(it.key, 'descripcion', e.target.value)} />
                      )}
                    </div>
                    <button className="btn-ghost btn-icon text-red-600 sm:order-last" onClick={() => setItems((l) => l.filter((x) => x.key !== it.key))} aria-label="Quitar">
                      <Trash2 className="h-4 w-4" />
                    </button>
                    <label className="text-xs text-slate-500">
                      Cantidad
                      <input className="input mt-1" type="number" min="0" step="0.01" inputMode="decimal" value={it.cantidad} onChange={(e) => setItem(it.key, 'cantidad', e.target.value)} />
                    </label>
                    <label className="text-xs text-slate-500">
                      Costo unit. ({form.moneda})
                      <input className="input mt-1" type="number" min="0" inputMode="decimal" placeholder="Opcional" value={it.costo_unitario} onChange={(e) => setItem(it.key, 'costo_unitario', e.target.value)} />
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {items.length > 0 && (
              <p className="border-t border-slate-100 px-5 py-3 text-right text-sm dark:border-slate-800">
                Total estimado sin IVA: <b className="text-lg">{dinero(total, form.moneda)}</b>
              </p>
            )}
          </Panel>
        </div>

        <div className="space-y-5">
          {orden && (
            <Panel titulo="Orden de trabajo" icono={ClipboardList}>
              <p className="font-medium">
                OT #{orden.numero} {orden.dominio && <span className="font-mono">· {orden.dominio}</span>}
              </p>
              {orden.vehiculo && <p className="text-sm text-slate-500">{orden.vehiculo}</p>}
              {!editando && (
                <div className="mt-3">
                  <Interruptor checked={form.marcar_orden_esperando} onChange={set('marcar_orden_esperando')} label='Pasar a "Esperando repuestos"' descripcion="Cuando llegue la mercadería queda anotado en la orden" />
                </div>
              )}
            </Panel>
          )}
          <Panel titulo="Datos">
            <div className="space-y-4">
              <Campo label="Fecha" type="date" value={form.fecha} onChange={set('fecha')} />
              <Campo as="select" label="Moneda" value={form.moneda} onChange={set('moneda')}>
                <option value="ARS">Pesos</option>
                <option value="USD">Dólares</option>
              </Campo>
              <Interruptor checked={form.urgente} onChange={set('urgente')} label="Pedido urgente" />
              <Campo as="textarea" rows={3} label="Notas para el proveedor" value={form.notas} onChange={set('notas')} />
            </div>
          </Panel>
          <button className="btn-primary w-full py-4" onClick={guardar} disabled={guardando || !items.length}>
            {guardando ? <Spinner className="h-5 w-5 text-white" /> : <Plus className="h-5 w-5" />} {editando ? 'Guardar cambios' : 'Crear orden de compra'}
          </button>
          {!items.length && <p className="text-center text-sm text-slate-500">Agregá al menos un ítem.</p>}
        </div>
      </div>

      {nuevoProveedor && (
        <ProveedorForm
          onCerrar={() => setNuevoProveedor(false)}
          onGuardado={(p) => {
            setProveedor(p);
            setNuevoProveedor(false);
          }}
        />
      )}
    </>
  );
}
