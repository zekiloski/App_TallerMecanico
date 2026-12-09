const { Router } = require('express');
const { z } = require('zod');
const validate = require('../../middlewares/validate');
const { requirePermiso } = require('../../middlewares/auth');
const { auditar } = require('../../utils/auditoria');
const { txt, num, idOpt, paginacion } = require('../../utils/zod');
const service = require('./presupuestos.service');
const pdf = require('./presupuestos.pdf');

const router = Router();
const ver = requirePermiso('presupuestos.ver');
const editar = requirePermiso('presupuestos.editar');

const fecha = () => z.preprocess((v) => (v === '' ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida').nullable()).optional();

const crearSchema = z.object({
  orden_id: idOpt(),
  cliente_id: idOpt(),
  vehiculo_id: idOpt(),
  fecha_vencimiento: fecha(),
  notas: txt(5000),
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

const { decisiones } = service;

const listarSchema = z.object({
  q: z.string().trim().max(60).optional(),
  estado: z.enum([...service.ESTADOS, 'pendientes']).optional(),
  cliente_id: z.coerce.number().int().positive().optional(),
  vehiculo_id: z.coerce.number().int().positive().optional(),
  orden_id: z.coerce.number().int().positive().optional(),
  ...paginacion,
});

router.get('/', ver, validate(listarSchema, 'query'), async (r, res) => {
  res.json(await service.listar(r.q));
});
router.get('/conteo', ver, async (_r, res) => res.json(await service.conteo()));
router.get('/:id', ver, async (r, res) => res.json(await service.obtener(r.params.id)));

router.post('/', editar, validate(crearSchema), async (r, res) => {
  const p = await service.crear(r.body, r.user);
  auditar(r, 'crear', 'presupuestos', p.id, { numero: p.numero, orden_id: p.orden_id });
  res.status(201).json(p);
});
router.put('/:id', editar, validate(z.object({ notas: txt(5000), fecha_vencimiento: fecha() })), async (r, res) => {
  res.json(await service.actualizar(Number(r.params.id), r.body));
});
router.delete('/:id', editar, async (r, res) => {
  await service.eliminar(Number(r.params.id));
  auditar(r, 'eliminar', 'presupuestos', Number(r.params.id));
  res.json({ ok: true });
});

// Líneas
router.post('/:id/items', editar, validate(itemSchema), async (r, res) => {
  res.status(201).json(await service.agregarItem(Number(r.params.id), r.body));
});
router.put('/:id/items/:itemId', editar, validate(itemSchema.partial()), async (r, res) => {
  res.json(await service.actualizarItem(Number(r.params.id), Number(r.params.itemId), r.body));
});
router.delete('/:id/items/:itemId', editar, async (r, res) => {
  res.json(await service.eliminarItem(Number(r.params.id), Number(r.params.itemId)));
});

// Circuito
router.post('/:id/enviar', editar, async (r, res) => {
  const p = await service.enviar(Number(r.params.id), r.user);
  auditar(r, 'enviar', 'presupuestos', p.id, { automatico: p.automatico });
  res.json(p);
});
router.post('/:id/responder', editar, validate(z.object({ decisiones, nota: txt(1000) })), async (r, res) => {
  const p = await service.responderTaller(Number(r.params.id), r.body, r.user);
  auditar(r, 'responder', 'presupuestos', p.id, { estado: p.estado });
  res.json(p);
});
router.post('/:id/version', editar, async (r, res) => {
  const p = await service.nuevaVersion(Number(r.params.id), r.user);
  auditar(r, 'nueva_version', 'presupuestos', p.id, { origen: Number(r.params.id) });
  res.status(201).json(p);
});

router.get('/:id/pdf', ver, async (r, res) => {
  const p = await service.obtener(r.params.id);
  const nombre = `Presupuesto-${p.numero}${p.version > 1 ? `-v${p.version}` : ''}.pdf`;
  await pdf.enviar(res, nombre, (doc, ctx) => pdf.dibujarPresupuesto(doc, p, ctx), r.query.descargar);
});

module.exports = router;
