import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, ShoppingCart, Truck, ChevronRight, Phone, Mail } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ESTADOS_COMPRA } from '../../lib/etiquetas';
import { Badge, PageHeader, Paginacion, PantallaCarga, Vacio } from '../../components/ui';
import { Buscador, Tabs } from '../../components/ui/extra';
import { cx, dinero, fecha } from '../../lib/format';
import ProveedorForm from './ProveedorForm';

const FILTROS = [
  { valor: 'abiertas', label: 'Abiertas' },
  { valor: '', label: 'Todas' },
  { valor: 'borrador', label: 'Borradores' },
  { valor: 'enviada', label: 'Pedidas' },
  { valor: 'recibida', label: 'Recibidas' },
  { valor: 'cancelada', label: 'Canceladas' },
];

function ListaCompras() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [res, setRes] = useState(null);
  const estado = params.has('estado') ? params.get('estado') : 'abiertas';
  const q = params.get('q') || '';
  const page = Number(params.get('page')) || 1;
  const setFiltro = (k, v) => {
    const p = new URLSearchParams(params);
    p.set(k, v);
    if (!v && k !== 'estado') p.delete(k);
    if (k !== 'page') p.delete('page');
    setParams(p, { replace: true });
  };

  useEffect(() => {
    api.get('/compras', { estado, q, page }).then(setRes).catch((e) => toast.error(e.message));
  }, [estado, q, page, toast]);

  return (
    <>
      <div className="-mx-4 mb-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div className="flex gap-2">
          {FILTROS.map((f) => (
            <button
              key={f.valor}
              onClick={() => setFiltro('estado', f.valor)}
              className={cx(
                'min-h-[40px] shrink-0 rounded-full border px-4 text-sm font-medium',
                estado === f.valor ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300' : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      <div className="card">
        <div className="border-b border-slate-100 p-4 dark:border-slate-800">
          <Buscador placeholder="Proveedor, número de OC o de factura" valor={q} onCambiar={(v) => setFiltro('q', v)} />
        </div>
        {!res ? (
          <PantallaCarga />
        ) : res.data.length === 0 ? (
          <Vacio icono={ShoppingCart} titulo="No hay compras" texto={estado === 'abiertas' ? 'No hay pedidos pendientes de recibir.' : 'Probá con otro filtro.'} />
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {res.data.map((c) => (
              <li key={c.id}>
                <Link to={`/compras/${c.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800">
                    <ShoppingCart className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">OC #{c.numero}</span>
                      <Badge tono={ESTADOS_COMPRA[c.estado]?.tono}>{ESTADOS_COMPRA[c.estado]?.nombre}</Badge>
                      {!!c.urgente && <Badge tono="red">Urgente</Badge>}
                      {c.orden_numero && <span className="text-xs text-slate-500">OT #{c.orden_numero}</span>}
                    </span>
                    <span className="block truncate text-sm text-slate-500">
                      {c.proveedor} · {fecha(c.fecha)} · {c.items} {Number(c.items) === 1 ? 'ítem' : 'ítems'}
                      {c.numero_factura && ` · Fact. ${c.numero_factura}`}
                    </span>
                  </span>
                  <span className="text-right font-semibold tabular-nums">{Number(c.total) ? dinero(c.total, c.moneda) : '—'}</span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-slate-300" />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {res && <Paginacion {...res} onCambiar={(p) => setFiltro('page', String(p))} />}
      </div>
    </>
  );
}

function ListaProveedores() {
  const toast = useToast();
  const [filtros, setFiltros] = useState({ q: '', page: 1 });
  const [res, setRes] = useState(null);
  const [modal, setModal] = useState(null);

  const cargar = useCallback(() => {
    api.get('/compras/proveedores', filtros).then(setRes).catch((e) => toast.error(e.message));
  }, [filtros, toast]);
  useEffect(cargar, [cargar]);

  return (
    <div className="card">
      <div className="border-b border-slate-100 p-4 dark:border-slate-800">
        <Buscador placeholder="Razón social, CUIT, rubro o contacto" valor={filtros.q} onCambiar={(q) => setFiltros({ q, page: 1 })} />
      </div>
      {!res ? (
        <PantallaCarga />
      ) : res.data.length === 0 ? (
        <Vacio icono={Truck} titulo={filtros.q ? 'Sin resultados' : 'Todavía no hay proveedores'} texto="Cargá a quién le comprás repuestos, lubricantes y trabajos de terceros." accion={<NuevoProveedor onClick={() => setModal({})} />} />
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {res.data.map((p) => (
            <li key={p.id}>
              <div
                role="button"
                tabIndex={0}
                onClick={() => setModal({ proveedor: p })}
                onKeyDown={(e) => e.key === 'Enter' && setModal({ proveedor: p })}
                className="flex w-full cursor-pointer items-center gap-4 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800">
                  <Truck className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-medium">{p.razon_social}</span>
                    {!p.activo && <Badge tono="slate">Inactivo</Badge>}
                    {Number(p.compras_abiertas) > 0 && <Badge tono="amber">{p.compras_abiertas} abiertas</Badge>}
                  </span>
                  <span className="block truncate text-sm text-slate-500">
                    {[p.rubro, p.contacto, p.ultima_compra && `última compra ${fecha(p.ultima_compra)}`].filter(Boolean).join(' · ') || 'Sin datos'}
                  </span>
                </span>
                {p.telefono && (
                  <a href={`tel:${p.telefono}`} onClick={(e) => e.stopPropagation()} className="btn-ghost btn-icon" aria-label="Llamar">
                    <Phone className="h-4 w-4" />
                  </a>
                )}
                {p.email && (
                  <a href={`mailto:${p.email}`} onClick={(e) => e.stopPropagation()} className="btn-ghost btn-icon hidden sm:flex" aria-label="Email">
                    <Mail className="h-4 w-4" />
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {res && <Paginacion {...res} onCambiar={(page) => setFiltros((f) => ({ ...f, page }))} />}
      {modal && (
        <ProveedorForm
          proveedor={modal.proveedor}
          onCerrar={() => setModal(null)}
          onGuardado={() => {
            setModal(null);
            cargar();
          }}
        />
      )}
      <ProveedorEvento onNuevo={() => setModal({})} />
    </div>
  );
}

function NuevoProveedor({ onClick }) {
  const { puede } = useAuth();
  if (!puede('compras.editar')) return null;
  return (
    <button className="btn-primary" onClick={onClick}>
      <Plus className="h-5 w-5" /> Nuevo proveedor
    </button>
  );
}

/** El botón del encabezado dispara un evento para abrir el alta en la pestaña de proveedores */
function ProveedorEvento({ onNuevo }) {
  useEffect(() => {
    window.addEventListener('nuevo-proveedor', onNuevo);
    return () => window.removeEventListener('nuevo-proveedor', onNuevo);
  }, [onNuevo]);
  return null;
}

export default function Compras() {
  const { puede } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'compras';

  return (
    <>
      <PageHeader
        titulo="Proveedores y compras"
        subtitulo="Pedidos a proveedores que ingresan stock al recibirlos"
        acciones={
          puede('compras.editar') &&
          (tab === 'proveedores' ? (
            <NuevoProveedor onClick={() => window.dispatchEvent(new Event('nuevo-proveedor'))} />
          ) : (
            <Link to="/compras/nueva" className="btn-primary">
              <Plus className="h-5 w-5" /> Nueva compra
            </Link>
          ))
        }
      />
      <Tabs
        activa={tab}
        onCambiar={(t) => setParams(t === 'compras' ? {} : { tab: t }, { replace: true })}
        tabs={[
          { id: 'compras', label: 'Órdenes de compra', icono: ShoppingCart },
          { id: 'proveedores', label: 'Proveedores', icono: Truck },
        ]}
      />
      {tab === 'proveedores' ? <ListaProveedores /> : <ListaCompras />}
    </>
  );
}
