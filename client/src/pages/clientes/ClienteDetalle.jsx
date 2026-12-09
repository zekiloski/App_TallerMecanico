import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Building2,
  User,
  Phone,
  MessageCircle,
  Mail,
  Pencil,
  Plus,
  Car,
  ClipboardList,
  Network,
  Wallet,
  Info,
  Trash2,
  UserPlus,
  KeyRound,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useConfirm } from '../../context/ConfirmContext';
import { CONDICIONES_IVA, linkWhatsapp, TIPOS_ORDEN } from '../../lib/etiquetas';
import { Badge, Campo, Interruptor, Modal, PantallaCarga, Spinner, Vacio } from '../../components/ui';
import { Dato, Panel, Tabs, Volver } from '../../components/ui/extra';
import VehiculoFila from '../../components/vehiculos/VehiculoFila';
import { dinero, fecha, relativo } from '../../lib/format';
import ClienteForm from './ClienteForm';
import VehiculoForm from '../vehiculos/VehiculoForm';

function ModalCentro({ clienteId, centro, onCerrar, onGuardado }) {
  const [nombre, setNombre] = useState(centro?.nombre || '');
  const [direccion, setDireccion] = useState(centro?.direccion || '');
  const [guardando, setGuardando] = useState(false);
  const toast = useToast();
  const guardar = async () => {
    setGuardando(true);
    try {
      const url = `/clientes/${clienteId}/centros${centro ? `/${centro.id}` : ''}`;
      onGuardado(centro ? await api.put(url, { nombre, direccion }) : await api.post(url, { nombre, direccion }));
    } catch (e) {
      toast.error(e.message);
    } finally {
      setGuardando(false);
    }
  };
  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={centro ? 'Editar centro de costo' : 'Nuevo centro de costo'}
      pie={
        <>
          <button className="btn-secondary" onClick={onCerrar}>Cancelar</button>
          <button className="btn-primary" onClick={guardar} disabled={guardando || !nombre.trim()}>
            {guardando && <Spinner className="h-4 w-4 text-white" />} Guardar
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <Campo label="Nombre (sucursal, base, área…)" value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus />
        <Campo label="Dirección" value={direccion} onChange={(e) => setDireccion(e.target.value)} />
      </div>
    </Modal>
  );
}

function ModalResponsable({ cliente, responsable, onCerrar, onGuardado }) {
  const editando = !!responsable;
  const [form, setForm] = useState({
    nombre: responsable?.nombre || '',
    email: responsable?.email || '',
    telefono: responsable?.telefono || '',
    password: '',
    centro_costo_id: responsable?.centro_costo_id || '',
    limite_aprobacion: responsable?.limite_aprobacion ?? '',
    recibe_avisos: responsable?.recibe_avisos ?? true,
    activo: responsable?.activo ?? true,
  });
  const [campos, setCampos] = useState({});
  const [guardando, setGuardando] = useState(false);
  const toast = useToast();
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));

  const guardar = async () => {
    setGuardando(true);
    setCampos({});
    try {
      const base = `/clientes/${cliente.id}/responsables`;
      const r = editando
        ? await api.put(`${base}/${responsable.id}`, {
            nombre: form.nombre,
            telefono: form.telefono,
            centro_costo_id: form.centro_costo_id,
            limite_aprobacion: form.limite_aprobacion,
            recibe_avisos: form.recibe_avisos,
            activo: form.activo,
            password: form.password,
          })
        : await api.post(base, { ...form, activo: undefined });
      toast.ok(editando ? 'Responsable actualizado' : 'Responsable creado. Ya puede ingresar al portal.');
      onGuardado(r);
    } catch (e) {
      setCampos(e.campos);
      toast.error(e.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={editando ? 'Editar responsable de flota' : 'Nuevo responsable de flota'}
      pie={
        <>
          <button className="btn-secondary" onClick={onCerrar}>Cancelar</button>
          <button className="btn-primary" onClick={guardar} disabled={guardando}>
            {guardando && <Spinner className="h-4 w-4 text-white" />} Guardar
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <Campo label="Nombre y apellido" value={form.nombre} onChange={set('nombre')} error={campos.nombre} autoFocus />
        <Campo label="Email (usuario del portal)" type="email" value={form.email} onChange={set('email')} error={campos.email} disabled={editando} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Campo label="Teléfono" type="tel" value={form.telefono} onChange={set('telefono')} />
          <Campo
            label={editando ? 'Nueva contraseña' : 'Contraseña'}
            type="password"
            autoComplete="new-password"
            value={form.password}
            onChange={set('password')}
            error={campos.password}
            ayuda={editando ? 'Vacía = no se cambia' : 'Mínimo 8 caracteres'}
          />
          <Campo
            label="Aprueba presupuestos hasta ($)"
            type="number"
            min="0"
            inputMode="decimal"
            value={form.limite_aprobacion}
            onChange={set('limite_aprobacion')}
            ayuda="Monto sin IVA. 0 = sin límite."
          />
          {cliente.centros.length > 0 && (
            <Campo as="select" label="Centro de costo" value={form.centro_costo_id} onChange={set('centro_costo_id')} ayuda="Si elegís uno, solo ve esos vehículos.">
              <option value="">Todos</option>
              {cliente.centros.map((c) => (
                <option key={c.id} value={c.id}>{c.nombre}</option>
              ))}
            </Campo>
          )}
        </div>
        <Interruptor label="Recibe avisos" descripcion="Vencimientos, presupuestos y órdenes listas" checked={form.recibe_avisos} onChange={set('recibe_avisos')} />
        {editando && <Interruptor label="Acceso activo" checked={form.activo} onChange={set('activo')} />}
      </div>
    </Modal>
  );
}

/** Usuario del portal para un cliente particular */
function AccesoPortal({ cliente, editar, onCambio }) {
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [errores, setErrores] = useState({});
  const [guardando, setGuardando] = useState(false);
  const accesos = cliente.accesos_portal || [];

  const guardar = async () => {
    setGuardando(true);
    setErrores({});
    try {
      const r = form.id
        ? await api.put(`/clientes/${cliente.id}/acceso-portal/${form.id}`, { password: form.password })
        : await api.post(`/clientes/${cliente.id}/acceso-portal`, { nombre: form.nombre, email: form.email, telefono: form.telefono, password: form.password });
      onCambio(r);
      setForm(null);
      toast.ok(form.id ? 'Contraseña cambiada' : 'Acceso creado. Pasale el email y la contraseña al cliente.');
    } catch (e) {
      setErrores(e.campos || {});
      toast.error(e.message);
    } finally {
      setGuardando(false);
    }
  };
  const activar = async (u, activo) => {
    try {
      onCambio(await api.put(`/clientes/${cliente.id}/acceso-portal/${u.id}`, { activo }));
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <Panel
      titulo="Acceso al portal de clientes"
      accion={
        editar &&
        accesos.length === 0 && (
          <button className="btn-primary min-h-[40px]" onClick={() => setForm({ nombre: cliente.nombre, email: cliente.email || '', telefono: cliente.whatsapp || cliente.telefono || '', password: '' })}>
            <Plus className="h-4 w-4" /> Crear acceso
          </button>
        )
      }
    >
      <p className="mb-4 text-sm text-slate-500">Con su usuario, el cliente ve sus vehículos, el historial, los próximos services y pide turnos online.</p>
      {accesos.length === 0 ? (
        <p className="text-sm text-slate-500">Todavía no tiene acceso.</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {accesos.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-3 py-3">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{u.email}</span>
                <span className="block text-xs text-slate-500">Último ingreso: {relativo(u.ultimo_login)}</span>
              </span>
              {editar && (
                <>
                  <Interruptor checked={!!u.activo} onChange={(v) => activar(u, v)} label={u.activo ? 'Activo' : 'Inactivo'} />
                  <button className="btn-secondary min-h-[40px]" onClick={() => setForm({ id: u.id, password: '' })}>
                    Cambiar contraseña
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {form && (
        <Modal
          abierto
          onCerrar={() => setForm(null)}
          titulo={form.id ? 'Cambiar contraseña' : 'Crear acceso al portal'}
          pie={
            <button className="btn-primary" disabled={guardando} onClick={guardar}>
              {guardando && <Spinner className="h-4 w-4" />} Guardar
            </button>
          }
        >
          <div className="space-y-3">
            {!form.id && (
              <>
                <Campo label="Nombre" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} error={errores.nombre} />
                <Campo label="Email (usuario)" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={errores.email} />
                <Campo label="Teléfono" value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} />
              </>
            )}
            <Campo label="Contraseña" type="text" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} error={errores.password} ayuda="Mínimo 8 caracteres" />
          </div>
        </Modal>
      )}
    </Panel>
  );
}

export default function ClienteDetalle() {
  const { id } = useParams();
  const { puede } = useAuth();
  const toast = useToast();
  const confirmar = useConfirm();
  const [c, setC] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('vehiculos');
  const [modal, setModal] = useState(null);

  const cargar = useCallback(() => {
    api.get(`/clientes/${id}`).then(setC).catch((e) => setError(e.message));
  }, [id]);
  useEffect(cargar, [cargar]);

  if (error) return <Vacio icono={User} titulo="No se pudo abrir el cliente" texto={error} accion={<Link to="/clientes" className="btn-secondary">Volver</Link>} />;
  if (!c) return <PantallaCarga />;

  const empresa = c.tipo === 'empresa';
  const editar = puede('clientes.editar');
  const wa = linkWhatsapp(c.whatsapp || c.telefono, `Hola ${c.nombre.split(' ')[0]}, te escribimos del taller.`);

  const eliminarCentro = async (centro) => {
    if (!(await confirmar({ titulo: 'Eliminar centro de costo', texto: `"${centro.nombre}" se elimina y sus vehículos quedan sin centro asignado.`, boton: 'Eliminar', peligro: true }))) return;
    try {
      setC(await api.del(`/clientes/${c.id}/centros/${centro.id}`));
    } catch (e) {
      toast.error(e.message);
    }
  };

  const tabs = [
    { id: 'vehiculos', label: 'Vehículos', icono: Car, badge: c.vehiculos.filter((v) => v.activo).length },
    { id: 'ordenes', label: 'Órdenes', icono: ClipboardList, badge: c.ordenes.length },
    ...(empresa ? [{ id: 'flota', label: 'Flota', icono: Network }] : []),
    ...(!empresa ? [{ id: 'portal', label: 'Acceso al portal', icono: KeyRound, badge: c.accesos_portal?.length }] : []),
    { id: 'datos', label: 'Datos', icono: Info },
    { id: 'cuenta', label: 'Cuenta corriente', icono: Wallet },
  ];

  return (
    <>
      <Volver to="/clientes">Clientes</Volver>
      <div className="card mb-5 p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/10">
            {empresa ? <Building2 className="h-7 w-7" /> : <User className="h-7 w-7" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold">{c.nombre}</h1>
              <Badge tono={empresa ? 'violet' : 'slate'}>{empresa ? 'Empresa / flota' : 'Particular'}</Badge>
              {!c.activo && <Badge tono="red">Inactivo</Badge>}
            </div>
            <p className="mt-0.5 text-sm text-slate-500">
              {[c.nombre_fantasia, c.doc_numero && `${c.doc_tipo || ''} ${c.doc_numero}`, CONDICIONES_IVA[c.condicion_iva]].filter(Boolean).join(' · ')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {c.telefono && (
              <a href={`tel:${c.telefono}`} className="btn-secondary">
                <Phone className="h-4 w-4" /> Llamar
              </a>
            )}
            {wa && (
              <a href={wa} target="_blank" rel="noreferrer" className="btn-secondary">
                <MessageCircle className="h-4 w-4 text-emerald-600" /> WhatsApp
              </a>
            )}
            {c.email && (
              <a href={`mailto:${c.email}`} className="btn-secondary">
                <Mail className="h-4 w-4" /> Email
              </a>
            )}
            {editar && (
              <button className="btn-secondary" onClick={() => setModal({ tipo: 'cliente' })}>
                <Pencil className="h-4 w-4" /> Editar
              </button>
            )}
          </div>
        </div>
      </div>

      <Tabs tabs={tabs} activa={tab} onCambiar={setTab} />

      {tab === 'vehiculos' && (
        <Panel
          titulo="Vehículos"
          sinPadding
          accion={
            puede('vehiculos.editar') && (
              <button className="btn-primary min-h-[40px]" onClick={() => setModal({ tipo: 'vehiculo' })}>
                <Plus className="h-4 w-4" /> Agregar
              </button>
            )
          }
        >
          {c.vehiculos.length === 0 ? (
            <Vacio icono={Car} titulo="Sin vehículos" texto="Agregá el primer vehículo de este cliente." />
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {c.vehiculos.map((v) => (
                <li key={v.id}>
                  <VehiculoFila v={v} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      {tab === 'ordenes' && (
        <Panel titulo="Últimas órdenes" sinPadding>
          {c.ordenes.length === 0 ? (
            <Vacio icono={ClipboardList} titulo="Sin órdenes todavía" />
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {c.ordenes.map((o) => (
                <li key={o.id}>
                  <Link to={`/ordenes/${o.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <span className="font-mono text-sm font-semibold">#{o.numero}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {o.dominio} · {o.marca} {o.modelo}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {fecha(o.fecha_ingreso)} · {TIPOS_ORDEN[o.tipo]}
                      </span>
                    </span>
                    <Badge tono={o.estado_color}>{o.estado}</Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      {tab === 'flota' && empresa && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Panel
            titulo="Responsables de flota"
            sinPadding
            accion={
              editar && (
                <button className="btn-secondary min-h-[40px]" onClick={() => setModal({ tipo: 'responsable' })}>
                  <UserPlus className="h-4 w-4" /> Agregar
                </button>
              )
            }
          >
            {c.responsables.length === 0 ? (
              <Vacio titulo="Sin responsables" texto="Los responsables entran al portal, aprueban presupuestos y cargan km." />
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {c.responsables.map((r) => (
                  <li key={r.id}>
                    <button
                      disabled={!editar}
                      onClick={() => setModal({ tipo: 'responsable', item: r })}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate font-medium">{r.nombre}</span>
                          {!r.activo && <Badge tono="red">Sin acceso</Badge>}
                        </span>
                        <span className="block truncate text-sm text-slate-500">
                          {r.email}
                          {r.centro_costo ? ` · ${r.centro_costo}` : ''}
                        </span>
                      </span>
                      <span className="text-right text-xs text-slate-500">
                        <span className="block">Aprueba hasta {Number(r.limite_aprobacion) ? dinero(r.limite_aprobacion) : 'sin límite'}</span>
                        <span>Último ingreso: {relativo(r.ultimo_login)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            titulo="Centros de costo / sucursales"
            sinPadding
            accion={
              editar && (
                <button className="btn-secondary min-h-[40px]" onClick={() => setModal({ tipo: 'centro' })}>
                  <Plus className="h-4 w-4" /> Agregar
                </button>
              )
            }
          >
            {c.centros.length === 0 ? (
              <Vacio titulo="Sin centros de costo" texto="Opcional: sirven para separar costos por sucursal o área." />
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {c.centros.map((cc) => (
                  <li key={cc.id} className="flex items-center gap-3 px-4 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{cc.nombre}</span>
                      <span className="block text-sm text-slate-500">
                        {cc.direccion || '—'} · {c.vehiculos.filter((v) => v.centro_costo === cc.nombre).length} vehículos
                      </span>
                    </span>
                    {editar && (
                      <>
                        <button className="btn-ghost btn-icon" onClick={() => setModal({ tipo: 'centro', item: cc })} aria-label="Editar">
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button className="btn-ghost btn-icon text-red-600" onClick={() => eliminarCentro(cc)} aria-label="Eliminar">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel titulo="Aprobación de presupuestos" className="lg:col-span-2">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {Number(c.limite_aprobacion_auto) > 0
                ? `Los presupuestos de hasta ${dinero(c.limite_aprobacion_auto)} (sin IVA) se aprueban automáticamente. Los mayores los aprueba un responsable de flota.`
                : 'Todos los presupuestos los aprueba un responsable de flota o el cliente por link. Podés fijar un monto de aprobación automática en "Editar".'}
            </p>
          </Panel>
        </div>
      )}

      {tab === 'portal' && !empresa && <AccesoPortal cliente={c} editar={editar} onCambio={setC} />}

      {tab === 'datos' && (
        <Panel titulo="Datos del cliente">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            <Dato label="Teléfono">{c.telefono}</Dato>
            <Dato label="WhatsApp">{c.whatsapp}</Dato>
            <Dato label="Email">{c.email}</Dato>
            <Dato label="Dirección">{c.direccion}</Dato>
            <Dato label="Localidad">{[c.localidad, c.provincia].filter(Boolean).join(', ') || null}</Dato>
            <Dato label="Condición IVA">{CONDICIONES_IVA[c.condicion_iva]}</Dato>
            <Dato label="Cliente desde">{fecha(c.created_at)}</Dato>
            {c.notas && <Dato label="Notas" className="sm:col-span-2 lg:col-span-3"><span className="whitespace-pre-line">{c.notas}</span></Dato>}
          </dl>
        </Panel>
      )}

      {tab === 'cuenta' && (
        <Panel titulo="Cuenta corriente">
          <div className="flex flex-wrap items-end gap-8">
            <Dato label="Saldo actual">
              <span className={`text-2xl font-bold ${c.saldo > 0 ? 'text-red-600' : 'text-emerald-600'}`}>{dinero(c.saldo)}</span>
            </Dato>
            {empresa && (
              <>
                <Dato label="Días de cuenta corriente">{c.dias_cc || '—'}</Dato>
                <Dato label="Límite de crédito">{Number(c.limite_credito) ? dinero(c.limite_credito) : 'Sin límite'}</Dato>
              </>
            )}
          </div>
          {puede('caja.ver') && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Link to={`/caja/cc/${c.id}`} className="btn-primary">
                <Wallet className="h-4 w-4" /> Ver movimientos y registrar pagos
              </Link>
              <a href={`/api/caja/cc/${c.id}/resumen?mes=${new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' }).slice(0, 7)}`} target="_blank" rel="noreferrer" className="btn-secondary">
                Resumen del mes (PDF)
              </a>
            </div>
          )}
        </Panel>
      )}

      {modal?.tipo === 'cliente' && <ClienteForm cliente={c} onCerrar={() => setModal(null)} onGuardado={(r) => (setC(r), setModal(null))} />}
      {modal?.tipo === 'vehiculo' && (
        <VehiculoForm
          cliente={c}
          onCerrar={() => setModal(null)}
          onGuardado={() => {
            setModal(null);
            cargar();
          }}
        />
      )}
      {modal?.tipo === 'centro' && <ModalCentro clienteId={c.id} centro={modal.item} onCerrar={() => setModal(null)} onGuardado={(r) => (setC(r), setModal(null))} />}
      {modal?.tipo === 'responsable' && (
        <ModalResponsable cliente={c} responsable={modal.item} onCerrar={() => setModal(null)} onGuardado={(r) => (setC(r), setModal(null))} />
      )}
    </>
  );
}
