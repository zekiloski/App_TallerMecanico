const { Router } = require('express');
const { z } = require('zod');
const db = require('../../db/knex');
const validate = require('../../middlewares/validate');
const { requirePermiso } = require('../../middlewares/auth');
const { auditar } = require('../../utils/auditoria');
const { txt, req, num, idOpt, bool, paginacion } = require('../../utils/zod');
const { paginate, likeEscape } = require('../../utils/db-utils');
const P = require('../../utils/pdf');
const service = require('./caja.service');
const cc = require('./cc.service');
const pdf = require('./caja.pdf');

const router = Router();
const ver = requirePermiso('caja.ver');
const operar = requirePermiso('caja.operar');

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida');
const monto = z.coerce.number({ error: 'Ingresá el monto' }).positive('Tiene que ser mayor a 0').max(1e11);

// ---------------------------------------------------------------- caja del día
router.get('/actual', ver, async (_r, res) => res.json(await service.actual()));

router.post('/abrir', operar, validate(z.object({ monto_apertura: num(z.number().min(0)), notas: txt(500) })), async (r, res) => {
  const c = await service.abrir({ ...r.body, monto_apertura: r.body.monto_apertura ?? 0 }, r.user);
  auditar(r, 'abrir', 'cajas', c.id, { monto_apertura: c.monto_apertura });
  res.status(201).json(c);
});

router.post(
  '/movimientos',
  operar,
  validate(z.object({ tipo: z.enum(['ingreso', 'egreso']), concepto: req(200, 'Indicá el concepto'), medio: z.enum(Object.keys(service.MEDIOS)).exclude(['cuenta_corriente']).optional(), monto })),
  async (r, res) => {
    const c = await service.movimiento(r.body, r.user);
    auditar(r, 'movimiento', 'cajas', c.id, r.body);
    res.status(201).json(c);
  }
);

router.post('/cerrar', operar, validate(z.object({ monto_declarado: z.coerce.number({ error: 'Ingresá el efectivo contado' }).min(0), notas: txt(1000) })), async (r, res) => {
  const c = await service.cerrar(r.body, r.user);
  auditar(r, 'cerrar', 'cajas', c.id, { declarado: c.monto_declarado, diferencia: c.diferencia });
  res.json(c);
});

router.get('/historial', ver, validate(z.object(paginacion), 'query'), async (r, res) => res.json(await service.listarCajas(r.q)));
router.get('/cajas/:id', ver, async (r, res) => res.json(await service.detalle(Number(r.params.id))));
router.get('/cajas/:id/pdf', ver, async (r, res) => {
  const c = await service.detalle(Number(r.params.id));
  await P.enviar(res, `Caja-${c.fecha}.pdf`, (doc, ctx) => pdf.dibujarCaja(doc, c, ctx), r.query.descargar);
});

// ---------------------------------------------------------------- cobros
const pagoSchema = z.object({
  medio: z.enum(Object.keys(service.MEDIOS)),
  monto,
  cuotas: num(z.number().int().min(1).max(36)),
  referencia: txt(120),
  fecha_cheque: z.preprocess((v) => (v === '' ? null : v), fecha.nullable()).optional(),
});

router.post(
  '/cobros',
  operar,
  validate(
    z
      .object({
        cliente_id: idOpt(),
        orden_id: idOpt(),
        pagador: z.enum(['cliente', 'aseguradora']).optional(),
        pagos: z.array(pagoSchema).min(1, 'Cargá al menos un medio de pago').max(10),
        notas: txt(255),
      })
      .refine((d) => d.cliente_id || d.orden_id, { message: 'Elegí el cliente o la orden', path: ['cliente_id'] })
  ),
  async (r, res) => {
    const rec = await service.cobrar(r.body, r.user);
    auditar(r, 'cobrar', 'cobros', rec.numero, { orden_id: rec.orden_id, total: rec.total });
    res.status(201).json(rec);
  }
);

router.get(
  '/cobros',
  ver,
  validate(
    z.object({
      q: z.string().trim().max(60).optional(),
      desde: fecha.optional(),
      hasta: fecha.optional(),
      medio: z.string().max(30).optional(),
      cliente_id: z.coerce.number().int().positive().optional(),
      orden_id: z.coerce.number().int().positive().optional(),
      incluir_anulados: bool(),
      ...paginacion,
    }),
    'query'
  ),
  async (r, res) => res.json(await service.listarCobros(r.q))
);

router.get('/recibos/:numero', ver, async (r, res) => res.json(await service.recibo(Number(r.params.numero))));
router.get('/recibos/:numero/pdf', ver, async (r, res) => {
  const rec = await service.recibo(Number(r.params.numero));
  await P.enviar(res, `Recibo-${rec.numero}.pdf`, (doc, ctx) => pdf.dibujarRecibo(doc, rec, ctx), r.query.descargar);
});
router.post('/recibos/:numero/anular', operar, validate(z.object({ motivo: req(255, 'Indicá el motivo') })), async (r, res) => {
  const rec = await service.anular(Number(r.params.numero), r.body.motivo, r.user);
  auditar(r, 'anular', 'cobros', rec.numero, r.body);
  res.json(rec);
});

// Cobros y comprobantes de una orden (los mecánicos no ven importes)
router.get('/ordenes/:id', requirePermiso('caja.ver', 'ordenes.precios'), async (r, res) => res.json(await service.deOrden(Number(r.params.id))));

// ---------------------------------------------------------------- comprobantes
router.post(
  '/ordenes/:id/comprobante',
  operar,
  validate(z.object({ pagador: z.enum(['cliente', 'aseguradora']).optional(), observaciones: txt(1000) })),
  async (r, res) => {
    const c = await service.emitirComprobante(Number(r.params.id), r.body, r.user);
    auditar(r, 'emitir', 'comprobantes', c.id, { numero: c.numero, total: c.total });
    res.status(201).json(c);
  }
);
router.get(
  '/comprobantes',
  ver,
  validate(z.object({ q: z.string().trim().max(60).optional(), desde: fecha.optional(), hasta: fecha.optional(), ...paginacion }), 'query'),
  async (r, res) => res.json(await service.listarComprobantes(r.q))
);
router.get('/comprobantes/:id/pdf', requirePermiso('caja.ver', 'ordenes.precios'), async (r, res) => {
  const c = await service.obtenerComprobante(Number(r.params.id));
  await P.enviar(res, `Comprobante-${c.tipo}-${c.numero}.pdf`, (doc, ctx) => pdf.dibujarComprobante(doc, c, ctx), r.query.descargar);
});
router.post('/comprobantes/:id/anular', operar, validate(z.object({ motivo: req(255, 'Indicá el motivo') })), async (r, res) => {
  const c = await service.anularComprobante(Number(r.params.id), r.body.motivo);
  auditar(r, 'anular', 'comprobantes', c.id, r.body);
  res.json(c);
});

// ---------------------------------------------------------------- cuentas corrientes
router.get(
  '/cc',
  ver,
  validate(z.object({ q: z.string().trim().max(60).optional(), solo_deudores: bool(), solo_vencidos: bool(), ...paginacion }), 'query'),
  async (r, res) => res.json(await cc.saldos(r.q))
);
router.get('/cc/:clienteId', ver, validate(z.object({ desde: fecha.optional(), hasta: fecha.optional() }), 'query'), async (r, res) => {
  res.json(await cc.detalle(Number(r.params.clienteId), r.q));
});
router.post(
  '/cc/:clienteId/ajustes',
  operar,
  validate(z.object({ tipo: z.enum(['debito', 'credito']), concepto: req(200, 'Indicá el concepto'), monto, fecha_vencimiento: z.preprocess((v) => (v === '' ? null : v), fecha.nullable()).optional() })),
  async (r, res) => {
    const out = await cc.ajuste(Number(r.params.clienteId), r.body, r.user);
    auditar(r, 'ajuste_cc', 'clientes', Number(r.params.clienteId), r.body);
    res.status(201).json(out);
  }
);
router.delete('/cc/:clienteId/movimientos/:movId', operar, async (r, res) => {
  const out = await cc.eliminarAjuste(Number(r.params.clienteId), Number(r.params.movId));
  auditar(r, 'eliminar_ajuste_cc', 'clientes', Number(r.params.clienteId), { mov: Number(r.params.movId) });
  res.json(out);
});
router.get('/cc/:clienteId/resumen', ver, validate(z.object({ mes: z.string().regex(/^\d{4}-\d{2}$/, 'Mes inválido') }), 'query'), async (r, res) => {
  const d = await cc.resumenMensual(Number(r.params.clienteId), r.q.mes);
  await P.enviar(res, `Resumen-${d.cliente.nombre.replace(/[^\w]+/g, '_')}-${r.q.mes}.pdf`, (doc, ctx) => pdf.dibujarResumen(doc, d, ctx), r.query.descargar);
});

// ---------------------------------------------------------------- siniestros
router.get(
  '/siniestros',
  requirePermiso('caja.ver', 'ordenes.precios'),
  validate(z.object({ q: z.string().trim().max(60).optional(), estado: z.enum(['denunciado', 'peritado', 'aprobado', 'cobrado', 'pendientes']).optional(), ...paginacion }), 'query'),
  async (r, res) => {
    const q = db('siniestros as s')
      .join('ordenes as o', 'o.id', 's.orden_id')
      .join('estados_orden as e', 'e.id', 'o.estado_id')
      .join('clientes as c', 'c.id', 'o.cliente_id')
      .join('vehiculos as v', 'v.id', 'o.vehiculo_id')
      .orderBy('s.id', 'desc')
      .select(
        's.*',
        'o.numero as orden_numero',
        'o.total as orden_total',
        'o.fecha_ingreso',
        'e.nombre as orden_estado',
        'e.color as orden_estado_color',
        'c.nombre as cliente',
        'v.dominio',
        'v.marca',
        'v.modelo',
        db.raw("(SELECT COALESCE(SUM(monto),0) FROM cobros WHERE orden_id = s.orden_id AND pagador = 'aseguradora' AND anulado = 0) as cobrado_aseguradora"),
        db.raw("(SELECT COALESCE(SUM(monto),0) FROM cobros WHERE orden_id = s.orden_id AND pagador = 'cliente' AND anulado = 0) as cobrado_cliente")
      );
    if (r.q.estado === 'pendientes') q.whereNot('s.estado', 'cobrado');
    else if (r.q.estado) q.where('s.estado', r.q.estado);
    if (r.q.q) {
      const like = `%${likeEscape(r.q.q)}%`;
      q.where((w) => w.where('s.aseguradora', 'like', like).orWhere('s.nro_siniestro', 'like', like).orWhere('v.dominio', 'like', like).orWhere('c.nombre', 'like', like));
    }
    const out = await paginate(q, r.q);
    const [tot] = await db('siniestros').whereNot('estado', 'cobrado').select(db.raw('COALESCE(SUM(monto_aseguradora),0) as a_cobrar'), db.raw('COUNT(*) as abiertos'));
    res.json({ ...out, resumen: { a_cobrar: Number(tot.a_cobrar), abiertos: Number(tot.abiertos) } });
  }
);

router.get('/medios', ver, (_r, res) => res.json(service.MEDIOS));

module.exports = router;
