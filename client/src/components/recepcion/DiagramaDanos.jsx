import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import SILUETAS from '../../../../shared/siluetas.json';
import { cx } from '../../lib/format';

const TIPOS = SILUETAS.tiposDano;

/**
 * Silueta del vehículo vista desde arriba. Tocando se marca un daño
 * (golpe, rayón, etc.). Las coordenadas se guardan en % (x: 0-100, y: 0-100).
 */
export default function DiagramaDanos({ silueta = 'auto', danos = [], onCambiar, editable = true }) {
  const s = SILUETAS[silueta] || SILUETAS.auto;
  const [tipo, setTipo] = useState('golpe');

  const marcar = (e) => {
    if (!editable) return;
    const svg = e.currentTarget;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    const x = Math.round(Math.min(100, Math.max(0, (p.x / 200) * 100)) * 10) / 10;
    const y = Math.round(Math.min(100, Math.max(0, (p.y / 400) * 100)) * 10) / 10;
    onCambiar([...danos, { x, y, tipo, nota: '' }]);
  };

  const actualizar = (i, cambios) => onCambiar(danos.map((d, j) => (j === i ? { ...d, ...cambios } : d)));
  const quitar = (i) => onCambiar(danos.filter((_, j) => j !== i));

  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,240px)_1fr]">
      <div>
        {editable && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {Object.entries(TIPOS).map(([k, t]) => (
              <button
                type="button"
                key={k}
                onClick={() => setTipo(k)}
                className={cx(
                  'flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-xs font-medium',
                  tipo === k ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900' : 'border-slate-200 dark:border-slate-700'
                )}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: t.color }} />
                {t.nombre}
              </button>
            ))}
          </div>
        )}
        <div className="mx-auto max-w-[240px] rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/50">
          <svg
            viewBox="0 0 200 400"
            className={cx('h-auto w-full select-none', editable && 'cursor-crosshair')}
            onClick={marcar}
            role={editable ? 'button' : 'img'}
            aria-label="Diagrama del vehículo: tocá para marcar un daño"
          >
            <text x="100" y="9" textAnchor="middle" fontSize="8" className="fill-slate-400">
              FRENTE
            </text>
            {s.ruedas.map((d, i) => (
              <path key={`r${i}`} d={d} className="fill-slate-300 stroke-slate-400 dark:fill-slate-600 dark:stroke-slate-500" strokeWidth="1.5" />
            ))}
            <path d={s.contorno} className="fill-white stroke-slate-500 dark:fill-slate-700 dark:stroke-slate-400" strokeWidth="2" />
            {s.detalles.map((d, i) => (
              <path key={`d${i}`} d={d} fill="none" className="stroke-slate-400 dark:stroke-slate-500" strokeWidth="1.5" />
            ))}
            {danos.map((d, i) => (
              <g key={i} transform={`translate(${(d.x / 100) * 200} ${(d.y / 100) * 400})`}>
                <circle r="9" fill={TIPOS[d.tipo]?.color || '#dc2626'} stroke="white" strokeWidth="2" />
                <text textAnchor="middle" dy="3.5" fontSize="10" fontWeight="700" fill="white">
                  {i + 1}
                </text>
              </g>
            ))}
          </svg>
        </div>
        {editable && <p className="mt-2 text-center text-xs text-slate-500">Elegí el tipo y tocá la silueta donde está el daño.</p>}
      </div>

      <div>
        {danos.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500 dark:bg-slate-800/50">Sin daños marcados.</p>
        ) : (
          <ul className="space-y-2">
            {danos.map((d, i) => (
              <li key={i} className="flex items-center gap-2">
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                  style={{ background: TIPOS[d.tipo]?.color }}
                >
                  {i + 1}
                </span>
                {editable ? (
                  <>
                    <select className="input w-32 shrink-0" value={d.tipo} onChange={(e) => actualizar(i, { tipo: e.target.value })}>
                      {Object.entries(TIPOS).map(([k, t]) => (
                        <option key={k} value={k}>
                          {t.nombre}
                        </option>
                      ))}
                    </select>
                    <input className="input" placeholder="Detalle (ej: puerta trasera izq.)" value={d.nota || ''} maxLength={200} onChange={(e) => actualizar(i, { nota: e.target.value })} />
                    <button type="button" onClick={() => quitar(i)} className="btn-ghost btn-icon shrink-0" aria-label="Quitar">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                ) : (
                  <span className="text-sm">
                    <b>{TIPOS[d.tipo]?.nombre}</b>
                    {d.nota && ` · ${d.nota}`}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
