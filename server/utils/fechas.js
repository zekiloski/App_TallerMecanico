/**
 * Fechas "de calendario" en la hora de Argentina, sin depender de la zona
 * horaria del servidor (Hostinger suele correr en UTC).
 */
const TZ = process.env.TZ_APP || 'America/Argentina/Buenos_Aires';
const formato = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

/** 'AAAA-MM-DD' de hoy (o de la fecha dada) */
const hoyISO = (d = new Date()) => formato.format(d);

/** Suma días a una fecha 'AAAA-MM-DD' */
function sumarDias(iso, dias) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Number(dias || 0));
  return d.toISOString().slice(0, 10);
}

module.exports = { hoyISO, sumarDias, TZ };
