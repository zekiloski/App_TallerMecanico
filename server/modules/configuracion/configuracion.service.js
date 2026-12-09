const db = require('../../db/knex');
const { parseJson, toJson } = require('../../utils/db-utils');

async function obtener(clave, porDefecto = null) {
  const row = await db('configuracion').where({ clave }).first('valor');
  return row ? parseJson(row.valor, porDefecto) : porDefecto;
}

async function guardar(clave, valor) {
  await db('configuracion')
    .insert({ clave, valor: toJson(valor) })
    .onConflict('clave')
    .merge(['valor']);
}

async function todas() {
  const rows = await db('configuracion').select('clave', 'valor');
  return Object.fromEntries(rows.map((r) => [r.clave, parseJson(r.valor)]));
}

/** Lo que necesita el frontend al arrancar (sin datos sensibles) */
async function publica() {
  const [taller, modulos, familias] = await Promise.all([
    obtener('taller', {}),
    obtener('modulos', {}),
    db('familias_vehiculo')
      .where({ activa: true })
      .orderBy('orden')
      .select('id', 'codigo', 'nombre', 'usa_km', 'usa_horas', 'silueta', 'icono'),
  ]);
  return {
    taller: { nombre: taller.nombre || 'Mi Taller', logo_url: taller.logo_archivo_id ? `/api/archivos/${taller.logo_archivo_id}/ver` : null, telefono: taller.telefono || null },
    modulos,
    familias,
  };
}

module.exports = { obtener, guardar, todas, publica };
