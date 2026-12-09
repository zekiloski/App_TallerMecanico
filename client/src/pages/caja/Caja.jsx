import { useCallback, useEffect, useState } from 'react';
import { Link, Route, Routes, useParams, useSearchParams } from 'react-router-dom';
import {
  Wallet,
  Receipt,
  BookOpen,
  ShieldAlert,
  FileText,
  History,
  Lock,
  Unlock,
  Plus,
  Minus,
  FileDown,
  Ban,
  Trash2,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useConfirm } from '../../context/ConfirmContext';
import { Badge, Campo, Modal, PageHeader, Paginacion, PantallaCarga, Spinner, Vacio } from '../../components/ui';
import { Buscador, Panel, Tabs, Volver } from '../../components/ui/extra';
import ModalCobro, { MEDIOS } from '../../components/caja/ModalCobro';
import ModalTexto from '../../components/caja/ModalTexto';
import { ESTADOS_SINIESTRO } from '../../lib/etiquetas';
import { cx, dinero, fecha } from '../../lib/format';

const hoyAr = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' });
const nombreMedio = (m) => MEDIOS[m]?.nombre || m;

function Kpi({ label, valor, tono }) {
  return (
    <div className="card p-4">
      <p className="text-sm text-slate-500">{label}</p>
      <p className={cx('mt-1 text-2xl font-bold tabular-nums', tono)}>{valor}</p>
    </div>
  );
}

// ================================================================ caja del día
function CajaDelDia() {
  const { puede } = useAuth();
  const toast = useToast();
  const [caja, setCaja] = useState(undefined);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [enviando, setEnviando] = useState(false);
  const operar = puede('caja.operar');

  const cargar = useCallback(() => api.get('/caja/actual').then(setCaja).catch((e) => toast.error(e.message)), [toast]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const enviar = async (url, body, msg) => {
    setEnviando(true);
    try {
      const c = await api.post(url, body);
      setCaja(c.estado === 'cerrada' ? null : c);
      toast.ok(msg);
      setModal(null);
      setForm({});
    } catch (e) {
      toast.error(e.message);
    } finally {
      setEnviando(false);
    }
  };

  if (caja === undefined) return <PantallaCarga />;

  if (!caja) {
    return (
      <div className="card">
        <Vacio
          icono={Lock}
          titulo="La caja está cerrada"
          texto="Abrila al empezar el día con el efectivo que hay en el cajón. Los cobros a cuenta corriente se pueden registrar igual."
          accion={
            operar && (
              <button className="btn-primary" onClick={() => setModal('abrir')}>
                <Unlock className="h-4 w-4" /> Abrir caja
              </button>
            )
          }
        />
        {modal === 'abrir' && (
          <Modal
            abierto
            onCerrar={() => setModal(null)}
            titulo="Abrir caja"
            pie={
              <button className="btn-primary" disabled={enviando} onClick={() => enviar('/caja/abrir', { monto_apertura: form.monto || 0, notas: form.notas }, 'Caja abierta')}>
                {enviando && <Spinner className="h-4 w-4" />} Abrir
              </button>
            }
          >
            <div className="space-y-3">
              <Campo label="Efectivo inicial" type="number" inputMode="decimal" min="0" value={form.monto || ''} onChange={(e) => setForm({ ...form, monto: e.target.value })} autoFocus />
              <Campo label="Notas" value={form.notas || ''} onChange={(e) => setForm({ ...form, notas: e.target.value })} />
            </div>
          </Modal>
        )}
      </div>
    );
  }

  const r = caja.resumen;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tono="emerald">Abierta</Badge>
        <span className="text-sm text-slate-500">
          {fecha(caja.fecha)} · abrió {caja.abierta_por_nombre} con {dinero(caja.monto_apertura)}
        </span>
        {operar && (
          <div className="ml-auto flex flex-wrap gap-2">
            <button className="btn-secondary" onClick={() => setModal('ingreso')}>
              <Plus className="h-4 w-4" /> Ingreso
            </button>
            <button className="btn-secondary" onClick={() => setModal('egreso')}>
              <Minus className="h-4 w-4" /> Egreso
            </button>
            <button className="btn-primary" onClick={() => setModal('cerrar')}>
              <Lock className="h-4 w-4" /> Cerrar caja
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Cobrado hoy" valor={dinero(r.total_cobrado)} />
        <Kpi label="Efectivo en caja" valor={dinero(r.efectivo_esperado)} tono="text-emerald-700 dark:text-emerald-400" />
        <Kpi label="Otros ingresos" valor={dinero(r.ingresos)} />
        <Kpi label="Egresos" valor={dinero(r.egresos)} tono="text-red-600 dark:text-red-400" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel titulo="Por medio de pago" icono={Wallet}>
          {Object.keys(r.por_medio).length === 0 ? (
            <p className="text-sm text-slate-500">Todavía no hay cobros.</p>
          ) : (
            <dl className="space-y-2">
              {Object.entries(r.por_medio).map(([m, v]) => (
                <div key={m} className="flex justify-between gap-3 text-sm">
                  <dt className="text-slate-600 dark:text-slate-300">{nombreMedio(m)}</dt>
                  <dd className="font-semibold tabular-nums">{dinero(v)}</dd>
                </div>
              ))}
            </dl>
          )}
        </Panel>
        <Panel titulo="Movimientos del día" className="lg:col-span-2" sinPadding>
          <ListaMovimientos caja={caja} />
        </Panel>
      </div>

      {(modal === 'ingreso' || modal === 'egreso') && (
        <Modal
          abierto
          onCerrar={() => setModal(null)}
          titulo={modal === 'ingreso' ? 'Otro ingreso' : 'Egreso de caja'}
          pie={
            <button className="btn-primary" disabled={enviando} onClick={() => enviar('/caja/movimientos', { tipo: modal, concepto: form.concepto, monto: form.monto, medio: form.medio || 'efectivo' }, 'Movimiento registrado')}>
              {enviando && <Spinner className="h-4 w-4" />} Guardar
            </button>
          }
        >
          <div className="space-y-3">
            <Campo label="Concepto" placeholder={modal === 'egreso' ? 'Compra de insumos, adelanto, retiro…' : 'Aporte, cambio…'} value={form.concepto || ''} onChange={(e) => setForm({ ...form, concepto: e.target.value })} autoFocus />
            <Campo label="Monto" type="number" inputMode="decimal" min="0" value={form.monto || ''} onChange={(e) => setForm({ ...form, monto: e.target.value })} />
            <Campo label="Medio" as="select" value={form.medio || 'efectivo'} onChange={(e) => setForm({ ...form, medio: e.target.value })}>
              {Object.entries(MEDIOS)
                .filter(([k]) => k !== 'cuenta_corriente')
                .map(([k, m]) => (
                  <option key={k} value={k}>
                    {m.nombre}
                  </option>
                ))}
            </Campo>
          </div>
        </Modal>
      )}

      {modal === 'cerrar' && (
        <Modal
          abierto
          onCerrar={() => setModal(null)}
          titulo="Cierre de caja"
          pie={
            <button className="btn-primary" disabled={enviando || form.declarado === undefined || form.declarado === ''} onClick={() => enviar('/caja/cerrar', { monto_declarado: form.declarado, notas: form.notas }, 'Caja cerrada')}>
              {enviando && <Spinner className="h-4 w-4" />} Cerrar caja
            </button>
          }
        >
          <div className="space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Según el sistema tiene que haber <strong>{dinero(r.efectivo_esperado)}</strong> en efectivo. Contá el cajón e ingresá lo que hay.
            </p>
            <Campo label="Efectivo contado" type="number" inputMode="decimal" min="0" value={form.declarado ?? ''} onChange={(e) => setForm({ ...form, declarado: e.target.value })} autoFocus />
            {form.declarado !== undefined && form.declarado !== '' && (
              <p className={cx('text-sm font-semibold', Math.abs(form.declarado - r.efectivo_esperado) < 0.01 ? 'text-emerald-600' : 'text-red-600')}>
                Diferencia: {dinero(Number(form.declarado) - r.efectivo_esperado)}
              </p>
            )}
            <Campo label="Notas" as="textarea" value={form.notas || ''} onChange={(e) => setForm({ ...form, notas: e.target.value })} />
          </div>
        </Modal>
      )}
    </div>
  );
}

function ListaMovimientos({ caja }) {
  const filas = [
    ...caja.cobros.map((c) => ({ ...c, _tipo: 'cobro', _f: c.fecha })),
    ...caja.movimientos.map((m) => ({ ...m, _tipo: m.tipo, _f: m.created_at || m.fecha })),
  ].sort((a, b) => new Date(b._f) - new Date(a._f));
  if (!filas.length) return <p className="p-5 text-sm text-slate-500">Sin movimientos.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="table-base">
        <tbody>
          {filas.map((f) => (
            <tr key={`${f._tipo}-${f.id}`} className={f.anulado ? 'opacity-50' : ''}>
              <td className="text-slate-500">{new Date(f._f).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</td>
              <td>
                {f._tipo === 'cobro' ? (
                  <>
                    Recibo {f.numero} · {f.cliente}
                    {f.orden_numero && <span className="text-slate-500"> · OT #{f.orden_numero}</span>}
                    {f.anulado ? <Badge tono="red" className="ml-2">Anulado</Badge> : null}
                  </>
                ) : (
                  f.concepto
                )}
              </td>
              <td>{nombreMedio(f.medio)}</td>
              <td className={cx('text-right font-semibold tabular-nums', f._tipo === 'egreso' && 'text-red-600')}>
                {f._tipo === 'egreso' ? '−' : ''}
                {dinero(f.monto)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ================================================================ cobros
function Cobros() {
  const { puede } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ q: '', desde: '', hasta: '', medio: '', page: 1 });
  const [r, setR] = useState(null);
  const [anular, setAnular] = useState(null);

  const cargar = useCallback(() => api.get('/caja/cobros', { ...f, incluir_anulados: 1 }).then(setR).catch((e) => toast.error(e.message)), [f, toast]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  // Agrupa por N° de recibo
  const recibos = [];
  for (const c of r?.data || []) {
    const ult = recibos.at(-1);
    if (ult && ult.numero === c.numero) ult.pagos.push(c);
    else recibos.push({ ...c, pagos: [c] });
  }

  return (
    <>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <Buscador valor={f.q} onCambiar={(q) => setF({ ...f, q, page: 1 })} placeholder="Cliente, patente, N° recibo…" className="sm:max-w-xs sm:flex-1" />
        <input type="date" className="input sm:w-40" value={f.desde} onChange={(e) => setF({ ...f, desde: e.target.value, page: 1 })} aria-label="Desde" />
        <input type="date" className="input sm:w-40" value={f.hasta} onChange={(e) => setF({ ...f, hasta: e.target.value, page: 1 })} aria-label="Hasta" />
        <select className="input sm:w-44" value={f.medio} onChange={(e) => setF({ ...f, medio: e.target.value, page: 1 })} aria-label="Medio">
          <option value="">Todos los medios</option>
          {Object.entries(MEDIOS).map(([k, m]) => (
            <option key={k} value={k}>
              {m.nombre}
            </option>
          ))}
        </select>
      </div>
      {!r ? (
        <PantallaCarga />
      ) : recibos.length === 0 ? (
        <div className="card">
          <Vacio icono={Receipt} titulo="Sin cobros" texto="Los cobros se registran desde la orden de trabajo (pestaña Cobros) o desde la cuenta corriente del cliente." />
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Recibo</th>
                <th>Fecha</th>
                <th>Cliente</th>
                <th>Medios</th>
                <th className="text-right">Total</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {recibos.map((c) => (
                <tr key={c.numero} className={c.anulado ? 'opacity-60' : ''}>
                  <td className="font-semibold">
                    N° {c.numero}
                    {c.anulado ? <Badge tono="red" className="ml-2">Anulado</Badge> : null}
                  </td>
                  <td>{fecha(c.fecha, true)}</td>
                  <td>
                    {c.cliente}
                    {c.orden_numero && (
                      <Link to={`/ordenes/${c.orden_id}`} className="ml-1 text-brand-600 hover:underline">
                        OT #{c.orden_numero}
                      </Link>
                    )}
                    {c.pagador === 'aseguradora' && <Badge tono="violet" className="ml-2">Aseguradora</Badge>}
                  </td>
                  <td className="text-sm">{c.pagos.map((p) => nombreMedio(p.medio) + (p.cuotas > 1 ? ` (${p.cuotas} cuotas)` : '')).join(' + ')}</td>
                  <td className="text-right font-semibold tabular-nums">{dinero(c.pagos.reduce((s, p) => s + Number(p.monto), 0))}</td>
                  <td className="whitespace-nowrap text-right">
                    <a className="btn-ghost h-10 px-2" href={`/api/caja/recibos/${c.numero}/pdf`} target="_blank" rel="noreferrer" title="Recibo PDF">
                      <FileDown className="h-4 w-4" />
                    </a>
                    {puede('caja.operar') && !c.anulado && (
                      <button className="btn-ghost h-10 px-2 text-red-600" onClick={() => setAnular(c.numero)} title="Anular">
                        <Ban className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="p-3">
            <Paginacion page={r.page} pages={r.pages} total={r.total} onCambiar={(page) => setF({ ...f, page })} />
          </div>
        </div>
      )}
      {anular && (
        <ModalTexto
          titulo={`Anular recibo N° ${anular}`}
          label="Motivo"
          boton="Anular recibo"
          peligro
          onCerrar={() => setAnular(null)}
          onAceptar={async (motivo) => {
            try {
              await api.post(`/caja/recibos/${anular}/anular`, { motivo });
              toast.ok('Recibo anulado');
              setAnular(null);
              cargar();
            } catch (e) {
              toast.error(e.message);
            }
          }}
        />
      )}
    </>
  );
}

// ================================================================ cuentas corrientes
function CuentasCorrientes() {
  const toast = useToast();
  const [f, setF] = useState({ q: '', solo_deudores: 1, solo_vencidos: '', page: 1 });
  const [r, setR] = useState(null);
  useEffect(() => {
    api.get('/caja/cc', f).then(setR).catch((e) => toast.error(e.message));
  }, [f, toast]);

  return (
    <>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <Buscador valor={f.q} onCambiar={(q) => setF({ ...f, q, page: 1 })} placeholder="Buscar cliente…" className="sm:max-w-xs sm:flex-1" />
        <select
          className="input sm:w-52"
          value={f.solo_vencidos ? 'vencidos' : f.solo_deudores ? 'deudores' : 'todos'}
          onChange={(e) => setF({ ...f, solo_deudores: e.target.value === 'deudores' ? 1 : '', solo_vencidos: e.target.value === 'vencidos' ? 1 : '', page: 1 })}
          aria-label="Filtro"
        >
          <option value="deudores">Con saldo deudor</option>
          <option value="vencidos">Con deuda vencida</option>
          <option value="todos">Todas las cuentas</option>
        </select>
      </div>
      {r && (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:max-w-md">
          <Kpi label="Total a cobrar" valor={dinero(r.totales.saldo)} />
          <Kpi label="Vencido" valor={dinero(r.totales.vencido)} tono={r.totales.vencido > 0 ? 'text-red-600 dark:text-red-400' : ''} />
        </div>
      )}
      {!r ? (
        <PantallaCarga />
      ) : r.data.length === 0 ? (
        <div className="card">
          <Vacio icono={BookOpen} titulo="Sin cuentas con saldo" texto="Las cuentas corrientes se generan al cobrar una orden con el medio “Cuenta corriente”." />
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Cliente</th>
                <th className="text-right">Saldo</th>
                <th className="text-right">Vencido</th>
                <th>Próximo vencimiento</th>
                <th className="text-right">Límite</th>
              </tr>
            </thead>
            <tbody>
              {r.data.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link to={`/caja/cc/${c.id}`} className="font-semibold hover:text-brand-600">
                      {c.nombre}
                    </Link>
                    {c.tipo === 'empresa' && <Badge className="ml-2">Flota</Badge>}
                  </td>
                  <td className="text-right font-semibold tabular-nums">{dinero(c.saldo)}</td>
                  <td className={cx('text-right tabular-nums', c.vencido > 0 && 'font-semibold text-red-600')}>{c.vencido > 0 ? dinero(c.vencido) : '—'}</td>
                  <td>{fecha(c.proximo_vencimiento)}</td>
                  <td className="text-right tabular-nums text-slate-500">{Number(c.limite_credito) > 0 ? dinero(c.limite_credito) : 'Sin límite'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="p-3">
            <Paginacion page={r.page} pages={r.pages} total={r.total} onCambiar={(page) => setF({ ...f, page })} />
          </div>
        </div>
      )}
    </>
  );
}

function CuentaCorrienteDetalle() {
  const { id } = useParams();
  const { puede } = useAuth();
  const toast = useToast();
  const confirmar = useConfirm();
  const [d, setD] = useState(null);
  const [mes, setMes] = useState(hoyAr().slice(0, 7));
  const [modal, setModal] = useState(null);
  const [aj, setAj] = useState({ tipo: 'debito', concepto: '', monto: '', fecha_vencimiento: '' });
  const [enviando, setEnviando] = useState(false);

  const cargar = useCallback(() => api.get(`/caja/cc/${id}`).then(setD).catch((e) => toast.error(e.message)), [id, toast]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  if (!d) return <PantallaCarga />;
  const operar = puede('caja.operar');

  const guardarAjuste = async () => {
    setEnviando(true);
    try {
      await api.post(`/caja/cc/${id}/ajustes`, aj);
      toast.ok('Ajuste registrado');
      setModal(null);
      setAj({ tipo: 'debito', concepto: '', monto: '', fecha_vencimiento: '' });
      cargar();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setEnviando(false);
    }
  };

  const borrar = async (m) => {
    if (!(await confirmar({ titulo: 'Eliminar ajuste', texto: `¿Eliminar "${m.concepto}"?`, boton: 'Eliminar', peligro: true }))) return;
    try {
      await api.del(`/caja/cc/${id}/movimientos/${m.id}`);
      cargar();
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <div className="space-y-4">
      <Volver to="/caja?tab=cc">Cuentas corrientes</Volver>
      <PageHeader
        titulo={d.cliente.nombre}
        subtitulo={`Cuenta corriente · ${d.cliente.dias_cc ? `${d.cliente.dias_cc} días de crédito` : 'vence en el día'}${Number(d.cliente.limite_credito) > 0 ? ` · límite ${dinero(d.cliente.limite_credito)}` : ''}`}
        acciones={
          <div className="flex flex-wrap gap-2">
            {operar && (
              <>
                <button className="btn-secondary" onClick={() => setModal('ajuste')}>
                  <Plus className="h-4 w-4" /> Ajuste
                </button>
                <button className="btn-primary" onClick={() => setModal('pago')}>
                  <Wallet className="h-4 w-4" /> Registrar pago
                </button>
              </>
            )}
          </div>
        }
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Kpi label="Saldo" valor={dinero(d.saldo)} />
        <Kpi label="Vencido" valor={dinero(d.vencido)} tono={d.vencido > 0 ? 'text-red-600 dark:text-red-400' : ''} />
        <Kpi label="Próximo vencimiento" valor={fecha(d.proximo_vencimiento)} />
      </div>

      <Panel
        titulo="Resumen mensual (PDF)"
        icono={FileText}
        accion={
          <div className="flex items-center gap-2">
            <input type="month" className="input h-10 min-h-0 w-40" value={mes} onChange={(e) => setMes(e.target.value)} aria-label="Mes" />
            <a className="btn-secondary h-10 min-h-0" href={`/api/caja/cc/${id}/resumen?mes=${mes}`} target="_blank" rel="noreferrer">
              <FileDown className="h-4 w-4" /> Ver
            </a>
          </div>
        }
      >
        <p className="text-sm text-slate-500">Detalle de órdenes, pagos y saldo del mes, para enviar a la flota.</p>
      </Panel>

      <Panel titulo="Movimientos" sinPadding>
        {d.movimientos.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">Sin movimientos.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Concepto</th>
                  <th>Vence</th>
                  <th className="text-right">Debe</th>
                  <th className="text-right">Haber</th>
                  <th className="text-right">Saldo</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {d.movimientos.map((m) => (
                  <tr key={m.id}>
                    <td>{fecha(m.fecha)}</td>
                    <td>
                      {m.orden_id ? (
                        <Link to={`/ordenes/${m.orden_id}`} className="hover:text-brand-600">
                          {m.concepto}
                        </Link>
                      ) : (
                        m.concepto
                      )}
                      {m.dominio && <span className="text-slate-500"> · {m.dominio}</span>}
                      {m.centro_costo && <span className="text-slate-500"> · {m.centro_costo}</span>}
                    </td>
                    <td className={cx(m.tipo === 'debito' && m.fecha_vencimiento && m.fecha_vencimiento < hoyAr() && 'text-red-600')}>{m.tipo === 'debito' ? fecha(m.fecha_vencimiento) : ''}</td>
                    <td className="text-right tabular-nums">{m.tipo === 'debito' ? dinero(m.monto) : ''}</td>
                    <td className="text-right tabular-nums text-emerald-700 dark:text-emerald-400">{m.tipo === 'credito' ? dinero(m.monto) : ''}</td>
                    <td className="text-right font-semibold tabular-nums">{dinero(m.saldo)}</td>
                    <td className="text-right">
                      {operar && m.origen === 'ajuste' && (
                        <button className="btn-ghost h-9 px-2 text-red-600" onClick={() => borrar(m)} title="Eliminar ajuste">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {modal === 'pago' && (
        <ModalCobro
          cliente={d.cliente}
          saldo={d.saldo > 0 ? d.saldo : null}
          onCerrar={() => setModal(null)}
          onCobrado={() => {
            setModal(null);
            cargar();
          }}
        />
      )}
      {modal === 'ajuste' && (
        <Modal
          abierto
          onCerrar={() => setModal(null)}
          titulo="Ajuste de cuenta corriente"
          pie={
            <button className="btn-primary" disabled={enviando} onClick={guardarAjuste}>
              {enviando && <Spinner className="h-4 w-4" />} Guardar
            </button>
          }
        >
          <div className="space-y-3">
            <Campo label="Tipo" as="select" value={aj.tipo} onChange={(e) => setAj({ ...aj, tipo: e.target.value })}>
              <option value="debito">Nota de débito (suma deuda: intereses, cargos)</option>
              <option value="credito">Nota de crédito (resta deuda: bonificación, corrección)</option>
            </Campo>
            <Campo label="Concepto" value={aj.concepto} onChange={(e) => setAj({ ...aj, concepto: e.target.value })} />
            <Campo label="Monto" type="number" inputMode="decimal" min="0" value={aj.monto} onChange={(e) => setAj({ ...aj, monto: e.target.value })} />
            {aj.tipo === 'debito' && <Campo label="Vencimiento (opcional)" type="date" value={aj.fecha_vencimiento} onChange={(e) => setAj({ ...aj, fecha_vencimiento: e.target.value })} />}
          </div>
        </Modal>
      )}
    </div>
  );
}

// ================================================================ siniestros
function Siniestros() {
  const toast = useToast();
  const [f, setF] = useState({ q: '', estado: 'pendientes', page: 1 });
  const [r, setR] = useState(null);
  useEffect(() => {
    api.get('/caja/siniestros', f).then(setR).catch((e) => toast.error(e.message));
  }, [f, toast]);
  const TONO = { denunciado: 'amber', peritado: 'sky', aprobado: 'indigo', cobrado: 'emerald' };
  return (
    <>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <Buscador valor={f.q} onCambiar={(q) => setF({ ...f, q, page: 1 })} placeholder="Aseguradora, N° siniestro, patente…" className="sm:max-w-xs sm:flex-1" />
        <select className="input sm:w-44" value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value, page: 1 })} aria-label="Estado">
          <option value="pendientes">Sin cobrar</option>
          <option value="">Todos</option>
          {Object.entries(ESTADOS_SINIESTRO).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      {r && (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:max-w-md">
          <Kpi label="A cobrar a aseguradoras" valor={dinero(r.resumen.a_cobrar)} />
          <Kpi label="Siniestros abiertos" valor={r.resumen.abiertos} />
        </div>
      )}
      {!r ? (
        <PantallaCarga />
      ) : r.data.length === 0 ? (
        <div className="card">
          <Vacio icono={ShieldAlert} titulo="Sin siniestros" texto="Los siniestros se cargan en órdenes de tipo “Siniestro / aseguradora”." />
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Orden</th>
                <th>Aseguradora</th>
                <th>Estado</th>
                <th className="text-right">Aseguradora</th>
                <th className="text-right">Cliente</th>
              </tr>
            </thead>
            <tbody>
              {r.data.map((s) => (
                <tr key={s.id}>
                  <td>
                    <Link to={`/ordenes/${s.orden_id}?tab=cobros`} className="font-semibold hover:text-brand-600">
                      OT #{s.orden_numero}
                    </Link>
                    <p className="text-sm text-slate-500">
                      {s.dominio} · {s.cliente}
                    </p>
                  </td>
                  <td>
                    {s.aseguradora}
                    {s.nro_siniestro && <p className="text-sm text-slate-500">N° {s.nro_siniestro}</p>}
                  </td>
                  <td>
                    <Badge tono={TONO[s.estado]}>{ESTADOS_SINIESTRO[s.estado]}</Badge>
                  </td>
                  <td className="text-right tabular-nums">
                    {dinero(s.cobrado_aseguradora)} <span className="text-slate-400">/ {dinero(s.monto_aseguradora)}</span>
                  </td>
                  <td className="text-right tabular-nums">
                    {dinero(s.cobrado_cliente)} <span className="text-slate-400">/ {dinero(Math.max(0, Number(s.orden_total) - Number(s.monto_aseguradora)))}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="p-3">
            <Paginacion page={r.page} pages={r.pages} total={r.total} onCambiar={(page) => setF({ ...f, page })} />
          </div>
        </div>
      )}
    </>
  );
}

// ================================================================ comprobantes
function Comprobantes() {
  const { puede } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ q: '', page: 1 });
  const [r, setR] = useState(null);
  const [anular, setAnular] = useState(null);
  const cargar = useCallback(() => api.get('/caja/comprobantes', f).then(setR).catch((e) => toast.error(e.message)), [f, toast]);
  useEffect(() => {
    cargar();
  }, [cargar]);
  return (
    <>
      <div className="mb-4">
        <Buscador valor={f.q} onCambiar={(q) => setF({ ...f, q, page: 1 })} placeholder="Cliente o número…" className="sm:max-w-xs" />
      </div>
      {!r ? (
        <PantallaCarga />
      ) : r.data.length === 0 ? (
        <div className="card">
          <Vacio icono={FileText} titulo="Sin comprobantes" texto="Se emiten desde la pestaña Cobros de cada orden." />
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>Comprobante</th>
                <th>Fecha</th>
                <th>Cliente</th>
                <th className="text-right">Neto</th>
                <th className="text-right">IVA</th>
                <th className="text-right">Total</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {r.data.map((c) => (
                <tr key={c.id} className={c.estado === 'anulado' ? 'opacity-60' : ''}>
                  <td className="font-semibold">
                    {c.tipo} {String(c.punto_venta).padStart(4, '0')}-{String(c.numero).padStart(8, '0')}
                    {c.estado === 'anulado' && <Badge tono="red" className="ml-2">Anulado</Badge>}
                  </td>
                  <td>{fecha(c.fecha)}</td>
                  <td>
                    {c.cliente}
                    {c.orden_numero && (
                      <Link to={`/ordenes/${c.orden_id}`} className="ml-1 text-brand-600 hover:underline">
                        OT #{c.orden_numero}
                      </Link>
                    )}
                  </td>
                  <td className="text-right tabular-nums">{dinero(c.neto)}</td>
                  <td className="text-right tabular-nums">{dinero(c.iva)}</td>
                  <td className="text-right font-semibold tabular-nums">{dinero(c.total)}</td>
                  <td className="whitespace-nowrap text-right">
                    <a className="btn-ghost h-10 px-2" href={`/api/caja/comprobantes/${c.id}/pdf`} target="_blank" rel="noreferrer" title="PDF">
                      <FileDown className="h-4 w-4" />
                    </a>
                    {puede('caja.operar') && c.estado !== 'anulado' && (
                      <button className="btn-ghost h-10 px-2 text-red-600" onClick={() => setAnular(c)} title="Anular">
                        <Ban className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="p-3">
            <Paginacion page={r.page} pages={r.pages} total={r.total} onCambiar={(page) => setF({ ...f, page })} />
          </div>
        </div>
      )}
      {anular && (
        <ModalTexto
          titulo={`Anular comprobante N° ${anular.numero}`}
          label="Motivo"
          boton="Anular"
          peligro
          onCerrar={() => setAnular(null)}
          onAceptar={async (motivo) => {
            try {
              await api.post(`/caja/comprobantes/${anular.id}/anular`, { motivo });
              toast.ok('Comprobante anulado');
              setAnular(null);
              cargar();
            } catch (e) {
              toast.error(e.message);
            }
          }}
        />
      )}
    </>
  );
}

// ================================================================ historial de cajas
function Historial() {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [r, setR] = useState(null);
  useEffect(() => {
    api.get('/caja/historial', { page }).then(setR).catch((e) => toast.error(e.message));
  }, [page, toast]);
  if (!r) return <PantallaCarga />;
  if (!r.data.length)
    return (
      <div className="card">
        <Vacio icono={History} titulo="Sin cajas" texto="Acá aparece cada caja diaria con su cierre." />
      </div>
    );
  return (
    <div className="card overflow-x-auto">
      <table className="table-base">
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Estado</th>
            <th className="text-right">Cobrado</th>
            <th className="text-right">Efectivo sistema</th>
            <th className="text-right">Contado</th>
            <th className="text-right">Diferencia</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {r.data.map((c) => (
            <tr key={c.id}>
              <td>
                {fecha(c.fecha)}
                <p className="text-xs text-slate-500">
                  {c.abierta_por_nombre}
                  {c.cerrada_por_nombre && ` → ${c.cerrada_por_nombre}`}
                </p>
              </td>
              <td>{c.estado === 'abierta' ? <Badge tono="emerald">Abierta</Badge> : <Badge>Cerrada</Badge>}</td>
              <td className="text-right tabular-nums">{dinero(c.total_cobrado)}</td>
              <td className="text-right tabular-nums">{c.monto_sistema != null ? dinero(c.monto_sistema) : '—'}</td>
              <td className="text-right tabular-nums">{c.monto_declarado != null ? dinero(c.monto_declarado) : '—'}</td>
              <td className={cx('text-right font-semibold tabular-nums', Number(c.diferencia) < 0 ? 'text-red-600' : Number(c.diferencia) > 0 ? 'text-amber-600' : '')}>
                {c.diferencia != null ? dinero(c.diferencia) : '—'}
              </td>
              <td className="text-right">
                <a className="btn-ghost h-10 px-2" href={`/api/caja/cajas/${c.id}/pdf`} target="_blank" rel="noreferrer" title="PDF del cierre">
                  <FileDown className="h-4 w-4" />
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="p-3">
        <Paginacion page={r.page} pages={r.pages} total={r.total} onCambiar={setPage} />
      </div>
    </div>
  );
}

// ================================================================ página
const TABS = [
  { id: 'hoy', label: 'Caja del día', icono: Wallet, c: CajaDelDia },
  { id: 'cobros', label: 'Cobros', icono: Receipt, c: Cobros },
  { id: 'cc', label: 'Cuentas corrientes', icono: BookOpen, c: CuentasCorrientes },
  { id: 'siniestros', label: 'Siniestros', icono: ShieldAlert, c: Siniestros },
  { id: 'comprobantes', label: 'Comprobantes', icono: FileText, c: Comprobantes },
  { id: 'historial', label: 'Cierres', icono: History, c: Historial },
];

function CajaInicio() {
  const [sp, setSp] = useSearchParams();
  const tab = TABS.find((t) => t.id === sp.get('tab')) || TABS[0];
  const Comp = tab.c;
  return (
    <>
      <PageHeader titulo="Caja y cobros" subtitulo="Cobros con varios medios de pago, cuentas corrientes, siniestros y cierre diario" />
      <Tabs tabs={TABS} activa={tab.id} onCambiar={(id) => setSp({ tab: id }, { replace: true })} />
      <Comp />
    </>
  );
}

export default function Caja() {
  return (
    <Routes>
      <Route index element={<CajaInicio />} />
      <Route path="cc/:id" element={<CuentaCorrienteDetalle />} />
    </Routes>
  );
}

