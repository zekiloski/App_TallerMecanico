import { Check, X, Wrench, Package, Handshake } from 'lucide-react';
import { cx, dinero, numero } from '../../lib/format';

const ICONO = { mano_obra: Wrench, repuesto: Package, tercero: Handshake };
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Totales (con IVA) de los ítems marcados como aprobados */
export function totalesAprobados(items, decisiones) {
  let subtotal = 0;
  let iva = 0;
  for (const it of items) {
    if (decisiones[it.id] !== 'aprobado') continue;
    subtotal += Number(it.subtotal);
    iva += (Number(it.subtotal) * Number(it.alicuota_iva)) / 100;
  }
  return { subtotal: r2(subtotal), iva: r2(iva), total: r2(subtotal + iva) };
}

/** Todos aprobados por defecto */
export const decisionesIniciales = (items) => Object.fromEntries(items.map((i) => [i.id, 'aprobado']));

/**
 * Lista de ítems con botones grandes para aprobar o rechazar cada uno.
 * Se usa en el link público, en el portal de flota y en el taller.
 */
export default function Decision({ items, decisiones, onCambiar, deshabilitado }) {
  const marcar = (id, valor) => onCambiar({ ...decisiones, [id]: valor });
  const todos = (valor) => onCambiar(Object.fromEntries(items.map((i) => [i.id, valor])));
  const t = totalesAprobados(items, decisiones);
  const aprobados = items.filter((i) => decisiones[i.id] === 'aprobado').length;

  return (
    <div>
      {!deshabilitado && (
        <div className="mb-3 flex flex-wrap gap-2 text-sm">
          <button type="button" className="btn-ghost min-h-[36px] px-3 text-emerald-700 dark:text-emerald-400" onClick={() => todos('aprobado')}>
            <Check className="h-4 w-4" /> Aprobar todo
          </button>
          <button type="button" className="btn-ghost min-h-[36px] px-3 text-red-600" onClick={() => todos('rechazado')}>
            <X className="h-4 w-4" /> Rechazar todo
          </button>
        </div>
      )}
      <ul className="space-y-2">
        {items.map((it) => {
          const I = ICONO[it.tipo] || Wrench;
          const valor = decisiones[it.id];
          return (
            <li
              key={it.id}
              className={cx(
                'rounded-2xl border p-3 transition sm:p-4',
                valor === 'aprobado' && 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-500/40 dark:bg-emerald-500/5',
                valor === 'rechazado' && 'border-slate-200 bg-slate-50 opacity-70 dark:border-slate-800 dark:bg-slate-900',
                !valor && 'border-slate-200 dark:border-slate-800'
              )}
            >
              <div className="flex items-start gap-3">
                <I className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" />
                <div className="min-w-0 flex-1">
                  <p className={cx('font-medium', valor === 'rechazado' && 'line-through')}>{it.descripcion}</p>
                  <p className="text-sm text-slate-500">
                    {numero(it.cantidad)} {it.tipo === 'mano_obra' ? 'h' : it.unidad || 'u.'} × {dinero(it.precio_unitario)}
                    {Number(it.descuento_pct) > 0 && ` · desc. ${numero(it.descuento_pct)}%`} · IVA {numero(it.alicuota_iva)}%
                  </p>
                </div>
                <p className="shrink-0 text-right font-semibold tabular-nums">{dinero(it.subtotal)}</p>
              </div>
              {!deshabilitado && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => marcar(it.id, 'aprobado')}
                    className={cx(
                      'flex min-h-[44px] items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition',
                      valor === 'aprobado' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-200 hover:border-emerald-400 dark:border-slate-700'
                    )}
                  >
                    <Check className="h-4 w-4" /> Aprobar
                  </button>
                  <button
                    type="button"
                    onClick={() => marcar(it.id, 'rechazado')}
                    className={cx(
                      'flex min-h-[44px] items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition',
                      valor === 'rechazado' ? 'border-red-600 bg-red-600 text-white' : 'border-slate-200 hover:border-red-400 dark:border-slate-700'
                    )}
                  >
                    <X className="h-4 w-4" /> No por ahora
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="mt-4 rounded-2xl bg-slate-900 p-4 text-white dark:bg-slate-800">
        <div className="flex justify-between text-sm text-slate-300">
          <span>
            Aprobás {aprobados} de {items.length} ítems · sin IVA
          </span>
          <span className="tabular-nums">{dinero(t.subtotal)}</span>
        </div>
        <div className="flex justify-between text-sm text-slate-300">
          <span>IVA</span>
          <span className="tabular-nums">{dinero(t.iva)}</span>
        </div>
        <div className="mt-1 flex items-baseline justify-between">
          <span className="font-semibold">Total a aprobar</span>
          <span className="text-2xl font-bold tabular-nums">{dinero(t.total)}</span>
        </div>
      </div>
    </div>
  );
}
