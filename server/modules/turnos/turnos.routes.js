const { Router } = require('express');
const { z } = require('zod');
const validate = require('../../middlewares/validate');
const { requirePermiso } = require('../../middlewares/auth');
const { auditar } = require('../../utils/auditoria');
const { txt, num, idOpt, bool } = require('../../utils/zod');
const service = require('./turnos.service');

const router = Router();
const ver = requirePermiso('turnos.ver');
const editar = requirePermiso('turnos.editar');

const fechaHora = z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Fecha y hora inválidas');
const hora = z.string().regex(/^\d{2}:\d{2}$/, 'Formato HH:MM');

const datos = z.object({
  cliente_id: idOpt(),
  vehiculo_id: idOpt(),
  box_id: idOpt(),
  servicio_id: idOpt(),
  inicio: fechaHora,
  fin: fechaHora.optional().nullable(),
  duracion_min: num(z.number().int().min(5).max(24 * 60)),
  estado: z.enum(['pendiente', 'confirmado']).optional(),
  contacto_nombre: txt(120),
  contacto_telefono: txt(40),
  notas: txt(2000),
  forzar: z.boolean().optional(),
});

router.get('/agenda', ver, async (_r, res) => res.json(await service.agenda()));

router.put(
  '/agenda',
  requirePermiso('config.editar', 'turnos.editar'),
  validate(
    z.object({
      hora_inicio: hora,
      hora_fin: hora,
      intervalo_min: z.coerce.number().int().min(10).max(120),
      duracion_defecto_min: z.coerce.number().int().min(10).max(600),
      dias: z.array(z.number().int().min(0).max(6)).min(1, 'Elegí al menos un día'),
    })
  ),
  async (r, res) => {
    const out = await service.guardarAgenda(r.body);
    auditar(r, 'config_agenda', 'configuracion', null, r.body);
    res.json(out);
  }
);

router.get('/hoy', ver, async (_r, res) => res.json(await service.hoy()));

router.get(
  '/disponibles',
  ver,
  validate(
    z.object({
      fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      duracion_min: z.coerce.number().int().min(5).max(600).optional(),
      box_id: z.coerce.number().int().positive().optional(),
      familia: z.string().max(30).optional(),
    }),
    'query'
  ),
  async (r, res) => res.json(await service.disponibles(r.q))
);

router.get(
  '/',
  ver,
  validate(
    z.object({
      desde: fechaHora.optional(),
      hasta: fechaHora.optional(),
      box_id: z.coerce.number().int().positive().optional(),
      estado: z.enum(service.ESTADOS).optional(),
      cliente_id: z.coerce.number().int().positive().optional(),
      vehiculo_id: z.coerce.number().int().positive().optional(),
      incluir_cancelados: bool(),
      proximos: bool(),
    }),
    'query'
  ),
  async (r, res) => {
    if (r.q.proximos) return res.json(await service.proximos(r.q));
    res.json(await service.listar(r.q));
  }
);

router.get('/:id', ver, async (r, res) => res.json(await service.obtener(Number(r.params.id))));

router.post('/', editar, validate(datos), async (r, res) => {
  const t = await service.crear(r.body, r.user);
  auditar(r, 'crear', 'turnos', t.id);
  res.status(201).json(t);
});

router.put('/:id', editar, validate(datos.partial()), async (r, res) => {
  res.json(await service.actualizar(Number(r.params.id), r.body));
});

router.post('/:id/estado', editar, validate(z.object({ estado: z.enum(['pendiente', 'confirmado', 'cancelado']) })), async (r, res) => {
  const t = await service.cambiarEstado(Number(r.params.id), r.body.estado);
  auditar(r, 'estado', 'turnos', t.id, r.body);
  res.json(t);
});

router.delete('/:id', editar, async (r, res) => {
  await service.eliminar(Number(r.params.id));
  auditar(r, 'eliminar', 'turnos', Number(r.params.id));
  res.json({ ok: true });
});

module.exports = router;
