const jwt = require('jsonwebtoken');
const env = require('../config/env');
const db = require('../db/knex');
const { unauthorized, forbidden } = require('../utils/errors');
const { permisosDeRol } = require('../modules/usuarios/permisos.service');

const COOKIE = 'taller_token';

function cookieOpts() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProd,
    maxAge: env.JWT_EXPIRES_DAYS * 24 * 60 * 60 * 1000,
    path: '/',
  };
}

function firmarToken(usuario) {
  return jwt.sign({ sub: usuario.id, v: usuario.token_version }, env.JWT_SECRET, {
    expiresIn: `${env.JWT_EXPIRES_DAYS}d`,
  });
}

/** Carga req.user si hay una sesión válida; si no, sigue sin usuario */
async function cargarUsuario(req, _res, next) {
  const token = req.cookies?.[COOKIE];
  if (!token) return next();
  try {
    const payload = jwt.verify(token, env.JWT_SECRET);
    const u = await db('usuarios')
      .where({ id: payload.sub, activo: true })
      .first('id', 'nombre', 'email', 'rol', 'cliente_id', 'token_version');
    // token_version permite invalidar sesiones (cambio de clave, baja)
    if (u && u.token_version === payload.v) {
      u.permisos = await permisosDeRol(u.rol);
      req.user = u;
    }
  } catch {
    // token vencido o inválido: se ignora
  }
  next();
}

function requireAuth(req, _res, next) {
  if (!req.user) return next(unauthorized());
  next();
}

/** Exige al menos uno de los permisos indicados */
const requirePermiso =
  (...permisos) =>
  (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (req.user.rol === 'admin') return next();
    if (permisos.some((p) => req.user.permisos.includes(p))) return next();
    next(forbidden());
  };

const requireRol =
  (...roles) =>
  (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.rol)) return next(forbidden());
    next();
  };

module.exports = { COOKIE, cookieOpts, firmarToken, cargarUsuario, requireAuth, requirePermiso, requireRol };
