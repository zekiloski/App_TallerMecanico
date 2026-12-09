/**
 * Proveedores y órdenes de compra. Al recibir una compra (total o parcial)
 * ingresa el stock y se actualiza el costo del repuesto. Un pedido urgente
 * puede ir ligado a una orden de trabajo, que pasa a "Esperando repuestos".
 */
const db = require('../../db/knex');
const { paginate, likeEscape, siguienteNumero } = require('../../utils/db-utils');
const { notFound, badRequest } = require('../../utils/errors');
const { r2 } = require('../../utils/totales');
const { hoyISO } = require('../../utils/fechas');
const stock = require('../inventario/stock.service');
const inventario = require('../inventario/inventario.service');

// ================================================================ proveedores
function listarProveedores({ q, activo = true, page, pageSize }) {
  const query = db('proveedores as p')
    .select(
      'p.*',
      db('compras').whereRaw('compras.proveedor_id = p.id').whereIn('estado', ['enviada', 'recibida_parcial']).count('*').as('compras_abiertas'),
      db('compras').whereRaw('compras.proveedor_id = p.id').max('fecha').as('ultima_compra')
    )
    .orderBy('p.razon_social');
  if (activo !== undefined) query.where('p.activo', activo);
  if (q) {
    const like = `%${likeEscape(q)}%`;
    query.where((w) => w.where('p.razon_social', 'like', like).orWhere('p.cuit', 'like', like).orWhere('p.rubro', 'like', like).orWhere('p.contacto', 'like', like));
  }
  return paginate(query, { page, pageSize });
}

async function obtenerProveedor(id) {
  const p = await db('proveedores').where({ id }).first();
  if (!p) throw notFound('Proveedor no encontrado');
  const compras = await db('compras').where({ proveedor_id: id }).orderBy('id', 'desc').limit(20).select('id', 'numero', 'fecha', 'estado', 'total', 'moneda', 'urgente');
  return { ...p, compras };
}

async function guardarProveedor(id, datos) {
  if (id) {
    const n = await db('proveedores').where({ id }).update(datos);
    if (!n) throw notFound('Proveedor no encontrado');
    return obtenerProveedor(id);
  }
  const [nuevo] = await db('proveedores').insert(datos);
  return obtenerProveedor(nuevo);
}

// ================================================================ compras
function listar({ q, estado, proveedor_id, orden_id, urgente, page, pageSize }) {
  const query = db('compras as c')
    .join('proveedores as p', 'p.id', 'c.proveedor_id')
    .leftJoin('ordenes as o', 'o.id', 'c.orden_id')
    .select('c.id', 'c.numero', 'c.fecha', 'c.estado', 'c.urgente', 'c.moneda', 'c.total', 'c.orden_id', 'c.numero_factura', 'o.numero as orden_numero', 'p.id as proveedor_id', 'p.razon_social as proveedor')
    .select(db('compra_items').whereRaw('compra_items.compra_id = c.id').count('*').as('items'))
    .orderBy('c.id', 'desc');
  if (estado === 'abiertas') query.whereIn('c.estado', ['borrador', 'enviada', 'recibida_parcial']);
  else if (estado) query.where('c.estado', estado);
  if (proveedor_id) query.where('c.proveedor_id', proveedor_id);
  if (orden_id) query.where('c.orden_id', orden_id);
  if (urgente) query.where('c.urgente', true);
  if (q) {
    const like = `%${likeEscape(q)}%`;
    query.where((w) => {
      w.where('p.razon_social', 'like', like).orWhere('c.numero_factura', 'like', like);
      if (/^\d+$/.test(q)) w.orWhere('c.numero', Number(q));
    });
  }
  return paginate(query, { page, pageSize });
}

async function obtener(id) {
  const c = await db('compras as c')
    .join('proveedores as p', 'p.id', 'c.proveedor_id')
    .leftJoin('ordenes as o', 'o.id', 'c.orden_id')
    .leftJoin('vehiculos as v', 'v.id', 'o.vehiculo_id')
    .leftJoin('usuarios as u', 'u.id', 'c.creado_por')
    .where('c.id', id)
    .first('c.*', 'o.numero as orden_numero', 'v.dominio as orden_dominio', 'u.nombre as creado_por_nombre');
  if (!c) throw notFound('Compra no encontrada');
  const [proveedor, items] = await Promise.all([
    db('proveedores').where({ id: c.proveedor_id }).first(),
    db('compra_items as i')
      .leftJoin('repuestos as r', 'r.id', 'i.repuesto_id')
      .where('i.compra_id', id)
      .orderBy('i.id')
      .select('i.*', 'r.codigo_interno', 'r.codigo_original', 'r.unidad', 'r.stock_actual', 'r.stock_minimo', 'r.moneda_costo', 'r.margen_pct'),
  ]);
  return { ...c, proveedor, items };
}

const totalDe = (items) => r2(items.reduce((s, i) => s + Number(i.cantidad) * Number(i.costo_unitario || 0), 0));

async function validarItems(trx, items) {
  const ids = items.filter((i) => i.repuesto_id).map((i) => i.repuesto_id);
  const reps = ids.length ? await trx('repuestos').whereIn('id', ids).select('id', 'descripcion') : [];
  return items.map((i) => {
    const r = reps.find((x) => x.id === i.repuesto_id);
    if (i.repuesto_id && !r) throw badRequest('Hay un repuesto que no existe en el inventario');
    const descripcion = i.descripcion || r?.descripcion;
    if (!descripcion) throw badRequest('Cada ítem necesita una descripción');
    return { repuesto_id: i.repuesto_id ?? null, descripcion, cantidad: i.cantidad, costo_unitario: i.costo_unitario ?? 0 };
  });
}

async function crear(datos, user) {
  const { items = [], marcar_orden_esperando, ...d } = datos;
  if (!items.length) throw badRequest('Agregá al menos un ítem');
  const id = await db.transaction(async (trx) => {
    const prov = await trx('proveedores').where({ id: d.proveedor_id }).first('id');
    if (!prov) throw badRequest('Revisá los datos', { proveedor_id: 'Elegí un proveedor' });
    if (d.orden_id && !(await trx('ordenes').where({ id: d.orden_id }).first('id'))) {
      throw badRequest('Revisá los datos', { orden_id: 'Orden inexistente' });
    }
    const filas = await validarItems(trx, items);
    const numero = await siguienteNumero('compra', trx);
    const [compraId] = await trx('compras').insert({
      numero,
      proveedor_id: d.proveedor_id,
      estado: 'borrador',
      fecha: d.fecha || hoyISO(),
      urgente: !!d.urgente,
      orden_id: d.orden_id ?? null,
      moneda: d.moneda || 'ARS',
      total: totalDe(filas),
      notas: d.notas ?? null,
      creado_por: user.id,
    });
    await trx('compra_items').insert(filas.map((f) => ({ ...f, compra_id: compraId })));

    // Pedido urgente para una orden: la orden queda "Esperando repuestos"
    if (d.orden_id && marcar_orden_esperando) {
      const o = await trx('ordenes as o').join('estados_orden as e', 'e.id', 'o.estado_id').where('o.id', d.orden_id).first('e.es_final', 'e.codigo');
      const esperando = await trx('estados_orden').where({ codigo: 'esperando_repuestos' }).first('id');
      if (o && !o.es_final && esperando && o.codigo !== 'esperando_repuestos') {
        await trx('ordenes').where({ id: d.orden_id }).update({ estado_id: esperando.id });
        await trx('orden_historial').insert({ orden_id: d.orden_id, estado_id: esperando.id, usuario_id: user.id, nota: `Pedido de repuestos OC #${numero}` });
      }
    }
    return compraId;
  });
  return obtener(id);
}

async function actualizar(id, datos) {
  const { items, marcar_orden_esperando, ...d } = datos;
  await db.transaction(async (trx) => {
    const c = await trx('compras').where({ id }).forUpdate().first('estado');
    if (!c) throw notFound('Compra no encontrada');
    if (c.estado !== 'borrador') throw badRequest('Solo se puede modificar una compra en borrador');
    const cambios = {};
    for (const k of ['proveedor_id', 'fecha', 'urgente', 'orden_id', 'moneda', 'notas']) if (d[k] !== undefined) cambios[k] = d[k];
    if (items) {
      if (!items.length) throw badRequest('Agregá al menos un ítem');
      const filas = await validarItems(trx, items);
      await trx('compra_items').where({ compra_id: id }).del();
      await trx('compra_items').insert(filas.map((f) => ({ ...f, compra_id: id })));
      cambios.total = totalDe(filas);
    }
    if (Object.keys(cambios).length) await trx('compras').where({ id }).update(cambios);
  });
  return obtener(id);
}

async function enviar(id) {
  const c = await db('compras').where({ id }).first('estado');
  if (!c) throw notFound('Compra no encontrada');
  if (c.estado !== 'borrador') throw badRequest('La compra ya fue enviada');
  await db('compras').where({ id }).update({ estado: 'enviada' });
  return obtener(id);
}

async function cancelar(id) {
  const c = await db('compras').where({ id }).first('estado');
  if (!c) throw notFound('Compra no encontrada');
  if (!['borrador', 'enviada'].includes(c.estado)) throw badRequest('Solo se cancelan compras sin mercadería recibida');
  await db('compras').where({ id }).update({ estado: 'cancelada' });
  return obtener(id);
}

async function eliminar(id) {
  const c = await db('compras').where({ id }).first('estado');
  if (!c) throw notFound('Compra no encontrada');
  if (c.estado !== 'borrador') throw badRequest('Solo se eliminan compras en borrador (las demás se cancelan)');
  await db('compras').where({ id }).del();
}

/**
 * Recepción: recibidos = [{ id (ítem), cantidad }]. Ingresa stock con el costo
 * de la compra (convertido a ARS si la compra es en USD) y, si se pide,
 * actualiza el costo y el precio de venta del repuesto según su margen.
 */
async function recibir(id, { recibidos, numero_factura, actualizar_costos = true, cerrar = false }, user) {
  const cot = await inventario.cotizacionUsd();
  await db.transaction(async (trx) => {
    const c = await trx('compras').where({ id }).forUpdate().first();
    if (!c) throw notFound('Compra no encontrada');
    if (!['borrador', 'enviada', 'recibida_parcial'].includes(c.estado)) throw badRequest('Esta compra no admite recepción');
    const items = await trx('compra_items').where({ compra_id: id });
    let algo = false;

    for (const rec of recibidos) {
      const cant = Number(rec.cantidad || 0);
      if (cant <= 0) continue;
      const it = items.find((i) => i.id === rec.id);
      if (!it) throw badRequest('Hay un ítem que no pertenece a esta compra');
      algo = true;
      it.cantidad_recibida = r2(Number(it.cantidad_recibida) + cant);
      await trx('compra_items').where({ id: it.id }).update({ cantidad_recibida: it.cantidad_recibida });
      if (!it.repuesto_id) continue;

      const costoArs = r2(Number(it.costo_unitario) * (c.moneda === 'USD' ? cot : 1));
      await stock.mover(trx, {
        repuesto_id: it.repuesto_id,
        cantidad: cant,
        tipo: 'entrada',
        ref_tipo: 'compra',
        ref_id: id,
        usuario_id: user.id,
        costo_unitario: costoArs,
        nota: `OC #${c.numero}${numero_factura ? ` · Fact. ${numero_factura}` : ''}`,
      });
      if (actualizar_costos && Number(it.costo_unitario) > 0) {
        const r = await trx('repuestos').where({ id: it.repuesto_id }).first('margen_pct', 'precio_venta');
        const cambios = { costo: it.costo_unitario, moneda_costo: c.moneda };
        if (Number(r.margen_pct) > 0) cambios.precio_venta = inventario.calcularPrecio({ costo: it.costo_unitario, moneda_costo: c.moneda, margen_pct: r.margen_pct }, cot);
        await trx('repuestos').where({ id: it.repuesto_id }).update(cambios);
      }
    }
    if (!algo && !cerrar) throw badRequest('Indicá al menos una cantidad recibida');

    const completa = items.every((i) => Number(i.cantidad_recibida) >= Number(i.cantidad));
    const estado = completa || cerrar ? 'recibida' : 'recibida_parcial';
    await trx('compras')
      .where({ id })
      .update({ estado, fecha_recepcion: new Date(), ...(numero_factura ? { numero_factura } : {}) });

    // Aviso en el historial de la orden ligada
    if (c.orden_id && algo) {
      const o = await trx('ordenes as o').join('estados_orden as e', 'e.id', 'o.estado_id').where('o.id', c.orden_id).first('o.estado_id', 'e.es_final');
      if (o && !o.es_final) {
        await trx('orden_historial').insert({
          orden_id: c.orden_id,
          estado_id: o.estado_id,
          usuario_id: user.id,
          nota: `Llegaron repuestos de la OC #${c.numero}${estado === 'recibida' ? '' : ' (parcial)'}`,
        });
      }
    }
  });
  return obtener(id);
}

/** Repuestos con stock bajo para armar un pedido (opcional: solo los que se le compraron a un proveedor) */
async function sugerencias({ proveedor_id }) {
  const q = db('repuestos as r')
    .where('r.activo', true)
    .where('r.stock_minimo', '>', 0)
    .whereRaw('r.stock_actual <= r.stock_minimo')
    .orderBy('r.descripcion')
    .limit(200)
    .select('r.id', 'r.codigo_interno', 'r.descripcion', 'r.marca', 'r.unidad', 'r.stock_actual', 'r.stock_minimo', 'r.costo', 'r.moneda_costo');
  if (proveedor_id) {
    q.whereIn('r.id', db('compra_items as i').join('compras as c', 'c.id', 'i.compra_id').where('c.proveedor_id', proveedor_id).whereNotNull('i.repuesto_id').select('i.repuesto_id'));
  }
  const rows = await q;
  // Sugerido: reponer hasta el doble del mínimo
  return rows.map((r) => ({ ...r, sugerido: Math.max(1, Math.ceil(Number(r.stock_minimo) * 2 - Number(r.stock_actual))) }));
}

module.exports = {
  listarProveedores,
  obtenerProveedor,
  guardarProveedor,
  listar,
  obtener,
  crear,
  actualizar,
  enviar,
  cancelar,
  eliminar,
  recibir,
  sugerencias,
};
