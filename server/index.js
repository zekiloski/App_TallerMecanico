const fs = require('fs');
const env = require('./config/env');
const logger = require('./utils/logger');
const db = require('./db/knex');
const app = require('./app');

fs.mkdirSync(env.UPLOAD_DIR, { recursive: true });

const server = app.listen(env.PORT, () => {
  logger.info(`Servidor escuchando en el puerto ${env.PORT} (${env.isProd ? 'producción' : 'desarrollo'})`);
  // Avisos automáticos por email (mantenimiento, documentación, turnos de mañana)
  require('./modules/notificaciones/notificaciones.service').iniciarProgramador();
});

db.raw('SELECT 1')
  .then(() => logger.info(`Conectado a MySQL: ${env.DB.database}@${env.DB.host}`))
  .then(() => db.migrate.list())
  .then(([, pendientes]) => {
    if (pendientes.length) {
      const nombres = pendientes.map((p) => p.file || p.name || p).join(', ');
      logger.error(`La base tiene ${pendientes.length} actualización(es) pendiente(s): ${nombres}. Cerrá la app y corré "npm run migrate".`);
    }
  })
  .catch((e) => logger.error('No se pudo conectar a la base de datos. Revisá DB_* en el .env', e));

function apagar(senal) {
  logger.info(`${senal} recibido, cerrando...`);
  server.close(() => db.destroy().finally(() => process.exit(0)));
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => apagar('SIGTERM'));
process.on('SIGINT', () => apagar('SIGINT'));
process.on('unhandledRejection', (e) => logger.error('Promesa rechazada sin manejar', e));
