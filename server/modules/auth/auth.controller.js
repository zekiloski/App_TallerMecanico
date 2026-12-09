const service = require('./auth.service');
const { COOKIE, cookieOpts, firmarToken } = require('../../middlewares/auth');
const { auditar } = require('../../utils/auditoria');

async function login(req, res) {
  const u = await service.login(req.body.email, req.body.password);
  res.cookie(COOKIE, firmarToken(u), cookieOpts());
  req.user = u;
  auditar(req, 'login', 'usuarios', u.id);
  res.json({ usuario: await service.perfil(u.id) });
}

function logout(req, res) {
  const { maxAge, ...opts } = cookieOpts();
  res.clearCookie(COOKIE, opts);
  res.json({ ok: true });
}

async function me(req, res) {
  res.json({ usuario: await service.perfil(req.user.id) });
}

async function cambiarPassword(req, res) {
  const u = await service.cambiarPassword(req.user.id, req.body.actual, req.body.nueva);
  // Se invalida el resto de las sesiones y se renueva la actual
  res.cookie(COOKIE, firmarToken(u), cookieOpts());
  auditar(req, 'cambiar_password', 'usuarios', u.id);
  res.json({ ok: true });
}

module.exports = { login, logout, me, cambiarPassword };
