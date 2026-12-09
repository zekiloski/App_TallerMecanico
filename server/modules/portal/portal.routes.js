/**
 * Portal de clientes: responsables de flota y particulares con usuario.
 * Vehículos y su estado, historial, próximos services, vencimientos,
 * carga de km/horas, turnos online, presupuestos y costos (flota).
 */
const { Router } = require('express');
const { z } = require('zod');
const validate = require('../../middlewares/validate');
const { requireRol } = require('../../middlewares/auth');
const { auditar } = require('../../utils/auditoria');
const { txt, num, idOpt, paginacion } = require('../../utils/zod');
const { forbidden } = require('../../utils/errors');
const presupuestos = require('../presupuestos/presupuestos.service');
const pdf = require('../presupuestos/presupuestos.pdf');
const reportes = require('../reportes/reportes.service');
const service = require('./portal.service');

const router = Router();
router.use(requireRol('flota', 'cliente'));
router.use(async (_r, _res, next) => {
  if (!(await service.ajustes()).activo) return next(forbidden('El portal está desactivado por el taller'));
  next();
});
const soloFlota = requireRol('flota');

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida');
const vid = (r) => Number(r.params.id);

router.get('/resumen', async (r, res) => res.json(await service.resumen(r.user)));

// ---------------------------------------------------------------- vehículos
router.get('/vehiculos', async (r, res) => res.json(await service.listarVehiculos(r.user)));
router.get('/vehiculos/:id', async (r, res) => res.json(await service.vehiculo(r.user, vid(r))));

router.post(
  '/vehiculos/:id/lecturas',
  validate(
    z
      .object({ km: num(z.number().int().min(0).max(9999999)), horas: num(z.number().min(0).max(999999)) })
      .refine((d) => d.km != null || d.horas != null, { message: 'Ingresá km u horas', path: ['km'] })
  ),
  async (r, res) => {
    const v = await service.cargarLectura(r.user, vid(r), r.body);
    auditar(r, 'lectura_portal', 'vehiculos', vid(r), r.body);
    res.status(201).json(v);
  }
);

router.get('/vencimientos', async (r, res) => res.json(await service.vencimientos(r.user)));

// ---------------------------------------------------------------- turnos online
/** Servicios para elegir al pedir turno (sin precios) */
router.get('/servicios', async (_r, res) => {
  res.json(await require('../../db/knex')('servicios_catalogo').where({ activo: true }).orderBy(['categoria', 'nombre']).select('id', 'nombre', 'categoria', 'familia_id', 'horas_estandar'));
});

router.get('/turnos', async (r, res) => res.json(await service.misTurnos(r.user)));

router.get(
  '/turnos/disponibles',
  validate(z.object({ vehiculo_id: z.coerce.number().int().positive(), fecha, servicio_id: idOpt() }), 'query'),
  async (r, res) => res.json(await service.turnosDisponibles(r.user, r.q))
);

router.post(
  '/turnos',
  validate(z.object({ vehiculo_id: z.coerce.number().int().positive(), servicio_id: idOpt(), inicio: z.string().min(10).max(40), notas: txt(500) })),
  async (r, res) => {
    const t = await service.pedirTurno(r.user, r.body);
    auditar(r, 'turno_portal', 'turnos', t.id, { vehiculo_id: t.vehiculo_id, inicio: t.inicio });
    res.status(201).json(t);
  }
);

router.post('/turnos/:id/cancelar', async (r, res) => {
  await service.cancelarTurno(r.user, vid(r));
  auditar(r, 'cancelar_portal', 'turnos', vid(r));
  res.json({ ok: true });
});

// ---------------------------------------------------------------- costos (flota)
router.get('/costos', soloFlota, validate(z.object({ desde: fecha.optional(), hasta: fecha.optional() }), 'query'), async (r, res) => {
  const al = await service.alcance(r.user);
  const filtros = { ...r.q, clientes_ids: al.clientes.map((c) => c.cliente_id) };
  if (al.clientes.length === 1 && al.clientes[0].centro_costo_id) filtros.centro_costo_id = al.clientes[0].centro_costo_id;
  const rep = await reportes.costoVehiculo(filtros);
  // Sin link interno del taller
  delete rep.enlace;
  res.json(rep);
});

// ---------------------------------------------------------------- presupuestos
/** Cliente particular: sus presupuestos (se aprueban con el link público) */
router.get('/mis-presupuestos', async (r, res) => res.json(await service.presupuestosCliente(r.user)));

/** Flota: presupuestos de la empresa (si el responsable tiene un centro de costo, solo esos vehículos) */
router.get(
  '/presupuestos',
  soloFlota,
  validate(z.object({ estado: z.enum(['pendientes', 'aprobado', 'aprobado_parcial', 'rechazado', 'vencido']).optional(), ...paginacion }), 'query'),
  async (r, res) => {
    const resp = await presupuestos.responsabilidades(r.user);
    if (!resp.length) return res.json({ data: [], total: 0, page: 1, pageSize: 20, pages: 1 });
    const filtros = { ...r.q, clientes_ids: resp.map((x) => x.cliente_id) };
    // Con un solo centro de costo asignado, se filtra por él
    if (resp.length === 1 && resp[0].centro_costo_id) filtros.centro_costo_id = resp[0].centro_costo_id;
    if (filtros.estado === 'pendientes') filtros.estado = 'enviado';
    // Un borrador nunca se muestra a la flota
    res.json(await presupuestos.listar({ ...filtros, sin_borradores: true }));
  }
);

async function propio(r) {
  const p = await presupuestos.obtener(r.params.id);
  if (p.estado === 'borrador') throw forbidden('Este presupuesto todavía no fue enviado');
  return presupuestos.verificarAccesoFlota(r.user, p);
}

router.get('/presupuestos/:id', soloFlota, async (r, res) => {
  const resp = await propio(r);
  res.json({ ...(await presupuestos.obtener(r.params.id, { publico: true })), limite_aprobacion: Number(resp.limite_aprobacion || 0) });
});

router.post('/presupuestos/:id/responder', soloFlota, validate(z.object({ decisiones: presupuestos.decisiones, comentario: txt(1000) })), async (r, res) => {
  const p = await presupuestos.responderFlota(Number(r.params.id), r.body, r.user, r.ip);
  auditar(r, 'responder_flota', 'presupuestos', p.id, { estado: p.estado });
  res.json(p);
});

router.get('/presupuestos/:id/pdf', soloFlota, async (r, res) => {
  await propio(r);
  const p = await presupuestos.obtener(r.params.id, { publico: true });
  await pdf.enviar(res, `Presupuesto-${p.numero}.pdf`, (doc, ctx) => pdf.dibujarPresupuesto(doc, p, ctx));
});

module.exports = router;
