const { Router } = require('express');
const db = require('../../db/knex');
const { requirePermiso } = require('../../middlewares/auth');
const mantenimiento = require('../mantenimiento/mantenimiento.service');
const turnos = require('../turnos/turnos.service');
const neumaticos = require('../neumaticos/neumaticos.service');

const router = Router();

/**
 * Resumen del tablero: taller, turnos de hoy, vencimientos de mantenimiento
 * y documentación, neumáticos gastados, stock y presupuestos.
 */
router.get('/resumen', requirePermiso('dashboard.ver'), async (req, res) => {
  const verFinanzas = req.user.rol === 'admin' || req.user.permisos.includes('dashboard.finanzas');
  const hoy = new Date();
  const inicioMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1);

  const enTaller = db('ordenes as o')
    .join('estados_orden as e', 'e.id', 'o.estado_id')
    .where('e.es_final', false);

  const [porFamilia, porEstado, urgentes, turnosHoy, stockBajo, facturacion, presupuestos, venc, gomas] = await Promise.all([
    db('familias_vehiculo as f')
      .where('f.activa', true)
      .leftJoin(
        enTaller
          .clone()
          .join('vehiculos as v', 'v.id', 'o.vehiculo_id')
          .select('v.familia_id')
          .count({ cantidad: '*' })
          .groupBy('v.familia_id')
          .as('x'),
        'x.familia_id',
        'f.id'
      )
      .orderBy('f.orden')
      .select('f.codigo', 'f.nombre', db.raw('COALESCE(x.cantidad, 0) as cantidad')),
    db('estados_orden as e')
      .where('e.activo', true)
      .leftJoin('ordenes as o', 'o.estado_id', 'e.id')
      .groupBy('e.id', 'e.codigo', 'e.nombre', 'e.color', 'e.orden', 'e.es_final')
      .orderBy('e.orden')
      .select('e.codigo', 'e.nombre', 'e.color', 'e.es_final')
      .count({ cantidad: 'o.id' }),
    enTaller
      .clone()
      .where('o.prioridad', 'urgente')
      .join('vehiculos as v', 'v.id', 'o.vehiculo_id')
      .join('clientes as c', 'c.id', 'o.cliente_id')
      .orderBy('o.fecha_ingreso')
      .limit(10)
      .select('o.id', 'o.numero', 'v.dominio', 'v.marca', 'v.modelo', 'c.nombre as cliente', 'e.nombre as estado'),
    req.user.rol === 'admin' || req.user.permisos.includes('turnos.ver') ? turnos.hoy() : [],
    db('repuestos')
      .where('activo', true)
      .whereRaw('stock_actual <= stock_minimo')
      .where('stock_minimo', '>', 0)
      .count({ cantidad: '*' })
      .first(),
    verFinanzas
      ? db('comprobantes').where('fecha', '>=', inicioMes).whereNot('estado', 'anulado').sum({ total: 'total' }).first()
      : null,
    db('presupuestos').where('estado', 'enviado').count({ cantidad: '*' }).first(),
    mantenimiento.resumen(),
    neumaticos.resumen(),
  ]);

  res.json({
    porFamilia: porFamilia.map((r) => ({ ...r, cantidad: Number(r.cantidad) })),
    porEstado: porEstado.map((r) => ({ ...r, cantidad: Number(r.cantidad) })),
    urgentes,
    turnosHoy: turnosHoy.length,
    turnosDelDia: turnosHoy.map((t) => ({ id: t.id, inicio: t.inicio, fin: t.fin, estado: t.estado, dominio: t.dominio, marca: t.marca, modelo: t.modelo, cliente: t.cliente_nombre || t.contacto_nombre, box: t.box_nombre, servicio: t.servicio_nombre, orden_id: t.orden_id })),
    mantenimiento: venc,
    neumaticosGastados: gomas.bajos,
    stockBajo: Number(stockBajo?.cantidad || 0),
    presupuestosPendientes: Number(presupuestos?.cantidad || 0),
    facturacionMes: facturacion ? Number(facturacion.total || 0) : null,
  });
});

module.exports = router;
