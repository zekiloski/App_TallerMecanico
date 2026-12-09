const { Router } = require('express');
const { z } = require('zod');
const validate = require('../../middlewares/validate');
const { requirePermiso } = require('../../middlewares/auth');
const { auditar } = require('../../utils/auditoria');
const { forbidden, badRequest } = require('../../utils/errors');
const { txt, paginacion } = require('../../utils/zod');
const config = require('../configuracion/configuracion.service');
const service = require('./notificaciones.service');

const router = Router();

/** Permiso necesario para avisar sobre cada tipo de entidad */
const PERMISO = {
  mantenimiento: 'mantenimiento.ver',
  documentos: 'mantenimiento.ver',
  turno: 'turnos.ver',
  orden_lista: 'ordenes.ver',
  presupuesto: 'presupuestos.ver',
  compra: 'compras.ver',
};
const verificar = (user, tipo) => {
  if (user.rol !== 'admin' && !user.permisos.includes(PERMISO[tipo])) throw forbidden();
};

const tipo = z.enum(service.TIPOS);
const ENTIDAD = { mantenimiento: 'vehiculos', documentos: 'vehiculos', turno: 'turnos', orden_lista: 'ordenes', presupuesto: 'presupuestos', compra: 'compras' };

router.get('/preparar/:tipo/:id', async (r, res) => {
  const t = r.params.tipo;
  if (!service.TIPOS.includes(t)) throw badRequest('Tipo de aviso inválido');
  verificar(r.user, t);
  res.json(await service.preparar(t, Number(r.params.id)));
});

const avisoSchema = z.object({
  tipo,
  entidad_id: z.number().int().positive(),
  cliente_id: z.number().int().positive().optional().nullable(),
  destino: z.string().trim().min(3, 'Falta el destinatario').max(150),
  asunto: txt(200),
  mensaje: z.string().trim().min(1, 'Escribí el mensaje').max(5000),
  adjuntar: z.boolean().optional(),
});

router.post('/whatsapp', validate(avisoSchema), async (r, res) => {
  verificar(r.user, r.body.tipo);
  const id = await service.registrarWhatsapp({ ...r.body, entidad: ENTIDAD[r.body.tipo] }, r.user);
  res.status(201).json({ id });
});

router.post('/email', validate(avisoSchema.extend({ destino: z.string().trim().toLowerCase().email('Email inválido').max(150) })), async (r, res) => {
  verificar(r.user, r.body.tipo);
  const out = await service.enviarEmail({ ...r.body, entidad: ENTIDAD[r.body.tipo] }, r.user);
  auditar(r, 'email', ENTIDAD[r.body.tipo], r.body.entidad_id, { tipo: r.body.tipo, destino: r.body.destino });
  res.status(201).json(out);
});

router.get(
  '/',
  validate(z.object({ entidad: z.string().max(30).optional(), entidad_id: z.coerce.number().int().positive().optional(), cliente_id: z.coerce.number().int().positive().optional(), ...paginacion }), 'query'),
  async (r, res) => res.json(await service.historial(r.q))
);

router.post('/masivos', requirePermiso('mantenimiento.editar'), validate(z.object({ tipo: z.enum(['mantenimiento', 'documentos']) })), async (r, res) => {
  const cfg = await config.obtener('avisos', {});
  const out = await service.avisosMasivos(r.body.tipo, cfg, r.user);
  auditar(r, 'avisos_masivos', 'notificaciones', null, { tipo: r.body.tipo, ...out });
  res.json(out);
});

// ---------------------------------------------------------------- configuración
router.get('/config', requirePermiso('config.editar'), async (_r, res) => {
  res.json({ plantillas: await service.plantillas(), avisos: await config.obtener('avisos', {}), smtp: service.smtpConfigurado() });
});

router.put(
  '/plantillas',
  requirePermiso('config.editar'),
  validate(z.partialRecord(z.enum(Object.keys(service.PLANTILLAS)), z.object({ asunto: z.string().trim().max(200).optional(), texto: z.string().trim().min(1).max(3000).optional() }))),
  async (r, res) => {
    const out = await service.guardarPlantillas(r.body);
    auditar(r, 'editar', 'configuracion', null, { clave: 'plantillas' });
    res.json(out);
  }
);

router.put(
  '/avisos',
  requirePermiso('config.editar'),
  validate(
    z.object({
      automaticos: z.boolean().optional(),
      hora: z.coerce.number().int().min(0).max(23).optional(),
      dias_entre_avisos: z.coerce.number().int().min(1).max(90).optional(),
      recordar_turnos: z.boolean().optional(),
    })
  ),
  async (r, res) => {
    const actual = await config.obtener('avisos', {});
    const nuevo = { ...actual, ...r.body };
    await config.guardar('avisos', nuevo);
    auditar(r, 'editar', 'configuracion', null, { clave: 'avisos', ...r.body });
    res.json(nuevo);
  }
);

router.post('/prueba', requirePermiso('config.editar'), validate(z.object({ destino: z.string().trim().email('Email inválido') })), async (r, res) => {
  const mailer = require('./mailer');
  const { obtener } = config;
  const taller = await obtener('taller', {});
  await mailer.enviar({ para: r.body.destino, asunto: `Prueba de email - ${taller.nombre || 'Taller'}`, texto: 'Si recibiste este mensaje, el envío de emails del sistema funciona correctamente. 👍', taller }).catch((e) => {
    throw require('../../utils/errors').badRequest(`No se pudo enviar: ${e.message}`);
  });
  res.json({ ok: true });
});

module.exports = router;
