const ars = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 2 });
const usd = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const num = new Intl.NumberFormat('es-AR');

export const dinero = (v, moneda = 'ARS') => (v == null ? '—' : (moneda === 'USD' ? usd : ars).format(Number(v)));
export const numero = (v) => (v == null ? '—' : num.format(Number(v)));
export const km = (v) => (v == null ? '—' : `${num.format(Number(v))} km`);
export const horas = (v) => (v == null ? '—' : `${num.format(Number(v))} h`);

export function fecha(v, conHora = false) {
  if (!v) return '—';
  const d = typeof v === 'string' && v.length === 10 ? new Date(v + 'T00:00:00') : new Date(v);
  return d.toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    ...(conHora ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

export function relativo(v) {
  if (!v) return 'nunca';
  const diff = (Date.now() - new Date(v).getTime()) / 1000;
  if (diff < 60) return 'recién';
  if (diff < 3600) return `hace ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `hace ${Math.floor(diff / 3600)} h`;
  if (diff < 86400 * 30) return `hace ${Math.floor(diff / 86400)} días`;
  return fecha(v);
}

export const iniciales = (nombre = '') =>
  nombre
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

export const cx = (...c) => c.filter(Boolean).join(' ');
