import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClipboardList, MessageCircle, Trash2, AlertTriangle } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useConfirm } from '../../context/ConfirmContext';
import { useCatalogos } from '../../context/CatalogosContext';
import { Badge, Campo, Modal, Spinner } from '../../components/ui';
import { Autocompletar } from '../../components/ui/extra';
import ModalAviso from '../../components/avisos/ModalAviso';

export const ESTADOS_TURNO = {
  pendiente: { nombre: 'Pendiente', tono: 'amber' },
  confirmado: { nombre: 'Confirmado', tono: 'emerald' },
  cancelado: { nombre: 'Cancelado', tono: 'slate' },
  convertido: { nombre: 'Ingresó (con OT)', tono: 'blue' },
};

const dosDig = (n) => String(n).padStart(2, '0');
/** Fecha y hora local para <input type="date|time"> */
export const fechaLocal = (d) => `${d.getFullYear()}-${dosDig(d.getMonth() + 1)}-${dosDig(d.getDate())}`;
export const horaLocal = (d) => `${dosDig(d.getHours())}:${dosDig(d.getMinutes())}`;

/**
 * Alta / edición de turno. `inicial` puede traer inicio (Date) y box_id
 * cuando se crea tocando un hueco de la agenda.
 */
export default function TurnoForm({ turno, inicial, onCerrar, onGuardado }) {
  const toast = useToast();
  const confirmar = useConfirm();
  const navigate = useNavigate();
  const { puede } = useAuth();
  const { catalogos } = useCatalogos();
  const editable = !turno || ['pendiente', 'confirmado'].includes(turno.estado);
  const inicio0 = turno ? new Date(turno.inicio) : inicial?.inicio || new Date();
  const dur0 = turno ? Math.round((new Date(turno.fin) - new Date(turno.inicio)) / 60000) : catalogos?.agenda?.duracion_defecto_min || 60;

  const [f, setF] = useState({
    fecha: fechaLocal(inicio0),
    hora: horaLocal(inicio0),
    duracion: dur0,
    box_id: turno?.box_id ?? inicial?.box_id ?? '',
    servicio_id: turno?.servicio_id ?? '',
    estado: turno?.estado === 'confirmado' ? 'confirmado' : 'pendiente',
    contacto_nombre: turno?.contacto_nombre || '',
    contacto_telefono: turno?.contacto_telefono || '',
    notas: turno?.notas || '',
  });
  const [vehiculo, setVehiculo] = useState(
    turno?.vehiculo_id ? { id: turno.vehiculo_id, dominio: turno.dominio, marca: turno.marca, modelo: turno.modelo, cliente: turno.cliente_nombre, familia: turno.familia } : null
  );
  const [sinVehiculo, setSinVehiculo] = useState(!!turno && !turno.vehiculo_id);
  const [errores, setErrores] = useState({});
  const [superpuesto, setSuperpuesto] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState(false);
  const [durTocada, setDurTocada] = useState(!!turno);

  // La duración sale del tiempo estándar del servicio (si no la tocaron a mano)
  useEffect(() => {
    if (durTocada || !f.servicio_id) return;
    const s = catalogos?.servicios.find((x) => x.id === Number(f.servicio_id));
    if (s) setF((x) => ({ ...x, duracion: Math.max(15, Math.round(Number(s.horas_estandar) * 60)) }));
  }, [f.servicio_id]); // eslint-disable-line react-hooks/exhaustive-deps

  const boxes = useMemo(
    () => (catalogos?.boxes || []).map((b) => ({ ...b, admite: !vehiculo?.familia || !b.familias?.length || b.familias.includes(vehiculo.familia) })),
    [catalogos, vehiculo]
  );

  const guardar = async (forzar = false) => {
    setGuardando(true);
    setErrores({});
    try {
      const inicio = new Date(`${f.fecha}T${f.hora}:00`);
      const body = {
        inicio: inicio.toISOString(),
        duracion_min: Number(f.duracion),
        box_id: f.box_id || null,
        servicio_id: f.servicio_id || null,
        estado: f.estado,
        vehiculo_id: sinVehiculo ? null : vehiculo?.id ?? null,
        cliente_id: sinVehiculo ? null : undefined,
        contacto_nombre: f.contacto_nombre,
        contacto_telefono: f.contacto_telefono,
        notas: f.notas,
        forzar,
      };
      if (body.cliente_id === undefined) delete body.cliente_id;
      if (!sinVehiculo && !vehiculo) throw Object.assign(new Error('Elegí el vehículo o marcá "todavía no está cargado"'), { campos: { vehiculo_id: 'Elegí el vehículo' } });
      const t = turno ? await api.put(`/turnos/${turno.id}`, body) : await api.post('/turnos', body);
      toast.ok(turno ? 'Turno actualizado' : 'Turno agendado');
      onGuardado(t);
    } catch (e) {
      if (e.status === 409) setSuperpuesto(e.message);
      else {
        setErrores(e.campos || {});
        toast.error(e.message);
      }
      setGuardando(false);
    }
  };

  const cambiarEstado = async (estado) => {
    try {
      onGuardado(await api.post(`/turnos/${turno.id}/estado`, { estado }));
      toast.ok(estado === 'cancelado' ? 'Turno cancelado' : 'Turno actualizado');
    } catch (e) {
      toast.error(e.message);
    }
  };

  const eliminar = async () => {
    if (!(await confirmar({ titulo: 'Eliminar turno', texto: 'Se borra de la agenda. Si querés dejar registro, mejor cancelalo.', boton: 'Eliminar', peligro: true }))) return;
    try {
      await api.del(`/turnos/${turno.id}`);
      toast.ok('Turno eliminado');
      onGuardado(null);
    } catch (e) {
      toast.error(e.message);
    }
  };

  const crearOrden = () => {
    const q = new URLSearchParams({ turno_id: turno.id });
    if (turno.vehiculo_id) q.set('vehiculo', turno.vehiculo_id);
    navigate(`/ordenes/nueva?${q}`);
  };

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={turno ? 'Turno' : 'Nuevo turno'}
      ancho="max-w-2xl"
      pie={
        editable &&
        puede('turnos.editar') && (
          <>
            {turno && (
              <button className="btn-ghost mr-auto h-12 w-12 px-0 text-red-600" onClick={eliminar} aria-label="Eliminar turno">
                <Trash2 className="h-5 w-5" />
              </button>
            )}
            <button className="btn-secondary" onClick={onCerrar}>
              Cerrar
            </button>
            <button className="btn-primary" onClick={() => guardar(false)} disabled={guardando}>
              {guardando && <Spinner className="h-4 w-4 text-white" />} {turno ? 'Guardar cambios' : 'Agendar'}
            </button>
          </>
        )
      }
    >
      <div className="space-y-4">
        {turno && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
            <Badge tono={ESTADOS_TURNO[turno.estado]?.tono}>{ESTADOS_TURNO[turno.estado]?.nombre}</Badge>
            {turno.origen === 'portal' && <Badge tono="violet">Pedido online</Badge>}
            <div className="ml-auto flex flex-wrap gap-2">
              {turno.estado === 'convertido' && turno.orden_id && (
                <button className="btn-secondary h-10" onClick={() => navigate(`/ordenes/${turno.orden_id}`)}>
                  <ClipboardList className="h-4 w-4" /> Ver OT #{turno.orden_numero}
                </button>
              )}
              {editable && (
                <button className="btn-secondary h-10" onClick={() => setAviso(true)}>
                  <MessageCircle className="h-4 w-4" /> Recordar
                </button>
              )}
              {editable && puede('turnos.editar') && turno.estado === 'pendiente' && (
                <button className="btn-secondary h-10" onClick={() => cambiarEstado('confirmado')}>
                  Confirmar
                </button>
              )}
              {editable && puede('turnos.editar') && (
                <button className="btn-secondary h-10" onClick={() => cambiarEstado('cancelado')}>
                  Cancelar turno
                </button>
              )}
              {turno.estado === 'cancelado' && puede('turnos.editar') && (
                <button className="btn-secondary h-10" onClick={() => cambiarEstado('pendiente')}>
                  Reactivar
                </button>
              )}
              {editable && turno.vehiculo_id && puede('ordenes.editar') && (
                <button className="btn-primary h-10" onClick={crearOrden}>
                  <ClipboardList className="h-4 w-4" /> Recibir: crear OT
                </button>
              )}
            </div>
          </div>
        )}

        {superpuesto && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
            <p className="flex gap-2">
              <AlertTriangle className="h-5 w-5 shrink-0" /> {superpuesto}
            </p>
            <button className="btn-secondary mt-2 h-10" onClick={() => guardar(true)} disabled={guardando}>
              Agendar igual (sobreturno)
            </button>
          </div>
        )}

        <fieldset disabled={!editable || !puede('turnos.editar')} className="space-y-4">
          {!sinVehiculo ? (
            vehiculo ? (
              <div className="flex items-center justify-between rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <span>
                  <span className="font-semibold">{vehiculo.dominio || 'Sin patente'}</span> · {vehiculo.marca} {vehiculo.modelo}
                  <span className="block text-sm text-slate-500">{vehiculo.cliente}</span>
                </span>
                {editable && (
                  <button type="button" className="text-sm text-brand-600 underline" onClick={() => setVehiculo(null)}>
                    Cambiar
                  </button>
                )}
              </div>
            ) : (
              <Autocompletar
                label="Vehículo"
                placeholder="Patente, cliente o modelo…"
                error={errores.vehiculo_id}
                autoFocus={!turno}
                buscar={(q) => api.get('/vehiculos', { q, pageSize: 10 }).then((r) => r.data)}
                onElegir={setVehiculo}
                renderItem={(v) => (
                  <span className="block text-sm">
                    <span className="font-semibold">{v.dominio || 'Sin patente'}</span> · {v.marca} {v.modelo}
                    <span className="block text-xs text-slate-500">{v.cliente}</span>
                  </span>
                )}
              />
            )
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Nombre de contacto" required value={f.contacto_nombre} onChange={(e) => setF({ ...f, contacto_nombre: e.target.value })} error={errores.cliente_id} />
              <Campo label="Teléfono" type="tel" value={f.contacto_telefono} onChange={(e) => setF({ ...f, contacto_telefono: e.target.value })} />
            </div>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={sinVehiculo} onChange={(e) => setSinVehiculo(e.target.checked)} />
            El cliente o vehículo todavía no está cargado
          </label>

          <div className="grid gap-3 sm:grid-cols-3">
            <Campo label="Fecha" type="date" required value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} error={errores.inicio} />
            <Campo label="Hora" type="time" required step={(catalogos?.agenda?.intervalo_min || 30) * 60} value={f.hora} onChange={(e) => setF({ ...f, hora: e.target.value })} />
            <Campo
              label="Duración (min)"
              type="number"
              min="5"
              step="5"
              value={f.duracion}
              onChange={(e) => {
                setDurTocada(true);
                setF({ ...f, duracion: e.target.value });
              }}
              error={errores.fin}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Campo label="Servicio" as="select" value={f.servicio_id} onChange={(e) => setF({ ...f, servicio_id: e.target.value })} error={errores.servicio_id}>
              <option value="">Sin especificar</option>
              {catalogos?.servicios.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre} ({Number(s.horas_estandar)} h)
                </option>
              ))}
            </Campo>
            <Campo label="Box / elevador" as="select" value={f.box_id} onChange={(e) => setF({ ...f, box_id: e.target.value })} error={errores.box_id}>
              <option value="">Sin asignar</option>
              {boxes.map((b) => (
                <option key={b.id} value={b.id} disabled={!b.admite}>
                  {b.nombre}
                  {!b.admite ? ' (no admite este vehículo)' : ''}
                </option>
              ))}
            </Campo>
          </div>
          <Campo label="Estado" as="select" value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value })}>
            <option value="pendiente">Pendiente de confirmar</option>
            <option value="confirmado">Confirmado</option>
          </Campo>
          <Campo label="Notas" as="textarea" rows={2} value={f.notas} onChange={(e) => setF({ ...f, notas: e.target.value })} placeholder="Qué le pasa, qué pidió…" />
        </fieldset>
      </div>
      {aviso && <ModalAviso tipo="turno" id={turno.id} onCerrar={() => setAviso(false)} />}
    </Modal>
  );
}
