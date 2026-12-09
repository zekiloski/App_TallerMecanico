import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Package, AlertTriangle, RefreshCw, Tags, Pencil, Trash2, ChevronRight, MapPin } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useConfirm } from '../../context/ConfirmContext';
import { useCatalogos } from '../../context/CatalogosContext';
import { Badge, Campo, Modal, PageHeader, Paginacion, PantallaCarga, Vacio } from '../../components/ui';
import { Buscador } from '../../components/ui/extra';
import { cx, dinero, numero } from '../../lib/format';
import RepuestoForm from './RepuestoForm';

export const stockBajo = (r) => Number(r.stock_minimo) > 0 && Number(r.stock_actual) <= Number(r.stock_minimo);

function ModalCategorias({ categorias, onCerrar, onCambio }) {
  const toast = useToast();
  const confirmar = useConfirm();
  const [editando, setEditando] = useState(null);

  const guardar = async () => {
    try {
      const body = { nombre: editando.nombre, padre_id: editando.padre_id || null };
      if (editando.id) await api.put(`/repuestos/categorias/${editando.id}`, body);
      else await api.post('/repuestos/categorias', body);
      setEditando(null);
      onCambio();
    } catch (e) {
      toast.error(e.message);
    }
  };
  const eliminar = async (c) => {
    if (!(await confirmar({ titulo: 'Eliminar categoría', texto: `"${c.nombre}". Sus repuestos quedan sin categoría.`, boton: 'Eliminar', peligro: true }))) return;
    try {
      await api.del(`/repuestos/categorias/${c.id}`);
      onCambio();
    } catch (e) {
      toast.error(e.message);
    }
  };
  const raiz = categorias.filter((c) => !c.padre_id);
  return (
    <Modal abierto onCerrar={onCerrar} titulo="Categorías de repuestos">
      {editando ? (
        <div className="space-y-4">
          <Campo label="Nombre" autoFocus value={editando.nombre} onChange={(e) => setEditando((x) => ({ ...x, nombre: e.target.value }))} />
          <Campo as="select" label="Dentro de" value={editando.padre_id || ''} onChange={(e) => setEditando((x) => ({ ...x, padre_id: e.target.value }))}>
            <option value="">— Categoría principal —</option>
            {raiz
              .filter((c) => c.id !== editando.id)
              .map((c) => (
                <option key={c.id} value={c.id}>{c.nombre}</option>
              ))}
          </Campo>
          <div className="flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setEditando(null)}>Cancelar</button>
            <button className="btn-primary" onClick={guardar} disabled={!editando.nombre?.trim()}>Guardar</button>
          </div>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {raiz.flatMap((c) => [c, ...categorias.filter((h) => h.padre_id === c.id)]).map((c) => (
              <li key={c.id} className={cx('flex items-center gap-2 py-2', c.padre_id && 'pl-6')}>
                <span className="flex-1">
                  {c.nombre} <span className="text-xs text-slate-400">({c.repuestos})</span>
                </span>
                <button className="btn-ghost btn-icon" onClick={() => setEditando(c)} aria-label="Editar">
                  <Pencil className="h-4 w-4" />
                </button>
                <button className="btn-ghost btn-icon text-red-600" onClick={() => eliminar(c)} aria-label="Eliminar">
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
          <button className="btn-secondary mt-4 w-full" onClick={() => setEditando({ nombre: '', padre_id: '' })}>
            <Plus className="h-4 w-4" /> Nueva categoría
          </button>
        </>
      )}
    </Modal>
  );
}

export default function Inventario() {
  const { puede } = useAuth();
  const { catalogos } = useCatalogos();
  const toast = useToast();
  const confirmar = useConfirm();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [res, setRes] = useState(null);
  const [categorias, setCategorias] = useState([]);
  const [modal, setModal] = useState(null);
  const conPrecios = puede('ordenes.precios');
  const filtros = { q: params.get('q') || '', categoria_id: params.get('categoria') || '', stock_bajo: params.get('bajo') || '', page: Number(params.get('page')) || 1 };
  const setFiltro = (k, v) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    if (k !== 'page') p.delete('page');
    setParams(p, { replace: true });
  };

  const cargar = useCallback(() => {
    api
      .get('/repuestos', { q: filtros.q, categoria_id: filtros.categoria_id, stock_bajo: filtros.stock_bajo ? 'true' : '', page: filtros.page })
      .then(setRes)
      .catch((e) => toast.error(e.message));
  }, [params.toString()]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(cargar, [cargar]);
  const cargarCategorias = useCallback(() => api.get('/repuestos/categorias').then(setCategorias).catch(() => {}), []);
  useEffect(() => {
    cargarCategorias();
  }, [cargarCategorias]);

  const recalcular = async () => {
    const cot = catalogos?.facturacion?.cotizacion_usd;
    if (!(await confirmar({ titulo: 'Actualizar precios en dólares', texto: `Se recalcula el precio de venta de los repuestos con costo en USD usando la cotización de ${dinero(cot)} (se cambia en Configuración).`, boton: 'Actualizar' }))) return;
    try {
      const r = await api.post('/repuestos/recalcular-precios', { solo_usd: true });
      toast.ok(`${r.cambiados} de ${r.revisados} precios actualizados`);
      cargar();
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <>
      <PageHeader
        titulo="Inventario"
        subtitulo="Repuestos, lubricantes y neumáticos con su stock"
        acciones={
          puede('inventario.editar') && (
            <>
              {conPrecios && (
                <button className="btn-secondary" onClick={recalcular} title="Recalcular precios con la cotización del dólar">
                  <RefreshCw className="h-4 w-4" /> <span className="hidden sm:inline">Precios USD</span>
                </button>
              )}
              <button className="btn-secondary" onClick={() => setModal('categorias')}>
                <Tags className="h-4 w-4" /> <span className="hidden sm:inline">Categorías</span>
              </button>
              <button className="btn-primary" onClick={() => setModal('nuevo')}>
                <Plus className="h-5 w-5" /> Nuevo repuesto
              </button>
            </>
          )
        }
      />
      <div className="card">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 dark:border-slate-800 md:flex-row">
          <Buscador className="flex-1" placeholder="Código, código original, equivalencia, descripción o marca" valor={filtros.q} onCambiar={(q) => setFiltro('q', q)} />
          <select className="input md:w-56" value={filtros.categoria_id} onChange={(e) => setFiltro('categoria', e.target.value)}>
            <option value="">Todas las categorías</option>
            {categorias.map((c) => (
              <option key={c.id} value={c.id}>
                {c.padre_id ? '— ' : ''}
                {c.nombre}
              </option>
            ))}
          </select>
          <button
            onClick={() => setFiltro('bajo', filtros.stock_bajo ? '' : '1')}
            className={cx(
              'flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-medium',
              filtros.stock_bajo ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300' : 'border-slate-200 dark:border-slate-700'
            )}
          >
            <AlertTriangle className="h-4 w-4" /> Stock bajo
          </button>
        </div>
        {!res ? (
          <PantallaCarga />
        ) : res.data.length === 0 ? (
          <Vacio
            icono={Package}
            titulo={filtros.q || filtros.stock_bajo || filtros.categoria_id ? 'Sin resultados' : 'Todavía no hay repuestos'}
            texto={filtros.stock_bajo ? 'No hay repuestos por debajo del mínimo. 👌' : filtros.q ? 'Probá con otro código o descripción.' : 'Cargá los repuestos que tenés en el depósito.'}
          />
        ) : (
          <>
            <table className="table-base hidden md:table">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Descripción</th>
                  <th>Categoría</th>
                  <th className="text-right">Stock</th>
                  {conPrecios && <th className="text-right">Costo</th>}
                  {conPrecios && <th className="text-right">Precio s/IVA</th>}
                  <th />
                </tr>
              </thead>
              <tbody>
                {res.data.map((r) => (
                  <tr key={r.id} className="cursor-pointer" onClick={() => navigate(`/inventario/${r.id}`)}>
                    <td>
                      <span className="font-mono text-sm font-semibold">{r.codigo_interno}</span>
                      {r.codigo_original && <span className="block font-mono text-xs text-slate-500">{r.codigo_original}</span>}
                    </td>
                    <td>
                      {r.descripcion}
                      <span className="block text-xs text-slate-500">
                        {[r.marca, r.ubicacion && `📍 ${r.ubicacion}`].filter(Boolean).join(' · ')}
                      </span>
                    </td>
                    <td className="text-sm text-slate-500">{r.categoria || '—'}</td>
                    <td className="text-right">
                      <span className={cx('font-semibold tabular-nums', stockBajo(r) && 'text-amber-600', Number(r.stock_actual) < 0 && 'text-red-600')}>{numero(r.stock_actual)}</span>
                      <span className="block text-xs text-slate-400">{r.unidad}</span>
                    </td>
                    {conPrecios && (
                      <td className="text-right text-sm tabular-nums text-slate-500">
                        {dinero(r.costo, r.moneda_costo)}
                      </td>
                    )}
                    {conPrecios && <td className="text-right font-semibold tabular-nums">{dinero(r.precio_venta)}</td>}
                    <td>
                      <ChevronRight className="h-5 w-5 text-slate-300" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 md:hidden">
              {res.data.map((r) => (
                <li key={r.id}>
                  <Link to={`/inventario/${r.id}`} className="flex items-center gap-3 px-4 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{r.descripcion}</span>
                      <span className="block text-xs text-slate-500">
                        <span className="font-mono">{r.codigo_interno}</span>
                        {r.marca && ` · ${r.marca}`}
                        {r.ubicacion && (
                          <>
                            {' · '}
                            <MapPin className="inline h-3 w-3" /> {r.ubicacion}
                          </>
                        )}
                      </span>
                    </span>
                    <span className="text-right">
                      {stockBajo(r) ? <Badge tono="amber">{numero(r.stock_actual)}</Badge> : <span className="font-semibold">{numero(r.stock_actual)}</span>}
                      {conPrecios && <span className="block text-xs text-slate-500">{dinero(r.precio_venta)}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
        {res && <Paginacion {...res} onCambiar={(page) => setFiltro('page', String(page))} />}
      </div>

      {modal === 'nuevo' && <RepuestoForm categorias={categorias} onCerrar={() => setModal(null)} onGuardado={(r) => navigate(`/inventario/${r.id}`)} />}
      {modal === 'categorias' && <ModalCategorias categorias={categorias} onCerrar={() => setModal(null)} onCambio={cargarCategorias} />}
    </>
  );
}
