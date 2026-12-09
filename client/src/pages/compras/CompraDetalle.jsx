import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ShoppingCart, FileDown, Send, PackageCheck, Pencil, Ban, Trash2, MessageCircle, ClipboardList } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useConfirm } from '../../context/ConfirmContext';
import { ESTADOS_COMPRA } from '../../lib/etiquetas';
import ModalAviso from '../../components/avisos/ModalAviso';
import { Badge, Campo, Interruptor, Modal, PantallaCarga, Spinner, Vacio } from '../../components/ui';
import { Dato, Panel, Volver } from '../../components/ui/extra';
import { cx, dinero, fecha, numero } from '../../lib/format';

function ModalRecibir({ c, onCerrar, onGuardado }) {
  const toast = useToast();
  const pendientes = c.items.filter((i) => Number(i.cantidad_recibida) < Number(i.cantidad));
  const [cant, setCant] = useState(() => Object.fromEntries(pendientes.map((i) => [i.id, Math.round((Number(i.cantidad) - Number(i.cantidad_recibida)) * 100) / 100])));
  const [factura, setFactura] = useState(c.numero_factura || '');
  const [actualizar, setActualizar] = useState(true);
  const [cerrar, setCerrar] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const guardar = async () => {
    setGuardando(true);
    try {
      const recibidos = Object.entries(cant).map(([id, cantidad]) => ({ id: Number(id), cantidad: Number(cantidad || 0) }));
      onGuardado(await api.post(`/compras/${c.id}/recibir`, { recibidos, numero_factura: factura, actualizar_costos: actualizar, cerrar }));
      toast.ok('Mercadería recibida: el stock ya está actualizado');
    } catch (e) {
      toast.error(e.message);
      setGuardando(false);
    }
  };

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo="Recibir mercadería"
      ancho="max-w-2xl"
      pie={
        <>
          <button className="btn-secondary" onClick={onCerrar}>Cancelar</button>
          <button className="btn-primary" onClick={guardar} disabled={guardando}>
            {guardando && <Spinner className="h-4 w-4 text-white" />} Confirmar recepción
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-500">Revisá lo que llegó. Si vino menos, corregí la cantidad: el resto queda pendiente.</p>
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {pendientes.map((i) => (
            <li key={i.id} className="flex items-center gap-3 p-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{i.descripcion}</span>
                <span className="block text-xs text-slate-500">
                  Pedido {numero(i.cantidad)} · ya recibido {numero(i.cantidad_recibida)}
                  {!i.repuesto_id && ' · no ingresa stock'}
                </span>
              </span>
              <input
                className="input w-24 text-right"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={cant[i.id]}
                onChange={(e) => setCant((x) => ({ ...x, [i.id]: e.target.value }))}
                aria-label={`Cantidad recibida de ${i.descripcion}`}
              />
            </li>
          ))}
        </ul>
        <Campo label="N° de factura o remito del proveedor" value={factura} onChange={(e) => setFactura(e.target.value)} />
        <Interruptor checked={actualizar} onChange={setActualizar} label="Actualizar costos" descripcion="Toma el costo de esta compra y recalcula el precio de venta con el margen de cada repuesto" />
        <Interruptor checked={cerrar} onChange={setCerrar} label="Dar la compra por terminada" descripcion="Aunque falte algo (el proveedor no lo va a mandar)" />
      </div>
    </Modal>
  );
}

export default function CompraDetalle() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { puede } = useAuth();
  const toast = useToast();
  const confirmar = useConfirm();
  const [c, setC] = useState(null);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(() => {
    api.get(`/compras/${id}`).then(setC).catch((e) => setError(e.message));
  }, [id]);
  useEffect(cargar, [cargar]);

  if (error) return <Vacio icono={ShoppingCart} titulo="No se pudo abrir la compra" texto={error} accion={<Link to="/compras" className="btn-secondary">Volver</Link>} />;
  if (!c) return <PantallaCarga />;

  const editar = puede('compras.editar');
  const e = ESTADOS_COMPRA[c.estado] || {};
  const recibible = ['borrador', 'enviada', 'recibida_parcial'].includes(c.estado);

  const accion = async (url, msg, conf) => {
    if (conf && !(await confirmar(conf))) return;
    setOcupado(true);
    try {
      setC(await api.post(url));
      if (msg) toast.ok(msg);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setOcupado(false);
    }
  };

  const eliminar = async () => {
    if (!(await confirmar({ titulo: 'Eliminar compra', texto: `Se borra el borrador OC #${c.numero}.`, boton: 'Eliminar', peligro: true }))) return;
    try {
      await api.del(`/compras/${c.id}`);
      navigate('/compras');
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <>
      <Volver to="/compras">Compras</Volver>
      <div className="card mb-5 p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/10">
            <ShoppingCart className="h-8 w-8" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold">OC #{c.numero}</h1>
              <Badge tono={e.tono}>{e.nombre}</Badge>
              {!!c.urgente && <Badge tono="red">Urgente</Badge>}
            </div>
            <p className="mt-1 font-medium">{c.proveedor.razon_social}</p>
            <p className="text-sm text-slate-500">
              {fecha(c.fecha)} · por {c.creado_por_nombre || '—'}
              {c.orden_id && (
                <>
                  {' · '}
                  <Link to={`/ordenes/${c.orden_id}`} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline dark:text-brand-400">
                    <ClipboardList className="h-3.5 w-3.5" /> OT #{c.orden_numero} {c.orden_dominio && `· ${c.orden_dominio}`}
                  </Link>
                </>
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 lg:max-w-md lg:justify-end">
            {editar && recibible && puede('inventario.editar') && (
              <button className="btn-primary" onClick={() => setModal('recibir')}>
                <PackageCheck className="h-4 w-4" /> Recibir
              </button>
            )}
            {editar && c.estado === 'borrador' && (
              <button className="btn-secondary" onClick={() => accion(`/compras/${c.id}/enviar`, 'Marcada como pedida')} disabled={ocupado}>
                <Send className="h-4 w-4" /> Marcar como pedida
              </button>
            )}
            {['borrador', 'enviada'].includes(c.estado) && (c.proveedor.telefono || c.proveedor.email) && (
              <button className="btn-secondary" onClick={() => setModal('aviso')}>
                <MessageCircle className="h-4 w-4 text-emerald-600" /> Enviar pedido
              </button>
            )}
            <a href={`/api/compras/${c.id}/pdf`} target="_blank" rel="noreferrer" className="btn-secondary">
              <FileDown className="h-4 w-4" /> PDF
            </a>
            {editar && c.estado === 'borrador' && (
              <>
                <Link to={`/compras/${c.id}/editar`} className="btn-ghost btn-icon" aria-label="Editar">
                  <Pencil className="h-4 w-4" />
                </Link>
                <button className="btn-ghost btn-icon text-red-600" onClick={eliminar} aria-label="Eliminar">
                  <Trash2 className="h-4 w-4" />
                </button>
              </>
            )}
            {editar && c.estado === 'enviada' && (
              <button
                className="btn-ghost text-red-600"
                disabled={ocupado}
                onClick={() => accion(`/compras/${c.id}/cancelar`, 'Compra cancelada', { titulo: 'Cancelar compra', texto: 'El proveedor no la va a entregar.', boton: 'Cancelar compra', peligro: true })}
              >
                <Ban className="h-4 w-4" /> Cancelar
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <Panel titulo="Ítems" sinPadding className="lg:col-span-2">
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {c.items.map((i) => {
              const completo = Number(i.cantidad_recibida) >= Number(i.cantidad);
              return (
                <li key={i.id} className="flex items-center gap-3 px-5 py-3">
                  <span className="min-w-0 flex-1">
                    {i.repuesto_id ? (
                      <Link to={`/inventario/${i.repuesto_id}`} className="block truncate font-medium hover:underline">
                        {i.descripcion}
                      </Link>
                    ) : (
                      <span className="block truncate font-medium">{i.descripcion}</span>
                    )}
                    <span className="block text-xs text-slate-500">
                      {i.codigo_interno ? <span className="font-mono">{i.codigo_interno}</span> : 'Fuera de inventario'}
                      {Number(i.costo_unitario) > 0 && ` · ${dinero(i.costo_unitario, c.moneda)} c/u`}
                    </span>
                  </span>
                  <span className="text-right text-sm">
                    <span className="block font-semibold tabular-nums">
                      {numero(i.cantidad)} {i.unidad || ''}
                    </span>
                    {Number(i.cantidad_recibida) > 0 && (
                      <span className={cx('block text-xs', completo ? 'text-emerald-600' : 'text-amber-600')}>
                        {completo ? '✓ recibido' : `recibido ${numero(i.cantidad_recibida)}`}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          {Number(c.total) > 0 && (
            <p className="border-t border-slate-100 px-5 py-3 text-right text-sm dark:border-slate-800">
              Total estimado sin IVA: <b className="text-lg">{dinero(c.total, c.moneda)}</b>
            </p>
          )}
        </Panel>
        <Panel titulo="Datos">
          <dl className="space-y-3">
            <Dato label="Moneda">{c.moneda === 'USD' ? 'Dólares' : 'Pesos'}</Dato>
            <Dato label="Factura / remito">{c.numero_factura}</Dato>
            <Dato label="Recepción">{c.fecha_recepcion ? fecha(c.fecha_recepcion, true) : null}</Dato>
            <Dato label="Proveedor">
              {[c.proveedor.contacto, c.proveedor.telefono, c.proveedor.email].filter(Boolean).join(' · ') || null}
            </Dato>
            {c.notas && <Dato label="Notas">{c.notas}</Dato>}
          </dl>
        </Panel>
      </div>

      {modal === 'aviso' && <ModalAviso tipo="compra" id={c.id} onCerrar={() => setModal(null)} />}
      {modal === 'recibir' && (
        <ModalRecibir
          c={c}
          onCerrar={() => setModal(null)}
          onGuardado={(x) => {
            setC(x);
            setModal(null);
          }}
        />
      )}
    </>
  );
}
