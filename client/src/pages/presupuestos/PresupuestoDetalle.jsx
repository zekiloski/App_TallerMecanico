import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FileText, FileDown, Send, Share2, CheckCheck, Copy, MessageCircle, GitBranch, Trash2, Pencil, ClipboardList, Zap, ExternalLink } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useConfirm } from '../../context/ConfirmContext';
import { ESTADOS_PRESUPUESTO, VIA_APROBACION, linkPresupuesto } from '../../lib/etiquetas';
import ModalAviso from '../../components/avisos/ModalAviso';
import { Badge, Campo, Modal, PantallaCarga, Spinner, Vacio } from '../../components/ui';
import { Dato, Panel, Volver } from '../../components/ui/extra';
import Decision, { decisionesIniciales } from '../../components/presupuestos/Decision';
import { cx, dinero, fecha } from '../../lib/format';
import { ListaItems } from '../ordenes/ItemsOrden';

/** Link, WhatsApp y email para mandarle el presupuesto al cliente */
function ModalCompartir({ p, onCerrar, onEnviar }) {
  const toast = useToast();
  const link = linkPresupuesto(p.token);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast.ok('Link copiado');
    } catch {
      toast.error('No se pudo copiar. Seleccioná el link y copialo a mano.');
    }
  };
  return (
    <Modal abierto onCerrar={onCerrar} titulo="Enviar al cliente">
      <div className="space-y-4">
        <p className="text-sm text-slate-500">El cliente abre el link sin usuario ni contraseña y aprueba o rechaza cada ítem.</p>
        <div className="flex gap-2">
          <input className="input font-mono text-xs" readOnly value={link} onFocus={(e) => e.target.select()} />
          <button className="btn-secondary btn-icon" onClick={copiar} aria-label="Copiar link">
            <Copy className="h-4 w-4" />
          </button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <button className="btn-primary" onClick={onEnviar}>
            <MessageCircle className="h-5 w-5" /> Enviar por WhatsApp o email
          </button>
          <a href={link} target="_blank" rel="noreferrer" className="btn-secondary">
            <ExternalLink className="h-5 w-5" /> Ver como el cliente
          </a>
        </div>
      </div>
    </Modal>
  );
}

/** El cliente respondió por teléfono o en persona: se carga desde el taller */
function ModalRespuesta({ p, onCerrar, onGuardado }) {
  const toast = useToast();
  const [decisiones, setDecisiones] = useState(() => decisionesIniciales(p.items));
  const [nota, setNota] = useState('');
  const [guardando, setGuardando] = useState(false);
  const guardar = async () => {
    setGuardando(true);
    try {
      onGuardado(await api.post(`/presupuestos/${p.id}/responder`, { decisiones, nota }));
      toast.ok('Respuesta registrada');
    } catch (e) {
      toast.error(e.message);
      setGuardando(false);
    }
  };
  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo="Registrar respuesta del cliente"
      ancho="max-w-2xl"
      pie={
        <>
          <button className="btn-secondary" onClick={onCerrar}>Cancelar</button>
          <button className="btn-primary" onClick={guardar} disabled={guardando}>
            {guardando && <Spinner className="h-4 w-4 text-white" />} Guardar respuesta
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <Decision items={p.items} decisiones={decisiones} onCambiar={setDecisiones} />
        <Campo label="Cómo respondió (opcional)" placeholder="Ej.: aprobó por teléfono, habló con Juan" value={nota} onChange={(e) => setNota(e.target.value)} />
        {p.orden_id && <p className="text-sm text-slate-500">Lo aprobado se agrega a la OT #{p.orden_numero} y descuenta stock.</p>}
      </div>
    </Modal>
  );
}

function ModalCabecera({ p, onCerrar, onGuardado }) {
  const toast = useToast();
  const [form, setForm] = useState({ notas: p.notas || '', fecha_vencimiento: p.fecha_vencimiento || '' });
  const guardar = async () => {
    try {
      onGuardado(await api.put(`/presupuestos/${p.id}`, form));
    } catch (e) {
      toast.error(e.message);
    }
  };
  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo="Datos del presupuesto"
      pie={
        <>
          <button className="btn-secondary" onClick={onCerrar}>Cancelar</button>
          <button className="btn-primary" onClick={guardar}>Guardar</button>
        </>
      }
    >
      <div className="space-y-4">
        <Campo label="Válido hasta" type="date" value={form.fecha_vencimiento} onChange={(e) => setForm((f) => ({ ...f, fecha_vencimiento: e.target.value }))} />
        <Campo as="textarea" rows={4} label="Observaciones (las ve el cliente)" value={form.notas} onChange={(e) => setForm((f) => ({ ...f, notas: e.target.value }))} />
      </div>
    </Modal>
  );
}

export default function PresupuestoDetalle() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { puede } = useAuth();
  const toast = useToast();
  const confirmar = useConfirm();
  const [p, setP] = useState(null);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(() => {
    setP(null);
    api.get(`/presupuestos/${id}`).then(setP).catch((e) => setError(e.message));
  }, [id]);
  useEffect(cargar, [cargar]);

  if (error) return <Vacio icono={FileText} titulo="No se pudo abrir el presupuesto" texto={error} accion={<Link to="/presupuestos" className="btn-secondary">Volver</Link>} />;
  if (!p) return <PantallaCarga />;

  const puedeEditar = puede('presupuestos.editar');
  const borrador = p.estado === 'borrador';
  const e = ESTADOS_PRESUPUESTO[p.estado] || {};
  const respondido = ['aprobado', 'aprobado_parcial', 'rechazado'].includes(p.estado);

  const accion = async (fn, ok) => {
    setOcupado(true);
    try {
      await fn();
      if (ok) toast.ok(ok);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setOcupado(false);
    }
  };

  const enviar = () =>
    accion(async () => {
      const r = await api.post(`/presupuestos/${p.id}/enviar`);
      setP(r);
      if (r.automatico) toast.ok('Aprobado automáticamente: el total está debajo del límite de la flota');
      else setModal('compartir');
    });

  const nuevaVersion = () =>
    accion(async () => {
      if (!(await confirmar({ titulo: 'Nueva versión', texto: p.estado === 'aprobado_parcial' ? 'Se crea una versión con los ítems que no se aprobaron, para volver a ofrecerlos.' : 'Se crea una copia en borrador para modificarla. Esta versión queda reemplazada y su link deja de funcionar.', boton: 'Crear versión' }))) return;
      const r = await api.post(`/presupuestos/${p.id}/version`);
      navigate(`/presupuestos/${r.id}`);
    });

  const eliminar = () =>
    accion(async () => {
      if (!(await confirmar({ titulo: 'Eliminar presupuesto', texto: `Se borra el borrador #${p.numero}${p.version > 1 ? ` v${p.version}` : ''}.`, boton: 'Eliminar', peligro: true }))) return;
      await api.del(`/presupuestos/${p.id}`);
      navigate(p.orden_id ? `/ordenes/${p.orden_id}` : '/presupuestos');
    });

  return (
    <>
      <Volver to={p.orden_id ? `/ordenes/${p.orden_id}` : '/presupuestos'}>{p.orden_id ? `OT #${p.orden_numero}` : 'Presupuestos'}</Volver>

      <div className="card mb-5 p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/10">
            <FileText className="h-8 w-8" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold">
                Presupuesto #{p.numero}
                {p.version > 1 && <span className="text-slate-400"> v{p.version}</span>}
              </h1>
              <Badge tono={e.tono}>{e.nombre}</Badge>
            </div>
            <p className="mt-1">
              <Link to={`/clientes/${p.cliente.id}`} className="font-medium hover:underline">
                {p.cliente.nombre}
              </Link>
              {p.cliente.tipo === 'empresa' && <Badge tono="violet" className="ml-2">Flota</Badge>}
            </p>
            {p.vehiculo && (
              <p className="text-sm text-slate-500">
                <Link to={`/vehiculos/${p.vehiculo.id}`} className="hover:underline">
                  <span className="font-mono">{p.vehiculo.dominio || 'S/D'}</span> · {p.vehiculo.marca} {p.vehiculo.modelo}
                </Link>
              </p>
            )}
            <p className="mt-1 text-sm text-slate-500">
              Creado {fecha(p.created_at)} por {p.creado_por_nombre || '—'} · Válido hasta <b>{fecha(p.fecha_vencimiento)}</b>
              {p.orden_id && (
                <>
                  {' · '}
                  <Link to={`/ordenes/${p.orden_id}`} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline dark:text-brand-400">
                    <ClipboardList className="h-3.5 w-3.5" /> OT #{p.orden_numero}
                  </Link>
                </>
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 lg:max-w-md lg:justify-end">
            {puedeEditar && borrador && (
              <button className="btn-primary" onClick={enviar} disabled={ocupado || !p.items.length}>
                <Send className="h-4 w-4" /> Enviar al cliente
              </button>
            )}
            {p.estado === 'enviado' && (
              <button className="btn-primary" onClick={() => setModal('compartir')}>
                <Share2 className="h-4 w-4" /> Compartir link
              </button>
            )}
            {puedeEditar && ['borrador', 'enviado'].includes(p.estado) && p.items.length > 0 && (
              <button className="btn-secondary" onClick={() => setModal('respuesta')}>
                <CheckCheck className="h-4 w-4" /> Registrar respuesta
              </button>
            )}
            {puedeEditar && ['enviado', 'rechazado', 'vencido', 'aprobado_parcial'].includes(p.estado) && (
              <button className="btn-secondary" onClick={nuevaVersion} disabled={ocupado}>
                <GitBranch className="h-4 w-4" /> Nueva versión
              </button>
            )}
            <a href={`/api/presupuestos/${p.id}/pdf`} target="_blank" rel="noreferrer" className="btn-secondary">
              <FileDown className="h-4 w-4" /> PDF
            </a>
            {puedeEditar && ['borrador', 'enviado'].includes(p.estado) && (
              <button className="btn-ghost btn-icon" onClick={() => setModal('cabecera')} aria-label="Editar datos">
                <Pencil className="h-4 w-4" />
              </button>
            )}
            {puedeEditar && borrador && (
              <button className="btn-ghost btn-icon text-red-600" onClick={eliminar} aria-label="Eliminar">
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {p.versiones.length > 1 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-slate-500">Versiones:</span>
            {p.versiones.map((v) => (
              <Link
                key={v.id}
                to={`/presupuestos/${v.id}`}
                className={cx('rounded-full border px-3 py-1', v.id === p.id ? 'border-brand-500 bg-brand-50 font-semibold text-brand-700 dark:bg-brand-500/10 dark:text-brand-300' : 'border-slate-200 dark:border-slate-700')}
              >
                v{v.version} · {ESTADOS_PRESUPUESTO[v.estado]?.nombre}
              </Link>
            ))}
          </div>
        )}
      </div>

      {borrador && p.cliente.tipo === 'empresa' && Number(p.cliente.limite_aprobacion_auto) > 0 && (
        <div className="mb-4 flex items-start gap-3 rounded-2xl bg-violet-50 p-4 text-sm text-violet-800 dark:bg-violet-500/10 dark:text-violet-300">
          <Zap className="mt-0.5 h-5 w-5 shrink-0" />
          <p>
            Esta flota aprueba sola los presupuestos de hasta <b>{dinero(p.cliente.limite_aprobacion_auto)}</b>.{' '}
            {Number(p.total) <= Number(p.cliente.limite_aprobacion_auto) ? 'Este queda aprobado apenas lo envíes.' : 'Este lo supera: lo tiene que aprobar el responsable de flota o el cliente.'}
          </p>
        </div>
      )}

      {respondido && (
        <Panel titulo="Respuesta" className="mb-5">
          <dl className="grid gap-4 sm:grid-cols-3">
            <Dato label="Resultado">
              <Badge tono={e.tono}>{e.nombre}</Badge>
            </Dato>
            <Dato label="Respondió">
              {VIA_APROBACION[p.aprobado_via] || p.aprobado_via}
              {(p.respondido_por || p.aprobado_por_nombre) && ` · ${p.respondido_por || p.aprobado_por_nombre}`}
            </Dato>
            <Dato label="Fecha">{fecha(p.fecha_respuesta, true)}</Dato>
            {p.estado === 'aprobado_parcial' && <Dato label="Total aprobado (con IVA)">{dinero(p.aprobado.total)}</Dato>}
            {p.comentario_cliente && (
              <Dato label="Comentario" className="sm:col-span-3">
                {p.comentario_cliente}
              </Dato>
            )}
          </dl>
          {p.orden_id && p.estado !== 'rechazado' && <p className="mt-3 text-sm text-slate-500">Los ítems aprobados ya están en la OT #{p.orden_numero}.</p>}
        </Panel>
      )}

      <ListaItems
        doc={p}
        urlBase={`/presupuestos/${p.id}`}
        vehiculo={p.vehiculo}
        conPrecios
        conMecanico={false}
        avisoStock={false}
        editable={puedeEditar && borrador}
        onCambio={setP}
        titulo={borrador ? 'Ítems del presupuesto' : 'Ítems'}
      />

      {p.notas && (
        <Panel titulo="Observaciones" className="mt-5">
          <p className="whitespace-pre-line text-sm">{p.notas}</p>
        </Panel>
      )}

      {!borrador && p.estado === 'enviado' && <p className="mt-4 text-center text-sm text-slate-500">Para cambiar ítems o precios, creá una nueva versión.</p>}

      {modal === 'compartir' && <ModalCompartir p={p} onCerrar={() => setModal(null)} onEnviar={() => setModal('aviso')} />}
      {modal === 'aviso' && <ModalAviso tipo="presupuesto" id={p.id} onCerrar={() => setModal(null)} />}
      {modal === 'respuesta' && (
        <ModalRespuesta
          p={p}
          onCerrar={() => setModal(null)}
          onGuardado={(r) => {
            setP(r);
            setModal(null);
          }}
        />
      )}
      {modal === 'cabecera' && (
        <ModalCabecera
          p={p}
          onCerrar={() => setModal(null)}
          onGuardado={(r) => {
            setP(r);
            setModal(null);
          }}
        />
      )}
    </>
  );
}
