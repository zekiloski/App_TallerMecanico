/**
 * Fase 4: planes que se asignan a mano, tipo de aviso en notificaciones
 * y tareas sin datos para calcular el próximo service.
 */
exports.up = async (knex) => {
  await knex.schema.alterTable('planes_mantenimiento', (t) => {
    // true = se aplica solo a todos los vehículos de la familia/marca/modelo;
    // false = hay que asignarlo a cada vehículo (ej.: camioneta 4x4 de uso rural)
    t.boolean('automatico').notNullable().defaultTo(true);
  });
  await knex.schema.alterTable('notificaciones', (t) => {
    t.string('tipo', 40); // mantenimiento|documentos|turno|orden_lista|presupuesto|compra|prueba
    fk(t, 'cliente_id', 'clientes');
    t.index(['tipo', 'created_at']);
  });
  await knex.schema.alterTable('turnos', (t) => {
    t.datetime('recordatorio_at'); // último recordatorio enviado
  });

  function fk(t, col, ref) {
    t.integer(col).unsigned().nullable().references('id').inTable(ref).onDelete('SET NULL');
  }
};

exports.down = async (knex) => {
  await knex.schema.alterTable('turnos', (t) => t.dropColumn('recordatorio_at'));
  await knex.schema.alterTable('notificaciones', (t) => {
    t.dropForeign(['cliente_id']);
    t.dropIndex(['tipo', 'created_at']);
    t.dropColumn('cliente_id');
    t.dropColumn('tipo');
  });
  await knex.schema.alterTable('planes_mantenimiento', (t) => t.dropColumn('automatico'));
};
