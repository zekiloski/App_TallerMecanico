const { tabla, fk, dropAll } = require('../helpers');

const TABLAS = ['vehiculos', 'vehiculo_vinculos', 'tipos_documentacion', 'vehiculo_documentos'];

exports.up = async (knex) => {
  await tabla(knex, 'vehiculos', (t) => {
    fk(t, 'cliente_id', 'clientes');
    fk(t, 'centro_costo_id', 'centros_costo', { nullable: true, onDelete: 'SET NULL' });
    fk(t, 'familia_id', 'familias_vehiculo');
    fk(t, 'tipo_id', 'tipos_vehiculo', { nullable: true, onDelete: 'SET NULL' });
    t.string('dominio', 15); // patente (los acoplados viejos o motos nuevas pueden no tener)
    t.string('marca', 60).notNullable();
    t.string('modelo', 80).notNullable();
    t.string('version', 100);
    t.integer('anio').unsigned();
    t.string('vin', 40);
    t.string('nro_motor', 40);
    t.string('combustible', 20); // nafta|diesel|gnc|nafta_gnc|hibrido|electrico
    t.string('color', 40);
    t.string('titular', 150);
    t.integer('km_actual').unsigned();
    t.decimal('horas_actual', 10, 1);
    t.datetime('fecha_ultima_lectura');
    t.json('datos_extra'); // valores de campos personalizados
    t.json('esquema_ejes'); // [{eje:1,tipo:"direccional",duales:false}, ...]
    fk(t, 'foto_id', 'archivos', { nullable: true, onDelete: 'SET NULL' });
    t.text('notas');
    t.boolean('activo').notNullable().defaultTo(true);
    t.index(['dominio']);
    t.index(['vin']);
    t.index(['marca', 'modelo']);
  });

  // Tractor ↔ acoplado/semirremolque, con historial de enganches
  await tabla(knex, 'vehiculo_vinculos', (t) => {
    fk(t, 'tractor_id', 'vehiculos', { onDelete: 'CASCADE' });
    fk(t, 'remolque_id', 'vehiculos', { onDelete: 'CASCADE' });
    t.date('desde').notNullable();
    t.date('hasta');
    t.string('notas', 255);
    t.index(['tractor_id', 'hasta']);
    t.index(['remolque_id', 'hasta']);
  });

  await tabla(knex, 'tipos_documentacion', (t) => {
    t.string('codigo', 30).notNullable().unique();
    t.string('nombre', 80).notNullable();
    t.json('familias'); // códigos de familia a los que aplica; null = todas
    t.integer('dias_aviso').notNullable().defaultTo(30);
    t.boolean('activo').notNullable().defaultTo(true);
  });

  await tabla(knex, 'vehiculo_documentos', (t) => {
    fk(t, 'vehiculo_id', 'vehiculos', { onDelete: 'CASCADE' });
    fk(t, 'tipo_documentacion_id', 'tipos_documentacion');
    t.string('numero', 60);
    t.string('entidad', 120); // aseguradora, planta VTV, taller GNC
    t.date('fecha_emision');
    t.date('fecha_vencimiento');
    t.string('notas', 255);
    t.index(['fecha_vencimiento']);
  });
};

exports.down = (knex) => dropAll(knex, TABLAS);
