import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Wallet, FileDown, FileText, ShieldCheck, User, Ban, AlertTriangle } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useConfirm } from '../../context/ConfirmContext';
import { Badge, PantallaCarga, Spinner } from '../ui';
import { Panel } from '../ui/extra';
import ModalCobro, { MEDIOS } from './ModalCobro';
import ModalTexto from './ModalTexto';
import { cx, dinero, fecha } from '../../lib/format';

function Barra({ titulo, icono: Icono, parte, onCobrar, puedeCobrar }) {
  const pct = parte.debe > 0 ? Math.min(100, (parte.pagado / parte.debe) * 100) : 0;
  return (
    <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
      <div className="flex items-center gap-2">
        <Icono className="h-5 w-5 text-slate-400" />
        <p className="font-semibold">{titulo}</p>
        {parte.saldo <= 0.005 && parte.debe > 0 && <Badge tono="emerald">Pagado</Badge>}
      </div>
      <div className="mt-3 h-2 rounded-full bg-slate-100 dark:bg-slate-800">
        <div className="h-2 rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-2 flex flex-wrap justify-between gap-2 text-sm">
        <span className="text-slate-500">
          Pagó {dinero(parte.pagado)} de {dinero(parte.debe)}
        </span>
        <span className={cx('font-semibold', parte.saldo > 0.005 && 'text-red-600 dark:text-red-400')}>Saldo {dinero(parte.saldo)}</span>
      </div>
      {puedeCobrar && parte.saldo > 0.005 && (
        <button className="btn-primary mt-3 w-full" onClick={onCobrar}>
          <Wallet className="h-4 w-4" /> Cobrar
        </button>
      )}
    </div>
  );
}

/** Pestaña "Cobros" de la orden: saldo por pagador, recibos y comprobantes */
export default function PanelCobros({ orden }) {
  const { puede } = useAuth();
  const toast = useToast();
  const confirmar = useConfirm();
  const [d, setD] = useState(null);
  const [cobrar, setCobrar] = useState(null);
  const [emitiendo, setEmitiendo] = useState(null);
  const [anular, setAnular] = useState(null);

  const cargar = useCallback(() => api.get(`/caja/ordenes/${orden.id}`).then(setD).catch((e) => toast.error(e.message)), [orden.id, toast]);
  useEffect(() => {
    cargar();
  }, [cargar, orden.total]);

  if (!d) return <PantallaCarga />;
  const operar = puede('caja.operar');
  const s = d.saldo;

  const emitir = async (pagador) => {
    if (!(await confirmar({ titulo: 'Emitir comprobante', texto: `Se emite el comprobante interno por ${dinero(pagador === 'aseguradora' ? s.aseguradora.debe : s.cliente.debe)}.`, boton: 'Emitir' }))) return;
    setEmitiendo(pagador);
    try {
      const c = await api.post(`/caja/ordenes/${orden.id}/comprobante`, { pagador });
      toast.ok(`Comprobante N° ${c.numero} emitido`);
      window.open(`/api/caja/comprobantes/${c.id}/pdf`, '_blank');
      cargar();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setEmitiendo(null);
    }
  };

  // Agrupa cobros por recibo
  const recibos = [];
  for (const c of d.cobros) {
    const r = recibos.find((x) => x.numero === c.numero);
    if (r) r.pagos.push(c);
    else recibos.push({ ...c, pagos: [c] });
  }
  const pagadores = [['cliente', 'Cliente', User], ...(s.aseguradora ? [['aseguradora', s.aseguradora.nombre, ShieldCheck]] : [])];

  return (
    <div className="space-y-5">
      {s.total <= 0 ? (
        <div className="card p-5 text-sm text-slate-500">La orden todavía no tiene importe. Cargá los trabajos para poder cobrar.</div>
      ) : (
        <>
          {!d.caja_abierta && operar && (
            <div className="flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4 shrink-0" /> La caja está cerrada: solo se puede pasar a cuenta corriente.{' '}
              <Link to="/caja" className="font-semibold underline">
                Abrir caja
              </Link>
            </div>
          )}
          <div className={cx('grid gap-4', s.aseguradora && 'md:grid-cols-2')}>
            {pagadores.map(([k, titulo, icono]) => (
              <Barra key={k} titulo={titulo} icono={icono} parte={k === 'aseguradora' ? s.aseguradora : s.cliente} puedeCobrar={operar} onCobrar={() => setCobrar(k)} />
            ))}
          </div>
        </>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel titulo="Recibos" icono={Wallet} sinPadding>
          {recibos.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">Sin cobros todavía.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {recibos.map((r) => (
                <li key={r.numero} className={cx('flex items-center gap-3 px-5 py-3', r.anulado && 'opacity-60')}>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      Recibo N° {r.numero}
                      {r.pagador === 'aseguradora' && <Badge tono="violet" className="ml-2">Aseguradora</Badge>}
                      {!!r.anulado && <Badge tono="red" className="ml-2">Anulado</Badge>}
                    </p>
                    <p className="text-xs text-slate-500">
                      {fecha(r.fecha, true)} · {r.pagos.map((p) => MEDIOS[p.medio]?.nombre + (p.cuotas > 1 ? ` ${p.cuotas}c` : '')).join(' + ')}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums">{dinero(r.pagos.reduce((x, p) => x + Number(p.monto), 0))}</span>
                  <a className="btn-ghost h-10 px-2" href={`/api/caja/recibos/${r.numero}/pdf`} target="_blank" rel="noreferrer" title="PDF">
                    <FileDown className="h-4 w-4" />
                  </a>
                  {operar && !r.anulado && (
                    <button className="btn-ghost h-10 px-2 text-red-600" onClick={() => setAnular(r.numero)} title="Anular">
                      <Ban className="h-4 w-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel titulo="Comprobante" icono={FileText} sinPadding>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {d.comprobantes.map((c) => (
              <li key={c.id} className={cx('flex items-center gap-3 px-5 py-3', c.estado === 'anulado' && 'opacity-60')}>
                <div className="flex-1">
                  <p className="font-medium">
                    {c.tipo} {String(c.punto_venta).padStart(4, '0')}-{String(c.numero).padStart(8, '0')}
                    {c.estado === 'anulado' && <Badge tono="red" className="ml-2">Anulado</Badge>}
                  </p>
                  <p className="text-xs text-slate-500">
                    {fecha(c.fecha)} · {c.pagador === 'aseguradora' ? 'Aseguradora' : 'Cliente'}
                  </p>
                </div>
                <span className="font-semibold tabular-nums">{dinero(c.total)}</span>
                <a className="btn-ghost h-10 px-2" href={`/api/caja/comprobantes/${c.id}/pdf`} target="_blank" rel="noreferrer" title="PDF">
                  <FileDown className="h-4 w-4" />
                </a>
              </li>
            ))}
          </ul>
          {operar && s.total > 0 && (
            <div className="flex flex-wrap gap-2 p-5">
              {pagadores
                .filter(([k]) => !d.comprobantes.some((c) => c.pagador === k && c.estado !== 'anulado'))
                .filter(([k]) => (k === 'aseguradora' ? s.aseguradora.debe : s.cliente.debe) > 0)
                .map(([k, titulo]) => (
                  <button key={k} className="btn-secondary" onClick={() => emitir(k)} disabled={!!emitiendo}>
                    {emitiendo === k ? <Spinner className="h-4 w-4" /> : <FileText className="h-4 w-4" />} Emitir comprobante · {titulo}
                  </button>
                ))}
              <p className="w-full text-xs text-slate-500">Comprobante interno (X), no válido como factura. Queda preparado para facturación electrónica de AFIP/ARCA.</p>
            </div>
          )}
        </Panel>
      </div>

      {cobrar && (
        <ModalCobro
          orden={orden}
          pagador={cobrar}
          saldo={cobrar === 'aseguradora' ? s.aseguradora.saldo : s.cliente.saldo}
          onCerrar={() => setCobrar(null)}
          onCobrado={(r) => {
            setCobrar(null);
            cargar();
            window.open(`/api/caja/recibos/${r.numero}/pdf`, '_blank');
          }}
        />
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
    </div>
  );
}
