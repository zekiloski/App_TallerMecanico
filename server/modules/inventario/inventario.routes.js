const { Router } = require('express');
const { z } = require('zod');
const validate = require('../../middlewares/validate');
const { requirePermiso } = require('../../middlewares/auth');
const { auditar } = require('../../utils/auditoria');
const { txt, req, num, idOpt, bool, paginacion } = require('../../utils/zod');
const service = require('./inventario.service');

const router = Router();
const ver = requirePermiso('inventario.ver');
const editar = requirePermiso('inventario.editar');

/** Sin permiso de precios (mecánicos) no se ven costos ni precios */
const verPrecios = (user) => user.rol === 'admin' || user.permisos.includes('ordenes.precios');
const OCULTOS = ['costo', 'margen_pct', 'precio_venta', 'moneda_costo'];
const limpiar = (user, r) => (verPrecios(user) ? r : Object.fromEntries(Object.entries(r).filter(([k]) => !OCULTOS.includes(k))));

const UNIDADES = ['unidad', 'litro', 'envase', 'kg', 'metro', 'juego'];

const repuestoSchema = z.object({
  codigo_interno: txt(40),
  codigo_original: txt(60),
  descripcion: req(200, 'Ingresá la descripción'),
  marca: txt(60),
  categoria_id: idOpt(),
  unidad: z.enum(UNIDADES).optional(),
  ubicacion: txt(60),
  moneda_costo: z.enum(['ARS', 'USD']).optional(),
  costo: num(z.number().min(0)),
  margen_pct: num(z.number().min(0).max(1000)),
  precio_venta: num(z.number().min(0)),
  alicuota_iva: num(z.number().min(0).max(27)),
  stock_minimo: num(z.number().min(0)),
  stock_inicial: num(z.number().min(0)),
  activo: bool(),
  equivalencias: z
    .array(z.object({ codigo: z.string().trim().min(1).max(60), marca: txt(60), equivalente_id: idOpt() }))
    .max(50)
    .optional(),
  compatibilidad: z
    .array(
      z.object({
        familia_id: idOpt(),
        marca: txt(60),
        modelo: txt(80),
        anio_desde: num(z.number().int().min(1900).max(2100)),
        anio_hasta: num(z.number().int().min(1900).max(2100)),
      })
    )
    .max(100)
    .optional(),
});

/** En el alta, los números vacíos toman el valor por defecto de la base */
const sinNulos = (o) => Object.fromEntries(Object.entries(o).filter(([k, v]) => v !== null || ['precio_venta', 'codigo_interno', 'codigo_original', 'marca', 'ubicacion', 'categoria_id'].includes(k)));

const listarSchema = z.object({
  q: z.string().trim().max(60).optional(),
  categoria_id: z.coerce.number().int().positive().optional(),
  stock_bajo: bool(),
  activo: bool(),
  ...paginacion,
});

router.get('/', ver, validate(listarSchema, 'query'), async (r, res) => {
  const out = await service.listar(r.q);
  out.data = out.data.map((x) => limpiar(r.user, x));
  res.json(out);
});

router.get('/buscar', requirePermiso('inventario.ver', 'ordenes.editar', 'presupuestos.editar', 'compras.editar'), async (r, res) => {
  const q = String(r.query.q || '').trim().slice(0, 60);
  if (q.length < 2) return res.json([]);
  const vehiculoId = Number(r.query.vehiculo_id) || null;
  const rows = await service.buscar(q, vehiculoId);
  res.json(rows.map((x) => limpiar(r.user, x)));
});

router.get('/categorias', ver, async (_r, res) => res.json(await service.categorias()));
const categoriaSchema = z.object({ nombre: req(80, 'Ingresá el nombre'), padre_id: idOpt() });
router.post('/categorias', editar, validate(categoriaSchema), async (r, res) => {
  res.status(201).json({ id: await service.guardarCategoria(null, r.body) });
});
router.put('/categorias/:id', editar, validate(categoriaSchema), async (r, res) => {
  res.json({ id: await service.guardarCategoria(Number(r.params.id), r.body) });
});
router.delete('/categorias/:id', editar, async (r, res) => {
  await service.eliminarCategoria(Number(r.params.id));
  res.json({ ok: true });
});

router.post('/recalcular-precios', editar, requirePermiso('ordenes.precios'), validate(z.object({ solo_usd: z.boolean().optional() })), async (r, res) => {
  const out = await service.recalcularPrecios(r.body);
  auditar(r, 'recalcular_precios', 'repuestos', null, out);
  res.json(out);
});

router.get('/:id', ver, async (r, res) => {
  const x = await service.obtener(r.params.id);
  if (!verPrecios(r.user)) {
    x.movimientos = x.movimientos.map(({ costo_unitario, ...m }) => m);
    delete x.cotizacion_usd;
  }
  res.json(limpiar(r.user, x));
});

router.post('/', editar, validate(repuestoSchema), async (r, res) => {
  const body = sinNulos(r.body);
  if (!verPrecios(r.user)) OCULTOS.forEach((k) => delete body[k]);
  const x = await service.crear(body, r.user);
  auditar(r, 'crear', 'repuestos', x.id, { codigo: x.codigo_interno });
  res.status(201).json(limpiar(r.user, x));
});

router.put('/:id', editar, validate(repuestoSchema.partial()), async (r, res) => {
  const body = { ...r.body };
  if (!verPrecios(r.user)) OCULTOS.forEach((k) => delete body[k]);
  // Números obligatorios en la base: vacío = 0
  for (const k of ['costo', 'margen_pct', 'stock_minimo']) if (body[k] === null) body[k] = 0;
  if (body.alicuota_iva === null) delete body.alicuota_iva;
  const x = await service.actualizar(Number(r.params.id), body);
  auditar(r, 'editar', 'repuestos', x.id, r.body);
  res.json(limpiar(r.user, x));
});

router.post(
  '/:id/ajuste',
  editar,
  validate(z.object({ stock_real: num(z.number().min(-100000).max(1000000)), diferencia: num(z.number()), nota: req(255, 'Indicá el motivo del ajuste') })),
  async (r, res) => {
    const x = await service.ajustar(Number(r.params.id), r.body, r.user);
    auditar(r, 'ajuste_stock', 'repuestos', x.id, r.body);
    res.json(limpiar(r.user, x));
  }
);

module.exports = router;
