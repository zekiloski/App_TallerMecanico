import { useEffect, useState } from 'react';
import { Plus, Trash2, Calculator } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useCatalogos } from '../../context/CatalogosContext';
import { UNIDADES } from '../../lib/etiquetas';
import { Campo, Modal, Spinner } from '../../components/ui';
import { dinero, numero } from '../../lib/format';

const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/** Alta y edición de repuestos con cálculo de precio por margen */
export default function RepuestoForm({ repuesto, categorias, onCerrar, onGuardado }) {
  const { puede } = useAuth();
  const { catalogos } = useCatalogos();
  const toast = useToast();
  const conPrecios = puede('ordenes.precios');
  const editando = !!repuesto;
  const cotizacion = Number(catalogos?.facturacion?.cotizacion_usd || repuesto?.cotizacion_usd || 0);
  const margenDefault = catalogos?.facturacion?.margen_default ?? 40;

  const [form, setForm] = useState({
    codigo_interno: repuesto?.codigo_interno || '',
    codigo_original: repuesto?.codigo_original || '',
    descripcion: repuesto?.descripcion || '',
    marca: repuesto?.marca || '',
    categoria_id: repuesto?.categoria_id || '',
    unidad: repuesto?.unidad || 'unidad',
    ubicacion: repuesto?.ubicacion || '',
    moneda_costo: repuesto?.moneda_costo || 'ARS',
    costo: repuesto?.costo ?? '',
    margen_pct: repuesto?.margen_pct ?? margenDefault,
    precio_venta: repuesto?.precio_venta ?? '',
    alicuota_iva: repuesto?.alicuota_iva ?? catalogos?.facturacion?.iva_default ?? 21,
    stock_minimo: repuesto?.stock_minimo ?? '',
    stock_inicial: '',
  });
  const [equivalencias, setEquivalencias] = useState(repuesto?.equivalencias?.map(({ codigo, marca }) => ({ codigo, marca: marca || '' })) || []);
  const [compat, setCompat] = useState(
    repuesto?.compatibilidad?.map(({ familia_id, marca, modelo, anio_desde, anio_hasta }) => ({ familia_id: familia_id || '', marca: marca || '', modelo: modelo || '', anio_desde: anio_desde || '', anio_hasta: anio_hasta || '' })) || []
  );
  const [precioManual, setPrecioManual] = useState(editando);
  const [campos, setCampos] = useState({});
  const [guardando, setGuardando] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const costoArs = Number(form.costo || 0) * (form.moneda_costo === 'USD' ? cotizacion : 1);
  const sugerido = r2(costoArs * (1 + Number(form.margen_pct || 0) / 100));
  const margenReal = costoArs > 0 && form.precio_venta !== '' ? ((Number(form.precio_venta) - costoArs) / costoArs) * 100 : null;

  // Sin precio a mano, el precio sigue al costo y al margen
  useEffect(() => {
    if (!precioManual && conPrecios) setForm((f) => ({ ...f, precio_venta: form.costo === '' ? '' : sugerido }));
  }, [sugerido, precioManual]); // eslint-disable-line react-hooks/exhaustive-deps

  const guardar = async () => {
    setGuardando(true);
    setCampos({});
    try {
      const body = {
        ...form,
        equivalencias: equivalencias.filter((e) => e.codigo.trim()),
        compatibilidad: compat.filter((c) => c.familia_id || c.marca || c.modelo),
      };
      if (editando) delete body.stock_inicial;
      if (!conPrecios) ['costo', 'margen_pct', 'precio_venta', 'moneda_costo'].forEach((k) => delete body[k]);
      const r = editando ? await api.put(`/repuestos/${repuesto.id}`, body) : await api.post('/repuestos', body);
      toast.ok(editando ? 'Repuesto actualizado' : `Repuesto ${r.codigo_interno} creado`);
      onGuardado(r);
    } catch (e) {
      setCampos(e.campos);
      toast.error(e.message);
    } finally {
      setGuardando(false);
    }
  };

  const setLista = (setter) => (i, k, v) => setter((l) => l.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const setEq = setLista(setEquivalencias);
  const setCo = setLista(setCompat);

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={editando ? `Editar ${repuesto.codigo_interno}` : 'Nuevo repuesto'}
      ancho="max-w-3xl"
      pie={
        <>
          <button className="btn-secondary" onClick={onCerrar}>Cancelar</button>
          <button className="btn-primary" onClick={guardar} disabled={guardando}>
            {guardando && <Spinner className="h-4 w-4 text-white" />} Guardar
          </button>
        </>
      }
    >
      <div className="space-y-6">
        <section className="grid gap-4 sm:grid-cols-2">
          <Campo label="Descripción" value={form.descripcion} onChange={set('descripcion')} error={campos.descripcion} className="sm:col-span-2" autoFocus />
          <Campo label="Código interno" placeholder={editando ? '' : 'Vacío = automático'} value={form.codigo_interno} onChange={set('codigo_interno')} error={campos.codigo_interno} />
          <Campo label="Código original / OEM" value={form.codigo_original} onChange={set('codigo_original')} />
          <Campo label="Marca" value={form.marca} onChange={set('marca')} />
          <Campo as="select" label="Categoría" value={form.categoria_id} onChange={set('categoria_id')}>
            <option value="">Sin categoría</option>
            {categorias.map((c) => (
              <option key={c.id} value={c.id}>
                {c.padre_id ? '— ' : ''}
                {c.nombre}
              </option>
            ))}
          </Campo>
          <Campo as="select" label="Unidad de venta" value={form.unidad} onChange={set('unidad')} ayuda="Lubricantes: por litro o por envase">
            {Object.entries(UNIDADES).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </Campo>
          <Campo label="Ubicación" placeholder="Ej.: Estante B3" value={form.ubicacion} onChange={set('ubicacion')} />
        </section>

        {conPrecios && (
          <section className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
            <p className="mb-3 flex items-center gap-2 font-semibold">
              <Calculator className="h-4 w-4 text-brand-600" /> Costo y precio (sin IVA)
            </p>
            <div className="grid gap-4 sm:grid-cols-4">
              <Campo as="select" label="Moneda del costo" value={form.moneda_costo} onChange={set('moneda_costo')}>
                <option value="ARS">Pesos</option>
                <option value="USD">Dólares</option>
              </Campo>
              <Campo label={`Costo (${form.moneda_costo})`} type="number" min="0" inputMode="decimal" value={form.costo} onChange={set('costo')} error={campos.costo} />
              <Campo label="Margen %" type="number" min="0" inputMode="decimal" value={form.margen_pct} onChange={set('margen_pct')} />
              <Campo
                label="Precio de venta (ARS)"
                type="number"
                min="0"
                inputMode="decimal"
                value={form.precio_venta}
                onChange={(e) => {
                  setPrecioManual(true);
                  set('precio_venta')(e);
                }}
                error={campos.precio_venta}
              />
              <Campo as="select" label="IVA" value={form.alicuota_iva} onChange={set('alicuota_iva')}>
                {(catalogos?.facturacion.alicuotas || [0, 10.5, 21, 27]).map((a) => (
                  <option key={a} value={a}>{a}%</option>
                ))}
              </Campo>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500">
              {form.moneda_costo === 'USD' && <span>Cotización: {dinero(cotizacion)} → costo {dinero(costoArs)}</span>}
              <span>
                Sugerido con {numero(form.margen_pct || 0)}%: <b className="text-slate-800 dark:text-slate-200">{dinero(sugerido)}</b>
              </span>
              {margenReal != null && precioManual && <span>Margen real: {numero(r2(margenReal))}%</span>}
              {precioManual && (
                <button type="button" className="font-medium text-brand-700 hover:underline dark:text-brand-400" onClick={() => setPrecioManual(false)}>
                  Usar el sugerido
                </button>
              )}
            </div>
            {form.moneda_costo === 'USD' && <p className="mt-2 text-xs text-slate-500">Cuando cambie la cotización, usá "Actualizar precios en dólares" en el inventario.</p>}
          </section>
        )}

        <section className="grid gap-4 sm:grid-cols-2">
          <Campo label="Stock mínimo (alerta)" type="number" min="0" inputMode="decimal" value={form.stock_minimo} onChange={set('stock_minimo')} />
          {!editando && <Campo label="Stock inicial" type="number" min="0" inputMode="decimal" value={form.stock_inicial} onChange={set('stock_inicial')} ayuda="Después se mueve con compras, órdenes y ajustes" />}
        </section>

        <section>
          <div className="mb-2 flex items-center justify-between">
            <p className="font-semibold">Equivalencias</p>
            <button type="button" className="btn-ghost min-h-[36px] px-3 text-sm" onClick={() => setEquivalencias((l) => [...l, { codigo: '', marca: '' }])}>
              <Plus className="h-4 w-4" /> Agregar
            </button>
          </div>
          {equivalencias.length === 0 && <p className="text-sm text-slate-500">Códigos de otras marcas que sirven igual (ej.: filtro Mann W712/75 = Fram PH5949).</p>}
          <div className="space-y-2">
            {equivalencias.map((e, i) => (
              <div key={i} className="flex gap-2">
                <input className="input" placeholder="Código" value={e.codigo} onChange={(ev) => setEq(i, 'codigo', ev.target.value)} />
                <input className="input" placeholder="Marca" value={e.marca} onChange={(ev) => setEq(i, 'marca', ev.target.value)} />
                <button type="button" className="btn-ghost btn-icon text-red-600" onClick={() => setEquivalencias((l) => l.filter((_, j) => j !== i))} aria-label="Quitar">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>

        <section>
          <div className="mb-2 flex items-center justify-between">
            <p className="font-semibold">Compatibilidad</p>
            <button type="button" className="btn-ghost min-h-[36px] px-3 text-sm" onClick={() => setCompat((l) => [...l, { familia_id: '', marca: '', modelo: '', anio_desde: '', anio_hasta: '' }])}>
              <Plus className="h-4 w-4" /> Agregar
            </button>
          </div>
          {compat.length === 0 && <p className="text-sm text-slate-500">Para qué vehículos sirve. Al cargar repuestos en una orden, los compatibles aparecen primero.</p>}
          <div className="space-y-2">
            {compat.map((c, i) => (
              <div key={i} className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2 dark:bg-slate-800/40 sm:grid-cols-[1.2fr_1fr_1fr_0.7fr_0.7fr_auto]">
                <select className="input" value={c.familia_id} onChange={(e) => setCo(i, 'familia_id', e.target.value)}>
                  <option value="">Todas las familias</option>
                  {catalogos?.familias.map((f) => (
                    <option key={f.id} value={f.id}>{f.nombre}</option>
                  ))}
                </select>
                <input className="input" placeholder="Marca" value={c.marca} onChange={(e) => setCo(i, 'marca', e.target.value)} />
                <input className="input" placeholder="Modelo" value={c.modelo} onChange={(e) => setCo(i, 'modelo', e.target.value)} />
                <input className="input" placeholder="Desde" inputMode="numeric" value={c.anio_desde} onChange={(e) => setCo(i, 'anio_desde', e.target.value)} />
                <input className="input" placeholder="Hasta" inputMode="numeric" value={c.anio_hasta} onChange={(e) => setCo(i, 'anio_hasta', e.target.value)} />
                <button type="button" className="btn-ghost btn-icon text-red-600" onClick={() => setCompat((l) => l.filter((_, j) => j !== i))} aria-label="Quitar">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </Modal>
  );
}
