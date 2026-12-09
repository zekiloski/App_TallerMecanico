import { useMemo, useState } from 'react';
import { Plus, Trash2, Wallet, Banknote, ArrowRightLeft, CreditCard, FileCheck, BookOpen } from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { Campo, Modal, Spinner } from '../ui';
import { cx, dinero } from '../../lib/format';

export const MEDIOS = {
  efectivo: { nombre: 'Efectivo', icono: Banknote },
  transferencia: { nombre: 'Transferencia', icono: ArrowRightLeft },
  debito: { nombre: 'Débito', icono: CreditCard },
  credito: { nombre: 'Crédito', icono: CreditCard },
  cheque: { nombre: 'Cheque', icono: FileCheck },
  echeq: { nombre: 'E-cheq', icono: FileCheck },
  cuenta_corriente: { nombre: 'Cuenta corriente', icono: BookOpen },
};

const redondear = (n) => Math.round(Number(n || 0) * 100) / 100;

/**
 * Cobro con uno o varios medios de pago.
 * - Con orden: se cobra la parte del pagador (cliente o aseguradora).
 * - Sin orden (cliente): pago a cuenta corriente.
 */
export default function ModalCobro({ orden, cliente, pagador = 'cliente', saldo, onCerrar, onCobrado }) {
  const toast = useToast();
  const conCC = Boolean(orden) && pagador === 'cliente';
  const medios = Object.entries(MEDIOS).filter(([k]) => k !== 'cuenta_corriente' || conCC);
  const [pagos, setPagos] = useState([{ medio: 'efectivo', monto: saldo > 0 ? String(saldo) : '', cuotas: 1, referencia: '', fecha_cheque: '' }]);
  const [notas, setNotas] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [errores, setErrores] = useState({});

  const total = useMemo(() => redondear(pagos.reduce((s, p) => s + Number(p.monto || 0), 0)), [pagos]);
  const resta = saldo != null ? redondear(saldo - total) : null;

  const cambiar = (i, campo, valor) => setPagos((ps) => ps.map((p, j) => (j === i ? { ...p, [campo]: valor } : p)));
  const agregar = () => setPagos((ps) => [...ps, { medio: 'transferencia', monto: resta > 0 ? String(resta) : '', cuotas: 1, referencia: '', fecha_cheque: '' }]);

  const cobrar = async () => {
    setEnviando(true);
    setErrores({});
    try {
      const r = await api.post('/caja/cobros', {
        orden_id: orden?.id,
        cliente_id: orden ? undefined : cliente?.id,
        pagador,
        notas,
        pagos: pagos.map((p) => ({
          medio: p.medio,
          monto: p.monto,
          cuotas: p.medio === 'credito' ? Number(p.cuotas) || 1 : undefined,
          referencia: p.referencia,
          fecha_cheque: ['cheque', 'echeq'].includes(p.medio) ? p.fecha_cheque : undefined,
        })),
      });
      toast.ok(`Cobro registrado · Recibo N° ${r.numero}`);
      onCobrado(r);
    } catch (e) {
      setErrores(e.campos || {});
      toast.error(e.message);
    } finally {
      setEnviando(false);
    }
  };

  const titulo = orden
    ? `Cobrar orden #${orden.numero}${pagador === 'aseguradora' ? ' · aseguradora' : ''}`
    : `Pago a cuenta · ${cliente?.nombre}`;

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={titulo}
      ancho="max-w-2xl"
      pie={
        <>
          <button className="btn-secondary" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="btn-primary" onClick={cobrar} disabled={enviando || !(total > 0)}>
            {enviando ? <Spinner className="h-4 w-4" /> : <Wallet className="h-4 w-4" />} Cobrar {dinero(total)}
          </button>
        </>
      }
    >
      {saldo != null && (
        <div className="mb-4 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
            <p className="text-xs text-slate-500">Saldo</p>
            <p className="font-semibold tabular-nums">{dinero(saldo)}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
            <p className="text-xs text-slate-500">Este cobro</p>
            <p className="font-semibold tabular-nums">{dinero(total)}</p>
          </div>
          <div className={cx('rounded-xl p-3', resta < -0.005 ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300' : 'bg-slate-50 dark:bg-slate-800/60')}>
            <p className="text-xs text-slate-500">{resta < -0.005 ? 'Se pasa por' : 'Queda debiendo'}</p>
            <p className="font-semibold tabular-nums">{dinero(Math.abs(resta))}</p>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {pagos.map((p, i) => (
          <div key={i} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
            <div className="mb-3 flex flex-wrap gap-1.5">
              {medios.map(([k, m]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => cambiar(i, 'medio', k)}
                  className={cx(
                    'flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition',
                    p.medio === k
                      ? 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  )}
                >
                  <m.icono className="h-4 w-4" /> {m.nombre}
                </button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
              <Campo label="Monto" type="number" inputMode="decimal" min="0" step="0.01" value={p.monto} onChange={(e) => cambiar(i, 'monto', e.target.value)} error={errores[`pagos.${i}.monto`]} />
              {p.medio === 'credito' ? (
                <Campo label="Cuotas" as="select" value={p.cuotas} onChange={(e) => cambiar(i, 'cuotas', e.target.value)}>
                  {[1, 2, 3, 6, 9, 12, 18, 24].map((n) => (
                    <option key={n} value={n}>
                      {n === 1 ? '1 pago' : `${n} cuotas`}
                    </option>
                  ))}
                </Campo>
              ) : ['cheque', 'echeq'].includes(p.medio) ? (
                <Campo label="Fecha de cobro" type="date" value={p.fecha_cheque} onChange={(e) => cambiar(i, 'fecha_cheque', e.target.value)} />
              ) : (
                <div className="hidden sm:block" />
              )}
              {pagos.length > 1 && (
                <button className="btn-ghost mt-auto h-11 w-11 px-0 text-red-600" onClick={() => setPagos((ps) => ps.filter((_, j) => j !== i))} aria-label="Quitar medio">
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
            {!['efectivo', 'cuenta_corriente'].includes(p.medio) && (
              <Campo
                className="mt-3"
                label={['cheque', 'echeq'].includes(p.medio) ? 'Banco y número' : p.medio === 'transferencia' ? 'Referencia / comprobante' : 'Tarjeta / lote / cupón'}
                value={p.referencia}
                onChange={(e) => cambiar(i, 'referencia', e.target.value)}
              />
            )}
            {p.medio === 'cuenta_corriente' && <p className="mt-2 text-sm text-slate-500">Queda como deuda en la cuenta corriente del cliente, con vencimiento según sus días de crédito.</p>}
          </div>
        ))}
      </div>
      {pagos.length < 6 && (
        <button className="btn-ghost mt-2" onClick={agregar}>
          <Plus className="h-4 w-4" /> Agregar otro medio de pago
        </button>
      )}
      <Campo className="mt-3" label="Notas (opcional)" value={notas} onChange={(e) => setNotas(e.target.value)} />
    </Modal>
  );
}
