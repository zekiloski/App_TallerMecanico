const db = require('../db/knex');

/**
 * Pagina una query de Knex. Devuelve { data, total, page, pageSize, pages }.
 * La query no debe tener order/limit aplicados para el conteo: se clona.
 */
async function paginate(query, { page = 1, pageSize = 20 } = {}) {
  page = Math.max(1, Number(page) || 1);
  pageSize = Math.min(100, Math.max(1, Number(pageSize) || 20));

  const countQuery = query.clone().clearSelect().clearOrder().count({ total: '*' }).first();
  const [countRow, data] = await Promise.all([
    countQuery,
    query.clone().limit(pageSize).offset((page - 1) * pageSize),
  ]);
  const t = Number(countRow?.total) || 0;
  return { data, total: t, page, pageSize, pages: Math.max(1, Math.ceil(t / pageSize)) };
}

/** MariaDB devuelve JSON como texto; MySQL como objeto. Esto normaliza. */
function parseJson(valor, porDefecto = null) {
  if (valor == null) return porDefecto;
  if (typeof valor === 'string') {
    try {
      return JSON.parse(valor);
    } catch {
      return porDefecto;
    }
  }
  return valor;
}

function parseJsonFields(row, campos) {
  if (!row) return row;
  for (const c of campos) row[c] = parseJson(row[c]);
  return row;
}

const toJson = (v) => (v === undefined ? undefined : v === null ? null : JSON.stringify(v));

/**
 * Próximo número de una secuencia (órdenes, presupuestos...).
 * El upsert bloquea la fila hasta el fin de la transacción, así que dos
 * pedidos simultáneos nunca reciben el mismo número.
 */
async function siguienteNumero(clave, trx) {
  if (!trx) return db.transaction((t) => siguienteNumero(clave, t));
  await trx.raw(
    'INSERT INTO secuencias (clave, ultimo) VALUES (?, 1) ON DUPLICATE KEY UPDATE ultimo = ultimo + 1',
    [clave]
  );
  const row = await trx('secuencias').where({ clave }).first('ultimo');
  return row.ultimo;
}

/** Escapa comodines de LIKE */
const likeEscape = (s) => String(s).replace(/[\\%_]/g, (c) => '\\' + c);

module.exports = { paginate, parseJson, parseJsonFields, toJson, siguienteNumero, likeEscape };
