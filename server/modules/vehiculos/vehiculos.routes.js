const { Router } = require('express');
const { z } = require('zod');
const validate = require('../../middlewares/validate');
const { requirePermiso } = require('../../middlewares/auth');
const { auditar } = require('../../utils/auditoria');
const { txt, req, num, id, idOpt, bool, paginacion } = require('../../utils/zod');
const service = require('./vehiculos.service');

const router = Router();
const ver = requirePermiso('vehiculos.ver');
const editar = requirePermiso('vehiculos.editar');

const COMBUSTIBLES = ['nafta', 'diesel', 'gnc', 'nafta_gnc', 'hibrido', 'electrico'];

const vehiculoSchema = z.object({
  cliente_id: id(),
  centro_costo_id: idOpt(),
  familia_id: id(),
  tipo_id: idOpt(),
  dominio: txt(15),
  marca: req(60, 'Ingresá la marca'),
  modelo: req(80, 'Ingresá el modelo'),
  version: txt(100),
  anio: num(z.number().int().min(1900).max(new Date().getFullYear() + 1)),
  vin: txt(40),
  nro_motor: txt(40),
  combustible: z.preprocess((v) => (v === '' ? null : v), z.enum(COMBUSTIBLES).nullable()).optional(),
  color: txt(40),
  titular: txt(150),
  km_actual: num(z.number().int().min(0).max(9999999)),
  horas_actual: num(z.number().min(0).max(999999)),
  datos_extra: z.record(z.string(), z.any()).optional().nullable(),
  notas: txt(5000),
  activo: bool(),
});

const listarSchema = z.object({
  q: z.string().trim().max(60).optional(),
  familia: z.string().max(30).optional(),
  cliente_id: z.coerce.number().int().positive().optional(),
  activo: bool(),
  ...paginacion,
});

router.get('/', ver, validate(listarSchema, 'query'), async (r, res) => {
  res.json(await service.listar(r.q));
});

router.get('/:id', ver, async (r, res) => {
  const v = await service.obtener(r.params.id);
  // Sin permiso de precios no se ven los importes del historial
  if (r.user.rol !== 'admin' && !r.user.permisos.includes('ordenes.precios')) {
    v.ordenes = v.ordenes.map((o) => ({ ...o, total: null }));
  }
  res.json(v);
});

router.post('/', editar, validate(vehiculoSchema), async (r, res) => {
  const v = await service.crear(r.body, r.user);
  auditar(r, 'crear', 'vehiculos', v.id, { dominio: v.dominio });
  res.status(201).json(v);
});

router.put('/:id', editar, validate(vehiculoSchema.partial()), async (r, res) => {
  const v = await service.actualizar(r.params.id, r.body);
  auditar(r, 'editar', 'vehiculos', v.id, r.body);
  res.json(v);
});

// --- Lecturas de km / horas (también las pueden cargar los mecánicos) ---
const lecturaSchema = z
  .object({
    km: num(z.number().int().min(0).max(9999999)),
    horas: num(z.number().min(0).max(999999)),
    fecha: txt(30),
    forzar: z.boolean().optional(),
  })
  .refine((d) => d.km != null || d.horas != null, { message: 'Ingresá km u horas', path: ['km'] });

router.post('/:id/lecturas', requirePermiso('vehiculos.editar', 'ordenes.editar'), validate(lecturaSchema), async (r, res) => {
  await service.registrarLectura(r.params.id, { ...r.body, origen: 'taller' }, r.user);
  auditar(r, 'lectura', 'vehiculos', Number(r.params.id), r.body);
  res.status(201).json(await service.obtener(r.params.id));
});

// --- Documentación ---
const fecha = () => z.preprocess((v) => (v === '' ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida').nullable()).optional();
const docSchema = z.object({
  tipo_documentacion_id: id(),
  numero: txt(60),
  entidad: txt(120),
  fecha_emision: fecha(),
  fecha_vencimiento: fecha(),
  notas: txt(255),
});

router.post('/:id/documentos', editar, validate(docSchema), async (r, res) => {
  const docId = await service.guardarDocumento(r.params.id, null, r.body);
  auditar(r, 'crear', 'vehiculo_documentos', docId, r.body);
  res.status(201).json(await service.obtener(r.params.id));
});
router.put('/:id/documentos/:did', editar, validate(docSchema.partial()), async (r, res) => {
  await service.guardarDocumento(r.params.id, r.params.did, r.body);
  auditar(r, 'editar', 'vehiculo_documentos', Number(r.params.did), r.body);
  res.json(await service.obtener(r.params.id));
});
router.delete('/:id/documentos/:did', editar, async (r, res) => {
  await service.eliminarDocumento(r.params.id, r.params.did);
  auditar(r, 'eliminar', 'vehiculo_documentos', Number(r.params.did));
  res.json(await service.obtener(r.params.id));
});

// --- Unidades vinculadas (tractor ↔ acoplado/semi) ---
router.post('/:id/vinculos', editar, validate(z.object({ remolque_id: id(), desde: fecha() })), async (r, res) => {
  await service.enganchar(Number(r.params.id), r.body.remolque_id, r.body.desde);
  auditar(r, 'enganchar', 'vehiculos', Number(r.params.id), r.body);
  res.status(201).json(await service.obtener(r.params.id));
});
router.delete('/:id/vinculos/:vid', editar, async (r, res) => {
  await service.desenganchar(Number(r.params.id), r.params.vid);
  auditar(r, 'desenganchar', 'vehiculos', Number(r.params.id), { vinculo: Number(r.params.vid) });
  res.json(await service.obtener(r.params.id));
});

module.exports = router;
