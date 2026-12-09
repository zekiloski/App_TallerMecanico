const db = require('../../db/knex');
const { ROLES, PERMISOS, POR_DEFECTO } = require('../../config/permisos');

// Caché en memoria: los permisos cambian muy poco
let cache = null;

async function cargar() {
  const overrides = await db('permisos_rol').select('rol', 'permiso', 'permitido');
  const mapa = {};
  for (const rol of Object.keys(ROLES)) mapa[rol] = new Set(POR_DEFECTO[rol] || []);
  for (const o of overrides) {
    if (!mapa[o.rol] || !PERMISOS[o.permiso]) continue;
    if (o.permitido) mapa[o.rol].add(o.permiso);
    else mapa[o.rol].delete(o.permiso);
  }
  mapa.admin = new Set(Object.keys(PERMISOS).filter((p) => !p.startsWith('portal.')));
  cache = mapa;
  return mapa;
}

async function permisosDeRol(rol) {
  const mapa = cache || (await cargar());
  return [...(mapa[rol] || [])];
}

async function matriz() {
  const mapa = cache || (await cargar());
  return {
    roles: ROLES,
    permisos: PERMISOS,
    asignados: Object.fromEntries(Object.entries(mapa).map(([r, s]) => [r, [...s]])),
  };
}

/** Guarda la matriz completa de un rol como diferencias contra el default */
async function guardarRol(rol, permisos) {
  const defecto = new Set(POR_DEFECTO[rol] || []);
  const nuevo = new Set(permisos.filter((p) => PERMISOS[p]));
  await db.transaction(async (trx) => {
    await trx('permisos_rol').where({ rol }).del();
    const filas = [];
    for (const p of Object.keys(PERMISOS)) {
      const tiene = nuevo.has(p);
      if (tiene !== defecto.has(p)) filas.push({ rol, permiso: p, permitido: tiene });
    }
    if (filas.length) await trx('permisos_rol').insert(filas);
  });
  cache = null;
}

module.exports = { permisosDeRol, matriz, guardarRol, invalidar: () => (cache = null) };
