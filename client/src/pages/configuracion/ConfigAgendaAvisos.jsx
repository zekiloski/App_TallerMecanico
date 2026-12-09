import { useEffect, useState } from 'react';
import { CalendarDays, Bell, Mail, Save, Plus, Warehouse, CheckCircle2, AlertTriangle } from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { useCatalogos } from '../../context/CatalogosContext';
import { Campo, Interruptor, Modal, PantallaCarga, Spinner } from '../../components/ui';
import { cx } from '../../lib/format';

const DIAS = [
  [1, 'Lun'],
  [2, 'Mar'],
  [3, 'Mié'],
  [4, 'Jue'],
  [5, 'Vie'],
  [6, 'Sáb'],
  [0, 'Dom'],
];

const Titulo = ({ icono: Icono, titulo, texto }) => (
  <div className="mb-5 flex items-center gap-3">
    <Icono className="h-5 w-5 shrink-0 text-brand-600" />
    <div>
      <h2 className="font-semibold">{titulo}</h2>
      {texto && <p className="text-sm text-slate-500">{texto}</p>}
    </div>
  </div>
);

// ================================================================ boxes
const TIPOS_BOX = { box: 'Box', elevador: 'Elevador', fosa: 'Fosa', box_grande: 'Box grande' };

function ModalBox({ box, onCerrar, onGuardado }) {
  const toast = useToast();
  const { catalogos } = useCatalogos();
  const [f, setF] = useState({ nombre: box?.nombre || '', tipo: box?.tipo || 'box', familias: box?.familias || [], orden: box?.orden ?? 0, activo: box ? !!box.activo : true });
  const [guardando, setGuardando] = useState(false);
  const guardar = async () => {
    setGuardando(true);
    try {
      const body = { ...f, familias: f.familias.length ? f.familias : null };
      if (box) await api.put(`/config/boxes/${box.id}`, body);
      else await api.post('/config/boxes', body);
      toast.ok('Guardado');
      onGuardado();
    } catch (e) {
      toast.error(e.message);
      setGuardando(false);
    }
  };
  const alternar = (c) => setF((x) => ({ ...x, familias: x.familias.includes(c) ? x.familias.filter((y) => y !== c) : [...x.familias, c] }));
  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={box ? `Editar ${box.nombre}` : 'Nuevo box'}
      pie={
        <>
          <button className="btn-secondary" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="btn-primary" onClick={guardar} disabled={guardando}>
            {guardando && <Spinner className="h-4 w-4 text-white" />} Guardar
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo label="Nombre" required value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} className="sm:col-span-2" />
          <Campo label="Tipo" as="select" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>
            {Object.entries(TIPOS_BOX).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Campo>
        </div>
        <div>
          <p className="label">Qué vehículos admite</p>
          <div className="flex flex-wrap gap-2">
            {catalogos?.familias.map((fa) => (
              <label key={fa.codigo} className={cx('flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm', f.familias.includes(fa.codigo) ? 'border-brand-500 bg-brand-50 dark:bg-brand-500/10' : 'border-slate-200 dark:border-slate-700')}>
                <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={f.familias.includes(fa.codigo)} onChange={() => alternar(fa.codigo)} />
                {fa.nombre}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-slate-500">Sin marcar ninguna = admite todos.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo label="Orden en la agenda" type="number" min="0" value={f.orden} onChange={(e) => setF({ ...f, orden: e.target.value })} />
          <div className="pt-6">
            <Interruptor checked={f.activo} onChange={(v) => setF({ ...f, activo: v })} label="Activo" />
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function Boxes() {
  const { recargar } = useCatalogos();
  const [boxes, setBoxes] = useState(null);
  const [editando, setEditando] = useState(null);
  const cargar = () => api.get('/config/boxes').then(setBoxes).catch(() => setBoxes([]));
  useEffect(() => {
    cargar();
  }, []);
  if (!boxes) return <PantallaCarga />;
  return (
    <section className="card p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <Titulo icono={Warehouse} titulo="Boxes, elevadores y fosas" texto="Cada uno es una columna de la agenda de turnos." />
        <button className="btn-secondary h-10 shrink-0" onClick={() => setEditando({})}>
          <Plus className="h-4 w-4" /> Nuevo
        </button>
      </div>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {boxes.map((b) => (
          <li key={b.id}>
            <button className={cx('flex w-full items-center gap-3 py-2.5 text-left', !b.activo && 'opacity-50')} onClick={() => setEditando(b)}>
              <span className="flex-1">
                <span className="font-medium">{b.nombre}</span>
                <span className="block text-xs text-slate-500">
                  {TIPOS_BOX[b.tipo]} · {b.familias?.length ? b.familias.join(', ') : 'todos los vehículos'}
                  {!b.activo && ' · inactivo'}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {editando && (
        <ModalBox
          box={editando.id ? editando : null}
          onCerrar={() => setEditando(null)}
          onGuardado={() => {
            setEditando(null);
            cargar();
            recargar();
          }}
        />
      )}
    </section>
  );
}

// ================================================================ agenda
export function Agenda() {
  const toast = useToast();
  const { recargar } = useCatalogos();
  const [f, setF] = useState(null);
  const [guardando, setGuardando] = useState(false);
  useEffect(() => {
    api.get('/turnos/agenda').then(setF).catch((e) => toast.error(e.message));
  }, [toast]);
  if (!f) return <PantallaCarga />;
  const guardar = async (e) => {
    e.preventDefault();
    setGuardando(true);
    try {
      setF(await api.put('/turnos/agenda', f));
      recargar();
      toast.ok('Agenda guardada');
    } catch (err) {
      toast.error(Object.values(err.campos || {})[0] || err.message);
    } finally {
      setGuardando(false);
    }
  };
  const alternar = (d) => setF((x) => ({ ...x, dias: x.dias.includes(d) ? x.dias.filter((y) => y !== d) : [...x.dias, d] }));
  return (
    <form onSubmit={guardar} className="card p-5 sm:p-6">
      <Titulo icono={CalendarDays} titulo="Agenda de turnos" texto="Horario de atención y duración de los turnos" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo label="Abre" type="time" value={f.hora_inicio} onChange={(e) => setF({ ...f, hora_inicio: e.target.value })} />
        <Campo label="Cierra" type="time" value={f.hora_fin} onChange={(e) => setF({ ...f, hora_fin: e.target.value })} />
        <Campo label="Intervalo de la grilla" as="select" value={f.intervalo_min} onChange={(e) => setF({ ...f, intervalo_min: Number(e.target.value) })}>
          {[15, 20, 30, 60].map((m) => (
            <option key={m} value={m}>
              {m} minutos
            </option>
          ))}
        </Campo>
        <Campo label="Duración por defecto (min)" type="number" min="10" step="5" value={f.duracion_defecto_min} onChange={(e) => setF({ ...f, duracion_defecto_min: Number(e.target.value) })} ayuda="Si el turno no tiene servicio" />
      </div>
      <p className="label mt-4">Días de atención</p>
      <div className="flex flex-wrap gap-2">
        {DIAS.map(([d, n]) => (
          <button
            type="button"
            key={d}
            onClick={() => alternar(d)}
            className={cx('h-11 w-14 rounded-xl border text-sm font-medium', f.dias.includes(d) ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300' : 'border-slate-200 text-slate-500 dark:border-slate-700')}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="mt-5 flex justify-end">
        <button className="btn-primary" disabled={guardando}>
          {guardando ? <Spinner className="h-4 w-4 text-white" /> : <Save className="h-4 w-4" />} Guardar
        </button>
      </div>
    </form>
  );
}

// ================================================================ avisos y plantillas
const NOMBRES_PLANTILLA = {
  mantenimiento: 'Service próximo o vencido',
  documentos: 'Vencimiento de documentación',
  turno: 'Recordatorio de turno',
  orden_lista: 'Vehículo listo para retirar',
  presupuesto: 'Envío de presupuesto',
  compra: 'Pedido a proveedor',
};

function ModalPrueba({ onCerrar }) {
  const toast = useToast();
  const [destino, setDestino] = useState('');
  const [enviando, setEnviando] = useState(false);
  const enviar = async () => {
    setEnviando(true);
    try {
      await api.post('/notificaciones/prueba', { destino });
      toast.ok('Email de prueba enviado. Revisá la bandeja (y la carpeta de spam).');
      onCerrar();
    } catch (e) {
      toast.error(e.message);
      setEnviando(false);
    }
  };
  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo="Enviar email de prueba"
      pie={
        <>
          <button className="btn-secondary" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="btn-primary" onClick={enviar} disabled={enviando || !destino}>
            {enviando && <Spinner className="h-4 w-4 text-white" />} Enviar
          </button>
        </>
      }
    >
      <Campo label="Mandarlo a" type="email" value={destino} onChange={(e) => setDestino(e.target.value)} autoFocus />
    </Modal>
  );
}

export function Avisos() {
  const toast = useToast();
  const [d, setD] = useState(null);
  const [plantilla, setPlantilla] = useState('mantenimiento');
  const [guardando, setGuardando] = useState(false);
  const [prueba, setPrueba] = useState(false);

  useEffect(() => {
    api.get('/notificaciones/config').then(setD).catch((e) => toast.error(e.message));
  }, [toast]);
  if (!d) return <PantallaCarga />;

  const setAvisos = (k, v) => setD((x) => ({ ...x, avisos: { ...x.avisos, [k]: v } }));
  const setPl = (k, v) => setD((x) => ({ ...x, plantillas: { ...x.plantillas, [plantilla]: { ...x.plantillas[plantilla], [k]: v } } }));

  const guardar = async () => {
    setGuardando(true);
    try {
      const { automaticos = false, hora = 9, dias_entre_avisos = 15, recordar_turnos = true } = d.avisos;
      await api.put('/notificaciones/avisos', { automaticos, hora: Number(hora), dias_entre_avisos: Number(dias_entre_avisos), recordar_turnos });
      const pl = Object.fromEntries(Object.entries(d.plantillas).map(([k, v]) => [k, { asunto: v.asunto, texto: v.texto }]));
      setD({ ...d, plantillas: await api.put('/notificaciones/plantillas', pl) });
      toast.ok('Avisos guardados');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setGuardando(false);
    }
  };

  const p = d.plantillas[plantilla];
  return (
    <section className="card p-5 sm:p-6 xl:col-span-2">
      <Titulo icono={Bell} titulo="Avisos a clientes" texto="WhatsApp (se abre con el mensaje armado) y email automático" />

      <div className={cx('mb-5 flex flex-wrap items-center gap-3 rounded-xl p-3 text-sm', d.smtp ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300' : 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300')}>
        {d.smtp ? <CheckCircle2 className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
        <span className="flex-1">
          {d.smtp ? 'El envío de emails está configurado.' : 'El envío de emails no está configurado: completá SMTP_HOST, SMTP_USER, SMTP_PASS y SMTP_FROM en el archivo .env (ver README). Mientras tanto, los emails se abren en tu programa de correo.'}
        </span>
        {d.smtp && (
          <button className="btn-secondary h-10" onClick={() => setPrueba(true)}>
            <Mail className="h-4 w-4" /> Probar
          </button>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <div className="space-y-1">
          <Interruptor
            checked={!!d.avisos.automaticos}
            onChange={(v) => setAvisos('automaticos', v)}
            label="Avisos automáticos por email"
            descripcion="Una vez por día: services y documentación por vencer, a los clientes con email"
          />
          <Interruptor checked={d.avisos.recordar_turnos !== false} onChange={(v) => setAvisos('recordar_turnos', v)} label="Recordar los turnos del día siguiente" />
          <div className="grid grid-cols-2 gap-3 pt-2">
            <Campo label="Hora de envío" as="select" value={d.avisos.hora ?? 9} onChange={(e) => setAvisos('hora', e.target.value)}>
              {Array.from({ length: 15 }, (_, i) => i + 7).map((h) => (
                <option key={h} value={h}>
                  {h}:00
                </option>
              ))}
            </Campo>
            <Campo label="No repetir antes de (días)" type="number" min="1" max="90" value={d.avisos.dias_entre_avisos ?? 15} onChange={(e) => setAvisos('dias_entre_avisos', e.target.value)} />
          </div>
          {!d.smtp && d.avisos.automaticos && <p className="text-xs text-amber-700">Sin email configurado, los avisos automáticos no se envían.</p>}
        </div>

        <div>
          <Campo label="Plantilla" as="select" value={plantilla} onChange={(e) => setPlantilla(e.target.value)}>
            {Object.keys(d.plantillas).map((k) => (
              <option key={k} value={k}>
                {NOMBRES_PLANTILLA[k] || k}
              </option>
            ))}
          </Campo>
          <Campo className="mt-3" label="Asunto (email)" value={p.asunto} onChange={(e) => setPl('asunto', e.target.value)} />
          <Campo className="mt-3" label="Mensaje" as="textarea" rows={7} value={p.texto} onChange={(e) => setPl('texto', e.target.value)} />
          <p className="mt-1 text-xs text-slate-500">
            Datos que se completan solos: {'{nombre}'}, {'{taller}'}, {'{vehiculo}'}, {'{dominio}'}, {'{detalle}'}, {'{fecha}'}, {'{hora}'}, {'{numero}'}, {'{total}'}, {'{link}'}, {'{telefono_taller}'}…
          </p>
        </div>
      </div>
      <div className="mt-5 flex justify-end">
        <button className="btn-primary" onClick={guardar} disabled={guardando}>
          {guardando ? <Spinner className="h-4 w-4 text-white" /> : <Save className="h-4 w-4" />} Guardar
        </button>
      </div>
      {prueba && <ModalPrueba onCerrar={() => setPrueba(false)} />}
    </section>
  );
}
