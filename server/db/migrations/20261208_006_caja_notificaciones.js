const { tabla, fk, dinero, dropAll } = require('../helpers');

const TABLAS = ['cajas', 'caja_movimientos', 'comprobantes', 'cobros', 'cc_movimientos', 'notificaciones'];

exports.up = async (knex) => {
  await tabla(knex, 'cajas', (t) => {
    t.date('fecha').notNullable();
    fk(t, 'abierta_por', 'usuarios', { nullable: true, onDelete: 'SET NULL' });
    dinero(t, 'monto_apertura');
    fk(t, 'cerrada_por', 'usuarios', { nullable: true, onDelete: 'SET NULL' });
    t.decimal('monto_declarado', 14, 2);
    t.decimal('monto_sistema', 14, 2);
    t.decimal('diferencia', 14, 2);
    t.datetime('fecha_cierre');
    t.string('estado', 20).notNullable().defaultTo('abierta'); // abierta|cerrada
    t.text('notas');
    t.index(['fecha']);
  });

  await tabla(knex, 'caja_movimientos', (t) => {
    fk(t, 'caja_id', 'cajas', { onDelete: 'CASCADE' });
    t.string('tipo', 10).notNullable(); // ingreso|egreso
    t.string('concepto', 200).notNullable();
    t.string('medio', 30).notNullable().defaultTo('efectivo');
    dinero(t, 'monto');
    fk(t, 'usuario_id', 'usuarios', { nullable: true, onDelete: 'SET NULL' });
  });

  // Preparada para factura electrónica AFIP/ARCA (cae, punto de venta, tipo)
  await tabla(knex, 'comprobantes', (t) => {
    t.string('tipo', 10).notNullable().defaultTo('X'); // X (interno)|A|B|C|NCA|NCB|NCC
    t.integer('punto_venta').unsigned().notNullable().defaultTo(1);
    t.integer('numero').unsigned().notNullable();
    fk(t, 'cliente_id', 'clientes');
    fk(t, 'orden_id', 'ordenes', { nullable: true, onDelete: 'SET NULL' });
    t.date('fecha').notNullable();
    dinero(t, 'neto');
    dinero(t, 'iva');
    dinero(t, 'total');
    t.string('pagador', 20).notNullable().defaultTo('cliente'); // cliente|aseguradora
    t.string('cae', 20);
    t.date('cae_vencimiento');
    t.string('estado', 20).notNullable().defaultTo('emitido'); // emitido|anulado|pendiente_afip
    t.json('datos_afip');
    fk(t, 'usuario_id', 'usuarios', { nullable: true, onDelete: 'SET NULL' });
    t.unique(['tipo', 'punto_venta', 'numero']);
  });

  await tabla(knex, 'cobros', (t) => {
    fk(t, 'caja_id', 'cajas', { nullable: true, onDelete: 'SET NULL' });
    fk(t, 'cliente_id', 'clientes');
    fk(t, 'orden_id', 'ordenes', { nullable: true, onDelete: 'SET NULL' });
    fk(t, 'comprobante_id', 'comprobantes', { nullable: true, onDelete: 'SET NULL' });
    t.string('pagador', 20).notNullable().defaultTo('cliente'); // cliente|aseguradora
    t.string('medio', 30).notNullable(); // efectivo|transferencia|debito|credito|cheque|echeq|cuenta_corriente
    dinero(t, 'monto');
    t.integer('cuotas').unsigned().notNullable().defaultTo(1);
    t.string('referencia', 120); // nro de operación, banco y nro de cheque...
    t.date('fecha_cheque');
    t.datetime('fecha').notNullable().defaultTo(knex.fn.now());
    fk(t, 'usuario_id', 'usuarios', { nullable: true, onDelete: 'SET NULL' });
    t.boolean('anulado').notNullable().defaultTo(false);
    t.index(['fecha']);
  });

  await tabla(knex, 'cc_movimientos', (t) => {
    fk(t, 'cliente_id', 'clientes');
    t.string('tipo', 10).notNullable(); // debito|credito
    t.string('concepto', 200).notNullable();
    fk(t, 'orden_id', 'ordenes', { nullable: true, onDelete: 'SET NULL' });
    fk(t, 'comprobante_id', 'comprobantes', { nullable: true, onDelete: 'SET NULL' });
    fk(t, 'cobro_id', 'cobros', { nullable: true, onDelete: 'SET NULL' });
    dinero(t, 'monto');
    t.date('fecha').notNullable();
    t.date('fecha_vencimiento');
    t.index(['cliente_id', 'fecha']);
  });

  await tabla(knex, 'notificaciones', (t) => {
    t.string('canal', 20).notNullable(); // whatsapp|email
    t.string('destino', 150).notNullable();
    t.string('asunto', 200);
    t.text('mensaje').notNullable();
    t.string('entidad', 50);
    t.integer('entidad_id').unsigned();
    t.string('estado', 20).notNullable().defaultTo('generada'); // generada|enviada|error
    t.string('error', 255);
    fk(t, 'usuario_id', 'usuarios', { nullable: true, onDelete: 'SET NULL' });
    t.datetime('enviado_at');
    t.index(['entidad', 'entidad_id']);
  });
};

exports.down = (knex) => dropAll(knex, TABLAS);
