/**
 * Helpers para migraciones: mantienen las tablas consistentes
 * (utf8mb4, InnoDB, timestamps y FKs con el mismo estilo).
 */

function tabla(knex, nombre, fn, { timestamps = true } = {}) {
  return knex.schema.createTable(nombre, (t) => {
    t.engine('InnoDB');
    t.charset('utf8mb4');
    t.collate('utf8mb4_unicode_ci');
    t.increments('id');
    fn(t);
    if (timestamps) {
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.timestamp('updated_at')
        .notNullable()
        .defaultTo(knex.raw('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'));
    }
  });
}

/** FK entera sin signo. onDelete: RESTRICT (por defecto), CASCADE o SET NULL */
function fk(t, columna, tablaRef, { nullable = false, onDelete = 'RESTRICT' } = {}) {
  const c = t.integer(columna).unsigned();
  if (nullable) c.nullable();
  else c.notNullable();
  c.references('id').inTable(tablaRef).onDelete(onDelete);
  return c;
}

const dinero = (t, col) => t.decimal(col, 14, 2).notNullable().defaultTo(0);
const cantidad = (t, col) => t.decimal(col, 12, 2).notNullable().defaultTo(0);

/** Elimina tablas en orden inverso */
async function dropAll(knex, tablas) {
  for (const nombre of [...tablas].reverse()) {
    await knex.schema.dropTableIfExists(nombre);
  }
}

module.exports = { tabla, fk, dinero, cantidad, dropAll };
