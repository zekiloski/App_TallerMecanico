const { Router } = require('express');
const { z } = require('zod');
const rateLimit = require('express-rate-limit');
const validate = require('../../middlewares/validate');
const { requireAuth } = require('../../middlewares/auth');
const ctrl = require('./auth.controller');

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: 'Demasiados intentos. Esperá 15 minutos y probá de nuevo.' },
});

const loginSchema = z.object({
  email: z.string().trim().min(1, 'Ingresá tu email').email('Email inválido'),
  password: z.string().min(1, 'Ingresá tu contraseña'),
});

const passwordSchema = z.object({
  actual: z.string().min(1, 'Ingresá tu contraseña actual'),
  nueva: z.string().min(8, 'Mínimo 8 caracteres').max(100),
});

router.post('/login', loginLimiter, validate(loginSchema), ctrl.login);
router.post('/logout', ctrl.logout);
router.get('/me', requireAuth, ctrl.me);
router.put('/password', requireAuth, validate(passwordSchema), ctrl.cambiarPassword);

module.exports = router;
