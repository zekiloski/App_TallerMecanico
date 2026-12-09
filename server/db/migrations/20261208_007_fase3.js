/**
 * Fase 3: columnas para la respuesta online de presupuestos
 * y para la recepción de compras.
 */
exports.up = async (knex) => {
  await knex.schema.alterTable('presupuestos', (t) => {
    t.text('comentario_cliente'); // lo que escribe el cliente al responder
    t.string('respuesta_ip', 45); // trazabilidad de la aprobación online
    t.string('respondido_por', 120); // nombre que deja el cliente en el link público
  });
  await knex.schema.alterTable('compras', (t) => {
    t.string('numero_factura', 40); // factura o remito del proveedor
    t.datetime('fecha_recepcion');
  });
};

exports.down = async (knex) => {
  await knex.schema.alterTable('compras', (t) => {
    t.dropColumn('numero_factura');
    t.dropColumn('fecha_recepcion');
  });
  await knex.schema.alterTable('presupuestos', (t) => {
    t.dropColumn('comentario_cliente');
    t.dropColumn('respuesta_ip');
    t.dropColumn('respondido_por');
  });
};
