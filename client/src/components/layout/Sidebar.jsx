import { NavLink } from 'react-router-dom';
import { NAV } from '../../config/nav';
import { useAuth } from '../../context/AuthContext';
import { cx } from '../../lib/format';

export function Logo({ compacto = false }) {
  const { config } = useAuth();
  return (
    <div className="flex items-center gap-3">
      {config.taller?.logo_url ? (
        <img src={config.taller.logo_url} alt="" className="h-10 w-10 rounded-xl object-cover" />
      ) : (
        <img src="/favicon.svg" alt="" className="h-10 w-10" />
      )}
      {!compacto && (
        <div className="min-w-0">
          <p className="truncate font-bold leading-tight text-slate-900 dark:text-white">{config.taller?.nombre}</p>
          <p className="text-xs text-slate-500">Gestión de taller</p>
        </div>
      )}
    </div>
  );
}

export function MenuNavegacion({ onNavegar }) {
  const { puede } = useAuth();
  return (
    <nav className="flex flex-col gap-6">
      {NAV.map((grupo) => {
        const items = grupo.items.filter((i) => puede(i.permiso));
        if (!items.length) return null;
        return (
          <div key={grupo.grupo}>
            <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{grupo.grupo}</p>
            <ul className="flex flex-col gap-0.5">
              {items.map(({ to, label, icono: Icono, fin }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={fin}
                    onClick={onNavegar}
                    className={({ isActive }) =>
                      cx(
                        'flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium transition',
                        isActive
                          ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                      )
                    }
                  >
                    <Icono className="h-5 w-5 shrink-0" />
                    {label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

export default function Sidebar() {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:flex">
      <div className="flex h-16 items-center px-5">
        <Logo />
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-4">
        <MenuNavegacion />
      </div>
    </aside>
  );
}
