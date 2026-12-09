import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Package, Pencil, SlidersHorizontal, ArrowDownLeft, ArrowUpRight, Wrench, ShoppingCart, AlertTriangle, Truck } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Badge, Campo, Modal, PantallaCarga, Spinner, Vacio } from '../../components/ui';
import { Dato, Opciones, Panel, Volver } from '../../components/ui/extra';
import { UNIDADES } from '../../lib/etiquetas';
import { cx, dinero, fecha, numero } from '../../lib/format';
import RepuestoForm from './RepuestoForm';
import { stockBajo } from './Inventario';

function ModalAjuste({ r, onCerrar, onGuardado }) {
  const toast = useToast();
  const [modo, setModo] = useState('real');
  const [valor, setValor] = useState('');
  const [nota, setNota] = useState('');
  const [campos, setCampos] = useState({});
  const [guardando, setGuardando] = useState(false);
  const delta = modo === 'real' ? (valor === '' ? 0 : Number(valor) - Number(r.stock_actual)) : Number(valor || 0);

  const guardar = async () => {
    setGuardando(true);
    setCampos({});
    try {
      const body = modo === 'real' ? { stock_real: valor, nota } : { diferencia: valor, nota };
      onGuardado(await api.post(`/repuestos/${r.id}/ajuste`, body));
      toast.ok('Stock ajustado');
    } catch (e) {
      setCampos(e.campos);
      toast.error(e.message);
      setGuardando(false);
    }
  };

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo="Ajustar stock"
      pie={
        <>
          <button className="btn-secondary" onClick={onCerrar}>Cancelar</button>
          <button className="btn-primary" onClick={guardar} disabled={guardando || !delta}>
            {guardando && <Spinner className="h-4 w-4 text-white" />} Ajustar
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm">
          Stock actual: <b>{numero(r.stock_actual)} {UNIDADES[r.unidad]?.toLowerCase()}</b>
        </p>
        <Opciones
          columnas="grid-cols-2"
          valor={modo}
          onCambiar={(m) => (setModo(m), setValor(''))}
          opciones={[
            { valor: 'real', label: 'Conté el stock' },
            { valor: 'diferencia', label: 'Sumar / restar' },
          ]}
        />
        <Campo
          label={modo === 'real' ? 'Cantidad contada' : 'Diferencia (negativo para restar)'}
          type="number"
          step="0.01"
          inputMode="decimal"
          autoFocus
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          error={campos.stock_real || campos.diferencia}
        />
        {!!delta && (
          <p className={cx('text-sm font-medium', delta > 0 ? 'text-emerald-600' : 'text-red-600')}>
            {delta > 0 ? '+' : ''}
            {numero(Math.round(delta * 100) / 100)} → queda en {numero(Math.round((Number(r.stock_actual) + delta) * 100) / 100)}
          </p>
        )}
        <Campo label="Motivo" placeholder="Ej.: inventario mensual, rotura, devolución" value={nota} onChange={(e) => setNota(e.target.value)} error={campos.nota} />
      </div>
    </Modal>
  );
}

const TIPO_MOV = {
  entrada: { label: 'Entrada', icono: ArrowDownLeft, color: 'text-emerald-600' },
  salida: { label: 'Salida', icono: ArrowUpRight, color: 'text-red-600' },
  ajuste: { label: 'Ajuste', icono: SlidersHorizontal, color: 'text-slate-500' },
};

export default function RepuestoDetalle() {
  const { id } = useParams();
  const { puede } = useAuth();
  const [r, setR] = useState(null);
  const [error, setError] = useState('');
  const [categorias, setCategorias] = useState([]);
  const [modal, setModal] = useState(null);
  const conPrecios = puede('ordenes.precios');

  const cargar = useCallback(() => {
    api.get(`/repuestos/${id}`).then(setR).catch((e) => setError(e.message));
  }, [id]);
  useEffect(cargar, [cargar]);
  useEffect(() => {
    api.get('/repuestos/categorias').then(setCategorias).catch(() => {});
  }, []);

  if (error) return <Vacio icono={Package} titulo="No se pudo abrir el repuesto" texto={error} accion={<Link to="/inventario" className="btn-secondary">Volver</Link>} />;
  if (!r) return <PantallaCarga />;
  const editar = puede('inventario.editar');
  const bajo = stockBajo(r);

  return (
    <>
      <Volver to="/inventario">Inventario</Volver>
      <div className="card mb-5 p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/10">
            <Package className="h-8 w-8" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold">{r.descripcion}</h1>
            <p className="text-sm text-slate-500">
              <span className="font-mono font-semibold">{r.codigo_interno}</span>
              {r.codigo_original && ` · OEM ${r.codigo_original}`}
              {r.marca && ` · ${r.marca}`}
              {r.categoria && ` · ${r.categoria}`}
            </p>
            {!r.activo && <Badge tono="red" className="mt-2">Dado de baja</Badge>}
          </div>
          {editar && (
            <div className="flex gap-2">
              <button className="btn-secondary" onClick={() => setModal('ajuste')}>
                <SlidersHorizontal className="h-4 w-4" /> Ajustar stock
              </button>
              <button className="btn-secondary" onClick={() => setModal('editar')}>
                <Pencil className="h-4 w-4" /> Editar
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className={cx('card p-4', bajo && 'ring-2 ring-amber-400')}>
          <p className="text-sm text-slate-500">Stock actual</p>
          <p className={cx('text-3xl font-bold tabular-nums', bajo && 'text-amber-600', Number(r.stock_actual) < 0 && 'text-red-600')}>{numero(r.stock_actual)}</p>
          <p className="text-xs text-slate-500">
            {UNIDADES[r.unidad]} · mínimo {numero(r.stock_minimo)}
          </p>
          {bajo && (
            <p className="mt-2 flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-3.5 w-3.5" /> Reponer
            </p>
          )}
        </div>
        <div className="card p-4">
          <p className="text-sm text-slate-500">Pedido a proveedores</p>
          <p className="text-3xl font-bold tabular-nums">{numero(r.pedido_pendiente)}</p>
          <p className="text-xs text-slate-500">pendiente de recibir</p>
        </div>
        {conPrecios && (
          <>
            <div className="card p-4">
              <p className="text-sm text-slate-500">Costo</p>
              <p className="text-2xl font-bold tabular-nums">{dinero(r.costo, r.moneda_costo)}</p>
              <p className="text-xs text-slate-500">
                {r.moneda_costo === 'USD' ? `≈ ${dinero(Number(r.costo) * Number(r.cotizacion_usd || 0))} · ` : ''}margen {numero(r.margen_pct)}%
              </p>
            </div>
            <div className="card p-4">
              <p className="text-sm text-slate-500">Precio de venta</p>
              <p className="text-2xl font-bold tabular-nums">{dinero(r.precio_venta)}</p>
              <p className="text-xs text-slate-500">
                sin IVA · con IVA {numero(r.alicuota_iva)}%: {dinero(Number(r.precio_venta) * (1 + Number(r.alicuota_iva) / 100))}
              </p>
            </div>
          </>
        )}
      </div>

      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <Panel titulo="Equivalencias">
          {r.equivalencias.length === 0 ? (
            <p className="text-sm text-slate-500">Sin equivalencias cargadas.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {r.equivalencias.map((e) => (
                <li key={e.id}>
                  <span className="font-mono font-semibold">{e.codigo}</span>
                  {e.marca && <span className="text-slate-500"> · {e.marca}</span>}
                  {e.equivalente_id && (
                    <Link to={`/inventario/${e.equivalente_id}`} className="ml-2 text-brand-700 hover:underline dark:text-brand-400">
                      {e.equivalente_codigo} (stock {numero(e.equivalente_stock)})
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel titulo="Compatibilidad">
          {r.compatibilidad.length === 0 ? (
            <p className="text-sm text-slate-500">Sin compatibilidad cargada.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {r.compatibilidad.map((c) => (
                <li key={c.id}>
                  {[c.familia || 'Todas las familias', c.marca, c.modelo].filter(Boolean).join(' · ')}
                  {(c.anio_desde || c.anio_hasta) && <span className="text-slate-500"> ({c.anio_desde || '…'}–{c.anio_hasta || '…'})</span>}
                </li>
              ))}
            </ul>
          )}
          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <Dato label="Ubicación">{r.ubicacion}</Dato>
            <Dato label="Unidad">{UNIDADES[r.unidad]}</Dato>
          </dl>
        </Panel>
      </div>

      <Panel titulo="Movimientos" sinPadding>
        {r.movimientos.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">Todavía no hay movimientos.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {r.movimientos.map((m) => {
              const t = TIPO_MOV[m.tipo] || TIPO_MOV.ajuste;
              const ref =
                m.ref_tipo === 'orden' && m.orden_numero ? (
                  <Link to={`/ordenes/${m.ref_id}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline dark:text-brand-400">
                    <Wrench className="h-3 w-3" /> OT #{m.orden_numero}
                  </Link>
                ) : m.ref_tipo === 'compra' && m.compra_numero ? (
                  <Link to={`/compras/${m.ref_id}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline dark:text-brand-400">
                    <ShoppingCart className="h-3 w-3" /> OC #{m.compra_numero}
                  </Link>
                ) : null;
              return (
                <li key={m.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                  <t.icono className={cx('h-5 w-5 shrink-0', t.color)} />
                  <span className="min-w-0 flex-1">
                    <span className="block">
                      {m.nota || t.label} {ref && <> · {ref}</>}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {fecha(m.created_at, true)}
                      {m.usuario && ` · ${m.usuario}`}
                      {conPrecios && m.costo_unitario != null && Number(m.costo_unitario) > 0 && ` · costo ${dinero(m.costo_unitario)}`}
                    </span>
                  </span>
                  <span className={cx('w-20 text-right font-semibold tabular-nums', Number(m.cantidad) > 0 ? 'text-emerald-600' : 'text-red-600')}>
                    {Number(m.cantidad) > 0 ? '+' : ''}
                    {numero(m.cantidad)}
                  </span>
                  <span className="w-16 text-right text-xs text-slate-500 tabular-nums">= {numero(m.stock_resultante)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      {r.movimientos.length >= 50 && (
        <p className="mt-2 flex items-center justify-center gap-1 text-xs text-slate-500">
          <Truck className="h-3.5 w-3.5" /> Se muestran los últimos 50 movimientos.
        </p>
      )}

      {modal === 'editar' && (
        <RepuestoForm
          repuesto={r}
          categorias={categorias}
          onCerrar={() => setModal(null)}
          onGuardado={(x) => {
            setR(x);
            setModal(null);
          }}
        />
      )}
      {modal === 'ajuste' && (
        <ModalAjuste
          r={r}
          onCerrar={() => setModal(null)}
          onGuardado={(x) => {
            setR(x);
            setModal(null);
          }}
        />
      )}
    </>
  );
}
