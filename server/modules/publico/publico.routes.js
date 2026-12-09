/**
 * Rutas públicas (sin login), protegidas por un token largo y aleatorio.
 * Aprobación de presupuestos y seguimiento de órdenes.
 */
const { Router } = require('express');
const { z } = require('zod');
const rateLimit = require('express-rate-limit');
const validate = require('../../middlewares/validate');
const { txt } = require('../../utils/zod');
const { badRequest } = require('../../utils/errors');
const config = require('../configuracion/configuracion.service');
const presupuestos = require('../presupuestos/presupuestos.service');
const pdf = require('../presupuestos/presupuestos.pdf');
const portal = require('../portal/portal.service');
const archivos = require('../archivos/archivos.service');

const router = Router();

router.use(
  rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Demasiados pedidos. Esperá un minuto y probá de nuevo.' },
  })
);

const token = (r) => {
  const t = String(r.params.token || '');
  if (!/^[a-f0-9]{32,64}$/.test(t)) throw badRequest('Link inválido');
  return t;
};

router.get('/presupuestos/:token', async (r, res) => {
  const [presupuesto, publica] = await Promise.all([presupuestos.porToken(token(r)), config.publica()]);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ presupuesto, taller: publica.taller });
});

router.post(
  '/presupuestos/:token/responder',
  validate(z.object({ decisiones: presupuestos.decisiones, comentario: txt(1000), nombre: txt(120) })),
  async (r, res) => {
    res.json(await presupuestos.responderPublico(token(r), r.body, r.ip));
  }
);

router.get('/presupuestos/:token/pdf', async (r, res) => {
  const p = await presupuestos.porToken(token(r));
  await pdf.enviar(res, `Presupuesto-${p.numero}.pdf`, (doc, ctx) => pdf.dibujarPresupuesto(doc, p, ctx));
});

// ---------------------------------------------------------------- seguimiento de la orden
router.get('/seguimiento/:token', async (r, res) => {
  const [datos, publica] = await Promise.all([portal.seguimiento(token(r)), config.publica()]);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ ...datos, taller: publica.taller });
});

router.get('/seguimiento/:token/fotos/:id', async (r, res) => {
  const a = await portal.fotoSeguimiento(token(r), Number(r.params.id) || 0);
  res.setHeader('Content-Type', a.mime);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(archivos.rutaAbsoluta(a));
});

module.exports = router;
