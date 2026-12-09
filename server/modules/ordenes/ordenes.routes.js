const { Router } = require('express');
const { z } = require('zod');
const validate = require('../../middlewares/validate');
const { requirePermiso } = require('../../middlewares/auth');
const { auditar } = require('../../utils/auditoria');
const { txt, req, num, id, idOpt, bool, paginacion } = require('../../utils/zod');
const service = require('./ordenes.service');
const pdf = require('./ordenes.pdf');

const router = Router();
const ver = requirePermiso('ordenes.ver');
const editar = requirePermiso('ordenes.editar');

const TIPOS = ['service', 'reparacion', 'diagnostico', 'garantia', 'siniestro', 'auxilio'];
const PRIORIDADES = ['normal', 'alta', 'urgente'];
const fechaHora = () => z.preprocess((v) => (v === '' ? null : v), z.string().max(30).nullable()).optional();

const siniestroSchema = z.object({
  aseguradora: req(120, 'Ingresá la aseguradora'),
  nro_siniestro: txt(60),
  poliza: txt(60),
  franquicia: num(z.number().min(0)),
  monto_aseguradora: num(z.number().min(0)),
  monto_cliente: num(z.number().min(0)),
  perito: txt(120),
  fecha_denuncia: z.preprocess((v) => (v === '' ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida').nullable()).optional(),
  notas: txt(1000),
  estado: z.enum(['denunciado', 'peritado', 'aprobado', 'cobrado']).optional(),
});

const danoSchema = z.object({
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  tipo: z.string().max(20),
  nota: z.string().max(200).optional().nullable(),
});

const recepcionSchema = z.object({
  nivel_combustible: z.enum(['0', '1/4', '1/2', '3/4', '1']).optional().nullable(),
  checklist_id: idOpt(),
  checklist_resultado: z.record(z.string(), z.union([z.string().max(300), z.boolean(), z.null()])).optional(),
  danos: z.array(danoSchema).max(100).optional(),
  silueta: z.string().max(30).optional().nullable(),
  observaciones: txt(5000),
  entregado_por: txt(120),
});

const crearSchema = z.object({
  vehiculo_id: id(),
  tipo: z.enum(TIPOS).default('reparacion'),
  prioridad: z.enum(PRIORIDADES).default('normal'),
  problema_reportado: txt(5000),
  km_ingreso: num(z.number().int().min(0).max(9999999)),
  horas_ingreso: num(z.number().min(0).max(999999)),
  fecha_prometida: fechaHora(),
  box_id: idOpt(),
  turno_id: idOpt(),
  mecanicos: z.array(z.number().int().positive()).max(10).optional(),
  recepcion: recepcionSchema.optional(),
  siniestro: siniestroSchema.optional(),
  forzar_lectura: z.boolean().optional(),
  permitir_duplicada: z.boolean().optional(),
});

const editarSchema = z.object({
  tipo: z.enum(TIPOS).optional(),
  prioridad: z.enum(PRIORIDADES).optional(),
  box_id: idOpt(),
  problema_reportado: txt(5000),
  diagnostico: txt(10000),
  recomendaciones: txt(5000),
  proximo_km: num(z.number().int().min(0)),
  proximas_horas: num(z.number().min(0)),
  proxima_fecha: z.preprocess((v) => (v === '' ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable()).optional(),
  fecha_prometida: fechaHora(),
  km_egreso: num(z.number().int().min(0)),
  horas_egreso: num(z.number().min(0)),
});

const itemSchema = z.object({
  tipo: z.enum(['mano_obra', 'repuesto', 'tercero']),
  descripcion: txt(255),
  servicio_id: idOpt(),
  repuesto_id: idOpt(),
  proveedor_id: idOpt(),
  mecanico_id: idOpt(),
  cantidad: num(z.number().positive('Tiene que ser mayor a 0').max(100000)),
  precio_unitario: num(z.number().min(0)),
  costo_unitario: num(z.number().min(0)),
  alicuota_iva: num(z.number().min(0).max(27)),
  descuento_pct: num(z.number().min(0).max(100)),
});

const listarSchema = z.object({
  q: z.string().trim().max(60).optional(),
  estado: z.string().max(30).optional(),
  familia: z.string().max(30).optional(),
  prioridad: z.enum(PRIORIDADES).optional(),
  tipo: z.enum(TIPOS).optional(),
  mecanico_id: z.coerce.number().int().positive().optional(),
  cliente_id: z.coerce.number().int().positive().optional(),
  mias: bool(),
  ...paginacion,
});

// ---------------------------------------------------------------- consultas
router.get('/', ver, validate(listarSchema, 'query'), async (r, res) => {
  const filtros = { ...r.q };
  if (filtros.mias) filtros.mecanico_id = r.user.id;
  const resultado = await service.listar(filtros);
  if (!service.verPrecios(r.user)) resultado.data = resultado.data.map((o) => ({ ...o, total: null }));
  res.json(resultado);
});

router.get('/conteo', ver, async (_r, res) => {
  res.json(await service.conteoPorEstado());
});

router.get('/mi-cronometro', ver, async (r, res) => {
  res.json((await service.tiempoEnCurso(r.user.id)) || null);
});

/** Link público de seguimiento de la orden */
router.get('/:id/seguimiento', ver, async (r, res) => {
  const token = await require('../portal/portal.service').asegurarToken(Number(r.params.id));
  const env = require('../../config/env');
  res.json({ token, url: `${env.APP_URL.replace(/\/$/, '')}/s/${token}` });
});

router.get('/:id', ver, async (r, res) => {
  res.json(await service.obtener(r.params.id, r.user));
});

// ---------------------------------------------------------------- alta y cabecera
router.post('/', editar, validate(crearSchema), async (r, res) => {
  const o = await service.crear(r.body, r.user);
  auditar(r, 'crear', 'ordenes', o.id, { numero: o.numero, vehiculo_id: o.vehiculo_id });
  res.status(201).json(o);
});

router.put('/:id', editar, validate(editarSchema), async (r, res) => {
  const o = await service.actualizar(r.params.id, r.body, r.user);
  auditar(r, 'editar', 'ordenes', o.id, r.body);
  res.json(o);
});

router.post(
  '/:id/estado',
  editar,
  validate(z.object({ estado_id: id(), nota: txt(255), km_egreso: num(z.number().int().min(0)), horas_egreso: num(z.number().min(0)) })),
  async (r, res) => {
    const o = await service.cambiarEstado(r.params.id, r.body, r.user);
    auditar(r, 'cambiar_estado', 'ordenes', o.id, { estado: o.estado_codigo, nota: r.body.nota });
    res.json(o);
  }
);

// ---------------------------------------------------------------- líneas
router.post('/:id/items', editar, validate(itemSchema), async (r, res) => {
  const o = await service.agregarItem(Number(r.params.id), r.body, r.user);
  auditar(r, 'agregar_item', 'ordenes', o.id, r.body);
  res.status(201).json(o);
});
router.put('/:id/items/:itemId', editar, validate(itemSchema.partial()), async (r, res) => {
  const o = await service.actualizarItem(Number(r.params.id), Number(r.params.itemId), r.body, r.user);
  auditar(r, 'editar_item', 'ordenes', o.id, { item: Number(r.params.itemId), ...r.body });
  res.json(o);
});
router.delete('/:id/items/:itemId', editar, async (r, res) => {
  const o = await service.eliminarItem(Number(r.params.id), Number(r.params.itemId), r.user);
  auditar(r, 'eliminar_item', 'ordenes', o.id, { item: Number(r.params.itemId) });
  res.json(o);
});

// ---------------------------------------------------------------- DTC
const dtcSchema = z.object({
  codigo: z.string().trim().min(2, 'Ingresá el código').max(20),
  descripcion: txt(255),
  sistema: txt(40),
  estado: z.enum(['activo', 'pendiente', 'borrado']).optional(),
});
router.post('/:id/dtc', editar, validate(dtcSchema), async (r, res) => {
  res.status(201).json(await service.agregarDtc(Number(r.params.id), r.body, r.user));
});
router.put('/:id/dtc/:dtcId', editar, validate(dtcSchema.partial()), async (r, res) => {
  res.json(await service.actualizarDtc(Number(r.params.id), r.params.dtcId, r.body, r.user));
});
router.delete('/:id/dtc/:dtcId', editar, async (r, res) => {
  res.json(await service.eliminarDtc(Number(r.params.id), r.params.dtcId, r.user));
});

// ---------------------------------------------------------------- mecánicos y tiempos
router.put('/:id/mecanicos', editar, validate(z.object({ mecanicos: z.array(z.number().int().positive()).max(10) })), async (r, res) => {
  const o = await service.asignarMecanicos(Number(r.params.id), r.body.mecanicos, r.user);
  auditar(r, 'asignar_mecanicos', 'ordenes', o.id, r.body);
  res.json(o);
});
router.post('/:id/tiempos/iniciar', requirePermiso('ordenes.tiempos'), async (r, res) => {
  res.json(await service.iniciarTiempo(Number(r.params.id), r.user));
});
router.post('/:id/tiempos/detener', requirePermiso('ordenes.tiempos'), validate(z.object({ nota: txt(255) })), async (r, res) => {
  res.json(await service.detenerTiempo(Number(r.params.id), r.user, r.body.nota));
});

// ---------------------------------------------------------------- siniestro y recepción
router.put('/:id/siniestro', editar, requirePermiso('ordenes.precios'), validate(siniestroSchema), async (r, res) => {
  await service.guardarSiniestro(Number(r.params.id), r.body);
  auditar(r, 'editar_siniestro', 'ordenes', Number(r.params.id), r.body);
  res.json(await service.obtener(r.params.id, r.user));
});
router.put('/:id/recepcion', editar, validate(recepcionSchema), async (r, res) => {
  const recepcionId = await service.guardarRecepcion(Number(r.params.id), r.body, r.user);
  auditar(r, 'editar_recepcion', 'ordenes', Number(r.params.id), { recepcion: recepcionId });
  res.json(await service.obtener(r.params.id, r.user));
});

// ---------------------------------------------------------------- PDF
router.get('/:id/pdf', ver, async (r, res) => {
  const orden = await service.obtener(r.params.id, r.user);
  await pdf.enviar(res, `OT-${orden.numero}.pdf`, (doc, ctx) => pdf.dibujarOrden(doc, orden, ctx), r.query.descargar);
});
router.get('/:id/recepcion/pdf', ver, async (r, res) => {
  const orden = await service.obtener(r.params.id, r.user);
  await pdf.enviar(res, `Ingreso-OT-${orden.numero}.pdf`, (doc, ctx) => pdf.dibujarRecepcion(doc, orden, ctx), r.query.descargar);
});

module.exports = router;
