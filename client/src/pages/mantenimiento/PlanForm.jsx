import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { useCatalogos } from '../../context/CatalogosContext';
import { Campo, Interruptor, Modal, Spinner } from '../../components/ui';

const tareaVacia = () => ({ descripcion: '', servicio_id: '', cada_km: '', cada_horas: '', cada_meses: '', aviso_km: 1000, aviso_horas: 50, aviso_dias: 30 });

/** Alta y edición de un plan de mantenimiento con sus tareas */
export default function PlanForm({ plan, onCerrar, onGuardado }) {
  const toast = useToast();
  const { catalogos, familiaPorId } = useCatalogos();
  const [f, setF] = useState(() => ({
    nombre: plan?.nombre || '',
    familia_id: plan?.familia_id || catalogos?.familias[0]?.id || '',
    marca: plan?.marca || '',
    modelo: plan?.modelo || '',
    descripcion: plan?.descripcion || '',
    automatico: plan ? !!plan.automatico : true,
    activo: plan ? !!plan.activo : true,
    tareas: plan?.tareas?.length
      ? plan.tareas.map((t) => ({
          id: t.id,
          descripcion: t.descripcion,
          servicio_id: t.servicio_id || '',
          cada_km: t.cada_km ?? '',
          cada_horas: t.cada_horas ?? '',
          cada_meses: t.cada_meses ?? '',
          aviso_km: t.aviso_km,
          aviso_horas: t.aviso_horas,
          aviso_dias: t.aviso_dias,
        }))
      : [tareaVacia()],
  }));
  const [errores, setErrores] = useState({});
  const [guardando, setGuardando] = useState(false);
  const familia = familiaPorId[Number(f.familia_id)];
  const servicios = (catalogos?.servicios || []).filter((s) => !s.familia_id || s.familia_id === Number(f.familia_id));

  const setTarea = (i, campo, valor) => setF((x) => ({ ...x, tareas: x.tareas.map((t, j) => (j === i ? { ...t, [campo]: valor } : t)) }));

  const guardar = async () => {
    setGuardando(true);
    setErrores({});
    try {
      const body = { ...f, familia_id: Number(f.familia_id), tareas: f.tareas.filter((t) => t.descripcion.trim()) };
      if (plan) await api.put(`/mantenimiento/planes/${plan.id}`, body);
      else await api.post('/mantenimiento/planes', body);
      toast.ok('Plan guardado: se recalcularon los vencimientos');
      onGuardado();
    } catch (e) {
      setErrores(e.campos || {});
      toast.error(e.message);
      setGuardando(false);
    }
  };

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={plan ? 'Editar plan' : 'Nuevo plan de mantenimiento'}
      ancho="max-w-3xl"
      pie={
        <>
          <button className="btn-secondary" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="btn-primary" onClick={guardar} disabled={guardando}>
            {guardando && <Spinner className="h-4 w-4 text-white" />} Guardar
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label="Nombre" required value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} error={errores.nombre} placeholder="Ej: Service camión Scania" />
          <Campo label="Familia" as="select" value={f.familia_id} onChange={(e) => setF({ ...f, familia_id: e.target.value })}>
            {catalogos?.familias.map((fa) => (
              <option key={fa.id} value={fa.id}>
                {fa.nombre}
              </option>
            ))}
          </Campo>
          <Campo label="Marca" value={f.marca} onChange={(e) => setF({ ...f, marca: e.target.value })} ayuda="Vacío = todas las marcas" />
          <Campo label="Modelo" value={f.modelo} onChange={(e) => setF({ ...f, modelo: e.target.value })} ayuda="Vacío = todos los modelos" />
        </div>
        <div className="grid gap-x-6 sm:grid-cols-2">
          <Interruptor
            checked={f.automatico}
            onChange={(v) => setF({ ...f, automatico: v })}
            label="Aplicar automáticamente"
            descripcion="A todos los vehículos de la familia/marca/modelo. Si no, se asigna a mano desde la ficha."
          />
          <Interruptor checked={f.activo} onChange={(v) => setF({ ...f, activo: v })} label="Activo" />
        </div>

        <div>
          <p className="label">Tareas</p>
          <p className="mb-2 text-xs text-slate-500">Se avisa por lo que ocurra primero: km, horas de motor o meses. Si la tarea es un servicio del catálogo, al entregar la orden con ese servicio se marca sola.</p>
          <div className="space-y-3">
            {f.tareas.map((t, i) => (
              <div key={t.id ?? `n${i}`} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <div className="flex gap-2">
                  <input className="input flex-1" placeholder="Ej: Cambio de aceite y filtro" value={t.descripcion} onChange={(e) => setTarea(i, 'descripcion', e.target.value)} aria-label="Descripción de la tarea" />
                  <button className="btn-ghost h-12 w-12 shrink-0 px-0 text-red-600" onClick={() => setF((x) => ({ ...x, tareas: x.tareas.filter((_, j) => j !== i) }))} aria-label="Quitar tarea">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <select className="input col-span-2 sm:col-span-1" value={t.servicio_id} onChange={(e) => setTarea(i, 'servicio_id', e.target.value)} aria-label="Servicio del catálogo">
                    <option value="">Sin servicio</option>
                    {servicios.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nombre}
                      </option>
                    ))}
                  </select>
                  <input className="input" type="number" min="0" inputMode="numeric" placeholder="Cada km" value={t.cada_km} onChange={(e) => setTarea(i, 'cada_km', e.target.value)} aria-label="Cada km" />
                  {(familia?.usa_horas || t.cada_horas) ? (
                    <input className="input" type="number" min="0" inputMode="numeric" placeholder="Cada horas" value={t.cada_horas} onChange={(e) => setTarea(i, 'cada_horas', e.target.value)} aria-label="Cada horas" />
                  ) : null}
                  <input className="input" type="number" min="0" inputMode="numeric" placeholder="Cada meses" value={t.cada_meses} onChange={(e) => setTarea(i, 'cada_meses', e.target.value)} aria-label="Cada meses" />
                </div>
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer text-slate-500">Anticipación del aviso</summary>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    <Campo label="Km antes" type="number" min="0" value={t.aviso_km} onChange={(e) => setTarea(i, 'aviso_km', e.target.value)} />
                    <Campo label="Horas antes" type="number" min="0" value={t.aviso_horas} onChange={(e) => setTarea(i, 'aviso_horas', e.target.value)} />
                    <Campo label="Días antes" type="number" min="0" value={t.aviso_dias} onChange={(e) => setTarea(i, 'aviso_dias', e.target.value)} />
                  </div>
                </details>
              </div>
            ))}
          </div>
          <button className="btn-secondary mt-3" onClick={() => setF((x) => ({ ...x, tareas: [...x.tareas, tareaVacia()] }))}>
            <Plus className="h-4 w-4" /> Agregar tarea
          </button>
        </div>
      </div>
    </Modal>
  );
}
