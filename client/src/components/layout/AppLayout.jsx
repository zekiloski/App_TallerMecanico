import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Search, Moon, Sun, Menu, X, LogOut, UserCircle, LayoutDashboard, ClipboardList, CalendarDays } from 'lucide-react';
import Sidebar, { Logo, MenuNavegacion } from './Sidebar';
import GlobalSearch from './GlobalSearch';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { Avatar } from '../ui';
import { ROLES } from '../../config/nav';
import { cx } from '../../lib/format';

function MenuUsuario() {
  const { usuario, logout } = useAuth();
  const [abierto, setAbierto] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const fuera = (e) => ref.current && !ref.current.contains(e.target) && setAbierto(false);
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, []);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setAbierto((a) => !a)}
        className="flex items-center gap-2 rounded-xl p-1 pr-2 hover:bg-slate-100 dark:hover:bg-slate-800"
        aria-label="Menú de usuario"
      >
        <Avatar nombre={usuario.nombre} />
        <span className="hidden text-left md:block">
          <span className="block text-sm font-medium leading-tight">{usuario.nombre}</span>
          <span className="block text-xs text-slate-500">{ROLES[usuario.rol]}</span>
        </span>
      </button>
      {abierto && (
        <div className="absolute right-0 mt-2 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
          <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800 md:hidden">
            <p className="text-sm font-medium">{usuario.nombre}</p>
            <p className="text-xs text-slate-500">{ROLES[usuario.rol]}</p>
          </div>
          <Link
            to="/mi-cuenta"
            onClick={() => setAbierto(false)}
            className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <UserCircle className="h-5 w-5 text-slate-400" /> Mi cuenta
          </Link>
          <button
            onClick={logout}
            className="flex w-full items-center gap-3 px-4 py-3 text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
          >
            <LogOut className="h-5 w-5" /> Cerrar sesión
          </button>
        </div>
      )}
    </div>
  );
}

function BotonTema() {
  const { tema, alternar } = useTheme();
  return (
    <button onClick={alternar} className="btn-ghost btn-icon" aria-label="Cambiar tema" title="Cambiar tema claro/oscuro">
      {tema === 'oscuro' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
    </button>
  );
}

/** Navegación inferior para celulares: lo más usado a un toque */
function BottomNav({ onBuscar, onMenu }) {
  const { puede } = useAuth();
  const item = 'flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium';
  const clase = ({ isActive }) => cx(item, isActive ? 'text-brand-600 dark:text-brand-400' : 'text-slate-500');
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 lg:hidden">
      <div className="flex h-16">
        {puede('dashboard.ver') && (
          <NavLink to="/" end className={clase}>
            <LayoutDashboard className="h-6 w-6" /> Inicio
          </NavLink>
        )}
        {puede('ordenes.ver') && (
          <NavLink to="/ordenes" className={clase}>
            <ClipboardList className="h-6 w-6" /> Órdenes
          </NavLink>
        )}
        <button onClick={onBuscar} className={cx(item, 'text-slate-500')}>
          <span className="-mt-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-lg shadow-brand-600/30">
            <Search className="h-6 w-6" />
          </span>
          Buscar
        </button>
        {puede('turnos.ver') && (
          <NavLink to="/turnos" className={clase}>
            <CalendarDays className="h-6 w-6" /> Turnos
          </NavLink>
        )}
        <button onClick={onMenu} className={cx(item, 'text-slate-500')}>
          <Menu className="h-6 w-6" /> Menú
        </button>
      </div>
    </nav>
  );
}

export default function AppLayout() {
  const [buscando, setBuscando] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const location = useLocation();

  useEffect(() => setDrawer(false), [location.pathname]);

  // Ctrl+K / Cmd+K o "/" abre la búsqueda
  useEffect(() => {
    const onKey = (e) => {
      const escribiendo = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !escribiendo)) {
        e.preventDefault();
        setBuscando(true);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="min-h-screen">
      <Sidebar />

      {/* Menú lateral en celular */}
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/50" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl dark:bg-slate-900">
            <div className="flex h-16 items-center justify-between px-4">
              <Logo />
              <button onClick={() => setDrawer(false)} className="btn-ghost btn-icon" aria-label="Cerrar menú">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 pb-6">
              <MenuNavegacion onNavegar={() => setDrawer(false)} />
            </div>
          </div>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90 sm:px-6">
          <div className="lg:hidden">
            <Logo compacto />
          </div>
          <button
            onClick={() => setBuscando(true)}
            className="hidden h-11 max-w-md flex-1 items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-400 transition hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/60 sm:flex"
          >
            <Search className="h-4 w-4" />
            <span className="flex-1 text-left">Buscar patente, cliente, orden…</span>
            <kbd className="rounded-md border border-slate-200 bg-white px-1.5 text-xs dark:border-slate-600 dark:bg-slate-900">Ctrl K</kbd>
          </button>
          <div className="ml-auto flex items-center gap-1">
            <button onClick={() => setBuscando(true)} className="btn-ghost btn-icon sm:hidden" aria-label="Buscar">
              <Search className="h-5 w-5" />
            </button>
            <BotonTema />
            <MenuUsuario />
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 pb-28 pt-6 sm:px-6 lg:pb-10">
          <Outlet />
        </main>
      </div>

      <BottomNav onBuscar={() => setBuscando(true)} onMenu={() => setDrawer(true)} />
      <GlobalSearch abierto={buscando} onCerrar={() => setBuscando(false)} />
    </div>
  );
}

export { BotonTema };
