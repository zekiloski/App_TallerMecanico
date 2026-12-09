import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Search, X } from 'lucide-react';
import { cx } from '../../lib/format';
import { Spinner } from './index';

/** Pestañas con scroll horizontal en celular */
export function Tabs({ tabs, activa, onCambiar }) {
  return (
    <div className="-mx-4 mb-5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div className="inline-flex min-w-full gap-1 border-b border-slate-200 dark:border-slate-800 sm:min-w-0">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => onCambiar(t.id)}
            className={cx(
              '-mb-px flex min-h-[44px] items-center gap-2 whitespace-nowrap border-b-2 px-4 text-sm font-medium transition',
              activa === t.id
                ? 'border-brand-600 text-brand-700 dark:text-brand-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            )}
          >
            {t.icono && <t.icono className="h-4 w-4" />}
            {t.label}
            {t.badge != null && t.badge !== 0 && (
              <span className="rounded-full bg-slate-100 px-1.5 text-xs dark:bg-slate-800">{t.badge}</span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Tarjeta con título y acción */
export function Panel({ titulo, icono: Icono, accion, children, className, sinPadding }) {
  return (
    <section className={cx('card', className)}>
      {(titulo || accion) && (
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <h2 className="flex items-center gap-2 font-semibold">
            {Icono && <Icono className="h-5 w-5 text-brand-600" />}
            {titulo}
          </h2>
          {accion}
        </div>
      )}
      <div className={sinPadding ? '' : 'p-5'}>{children}</div>
    </section>
  );
}

export function Volver({ to, children = 'Volver' }) {
  return (
    <Link to={to} className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
      <ArrowLeft className="h-4 w-4" /> {children}
    </Link>
  );
}

/** Dato etiqueta/valor */
export function Dato({ label, children, className }) {
  return (
    <div className={className}>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium">{children ?? '—'}</dd>
    </div>
  );
}

/** Campo de búsqueda con debounce */
export function Buscador({ valor, onCambiar, placeholder = 'Buscar…', className, autoFocus }) {
  const [texto, setTexto] = useState(valor || '');
  useEffect(() => setTexto(valor || ''), [valor]);
  useEffect(() => {
    if (texto === (valor || '')) return;
    const t = setTimeout(() => onCambiar(texto), 280);
    return () => clearTimeout(t);
  }, [texto]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={cx('relative', className)}>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        className="input pl-10 pr-10"
        placeholder={placeholder}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        enterKeyHint="search"
        autoFocus={autoFocus}
      />
      {texto && (
        <button
          type="button"
          onClick={() => {
            setTexto('');
            onCambiar('');
          }}
          className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Limpiar"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

/**
 * Autocompletar genérico: busca con `buscar(q)` y muestra `renderItem`.
 */
export function Autocompletar({ buscar, onElegir, renderItem, placeholder, label, error, autoFocus, minimo = 2 }) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState([]);
  const [abierto, setAbierto] = useState(false);
  const [cargando, setCargando] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (q.trim().length < minimo) {
      setItems([]);
      return;
    }
    let vivo = true;
    setCargando(true);
    const t = setTimeout(() => {
      buscar(q.trim())
        .then((r) => vivo && setItems(r))
        .catch(() => vivo && setItems([]))
        .finally(() => vivo && setCargando(false));
    }, 250);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const fuera = (e) => ref.current && !ref.current.contains(e.target) && setAbierto(false);
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, []);

  return (
    <div className="relative" ref={ref}>
      {label && <label className="label">{label}</label>}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          className={cx('input pl-10', error && 'input-error')}
          value={q}
          placeholder={placeholder}
          autoFocus={autoFocus}
          onChange={(e) => {
            setQ(e.target.value);
            setAbierto(true);
          }}
          onFocus={() => setAbierto(true)}
        />
        {cargando && <Spinner className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2" />}
      </div>
      {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
      {abierto && q.trim().length >= minimo && !cargando && (
        <div className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
          {items.length === 0 ? (
            <p className="px-4 py-3 text-sm text-slate-500">Sin resultados</p>
          ) : (
            items.map((it, i) => (
              <button
                type="button"
                key={it.id ?? i}
                onClick={() => {
                  onElegir(it);
                  setQ('');
                  setAbierto(false);
                }}
                className="block w-full px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {renderItem(it)}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/** Selector de opciones grandes (botones) */
export function Opciones({ opciones, valor, onCambiar, columnas = 'grid-cols-2 sm:grid-cols-3' }) {
  return (
    <div className={cx('grid gap-2', columnas)}>
      {opciones.map((o) => (
        <button
          type="button"
          key={o.valor}
          onClick={() => onCambiar(o.valor)}
          className={cx(
            'flex min-h-[48px] items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition',
            valor === o.valor
              ? 'border-brand-500 bg-brand-50 text-brand-700 ring-1 ring-brand-500 dark:bg-brand-500/10 dark:text-brand-300'
              : 'border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600'
          )}
        >
          {o.icono && <o.icono className="h-5 w-5" />}
          {o.label}
        </button>
      ))}
    </div>
  );
}
