const { Router } = require('express');
const { z } = require('zod');
const validate = require('../../middlewares/validate');
const { requirePermiso } = require('../../middlewares/auth');
const { auditar } = require('../../utils/auditoria');
const { txt, req, num, idOpt, id, bool, paginacion } = require('../../utils/zod');
const P = require('../../utils/pdf');
const { dibujarCompra } = require('./compras.pdf');
const service = require('./compras.service');

const router = Router();
const ver = requirePermiso('compras.ver');
const editar = requirePermiso('compras.editar');

// ================================================================ proveedores
const proveedorSchema = z.object({
  razon_social: req(150, 'Ingresá la razón social'),
  cuit: txt(20),
  condicion_iva: txt(40),
  rubro: txt(80),
  telefono: txt(40),
  email: z.preprocess((v) => (v === '' ? null : v), z.string().trim().toLowerCase().email('Email inválido').max(150).nullable()).optional(),
  direccion: txt(200),
  contacto: txt(100),
  notas: txt(5000),
  activo: bool(),
});

router.get('/proveedores', ver, validate(z.object({ q: z.string().trim().max(60).optional(), activo: bool(), ...paginacion }), 'query'), async (r, res) => {
  res.json(await service.listarProveedores(r.q));
});
router.get('/proveedores/:id', ver, async (r, res) => res.json(await service.obtenerProveedor(r.params.id)));
router.post('/proveedores', editar, validate(proveedorSchema), async (r, res) => {
  const p = await service.guardarProveedor(null, r.body);
  auditar(r, 'crear', 'proveedores', p.id, { razon_social: p.razon_social });
  res.status(201).json(p);
});
router.put('/proveedores/:id', editar, validate(proveedorSchema.partial()), async (r, res) => {
  const p = await service.guardarProveedor(Number(r.params.id), r.body);
  auditar(r, 'editar', 'proveedores', p.id, r.body);
  res.json(p);
});

// ================================================================ compras
const itemSchema = z.object({
  repuesto_id: idOpt(),
  descripcion: txt(200),
  cantidad: z.coerce.number().positive('Cantidad mayor a 0').max(1000000),
  costo_unitario: num(z.number().min(0)),
});

const compraSchema = z.object({
  proveedor_id: id(),
  fecha: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  urgente: z.boolean().optional(),
  orden_id: idOpt(),
  moneda: z.enum(['ARS', 'USD']).optional(),
  notas: txt(5000),
  items: z.array(itemSchema).min(1, 'Agregá al menos un ítem').max(200),
  marcar_orden_esperando: z.boolean().optional(),
});

const listarSchema = z.object({
  q: z.string().trim().max(60).optional(),
  estado: z.enum(['abiertas', 'borrador', 'enviada', 'recibida_parcial', 'recibida', 'cancelada']).optional(),
  proveedor_id: z.coerce.number().int().positive().optional(),
  orden_id: z.coerce.number().int().positive().optional(),
  urgente: bool(),
  ...paginacion,
});

router.get('/', ver, validate(listarSchema, 'query'), async (r, res) => res.json(await service.listar(r.q)));
router.get('/sugerencias', ver, async (r, res) => {
  res.json(await service.sugerencias({ proveedor_id: Number(r.query.proveedor_id) || null }));
});
router.get('/:id', ver, async (r, res) => res.json(await service.obtener(r.params.id)));

router.post('/', editar, validate(compraSchema), async (r, res) => {
  const c = await service.crear(r.body, r.user);
  auditar(r, 'crear', 'compras', c.id, { numero: c.numero, proveedor_id: c.proveedor_id, orden_id: c.orden_id });
  res.status(201).json(c);
});
router.put('/:id', editar, validate(compraSchema.partial()), async (r, res) => {
  const c = await service.actualizar(Number(r.params.id), r.body);
  auditar(r, 'editar', 'compras', c.id, { total: c.total });
  res.json(c);
});
router.delete('/:id', editar, async (r, res) => {
  await service.eliminar(Number(r.params.id));
  auditar(r, 'eliminar', 'compras', Number(r.params.id));
  res.json({ ok: true });
});
router.post('/:id/enviar', editar, async (r, res) => {
  const c = await service.enviar(Number(r.params.id));
  auditar(r, 'enviar', 'compras', c.id);
  res.json(c);
});
router.post('/:id/cancelar', editar, async (r, res) => {
  const c = await service.cancelar(Number(r.params.id));
  auditar(r, 'cancelar', 'compras', c.id);
  res.json(c);
});
router.post(
  '/:id/recibir',
  editar,
  requirePermiso('inventario.editar'),
  validate(
    z.object({
      recibidos: z.array(z.object({ id: z.number().int().positive(), cantidad: z.coerce.number().min(0).max(1000000) })).max(200),
      numero_factura: txt(40),
      actualizar_costos: z.boolean().optional(),
      cerrar: z.boolean().optional(),
    })
  ),
  async (r, res) => {
    const c = await service.recibir(Number(r.params.id), r.body, r.user);
    auditar(r, 'recibir', 'compras', c.id, r.body);
    res.json(c);
  }
);

// ================================================================ PDF (para mandar al proveedor)
router.get('/:id/pdf', ver, async (r, res) => {
  const c = await service.obtener(r.params.id);
  await P.enviar(res, `OC-${c.numero}.pdf`, (doc, ctx) => dibujarCompra(doc, c, ctx), r.query.descargar);
});

module.exports = router;
