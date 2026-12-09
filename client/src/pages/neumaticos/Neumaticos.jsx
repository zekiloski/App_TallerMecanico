import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CircleDot, Plus, Pencil, Ruler, Recycle, Ban, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useConfirm } from '../../context/ConfirmContext';
import { Badge, Campo, Modal, PageHeader, Paginacion, PantallaCarga, Spinner, Vacio } from '../../components/ui';
import { Buscador, Dato } from '../../components/ui/extra';
import NeumaticoForm from '../../components/neumaticos/NeumaticoForm';
import { ESTADOS_NEUMATICO, MOVIMIENTOS } from '../../components/neumaticos/PanelNeumaticos';
import { dinero, fecha, km, numero } from '../../lib/format';

function ModalAccion({ n, accion, onCerrar, onListo }) {
  const toast = useToast();
  const [f, setF] = useState({ profundidad: '', km: n.km_actual ?? '', notas: '' });
  const [guardando, setGuardando] = useState(false);
  const titulos = { medir: 'Medir profundidad', recapar: 'Enviar a recapar', descartar: 'Descartar neumático' };
  const guardar = async () => {
    setGuardando(true);
    try {
      let r;
      if (accion === 'medir') r = await api.post(`/neumaticos/${n.id}/medir`, { profundidad: f.profundidad, km: n.estado === 'montado' ? f.km : null, notas: f.notas });
      if (accion === 'recapar') r = await api.post(`/neumaticos/${n.id}/recapar`, { profundidad_nueva: f.profundidad, notas: f.notas });
      if (accion === 'descartar') r = await api.post(`/neumaticos/${n.id}/descartar`, { motivo: f.notas, profundidad: f.profundidad });
      toast.ok('Listo');
      onListo(r);
    } catch (e) {
      toast.error(Object.values(e.campos || {})[0] || e.message);
      setGuardando(false);
    }
  };
  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={`${titulos[accion]} · ${n.codigo}`}
      pie={
        <>
          <button className="btn-secondary" onClick={onCerrar}>
            Cancelar
          </button>
          <button className={accion === 'descartar' ? 'btn-danger' : 'btn-primary'} onClick={guardar} disabled={guardando}>
            {guardando && <Spinner className="h-4 w-4 text-white" />} Confirmar
          </button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo
          label={accion === 'recapar' ? 'Profundidad después del recapado (mm)' : 'Profundidad (mm)'}
          type="number"
          step="0.1"
          min="0"
          inputMode="decimal"
          required={accion === 'medir'}
          value={f.profundidad}
          onChange={(e) => setF({ ...f, profundidad: e.target.value })}
          autoFocus
        />
        {accion === 'medir' && n.estado === 'montado' && <Campo label="Km del vehículo" type="number" min="0" value={f.km} onChange={(e) => setF({ ...f, km: e.target.value })} />}
        <Campo className="sm:col-span-2" label={accion === 'descartar' ? 'Motivo' : 'Notas'} value={f.notas} onChange={(e) => setF({ ...f, notas: e.target.value })} />
      </div>
    </Modal>
  );
}

function Detalle({ id, onCerrar, onCambio }) {
  const { puede } = useAuth();
  const toast = useToast();
  const confirmar = useConfirm();
  const [n, setN] = useState(null);
  const [accion, setAccion] = useState(null);
  const [editar, setEditar] = useState(false);

  const cargar = useCallback(() => api.get(`/neumaticos/${id}`).then(setN).catch((e) => toast.error(e.message)), [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    cargar();
  }, [cargar]);

  const eliminar = async () => {
    if (!(await confirmar({ titulo: 'Eliminar neumático', texto: 'Solo se puede si no tiene historial.', boton: 'Eliminar', peligro: true }))) return;
    try {
      await api.del(`/neumaticos/${id}`);
      toast.ok('Eliminado');
      onCambio();
      onCerrar();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const listo = (r) => {
    setN(r);
    setAccion(null);
    onCambio();
  };
  const gestionar = puede('vehiculos.editar') || puede('mantenimiento.editar');
  const operar = gestionar || puede('ordenes.editar');

  return (
    <Modal abierto onCerrar={onCerrar} titulo={n ? `Neumático ${n.codigo}` : 'Neumático'} ancho="max-w-2xl">
      {!n ? (
        <PantallaCarga />
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tono={ESTADOS_NEUMATICO[n.estado]?.tono}>{ESTADOS_NEUMATICO[n.estado]?.nombre}</Badge>
            {n.alerta && <Badge tono={n.alerta === 'critica' ? 'red' : 'amber'}>{n.alerta === 'critica' ? 'Bajo el mínimo legal' : 'Poco dibujo'}</Badge>}
            <div className="ml-auto flex flex-wrap gap-2">
              {operar && n.estado !== 'descartado' && (
                <button className="btn-secondary h-10" onClick={() => setAccion('medir')}>
                  <Ruler className="h-4 w-4" /> Medir
                </button>
              )}
              {gestionar && ['stock', 'recapado'].includes(n.estado) && (
                <>
                  <button className="btn-secondary h-10" onClick={() => setAccion('recapar')}>
                    <Recycle className="h-4 w-4" /> Recapar
                  </button>
                  <button className="btn-secondary h-10 text-red-600" onClick={() => setAccion('descartar')}>
                    <Ban className="h-4 w-4" /> Descartar
                  </button>
                </>
              )}
              {gestionar && (
                <button className="btn-ghost h-10 w-10 px-0" onClick={() => setEditar(true)} aria-label="Editar">
                  <Pencil className="h-4 w-4" />
                </button>
              )}
              {gestionar && n.movimientos.length === 0 && (
                <button className="btn-ghost h-10 w-10 px-0 text-red-600" onClick={eliminar} aria-label="Eliminar">
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Dato label="Medida">{n.medida}</Dato>
            <Dato label="Marca / modelo">{[n.marca, n.modelo].filter(Boolean).join(' ') || null}</Dato>
            <Dato label="DOT">{n.serie_dot}</Dato>
            <Dato label="Profundidad">
              {n.profundidad_actual != null ? `${numero(n.profundidad_actual)} mm` : null}
              {n.profundidad_inicial != null && <span className="text-slate-500"> (nuevo {numero(n.profundidad_inicial)})</span>}
            </Dato>
            <Dato label="Km recorridos">{km(n.km_totales)}</Dato>
            <Dato label="Recapados">{n.cant_recapados}</Dato>
            <Dato label="Montado en">
              {n.vehiculo_id ? (
                <Link to={`/vehiculos/${n.vehiculo_id}?tab=neumaticos`} className="text-brand-600 hover:underline">
                  {n.dominio} · {n.posicion}
                </Link>
              ) : null}
            </Dato>
            <Dato label="Dueño">{n.cliente_nombre || 'Taller'}</Dato>
            {puede('ordenes.precios') && <Dato label="Costo">{n.costo != null ? dinero(n.costo) : null}</Dato>}
          </dl>
          <div>
            <h3 className="mb-2 font-semibold">Historial</h3>
            {n.movimientos.length === 0 ? (
              <p className="text-sm text-slate-500">Sin movimientos todavía.</p>
            ) : (
              <ol className="space-y-2 border-l-2 border-slate-200 pl-4 text-sm dark:border-slate-700">
                {n.movimientos.map((m) => (
                  <li key={m.id}>
                    <span className="font-medium">{MOVIMIENTOS[m.tipo]}</span>
                    {m.dominio && ` · ${m.dominio}`}
                    {m.posicion_origen && ` desde ${m.posicion_origen}`}
                    {m.posicion_destino && ` a ${m.posicion_destino}`}
                    {m.profundidad != null && ` · ${numero(m.profundidad)} mm`}
                    {m.orden_numero && (
                      <>
                        {' · '}
                        <Link to={`/ordenes/${m.orden_id}`} className="text-brand-600">
                          OT #{m.orden_numero}
                        </Link>
                      </>
                    )}
                    <span className="block text-xs text-slate-500">
                      {fecha(m.fecha)}
                      {m.km != null && ` · ${km(m.km)}`}
                      {m.usuario_nombre && ` · ${m.usuario_nombre}`}
                      {m.notas && ` · ${m.notas}`}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
      {accion && <ModalAccion n={n} accion={accion} onCerrar={() => setAccion(null)} onListo={listo} />}
      {editar && (
        <NeumaticoForm
          neumatico={n}
          onCerrar={() => setEditar(false)}
          onGuardado={(r) => {
            setEditar(false);
            listo(r);
          }}
        />
      )}
    </Modal>
  );
}

export default function Neumaticos() {
  const { puede } = useAuth();
  const [params, setParams] = useSearchParams();
  const [f, setF] = useState(() => ({ q: '', estado: '', alerta: params.get('alerta') ? 'true' : '', page: 1 }));
  const [r, setR] = useState(null);
  const [nuevo, setNuevo] = useState(false);
  const detalle = params.get('id');

  const cargar = useCallback(() => {
    api.get('/neumaticos', f).then(setR).catch(() => setR({ data: [], total: 0 }));
  }, [f]);
  useEffect(cargar, [cargar]);

  return (
    <div>
      <PageHeader
        titulo="Neumáticos"
        subtitulo="Stock propio y de las flotas, posición, profundidad, recapados y km recorridos"
        acciones={
          (puede('vehiculos.editar') || puede('ordenes.editar')) && (
            <button className="btn-primary" onClick={() => setNuevo(true)}>
              <Plus className="h-4 w-4" /> Nuevo neumático
            </button>
          )
        }
      />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <Buscador valor={f.q} onCambiar={(q) => setF({ ...f, q, page: 1 })} placeholder="Código, marca, DOT o patente…" className="sm:max-w-sm sm:flex-1" />
        <select className="input sm:w-52" value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value, page: 1 })} aria-label="Estado">
          <option value="">Todos (menos descartados)</option>
          <option value="disponibles">Disponibles para montar</option>
          {Object.entries(ESTADOS_NEUMATICO).map(([k, v]) => (
            <option key={k} value={k}>
              {v.nombre}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={!!f.alerta} onChange={(e) => setF({ ...f, alerta: e.target.checked ? 'true' : '', page: 1 })} />
          Solo con poco dibujo
        </label>
      </div>
      {!r ? (
        <PantallaCarga />
      ) : r.data.length === 0 ? (
        <div className="card">
          <Vacio icono={CircleDot} titulo="Sin neumáticos" texto="Dalos de alta acá o directamente desde la ficha del vehículo (pestaña Neumáticos)." />
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800/50">
                <tr>
                  <th className="px-4 py-3">Código</th>
                  <th className="px-4 py-3">Medida / marca</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3">Ubicación</th>
                  <th className="px-4 py-3 text-right">Profundidad</th>
                  <th className="px-4 py-3 text-right">Km</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {r.data.map((n) => (
                  <tr key={n.id} className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40" onClick={() => setParams({ id: n.id })}>
                    <td className="px-4 py-3 font-semibold">{n.codigo}</td>
                    <td className="px-4 py-3">
                      {n.medida}
                      <span className="block text-xs text-slate-500">{[n.marca, n.modelo].filter(Boolean).join(' ')}</span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tono={ESTADOS_NEUMATICO[n.estado]?.tono}>{ESTADOS_NEUMATICO[n.estado]?.nombre}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      {n.dominio ? `${n.dominio} · ${n.posicion}` : <span className="text-slate-500">{n.cliente_nombre || 'Taller'}</span>}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {n.profundidad_actual != null ? `${numero(n.profundidad_actual)} mm` : '—'}
                      {n.alerta && <span className={n.alerta === 'critica' ? 'ml-1 text-red-600' : 'ml-1 text-amber-600'}>●</span>}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{numero(n.km_totales)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginacion {...r} onCambiar={(page) => setF({ ...f, page })} />
        </div>
      )}
      {nuevo && (
        <NeumaticoForm
          onCerrar={() => setNuevo(false)}
          onGuardado={() => {
            setNuevo(false);
            cargar();
          }}
        />
      )}
      {detalle && <Detalle id={detalle} onCerrar={() => setParams({})} onCambio={cargar} />}
    </div>
  );
}
