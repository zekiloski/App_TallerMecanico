import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Users, Building2, User, ChevronRight } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Badge, PageHeader, Paginacion, PantallaCarga, Vacio } from '../../components/ui';
import { Buscador, Opciones } from '../../components/ui/extra';
import { dinero } from '../../lib/format';
import ClienteForm from './ClienteForm';

export default function Clientes() {
  const { puede } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [filtros, setFiltros] = useState({ q: '', tipo: '', page: 1 });
  const [res, setRes] = useState(null);
  const [nuevo, setNuevo] = useState(false);

  const cargar = useCallback(() => {
    api.get('/clientes', filtros).then(setRes).catch((e) => toast.error(e.message));
  }, [filtros, toast]);
  useEffect(cargar, [cargar]);

  return (
    <>
      <PageHeader
        titulo="Clientes y flotas"
        subtitulo="Particulares y empresas con sus vehículos"
        acciones={
          puede('clientes.editar') && (
            <button className="btn-primary" onClick={() => setNuevo(true)}>
              <Plus className="h-5 w-5" /> Nuevo cliente
            </button>
          )
        }
      />
      <div className="card">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 dark:border-slate-800 md:flex-row">
          <Buscador
            className="flex-1"
            placeholder="Nombre, DNI/CUIT, teléfono o patente"
            valor={filtros.q}
            onCambiar={(q) => setFiltros((f) => ({ ...f, q, page: 1 }))}
          />
          <div className="md:w-96">
            <Opciones
              valor={filtros.tipo}
              onCambiar={(tipo) => setFiltros((f) => ({ ...f, tipo, page: 1 }))}
              opciones={[
                { valor: '', label: 'Todos' },
                { valor: 'particular', label: 'Particulares' },
                { valor: 'empresa', label: 'Flotas' },
              ]}
            />
          </div>
        </div>
        {!res ? (
          <PantallaCarga />
        ) : res.data.length === 0 ? (
          <Vacio
            icono={Users}
            titulo={filtros.q ? 'Sin resultados' : 'Todavía no hay clientes'}
            texto={filtros.q ? 'Probá con otra búsqueda.' : 'Cargá el primero para empezar a registrar vehículos y órdenes.'}
          />
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {res.data.map((c) => (
              <li key={c.id}>
                <Link to={`/clientes/${c.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800">
                    {c.tipo === 'empresa' ? <Building2 className="h-5 w-5" /> : <User className="h-5 w-5" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-medium">{c.nombre}</span>
                      {c.tipo === 'empresa' && <Badge tono="violet">Flota</Badge>}
                    </span>
                    <span className="block truncate text-sm text-slate-500">
                      {[c.doc_numero && `${c.doc_tipo || ''} ${c.doc_numero}`, c.telefono, c.localidad].filter(Boolean).join(' · ') || 'Sin datos de contacto'}
                    </span>
                  </span>
                  <span className="hidden text-right sm:block">
                    <span className="block text-sm font-medium">
                      {c.vehiculos} {Number(c.vehiculos) === 1 ? 'vehículo' : 'vehículos'}
                    </span>
                    {Number(c.saldo) !== 0 && (
                      <span className={Number(c.saldo) > 0 ? 'text-xs text-red-600' : 'text-xs text-emerald-600'}>Saldo {dinero(c.saldo)}</span>
                    )}
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-slate-300" />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {res && <Paginacion {...res} onCambiar={(page) => setFiltros((f) => ({ ...f, page }))} />}
      </div>
      {nuevo && <ClienteForm onCerrar={() => setNuevo(false)} onGuardado={(c) => navigate(`/clientes/${c.id}`)} />}
    </>
  );
}
