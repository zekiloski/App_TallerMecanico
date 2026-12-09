const db = require('../db/knex');
const logger = require('./logger');

/**
 * Registra una acción en la tabla auditoria. Nunca corta el flujo:
 * si falla, solo se loguea.
 * auditar(req, 'crear', 'clientes', 12, { nombre: '...' })
 */
async function auditar(req, accion, entidad, entidadId = null, detalle = null, trx = db) {
  try {
    await trx('auditoria').insert({
      usuario_id: req?.user?.id ?? null,
      accion,
      entidad,
      entidad_id: entidadId,
      detalle: detalle ? JSON.stringify(detalle) : null,
      ip: req?.ip?.slice(0, 60) ?? null,
    });
  } catch (e) {
    logger.warn('No se pudo registrar auditoría', e);
  }
}

module.exports = { auditar };
