import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ClipboardList, ClipboardPlus, Shapes, Clock, User } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useCatalogos } from '../../context/CatalogosContext';
import { ICONOS_FAMILIA } from '../../config/nav';
import { PRIORIDADES, TIPOS_ORDEN } from '../../lib/etiquetas';
import { Badge, PageHeader, Paginacion, PantallaCarga, Vacio } from '../../components/ui';
import { Buscador } from '../../components/ui/extra';
import { cx, dinero, relativo } from '../../lib/format';

function Chip({ activo, onClick, children, contador }) {
  return (
    <button
      onClick={onClick}
      className={cx(
        'flex min-h-[40px] shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium transition',
        activo
          ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
          : 'border-slate-200 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:text-slate-300'
      )}
    >
      {children}
      {contador != null && <span className={cx('rounded-full px-1.5 text-xs', activo ? 'bg-white/20' : 'bg-slate-100 dark:bg-slate-800')}>{contador}</span>}
    </button>
  );
}

export default function Ordenes() {
  const { usuario, puede } = useAuth();
  const { catalogos } = useCatalogos();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const esMecanico = usuario.rol === 'mecanico';
  const filtros = {
    q: params.get('q') || '',
    estado: params.get('estado') ?? 'abiertas',
    familia: params.get('familia') || '',
    mias: params.get('mias') ?? (esMecanico ? 'true' : ''),
    page: Number(params.get('page')) || 1,
  };
  const [res, setRes] = useState(null);
  const [conteo, setConteo] = useState([]);

  const setFiltro = (cambios) => {
    const n = { ...filtros, page: 1, ...cambios };
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(n)) if (v !== '' && v != null && !(k === 'page' && v === 1)) p.set(k, v);
    if (n.estado === '') p.set('estado', '');
    setParams(p, { replace: true });
  };

  const clave = params.toString();
  const cargar = useCallback(() => {
    api.get('/ordenes', filtros).then(setRes).catch((e) => toast.error(e.message));
  }, [clave]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(cargar, [cargar]);
  useEffect(() => {
    api.get('/ordenes/conteo').then(setConteo).catch(() => {});
  }, []);

  const abiertas = conteo.filter((e) => !e.es_final).reduce((s, e) => s + e.cantidad, 0);

  return (
    <>
      <PageHeader
        titulo="Órdenes de trabajo"
        subtitulo="Lo que está pasando en el taller"
        acciones={
          puede('ordenes.editar') && (
            <Link to="/ordenes/nueva" className="btn-primary">
              <ClipboardPlus className="h-5 w-5" /> Nueva orden
            </Link>
          )
        }
      />

      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        <Chip activo={filtros.estado === 'abiertas'} onClick={() => setFiltro({ estado: 'abiertas' })} contador={abiertas}>
          En taller
        </Chip>
        {conteo.map((e) => (
          <Chip key={e.codigo} activo={filtros.estado === e.codigo} onClick={() => setFiltro({ estado: e.codigo })} contador={e.es_final ? null : e.cantidad}>
            {e.nombre}
          </Chip>
        ))}
        <Chip activo={filtros.estado === ''} onClick={() => setFiltro({ estado: '' })}>
          Todas
        </Chip>
      </div>

      <div className="card">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 dark:border-slate-800 md:flex-row">
          <Buscador className="flex-1" placeholder="N° de orden, patente, cliente…" valor={filtros.q} onCambiar={(q) => setFiltro({ q })} />
          <select className="input md:w-48" value={filtros.familia} onChange={(e) => setFiltro({ familia: e.target.value })}>
            <option value="">Todas las familias</option>
            {catalogos?.familias.map((f) => (
              <option key={f.codigo} value={f.codigo}>{f.nombre}</option>
            ))}
          </select>
          <label className="flex min-h-[44px] shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3.5 text-sm dark:border-slate-700">
            <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={filtros.mias === 'true'} onChange={(e) => setFiltro({ mias: e.target.checked ? 'true' : 'false' })} />
            Solo las mías
          </label>
        </div>

        {!res ? (
          <PantallaCarga />
        ) : res.data.length === 0 ? (
          <Vacio
            icono={ClipboardList}
            titulo="No hay órdenes con estos filtros"
            accion={
              puede('ordenes.editar') && (
                <Link to="/ordenes/nueva" className="btn-primary">
                  <ClipboardPlus className="h-5 w-5" /> Nueva orden
                </Link>
              )
            }
          />
        ) : (
          <ul className="grid grid-cols-1 gap-3 p-3 md:grid-cols-2 xl:grid-cols-3">
            {res.data.map((o) => {
              const Icono = ICONOS_FAMILIA[o.familia] || Shapes;
              return (
                <li key={o.id}>
                  <Link
                    to={`/ordenes/${o.id}`}
                    className={cx(
                      'flex h-full flex-col gap-3 rounded-2xl border p-4 transition hover:shadow-md',
                      o.prioridad === 'urgente'
                        ? 'border-red-300 bg-red-50/50 dark:border-red-500/40 dark:bg-red-500/5'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800">
                        <Icono className="h-6 w-6" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-bold">#{o.numero}</span>
                          <span className="rounded-md border border-slate-300 px-1.5 font-mono text-xs font-bold dark:border-slate-600">{o.dominio || 'S/D'}</span>
                          {o.prioridad !== 'normal' && <Badge tono={PRIORIDADES[o.prioridad].tono}>{PRIORIDADES[o.prioridad].nombre}</Badge>}
                        </div>
                        <p className="mt-0.5 truncate font-medium">
                          {o.marca} {o.modelo}
                        </p>
                        <p className="truncate text-sm text-slate-500">{o.cliente}</p>
                      </div>
                    </div>
                    {o.problema_reportado && <p className="line-clamp-2 text-sm text-slate-600 dark:text-slate-300">{o.problema_reportado}</p>}
                    <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
                      <Badge tono={o.estado_color}>{o.estado}</Badge>
                      <span>{TIPOS_ORDEN[o.tipo]}</span>
                      <span className="flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" /> {relativo(o.fecha_ingreso)}
                      </span>
                      {o.mecanicos && (
                        <span className="flex items-center gap-1">
                          <User className="h-3.5 w-3.5" /> {o.mecanicos}
                        </span>
                      )}
                      {o.total != null && puede('ordenes.precios') && Number(o.total) > 0 && <span className="ml-auto font-semibold text-slate-700 dark:text-slate-200">{dinero(o.total)}</span>}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        {res && <Paginacion {...res} onCambiar={(page) => setFiltro({ page })} />}
      </div>
    </>
  );
}
