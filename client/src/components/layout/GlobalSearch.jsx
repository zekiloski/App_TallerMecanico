import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Search, CornerDownLeft, Users, ClipboardList, Package, Car } from 'lucide-react';
import { api } from '../../lib/api';
import { ICONOS_FAMILIA } from '../../config/nav';
import { Spinner } from '../ui';
import { cx } from '../../lib/format';

const ICONO_GRUPO = { clientes: Users, ordenes: ClipboardList, repuestos: Package, vehiculos: Car };

/** Búsqueda global (Ctrl+K): patente, VIN, cliente, flota, n° de orden o código de repuesto */
export default function GlobalSearch({ abierto, onCerrar }) {
  const [q, setQ] = useState('');
  const [grupos, setGrupos] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [activo, setActivo] = useState(0);
  const inputRef = useRef(null);
  const navigate = useNavigate();

  const planos = grupos.flatMap((g) => g.items.map((i) => ({ ...i, grupo: g.grupo })));

  useEffect(() => {
    if (abierto) {
      setQ('');
      setGrupos([]);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [abierto]);

  useEffect(() => {
    if (q.trim().length < 2) {
      setGrupos([]);
      return;
    }
    setCargando(true);
    const ctrl = { cancelado: false };
    const t = setTimeout(() => {
      api
        .get('/busqueda', { q })
        .then((r) => !ctrl.cancelado && (setGrupos(r.grupos), setActivo(0)))
        .catch(() => {})
        .finally(() => !ctrl.cancelado && setCargando(false));
    }, 220);
    return () => {
      ctrl.cancelado = true;
      clearTimeout(t);
    };
  }, [q]);

  const ir = (item) => {
    onCerrar();
    navigate(item.url);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') onCerrar();
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActivo((a) => Math.min(a + 1, planos.length - 1));
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActivo((a) => Math.max(a - 1, 0));
    }
    if (e.key === 'Enter' && planos[activo]) ir(planos[activo]);
  };

  if (!abierto) return null;
  let idx = -1;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center p-0 sm:p-4 sm:pt-[12vh]">
      <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={onCerrar} />
      <div className="relative flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl dark:bg-slate-900 sm:h-auto sm:max-h-[70vh] sm:max-w-xl sm:rounded-2xl">
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 dark:border-slate-800">
          <Search className="h-5 w-5 shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Patente, VIN, cliente, n° de orden, repuesto…"
            className="h-16 flex-1 bg-transparent text-base outline-none placeholder:text-slate-400"
            autoComplete="off"
            enterKeyHint="search"
          />
          {cargando ? (
            <Spinner />
          ) : (
            <button onClick={onCerrar} className="btn-ghost min-h-0 px-2 py-1 text-xs sm:hidden">
              Cerrar
            </button>
          )}
          <kbd className="hidden rounded-md border border-slate-200 px-1.5 py-0.5 text-xs text-slate-400 dark:border-slate-700 sm:block">
            Esc
          </kbd>
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {q.trim().length < 2 && (
            <p className="px-3 py-8 text-center text-sm text-slate-500">
              Escribí al menos 2 caracteres. Probá con una patente como <b>AB123CD</b> o un número de orden como <b>#152</b>.
            </p>
          )}
          {q.trim().length >= 2 && !cargando && !planos.length && (
            <p className="px-3 py-8 text-center text-sm text-slate-500">No encontramos nada con “{q}”.</p>
          )}
          {grupos.map((g) => {
            const IconoGrupo = ICONO_GRUPO[g.grupo] || Search;
            return (
              <div key={g.grupo} className="mb-2">
                <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-400">{g.titulo}</p>
                {g.items.map((item) => {
                  idx++;
                  const i = idx;
                  const Icono = (item.familia && ICONOS_FAMILIA[item.familia]) || IconoGrupo;
                  return (
                    <button
                      key={`${g.grupo}-${item.id}`}
                      onClick={() => ir(item)}
                      onMouseEnter={() => setActivo(i)}
                      className={cx(
                        'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left',
                        activo === i && 'bg-slate-100 dark:bg-slate-800'
                      )}
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800">
                        <Icono className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{item.titulo}</span>
                        <span className="block truncate text-xs text-slate-500">{item.subtitulo}</span>
                      </span>
                      {activo === i && <CornerDownLeft className="hidden h-4 w-4 text-slate-400 sm:block" />}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>,
    document.body
  );
}
