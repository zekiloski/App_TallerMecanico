import { useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Loader2, X } from 'lucide-react';
import { cx } from '../../lib/format';

export function Spinner({ className = 'h-5 w-5' }) {
  return <Loader2 className={cx('animate-spin text-brand-600', className)} />;
}

export function PantallaCarga() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <Spinner className="h-8 w-8" />
    </div>
  );
}

export function PageHeader({ titulo, subtitulo, acciones }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{titulo}</h1>
        {subtitulo && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{subtitulo}</p>}
      </div>
      {acciones && <div className="flex flex-wrap gap-2">{acciones}</div>}
    </div>
  );
}

/** Input / select / textarea con etiqueta y mensaje de error */
export function Campo({ label, error, ayuda, as = 'input', className, children, ...props }) {
  const id = useId();
  const Comp = as;
  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="label">
          {label}
          {props.required && <span className="text-brand-600"> *</span>}
        </label>
      )}
      <Comp
        id={id}
        className={cx('input', as === 'textarea' && 'min-h-[88px] py-2.5', error && 'input-error')}
        aria-invalid={!!error}
        {...props}
      >
        {children}
      </Comp>
      {error ? (
        <p className="mt-1 text-sm text-red-600 dark:text-red-400">{error}</p>
      ) : (
        ayuda && <p className="mt-1 text-xs text-slate-500">{ayuda}</p>
      )}
    </div>
  );
}

export function Interruptor({ checked, onChange, label, descripcion }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-1">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {descripcion && <span className="block text-xs text-slate-500">{descripcion}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx(
          'relative h-7 w-12 shrink-0 rounded-full transition',
          checked ? 'bg-brand-600' : 'bg-slate-300 dark:bg-slate-700'
        )}
      >
        <span
          className={cx(
            'absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all',
            checked ? 'left-[22px]' : 'left-0.5'
          )}
        />
      </button>
    </label>
  );
}

const TONOS = {
  slate: 'bg-slate-100 text-slate-700 dark:bg-slate-500/15 dark:text-slate-300',
  sky: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  violet: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  indigo: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300',
  blue: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
  amber: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  cyan: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300',
  green: 'bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300',
  emerald: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  red: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300',
  orange: 'bg-brand-100 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300',
};

export function Badge({ tono = 'slate', children, className }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold',
        TONOS[tono] || TONOS.slate,
        className
      )}
    >
      {children}
    </span>
  );
}

export function Vacio({ icono: Icono, titulo, texto, accion }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {Icono && (
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800">
          <Icono className="h-7 w-7" />
        </div>
      )}
      <h3 className="font-semibold text-slate-900 dark:text-white">{titulo}</h3>
      {texto && <p className="mt-1 max-w-sm text-sm text-slate-500">{texto}</p>}
      {accion && <div className="mt-5">{accion}</div>}
    </div>
  );
}

export function Modal({ abierto, onCerrar, titulo, children, pie, ancho = 'max-w-lg' }) {
  useEffect(() => {
    if (!abierto) return;
    const onKey = (e) => e.key === 'Escape' && onCerrar();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [abierto, onCerrar]);

  if (!abierto) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={onCerrar} />
      <div
        role="dialog"
        aria-modal="true"
        className={cx(
          'relative flex max-h-[92vh] w-full flex-col rounded-t-3xl bg-white shadow-xl dark:bg-slate-900 sm:rounded-2xl',
          ancho
        )}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-lg font-semibold">{titulo}</h2>
          <button onClick={onCerrar} className="btn-ghost -mr-2 h-10 w-10 px-0" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-5">{children}</div>
        {pie && (
          <div className="pb-safe flex justify-end gap-2 border-t border-slate-200 px-5 py-4 dark:border-slate-800">
            {pie}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

export function Paginacion({ page, pages, total, onCambiar }) {
  if (!total) return null;
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm text-slate-500">
      <span>
        {total} {total === 1 ? 'resultado' : 'resultados'}
      </span>
      {pages > 1 && (
        <div className="flex items-center gap-1">
          <button className="btn-ghost h-10 w-10 px-0" disabled={page <= 1} onClick={() => onCambiar(page - 1)} aria-label="Anterior">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <span className="px-2 tabular-nums">
            {page} / {pages}
          </span>
          <button className="btn-ghost h-10 w-10 px-0" disabled={page >= pages} onClick={() => onCambiar(page + 1)} aria-label="Siguiente">
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      )}
    </div>
  );
}

export function Avatar({ nombre, className = 'h-9 w-9 text-sm' }) {
  const ini = (nombre || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-brand-100 font-semibold text-brand-700 dark:bg-brand-500/20 dark:text-brand-300',
        className
      )}
    >
      {ini}
    </span>
  );
}
