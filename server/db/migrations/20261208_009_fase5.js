/**
 * Fase 5: caja y cobros, cuentas corrientes, siniestros y portal.
 * Solo agrega columnas: no toca datos existentes.
 */
exports.up = async (knex) => {
  await knex.schema.alterTable('cobros', (t) => {
    t.integer('numero').unsigned(); // N° de recibo (un recibo puede tener varios medios de pago)
    t.string('notas', 255);
    t.string('anulado_motivo', 255);
    t.datetime('anulado_at');
    t.integer('anulado_por').unsigned().references('id').inTable('usuarios').onDelete('SET NULL');
    t.index(['numero']);
  });

  await knex.schema.alterTable('cc_movimientos', (t) => {
    t.integer('usuario_id').unsigned().references('id').inTable('usuarios').onDelete('SET NULL');
    t.string('origen', 20).notNullable().defaultTo('orden'); // orden|pago|ajuste
  });

  await knex.schema.alterTable('comprobantes', (t) => {
    t.string('anulado_motivo', 255);
    t.text('observaciones');
  });

  await knex.schema.alterTable('siniestros', (t) => {
    t.date('fecha_denuncia');
    t.text('notas');
  });

};

exports.down = async (knex) => {
  await knex.schema.alterTable('siniestros', (t) => {
    t.dropColumn('fecha_denuncia');
    t.dropColumn('notas');
  });
  await knex.schema.alterTable('comprobantes', (t) => {
    t.dropColumn('anulado_motivo');
    t.dropColumn('observaciones');
  });
  await knex.schema.alterTable('cc_movimientos', (t) => {
    t.dropForeign(['usuario_id']);
    t.dropColumn('usuario_id');
    t.dropColumn('origen');
  });
  await knex.schema.alterTable('cobros', (t) => {
    t.dropForeign(['anulado_por']);
    t.dropIndex(['numero']);
    t.dropColumn('numero');
    t.dropColumn('notas');
    t.dropColumn('anulado_motivo');
    t.dropColumn('anulado_at');
    t.dropColumn('anulado_por');
  });
};
