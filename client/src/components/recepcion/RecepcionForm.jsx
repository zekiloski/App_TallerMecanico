import { Fuel } from 'lucide-react';
import DiagramaDanos from './DiagramaDanos';
import { Campo } from '../ui';
import { cx } from '../../lib/format';

const NIVELES = ['0', '1/4', '1/2', '3/4', '1'];

/** Selector de nivel de combustible (barras grandes) */
export function NivelCombustible({ valor, onCambiar }) {
  return (
    <div>
      <p className="label flex items-center gap-2">
        <Fuel className="h-4 w-4" /> Nivel de combustible
      </p>
      <div className="grid grid-cols-5 gap-1.5">
        {NIVELES.map((n, i) => (
          <button
            type="button"
            key={n}
            onClick={() => onCambiar(n)}
            className={cx(
              'flex min-h-[48px] flex-col items-center justify-end rounded-xl border pb-1.5 text-xs font-semibold transition',
              valor === n ? 'border-brand-500 ring-1 ring-brand-500' : 'border-slate-200 dark:border-slate-700'
            )}
          >
            <span
              className={cx('mb-1 w-6 rounded-sm', NIVELES.indexOf(valor) >= i && valor != null ? 'bg-brand-500' : 'bg-slate-200 dark:bg-slate-700')}
              style={{ height: 4 + i * 5 }}
            />
            {n === '0' ? 'Reserva' : n === '1' ? 'Lleno' : n}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Un ítem del checklist según su tipo */
function ItemChecklist({ item, valor, onCambiar }) {
  if (item.tipo === 'texto') {
    return <Campo label={item.etiqueta} value={valor || ''} onChange={(e) => onCambiar(e.target.value)} maxLength={300} />;
  }
  if (item.tipo === 'nivel') return null; // el combustible tiene su propio selector
  const opciones =
    item.tipo === 'si_no'
      ? [
          ['si', 'Sí', 'emerald'],
          ['no', 'No', 'red'],
        ]
      : [
          ['ok', 'OK', 'emerald'],
          ['mal', 'Revisar', 'red'],
        ];
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className="text-sm">{item.etiqueta}</span>
      <div className="flex shrink-0 gap-1.5">
        {opciones.map(([v, label, tono]) => (
          <button
            type="button"
            key={v}
            onClick={() => onCambiar(valor === v ? null : v)}
            className={cx(
              'min-h-[40px] min-w-[64px] rounded-lg border px-3 text-sm font-semibold transition',
              valor === v
                ? tono === 'emerald'
                  ? 'border-emerald-500 bg-emerald-500 text-white'
                  : 'border-red-500 bg-red-500 text-white'
                : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
            )}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Formulario de recepción: checklist de la familia, combustible, daños y observaciones.
 * La firma y las fotos se manejan aparte (necesitan que la orden exista).
 */
export default function RecepcionForm({ checklist, silueta, valor, onCambiar }) {
  const set = (k, v) => onCambiar({ ...valor, [k]: v });
  const items = checklist?.items || [];
  const usaCombustible = items.some((i) => i.tipo === 'nivel') || !items.length;

  return (
    <div className="space-y-6">
      {usaCombustible && <NivelCombustible valor={valor.nivel_combustible} onCambiar={(v) => set('nivel_combustible', v)} />}

      {items.length > 0 && (
        <div>
          <p className="label">{checklist.nombre}</p>
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-4 dark:divide-slate-800 dark:border-slate-700">
            {items
              .filter((i) => i.tipo !== 'texto' && i.tipo !== 'nivel')
              .map((it) => (
                <ItemChecklist
                  key={it.clave}
                  item={it}
                  valor={valor.checklist_resultado?.[it.clave]}
                  onCambiar={(v) => set('checklist_resultado', { ...valor.checklist_resultado, [it.clave]: v })}
                />
              ))}
          </div>
          <div className="mt-3 space-y-3">
            {items
              .filter((i) => i.tipo === 'texto')
              .map((it) => (
                <ItemChecklist
                  key={it.clave}
                  item={it}
                  valor={valor.checklist_resultado?.[it.clave]}
                  onCambiar={(v) => set('checklist_resultado', { ...valor.checklist_resultado, [it.clave]: v })}
                />
              ))}
          </div>
        </div>
      )}

      <div>
        <p className="label">Daños en carrocería</p>
        <DiagramaDanos silueta={silueta} danos={valor.danos || []} onCambiar={(d) => set('danos', d)} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Campo as="textarea" label="Observaciones" value={valor.observaciones || ''} onChange={(e) => set('observaciones', e.target.value)} className="sm:col-span-2" />
        <Campo label="Quién entrega el vehículo" placeholder="Nombre (si no es el titular)" value={valor.entregado_por || ''} onChange={(e) => set('entregado_por', e.target.value)} />
      </div>
    </div>
  );
}
