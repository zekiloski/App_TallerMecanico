const { Router } = require('express');
const { z } = require('zod');
const validate = require('../../middlewares/validate');
const { requirePermiso } = require('../../middlewares/auth');
const { auditar } = require('../../utils/auditoria');
const { txt, req, num, idOpt, bool, paginacion } = require('../../utils/zod');
const service = require('./mantenimiento.service');

const router = Router();
const ver = requirePermiso('mantenimiento.ver');
const editar = requirePermiso('mantenimiento.editar');

const filtros = {
  familia: z.string().max(30).optional(),
  cliente_id: z.coerce.number().int().positive().optional(),
  q: z.string().trim().max(60).optional(),
  ...paginacion,
};

router.get('/resumen', ver, async (_r, res) => res.json(await service.resumen()));

router.get('/vencimientos', ver, validate(z.object({ estado: z.enum(['vencido', 'proximo', 'alertas', 'sin_datos']).optional(), ...filtros }), 'query'), async (r, res) => {
  res.json(await service.vencimientos(r.q));
});

router.get(
  '/documentos',
  requirePermiso('mantenimiento.ver', 'vehiculos.ver'),
  validate(z.object({ estado: z.enum(['vencido', 'proximo', 'alertas']).optional(), tipo: z.string().max(30).optional(), ...filtros }), 'query'),
  async (r, res) => res.json(await service.documentos(r.q))
);

// ---------------------------------------------------------------- por vehículo
router.get('/vehiculos/:id', requirePermiso('mantenimiento.ver', 'vehiculos.ver'), async (r, res) => {
  res.json(await service.delVehiculo(Number(r.params.id)));
});

router.post(
  '/vehiculos/:id/realizado',
  requirePermiso('mantenimiento.editar', 'ordenes.editar'),
  validate(
    z.object({
      tarea_ids: z.array(z.number().int().positive()).min(1, 'Elegí al menos una tarea').max(50),
      km: num(z.number().int().min(0)),
      horas: num(z.number().min(0)),
      fecha: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
      orden_id: idOpt(),
    })
  ),
  async (r, res) => {
    await service.registrarRealizado(Number(r.params.id), r.body);
    auditar(r, 'mantenimiento_realizado', 'vehiculos', Number(r.params.id), r.body);
    res.json(await service.delVehiculo(Number(r.params.id)));
  }
);

router.post('/vehiculos/:id/planes', editar, validate(z.object({ plan_id: z.number().int().positive() })), async (r, res) => {
  await service.asignarPlan(Number(r.params.id), r.body.plan_id);
  res.json(await service.delVehiculo(Number(r.params.id)));
});
router.delete('/vehiculos/:id/planes/:planId', editar, async (r, res) => {
  await service.quitarPlan(Number(r.params.id), Number(r.params.planId));
  res.json(await service.delVehiculo(Number(r.params.id)));
});

// ---------------------------------------------------------------- planes
const entero = () => num(z.number().int().min(0).max(10000000));
const planSchema = z.object({
  nombre: req(120, 'Ingresá el nombre del plan'),
  familia_id: z.number().int().positive(),
  marca: txt(60),
  modelo: txt(80),
  descripcion: txt(2000),
  activo: bool(),
  automatico: bool(),
  tareas: z
    .array(
      z.object({
        id: idOpt(),
        descripcion: req(200, 'Describí la tarea'),
        servicio_id: idOpt(),
        cada_km: entero(),
        cada_horas: entero(),
        cada_meses: num(z.number().int().min(0).max(240)),
        aviso_km: entero(),
        aviso_horas: entero(),
        aviso_dias: num(z.number().int().min(0).max(365)),
      })
    )
    .max(50),
});

router.get('/planes', ver, async (_r, res) => res.json(await service.listarPlanes()));
router.post('/planes', editar, validate(planSchema), async (r, res) => {
  const p = await service.guardarPlan(null, r.body);
  auditar(r, 'crear', 'planes_mantenimiento', p.id, { nombre: p.nombre });
  res.status(201).json(p);
});
router.put('/planes/:id', editar, validate(planSchema.partial()), async (r, res) => {
  const p = await service.guardarPlan(Number(r.params.id), r.body);
  auditar(r, 'editar', 'planes_mantenimiento', p.id, { nombre: p.nombre });
  res.json(p);
});
router.delete('/planes/:id', editar, async (r, res) => {
  await service.eliminarPlan(Number(r.params.id));
  auditar(r, 'eliminar', 'planes_mantenimiento', Number(r.params.id));
  res.json({ ok: true });
});

module.exports = router;
