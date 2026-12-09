import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BarChart3, FileSpreadsheet, Info, TableProperties } from 'lucide-react';
import { api, qs } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { useCatalogos } from '../../context/CatalogosContext';
import { PageHeader, Spinner, Vacio } from '../../components/ui';
import { Panel } from '../../components/ui/extra';
import { BarrasH, dineroCorto } from '../../components/graficos/Barras';
import { cx, dinero, fecha, numero } from '../../lib/format';

const hoyAr = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' });
const menosDias = (iso, n) => new Date(new Date(`${iso}T12:00:00Z`).getTime() - n * 86400000).toISOString().slice(0, 10);

/** Reportes que usan período */
const CON_PERIODO = ['facturacion', 'mecanicos', 'rentabilidad', 'costo_vehiculo', 'costo_flota', 'servicios', 'repuestos', 'dtc'];

const RANGOS = {
  mes: { nombre: 'Este mes', calc: (h) => [`${h.slice(0, 7)}-01`, h] },
  mes_anterior: {
    nombre: 'Mes anterior',
    calc: (h) => {
      const d = new Date(`${h.slice(0, 7)}-01T12:00:00Z`);
      d.setUTCDate(0);
      const fin = d.toISOString().slice(0, 10);
      return [`${fin.slice(0, 7)}-01`, fin];
    },
  },
  '30': { nombre: 'Últimos 30 días', calc: (h) => [menosDias(h, 30), h] },
  '90': { nombre: 'Últimos 90 días', calc: (h) => [menosDias(h, 90), h] },
  anio: { nombre: 'Este año', calc: (h) => [`${h.slice(0, 4)}-01-01`, h] },
  '365': { nombre: 'Últimos 12 meses', calc: (h) => [menosDias(h, 365), h] },
};

function valorCelda(v, tipo) {
  if (v == null || v === '') return '—';
  if (tipo === 'dinero') return dinero(v);
  if (tipo === 'numero') return numero(v);
  if (tipo === 'porcentaje') return `${numero(v)} %`;
  if (tipo === 'fecha') return fecha(v);
  return v;
}

export default function Reportes() {
  const toast = useToast();
  const navigate = useNavigate();
  const { catalogos } = useCatalogos();
  const [sp, setSp] = useSearchParams();
  const [lista, setLista] = useState([]);
  const [rep, setRep] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [vista, setVista] = useState('tabla');

  const codigo = sp.get('r') || 'facturacion';
  const rango = sp.get('rango') || 'mes';
  const filtros = useMemo(() => {
    const [d, h] = rango === 'custom' ? [sp.get('desde') || '', sp.get('hasta') || ''] : RANGOS[rango].calc(hoyAr());
    return {
      desde: CON_PERIODO.includes(codigo) ? d : undefined,
      hasta: CON_PERIODO.includes(codigo) ? h : undefined,
      agrupar: codigo === 'facturacion' ? sp.get('agrupar') || 'mes' : undefined,
      familia: codigo === 'facturacion' ? sp.get('familia') || undefined : undefined,
      meses: codigo === 'clientes_inactivos' ? sp.get('meses') || 6 : undefined,
      estado: codigo === 'vencimientos' ? sp.get('estado') || 'alertas' : undefined,
    };
  }, [codigo, rango, sp]);

  const cambiar = (cambios) => {
    const n = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(cambios)) {
      if (v == null || v === '') n.delete(k);
      else n.set(k, v);
    }
    setSp(n, { replace: true });
  };

  useEffect(() => {
    api.get('/reportes').then(setLista).catch((e) => toast.error(e.message));
  }, [toast]);

  useEffect(() => {
    setCargando(true);
    api
      .get(`/reportes/${codigo}`, filtros)
      .then(setRep)
      .catch((e) => {
        toast.error(e.message);
        setRep(null);
      })
      .finally(() => setCargando(false));
  }, [codigo, filtros, toast]);

  const graficable = rep?.grafico && rep.filas.length > 0;
  const datosGrafico = graficable ? [...rep.filas].sort((a, b) => Number(b[rep.grafico.valor] || 0) - Number(a[rep.grafico.valor] || 0)).slice(0, 15) : [];
  const colGrafico = rep?.columnas.find((c) => c.clave === rep?.grafico?.valor);
  const formatoGrafico = colGrafico?.tipo === 'dinero' ? dineroCorto : numero;

  return (
    <>
      <PageHeader
        titulo="Reportes"
        subtitulo="Facturación, productividad, costos y más. Exportables a Excel."
        acciones={
          <a className="btn-secondary" href={`/api/reportes/${codigo}${qs({ ...filtros, formato: 'csv' })}`}>
            <FileSpreadsheet className="h-4 w-4" /> Exportar a Excel
          </a>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[15rem_1fr]">
        {/* Lista de reportes */}
        <nav className="card h-fit p-2" aria-label="Reportes">
          <select className="input lg:hidden" value={codigo} onChange={(e) => cambiar({ r: e.target.value })} aria-label="Reporte">
            {lista.map((r) => (
              <option key={r.codigo} value={r.codigo}>
                {r.nombre}
              </option>
            ))}
          </select>
          <ul className="hidden lg:block">
            {lista.map((r) => (
              <li key={r.codigo}>
                <button
                  className={cx(
                    'w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium transition',
                    r.codigo === codigo ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300' : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'
                  )}
                  onClick={() => cambiar({ r: r.codigo })}
                >
                  {r.nombre}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 space-y-4">
          {/* Filtros en una fila */}
          <div className="flex flex-wrap items-end gap-2">
            {CON_PERIODO.includes(codigo) && (
              <>
                <select className="input w-auto" value={rango} onChange={(e) => cambiar({ rango: e.target.value })} aria-label="Período">
                  {Object.entries(RANGOS).map(([k, r]) => (
                    <option key={k} value={k}>
                      {r.nombre}
                    </option>
                  ))}
                  <option value="custom">Elegir fechas…</option>
                </select>
                {rango === 'custom' && (
                  <>
                    <input type="date" className="input w-auto" value={sp.get('desde') || ''} onChange={(e) => cambiar({ desde: e.target.value })} aria-label="Desde" />
                    <input type="date" className="input w-auto" value={sp.get('hasta') || ''} onChange={(e) => cambiar({ hasta: e.target.value })} aria-label="Hasta" />
                  </>
                )}
              </>
            )}
            {codigo === 'facturacion' && (
              <>
                <select className="input w-auto" value={filtros.agrupar} onChange={(e) => cambiar({ agrupar: e.target.value })} aria-label="Agrupar por">
                  <option value="mes">Por mes</option>
                  <option value="familia">Por familia</option>
                  <option value="tipo">Por tipo de orden</option>
                  <option value="cliente">Por cliente</option>
                </select>
                <select className="input w-auto" value={filtros.familia || ''} onChange={(e) => cambiar({ familia: e.target.value })} aria-label="Familia">
                  <option value="">Todas las familias</option>
                  {catalogos?.familias.map((f) => (
                    <option key={f.codigo} value={f.codigo}>
                      {f.nombre}
                    </option>
                  ))}
                </select>
              </>
            )}
            {codigo === 'clientes_inactivos' && (
              <select className="input w-auto" value={filtros.meses} onChange={(e) => cambiar({ meses: e.target.value })} aria-label="Meses">
                {[3, 6, 9, 12, 18, 24].map((m) => (
                  <option key={m} value={m}>
                    Sin venir hace más de {m} meses
                  </option>
                ))}
              </select>
            )}
            {codigo === 'vencimientos' && (
              <select className="input w-auto" value={filtros.estado} onChange={(e) => cambiar({ estado: e.target.value })} aria-label="Estado">
                <option value="alertas">Vencidos y por vencer</option>
                <option value="vencido">Solo vencidos</option>
                <option value="proximo">Solo por vencer</option>
              </select>
            )}
            {graficable && (
              <div className="ml-auto inline-flex rounded-xl border border-slate-200 p-1 dark:border-slate-700">
                {[
                  ['tabla', 'Tabla', TableProperties],
                  ['grafico', 'Gráfico', BarChart3],
                ].map(([k, label, Icono]) => (
                  <button
                    key={k}
                    className={cx('flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-sm font-medium', vista === k ? 'bg-slate-100 dark:bg-slate-800' : 'text-slate-500')}
                    onClick={() => setVista(k)}
                  >
                    <Icono className="h-4 w-4" /> {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {!rep ? (
            <div className="card flex justify-center p-10">{cargando ? <Spinner /> : null}</div>
          ) : (
            <Panel
              titulo={
                <span className="flex items-center gap-2">
                  {rep.titulo}
                  {cargando && <Spinner className="h-4 w-4" />}
                </span>
              }
              accion={rep.desde && <span className="text-sm text-slate-500">{`${fecha(rep.desde)} al ${fecha(rep.hasta)}`}</span>}
              sinPadding
            >
              {rep.nota && (
                <p className="flex gap-2 border-b border-slate-100 px-5 py-3 text-sm text-slate-500 dark:border-slate-800">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" /> {rep.nota}
                </p>
              )}
              {rep.filas.length === 0 ? (
                <Vacio icono={BarChart3} titulo="Sin datos en este período" texto="Los reportes de facturación toman las órdenes entregadas dentro del período." />
              ) : vista === 'grafico' && graficable ? (
                <div className="p-5">
                  <p className="mb-3 text-sm text-slate-500">
                    {colGrafico?.titulo}
                    {rep.filas.length > 15 && ' · los 15 primeros'}
                  </p>
                  <BarrasH datos={datosGrafico} etiqueta={rep.grafico.etiqueta} valor={rep.grafico.valor} formato={formatoGrafico} />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="table-base">
                    <thead>
                      <tr>
                        {rep.columnas.map((c) => (
                          <th key={c.clave} className={c.tipo !== 'texto' && c.tipo !== 'fecha' ? 'text-right' : ''}>
                            {c.titulo}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rep.filas.map((f, i) => (
                        <tr
                          key={i}
                          className={rep.enlace && f[rep.enlace.clave] ? 'cursor-pointer' : ''}
                          onClick={() => rep.enlace && f[rep.enlace.clave] && navigate(`${rep.enlace.ruta}${f[rep.enlace.clave]}`)}
                        >
                          {rep.columnas.map((c) => (
                            <td key={c.clave} className={cx(c.tipo !== 'texto' && c.tipo !== 'fecha' && 'text-right tabular-nums', c.clave === 'margen' && f.margen < 0 && 'text-red-600')}>
                              {valorCelda(f[c.clave], c.tipo)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                    {rep.totales && (
                      <tfoot>
                        <tr className="font-semibold">
                          {rep.columnas.map((c) => (
                            <td key={c.clave} className={cx('px-4 py-3', c.tipo !== 'texto' && c.tipo !== 'fecha' && 'text-right tabular-nums')}>
                              {rep.totales[c.clave] != null ? valorCelda(rep.totales[c.clave], typeof rep.totales[c.clave] === 'string' ? 'texto' : c.tipo) : ''}
                            </td>
                          ))}
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              )}
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
