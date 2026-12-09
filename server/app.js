const path = require('path');
const fs = require('fs');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const env = require('./config/env');
const db = require('./db/knex');
const logger = require('./utils/logger');
const { cargarUsuario, requireAuth } = require('./middlewares/auth');
const { notFoundApi, errorHandler } = require('./middlewares/error');

const app = express();

// Hostinger (y la mayoría de los hostings) ponen un proxy adelante
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'img-src': ["'self'", 'data:', 'blob:'],
        'connect-src': ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);
app.use(
  cors({
    origin: (origin, cb) => {
      // Sin origin = misma app o herramientas como curl
      if (!origin || env.CORS_ORIGINS.includes(origin) || origin === env.APP_URL) return cb(null, true);
      cb(null, false);
    },
    credentials: true,
  })
);
app.use(compression());
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

// Log simple de requests de la API
app.use('/api', (req, res, next) => {
  const inicio = Date.now();
  res.on('finish', () => {
    logger.debug(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - inicio}ms`);
  });
  next();
});

// ---------- API ----------
const api = express.Router();
api.use(cargarUsuario);

api.get('/health', async (_req, res) => {
  try {
    await db.raw('SELECT 1');
    res.json({ ok: true, db: 'ok', hora: new Date().toISOString() });
  } catch (e) {
    logger.error('Health: sin conexión a la base', e);
    res.status(503).json({ ok: false, db: 'error' });
  }
});

api.use('/auth', require('./modules/auth/auth.routes'));
api.use('/config', require('./modules/configuracion/configuracion.routes'));
api.use('/usuarios', requireAuth, require('./modules/usuarios/usuarios.routes'));
api.use('/busqueda', requireAuth, require('./modules/busqueda/busqueda.routes'));
api.use('/dashboard', requireAuth, require('./modules/dashboard/dashboard.routes'));
api.use('/catalogos', requireAuth, require('./modules/catalogos/catalogos.routes'));
api.use('/clientes', requireAuth, require('./modules/clientes/clientes.routes'));
api.use('/vehiculos', requireAuth, require('./modules/vehiculos/vehiculos.routes'));
api.use('/ordenes', requireAuth, require('./modules/ordenes/ordenes.routes'));
api.use('/repuestos', requireAuth, require('./modules/inventario/inventario.routes'));
api.use('/presupuestos', requireAuth, require('./modules/presupuestos/presupuestos.routes'));
api.use('/compras', requireAuth, require('./modules/compras/compras.routes'));
api.use('/mantenimiento', requireAuth, require('./modules/mantenimiento/mantenimiento.routes'));
api.use('/neumaticos', requireAuth, require('./modules/neumaticos/neumaticos.routes'));
api.use('/turnos', requireAuth, require('./modules/turnos/turnos.routes'));
api.use('/notificaciones', requireAuth, require('./modules/notificaciones/notificaciones.routes'));
api.use('/caja', requireAuth, require('./modules/caja/caja.routes'));
api.use('/reportes', requireAuth, require('./modules/reportes/reportes.routes'));
api.use('/admin-catalogos', requireAuth, require('./modules/catalogos/catalogos.admin.routes'));
api.use('/portal', requireAuth, require('./modules/portal/portal.routes'));
// Sin login: links con token (aprobación de presupuestos)
api.use('/publico', require('./modules/publico/publico.routes'));
// requireAuth se aplica adentro: los logos son públicos
api.use('/archivos', require('./modules/archivos/archivos.routes'));

api.use(notFoundApi);
app.use('/api', api);

// ---------- Frontend compilado (SPA) ----------
const DIST = path.join(env.ROOT, 'client', 'dist');
if (fs.existsSync(DIST)) {
  app.use(
    express.static(DIST, {
      index: false,
      setHeaders(res, filePath) {
        // Los assets llevan hash: se cachean un año. index.html y el SW, nunca.
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    })
  );
  // Fallback del routing del SPA (Express 5: comodín con nombre)
  app.get('/{*ruta}', (req, res, next) => {
    if (req.path.startsWith('/uploads/')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(DIST, 'index.html'));
  });
} else {
  app.get('/', (_req, res) =>
    res
      .type('text')
      .send('API funcionando. El frontend no está compilado: corré "npm run build" (o "npm run dev" para desarrollo).')
  );
}

app.use(errorHandler);

module.exports = app;
