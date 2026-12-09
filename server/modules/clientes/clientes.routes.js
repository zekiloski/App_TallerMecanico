const { Router } = require('express');
const { z } = require('zod');
const validate = require('../../middlewares/validate');
const { requirePermiso } = require('../../middlewares/auth');
const { auditar } = require('../../utils/auditoria');
const { txt, req, num, idOpt, bool, paginacion } = require('../../utils/zod');
const service = require('./clientes.service');

const router = Router();
const ver = requirePermiso('clientes.ver');
const editar = requirePermiso('clientes.editar');

const CONDICIONES_IVA = ['consumidor_final', 'responsable_inscripto', 'monotributo', 'exento', 'no_responsable'];

const clienteSchema = z.object({
  tipo: z.enum(['particular', 'empresa']),
  nombre: req(150, 'Ingresá el nombre o la razón social'),
  nombre_fantasia: txt(150),
  doc_tipo: z.enum(['DNI', 'CUIT', 'CUIL', 'PAS']).optional().nullable(),
  doc_numero: txt(20),
  condicion_iva: z.enum(CONDICIONES_IVA).optional(),
  telefono: txt(40),
  whatsapp: txt(40),
  email: z.preprocess((v) => (v === '' ? null : v), z.string().trim().toLowerCase().email('Email inválido').max(150).nullable()).optional(),
  direccion: txt(200),
  localidad: txt(100),
  provincia: txt(100),
  limite_aprobacion_auto: num(z.number().min(0)),
  dias_cc: num(z.number().int().min(0).max(365)),
  limite_credito: num(z.number().min(0)),
  notas: txt(5000),
  activo: bool(),
});

const listarSchema = z.object({
  q: z.string().trim().max(60).optional(),
  tipo: z.enum(['particular', 'empresa']).optional(),
  activo: bool(),
  ...paginacion,
});

router.get('/', ver, validate(listarSchema, 'query'), async (r, res) => {
  res.json(await service.listar(r.q));
});

router.get('/:id', ver, async (r, res) => {
  res.json(await service.obtener(r.params.id));
});

router.post('/', editar, validate(clienteSchema), async (r, res) => {
  const c = await service.crear(r.body);
  auditar(r, 'crear', 'clientes', c.id, { nombre: c.nombre });
  res.status(201).json(c);
});

router.put('/:id', editar, validate(clienteSchema.partial()), async (r, res) => {
  const c = await service.actualizar(r.params.id, r.body);
  auditar(r, 'editar', 'clientes', c.id, r.body);
  res.json(c);
});

// --- Centros de costo ---
const centroSchema = z.object({ nombre: req(100), direccion: txt(200), activo: bool() });

router.post('/:id/centros', editar, validate(centroSchema), async (r, res) => {
  await service.guardarCentro(r.params.id, null, r.body);
  res.status(201).json(await service.obtener(r.params.id));
});
router.put('/:id/centros/:cid', editar, validate(centroSchema.partial()), async (r, res) => {
  await service.guardarCentro(r.params.id, r.params.cid, r.body);
  res.json(await service.obtener(r.params.id));
});
router.delete('/:id/centros/:cid', editar, async (r, res) => {
  await service.eliminarCentro(r.params.id, r.params.cid);
  res.json(await service.obtener(r.params.id));
});

// --- Responsables de flota ---
const responsableSchema = z.object({
  nombre: req(120),
  email: z.string().trim().toLowerCase().email('Email inválido').max(150),
  telefono: txt(40),
  password: z.string().min(8, 'Mínimo 8 caracteres').max(100),
  centro_costo_id: idOpt(),
  limite_aprobacion: num(z.number().min(0)),
  recibe_avisos: bool(),
});
const responsableEditSchema = responsableSchema
  .omit({ email: true, password: true })
  .partial()
  .extend({
    activo: bool(),
    password: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(8, 'Mínimo 8 caracteres').max(100).optional()),
  });

router.post('/:id/responsables', editar, validate(responsableSchema), async (r, res) => {
  const id = await service.crearResponsable(r.params.id, r.body);
  auditar(r, 'crear', 'responsables_flota', id, { cliente_id: Number(r.params.id), email: r.body.email });
  res.status(201).json(await service.obtener(r.params.id));
});
router.put('/:id/responsables/:rid', editar, validate(responsableEditSchema), async (r, res) => {
  await service.actualizarResponsable(r.params.id, r.params.rid, r.body);
  auditar(r, 'editar', 'responsables_flota', Number(r.params.rid), { ...r.body, password: r.body.password ? '(cambiada)' : undefined });
  res.json(await service.obtener(r.params.id));
});

// Acceso al portal de clientes particulares
const accesoSchema = z.object({
  nombre: req(120),
  email: z.string().trim().toLowerCase().email('Email inválido').max(150),
  telefono: txt(40),
  password: z.string().min(8, 'Mínimo 8 caracteres').max(100),
});
router.post('/:id/acceso-portal', editar, validate(accesoSchema), async (r, res) => {
  const id = await service.crearAccesoPortal(r.params.id, r.body);
  auditar(r, 'crear_acceso_portal', 'usuarios', id, { cliente_id: Number(r.params.id), email: r.body.email });
  res.status(201).json(await service.obtener(r.params.id));
});
router.put(
  '/:id/acceso-portal/:uid',
  editar,
  validate(z.object({ activo: bool(), password: z.preprocess((v) => (v === '' ? undefined : v), z.string().min(8, 'Mínimo 8 caracteres').max(100).optional()) })),
  async (r, res) => {
    await service.actualizarAccesoPortal(r.params.id, r.params.uid, r.body);
    auditar(r, 'editar_acceso_portal', 'usuarios', Number(r.params.uid), { activo: r.body.activo, password: r.body.password ? '(cambiada)' : undefined });
    res.json(await service.obtener(r.params.id));
  }
);

module.exports = router;
