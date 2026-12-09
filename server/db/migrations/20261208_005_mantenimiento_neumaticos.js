const { tabla, fk, dinero, dropAll } = require('../helpers');

const TABLAS = [
  'planes_mantenimiento',
  'plan_tareas',
  'vehiculo_planes',
  'vehiculo_mantenimiento',
  'neumaticos',
  'neumatico_movimientos',
];

exports.up = async (knex) => {
  await tabla(knex, 'planes_mantenimiento', (t) => {
    t.string('nombre', 120).notNullable();
    fk(t, 'familia_id', 'familias_vehiculo', { onDelete: 'CASCADE' });
    t.string('marca', 60); // null = cualquier marca
    t.string('modelo', 80); // null = cualquier modelo
    t.text('descripcion');
    t.boolean('activo').notNullable().defaultTo(true);
  });

  // Disparadores: el que ocurra primero (km, horas o meses)
  await tabla(knex, 'plan_tareas', (t) => {
    fk(t, 'plan_id', 'planes_mantenimiento', { onDelete: 'CASCADE' });
    t.string('descripcion', 200).notNullable();
    fk(t, 'servicio_id', 'servicios_catalogo', { nullable: true, onDelete: 'SET NULL' });
    t.integer('cada_km').unsigned();
    t.integer('cada_horas').unsigned();
    t.integer('cada_meses').unsigned();
    t.integer('aviso_km').unsigned().notNullable().defaultTo(1000);
    t.integer('aviso_horas').unsigned().notNullable().defaultTo(50);
    t.integer('aviso_dias').unsigned().notNullable().defaultTo(30);
    t.integer('orden').notNullable().defaultTo(0);
  });

  // Qué planes tiene asignados cada vehículo (además del automático por familia/marca/modelo)
  await tabla(knex, 'vehiculo_planes', (t) => {
    fk(t, 'vehiculo_id', 'vehiculos', { onDelete: 'CASCADE' });
    fk(t, 'plan_id', 'planes_mantenimiento', { onDelete: 'CASCADE' });
    t.unique(['vehiculo_id', 'plan_id']);
  });

  // Estado calculado de cada tarea para cada vehículo
  await tabla(knex, 'vehiculo_mantenimiento', (t) => {
    fk(t, 'vehiculo_id', 'vehiculos', { onDelete: 'CASCADE' });
    fk(t, 'plan_tarea_id', 'plan_tareas', { onDelete: 'CASCADE' });
    t.integer('ultimo_km').unsigned();
    t.decimal('ultimas_horas', 10, 1);
    t.date('ultima_fecha');
    t.integer('proximo_km').unsigned();
    t.decimal('proximas_horas', 10, 1);
    t.date('proxima_fecha');
    t.string('estado', 20).notNullable().defaultTo('ok'); // ok|proximo|vencido
    fk(t, 'ultima_orden_id', 'ordenes', { nullable: true, onDelete: 'SET NULL' });
    t.unique(['vehiculo_id', 'plan_tarea_id']);
    t.index(['estado']);
  });

  await tabla(knex, 'neumaticos', (t) => {
    t.string('codigo', 40).notNullable().unique(); // código interno / fuego
    t.string('marca', 60);
    t.string('modelo', 80);
    t.string('medida', 40).notNullable(); // 295/80 R22.5
    t.string('serie_dot', 60);
    t.string('estado', 20).notNullable().defaultTo('stock'); // stock|montado|recapado|descartado
    t.decimal('profundidad_inicial', 5, 1);
    t.decimal('profundidad_actual', 5, 1);
    t.integer('cant_recapados').unsigned().notNullable().defaultTo(0);
    dinero(t, 'costo');
    fk(t, 'cliente_id', 'clientes', { nullable: true, onDelete: 'SET NULL' }); // dueño (flota)
    fk(t, 'vehiculo_id', 'vehiculos', { nullable: true, onDelete: 'SET NULL' });
    t.string('posicion', 10); // E1-I, E2-DE, AUX...
    t.integer('km_montaje').unsigned();
    t.decimal('horas_montaje', 10, 1);
    t.integer('km_acumulados').unsigned().notNullable().defaultTo(0);
    t.index(['vehiculo_id']);
  });

  await tabla(
    knex,
    'neumatico_movimientos',
    (t) => {
      fk(t, 'neumatico_id', 'neumaticos', { onDelete: 'CASCADE' });
      t.string('tipo', 20).notNullable(); // montaje|desmontaje|rotacion|recapado|medicion|descarte
      fk(t, 'vehiculo_id', 'vehiculos', { nullable: true, onDelete: 'SET NULL' });
      t.string('posicion_origen', 10);
      t.string('posicion_destino', 10);
      t.integer('km').unsigned();
      t.decimal('horas', 10, 1);
      t.decimal('profundidad', 5, 1);
      fk(t, 'orden_id', 'ordenes', { nullable: true, onDelete: 'SET NULL' });
      fk(t, 'usuario_id', 'usuarios', { nullable: true, onDelete: 'SET NULL' });
      t.datetime('fecha').notNullable().defaultTo(knex.fn.now());
      t.string('notas', 255);
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    },
    { timestamps: false }
  );
};

exports.down = (knex) => dropAll(knex, TABLAS);
