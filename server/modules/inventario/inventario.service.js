/**
 * Inventario de repuestos: ABM con equivalencias y compatibilidad,
 * precios con margen (costo en ARS o USD), ajustes y movimientos.
 */
const db = require('../../db/knex');
const { paginate, likeEscape, siguienteNumero } = require('../../utils/db-utils');
const { notFound, badRequest, conflict } = require('../../utils/errors');
const { r2 } = require('../../utils/totales');
const config = require('../configuracion/configuracion.service');
const stock = require('./stock.service');

async function cotizacionUsd() {
  const f = await config.obtener('facturacion', {});
  return Number(f.cotizacion_usd || 0);
}

/** Precio de venta sin IVA en ARS: costo (convertido si es USD) + margen */
function calcularPrecio({ costo, moneda_costo, margen_pct }, cotizacion) {
  const costoArs = Number(costo || 0) * (moneda_costo === 'USD' ? Number(cotizacion || 0) : 1);
  return r2(costoArs * (1 + Number(margen_pct || 0) / 100));
}

// ================================================================ consultas
function listar({ q, categoria_id, stock_bajo, activo = true, page, pageSize }) {
  const query = db('repuestos as r')
    .leftJoin('categorias_repuesto as c', 'c.id', 'r.categoria_id')
    .select(
      'r.id',
      'r.codigo_interno',
      'r.codigo_original',
      'r.descripcion',
      'r.marca',
      'r.unidad',
      'r.ubicacion',
      'r.moneda_costo',
      'r.costo',
      'r.margen_pct',
      'r.precio_venta',
      'r.alicuota_iva',
      'r.stock_actual',
      'r.stock_minimo',
      'r.activo',
      'c.nombre as categoria'
    )
    .orderBy('r.descripcion');
  if (activo !== undefined) query.where('r.activo', activo);
  if (categoria_id) query.where((w) => w.where('r.categoria_id', categoria_id).orWhereIn('r.categoria_id', db('categorias_repuesto').where('padre_id', categoria_id).select('id')));
  if (stock_bajo) query.where('r.stock_minimo', '>', 0).whereRaw('r.stock_actual <= r.stock_minimo');
  if (q) {
    const like = `%${likeEscape(q)}%`;
    query.where((w) =>
      w
        .where('r.codigo_interno', 'like', like)
        .orWhere('r.codigo_original', 'like', like)
        .orWhere('r.descripcion', 'like', like)
        .orWhere('r.marca', 'like', like)
        .orWhereIn('r.id', db('repuesto_equivalencias').where('codigo', 'like', like).select('repuesto_id'))
    );
  }
  return paginate(query, { page, pageSize });
}

async function obtener(id) {
  const r = await db('repuestos as r').leftJoin('categorias_repuesto as c', 'c.id', 'r.categoria_id').where('r.id', id).first('r.*', 'c.nombre as categoria');
  if (!r) throw notFound('Repuesto no encontrado');
  const [equivalencias, compatibilidad, movimientos, enCompras] = await Promise.all([
    db('repuesto_equivalencias as e')
      .leftJoin('repuestos as x', 'x.id', 'e.equivalente_id')
      .where('e.repuesto_id', id)
      .orderBy('e.id')
      .select('e.id', 'e.codigo', 'e.marca', 'e.equivalente_id', 'x.codigo_interno as equivalente_codigo', 'x.descripcion as equivalente_descripcion', 'x.stock_actual as equivalente_stock'),
    db('repuesto_compatibilidad as c')
      .leftJoin('familias_vehiculo as f', 'f.id', 'c.familia_id')
      .where('c.repuesto_id', id)
      .orderBy('c.id')
      .select('c.id', 'c.familia_id', 'f.nombre as familia', 'c.marca', 'c.modelo', 'c.anio_desde', 'c.anio_hasta'),
    movimientosDe(id, 50),
    // Cantidad pedida a proveedores y todavía no recibida
    db('compra_items as i')
      .join('compras as c', 'c.id', 'i.compra_id')
      .where('i.repuesto_id', id)
      .whereIn('c.estado', ['borrador', 'enviada', 'recibida_parcial'])
      .sum({ pendiente: db.raw('i.cantidad - i.cantidad_recibida') })
      .first(),
  ]);
  return { ...r, equivalencias, compatibilidad, movimientos, pedido_pendiente: Number(enCompras?.pendiente || 0), cotizacion_usd: await cotizacionUsd() };
}

function movimientosDe(repuestoId, limite = 50) {
  return db('stock_movimientos as m')
    .leftJoin('usuarios as u', 'u.id', 'm.usuario_id')
    .leftJoin('ordenes as o', function () {
      this.on('o.id', 'm.ref_id').andOn('m.ref_tipo', db.raw('?', ['orden']));
    })
    .leftJoin('compras as c', function () {
      this.on('c.id', 'm.ref_id').andOn('m.ref_tipo', db.raw('?', ['compra']));
    })
    .where('m.repuesto_id', repuestoId)
    .orderBy('m.id', 'desc')
    .limit(limite)
    .select('m.*', 'u.nombre as usuario', 'o.numero as orden_numero', 'c.numero as compra_numero');
}

// ================================================================ alta / edición
async function guardarRelaciones(trx, id, { equivalencias, compatibilidad }) {
  if (equivalencias) {
    await trx('repuesto_equivalencias').where({ repuesto_id: id }).del();
    const filas = equivalencias.filter((e) => e.codigo).map((e) => ({ repuesto_id: id, codigo: e.codigo, marca: e.marca ?? null, equivalente_id: e.equivalente_id ?? null }));
    if (filas.length) await trx('repuesto_equivalencias').insert(filas);
  }
  if (compatibilidad) {
    await trx('repuesto_compatibilidad').where({ repuesto_id: id }).del();
    const filas = compatibilidad
      .filter((c) => c.familia_id || c.marca || c.modelo)
      .map((c) => ({ repuesto_id: id, familia_id: c.familia_id ?? null, marca: c.marca ?? null, modelo: c.modelo ?? null, anio_desde: c.anio_desde ?? null, anio_hasta: c.anio_hasta ?? null }));
    if (filas.length) await trx('repuesto_compatibilidad').insert(filas);
  }
}

async function verificarCodigo(trx, codigo, excluirId) {
  const q = trx('repuestos').where({ codigo_interno: codigo });
  if (excluirId) q.whereNot('id', excluirId);
  if (await q.first('id')) throw conflict(`Ya existe un repuesto con el código "${codigo}"`);
}

async function crear(datos, user) {
  const { equivalencias, compatibilidad, stock_inicial, ...d } = datos;
  const cot = await cotizacionUsd();
  const id = await db.transaction(async (trx) => {
    if (!d.codigo_interno) {
      // Código automático: R00001, R00002...
      d.codigo_interno = `R${String(await siguienteNumero('repuesto', trx)).padStart(5, '0')}`;
    }
    await verificarCodigo(trx, d.codigo_interno);
    if (d.precio_venta == null) d.precio_venta = calcularPrecio(d, cot);
    const [nuevoId] = await trx('repuestos').insert({ ...d, stock_actual: 0 });
    await guardarRelaciones(trx, nuevoId, { equivalencias, compatibilidad });
    if (Number(stock_inicial)) {
      await stock.mover(trx, { repuesto_id: nuevoId, cantidad: Number(stock_inicial), tipo: 'ajuste', ref_tipo: 'ajuste', usuario_id: user.id, nota: 'Stock inicial' });
    }
    return nuevoId;
  });
  return obtener(id);
}

async function actualizar(id, datos) {
  const { equivalencias, compatibilidad, stock_inicial, stock_actual, ...d } = datos;
  const actual = await db('repuestos').where({ id }).first();
  if (!actual) throw notFound('Repuesto no encontrado');
  const cot = await cotizacionUsd();
  await db.transaction(async (trx) => {
    if (d.codigo_interno && d.codigo_interno !== actual.codigo_interno) await verificarCodigo(trx, d.codigo_interno, id);
    if (d.codigo_interno === null) delete d.codigo_interno;
    if (d.precio_venta === null) d.precio_venta = calcularPrecio({ ...actual, ...d }, cot);
    if (Object.keys(d).length) await trx('repuestos').where({ id }).update(d);
    await guardarRelaciones(trx, id, { equivalencias, compatibilidad });
  });
  return obtener(id);
}

/** Ajuste manual: se indica el stock contado (o una diferencia) y el motivo */
async function ajustar(id, { stock_real, diferencia, nota }, user) {
  await db.transaction(async (trx) => {
    const r = await trx('repuestos').where({ id }).forUpdate().first('stock_actual');
    if (!r) throw notFound('Repuesto no encontrado');
    const delta = stock_real != null ? r2(Number(stock_real) - Number(r.stock_actual)) : Number(diferencia || 0);
    if (!delta) throw badRequest('El stock no cambia');
    await stock.mover(trx, { repuesto_id: id, cantidad: delta, tipo: 'ajuste', ref_tipo: 'ajuste', usuario_id: user.id, nota: nota || 'Ajuste de inventario' });
  });
  return obtener(id);
}

/** Recalcula precios de venta con la cotización actual (todos o solo los de costo en USD) */
async function recalcularPrecios({ solo_usd = true } = {}) {
  const cot = await cotizacionUsd();
  const q = db('repuestos').where('activo', true).where('margen_pct', '>', 0);
  if (solo_usd) q.where('moneda_costo', 'USD');
  const filas = await q.select('id', 'costo', 'moneda_costo', 'margen_pct', 'precio_venta');
  let cambiados = 0;
  await db.transaction(async (trx) => {
    for (const f of filas) {
      const nuevo = calcularPrecio(f, cot);
      if (nuevo !== Number(f.precio_venta)) {
        await trx('repuestos').where({ id: f.id }).update({ precio_venta: nuevo });
        cambiados++;
      }
    }
  });
  return { revisados: filas.length, cambiados, cotizacion: cot };
}

/** Búsqueda rápida para órdenes, presupuestos y compras; marca los compatibles con el vehículo */
async function buscar(q, vehiculoId) {
  const like = `%${likeEscape(q)}%`;
  const rows = await db('repuestos')
    .where('activo', true)
    .where((w) =>
      w
        .where('codigo_interno', 'like', like)
        .orWhere('codigo_original', 'like', like)
        .orWhere('descripcion', 'like', like)
        .orWhereIn('id', db('repuesto_equivalencias').where('codigo', 'like', like).select('repuesto_id'))
    )
    .orderBy('descripcion')
    .limit(20)
    .select('id', 'codigo_interno', 'codigo_original', 'descripcion', 'marca', 'unidad', 'precio_venta', 'costo', 'moneda_costo', 'alicuota_iva', 'stock_actual');
  if (!vehiculoId || !rows.length) return rows;

  const v = await db('vehiculos').where({ id: vehiculoId }).first('familia_id', 'marca', 'modelo', 'anio');
  if (!v) return rows;
  const compat = await db('repuesto_compatibilidad').whereIn('repuesto_id', rows.map((r) => r.id));
  const igual = (a, b) => !a || String(a).toLowerCase() === String(b || '').toLowerCase();
  const encaja = (c) =>
    (!c.familia_id || c.familia_id === v.familia_id) &&
    igual(c.marca, v.marca) &&
    igual(c.modelo, v.modelo) &&
    (!c.anio_desde || !v.anio || v.anio >= c.anio_desde) &&
    (!c.anio_hasta || !v.anio || v.anio <= c.anio_hasta);
  return rows
    .map((r) => ({ ...r, compatible: compat.some((c) => c.repuesto_id === r.id && encaja(c)) }))
    .sort((a, b) => Number(b.compatible) - Number(a.compatible));
}

// ================================================================ categorías
function categorias() {
  return db('categorias_repuesto as c')
    .leftJoin('repuestos as r', function () {
      this.on('r.categoria_id', 'c.id').andOn('r.activo', db.raw('1'));
    })
    .groupBy('c.id', 'c.nombre', 'c.padre_id')
    .orderBy('c.nombre')
    .select('c.id', 'c.nombre', 'c.padre_id')
    .count({ repuestos: 'r.id' });
}

async function guardarCategoria(id, { nombre, padre_id }) {
  if (id && padre_id === id) throw badRequest('Una categoría no puede ser su propia madre');
  if (id) {
    const n = await db('categorias_repuesto').where({ id }).update({ nombre, padre_id: padre_id ?? null });
    if (!n) throw notFound('Categoría no encontrada');
    return id;
  }
  const [nuevo] = await db('categorias_repuesto').insert({ nombre, padre_id: padre_id ?? null });
  return nuevo;
}

async function eliminarCategoria(id) {
  // Los repuestos y subcategorías quedan sin categoría (FK SET NULL)
  const n = await db('categorias_repuesto').where({ id }).del();
  if (!n) throw notFound('Categoría no encontrada');
}

module.exports = {
  calcularPrecio,
  cotizacionUsd,
  listar,
  obtener,
  movimientosDe,
  crear,
  actualizar,
  ajustar,
  recalcularPrecios,
  buscar,
  categorias,
  guardarCategoria,
  eliminarCategoria,
};
