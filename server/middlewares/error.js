const { AppError } = require('../utils/errors');
const logger = require('../utils/logger');
const env = require('../config/env');

function notFoundApi(req, res) {
  res.status(404).json({ error: 'Ruta no encontrada' });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: err.message, campos: err.details });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON inválido' });
  }
  if (err?.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({ error: 'Ya existe un registro con esos datos' });
  }
  if (err?.code === 'ER_ROW_IS_REFERENCED_2' || err?.code === 'ER_ROW_IS_REFERENCED') {
    return res
      .status(409)
      .json({ error: 'No se puede eliminar: tiene datos asociados. Probá desactivarlo.' });
  }
  // Un campo obligatorio llegó vacío (la validación no lo atajó)
  if (err?.code === 'ER_BAD_NULL_ERROR') {
    const campo = /Column '([^']+)'/.exec(err.sqlMessage || '')?.[1];
    logger.error(`${req.method} ${req.originalUrl}: campo obligatorio vacío (${campo})`, err);
    return res.status(400).json({ error: 'Falta completar un dato obligatorio', campos: campo ? { [campo]: 'Completá este dato' } : undefined });
  }
  // Columna o tabla inexistente: casi siempre falta actualizar la base
  if (err?.code === 'ER_BAD_FIELD_ERROR' || err?.code === 'ER_NO_SUCH_TABLE') {
    logger.error(`${req.method} ${req.originalUrl}: la base no está actualizada`, err);
    return res.status(500).json({ error: 'La base de datos no está actualizada. Cerrá la app y corré "npm run migrate" en la carpeta del proyecto.' });
  }
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: `El archivo supera los ${env.UPLOAD_MAX_MB} MB` });
  }
  logger.error(`${req.method} ${req.originalUrl}`, err);
  res.status(500).json({
    error: 'Ocurrió un error inesperado. Intentá de nuevo.',
    ...(env.isProd ? {} : { detalle: err?.message }),
  });
}

module.exports = { notFoundApi, errorHandler };
