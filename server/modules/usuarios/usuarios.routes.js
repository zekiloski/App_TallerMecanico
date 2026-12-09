const { Router } = require('express');
const { z } = require('zod');
const validate = require('../../middlewares/validate');
const { requirePermiso } = require('../../middlewares/auth');
const { auditar } = require('../../utils/auditoria');
const { ROLES } = require('../../config/permisos');
const service = require('./usuarios.service');
const permisos = require('./permisos.service');

const router = Router();
router.use(requirePermiso('usuarios.editar'));

const rol = z.enum(Object.keys(ROLES), { message: 'Rol inválido' });
const base = {
  nombre: z.string().trim().min(2, 'Ingresá el nombre').max(120),
  email: z.string().trim().toLowerCase().email('Email inválido').max(150),
  rol,
  telefono: z.string().trim().max(40).optional().nullable(),
  cliente_id: z.coerce.number().int().positive().optional().nullable(),
  activo: z.boolean().optional(),
};

const crearSchema = z.object({ ...base, password: z.string().min(8, 'Mínimo 8 caracteres').max(100) });
const editarSchema = z
  .object({ ...base, password: z.string().min(8, 'Mínimo 8 caracteres').max(100).optional().or(z.literal('')) })
  .partial()
  .transform(({ password, ...r }) => (password ? { ...r, password } : r));

const listarSchema = z.object({
  q: z.string().trim().optional(),
  rol: rol.optional(),
  activo: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  page: z.coerce.number().optional(),
  pageSize: z.coerce.number().optional(),
});

router.get('/', validate(listarSchema, 'query'), async (req, res) => {
  res.json(await service.listar(req.q));
});

router.get('/permisos', async (_req, res) => {
  res.json(await permisos.matriz());
});

router.put(
  '/permisos/:rol',
  validate(z.object({ permisos: z.array(z.string()) })),
  async (req, res) => {
    if (!ROLES[req.params.rol] || req.params.rol === 'admin') {
      return res.status(400).json({ error: 'Ese rol no se puede modificar' });
    }
    await permisos.guardarRol(req.params.rol, req.body.permisos);
    auditar(req, 'editar_permisos', 'permisos_rol', null, { rol: req.params.rol });
    res.json(await permisos.matriz());
  }
);

router.get('/:id', async (req, res) => {
  res.json(await service.obtener(req.params.id));
});

router.post('/', validate(crearSchema), async (req, res) => {
  const u = await service.crear(req.body);
  auditar(req, 'crear', 'usuarios', u.id, { email: u.email, rol: u.rol });
  res.status(201).json(u);
});

router.put('/:id', validate(editarSchema), async (req, res) => {
  const u = await service.actualizar(req.params.id, req.body, req.user);
  const { password, ...detalle } = req.body;
  auditar(req, 'editar', 'usuarios', u.id, { ...detalle, password: password ? '(cambiada)' : undefined });
  res.json(u);
});

module.exports = router;
