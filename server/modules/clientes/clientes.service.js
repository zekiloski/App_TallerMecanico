const db = require('../../db/knex');
const { paginate, likeEscape } = require('../../utils/db-utils');
const { notFound, conflict, badRequest } = require('../../utils/errors');
const { hashPassword } = require('../auth/auth.service');

const SALDO_SQL = `(SELECT COALESCE(SUM(CASE WHEN m.tipo = 'debito' THEN m.monto ELSE -m.monto END), 0)
  FROM cc_movimientos m WHERE m.cliente_id = c.id)`;

const normalizarDoc = (s) => (s ? String(s).replace(/[^\dA-Za-z]/g, '') : s);

function listar({ q, tipo, activo, page, pageSize }) {
  const query = db('clientes as c').select(
    'c.id',
    'c.tipo',
    'c.nombre',
    'c.nombre_fantasia',
    'c.doc_tipo',
    'c.doc_numero',
    'c.telefono',
    'c.whatsapp',
    'c.email',
    'c.localidad',
    'c.activo',
    db.raw('(SELECT COUNT(*) FROM vehiculos v WHERE v.cliente_id = c.id AND v.activo = 1) as vehiculos'),
    db.raw(`${SALDO_SQL} as saldo`)
  );
  if (q) {
    const like = `%${likeEscape(q)}%`;
    const doc = normalizarDoc(q);
    query.where((w) => {
      w.where('c.nombre', 'like', like)
        .orWhere('c.nombre_fantasia', 'like', like)
        .orWhere('c.telefono', 'like', like)
        .orWhere('c.email', 'like', like);
      if (doc) w.orWhere('c.doc_numero', 'like', `%${likeEscape(doc)}%`);
      // También por patente de alguno de sus vehículos
      w.orWhereExists(
        db('vehiculos as v')
          .whereRaw('v.cliente_id = c.id')
          .where(db.raw("REPLACE(REPLACE(v.dominio, ' ', ''), '-', '')"), 'like', `%${likeEscape(q.replace(/[\s-]/g, ''))}%`)
      );
    });
  }
  if (tipo) query.where('c.tipo', tipo);
  query.where('c.activo', activo ?? true);
  query.orderBy('c.nombre');
  return paginate(query, { page, pageSize });
}

async function obtener(id) {
  const c = await db('clientes as c').where('c.id', id).first('c.*', db.raw(`${SALDO_SQL} as saldo`));
  if (!c) throw notFound('Cliente no encontrado');
  c.saldo = Number(c.saldo);

  const [centros, responsables, vehiculos, ordenes, accesos] = await Promise.all([
    db('centros_costo').where({ cliente_id: id }).orderBy('nombre'),
    db('responsables_flota as r')
      .join('usuarios as u', 'u.id', 'r.usuario_id')
      .leftJoin('centros_costo as cc', 'cc.id', 'r.centro_costo_id')
      .where('r.cliente_id', id)
      .orderBy('u.nombre')
      .select(
        'r.id',
        'r.usuario_id',
        'r.centro_costo_id',
        'r.limite_aprobacion',
        'r.recibe_avisos',
        'u.nombre',
        'u.email',
        'u.telefono',
        'u.activo',
        'u.ultimo_login',
        'cc.nombre as centro_costo'
      ),
    db('vehiculos as v')
      .join('familias_vehiculo as f', 'f.id', 'v.familia_id')
      .leftJoin('centros_costo as cc', 'cc.id', 'v.centro_costo_id')
      .where('v.cliente_id', id)
      .orderBy([{ column: 'v.activo', order: 'desc' }, 'v.dominio'])
      .select(
        'v.id',
        'v.dominio',
        'v.marca',
        'v.modelo',
        'v.anio',
        'v.km_actual',
        'v.horas_actual',
        'v.activo',
        'f.codigo as familia',
        'cc.nombre as centro_costo'
      ),
    db('ordenes as o')
      .join('vehiculos as v', 'v.id', 'o.vehiculo_id')
      .join('estados_orden as e', 'e.id', 'o.estado_id')
      .where('o.cliente_id', id)
      .orderBy('o.fecha_ingreso', 'desc')
      .limit(15)
      .select('o.id', 'o.numero', 'o.fecha_ingreso', 'o.total', 'o.tipo', 'v.dominio', 'v.marca', 'v.modelo', 'e.nombre as estado', 'e.color as estado_color'),
    // Usuarios del portal para clientes particulares
    db('usuarios').where({ cliente_id: id, rol: 'cliente' }).orderBy('nombre').select('id', 'nombre', 'email', 'telefono', 'activo', 'ultimo_login'),
  ]);
  return { ...c, centros, responsables, vehiculos, ordenes, accesos_portal: accesos };
}

async function verificarDocumento(doc, exceptoId) {
  if (!doc) return;
  const q = db('clientes').where({ doc_numero: doc });
  if (exceptoId) q.whereNot({ id: exceptoId });
  const otro = await q.first('id', 'nombre');
  if (otro) throw conflict(`Ya existe un cliente con ese documento: ${otro.nombre}`);
}

/** Las columnas numéricas de cuenta corriente son NOT NULL: vacío = 0 */
function numerosEnCero(datos) {
  for (const k of ['limite_aprobacion_auto', 'dias_cc', 'limite_credito']) {
    if (k in datos && datos[k] == null) datos[k] = 0;
  }
  return datos;
}

async function crear(datos) {
  numerosEnCero(datos);
  datos.doc_numero = normalizarDoc(datos.doc_numero);
  await verificarDocumento(datos.doc_numero);
  const [id] = await db('clientes').insert(datos);
  return obtener(id);
}

async function actualizar(id, datos) {
  await obtener(id);
  numerosEnCero(datos);
  if ('doc_numero' in datos) {
    datos.doc_numero = normalizarDoc(datos.doc_numero);
    await verificarDocumento(datos.doc_numero, id);
  }
  await db('clientes').where({ id }).update(datos);
  return obtener(id);
}

// ---- Centros de costo ----
async function guardarCentro(clienteId, centroId, datos) {
  await obtener(clienteId);
  if (centroId) {
    const n = await db('centros_costo').where({ id: centroId, cliente_id: clienteId }).update(datos);
    if (!n) throw notFound('Centro de costo no encontrado');
    return centroId;
  }
  const [id] = await db('centros_costo').insert({ ...datos, cliente_id: clienteId });
  return id;
}

async function eliminarCentro(clienteId, centroId) {
  const n = await db('centros_costo').where({ id: centroId, cliente_id: clienteId }).del();
  if (!n) throw notFound('Centro de costo no encontrado');
}

// ---- Responsables de flota (usuarios con rol "flota") ----
async function crearResponsable(clienteId, datos) {
  const cliente = await obtener(clienteId);
  if (cliente.tipo !== 'empresa') throw badRequest('Solo las empresas/flotas tienen responsables');
  if (await db('usuarios').where({ email: datos.email }).first('id')) {
    throw conflict('Ya hay un usuario con ese email');
  }
  return db.transaction(async (trx) => {
    const [usuarioId] = await trx('usuarios').insert({
      nombre: datos.nombre,
      email: datos.email,
      telefono: datos.telefono,
      rol: 'flota',
      cliente_id: clienteId,
      password_hash: await hashPassword(datos.password),
    });
    const [id] = await trx('responsables_flota').insert({
      cliente_id: clienteId,
      usuario_id: usuarioId,
      centro_costo_id: datos.centro_costo_id,
      limite_aprobacion: datos.limite_aprobacion ?? 0,
      recibe_avisos: datos.recibe_avisos ?? true,
    });
    return id;
  });
}

async function actualizarResponsable(clienteId, respId, datos) {
  const r = await db('responsables_flota').where({ id: respId, cliente_id: clienteId }).first();
  if (!r) throw notFound('Responsable no encontrado');
  const { nombre, telefono, activo, password, ...resp } = datos;
  if ('limite_aprobacion' in resp && resp.limite_aprobacion == null) resp.limite_aprobacion = 0;
  await db.transaction(async (trx) => {
    if (Object.keys(resp).length) await trx('responsables_flota').where({ id: respId }).update(resp);
    const u = {};
    if (nombre !== undefined) u.nombre = nombre;
    if (telefono !== undefined) u.telefono = telefono;
    if (activo !== undefined) u.activo = activo;
    if (password) u.password_hash = await hashPassword(password);
    if (password || activo === false) u.token_version = trx.raw('token_version + 1');
    if (Object.keys(u).length) await trx('usuarios').where({ id: r.usuario_id }).update(u);
  });
}

/** Acceso al portal para un cliente particular (usuario con rol "cliente") */
async function crearAccesoPortal(clienteId, datos) {
  await obtener(clienteId);
  if (await db('usuarios').where({ email: datos.email }).first('id')) throw conflict('Ya hay un usuario con ese email');
  const [id] = await db('usuarios').insert({
    nombre: datos.nombre,
    email: datos.email,
    telefono: datos.telefono,
    rol: 'cliente',
    cliente_id: clienteId,
    password_hash: await hashPassword(datos.password),
  });
  return id;
}

async function actualizarAccesoPortal(clienteId, usuarioId, { activo, password }) {
  const u = await db('usuarios').where({ id: usuarioId, cliente_id: clienteId, rol: 'cliente' }).first('id');
  if (!u) throw notFound('Acceso no encontrado');
  const cambios = {};
  if (activo !== undefined) cambios.activo = activo;
  if (password) cambios.password_hash = await hashPassword(password);
  if (password || activo === false) cambios.token_version = db.raw('token_version + 1');
  if (Object.keys(cambios).length) await db('usuarios').where({ id: u.id }).update(cambios);
}

module.exports = {
  crearAccesoPortal,
  actualizarAccesoPortal,
  listar,
  obtener,
  crear,
  actualizar,
  guardarCentro,
  eliminarCentro,
  crearResponsable,
  actualizarResponsable,
};
