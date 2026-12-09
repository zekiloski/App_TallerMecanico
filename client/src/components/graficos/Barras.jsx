import { useState } from 'react';
import { cx } from '../../lib/format';

/**
 * Gráficos de barras simples, de una sola serie (un color: brand-600,
 * validado contra fondo claro y oscuro). Sin librerías: HTML + Tailwind.
 * Cada barra muestra el valor al pasar el mouse / tocarla.
 */

/** Columnas verticales (ej.: ingresos por mes) */
export function Columnas({ datos, etiqueta, valor, formato = String, alto = 180, etiquetaCorta }) {
  const [activo, setActivo] = useState(null);
  const max = Math.max(...datos.map((d) => Number(d[valor]) || 0), 0);
  if (!datos.length || max <= 0) return <p className="py-10 text-center text-sm text-slate-500">Todavía no hay datos.</p>;
  const sel = activo != null ? datos[activo] : null;
  return (
    <div>
      <div className="mb-2 h-5 text-sm">
        {sel ? (
          <span>
            <span className="text-slate-500">{sel[etiqueta]}: </span>
            <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{formato(sel[valor])}</span>
          </span>
        ) : (
          <span className="text-slate-400">Máximo: {formato(max)}</span>
        )}
      </div>
      <div className="relative" style={{ height: alto }} onMouseLeave={() => setActivo(null)}>
        {/* Grilla recesiva */}
        {[0.5, 1].map((p) => (
          <div key={p} className="absolute inset-x-0 border-t border-dashed border-slate-200 dark:border-slate-800" style={{ bottom: `${p * 100}%` }} />
        ))}
        <div className="absolute inset-0 flex items-end gap-[2px] border-b border-slate-300 dark:border-slate-700">
          {datos.map((d, i) => {
            const v = Number(d[valor]) || 0;
            return (
              <button
                key={d[etiqueta]}
                type="button"
                className="group flex h-full min-w-0 flex-1 items-end focus:outline-none"
                onMouseEnter={() => setActivo(i)}
                onFocus={() => setActivo(i)}
                onClick={() => setActivo(i)}
                aria-label={`${d[etiqueta]}: ${formato(v)}`}
              >
                <div
                  className={cx('mx-auto w-full max-w-[36px] rounded-t-[4px] bg-brand-600 transition-opacity', activo != null && activo !== i && 'opacity-40')}
                  style={{ height: v > 0 ? `max(2px, ${(v / max) * 100}%)` : 0 }}
                />
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-1.5 flex gap-[2px]">
        {datos.map((d, i) => (
          <span key={d[etiqueta]} className={cx('min-w-0 flex-1 truncate text-center text-[11px]', activo === i ? 'font-semibold text-slate-700 dark:text-slate-200' : 'text-slate-400')}>
            {etiquetaCorta ? etiquetaCorta(d[etiqueta]) : d[etiqueta]}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Barras horizontales con el nombre a la izquierda y el valor a la derecha */
export function BarrasH({ datos, etiqueta, valor, formato = String, max: maxFijo }) {
  const [activo, setActivo] = useState(null);
  const max = maxFijo ?? Math.max(...datos.map((d) => Number(d[valor]) || 0), 0);
  if (!datos.length || max <= 0) return <p className="py-10 text-center text-sm text-slate-500">Todavía no hay datos.</p>;
  return (
    <ul className="space-y-1" onMouseLeave={() => setActivo(null)}>
      {datos.map((d, i) => {
        const v = Number(d[valor]) || 0;
        return (
          <li
            key={`${d[etiqueta]}-${i}`}
            className={cx('grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 rounded-lg px-1 py-1.5', activo === i && 'bg-slate-50 dark:bg-slate-800/50')}
            onMouseEnter={() => setActivo(i)}
          >
            <span className="truncate text-sm text-slate-600 dark:text-slate-300" title={d[etiqueta]}>
              {d[etiqueta]}
            </span>
            <span className="h-3 rounded-r-[4px] bg-slate-100 dark:bg-slate-800">
              <span className="block h-3 rounded-r-[4px] bg-brand-600" style={{ width: `${Math.max(v > 0 ? 1 : 0, (v / max) * 100)}%` }} />
            </span>
            <span className="text-right text-sm font-semibold tabular-nums text-slate-900 dark:text-white">{formato(v)}</span>
          </li>
        );
      })}
    </ul>
  );
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** "2026-03" → "mar" */
export const mesCorto = (ym) => MESES[Number(String(ym).slice(5, 7)) - 1] || ym;
/** "2026-03" → "marzo 2026" */
export const mesLargo = (ym) => {
  const d = new Date(`${ym}-15T12:00:00`);
  return Number.isNaN(d.getTime()) ? ym : d.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
};
/** $ abreviado para ejes y barras: 1,2 M · 350 mil */
export function dineroCorto(v) {
  const n = Number(v) || 0;
  if (Math.abs(n) >= 1e6) return `$ ${(n / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 1 })} M`;
  if (Math.abs(n) >= 1e3) return `$ ${Math.round(n / 1e3).toLocaleString('es-AR')} mil`;
  return `$ ${n.toLocaleString('es-AR')}`;
}
