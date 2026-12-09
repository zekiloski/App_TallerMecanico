const { tabla, fk, dinero, cantidad, dropAll } = require('../helpers');

const TABLAS = [
  'estados_orden',
  'boxes',
  'servicios_catalogo',
  'checklists',
  'proveedores',
  'categorias_repuesto',
  'repuestos',
  'repuesto_equivalencias',
  'repuesto_compatibilidad',
  'stock_movimientos',
];

exports.up = async (knex) => {
  // Estados de la orden: el código es fijo (lo usa la lógica), el nombre es renombrable
  await tabla(knex, 'estados_orden', (t) => {
    t.string('codigo', 30).notNullable().unique();
    t.string('nombre', 60).notNullable();
    t.string('color', 20).notNullable().defaultTo('slate');
    t.integer('orden').notNullable().defaultTo(0);
    t.boolean('es_final').notNullable().defaultTo(false);
    t.boolean('activo').notNullable().defaultTo(true);
  });

  await tabla(knex, 'boxes', (t) => {
    t.string('nombre', 60).notNullable();
    t.string('tipo', 20).notNullable().defaultTo('box'); // box|elevador|fosa|box_grande
    t.json('familias'); // códigos de familia admitidos; null = todas
    t.integer('orden').notNullable().defaultTo(0);
    t.boolean('activo').notNullable().defaultTo(true);
  });

  await tabla(knex, 'servicios_catalogo', (t) => {
    t.string('nombre', 120).notNullable();
    t.string('categoria', 60);
    fk(t, 'familia_id', 'familias_vehiculo', { nullable: true, onDelete: 'SET NULL' });
    t.decimal('horas_estandar', 6, 2).notNullable().defaultTo(1);
    t.decimal('precio', 14, 2); // null = se calcula por horas × tarifa de la familia
    t.boolean('activo').notNullable().defaultTo(true);
  });

  await tabla(knex, 'checklists', (t) => {
    fk(t, 'familia_id', 'familias_vehiculo', { onDelete: 'CASCADE' });
    t.string('nombre', 100).notNullable();
    t.json('items'); // [{clave, etiqueta, tipo: ok_mal|si_no|nivel|texto}]
    t.boolean('activo').notNullable().defaultTo(true);
  });

  await tabla(knex, 'proveedores', (t) => {
    t.string('razon_social', 150).notNullable();
    t.string('cuit', 20);
    t.string('condicion_iva', 40);
    t.string('rubro', 80); // repuestos, lubricantes, tornería, rectificación...
    t.string('telefono', 40);
    t.string('email', 150);
    t.string('direccion', 200);
    t.string('contacto', 100);
    t.text('notas');
    t.boolean('activo').notNullable().defaultTo(true);
    t.index(['razon_social']);
  });

  await tabla(knex, 'categorias_repuesto', (t) => {
    t.string('nombre', 80).notNullable();
    fk(t, 'padre_id', 'categorias_repuesto', { nullable: true, onDelete: 'SET NULL' });
  });

  await tabla(knex, 'repuestos', (t) => {
    t.string('codigo_interno', 40).notNullable().unique();
    t.string('codigo_original', 60);
    t.string('descripcion', 200).notNullable();
    t.string('marca', 60);
    fk(t, 'categoria_id', 'categorias_repuesto', { nullable: true, onDelete: 'SET NULL' });
    t.string('unidad', 20).notNullable().defaultTo('unidad'); // unidad|litro|envase|kg|metro
    t.string('ubicacion', 60);
    t.string('moneda_costo', 3).notNullable().defaultTo('ARS');
    dinero(t, 'costo');
    t.decimal('margen_pct', 6, 2).notNullable().defaultTo(0);
    dinero(t, 'precio_venta'); // ARS, sin IVA
    t.decimal('alicuota_iva', 5, 2).notNullable().defaultTo(21);
    cantidad(t, 'stock_actual');
    cantidad(t, 'stock_minimo');
    t.boolean('activo').notNullable().defaultTo(true);
    t.index(['codigo_original']);
    t.index(['descripcion']);
  });

  await tabla(knex, 'repuesto_equivalencias', (t) => {
    fk(t, 'repuesto_id', 'repuestos', { onDelete: 'CASCADE' });
    t.string('codigo', 60).notNullable();
    t.string('marca', 60);
    fk(t, 'equivalente_id', 'repuestos', { nullable: true, onDelete: 'SET NULL' });
    t.index(['codigo']);
  });

  await tabla(knex, 'repuesto_compatibilidad', (t) => {
    fk(t, 'repuesto_id', 'repuestos', { onDelete: 'CASCADE' });
    fk(t, 'familia_id', 'familias_vehiculo', { nullable: true, onDelete: 'CASCADE' });
    t.string('marca', 60);
    t.string('modelo', 80);
    t.integer('anio_desde').unsigned();
    t.integer('anio_hasta').unsigned();
    t.index(['marca', 'modelo']);
  });

  await tabla(
    knex,
    'stock_movimientos',
    (t) => {
      fk(t, 'repuesto_id', 'repuestos');
      t.string('tipo', 20).notNullable(); // entrada|salida|ajuste
      t.decimal('cantidad', 12, 2).notNullable(); // con signo: + entra, - sale
      dinero(t, 'costo_unitario');
      t.decimal('stock_resultante', 12, 2).notNullable();
      t.string('ref_tipo', 20); // orden|compra|ajuste
      t.integer('ref_id').unsigned();
      fk(t, 'usuario_id', 'usuarios', { nullable: true, onDelete: 'SET NULL' });
      t.string('nota', 255);
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.index(['ref_tipo', 'ref_id']);
    },
    { timestamps: false }
  );
};

exports.down = (knex) => dropAll(knex, TABLAS);
