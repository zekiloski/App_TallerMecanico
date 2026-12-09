import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useCatalogos } from '../../context/CatalogosContext';
import { Badge, PageHeader, PantallaCarga } from '../../components/ui';
import { Opciones } from '../../components/ui/extra';
import { cx } from '../../lib/format';
import TurnoForm, { ESTADOS_TURNO, fechaLocal, horaLocal } from './TurnoForm';

const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const ALTO_HORA = 64; // px por hora en la vista día

const aMin = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
const sumarDias = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const inicioDia = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const lunes = (d) => sumarDias(inicioDia(d), -((d.getDay() + 6) % 7));

const COLOR = {
  pendiente: 'border-amber-400 bg-amber-50 dark:bg-amber-500/10',
  confirmado: 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10',
  convertido: 'border-blue-500 bg-blue-50 dark:bg-blue-500/10',
  cancelado: 'border-slate-300 bg-slate-50 opacity-60 dark:bg-slate-800',
};

function titulo(t) {
  return t.dominio ? `${t.dominio} · ${t.marca} ${t.modelo}` : t.contacto_nombre || t.cliente_nombre || 'Turno';
}

/** Vista día: una columna por box, grilla horaria */
function VistaDia({ dia, turnos, agenda, boxes, onNuevo, onAbrir }) {
  const ini = aMin(agenda.hora_inicio);
  const fin = aMin(agenda.hora_fin);
  const columnas = [...boxes, { id: null, nombre: 'Sin box' }];
  const slots = [];
  for (let m = ini; m < fin; m += agenda.intervalo_min) slots.push(m);
  const alto = ((fin - ini) / 60) * ALTO_HORA;
  const ahora = new Date();
  const esHoy = fechaLocal(ahora) === fechaLocal(dia);
  const minAhora = ahora.getHours() * 60 + ahora.getMinutes();

  return (
    <div className="card overflow-x-auto">
      <div className="flex min-w-max">
        <div className="sticky left-0 z-10 w-14 shrink-0 border-r border-slate-100 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="h-10" />
          <div className="relative" style={{ height: alto }}>
            {slots
              .filter((m) => m % 60 === 0)
              .map((m) => (
                <span key={m} className="absolute right-2 -translate-y-2 text-xs text-slate-400" style={{ top: ((m - ini) / 60) * ALTO_HORA }}>
                  {String(m / 60).padStart(2, '0')}:00
                </span>
              ))}
          </div>
        </div>
        {columnas.map((b) => {
          const delBox = turnos.filter((t) => (t.box_id ?? null) === b.id);
          if (b.id === null && !delBox.length) return null;
          return (
            <div key={b.id ?? 'sin'} className="w-48 shrink-0 border-r border-slate-100 dark:border-slate-800 sm:w-56">
              <div className="flex h-10 items-center justify-center border-b border-slate-100 px-2 text-sm font-semibold dark:border-slate-800">{b.nombre}</div>
              <div className="relative" style={{ height: alto }}>
                {slots.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={cx('absolute inset-x-0 border-t text-left hover:bg-brand-50/60 dark:hover:bg-brand-500/10', m % 60 === 0 ? 'border-slate-200 dark:border-slate-700' : 'border-slate-100 border-dashed dark:border-slate-800')}
                    style={{ top: ((m - ini) / 60) * ALTO_HORA, height: (agenda.intervalo_min / 60) * ALTO_HORA }}
                    onClick={() => onNuevo(new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), Math.floor(m / 60), m % 60), b.id)}
                    aria-label={`Nuevo turno ${b.nombre} ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`}
                  />
                ))}
                {esHoy && minAhora >= ini && minAhora <= fin && <div className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-red-500" style={{ top: ((minAhora - ini) / 60) * ALTO_HORA }} />}
                {delBox.map((t) => {
                  const ti = new Date(t.inicio);
                  const tf = new Date(t.fin);
                  const mi = Math.max(ini, ti.getHours() * 60 + ti.getMinutes());
                  const mf = Math.min(fin, fechaLocal(tf) !== fechaLocal(dia) ? fin : tf.getHours() * 60 + tf.getMinutes());
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onAbrir(t)}
                      className={cx('absolute inset-x-1 z-20 overflow-hidden rounded-lg border-l-4 px-2 py-1 text-left text-xs shadow-sm', COLOR[t.estado])}
                      style={{ top: ((mi - ini) / 60) * ALTO_HORA + 1, height: Math.max(22, ((mf - mi) / 60) * ALTO_HORA - 2) }}
                    >
                      <span className="block truncate font-semibold">{titulo(t)}</span>
                      <span className="block truncate text-slate-600 dark:text-slate-300">
                        {horaLocal(ti)}–{horaLocal(tf)} {t.servicio_nombre && `· ${t.servicio_nombre}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Vista semana: lista por día */
function VistaSemana({ desde, turnos, agenda, onNuevo, onAbrir, onIrDia }) {
  const dias = Array.from({ length: 7 }, (_, i) => sumarDias(desde, i)).filter((d) => agenda.dias.includes(d.getDay()) || turnos.some((t) => fechaLocal(new Date(t.inicio)) === fechaLocal(d)));
  const hoy = fechaLocal(new Date());
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {dias.map((d) => {
        const delDia = turnos.filter((t) => fechaLocal(new Date(t.inicio)) === fechaLocal(d));
        return (
          <div key={d.toISOString()} className={cx('card', fechaLocal(d) === hoy && 'ring-2 ring-brand-500')}>
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
              <button className="font-semibold hover:text-brand-600" onClick={() => onIrDia(d)}>
                {DIAS[d.getDay()]} {d.getDate()}/{d.getMonth() + 1}
              </button>
              <span className="flex items-center gap-2">
                <span className="text-xs text-slate-500">{delDia.length} turno{delDia.length === 1 ? '' : 's'}</span>
                <button className="btn-ghost h-9 w-9 px-0" onClick={() => onNuevo(new Date(d.getFullYear(), d.getMonth(), d.getDate(), ...agenda.hora_inicio.split(':').map(Number)), null)} aria-label="Nuevo turno este día">
                  <Plus className="h-4 w-4" />
                </button>
              </span>
            </div>
            {delDia.length === 0 ? (
              <p className="px-4 py-4 text-sm text-slate-400">Libre</p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {delDia.map((t) => (
                  <li key={t.id}>
                    <button className="flex w-full items-start gap-3 px-4 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40" onClick={() => onAbrir(t)}>
                      <span className="w-12 shrink-0 pt-0.5 text-sm font-semibold tabular-nums">{horaLocal(new Date(t.inicio))}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{titulo(t)}</span>
                        <span className="block truncate text-xs text-slate-500">
                          {[t.cliente_nombre, t.servicio_nombre, t.box_nombre].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <Badge tono={ESTADOS_TURNO[t.estado]?.tono}>{ESTADOS_TURNO[t.estado]?.nombre}</Badge>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function Turnos() {
  const { puede } = useAuth();
  const { catalogos } = useCatalogos();
  const [params, setParams] = useSearchParams();
  const vista = params.get('vista') || (window.innerWidth < 768 ? 'semana' : 'dia');
  const fechaParam = params.get('fecha');
  const dia = useMemo(() => (fechaParam ? new Date(`${fechaParam}T00:00:00`) : inicioDia(new Date())), [fechaParam]);
  const [turnos, setTurnos] = useState(null);
  const [form, setForm] = useState(null);
  const [cancelados, setCancelados] = useState(false);

  const agenda = catalogos?.agenda;
  const desde = vista === 'dia' ? dia : lunes(dia);
  const hasta = sumarDias(desde, vista === 'dia' ? 1 : 7);

  const cargar = useCallback(() => {
    api
      .get('/turnos', { desde: desde.toISOString(), hasta: hasta.toISOString(), incluir_cancelados: cancelados ? 'true' : '' })
      .then(setTurnos)
      .catch(() => setTurnos([]));
  }, [desde.getTime(), vista, cancelados]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(cargar, [cargar]);

  const ir = (cambios) => setParams({ vista, fecha: fechaLocal(dia), ...cambios });
  const mover = (n) => ir({ fecha: fechaLocal(sumarDias(dia, vista === 'dia' ? n : n * 7)) });

  const tituloFecha =
    vista === 'dia'
      ? dia.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })
      : `Semana del ${desde.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })} al ${sumarDias(desde, 6).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })}`;

  const nuevo = (inicio, box_id) => puede('turnos.editar') && setForm({ inicial: { inicio, box_id } });

  if (!agenda) return <PantallaCarga />;

  return (
    <div>
      <PageHeader
        titulo="Turnos"
        subtitulo="Agenda por box y elevador"
        acciones={
          puede('turnos.editar') && (
            <button className="btn-primary" onClick={() => setForm({ inicial: {} })}>
              <Plus className="h-4 w-4" /> Nuevo turno
            </button>
          )
        }
      />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-1">
          <button className="btn-secondary h-11 w-11 px-0" onClick={() => mover(-1)} aria-label="Anterior">
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button className="btn-secondary h-11" onClick={() => ir({ fecha: fechaLocal(new Date()) })}>
            Hoy
          </button>
          <button className="btn-secondary h-11 w-11 px-0" onClick={() => mover(1)} aria-label="Siguiente">
            <ChevronRight className="h-5 w-5" />
          </button>
          <input type="date" className="input ml-1 h-11 w-40" value={fechaLocal(dia)} onChange={(e) => e.target.value && ir({ fecha: e.target.value })} aria-label="Ir a fecha" />
        </div>
        <h2 className="text-lg font-semibold first-letter:uppercase">{tituloFecha}</h2>
        <div className="flex items-center gap-3 sm:ml-auto">
          <label className="flex items-center gap-2 text-sm text-slate-500">
            <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={cancelados} onChange={(e) => setCancelados(e.target.checked)} /> Cancelados
          </label>
          <div className="w-48">
            <Opciones
              columnas="grid-cols-2"
              valor={vista}
              onCambiar={(v) => ir({ vista: v })}
              opciones={[
                { valor: 'dia', label: 'Día' },
                { valor: 'semana', label: 'Semana' },
              ]}
            />
          </div>
        </div>
      </div>

      {!turnos ? (
        <PantallaCarga />
      ) : vista === 'dia' ? (
        catalogos.boxes.length === 0 && turnos.length === 0 ? (
          <div className="card p-10 text-center text-slate-500">
            <CalendarDays className="mx-auto mb-3 h-8 w-8" />
            No hay boxes cargados. Creálos en Configuración para ver la agenda por box.
          </div>
        ) : (
          <VistaDia dia={dia} turnos={turnos} agenda={agenda} boxes={catalogos.boxes} onNuevo={nuevo} onAbrir={(t) => setForm({ turno: t })} />
        )
      ) : (
        <VistaSemana desde={desde} turnos={turnos} agenda={agenda} onNuevo={nuevo} onAbrir={(t) => setForm({ turno: t })} onIrDia={(d) => ir({ vista: 'dia', fecha: fechaLocal(d) })} />
      )}

      {form && (
        <TurnoForm
          turno={form.turno}
          inicial={form.inicial}
          onCerrar={() => setForm(null)}
          onGuardado={() => {
            setForm(null);
            cargar();
          }}
        />
      )}
    </div>
  );
}
