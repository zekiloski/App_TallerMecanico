import { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Wrench, Package, Handshake, Check, X } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useConfirm } from '../../context/ConfirmContext';
import { useCatalogos } from '../../context/CatalogosContext';
import { TIPO_ITEM } from '../../lib/etiquetas';
import { Badge, Campo, Modal, Spinner, Vacio } from '../../components/ui';
import { Autocompletar, Opciones, Panel } from '../../components/ui/extra';
import { dinero, numero } from '../../lib/format';

const ICONO_TIPO = { mano_obra: Wrench, repuesto: Package, tercero: Handshake };

/** Ítem de un repuesto en el autocompletar (stock, precio y compatibilidad) */
export function RepuestoOpcion({ r, conPrecios }) {
  return (
    <span className="flex justify-between gap-3 text-sm">
      <span>
        <b>{r.codigo_interno}</b> · {r.descripcion}
        <span className="block text-xs text-slate-500">
          {[r.marca, r.codigo_original].filter(Boolean).join(' · ')}
          {r.compatible && <span className="ml-1 font-medium text-emerald-600">✓ Compatible</span>}
        </span>
      </span>
      <span className="shrink-0 text-right text-xs text-slate-500">
        Stock {numero(r.stock_actual)}
        {conPrecios && r.precio_venta != null && <span className="block font-semibold text-slate-700 dark:text-slate-200">{dinero(r.precio_venta)}</span>}
      </span>
    </span>
  );
}

/**
 * Alta/edición de una línea (mano de obra, repuesto o tercero).
 * Sirve para órdenes y presupuestos: urlBase = '/ordenes/12' o '/presupuestos/5'.
 */
function ItemForm({ urlBase, vehiculo, conPrecios, conMecanico, item, tipoInicial, onCerrar, onGuardado }) {
  const { catalogos } = useCatalogos();
  const toast = useToast();
  const editando = !!item;
  const [form, setForm] = useState({
    tipo: item?.tipo || tipoInicial || 'mano_obra',
    descripcion: item?.descripcion || '',
    servicio_id: item?.servicio_id || null,
    repuesto_id: item?.repuesto_id || null,
    mecanico_id: item?.mecanico_id || '',
    cantidad: item?.cantidad ?? '',
    precio_unitario: item?.precio_unitario ?? '',
    costo_unitario: item?.costo_unitario ?? '',
    alicuota_iva: item?.alicuota_iva ?? catalogos?.facturacion.iva_default ?? 21,
    descuento_pct: item?.descuento_pct ?? '',
  });
  const [repuesto, setRepuesto] = useState(item?.repuesto_id ? { codigo_interno: item.codigo_interno, descripcion: item.descripcion } : null);
  const [campos, setCampos] = useState({});
  const [guardando, setGuardando] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));

  const servicios = useMemo(() => {
    const familiaId = catalogos?.familias.find((f) => f.codigo === vehiculo?.familia)?.id;
    return (catalogos?.servicios || []).filter((s) => !s.familia_id || !familiaId || s.familia_id === familiaId);
  }, [catalogos, vehiculo?.familia]);

  const elegirServicio = (id) => {
    const s = servicios.find((x) => x.id === Number(id));
    if (!s) return setForm((f) => ({ ...f, servicio_id: null }));
    setForm((f) => ({
      ...f,
      servicio_id: s.id,
      descripcion: s.nombre,
      cantidad: s.precio != null ? 1 : s.horas_estandar,
      precio_unitario: s.precio != null ? s.precio : vehiculo?.tarifa_hora ?? f.precio_unitario,
    }));
  };

  const elegirRepuesto = (r) => {
    setRepuesto(r);
    setForm((f) => ({
      ...f,
      repuesto_id: r.id,
      descripcion: r.descripcion,
      precio_unitario: r.precio_venta ?? f.precio_unitario,
      costo_unitario: r.costo ?? f.costo_unitario,
      alicuota_iva: r.alicuota_iva,
      cantidad: f.cantidad || 1,
    }));
  };

  const subtotal = Number(form.cantidad || 0) * Number(form.precio_unitario || 0) * (1 - Number(form.descuento_pct || 0) / 100);

  const guardar = async () => {
    setGuardando(true);
    setCampos({});
    try {
      const body = { ...form };
      if (!conPrecios) {
        delete body.precio_unitario;
        delete body.costo_unitario;
        delete body.descuento_pct;
      }
      if (body.tipo !== 'mano_obra' || !conMecanico) body.mecanico_id = null;
      const url = `${urlBase}/items${editando ? `/${item.id}` : ''}`;
      onGuardado(editando ? await api.put(url, body) : await api.post(url, body));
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
      titulo={editando ? 'Editar línea' : 'Agregar línea'}
      ancho="max-w-xl"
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
        {!editando && (
          <Opciones
            valor={form.tipo}
            onCambiar={(tipo) => setForm((f) => ({ ...f, tipo, servicio_id: null, repuesto_id: null }))}
            opciones={Object.entries(TIPO_ITEM).map(([valor, label]) => ({ valor, label, icono: ICONO_TIPO[valor] }))}
          />
        )}

        {form.tipo === 'mano_obra' && !editando && (
          <Campo as="select" label="Servicio del catálogo (opcional)" value={form.servicio_id || ''} onChange={(e) => elegirServicio(e.target.value)}>
            <option value="">— Escribir a mano —</option>
            {servicios.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre} ({numero(s.horas_estandar)} h)
              </option>
            ))}
          </Campo>
        )}

        {form.tipo === 'repuesto' && (
          <div>
            {repuesto ? (
              <div className="flex items-center gap-3 rounded-xl bg-slate-50 px-4 py-3 text-sm dark:bg-slate-800/50">
                <Package className="h-5 w-5 text-slate-400" />
                <span className="flex-1">
                  <b>{repuesto.codigo_interno}</b> · {repuesto.descripcion}
                  {repuesto.stock_actual != null && <span className="block text-xs text-slate-500">Stock: {numero(repuesto.stock_actual)}</span>}
                </span>
                <button className="btn-ghost min-h-0 px-2 py-1 text-xs" onClick={() => (setRepuesto(null), set('repuesto_id')(null))}>
                  Cambiar
                </button>
              </div>
            ) : (
              <Autocompletar
                label="Buscar en inventario"
                placeholder="Código, código original o descripción"
                buscar={(q) => api.get('/repuestos/buscar', { q, vehiculo_id: vehiculo?.id })}
                onElegir={elegirRepuesto}
                renderItem={(r) => <RepuestoOpcion r={r} conPrecios={conPrecios} />}
              />
            )}
            {!repuesto && <p className="mt-1 text-xs text-slate-500">¿No está en el inventario? Escribí la descripción abajo (no descuenta stock).</p>}
          </div>
        )}

        <Campo label="Descripción" value={form.descripcion} onChange={set('descripcion')} error={campos.descripcion} />

        <div className="grid grid-cols-2 gap-4">
          <Campo
            label={form.tipo === 'mano_obra' ? 'Horas' : 'Cantidad'}
            type="number"
            step="0.1"
            min="0"
            inputMode="decimal"
            value={form.cantidad}
            onChange={set('cantidad')}
            error={campos.cantidad}
            placeholder="1"
          />
          {form.tipo === 'mano_obra' && conMecanico && (
            <Campo as="select" label="Mecánico" value={form.mecanico_id || ''} onChange={set('mecanico_id')}>
              <option value="">—</option>
              {catalogos?.mecanicos.map((m) => (
                <option key={m.id} value={m.id}>{m.nombre}</option>
              ))}
            </Campo>
          )}
          {conPrecios && (
            <>
              <Campo
                label={form.tipo === 'mano_obra' ? 'Tarifa por hora (sin IVA)' : 'Precio unitario (sin IVA)'}
                type="number"
                min="0"
                inputMode="decimal"
                value={form.precio_unitario}
                onChange={set('precio_unitario')}
                error={campos.precio_unitario}
                placeholder={form.tipo === 'mano_obra' ? String(vehiculo?.tarifa_hora ?? '') : ''}
              />
              {form.tipo === 'tercero' && (
                <Campo label="Costo (lo que cobra el tercero)" type="number" min="0" inputMode="decimal" value={form.costo_unitario} onChange={set('costo_unitario')} />
              )}
              <Campo as="select" label="IVA" value={form.alicuota_iva} onChange={set('alicuota_iva')}>
                {(catalogos?.facturacion.alicuotas || [0, 10.5, 21, 27]).map((a) => (
                  <option key={a} value={a}>{a}%</option>
                ))}
              </Campo>
              <Campo label="Descuento %" type="number" min="0" max="100" inputMode="decimal" value={form.descuento_pct} onChange={set('descuento_pct')} />
            </>
          )}
        </div>
        {conPrecios && (
          <p className="text-right text-sm text-slate-500">
            Subtotal sin IVA: <b className="text-base text-slate-900 dark:text-white">{dinero(subtotal)}</b>
          </p>
        )}
        {!conPrecios && <p className="text-xs text-slate-500">El precio lo completa el sistema con la tarifa o el precio de lista.</p>}
      </div>
    </Modal>
  );
}

/** Bloque de totales con IVA discriminado */
export function Totales({ subtotal, ivaPorAlicuota, total, extra }) {
  return (
    <div className="border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-800 dark:bg-slate-800/40">
      <dl className="ml-auto max-w-xs space-y-1 text-sm">
        <div className="flex justify-between">
          <dt className="text-slate-500">Subtotal sin IVA</dt>
          <dd className="tabular-nums">{dinero(subtotal)}</dd>
        </div>
        {Object.entries(ivaPorAlicuota || {})
          .filter(([, m]) => Number(m))
          .map(([al, m]) => (
            <div key={al} className="flex justify-between">
              <dt className="text-slate-500">IVA {numero(al)}%</dt>
              <dd className="tabular-nums">{dinero(m)}</dd>
            </div>
          ))}
        <div className="flex justify-between border-t border-slate-200 pt-2 text-lg font-bold dark:border-slate-700">
          <dt>Total</dt>
          <dd className="tabular-nums">{dinero(total)}</dd>
        </div>
        {extra}
      </dl>
    </div>
  );
}

const ESTADO_ITEM = { aprobado: { tono: 'emerald', icono: Check, label: 'Aprobado' }, rechazado: { tono: 'red', icono: X, label: 'Rechazado' } };

/**
 * Lista de líneas agrupadas por tipo, con alta/edición/baja y totales.
 * La usan la orden de trabajo y el presupuesto.
 */
export function ListaItems({ doc, urlBase, vehiculo, conPrecios, conMecanico, editable, onCambio, titulo = 'Trabajos y repuestos', avisoStock = true }) {
  const toast = useToast();
  const confirmar = useConfirm();
  const [modal, setModal] = useState(null);

  const eliminar = async (it) => {
    const texto = `"${it.descripcion}"${avisoStock && it.repuesto_id ? ' (el repuesto vuelve al stock)' : ''}`;
    if (!(await confirmar({ titulo: 'Quitar línea', texto, boton: 'Quitar', peligro: true }))) return;
    try {
      onCambio(await api.del(`${urlBase}/items/${it.id}`));
    } catch (e) {
      toast.error(e.message);
    }
  };

  const grupos = Object.keys(TIPO_ITEM)
    .map((tipo) => ({ tipo, items: doc.items.filter((i) => i.tipo === tipo) }))
    .filter((g) => g.items.length);

  return (
    <Panel
      titulo={titulo}
      sinPadding
      accion={
        editable && (
          <button className="btn-primary min-h-[40px]" onClick={() => setModal({})}>
            <Plus className="h-4 w-4" /> Agregar
          </button>
        )
      }
    >
      {doc.items.length === 0 ? (
        <Vacio
          icono={Wrench}
          titulo="Todavía no hay líneas cargadas"
          texto="Cargá la mano de obra, los repuestos y los trabajos de terceros."
          accion={
            editable && (
              <div className="flex flex-wrap justify-center gap-2">
                {Object.entries(TIPO_ITEM).map(([tipo, label]) => {
                  const I = ICONO_TIPO[tipo];
                  return (
                    <button key={tipo} className="btn-secondary" onClick={() => setModal({ tipo })}>
                      <I className="h-4 w-4" /> {label}
                    </button>
                  );
                })}
              </div>
            )
          }
        />
      ) : (
        <>
          {grupos.map((g) => {
            const I = ICONO_TIPO[g.tipo];
            return (
              <div key={g.tipo}>
                <p className="flex items-center gap-2 bg-slate-50 px-5 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-800/40">
                  <I className="h-4 w-4" /> {TIPO_ITEM[g.tipo]}
                </p>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {g.items.map((it) => {
                    const est = ESTADO_ITEM[it.estado];
                    return (
                      <li key={it.id} className="flex items-center gap-3 px-5 py-3">
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium">
                            {it.descripcion}
                            {it.codigo_interno && <span className="ml-2 font-mono text-xs text-slate-500">{it.codigo_interno}</span>}
                            {est && (
                              <Badge tono={est.tono} className="ml-2">
                                {est.label}
                              </Badge>
                            )}
                          </span>
                          <span className="block text-sm text-slate-500">
                            {numero(it.cantidad)} {it.tipo === 'mano_obra' ? 'h' : it.unidad || 'u.'}
                            {conPrecios && ` × ${dinero(it.precio_unitario)}`}
                            {conPrecios && Number(it.descuento_pct) > 0 && ` · desc. ${numero(it.descuento_pct)}%`}
                            {it.mecanico && ` · ${it.mecanico}`}
                            {it.presupuesto_item_id && ' · del presupuesto'}
                          </span>
                        </span>
                        {conPrecios && <span className="text-right font-semibold tabular-nums">{dinero(it.subtotal)}</span>}
                        {editable && (
                          <span className="flex shrink-0">
                            <button className="btn-ghost btn-icon" onClick={() => setModal({ item: it })} aria-label="Editar">
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button className="btn-ghost btn-icon text-red-600" onClick={() => eliminar(it)} aria-label="Quitar">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
          {conPrecios && <Totales subtotal={doc.subtotal} ivaPorAlicuota={doc.ivaPorAlicuota} total={doc.total} />}
        </>
      )}
      {modal && (
        <ItemForm
          urlBase={urlBase}
          vehiculo={vehiculo}
          conPrecios={conPrecios}
          conMecanico={conMecanico}
          item={modal.item}
          tipoInicial={modal.tipo}
          onCerrar={() => setModal(null)}
          onGuardado={(d) => {
            setModal(null);
            onCambio(d);
          }}
        />
      )}
    </Panel>
  );
}

export default function ItemsOrden({ orden, editable, onCambio }) {
  const { puede } = useAuth();
  return (
    <ListaItems
      doc={orden}
      urlBase={`/ordenes/${orden.id}`}
      vehiculo={orden.vehiculo}
      conPrecios={!orden.precios_ocultos}
      conMecanico
      editable={editable && puede('ordenes.editar')}
      onCambio={onCambio}
    />
  );
}
