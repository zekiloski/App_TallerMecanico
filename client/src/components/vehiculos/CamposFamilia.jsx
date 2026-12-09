import { Shapes } from 'lucide-react';
import { ICONOS_FAMILIA } from '../../config/nav';
import { useCatalogos } from '../../context/CatalogosContext';
import { Campo } from '../ui';
import { cx } from '../../lib/format';

/** Botones grandes para elegir la familia (auto, moto, camioneta...) */
export function SelectorFamilia({ valor, onCambiar, error }) {
  const { catalogos } = useCatalogos();
  return (
    <div>
      <p className="label">Tipo de vehículo</p>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {catalogos?.familias.map((f) => {
          const Icono = ICONOS_FAMILIA[f.codigo] || Shapes;
          const activa = valor === f.id;
          return (
            <button
              type="button"
              key={f.id}
              onClick={() => onCambiar(f.id)}
              className={cx(
                'flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-xs font-medium transition',
                activa
                  ? 'border-brand-500 bg-brand-50 text-brand-700 ring-1 ring-brand-500 dark:bg-brand-500/10 dark:text-brand-300'
                  : 'border-slate-200 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:text-slate-300'
              )}
            >
              <Icono className="h-7 w-7" />
              {f.nombre}
            </button>
          );
        })}
      </div>
      {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
    </div>
  );
}

/** Campos personalizados de la familia (cilindrada, tracción, ejes...) */
export function CamposExtra({ campos, valores = {}, onCambiar, errores = {} }) {
  if (!campos?.length) return null;
  const set = (clave, v) => onCambiar({ ...valores, [clave]: v });
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {campos.map((c) => {
        const error = errores[`datos_extra.${c.clave}`];
        const v = valores[c.clave];
        if (c.tipo === 'booleano') {
          return (
            <label key={c.clave} className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-3.5 dark:border-slate-700">
              <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={!!v} onChange={(e) => set(c.clave, e.target.checked)} />
              <span className="text-sm">{c.etiqueta}</span>
            </label>
          );
        }
        if (c.tipo === 'select') {
          return (
            <Campo key={c.clave} as="select" label={c.etiqueta} value={v ?? ''} onChange={(e) => set(c.clave, e.target.value)} error={error} required={c.requerido}>
              <option value="">—</option>
              {(c.opciones || []).map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </Campo>
          );
        }
        return (
          <Campo
            key={c.clave}
            label={c.etiqueta}
            type={c.tipo === 'numero' ? 'number' : c.tipo === 'fecha' ? 'date' : 'text'}
            inputMode={c.tipo === 'numero' ? 'decimal' : undefined}
            value={v ?? ''}
            onChange={(e) => set(c.clave, e.target.value)}
            error={error}
            required={c.requerido}
          />
        );
      })}
    </div>
  );
}

/** Muestra los datos técnicos en modo lectura */
export function DatosExtra({ campos, valores }) {
  const visibles = (campos || []).filter((c) => valores?.[c.clave] != null && valores[c.clave] !== '');
  if (!visibles.length) return <p className="text-sm text-slate-500">Sin datos técnicos cargados.</p>;
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
      {visibles.map((c) => (
        <div key={c.clave}>
          <dt className="text-xs text-slate-500">{c.etiqueta}</dt>
          <dd className="mt-0.5 text-sm font-medium">
            {c.tipo === 'booleano' ? (valores[c.clave] ? 'Sí' : 'No') : String(valores[c.clave])}
          </dd>
        </div>
      ))}
    </dl>
  );
}
