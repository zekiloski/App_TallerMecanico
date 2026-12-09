import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Wrench, FileCheck2, Gauge, ListChecks, MessageCircle, Send, Plus, Pencil, Trash2, Save, CheckCircle2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useConfirm } from '../../context/ConfirmContext';
import { useCatalogos } from '../../context/CatalogosContext';
import { Badge, PageHeader, Paginacion, PantallaCarga, Spinner, Vacio } from '../../components/ui';
import { Buscador, Tabs } from '../../components/ui/extra';
import ModalAviso from '../../components/avisos/ModalAviso';
import { ESTADO_MANT, textoRestante, textoProximo } from '../../components/mantenimiento/PanelMantenimiento';
import { ICONOS_FAMILIA } from '../../config/nav';
import { cx, fecha, horas, km, relativo } from '../../lib/format';
import PlanForm from './PlanForm';

function Filtros({ f, setF, estados, children }) {
  const { catalogos } = useCatalogos();
  return (
    <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
      <Buscador valor={f.q} onCambiar={(q) => setF({ ...f, q, page: 1 })} placeholder="Patente, cliente, marca…" className="sm:max-w-xs sm:flex-1" />
      <select className="input sm:w-44" value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value, page: 1 })} aria-label="Estado">
        {Object.entries(estados).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
      <select className="input sm:w-44" value={f.familia} onChange={(e) => setF({ ...f, familia: e.target.value, page: 1 })} aria-label="Familia">
        <option value="">Todas las familias</option>
        {catalogos?.familias.map((fa) => (
          <option key={fa.codigo} value={fa.codigo}>
            {fa.nombre}
          </option>
        ))}
      </select>
      {children}
    </div>
  );
}

function BotonMasivo({ tipo, onListo }) {
  const toast = useToast();
  const confirmar = useConfirm();
  const { catalogos } = useCatalogos();
  const [enviando, setEnviando] = useState(false);
  if (!catalogos?.smtp) return null;
  const enviar = async () => {
    const ok = await confirmar({
      titulo: 'Enviar avisos por email',
      texto: 'Se manda un email a cada cliente con alertas que tenga email cargado y no haya sido avisado en los últimos días.',
      boton: 'Enviar',
    });
    if (!ok) return;
    setEnviando(true);
    try {
      const r = await api.post('/notificaciones/masivos', { tipo });
      toast.ok(`Enviados: ${r.enviados}${r.errores ? ` · con error: ${r.errores}` : ''}${r.sin_email ? ` · sin email: ${r.sin_email}` : ''}`);
      onListo();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setEnviando(false);
    }
  };
  return (
    <button className="btn-secondary sm:ml-auto" onClick={enviar} disabled={enviando}>
      {enviando ? <Spinner className="h-4 w-4" /> : <Send className="h-4 w-4" />} Avisar a todos por email
    </button>
  );
}

// ================================================================ vencimientos
function Vencimientos() {
  const { puede } = useAuth();
  const [f, setF] = useState({ q: '', estado: 'alertas', familia: '', page: 1 });
  const [r, setR] = useState(null);
  const [aviso, setAviso] = useState(null);

  const cargar = useCallback(() => {
    api.get('/mantenimiento/vencimientos', f).then(setR).catch(() => setR({ data: [], total: 0 }));
  }, [f]);
  useEffect(cargar, [cargar]);

  return (
    <>
      <Filtros f={f} setF={setF} estados={{ alertas: 'Vencidos y próximos', vencido: 'Solo vencidos', proximo: 'Solo próximos', sin_datos: 'Sin datos (falta lectura)' }}>
        {puede('mantenimiento.editar') && <BotonMasivo tipo="mantenimiento" onListo={cargar} />}
      </Filtros>
      {!r ? (
        <PantallaCarga />
      ) : r.data.length === 0 ? (
        <div className="card">
          <Vacio icono={CheckCircle2} titulo="Nada pendiente" texto="No hay vehículos con mantenimiento en este estado." />
        </div>
      ) : (
        <div className="space-y-3">
          {r.data.map((v) => {
            const Icono = ICONOS_FAMILIA[v.familia] || Wrench;
            return (
              <div key={v.id} className="card p-4">
                <div className="flex flex-wrap items-start gap-3">
                  <Icono className="mt-0.5 h-6 w-6 shrink-0 text-slate-400" />
                  <div className="min-w-0 flex-1">
                    <Link to={`/vehiculos/${v.id}`} className="font-semibold hover:text-brand-600">
                      {v.dominio || 'Sin patente'} · {v.marca} {v.modelo}
                    </Link>
                    <p className="text-sm text-slate-500">
                      {v.cliente} · {km(v.km_actual)}
                      {v.horas_actual != null && ` · ${horas(v.horas_actual)}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {v.vencidas > 0 && <Badge tono="red">{v.vencidas} vencida{v.vencidas > 1 ? 's' : ''}</Badge>}
                    {v.proximas > 0 && <Badge tono="amber">{v.proximas} próxima{v.proximas > 1 ? 's' : ''}</Badge>}
                    {f.estado !== 'sin_datos' && (
                      <button className="btn-secondary h-10" onClick={() => setAviso(v.id)}>
                        <MessageCircle className="h-4 w-4" /> Avisar
                      </button>
                    )}
                  </div>
                </div>
                <ul className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-sm dark:border-slate-800">
                  {v.tareas.map((t) => (
                    <li key={t.tarea_id} className="flex flex-wrap items-center gap-x-2">
                      <span className={cx('h-2 w-2 rounded-full', t.estado === 'vencido' ? 'bg-red-500' : t.estado === 'proximo' ? 'bg-amber-500' : 'bg-slate-300')} />
                      <span className="font-medium">{t.descripcion}</span>
                      <span className="text-slate-500">
                        {t.estado === 'sin_datos' ? 'cargá una lectura de km/horas' : `${textoProximo(t)} · ${textoRestante(t.restante)}`}
                      </span>
                    </li>
                  ))}
                </ul>
                {v.ultimo_aviso && <p className="mt-2 text-xs text-slate-500">Último aviso: {relativo(v.ultimo_aviso)}</p>}
              </div>
            );
          })}
          <div className="card">
            <Paginacion {...r} onCambiar={(page) => setF({ ...f, page })} />
          </div>
        </div>
      )}
      {aviso && <ModalAviso tipo="mantenimiento" id={aviso} onCerrar={() => setAviso(null)} onEnviado={cargar} />}
    </>
  );
}

// ================================================================ documentación
function Documentos() {
  const { puede } = useAuth();
  const { catalogos } = useCatalogos();
  const [f, setF] = useState({ q: '', estado: 'alertas', familia: '', tipo: '', page: 1 });
  const [r, setR] = useState(null);
  const [aviso, setAviso] = useState(null);

  const cargar = useCallback(() => {
    api.get('/mantenimiento/documentos', f).then(setR).catch(() => setR({ data: [], total: 0 }));
  }, [f]);
  useEffect(cargar, [cargar]);

  return (
    <>
      <Filtros f={f} setF={setF} estados={{ alertas: 'Vencidos y por vencer', vencido: 'Vencidos', proximo: 'Por vencer' }}>
        <select className="input sm:w-48" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value, page: 1 })} aria-label="Tipo">
          <option value="">Toda la documentación</option>
          {catalogos?.tiposDocumentacion.map((t) => (
            <option key={t.codigo} value={t.codigo}>
              {t.nombre}
            </option>
          ))}
        </select>
        {puede('mantenimiento.editar') && <BotonMasivo tipo="documentos" onListo={cargar} />}
      </Filtros>
      {!r ? (
        <PantallaCarga />
      ) : r.data.length === 0 ? (
        <div className="card">
          <Vacio icono={FileCheck2} titulo="Todo en regla" texto="No hay documentación vencida ni por vencer con estos filtros." />
        </div>
      ) : (
        <div className="card overflow-hidden">
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {r.data.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {d.tipo} <Badge tono={d.estado === 'vencido' ? 'red' : 'amber'}>{d.estado === 'vencido' ? `Vencido hace ${-d.dias} días` : d.dias === 0 ? 'Vence hoy' : `Vence en ${d.dias} días`}</Badge>
                  </p>
                  <p className="text-sm text-slate-500">
                    <Link to={`/vehiculos/${d.vehiculo_id}`} className="hover:text-brand-600">
                      {d.dominio || 'Sin patente'} · {d.marca} {d.modelo}
                    </Link>{' '}
                    · {d.cliente} · vence {fecha(d.fecha_vencimiento)}
                    {d.ultimo_aviso && ` · avisado ${relativo(d.ultimo_aviso)}`}
                  </p>
                </div>
                <button className="btn-secondary h-10" onClick={() => setAviso(d.vehiculo_id)}>
                  <MessageCircle className="h-4 w-4" /> Avisar
                </button>
              </li>
            ))}
          </ul>
          <Paginacion {...r} onCambiar={(page) => setF({ ...f, page })} />
        </div>
      )}
      {aviso && <ModalAviso tipo="documentos" id={aviso} onCerrar={() => setAviso(null)} onEnviado={cargar} />}
    </>
  );
}

// ================================================================ carga rápida de lecturas
function Lecturas() {
  const toast = useToast();
  const { familiaPorCodigo } = useCatalogos();
  const [f, setF] = useState({ q: '', page: 1, pageSize: 25 });
  const [r, setR] = useState(null);
  const [valores, setValores] = useState({});
  const [estado, setEstado] = useState({});

  useEffect(() => {
    api.get('/vehiculos', f).then(setR).catch(() => setR({ data: [], total: 0 }));
  }, [f]);

  const set = (id, campo, valor) => setValores((x) => ({ ...x, [id]: { ...x[id], [campo]: valor } }));

  const guardar = async (v) => {
    const val = valores[v.id] || {};
    if (!val.km && !val.horas) return;
    setEstado((s) => ({ ...s, [v.id]: 'guardando' }));
    try {
      const nuevo = await api.post(`/vehiculos/${v.id}/lecturas`, { km: val.km || null, horas: val.horas || null });
      setR((x) => ({ ...x, data: x.data.map((y) => (y.id === v.id ? { ...y, km_actual: nuevo.km_actual, horas_actual: nuevo.horas_actual } : y)) }));
      setValores((x) => ({ ...x, [v.id]: {} }));
      setEstado((s) => ({ ...s, [v.id]: 'ok' }));
    } catch (e) {
      setEstado((s) => ({ ...s, [v.id]: null }));
      toast.error(`${v.dominio || v.modelo}: ${Object.values(e.campos)[0] || e.message}`);
    }
  };

  const guardarTodo = async () => {
    for (const v of r.data) if (valores[v.id]?.km || valores[v.id]?.horas) await guardar(v);
  };
  const pendientes = r ? r.data.filter((v) => valores[v.id]?.km || valores[v.id]?.horas).length : 0;

  return (
    <>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <Buscador valor={f.q} onCambiar={(q) => setF({ ...f, q, page: 1 })} placeholder="Patente o cliente (ej: el nombre de la flota)" className="sm:max-w-md sm:flex-1" />
        <button className="btn-primary sm:ml-auto" onClick={guardarTodo} disabled={!pendientes}>
          <Save className="h-4 w-4" /> Guardar {pendientes || ''} lectura{pendientes === 1 ? '' : 's'}
        </button>
      </div>
      <p className="mb-3 text-sm text-slate-500">Cargá el odómetro u horas de motor de varios vehículos de una vez (por ejemplo, al recorrer la flota). Con cada lectura se recalculan los próximos services.</p>
      {!r ? (
        <PantallaCarga />
      ) : (
        <div className="card overflow-hidden">
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {r.data.map((v) => {
              const fam = familiaPorCodigo[v.familia];
              return (
                <li key={v.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-[180px] flex-1">
                    <p className="font-medium">
                      {v.dominio || 'Sin patente'} · {v.marca} {v.modelo}
                    </p>
                    <p className="text-xs text-slate-500">
                      {v.cliente} · última: {km(v.km_actual)}
                      {v.horas_actual != null && ` · ${horas(v.horas_actual)}`}
                    </p>
                  </div>
                  {fam?.usa_km !== false && (
                    <input
                      className="input w-32 text-right"
                      type="number"
                      inputMode="numeric"
                      min="0"
                      placeholder="Km"
                      aria-label={`Km de ${v.dominio}`}
                      value={valores[v.id]?.km || ''}
                      onChange={(e) => set(v.id, 'km', e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && guardar(v)}
                    />
                  )}
                  {!!fam?.usa_horas && (
                    <input
                      className="input w-28 text-right"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.1"
                      placeholder="Horas"
                      aria-label={`Horas de ${v.dominio}`}
                      value={valores[v.id]?.horas || ''}
                      onChange={(e) => set(v.id, 'horas', e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && guardar(v)}
                    />
                  )}
                  <span className="flex w-6 justify-center">
                    {estado[v.id] === 'guardando' && <Spinner className="h-4 w-4" />}
                    {estado[v.id] === 'ok' && <CheckCircle2 className="h-5 w-5 text-emerald-600" />}
                  </span>
                </li>
              );
            })}
          </ul>
          <Paginacion {...r} onCambiar={(page) => setF({ ...f, page })} />
        </div>
      )}
    </>
  );
}

// ================================================================ planes
function cadaTexto(t) {
  const p = [];
  if (t.cada_km) p.push(km(t.cada_km));
  if (t.cada_horas) p.push(horas(t.cada_horas));
  if (t.cada_meses) p.push(`${t.cada_meses} meses`);
  return p.join(' / ');
}

function Planes() {
  const { puede } = useAuth();
  const toast = useToast();
  const confirmar = useConfirm();
  const [planes, setPlanes] = useState(null);
  const [editando, setEditando] = useState(null);

  const cargar = useCallback(() => api.get('/mantenimiento/planes').then(setPlanes).catch(() => setPlanes([])), []);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const eliminar = async (p) => {
    const ok = await confirmar({ titulo: 'Eliminar plan', texto: `Se borra "${p.nombre}" y el seguimiento de sus tareas en todos los vehículos.`, boton: 'Eliminar', peligro: true });
    if (!ok) return;
    try {
      await api.del(`/mantenimiento/planes/${p.id}`);
      toast.ok('Plan eliminado');
      cargar();
    } catch (e) {
      toast.error(e.message);
    }
  };

  if (!planes) return <PantallaCarga />;
  const editar = puede('mantenimiento.editar');

  return (
    <>
      {editar && (
        <div className="mb-4 flex justify-end">
          <button className="btn-primary" onClick={() => setEditando({})}>
            <Plus className="h-4 w-4" /> Nuevo plan
          </button>
        </div>
      )}
      {planes.length === 0 ? (
        <div className="card">
          <Vacio icono={ListChecks} titulo="Sin planes" texto="Creá planes por familia, marca o modelo. Corré «npm run seed» para cargar los planes de ejemplo." />
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {planes.map((p) => {
            const Icono = ICONOS_FAMILIA[p.familia_codigo] || Wrench;
            return (
              <div key={p.id} className={cx('card p-4', !p.activo && 'opacity-60')}>
                <div className="flex items-start gap-3">
                  <Icono className="mt-0.5 h-6 w-6 shrink-0 text-brand-600" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{p.nombre}</p>
                    <p className="text-sm text-slate-500">
                      {p.familia}
                      {p.marca && ` · ${p.marca}`}
                      {p.modelo && ` ${p.modelo}`}
                      {' · '}
                      {p.automatico ? 'se aplica solo' : `asignación manual (${p.vehiculos_asignados} vehículos)`}
                      {!p.activo && ' · inactivo'}
                    </p>
                  </div>
                  {editar && (
                    <div className="flex">
                      <button className="btn-ghost h-10 w-10 px-0" onClick={() => setEditando(p)} aria-label="Editar">
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button className="btn-ghost h-10 w-10 px-0 text-red-600" onClick={() => eliminar(p)} aria-label="Eliminar">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
                <ul className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-sm dark:border-slate-800">
                  {p.tareas.map((t) => (
                    <li key={t.id} className="flex justify-between gap-3">
                      <span>{t.descripcion}</span>
                      <span className="shrink-0 text-slate-500">{cadaTexto(t)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
      {editando && (
        <PlanForm
          plan={editando.id ? editando : null}
          onCerrar={() => setEditando(null)}
          onGuardado={() => {
            setEditando(null);
            cargar();
          }}
        />
      )}
    </>
  );
}

const TABS = [
  { id: 'vencimientos', label: 'Services', icono: Wrench },
  { id: 'documentos', label: 'Documentación', icono: FileCheck2 },
  { id: 'lecturas', label: 'Cargar km / horas', icono: Gauge },
  { id: 'planes', label: 'Planes', icono: ListChecks },
];

export default function Mantenimiento() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'vencimientos';
  const [resumen, setResumen] = useState(null);

  useEffect(() => {
    api.get('/mantenimiento/resumen').then(setResumen).catch(() => {});
  }, []);

  const tabs = TABS.map((t) =>
    t.id === 'vencimientos' ? { ...t, badge: resumen?.mantenimientoVencido || null } : t.id === 'documentos' ? { ...t, badge: resumen?.documentosVencidos || null } : t
  );

  return (
    <div>
      <PageHeader titulo="Mantenimiento preventivo" subtitulo="Services por km, horas o fecha y vencimientos de documentación de toda la cartera" />
      {resumen && (
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ['Services vencidos', resumen.mantenimientoVencido, 'text-red-600', 'vencimientos'],
            ['Services próximos', resumen.mantenimientoProximo, 'text-amber-600', 'vencimientos'],
            ['Documentos vencidos', resumen.documentosVencidos, 'text-red-600', 'documentos'],
            ['Documentos por vencer', resumen.documentosProximos, 'text-amber-600', 'documentos'],
          ].map(([l, n, color, t]) => (
            <button key={l} className="card p-4 text-left transition hover:shadow-md" onClick={() => setParams({ tab: t })}>
              <p className="text-xs text-slate-500">{l}</p>
              <p className={cx('mt-1 text-2xl font-bold tabular-nums', n ? color : 'text-slate-400')}>{n}</p>
              <p className="text-xs text-slate-500">{t === 'documentos' ? 'documentos' : 'vehículos'}</p>
            </button>
          ))}
        </div>
      )}
      <Tabs tabs={tabs} activa={tab} onCambiar={(t) => setParams({ tab: t })} />
      {tab === 'vencimientos' && <Vencimientos />}
      {tab === 'documentos' && <Documentos />}
      {tab === 'lecturas' && <Lecturas />}
      {tab === 'planes' && <Planes />}
    </div>
  );
}
