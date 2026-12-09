import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Car } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useCatalogos } from '../../context/CatalogosContext';
import { ICONOS_FAMILIA } from '../../config/nav';
import { PageHeader, Paginacion, PantallaCarga, Vacio } from '../../components/ui';
import { Buscador } from '../../components/ui/extra';
import VehiculoFila from '../../components/vehiculos/VehiculoFila';
import VehiculoForm from './VehiculoForm';
import { cx } from '../../lib/format';

export default function Vehiculos() {
  const { puede } = useAuth();
  const { catalogos } = useCatalogos();
  const toast = useToast();
  const navigate = useNavigate();
  const [filtros, setFiltros] = useState({ q: '', familia: '', page: 1 });
  const [res, setRes] = useState(null);
  const [nuevo, setNuevo] = useState(false);

  const cargar = useCallback(() => {
    api.get('/vehiculos', filtros).then(setRes).catch((e) => toast.error(e.message));
  }, [filtros, toast]);
  useEffect(cargar, [cargar]);

  return (
    <>
      <PageHeader
        titulo="Vehículos"
        subtitulo="Historial clínico completo de cada unidad"
        acciones={
          puede('vehiculos.editar') && (
            <button className="btn-primary" onClick={() => setNuevo(true)}>
              <Plus className="h-5 w-5" /> Nuevo vehículo
            </button>
          )
        }
      />
      <div className="card">
        <div className="space-y-3 border-b border-slate-100 p-4 dark:border-slate-800">
          <Buscador
            placeholder="Patente, VIN, marca, modelo o cliente"
            valor={filtros.q}
            onCambiar={(q) => setFiltros((f) => ({ ...f, q, page: 1 }))}
          />
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {[{ codigo: '', nombre: 'Todos' }, ...(catalogos?.familias || [])].map((f) => {
              const Icono = ICONOS_FAMILIA[f.codigo];
              return (
                <button
                  key={f.codigo}
                  onClick={() => setFiltros((x) => ({ ...x, familia: f.codigo, page: 1 }))}
                  className={cx(
                    'flex min-h-[40px] shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium',
                    filtros.familia === f.codigo
                      ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300'
                      : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                  )}
                >
                  {Icono && <Icono className="h-4 w-4" />}
                  {f.nombre}
                </button>
              );
            })}
          </div>
        </div>
        {!res ? (
          <PantallaCarga />
        ) : res.data.length === 0 ? (
          <Vacio icono={Car} titulo="No hay vehículos" texto={filtros.q ? 'Probá con otra búsqueda.' : 'Cargá un vehículo desde acá o desde la ficha del cliente.'} />
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {res.data.map((v) => (
              <li key={v.id}>
                <VehiculoFila v={v} mostrarCliente />
              </li>
            ))}
          </ul>
        )}
        {res && <Paginacion {...res} onCambiar={(page) => setFiltros((f) => ({ ...f, page }))} />}
      </div>
      {nuevo && <VehiculoForm onCerrar={() => setNuevo(false)} onGuardado={(v) => navigate(`/vehiculos/${v.id}`)} />}
    </>
  );
}
