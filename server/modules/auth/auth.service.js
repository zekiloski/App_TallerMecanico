const bcrypt = require('bcryptjs');
const db = require('../../db/knex');
const { unauthorized, badRequest } = require('../../utils/errors');
const { permisosDeRol } = require('../usuarios/permisos.service');

const HASH_ROUNDS = 10;
// Hash real para comparar cuando el email no existe (tarda lo mismo)
const HASH_FALSO = bcrypt.hashSync('usuario-inexistente', HASH_ROUNDS);

const hashPassword = (plain) => bcrypt.hash(plain, HASH_ROUNDS);

async function login(email, password) {
  const u = await db('usuarios').where({ email: email.toLowerCase().trim() }).first();
  // Comparamos igual aunque no exista, para no revelar qué emails están registrados
  const ok = await bcrypt.compare(password, u?.password_hash || HASH_FALSO);
  if (!u || !ok) throw unauthorized('Email o contraseña incorrectos');
  if (!u.activo) throw unauthorized('Tu usuario está desactivado. Hablá con el administrador.');
  await db('usuarios').where({ id: u.id }).update({ ultimo_login: new Date() });
  return u;
}

async function perfil(usuarioId) {
  const u = await db('usuarios as u')
    .leftJoin('clientes as c', 'c.id', 'u.cliente_id')
    .where('u.id', usuarioId)
    .first('u.id', 'u.nombre', 'u.email', 'u.rol', 'u.telefono', 'u.cliente_id', 'c.nombre as cliente_nombre');
  if (!u) return null;
  u.permisos = await permisosDeRol(u.rol);
  return u;
}

async function cambiarPassword(usuarioId, actual, nueva) {
  const u = await db('usuarios').where({ id: usuarioId }).first();
  if (!(await bcrypt.compare(actual, u.password_hash))) {
    throw badRequest('La contraseña actual no es correcta', { actual: 'Incorrecta' });
  }
  await db('usuarios')
    .where({ id: usuarioId })
    .update({ password_hash: await hashPassword(nueva), token_version: u.token_version + 1 });
  return db('usuarios').where({ id: usuarioId }).first();
}

module.exports = { login, perfil, cambiarPassword, hashPassword };
