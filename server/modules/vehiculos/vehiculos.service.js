const db = require('../../db/knex');
const mantenimiento = require('../mantenimiento/mantenimiento.service');
const { paginate, likeEscape, parseJson, toJson } = require('../../utils/db-utils');
const { notFound, conflict, badRequest } = require('../../utils/errors');
const archivos = require('../archivos/archivos.service');

const normalizarDominio = (d) => (d ? String(d).replace(/[\s.-]/g, '').toUpperCase() : null);

function estadoDocumento(fechaVto, diasAviso) {
  if (!fechaVto) return 'sin_fecha';
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const vto = new Date(`${String(fechaVto).slice(0, 10)}T00:00:00`);
  const dias = Math.round((vto - hoy) / 86400000);
  if (dias < 0) return 'vencido';
  if (dias <= diasAviso) return 'proximo';
  return 'ok';
}

// ---------------------------------------------------------------- listado
function listar({ q, familia, cliente_id, activo, page, pageSize }) {
  const query = db('vehiculos as v')
    .join('clientes as c', 'c.id', 'v.cliente_id')
    .join('familias_vehiculo as f', 'f.id', 'v.familia_id')
    .leftJoin('tipos_vehiculo as t', 't.id', 'v.tipo_id')
    .select(
      'v.id',
      'v.dominio',
      'v.marca',
      'v.modelo',
      'v.version',
      'v.anio',
      'v.km_actual',
      'v.horas_actual',
      'v.combustible',
      'v.activo',
      'v.cliente_id',
      'c.nombre as cliente',
      'c.tipo as cliente_tipo',
      'f.codigo as familia',
      'f.nombre as familia_nombre',
      't.nombre as tipo',
      // ¿Está ahora en el taller?
      db.raw(`(SELECT o.id FROM ordenes o JOIN estados_orden e ON e.id = o.estado_id
               WHERE o.vehiculo_id = v.id AND e.es_final = 0 ORDER BY o.id DESC LIMIT 1) as orden_abierta_id`),
      // Documentación vencida
      db.raw(`(SELECT COUNT(*) FROM vehiculo_documentos d WHERE d.vehiculo_id = v.id
               AND d.fecha_vencimiento < CURDATE()) as docs_vencidos`)
    );
  if (q) {
    const like = `%${likeEscape(q)}%`;
    const dom = likeEscape(normalizarDominio(q));
    query.where((w) =>
      w
        .where(db.raw("REPLACE(REPLACE(v.dominio, ' ', ''), '-', '')"), 'like', `%${dom}%`)
        .orWhere('v.vin', 'like', like)
        .orWhere('v.marca', 'like', like)
        .orWhere('v.modelo', 'like', like)
        .orWhere('c.nombre', 'like', like)
    );
  }
  if (familia) query.where('f.codigo', familia);
  if (cliente_id) query.where('v.cliente_id', cliente_id);
  query.where('v.activo', activo ?? true);
  query.orderBy('v.dominio');
  return paginate(query, { page, pageSize });
}

// ---------------------------------------------------------------- detalle
async function obtener(id) {
  const v = await db('vehiculos as v')
    .join('clientes as c', 'c.id', 'v.cliente_id')
    .join('familias_vehiculo as f', 'f.id', 'v.familia_id')
    .leftJoin('tipos_vehiculo as t', 't.id', 'v.tipo_id')
    .leftJoin('centros_costo as cc', 'cc.id', 'v.centro_costo_id')
    .where('v.id', id)
    .first(
      'v.*',
      'c.nombre as cliente',
      'c.tipo as cliente_tipo',
      'c.telefono as cliente_telefono',
      'c.whatsapp as cliente_whatsapp',
      'f.codigo as familia',
      'f.nombre as familia_nombre',
      'f.usa_km',
      'f.usa_horas',
      't.nombre as tipo',
      'cc.nombre as centro_costo'
    );
  if (!v) throw notFound('Vehículo no encontrado');
  v.datos_extra = parseJson(v.datos_extra, {});
  v.esquema_ejes = parseJson(v.esquema_ejes);

  const [documentos, vinculos, lecturas, ordenes, fallas, fotos] = await Promise.all([
    db('vehiculo_documentos as d')
      .join('tipos_documentacion as t', 't.id', 'd.tipo_documentacion_id')
      .where('d.vehiculo_id', id)
      .orderBy('d.fecha_vencimiento')
      .select('d.*', 't.nombre as tipo', 't.codigo as tipo_codigo', 't.dias_aviso'),
    db('vehiculo_vinculos as l')
      .join('vehiculos as tr', 'tr.id', 'l.tractor_id')
      .join('vehiculos as re', 're.id', 'l.remolque_id')
      .where((w) => w.where('l.tractor_id', id).orWhere('l.remolque_id', id))
      .orderBy('l.desde', 'desc')
      .select(
        'l.*',
        'tr.dominio as tractor_dominio',
        'tr.marca as tractor_marca',
        'tr.modelo as tractor_modelo',
        're.dominio as remolque_dominio',
        're.marca as remolque_marca',
        're.modelo as remolque_modelo'
      ),
    db('lecturas as l')
      .leftJoin('usuarios as u', 'u.id', 'l.usuario_id')
      .where('l.vehiculo_id', id)
      .orderBy([{ column: 'l.fecha', order: 'desc' }, { column: 'l.id', order: 'desc' }])
      .limit(20)
      .select('l.*', 'u.nombre as usuario'),
    db('ordenes as o')
      .join('estados_orden as e', 'e.id', 'o.estado_id')
      .where('o.vehiculo_id', id)
      .orderBy('o.fecha_ingreso', 'desc')
      .select(
        'o.id',
        'o.numero',
        'o.tipo',
        'o.fecha_ingreso',
        'o.fecha_entrega',
        'o.km_ingreso',
        'o.horas_ingreso',
        'o.problema_reportado',
        'o.total',
        'e.nombre as estado',
        'e.color as estado_color',
        'e.es_final'
      ),
    db('orden_dtc as d')
      .join('ordenes as o', 'o.id', 'd.orden_id')
      .where('o.vehiculo_id', id)
      .orderBy('o.fecha_ingreso', 'desc')
      .select('d.codigo', 'd.descripcion', 'd.estado', 'o.numero', 'o.fecha_ingreso'),
    archivos.listar('vehiculos', id),
  ]);

  return {
    ...v,
    documentos: documentos.map((d) => ({ ...d, estado: estadoDocumento(d.fecha_vencimiento, d.dias_aviso) })),
    vinculos,
    lecturas,
    ordenes,
    fallas,
    fotos,
  };
}

// ---------------------------------------------------------------- validaciones
/** Valida los campos personalizados de la familia y devuelve solo los conocidos */
async function validarDatosExtra(familiaId, datos = {}) {
  const campos = await db('campos_personalizados').where({ familia_id: familiaId, activo: true });
  const limpio = {};
  const errores = {};
  for (const c of campos) {
    let v = datos?.[c.clave];
    if (v === '' || v === undefined) v = null;
    if (v == null) {
      if (c.requerido) errores[`datos_extra.${c.clave}`] = `Completá "${c.etiqueta}"`;
      continue;
    }
    if (c.tipo === 'numero') {
      v = Number(v);
      if (!Number.isFinite(v)) errores[`datos_extra.${c.clave}`] = 'Tiene que ser un número';
    } else if (c.tipo === 'booleano') {
      v = v === true || v === 'true' || v === 1;
    } else if (c.tipo === 'select') {
      const ops = parseJson(c.opciones, []);
      if (!ops.includes(v)) errores[`datos_extra.${c.clave}`] = 'Opción inválida';
    } else {
      v = String(v).slice(0, 255);
    }
    limpio[c.clave] = v;
  }
  if (Object.keys(errores).length) throw badRequest('Revisá los datos técnicos', errores);
  return limpio;
}

async function validarRelaciones(d) {
  const cliente = await db('clientes').where({ id: d.cliente_id }).first('id');
  if (!cliente) throw badRequest('Revisá los datos', { cliente_id: 'Cliente inexistente' });
  const familia = await db('familias_vehiculo').where({ id: d.familia_id }).first('id');
  if (!familia) throw badRequest('Revisá los datos', { familia_id: 'Familia inexistente' });
  if (d.tipo_id) {
    const t = await db('tipos_vehiculo').where({ id: d.tipo_id, familia_id: d.familia_id }).first('id');
    if (!t) throw badRequest('Revisá los datos', { tipo_id: 'El tipo no corresponde a la familia' });
  }
  if (d.centro_costo_id) {
    const cc = await db('centros_costo').where({ id: d.centro_costo_id, cliente_id: d.cliente_id }).first('id');
    if (!cc) throw badRequest('Revisá los datos', { centro_costo_id: 'El centro de costo no es de este cliente' });
  }
}

async function verificarDominio(dominio, exceptoId) {
  if (!dominio) return;
  const q = db('vehiculos').where({ dominio, activo: true });
  if (exceptoId) q.whereNot({ id: exceptoId });
  if (await q.first('id')) throw conflict(`Ya hay un vehículo activo con el dominio ${dominio}`);
}

// ---------------------------------------------------------------- alta / edición
async function crear(datos, usuario) {
  const { km_actual, horas_actual, ...d } = datos;
  d.dominio = normalizarDominio(d.dominio);
  await validarRelaciones(d);
  await verificarDominio(d.dominio);
  d.datos_extra = toJson(await validarDatosExtra(d.familia_id, d.datos_extra));

  const id = await db.transaction(async (trx) => {
    const [nuevoId] = await trx('vehiculos').insert(d);
    if (km_actual != null || horas_actual != null) {
      await registrarLectura(nuevoId, { km: km_actual, horas: horas_actual, origen: 'taller' }, usuario, trx);
    }
    return nuevoId;
  });
  return obtener(id);
}

async function actualizar(id, datos) {
  const actual = await db('vehiculos').where({ id }).first();
  if (!actual) throw notFound('Vehículo no encontrado');
  // km/horas solo cambian mediante lecturas (quedan registradas)
  const { km_actual, horas_actual, ...d } = datos;
  if ('dominio' in d) {
    d.dominio = normalizarDominio(d.dominio);
    await verificarDominio(d.dominio, id);
  }
  const merged = { ...actual, ...d };
  if (d.cliente_id || d.familia_id || 'tipo_id' in d || 'centro_costo_id' in d) await validarRelaciones(merged);
  if ('datos_extra' in d || d.familia_id) {
    d.datos_extra = toJson(await validarDatosExtra(merged.familia_id, d.datos_extra ?? parseJson(actual.datos_extra, {})));
  }
  if (Object.keys(d).length) await db('vehiculos').where({ id }).update(d);
  if (d.familia_id || d.marca || d.modelo || 'activo' in d) await mantenimiento.recalcular({ vehiculoId: Number(id) });
  return obtener(id);
}

// ---------------------------------------------------------------- lecturas km / horas
/**
 * Registra una lectura de odómetro y/o horas de motor y actualiza el vehículo.
 * Rechaza lecturas menores a la actual salvo `forzar` (cambio de tablero).
 */
async function registrarLectura(vehiculoId, { km, horas, fecha, origen = 'taller', orden_id = null, forzar = false }, usuario, trx = db) {
  if (km == null && horas == null) return null;
  const v = await trx('vehiculos').where({ id: vehiculoId }).first('id', 'km_actual', 'horas_actual');
  if (!v) throw notFound('Vehículo no encontrado');
  if (!forzar) {
    const errores = {};
    if (km != null && v.km_actual != null && Number(km) < Number(v.km_actual)) {
      errores.km = `No puede ser menor a la última lectura (${v.km_actual} km)`;
    }
    if (horas != null && v.horas_actual != null && Number(horas) < Number(v.horas_actual)) {
      errores.horas = `No puede ser menor a la última lectura (${v.horas_actual} h)`;
    }
    if (Object.keys(errores).length) throw badRequest('La lectura es menor que la anterior', errores);
  }
  const f = fecha ? new Date(fecha) : new Date();
  const [id] = await trx('lecturas').insert({
    vehiculo_id: vehiculoId,
    fecha: f,
    km: km ?? null,
    horas: horas ?? null,
    origen,
    orden_id,
    usuario_id: usuario?.id ?? null,
  });
  const cambios = { fecha_ultima_lectura: f };
  if (km != null) cambios.km_actual = km;
  if (horas != null) cambios.horas_actual = horas;
  await trx('vehiculos').where({ id: vehiculoId }).update(cambios);
  // Con la lectura nueva se recalculan los próximos services
  await mantenimiento.recalcular({ vehiculoId }, trx);
  return id;
}

// ---------------------------------------------------------------- documentación
async function guardarDocumento(vehiculoId, docId, datos) {
  const v = await db('vehiculos as v')
    .join('familias_vehiculo as f', 'f.id', 'v.familia_id')
    .where('v.id', vehiculoId)
    .first('v.id', 'f.codigo');
  if (!v) throw notFound('Vehículo no encontrado');
  if (datos.tipo_documentacion_id) {
    const t = await db('tipos_documentacion').where({ id: datos.tipo_documentacion_id }).first();
    if (!t) throw badRequest('Tipo de documentación inválido');
    const fams = parseJson(t.familias);
    if (fams && !fams.includes(v.codigo)) throw badRequest(`"${t.nombre}" no aplica a esta familia de vehículos`);
  }
  if (docId) {
    const n = await db('vehiculo_documentos').where({ id: docId, vehiculo_id: vehiculoId }).update(datos);
    if (!n) throw notFound('Documento no encontrado');
    return Number(docId);
  }
  const [id] = await db('vehiculo_documentos').insert({ ...datos, vehiculo_id: vehiculoId });
  return id;
}

async function eliminarDocumento(vehiculoId, docId) {
  const n = await db('vehiculo_documentos').where({ id: docId, vehiculo_id: vehiculoId }).del();
  if (!n) throw notFound('Documento no encontrado');
}

// ---------------------------------------------------------------- tractor ↔ remolque
async function enganchar(tractorId, remolqueId, desde) {
  const [tr, re] = await Promise.all([
    db('vehiculos as v').join('familias_vehiculo as f', 'f.id', 'v.familia_id').where('v.id', tractorId).first('v.id', 'f.codigo'),
    db('vehiculos as v').join('familias_vehiculo as f', 'f.id', 'v.familia_id').where('v.id', remolqueId).first('v.id', 'f.codigo'),
  ]);
  if (!tr || !re) throw notFound('Vehículo no encontrado');
  if (re.codigo !== 'acoplado') throw badRequest('Solo se pueden enganchar acoplados o semirremolques');
  if (tr.codigo === 'acoplado') throw badRequest('Un acoplado no puede llevar otro como tractor');
  const fecha = desde || new Date().toISOString().slice(0, 10);
  await db.transaction(async (trx) => {
    // El remolque deja su enganche anterior
    await trx('vehiculo_vinculos').where({ remolque_id: remolqueId }).whereNull('hasta').update({ hasta: fecha });
    await trx('vehiculo_vinculos').insert({ tractor_id: tractorId, remolque_id: remolqueId, desde: fecha });
  });
}

async function desenganchar(vehiculoId, vinculoId) {
  const n = await db('vehiculo_vinculos')
    .where({ id: vinculoId })
    .where((w) => w.where('tractor_id', vehiculoId).orWhere('remolque_id', vehiculoId))
    .whereNull('hasta')
    .update({ hasta: new Date().toISOString().slice(0, 10) });
  if (!n) throw notFound('Vínculo activo no encontrado');
}

module.exports = {
  normalizarDominio,
  estadoDocumento,
  listar,
  obtener,
  crear,
  actualizar,
  registrarLectura,
  guardarDocumento,
  eliminarDocumento,
  enganchar,
  desenganchar,
};
