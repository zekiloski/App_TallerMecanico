const { tabla, fk, dinero, cantidad, dropAll } = require('../helpers');

const TABLAS = [
  'turnos',
  'ordenes',
  'presupuestos',
  'presupuesto_items',
  'orden_mecanicos',
  'orden_items',
  'orden_dtc',
  'orden_historial',
  'orden_tiempos',
  'siniestros',
  'recepciones',
  'lecturas',
  'compras',
  'compra_items',
];

/** Columnas comunes a las líneas de orden y de presupuesto */
function columnasItem(t) {
  t.string('tipo', 20).notNullable(); // mano_obra|repuesto|tercero
  t.string('descripcion', 255).notNullable();
  fk(t, 'servicio_id', 'servicios_catalogo', { nullable: true, onDelete: 'SET NULL' });
  fk(t, 'repuesto_id', 'repuestos', { nullable: true, onDelete: 'SET NULL' });
  fk(t, 'proveedor_id', 'proveedores', { nullable: true, onDelete: 'SET NULL' });
  fk(t, 'mecanico_id', 'usuarios', { nullable: true, onDelete: 'SET NULL' });
  t.decimal('cantidad', 12, 2).notNullable().defaultTo(1);
  dinero(t, 'precio_unitario'); // sin IVA
  dinero(t, 'costo_unitario');
  t.decimal('alicuota_iva', 5, 2).notNullable().defaultTo(21);
  t.decimal('descuento_pct', 5, 2).notNullable().defaultTo(0);
  dinero(t, 'subtotal'); // neto: cantidad × precio × (1 - desc)
  t.integer('orden_linea').notNullable().defaultTo(0);
}

function totales(t) {
  dinero(t, 'subtotal');
  dinero(t, 'iva');
  dinero(t, 'total');
}

exports.up = async (knex) => {
  await tabla(knex, 'turnos', (t) => {
    fk(t, 'cliente_id', 'clientes', { nullable: true, onDelete: 'SET NULL' });
    fk(t, 'vehiculo_id', 'vehiculos', { nullable: true, onDelete: 'SET NULL' });
    fk(t, 'box_id', 'boxes', { nullable: true, onDelete: 'SET NULL' });
    fk(t, 'servicio_id', 'servicios_catalogo', { nullable: true, onDelete: 'SET NULL' });
    t.datetime('inicio').notNullable();
    t.datetime('fin').notNullable();
    t.string('estado', 20).notNullable().defaultTo('pendiente'); // pendiente|confirmado|cancelado|convertido
    t.string('origen', 20).notNullable().defaultTo('taller'); // taller|portal
    t.string('contacto_nombre', 120); // turnos de gente aún no cargada
    t.string('contacto_telefono', 40);
    t.text('notas');
    t.index(['inicio']);
  });

  await tabla(knex, 'ordenes', (t) => {
    t.integer('numero').unsigned().notNullable().unique();
    fk(t, 'cliente_id', 'clientes');
    fk(t, 'vehiculo_id', 'vehiculos');
    fk(t, 'centro_costo_id', 'centros_costo', { nullable: true, onDelete: 'SET NULL' });
    t.string('tipo', 20).notNullable().defaultTo('reparacion'); // service|reparacion|diagnostico|garantia|siniestro|auxilio
    t.string('prioridad', 10).notNullable().defaultTo('normal'); // normal|alta|urgente
    fk(t, 'estado_id', 'estados_orden');
    fk(t, 'box_id', 'boxes', { nullable: true, onDelete: 'SET NULL' });
    fk(t, 'turno_id', 'turnos', { nullable: true, onDelete: 'SET NULL' });
    t.text('problema_reportado');
    t.text('diagnostico');
    t.integer('km_ingreso').unsigned();
    t.decimal('horas_ingreso', 10, 1);
    t.integer('km_egreso').unsigned();
    t.decimal('horas_egreso', 10, 1);
    t.text('recomendaciones');
    t.integer('proximo_km').unsigned();
    t.decimal('proximas_horas', 10, 1);
    t.date('proxima_fecha');
    t.datetime('fecha_ingreso').notNullable().defaultTo(knex.fn.now());
    t.datetime('fecha_prometida');
    t.datetime('fecha_entrega');
    t.string('moneda', 3).notNullable().defaultTo('ARS');
    totales(t);
    t.string('token_seguimiento', 64).unique();
    fk(t, 'creado_por', 'usuarios', { nullable: true, onDelete: 'SET NULL' });
    t.index(['estado_id']);
    t.index(['fecha_ingreso']);
  });

  await tabla(knex, 'presupuestos', (t) => {
    t.integer('numero').unsigned().notNullable();
    t.integer('version').unsigned().notNullable().defaultTo(1);
    fk(t, 'presupuesto_origen_id', 'presupuestos', { nullable: true, onDelete: 'SET NULL' });
    fk(t, 'orden_id', 'ordenes', { nullable: true, onDelete: 'SET NULL' });
    fk(t, 'cliente_id', 'clientes');
    fk(t, 'vehiculo_id', 'vehiculos', { nullable: true, onDelete: 'SET NULL' });
    t.string('estado', 20).notNullable().defaultTo('borrador'); // borrador|enviado|aprobado|aprobado_parcial|rechazado|vencido|reemplazado
    t.date('fecha_vencimiento');
    t.string('token', 64).unique();
    totales(t);
    t.string('aprobado_via', 20); // cliente|flota|automatico|taller
    fk(t, 'aprobado_por_usuario_id', 'usuarios', { nullable: true, onDelete: 'SET NULL' });
    t.datetime('fecha_respuesta');
    t.text('notas');
    fk(t, 'creado_por', 'usuarios', { nullable: true, onDelete: 'SET NULL' });
    t.unique(['numero', 'version']);
  });

  await tabla(knex, 'presupuesto_items', (t) => {
    fk(t, 'presupuesto_id', 'presupuestos', { onDelete: 'CASCADE' });
    columnasItem(t);
    t.string('estado', 20).notNullable().defaultTo('pendiente'); // pendiente|aprobado|rechazado
  });

  await tabla(knex, 'orden_mecanicos', (t) => {
    fk(t, 'orden_id', 'ordenes', { onDelete: 'CASCADE' });
    fk(t, 'usuario_id', 'usuarios', { onDelete: 'CASCADE' });
    t.boolean('principal').notNullable().defaultTo(false);
    t.unique(['orden_id', 'usuario_id']);
  });

  await tabla(knex, 'orden_items', (t) => {
    fk(t, 'orden_id', 'ordenes', { onDelete: 'CASCADE' });
    columnasItem(t);
    fk(t, 'presupuesto_item_id', 'presupuesto_items', { nullable: true, onDelete: 'SET NULL' });
  });

  await tabla(knex, 'orden_dtc', (t) => {
    fk(t, 'orden_id', 'ordenes', { onDelete: 'CASCADE' });
    t.string('codigo', 20).notNullable();
    t.string('descripcion', 255);
    t.string('sistema', 40); // motor, ABS, airbag, transmisión...
    t.string('estado', 20).notNullable().defaultTo('activo'); // activo|pendiente|borrado
    t.index(['codigo']);
  });

  await tabla(
    knex,
    'orden_historial',
    (t) => {
      fk(t, 'orden_id', 'ordenes', { onDelete: 'CASCADE' });
      fk(t, 'estado_id', 'estados_orden');
      fk(t, 'usuario_id', 'usuarios', { nullable: true, onDelete: 'SET NULL' });
      t.string('nota', 255);
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    },
    { timestamps: false }
  );

  await tabla(knex, 'orden_tiempos', (t) => {
    fk(t, 'orden_id', 'ordenes', { onDelete: 'CASCADE' });
    fk(t, 'mecanico_id', 'usuarios');
    t.datetime('inicio').notNullable();
    t.datetime('fin');
    t.integer('minutos').unsigned();
    t.string('nota', 255);
    t.index(['mecanico_id', 'inicio']);
  });

  await tabla(knex, 'siniestros', (t) => {
    fk(t, 'orden_id', 'ordenes', { onDelete: 'CASCADE' });
    t.string('aseguradora', 120).notNullable();
    t.string('nro_siniestro', 60);
    t.string('poliza', 60);
    dinero(t, 'franquicia');
    dinero(t, 'monto_aseguradora');
    dinero(t, 'monto_cliente');
    t.string('perito', 120);
    t.string('estado', 30).notNullable().defaultTo('denunciado'); // denunciado|peritado|aprobado|cobrado
    t.unique(['orden_id']);
  });

  await tabla(knex, 'recepciones', (t) => {
    fk(t, 'orden_id', 'ordenes', { onDelete: 'CASCADE' });
    fk(t, 'vehiculo_id', 'vehiculos');
    t.datetime('fecha').notNullable().defaultTo(knex.fn.now());
    t.integer('km').unsigned();
    t.decimal('horas', 10, 1);
    t.string('nivel_combustible', 10); // 0, 1/4, 1/2, 3/4, 1
    fk(t, 'checklist_id', 'checklists', { nullable: true, onDelete: 'SET NULL' });
    t.json('checklist_resultado');
    t.json('danos'); // [{x, y, tipo, nota}] en % sobre la silueta
    t.string('silueta', 30);
    t.text('observaciones');
    fk(t, 'firma_archivo_id', 'archivos', { nullable: true, onDelete: 'SET NULL' });
    t.string('entregado_por', 120);
    fk(t, 'usuario_id', 'usuarios', { nullable: true, onDelete: 'SET NULL' });
    t.unique(['orden_id']);
  });

  await tabla(
    knex,
    'lecturas',
    (t) => {
      fk(t, 'vehiculo_id', 'vehiculos', { onDelete: 'CASCADE' });
      t.datetime('fecha').notNullable().defaultTo(knex.fn.now());
      t.integer('km').unsigned();
      t.decimal('horas', 10, 1);
      t.string('origen', 20).notNullable().defaultTo('taller'); // taller|orden|portal|flota
      fk(t, 'usuario_id', 'usuarios', { nullable: true, onDelete: 'SET NULL' });
      fk(t, 'orden_id', 'ordenes', { nullable: true, onDelete: 'SET NULL' });
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.index(['vehiculo_id', 'fecha']);
    },
    { timestamps: false }
  );

  await tabla(knex, 'compras', (t) => {
    t.integer('numero').unsigned().notNullable().unique();
    fk(t, 'proveedor_id', 'proveedores');
    t.string('estado', 20).notNullable().defaultTo('borrador'); // borrador|enviada|recibida_parcial|recibida|cancelada
    t.date('fecha').notNullable();
    t.boolean('urgente').notNullable().defaultTo(false);
    fk(t, 'orden_id', 'ordenes', { nullable: true, onDelete: 'SET NULL' });
    t.string('moneda', 3).notNullable().defaultTo('ARS');
    dinero(t, 'total');
    t.text('notas');
    fk(t, 'creado_por', 'usuarios', { nullable: true, onDelete: 'SET NULL' });
  });

  await tabla(knex, 'compra_items', (t) => {
    fk(t, 'compra_id', 'compras', { onDelete: 'CASCADE' });
    fk(t, 'repuesto_id', 'repuestos', { nullable: true, onDelete: 'SET NULL' });
    t.string('descripcion', 200).notNullable();
    cantidad(t, 'cantidad');
    cantidad(t, 'cantidad_recibida');
    dinero(t, 'costo_unitario');
  });
};

exports.down = (knex) => dropAll(knex, TABLAS);
