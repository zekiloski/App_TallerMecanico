const { Router } = require('express');
const { z } = require('zod');
const validate = require('../../middlewares/validate');
const { requirePermiso } = require('../../middlewares/auth');
const { auditar } = require('../../utils/auditoria');
const { txt, req, num, idOpt, bool, paginacion } = require('../../utils/zod');
const service = require('./neumaticos.service');

const router = Router();
const ver = requirePermiso('vehiculos.ver', 'mantenimiento.ver');
// Los mecánicos montan y rotan desde la orden: alcanza con poder editar órdenes
const operar = requirePermiso('vehiculos.editar', 'mantenimiento.editar', 'ordenes.editar');
const editar = requirePermiso('vehiculos.editar', 'mantenimiento.editar');

const posicion = z.string().trim().min(1).max(10);
const fecha = z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional());
const profundidad = (requerida = false) =>
  requerida ? z.coerce.number({ error: 'Ingresá la profundidad' }).min(0).max(40) : num(z.number().min(0).max(40));
const comunes = { km: num(z.number().int().min(0)), horas: num(z.number().min(0)), orden_id: idOpt(), notas: txt(255), fecha };

const datos = z.object({
  codigo: txt(40),
  marca: txt(60),
  modelo: txt(80),
  medida: req(40, 'Ingresá la medida'),
  serie_dot: txt(60),
  profundidad_inicial: profundidad(),
  cant_recapados: num(z.number().int().min(0).max(10)),
  costo: num(z.number().min(0)),
  cliente_id: idOpt(),
  km_acumulados: num(z.number().int().min(0)),
  vehiculo_id: idOpt(),
  posicion: posicion.optional().nullable(),
  ...comunes,
});

router.get(
  '/',
  ver,
  validate(
    z.object({
      q: z.string().trim().max(60).optional(),
      estado: z.enum([...service.ESTADOS, 'disponibles']).optional(),
      vehiculo_id: z.coerce.number().int().positive().optional(),
      cliente_id: z.coerce.number().int().positive().optional(),
      medida: z.string().trim().max(40).optional(),
      alerta: bool(),
      ...paginacion,
    }),
    'query'
  ),
  async (r, res) => res.json(await service.listar(r.q))
);

router.get('/medidas', ver, async (_r, res) => res.json(await service.medidas()));
router.get('/resumen', ver, async (_r, res) => res.json(await service.resumen()));

// ---------------------------------------------------------------- por vehículo
router.get('/vehiculo/:id', ver, async (r, res) => res.json(await service.delVehiculo(Number(r.params.id))));

router.post(
  '/vehiculo/:id/rotar',
  operar,
  validate(z.object({ origen: posicion, destino: posicion, km: comunes.km, orden_id: comunes.orden_id, notas: comunes.notas })),
  async (r, res) => {
    const out = await service.rotar(Number(r.params.id), r.body, r.user);
    auditar(r, 'neumaticos_rotacion', 'vehiculos', Number(r.params.id), r.body);
    res.json(out);
  }
);

router.post(
  '/vehiculo/:id/mediciones',
  operar,
  validate(
    z.object({
      km: comunes.km,
      orden_id: comunes.orden_id,
      mediciones: z.array(z.object({ neumatico_id: z.number().int().positive(), profundidad: profundidad(true) })).min(1).max(30),
    })
  ),
  async (r, res) => res.json(await service.medirVarios(Number(r.params.id), r.body, r.user))
);

router.put(
  '/vehiculo/:id/esquema',
  editar,
  validate(
    z.object({
      ejes: z
        .array(z.object({ tipo: z.enum(['direccional', 'traccion', 'portador']), duales: z.boolean() }))
        .max(8)
        .nullable(),
    })
  ),
  async (r, res) => res.json(await service.guardarEsquema(Number(r.params.id), r.body.ejes))
);

// ---------------------------------------------------------------- neumático
router.get('/:id', ver, async (r, res) => res.json(await service.obtener(Number(r.params.id))));

router.post('/', operar, validate(datos), async (r, res) => {
  const n = await service.crear(r.body, r.user);
  auditar(r, 'crear', 'neumaticos', n.id, { codigo: n.codigo });
  res.status(201).json(n);
});

router.put('/:id', editar, validate(datos.partial()), async (r, res) => {
  res.json(await service.actualizar(Number(r.params.id), r.body));
});

router.delete('/:id', editar, async (r, res) => {
  await service.eliminar(Number(r.params.id));
  auditar(r, 'eliminar', 'neumaticos', Number(r.params.id));
  res.json({ ok: true });
});

router.post(
  '/:id/montar',
  operar,
  validate(z.object({ vehiculo_id: z.number().int().positive(), posicion, ...comunes })),
  async (r, res) => res.json(await service.montar(Number(r.params.id), r.body, r.user))
);

router.post(
  '/:id/desmontar',
  operar,
  validate(z.object({ destino: z.enum(['stock', 'recapado', 'descarte']).optional(), profundidad: profundidad(), ...comunes })),
  async (r, res) => res.json(await service.desmontar(Number(r.params.id), r.body, r.user))
);

router.post('/:id/medir', operar, validate(z.object({ profundidad: profundidad(true), ...comunes })), async (r, res) => {
  res.json(await service.medir(Number(r.params.id), r.body, r.user));
});

router.post('/:id/recapar', editar, validate(z.object({ profundidad_nueva: profundidad(), notas: txt(255), fecha })), async (r, res) => {
  res.json(await service.recapar(Number(r.params.id), r.body, r.user));
});

router.post('/:id/descartar', editar, validate(z.object({ motivo: txt(255), profundidad: profundidad(), fecha })), async (r, res) => {
  res.json(await service.descartar(Number(r.params.id), r.body, r.user));
});

module.exports = router;
