const { tabla, fk, dinero, dropAll } = require('../helpers');

const TABLAS = [
  'configuracion',
  'secuencias',
  'familias_vehiculo',
  'tipos_vehiculo',
  'campos_personalizados',
  'clientes',
  'centros_costo',
  'usuarios',
  'responsables_flota',
  'permisos_rol',
  'auditoria',
  'archivos',
];

exports.up = async (knex) => {
  await tabla(knex, 'configuracion', (t) => {
    t.string('clave', 80).notNullable().unique();
    t.json('valor');
  });

  await tabla(
    knex,
    'secuencias',
    (t) => {
      t.string('clave', 40).notNullable().unique();
      t.integer('ultimo').unsigned().notNullable().defaultTo(0);
    },
    { timestamps: false }
  );

  // --- Familias de vehículos (configurables) ---
  await tabla(knex, 'familias_vehiculo', (t) => {
    t.string('codigo', 30).notNullable().unique();
    t.string('nombre', 60).notNullable();
    t.boolean('activa').notNullable().defaultTo(true);
    t.boolean('usa_km').notNullable().defaultTo(true);
    t.boolean('usa_horas').notNullable().defaultTo(false);
    dinero(t, 'tarifa_hora');
    t.string('silueta', 30).notNullable().defaultTo('auto');
    t.string('icono', 30);
    t.integer('orden').notNullable().defaultTo(0);
  });

  await tabla(knex, 'tipos_vehiculo', (t) => {
    fk(t, 'familia_id', 'familias_vehiculo', { onDelete: 'CASCADE' });
    t.string('nombre', 60).notNullable();
    t.boolean('activo').notNullable().defaultTo(true);
    t.unique(['familia_id', 'nombre']);
  });

  await tabla(knex, 'campos_personalizados', (t) => {
    fk(t, 'familia_id', 'familias_vehiculo', { onDelete: 'CASCADE' });
    t.string('clave', 50).notNullable();
    t.string('etiqueta', 80).notNullable();
    t.string('tipo', 20).notNullable().defaultTo('texto'); // texto|numero|select|booleano|fecha
    t.json('opciones');
    t.boolean('requerido').notNullable().defaultTo(false);
    t.integer('orden').notNullable().defaultTo(0);
    t.boolean('activo').notNullable().defaultTo(true);
    t.unique(['familia_id', 'clave']);
  });

  // --- Clientes y flotas ---
  await tabla(knex, 'clientes', (t) => {
    t.string('tipo', 20).notNullable().defaultTo('particular'); // particular|empresa
    t.string('nombre', 150).notNullable(); // nombre y apellido o razón social
    t.string('nombre_fantasia', 150);
    t.string('doc_tipo', 10); // DNI|CUIT|CUIL
    t.string('doc_numero', 20);
    t.string('condicion_iva', 40).defaultTo('consumidor_final');
    t.string('telefono', 40);
    t.string('whatsapp', 40);
    t.string('email', 150);
    t.string('direccion', 200);
    t.string('localidad', 100);
    t.string('provincia', 100);
    dinero(t, 'limite_aprobacion_auto');
    t.integer('dias_cc').notNullable().defaultTo(0);
    dinero(t, 'limite_credito');
    t.text('notas');
    t.boolean('activo').notNullable().defaultTo(true);
    t.index(['nombre']);
    t.index(['doc_numero']);
    t.index(['tipo']);
  });

  await tabla(knex, 'centros_costo', (t) => {
    fk(t, 'cliente_id', 'clientes', { onDelete: 'CASCADE' });
    t.string('nombre', 100).notNullable();
    t.string('direccion', 200);
    t.boolean('activo').notNullable().defaultTo(true);
  });

  await tabla(knex, 'usuarios', (t) => {
    t.string('nombre', 120).notNullable();
    t.string('email', 150).notNullable().unique();
    t.string('password_hash', 100).notNullable();
    t.string('rol', 20).notNullable(); // admin|administracion|jefe_taller|mecanico|flota|cliente
    t.string('telefono', 40);
    fk(t, 'cliente_id', 'clientes', { nullable: true, onDelete: 'SET NULL' });
    t.boolean('activo').notNullable().defaultTo(true);
    t.datetime('ultimo_login');
    t.integer('token_version').unsigned().notNullable().defaultTo(0);
    t.index(['rol']);
  });

  await tabla(knex, 'responsables_flota', (t) => {
    fk(t, 'cliente_id', 'clientes', { onDelete: 'CASCADE' });
    fk(t, 'usuario_id', 'usuarios', { onDelete: 'CASCADE' });
    fk(t, 'centro_costo_id', 'centros_costo', { nullable: true, onDelete: 'SET NULL' });
    dinero(t, 'limite_aprobacion');
    t.boolean('recibe_avisos').notNullable().defaultTo(true);
    t.unique(['cliente_id', 'usuario_id']);
  });

  await tabla(knex, 'permisos_rol', (t) => {
    t.string('rol', 20).notNullable();
    t.string('permiso', 60).notNullable();
    t.boolean('permitido').notNullable().defaultTo(true);
    t.unique(['rol', 'permiso']);
  });

  await tabla(
    knex,
    'auditoria',
    (t) => {
      fk(t, 'usuario_id', 'usuarios', { nullable: true, onDelete: 'SET NULL' });
      t.string('accion', 40).notNullable();
      t.string('entidad', 50).notNullable();
      t.integer('entidad_id').unsigned();
      t.json('detalle');
      t.string('ip', 60);
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.index(['entidad', 'entidad_id']);
      t.index(['created_at']);
    },
    { timestamps: false }
  );

  await tabla(knex, 'archivos', (t) => {
    t.string('entidad', 50).notNullable();
    t.integer('entidad_id').unsigned();
    t.string('categoria', 30).notNullable().defaultTo('foto'); // foto|documento|firma|logo
    t.string('ruta', 255).notNullable();
    t.string('nombre_original', 255);
    t.string('mime', 100);
    t.integer('tamano').unsigned();
    fk(t, 'usuario_id', 'usuarios', { nullable: true, onDelete: 'SET NULL' });
    t.index(['entidad', 'entidad_id']);
  });
};

exports.down = (knex) => dropAll(knex, TABLAS);
