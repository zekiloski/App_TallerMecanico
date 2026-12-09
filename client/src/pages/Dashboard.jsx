import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarDays, PackageX, Wallet, ArrowRight, Siren, FileClock, Wrench, FileWarning, CircleDot } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { ICONOS_FAMILIA } from '../config/nav';
import { Badge, PageHeader, PantallaCarga, Vacio } from '../components/ui';
import { dinero, numero } from '../lib/format';
import { BarrasH, Columnas, dineroCorto, mesLargo } from '../components/graficos/Barras';

function Kpi({ icono: Icono, titulo, valor, detalle, tono = 'brand', to }) {
  const tonos = {
    brand: 'bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400',
    red: 'bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400',
    amber: 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400',
    emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400',
    sky: 'bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-400',
  };
  const contenido = (
    <div className="card flex h-full items-start gap-4 p-5 transition hover:border-slate-300 dark:hover:border-slate-700">
      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${tonos[tono]}`}>
        <Icono className="h-6 w-6" />
      </span>
      <div className="min-w-0">
        <p className="text-sm text-slate-500">{titulo}</p>
        <p className="mt-0.5 text-2xl font-bold tabular-nums tracking-tight">{valor}</p>
        {detalle && <p className="mt-0.5 text-xs text-slate-500">{detalle}</p>}
      </div>
    </div>
  );
  return to ? <Link to={to}>{contenido}</Link> : contenido;
}

/** Gráficos del tablero (solo con permiso de reportes) */
function Graficos() {
  const [g, setG] = useState(null);
  useEffect(() => {
    api.get('/reportes/graficos').then(setG).catch(() => setG(false));
  }, []);
  if (!g) return null;
  const totalAnio = g.ingresosPorMes.reduce((s, m) => s + m.total, 0);
  return (
    <div className="mt-6 grid gap-4 lg:grid-cols-2">
      <section className="card p-5 lg:col-span-2">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Ingresos por mes (neto, órdenes entregadas)</h2>
          <span className="text-sm text-slate-500">Últimos 12 meses: <b className="text-slate-900 dark:text-white">{dinero(totalAnio)}</b></span>
        </div>
        <Columnas datos={g.ingresosPorMes.map((m) => ({ ...m, nombre: mesLargo(m.mes) }))} etiqueta="nombre" valor="total" formato={dinero} etiquetaCorta={(n) => n.slice(0, 3)} />
      </section>
      <section className="card p-5">
        <h2 className="mb-3 font-semibold">Ingresos por familia (12 meses)</h2>
        <BarrasH datos={g.ingresosPorFamilia} etiqueta="nombre" valor="total" formato={dineroCorto} />
      </section>
      <section className="card p-5">
        <h2 className="mb-3 font-semibold">Servicios más realizados (12 meses)</h2>
        <BarrasH datos={g.serviciosTop} etiqueta="nombre" valor="veces" formato={numero} />
      </section>
      <section className="card p-5 lg:col-span-2">
        <h2 className="mb-3 font-semibold">Horas trabajadas por mecánico (este mes)</h2>
        <BarrasH datos={g.horasPorMecanico} etiqueta="nombre" valor="horas" formato={(v) => `${numero(v)} h`} />
      </section>
    </div>
  );
}

function saludo() {
  const h = new Date().getHours();
  return h < 12 ? 'Buen día' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
}

export default function Dashboard() {
  const { usuario, puede } = useAuth();
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/dashboard/resumen').then(setDatos).catch((e) => setError(e.message));
  }, []);

  if (error) return <Vacio icono={AlertTriangle} titulo="No pudimos cargar el tablero" texto={error} />;
  if (!datos) return <PantallaCarga />;

  const enTaller = datos.porFamilia.reduce((s, f) => s + f.cantidad, 0);
  const abiertas = datos.porEstado.filter((e) => !e.es_final);

  return (
    <>
      <PageHeader
        titulo={`${saludo()}, ${usuario.nombre.split(' ')[0]}`}
        subtitulo={new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
        <Kpi icono={Siren} titulo="Urgentes en taller" valor={datos.urgentes.length} tono={datos.urgentes.length ? 'red' : 'emerald'} detalle="Prioridad urgente, sin entregar" />
        {puede('turnos.ver') && <Kpi icono={CalendarDays} titulo="Turnos de hoy" valor={datos.turnosHoy} tono="sky" to="/turnos" />}
        {puede('mantenimiento.ver') && (
          <Kpi
            icono={Wrench}
            titulo="Services vencidos"
            valor={datos.mantenimiento.mantenimientoVencido}
            tono={datos.mantenimiento.mantenimientoVencido ? 'red' : 'emerald'}
            detalle={`${datos.mantenimiento.mantenimientoProximo} vehículos con service próximo`}
            to="/mantenimiento"
          />
        )}
        {puede('mantenimiento.ver') && (
          <Kpi
            icono={FileWarning}
            titulo="Documentación vencida"
            valor={datos.mantenimiento.documentosVencidos}
            tono={datos.mantenimiento.documentosVencidos ? 'red' : 'emerald'}
            detalle={`${datos.mantenimiento.documentosProximos} por vencer (VTV, seguro, RUTA…)`}
            to="/mantenimiento?tab=documentos"
          />
        )}
        {datos.neumaticosGastados > 0 && (
          <Kpi icono={CircleDot} titulo="Neumáticos con poco dibujo" valor={datos.neumaticosGastados} tono="amber" to="/neumaticos?alerta=1" />
        )}
        {puede('presupuestos.ver') && (
          <Kpi icono={FileClock} titulo="Presupuestos sin respuesta" valor={datos.presupuestosPendientes} tono={datos.presupuestosPendientes ? 'amber' : 'emerald'} detalle="Enviados, esperando al cliente" to="/presupuestos?estado=enviado" />
        )}
        <Kpi icono={PackageX} titulo="Repuestos con stock bajo" valor={datos.stockBajo} tono={datos.stockBajo ? 'amber' : 'emerald'} to={puede('inventario.ver') ? '/inventario?bajo=1' : undefined} />
        {datos.facturacionMes !== null && (
          <Kpi icono={Wallet} titulo="Facturación del mes" valor={dinero(datos.facturacionMes)} tono="emerald" />
        )}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="card p-5 lg:col-span-1">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">Vehículos en taller</h2>
            <span className="text-2xl font-bold tabular-nums">{enTaller}</span>
          </div>
          <ul className="space-y-3">
            {datos.porFamilia.map((f) => {
              const Icono = ICONOS_FAMILIA[f.codigo];
              const pct = enTaller ? Math.round((f.cantidad / enTaller) * 100) : 0;
              return (
                <li key={f.codigo}>
                  <div className="mb-1.5 flex items-center gap-3 text-sm">
                    {Icono && <Icono className="h-5 w-5 text-slate-400" />}
                    <span className="flex-1">{f.nombre}</span>
                    <span className="font-semibold tabular-nums">{f.cantidad}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="card p-5 lg:col-span-2">
          <h2 className="mb-4 font-semibold">Órdenes abiertas por estado</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {abiertas.map((e) => (
              <div key={e.codigo} className="rounded-xl border border-slate-100 p-3 dark:border-slate-800">
                <Badge tono={e.color}>{e.nombre}</Badge>
                <p className="mt-2 text-2xl font-bold tabular-nums">{e.cantidad}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      {puede('turnos.ver') && (
        <section className="card mt-6">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
            <h2 className="font-semibold">Turnos de hoy</h2>
            <Link to="/turnos" className="flex items-center gap-1 text-sm font-medium text-brand-600 hover:underline">
              Ver agenda <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          {datos.turnosDelDia.length === 0 ? (
            <p className="px-5 py-6 text-sm text-slate-500">No hay turnos para hoy.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {datos.turnosDelDia.map((t) => (
                <li key={t.id}>
                  <Link to={t.orden_id ? `/ordenes/${t.orden_id}` : '/turnos'} className="flex items-center gap-4 px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <span className="w-12 font-mono text-sm font-semibold">{new Date(t.inicio).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{t.dominio ? `${t.dominio} · ${t.marca} ${t.modelo}` : t.cliente}</span>
                      <span className="block truncate text-xs text-slate-500">{[t.dominio && t.cliente, t.servicio, t.box].filter(Boolean).join(' · ')}</span>
                    </span>
                    <Badge tono={t.estado === 'convertido' ? 'blue' : t.estado === 'confirmado' ? 'emerald' : 'amber'}>
                      {t.estado === 'convertido' ? 'Ingresó' : t.estado === 'confirmado' ? 'Confirmado' : 'Pendiente'}
                    </Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="card mt-6">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <h2 className="font-semibold">Órdenes urgentes</h2>
          <Link to="/ordenes" className="flex items-center gap-1 text-sm font-medium text-brand-600 hover:underline">
            Ver órdenes <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        {datos.urgentes.length === 0 ? (
          <Vacio icono={Siren} titulo="Sin urgencias" texto="No hay órdenes urgentes en el taller. ¡Bien ahí!" />
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {datos.urgentes.map((o) => (
              <li key={o.id}>
                <Link to={`/ordenes/${o.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <span className="font-mono text-sm font-semibold">#{o.numero}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {o.dominio} · {o.marca} {o.modelo}
                    </span>
                    <span className="block truncate text-xs text-slate-500">{o.cliente}</span>
                  </span>
                  <Badge tono="red">{o.estado}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {puede('reportes.ver') && <Graficos />}
    </>
  );
}
