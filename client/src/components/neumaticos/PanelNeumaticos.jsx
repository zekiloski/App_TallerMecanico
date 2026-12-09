import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleDot, Plus, Ruler, Repeat, ArrowDownToLine, Info, Settings2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Badge, Campo, Modal, PantallaCarga, Spinner } from '../ui';
import { Autocompletar, Opciones, Panel } from '../ui/extra';
import { cx, fecha, km, numero } from '../../lib/format';
import NeumaticoForm from './NeumaticoForm';

export const ESTADOS_NEUMATICO = {
  stock: { nombre: 'En stock', tono: 'sky' },
  montado: { nombre: 'Montado', tono: 'emerald' },
  recapado: { nombre: 'Recapado (disponible)', tono: 'violet' },
  descartado: { nombre: 'Descartado', tono: 'slate' },
};

export const MOVIMIENTOS = {
  montaje: 'Montaje',
  desmontaje: 'Desmontaje',
  rotacion: 'Rotación',
  medicion: 'Medición',
  recapado: 'Recapado',
  descarte: 'Descarte',
};

const colorAlerta = (n) => (!n ? '' : n.alerta === 'critica' ? 'border-red-500 bg-red-50 dark:bg-red-500/10' : n.alerta === 'baja' ? 'border-amber-500 bg-amber-50 dark:bg-amber-500/10' : 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/10');

/** Un neumático en el diagrama */
function Rueda({ codigo, n, onClick, chica }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={codigo}
      className={cx(
        'flex flex-col items-center justify-center rounded-lg border-2 text-center transition hover:scale-105 focus:outline-none focus:ring-2 focus:ring-brand-500',
        chica ? 'h-16 w-11' : 'h-20 w-14',
        n ? colorAlerta(n) : 'border-dashed border-slate-300 bg-white text-slate-400 dark:border-slate-600 dark:bg-slate-900'
      )}
    >
      {n ? (
        <>
          <span className="max-w-full truncate px-0.5 text-[10px] font-bold">{n.codigo}</span>
          <span className="text-xs tabular-nums">{n.profundidad_actual != null ? `${numero(n.profundidad_actual)}mm` : '—'}</span>
        </>
      ) : (
        <Plus className="h-4 w-4" />
      )}
      <span className="text-[9px] text-slate-500">{codigo}</span>
    </button>
  );
}

/** Diagrama visto desde arriba: frente arriba, un renglón por eje */
export function DiagramaEjes({ esquema, posiciones, onElegir }) {
  return (
    <div className="mx-auto flex w-fit flex-col items-center gap-4 rounded-2xl bg-slate-50 px-6 py-5 dark:bg-slate-800/40">
      <span className="text-xs font-medium uppercase tracking-wide text-slate-400">Frente</span>
      {esquema.ejes.map((e) => {
        const izq = e.posiciones.filter((p) => p.lado === 'izq');
        const der = e.posiciones.filter((p) => p.lado === 'der');
        const centro = e.posiciones.filter((p) => p.lado === 'centro');
        return (
          <div key={e.eje} className="flex flex-col items-center">
            <div className="flex items-center gap-1">
              {centro.length ? (
                centro.map((p) => <Rueda key={p.codigo} codigo={p.codigo} n={posiciones[p.codigo]} onClick={() => onElegir(p)} />)
              ) : (
                <>
                  {izq.map((p) => (
                    <Rueda key={p.codigo} codigo={p.codigo} n={posiciones[p.codigo]} chica={e.duales} onClick={() => onElegir(p)} />
                  ))}
                  <div className={cx('h-2 rounded bg-slate-400 dark:bg-slate-600', e.duales ? 'w-16' : 'w-24')} />
                  {der.map((p) => (
                    <Rueda key={p.codigo} codigo={p.codigo} n={posiciones[p.codigo]} chica={e.duales} onClick={() => onElegir(p)} />
                  ))}
                </>
              )}
            </div>
            <span className="mt-1 text-[11px] text-slate-500">{e.nombre}</span>
          </div>
        );
      })}
      {esquema.auxilio && (
        <div className="flex flex-col items-center border-t border-dashed border-slate-300 pt-3 dark:border-slate-600">
          <Rueda codigo="AUX" n={posiciones.AUX} onClick={() => onElegir({ codigo: 'AUX', etiqueta: 'Auxilio' })} />
          <span className="mt-1 text-[11px] text-slate-500">Auxilio</span>
        </div>
      )}
    </div>
  );
}

const todasLasPosiciones = (esq) => [...esq.ejes.flatMap((e) => e.posiciones), ...(esq.auxilio ? [{ codigo: 'AUX', etiqueta: 'Auxilio' }] : [])];

/** Acciones sobre una posición: montar si está vacía; medir/rotar/desmontar si tiene neumático */
function ModalPosicion({ vehiculoId, ordenId, pos, n, esquema, posiciones, kmActual, onCerrar, onCambio }) {
  const toast = useToast();
  const { puede } = useAuth();
  const [accion, setAccion] = useState(n ? 'medir' : 'montar');
  const [f, setF] = useState({ km: kmActual ?? '', profundidad: '', destino: 'stock', posDestino: '' });
  const [elegido, setElegido] = useState(null);
  const [nuevo, setNuevo] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const ejecutar = async () => {
    setGuardando(true);
    try {
      const comunes = { km: f.km, orden_id: ordenId ?? null };
      if (accion === 'montar') {
        if (!elegido) throw new Error('Elegí un neumático disponible');
        await api.post(`/neumaticos/${elegido.id}/montar`, { vehiculo_id: Number(vehiculoId), posicion: pos.codigo, ...comunes });
      } else if (accion === 'medir') {
        await api.post(`/neumaticos/${n.id}/medir`, { profundidad: f.profundidad, ...comunes });
      } else if (accion === 'rotar') {
        if (!f.posDestino) throw new Error('Elegí la posición de destino');
        await api.post(`/neumaticos/vehiculo/${vehiculoId}/rotar`, { origen: pos.codigo, destino: f.posDestino, ...comunes });
      } else if (accion === 'desmontar') {
        await api.post(`/neumaticos/${n.id}/desmontar`, { destino: f.destino, profundidad: f.profundidad, ...comunes });
      }
      toast.ok('Listo');
      onCambio();
      onCerrar();
    } catch (e) {
      toast.error(Object.values(e.campos || {})[0] || e.message);
      setGuardando(false);
    }
  };

  const acciones = n
    ? [
        { valor: 'medir', label: 'Medir', icono: Ruler },
        { valor: 'rotar', label: 'Rotar', icono: Repeat },
        { valor: 'desmontar', label: 'Desmontar', icono: ArrowDownToLine },
      ]
    : [];

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={`${pos.etiqueta} (${pos.codigo})`}
      pie={
        <>
          <button className="btn-secondary" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="btn-primary" onClick={ejecutar} disabled={guardando}>
            {guardando && <Spinner className="h-4 w-4 text-white" />} Confirmar
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {n && (
          <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
            <div>
              <p className="font-semibold">
                {n.codigo} · {n.marca} {n.modelo}
              </p>
              <p className="text-slate-500">
                {n.medida} · {n.profundidad_actual != null ? `${numero(n.profundidad_actual)} mm` : 'sin medir'} · {km(n.km_totales)} recorridos
                {n.cant_recapados > 0 && ` · ${n.cant_recapados} recapado${n.cant_recapados > 1 ? 's' : ''}`}
              </p>
            </div>
            <Link to={`/neumaticos?id=${n.id}`} className="btn-ghost h-10 w-10 px-0" aria-label="Ver historial">
              <Info className="h-5 w-5" />
            </Link>
          </div>
        )}
        {n && <Opciones columnas="grid-cols-3" valor={accion} onCambiar={setAccion} opciones={acciones} />}

        {accion === 'montar' && (
          <>
            {elegido ? (
              <div className="flex items-center justify-between rounded-xl border border-brand-300 bg-brand-50 p-3 text-sm dark:bg-brand-500/10">
                <span>
                  <span className="font-semibold">{elegido.codigo}</span> · {elegido.marca} {elegido.medida}
                  {elegido.profundidad_actual != null && ` · ${numero(elegido.profundidad_actual)} mm`}
                </span>
                <button className="text-brand-700 underline" onClick={() => setElegido(null)}>
                  Cambiar
                </button>
              </div>
            ) : (
              <Autocompletar
                label="Neumático disponible"
                placeholder="Código, marca o DOT…"
                minimo={0}
                buscar={(q) => api.get('/neumaticos', { estado: 'disponibles', q, pageSize: 20 }).then((r) => r.data)}
                onElegir={setElegido}
                renderItem={(x) => (
                  <span className="block text-sm">
                    <span className="font-semibold">{x.codigo}</span> · {x.marca} {x.modelo} · {x.medida}
                    <span className="block text-xs text-slate-500">
                      {ESTADOS_NEUMATICO[x.estado]?.nombre} · {x.profundidad_actual != null ? `${numero(x.profundidad_actual)} mm` : 'sin medir'}
                      {x.cliente_nombre && ` · de ${x.cliente_nombre}`}
                    </span>
                  </span>
                )}
              />
            )}
            {puede('vehiculos.editar') || puede('ordenes.editar') ? (
              <button className="text-sm font-medium text-brand-600" onClick={() => setNuevo(true)}>
                + Dar de alta un neumático nuevo y montarlo acá
              </button>
            ) : null}
          </>
        )}

        {accion === 'rotar' && (
          <Campo label="Mover a" as="select" value={f.posDestino} onChange={(e) => setF({ ...f, posDestino: e.target.value })} ayuda="Si la posición está ocupada, se intercambian">
            <option value="">Elegí la posición…</option>
            {todasLasPosiciones(esquema)
              .filter((p) => p.codigo !== pos.codigo)
              .map((p) => (
                <option key={p.codigo} value={p.codigo}>
                  {p.etiqueta} ({p.codigo}){posiciones[p.codigo] ? ` — tiene ${posiciones[p.codigo].codigo}` : ' — libre'}
                </option>
              ))}
          </Campo>
        )}

        {accion === 'desmontar' && (
          <Opciones
            columnas="grid-cols-3"
            valor={f.destino}
            onCambiar={(destino) => setF({ ...f, destino })}
            opciones={[
              { valor: 'stock', label: 'A stock' },
              { valor: 'recapado', label: 'A recapar' },
              { valor: 'descarte', label: 'Descartar' },
            ]}
          />
        )}

        <div className="grid grid-cols-2 gap-3">
          <Campo label="Km del vehículo" type="number" inputMode="numeric" min="0" value={f.km} onChange={(e) => setF({ ...f, km: e.target.value })} />
          {(accion === 'medir' || accion === 'desmontar') && (
            <Campo
              label="Profundidad (mm)"
              type="number"
              inputMode="decimal"
              step="0.1"
              min="0"
              required={accion === 'medir'}
              value={f.profundidad}
              onChange={(e) => setF({ ...f, profundidad: e.target.value })}
              autoFocus
            />
          )}
        </div>
      </div>
      {nuevo && (
        <NeumaticoForm
          montarEn={{ vehiculo_id: Number(vehiculoId), posicion: pos.codigo, km: f.km, orden_id: ordenId ?? null }}
          onCerrar={() => setNuevo(false)}
          onGuardado={() => {
            setNuevo(false);
            onCambio();
            onCerrar();
          }}
        />
      )}
    </Modal>
  );
}

function ModalEsquema({ vehiculoId, esquema, onCerrar, onGuardado }) {
  const toast = useToast();
  const [ejes, setEjes] = useState(esquema.ejes.map((e) => ({ tipo: e.tipo, duales: e.duales })));
  const [guardando, setGuardando] = useState(false);
  const guardar = async (valor) => {
    setGuardando(true);
    try {
      onGuardado(await api.put(`/neumaticos/vehiculo/${vehiculoId}/esquema`, { ejes: valor }));
      toast.ok('Esquema actualizado');
    } catch (e) {
      toast.error(e.message);
      setGuardando(false);
    }
  };
  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo="Ejes del vehículo"
      pie={
        <>
          <button className="btn-secondary mr-auto" onClick={() => guardar(null)} disabled={guardando}>
            Volver al de la familia
          </button>
          <button className="btn-primary" onClick={() => guardar(ejes)} disabled={guardando || !ejes.length}>
            Guardar
          </button>
        </>
      }
    >
      <div className="space-y-2">
        {ejes.map((e, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-14 text-sm font-medium">Eje {i + 1}</span>
            <select className="input flex-1" value={e.tipo} onChange={(ev) => setEjes(ejes.map((x, j) => (j === i ? { ...x, tipo: ev.target.value } : x)))} aria-label={`Tipo del eje ${i + 1}`}>
              <option value="direccional">Direccional</option>
              <option value="traccion">Tracción</option>
              <option value="portador">Portador</option>
            </select>
            <select className="input w-32" value={e.duales ? '1' : '0'} onChange={(ev) => setEjes(ejes.map((x, j) => (j === i ? { ...x, duales: ev.target.value === '1' } : x)))} aria-label={`Ruedas del eje ${i + 1}`}>
              <option value="0">Simple</option>
              <option value="1">Duales</option>
            </select>
            <button className="btn-ghost h-12 px-3 text-red-600" onClick={() => setEjes(ejes.filter((_, j) => j !== i))} disabled={ejes.length <= 1}>
              Quitar
            </button>
          </div>
        ))}
        <button className="btn-secondary" onClick={() => setEjes([...ejes, { tipo: 'portador', duales: true }])} disabled={ejes.length >= 8}>
          <Plus className="h-4 w-4" /> Agregar eje
        </button>
        <p className="text-xs text-slate-500">Por defecto se arma según la familia y la configuración de ejes cargada en el vehículo (4x2, 6x4…).</p>
      </div>
    </Modal>
  );
}

/** Neumáticos montados en un vehículo, con diagrama de ejes y acciones */
export default function PanelNeumaticos({ vehiculoId, ordenId, kmActual }) {
  const { puede } = useAuth();
  const toast = useToast();
  const [d, setD] = useState(null);
  const [pos, setPos] = useState(null);
  const [esquema, setEsquema] = useState(false);

  const cargar = useCallback(() => {
    api.get(`/neumaticos/vehiculo/${vehiculoId}`).then(setD).catch((e) => toast.error(e.message));
  }, [vehiculoId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(cargar, [cargar]);

  if (!d) return <PantallaCarga />;
  const operar = puede('vehiculos.editar') || puede('ordenes.editar') || puede('mantenimiento.editar');
  const montados = Object.values(d.posiciones);
  const alertas = montados.filter((n) => n.alerta);

  return (
    <div className="grid gap-4 lg:grid-cols-[auto_1fr]">
      <Panel
        titulo="Neumáticos"
        icono={CircleDot}
        accion={
          puede('vehiculos.editar') &&
          d.vehiculo.familia !== 'moto' && (
            <button className="btn-ghost h-10 w-10 px-0" onClick={() => setEsquema(true)} aria-label="Configurar ejes" title="Configurar ejes">
              <Settings2 className="h-5 w-5" />
            </button>
          )
        }
      >
        <DiagramaEjes esquema={d.vehiculo.esquema} posiciones={d.posiciones} onElegir={(p) => operar && setPos(p)} />
        <div className="mt-3 flex flex-wrap justify-center gap-3 text-xs text-slate-500">
          <span className="flex items-center gap-1">
            <span className="h-3 w-3 rounded border-2 border-emerald-500" /> OK
          </span>
          <span className="flex items-center gap-1">
            <span className="h-3 w-3 rounded border-2 border-amber-500" /> ≤ {d.profundidad.aviso} mm
          </span>
          <span className="flex items-center gap-1">
            <span className="h-3 w-3 rounded border-2 border-red-500" /> ≤ {d.profundidad.minima} mm (legal)
          </span>
        </div>
        {operar && <p className="mt-2 text-center text-xs text-slate-500">Tocá una posición para montar, medir, rotar o desmontar.</p>}
      </Panel>

      <div className="space-y-4">
        {alertas.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
            {alertas.length} neumático{alertas.length > 1 ? 's' : ''} con poco dibujo: {alertas.map((n) => `${n.posicion} (${numero(n.profundidad_actual)} mm)`).join(', ')}
          </div>
        )}
        {d.fuera_de_esquema.length > 0 && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            Montados en posiciones que ya no existen: {d.fuera_de_esquema.map((n) => `${n.codigo} (${n.posicion})`).join(', ')}
          </div>
        )}
        <Panel titulo="Montados" sinPadding>
          {montados.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No hay neumáticos registrados en este vehículo.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
              {montados
                .sort((a, b) => a.posicion.localeCompare(b.posicion))
                .map((n) => (
                  <li key={n.id} className="flex flex-wrap items-center gap-x-3 px-5 py-2.5">
                    <span className="w-14 font-mono text-xs text-slate-500">{n.posicion}</span>
                    <span className="font-medium">{n.codigo}</span>
                    <span className="text-slate-500">
                      {n.marca} {n.medida}
                    </span>
                    <span className="ml-auto tabular-nums">
                      {n.profundidad_actual != null ? `${numero(n.profundidad_actual)} mm` : '—'} · {km(n.km_totales)}
                    </span>
                    {n.alerta && <Badge tono={n.alerta === 'critica' ? 'red' : 'amber'}>{n.alerta === 'critica' ? 'Cambiar' : 'Bajo'}</Badge>}
                  </li>
                ))}
            </ul>
          )}
        </Panel>
        <Panel titulo="Últimos movimientos" sinPadding>
          {d.movimientos.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">Sin movimientos.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
              {d.movimientos.map((m) => (
                <li key={m.id} className="px-5 py-2.5">
                  <span className="font-medium">{MOVIMIENTOS[m.tipo]}</span> · {m.codigo}
                  {m.posicion_origen && ` desde ${m.posicion_origen}`}
                  {m.posicion_destino && ` a ${m.posicion_destino}`}
                  {m.profundidad != null && ` · ${numero(m.profundidad)} mm`}
                  <span className="block text-xs text-slate-500">
                    {fecha(m.fecha)}
                    {m.km != null && ` · ${km(m.km)}`}
                    {m.usuario_nombre && ` · ${m.usuario_nombre}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {pos && (
        <ModalPosicion
          vehiculoId={vehiculoId}
          ordenId={ordenId}
          pos={pos}
          n={d.posiciones[pos.codigo]}
          esquema={d.vehiculo.esquema}
          posiciones={d.posiciones}
          kmActual={kmActual ?? d.vehiculo.km_actual}
          onCerrar={() => setPos(null)}
          onCambio={cargar}
        />
      )}
      {esquema && (
        <ModalEsquema
          vehiculoId={vehiculoId}
          esquema={d.vehiculo.esquema}
          onCerrar={() => setEsquema(false)}
          onGuardado={(x) => {
            setD(x);
            setEsquema(false);
          }}
        />
      )}
    </div>
  );
}
