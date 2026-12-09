const { Router } = require('express');
const db = require('../../db/knex');
const { parseJson } = require('../../utils/db-utils');
const config = require('../configuracion/configuracion.service');
const mailer = require('../notificaciones/mailer');
const turnos = require('../turnos/turnos.service');

const router = Router();

/**
 * Todo lo configurable que necesitan los formularios, en un solo pedido:
 * familias (con tipos y campos personalizados), documentación, estados,
 * boxes, servicios, checklists, mecánicos y parámetros de facturación.
 */
router.get('/', async (_req, res) => {
  const [familias, tipos, campos, tiposDoc, estados, boxes, servicios, checklists, mecanicos, facturacion] =
    await Promise.all([
      db('familias_vehiculo').where({ activa: true }).orderBy('orden'),
      db('tipos_vehiculo').where({ activo: true }).orderBy('nombre'),
      db('campos_personalizados').where({ activo: true }).orderBy('orden'),
      db('tipos_documentacion').where({ activo: true }).orderBy('nombre'),
      db('estados_orden').where({ activo: true }).orderBy('orden'),
      db('boxes').where({ activo: true }).orderBy('orden'),
      db('servicios_catalogo').where({ activo: true }).orderBy('nombre'),
      db('checklists').where({ activo: true }),
      db('usuarios').whereIn('rol', ['mecanico', 'jefe_taller']).where({ activo: true }).orderBy('nombre').select('id', 'nombre', 'rol'),
      config.obtener('facturacion', {}),
    ]);
  const agenda = await turnos.agenda();

  res.json({
    familias: familias.map((f) => ({
      ...f,
      tipos: tipos.filter((t) => t.familia_id === f.id),
      campos: campos.filter((c) => c.familia_id === f.id).map((c) => ({ ...c, opciones: parseJson(c.opciones) })),
      checklist: (() => {
        const c = checklists.find((x) => x.familia_id === f.id);
        return c ? { ...c, items: parseJson(c.items, []) } : null;
      })(),
    })),
    tiposDocumentacion: tiposDoc.map((t) => ({ ...t, familias: parseJson(t.familias) })),
    estados,
    boxes: boxes.map((b) => ({ ...b, familias: parseJson(b.familias) })),
    servicios,
    mecanicos,
    facturacion: {
      iva_default: facturacion.iva_default ?? 21,
      alicuotas: facturacion.alicuotas ?? [0, 10.5, 21, 27],
      cotizacion_usd: facturacion.cotizacion_usd ?? null,
      margen_default: facturacion.margen_default ?? 40,
    },
    agenda,
    smtp: mailer.configurado(),
  });
});

module.exports = router;
