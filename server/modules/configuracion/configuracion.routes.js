const { Router } = require('express');
const { z } = require('zod');
const db = require('../../db/knex');
const validate = require('../../middlewares/validate');
const { requireAuth, requirePermiso } = require('../../middlewares/auth');
const { auditar } = require('../../utils/auditoria');
const service = require('./configuracion.service');
const { parseJson } = require('../../utils/db-utils');

const router = Router();

// Pública: nombre y logo del taller para la pantalla de login
router.get('/publica', async (_req, res) => {
  res.json(await service.publica());
});

router.get('/', requireAuth, requirePermiso('config.editar'), async (_req, res) => {
  res.json(await service.todas());
});

const tallerSchema = z.object({
  nombre: z.string().trim().min(2).max(120),
  razon_social: z.string().trim().max(150).optional().nullable(),
  cuit: z.string().trim().max(20).optional().nullable(),
  condicion_iva: z.string().trim().max(40).optional().nullable(),
  direccion: z.string().trim().max(200).optional().nullable(),
  localidad: z.string().trim().max(100).optional().nullable(),
  telefono: z.string().trim().max(40).optional().nullable(),
  whatsapp: z.string().trim().max(40).optional().nullable(),
  email: z.string().trim().max(150).optional().nullable(),
  logo_archivo_id: z.number().int().positive().optional().nullable(),
});

router.put('/taller', requireAuth, requirePermiso('config.editar'), validate(tallerSchema), async (req, res) => {
  const actual = await service.obtener('taller', {});
  await service.guardar('taller', { ...actual, ...req.body });
  auditar(req, 'editar', 'configuracion', null, { clave: 'taller' });
  res.json(await service.obtener('taller'));
});

// Precios y presupuestos (cotización del dólar, margen, vencimiento)
const preciosSchema = z.object({
  cotizacion_usd: z.coerce.number().min(0).max(1e7).optional(),
  margen_default: z.coerce.number().min(0).max(1000).optional(),
  iva_default: z.coerce.number().refine((v) => [0, 10.5, 21, 27].includes(v), 'Alícuota inválida').optional(),
  punto_venta: z.coerce.number().int().min(1).max(99999).optional(),
  dias_vencimiento: z.coerce.number().int().min(1).max(365).optional(),
  texto_pie: z.string().trim().max(500).optional().nullable(),
});

router.put('/precios', requireAuth, requirePermiso('config.editar'), validate(preciosSchema), async (req, res) => {
  const { dias_vencimiento, texto_pie, ...fact } = req.body;
  const [facturacion, presupuestos] = await Promise.all([service.obtener('facturacion', {}), service.obtener('presupuestos', {})]);
  const nuevaFact = { ...facturacion, ...fact };
  const nuevoPres = { ...presupuestos };
  if (dias_vencimiento !== undefined) nuevoPres.dias_vencimiento = dias_vencimiento;
  if (texto_pie !== undefined) nuevoPres.texto_pie = texto_pie;
  await Promise.all([service.guardar('facturacion', nuevaFact), service.guardar('presupuestos', nuevoPres)]);
  auditar(req, 'editar', 'configuracion', null, { clave: 'precios', ...req.body });
  res.json({ facturacion: nuevaFact, presupuestos: nuevoPres });
});

// Familias de vehículos (activar/desactivar, tarifas)
router.get('/familias', requireAuth, async (_req, res) => {
  res.json(await db('familias_vehiculo').orderBy('orden'));
});

const familiaSchema = z.object({
  nombre: z.string().trim().min(2).max(60).optional(),
  activa: z.boolean().optional(),
  usa_km: z.boolean().optional(),
  usa_horas: z.boolean().optional(),
  tarifa_hora: z.coerce.number().min(0).optional(),
});

router.put(
  '/familias/:id',
  requireAuth,
  requirePermiso('config.editar'),
  validate(familiaSchema),
  async (req, res) => {
    await db('familias_vehiculo').where({ id: req.params.id }).update(req.body);
    auditar(req, 'editar', 'familias_vehiculo', Number(req.params.id), req.body);
    res.json(await db('familias_vehiculo').where({ id: req.params.id }).first());
  }
);

// Boxes / elevadores / fosas (agenda de turnos y órdenes)
router.get('/boxes', requireAuth, requirePermiso('config.editar'), async (_req, res) => {
  const rows = await db('boxes').orderBy('orden');
  res.json(rows.map((b) => ({ ...b, familias: parseJson(b.familias) })));
});

const boxSchema = z.object({
  nombre: z.string().trim().min(1, 'Ingresá el nombre').max(60),
  tipo: z.enum(['box', 'elevador', 'fosa', 'box_grande']),
  familias: z.array(z.string().max(30)).nullable().optional(),
  orden: z.coerce.number().int().min(0).max(999).optional(),
  activo: z.boolean().optional(),
});
const filaBox = (b) => ({ ...b, familias: b.familias?.length ? JSON.stringify(b.familias) : b.familias === undefined ? undefined : null });

router.post('/boxes', requireAuth, requirePermiso('config.editar'), validate(boxSchema), async (req, res) => {
  const [id] = await db('boxes').insert(filaBox(req.body));
  auditar(req, 'crear', 'boxes', id, req.body);
  res.status(201).json({ id });
});

router.put('/boxes/:id', requireAuth, requirePermiso('config.editar'), validate(boxSchema.partial()), async (req, res) => {
  await db('boxes').where({ id: req.params.id }).update(filaBox(req.body));
  auditar(req, 'editar', 'boxes', Number(req.params.id), req.body);
  res.json({ ok: true });
});

// Portal de clientes y seguimiento online
const portalSchema = z.object({
  activo: z.boolean().optional(),
  seguimiento: z.boolean().optional(),
  turnos_online: z.boolean().optional(),
  carga_lecturas: z.boolean().optional(),
  dias_anticipacion_turno: z.coerce.number().int().min(1).max(180).optional(),
});
router.get('/portal', requireAuth, requirePermiso('config.editar'), async (_req, res) => {
  res.json(await require('../portal/portal.service').ajustes());
});
router.put('/portal', requireAuth, requirePermiso('config.editar'), validate(portalSchema), async (req, res) => {
  const p = await require('../portal/portal.service').guardarAjustes(req.body);
  auditar(req, 'editar', 'configuracion', null, { clave: 'portal', ...req.body });
  res.json(p);
});

module.exports = router;
