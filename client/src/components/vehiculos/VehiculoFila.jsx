import { Link } from 'react-router-dom';
import { ChevronRight, Shapes, AlertTriangle, Wrench } from 'lucide-react';
import { ICONOS_FAMILIA } from '../../config/nav';
import { Badge } from '../ui';
import { km, horas } from '../../lib/format';

export default function VehiculoFila({ v, mostrarCliente = false }) {
  const Icono = ICONOS_FAMILIA[v.familia] || Shapes;
  return (
    <Link to={`/vehiculos/${v.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800">
        <Icono className="h-6 w-6" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="rounded-md border border-slate-300 bg-white px-1.5 font-mono text-sm font-bold tracking-wider dark:border-slate-600 dark:bg-slate-900">
            {v.dominio || 'S/D'}
          </span>
          <span className="truncate font-medium">
            {v.marca} {v.modelo}
            {v.anio ? ` ${v.anio}` : ''}
          </span>
          {!v.activo && <Badge tono="slate">Baja</Badge>}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
          {mostrarCliente && <span className="truncate">{v.cliente}</span>}
          {v.centro_costo && <span>{v.centro_costo}</span>}
          {v.km_actual != null && <span>{km(v.km_actual)}</span>}
          {v.horas_actual != null && <span>{horas(v.horas_actual)}</span>}
        </span>
      </span>
      <span className="hidden flex-col items-end gap-1 sm:flex">
        {v.orden_abierta_id && (
          <Badge tono="blue">
            <Wrench className="h-3 w-3" /> En taller
          </Badge>
        )}
        {Number(v.docs_vencidos) > 0 && (
          <Badge tono="red">
            <AlertTriangle className="h-3 w-3" /> Doc. vencida
          </Badge>
        )}
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-slate-300" />
    </Link>
  );
}
