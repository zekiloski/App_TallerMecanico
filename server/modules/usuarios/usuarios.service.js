const db = require('../../db/knex');
const { paginate, likeEscape } = require('../../utils/db-utils');
const { notFound, badRequest, conflict } = require('../../utils/errors');
const { hashPassword } = require('../auth/auth.service');

const CAMPOS = [
  'u.id',
  'u.nombre',
  'u.email',
  'u.rol',
  'u.telefono',
  'u.cliente_id',
  'u.activo',
  'u.ultimo_login',
  'u.created_at',
  'c.nombre as cliente_nombre',
];

function listar({ q, rol, activo, page, pageSize }) {
  const query = db('usuarios as u').leftJoin('clientes as c', 'c.id', 'u.cliente_id').select(CAMPOS);
  if (q) {
    const like = `%${likeEscape(q)}%`;
    query.where((w) => w.where('u.nombre', 'like', like).orWhere('u.email', 'like', like));
  }
  if (rol) query.where('u.rol', rol);
  if (activo !== undefined) query.where('u.activo', activo);
  query.orderBy('u.nombre');
  return paginate(query, { page, pageSize });
}

async function obtener(id) {
  const u = await db('usuarios as u').leftJoin('clientes as c', 'c.id', 'u.cliente_id').where('u.id', id).first(CAMPOS);
  if (!u) throw notFound('Usuario no encontrado');
  return u;
}

function validarCliente(datos) {
  if (['flota', 'cliente'].includes(datos.rol) && !datos.cliente_id) {
    throw badRequest('Revisá los datos', { cliente_id: 'Elegí el cliente al que pertenece' });
  }
  if (!['flota', 'cliente'].includes(datos.rol)) datos.cliente_id = null;
}

async function crear(datos) {
  validarCliente(datos);
  const existe = await db('usuarios').where({ email: datos.email }).first('id');
  if (existe) throw conflict('Ya hay un usuario con ese email');
  const { password, ...resto } = datos;
  const [id] = await db('usuarios').insert({ ...resto, password_hash: await hashPassword(password) });
  return obtener(id);
}

async function actualizar(id, datos, actor) {
  const actual = await obtener(id);
  if (datos.rol) validarCliente({ ...actual, ...datos });
  const cambiaRol = Boolean(datos.rol && datos.rol !== actual.rol);
  if (actor.id === Number(id) && (cambiaRol || datos.activo === false)) {
    throw badRequest('No podés cambiar tu propio rol ni desactivarte');
  }
  if (datos.email && datos.email !== actual.email) {
    const existe = await db('usuarios').where({ email: datos.email }).whereNot({ id }).first('id');
    if (existe) throw conflict('Ya hay un usuario con ese email');
  }
  const { password, ...resto } = datos;
  const cambios = { ...resto };
  if (password) cambios.password_hash = await hashPassword(password);
  // Si cambia la clave, el rol o se desactiva, se cierran sus sesiones abiertas
  if (password || datos.activo === false || cambiaRol) {
    cambios.token_version = db.raw('token_version + 1');
  }
  if (Object.keys(cambios).length) await db('usuarios').where({ id }).update(cambios);
  return obtener(id);
}

module.exports = { listar, obtener, crear, actualizar };
