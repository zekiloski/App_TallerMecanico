/**
 * Cuentas corrientes de clientes (sobre todo empresas y flotas).
 * Débito = el cliente debe (órdenes a cuenta, ajustes). Crédito = pagó.
 * Lo vencido se calcula aplicando los pagos a las deudas más viejas (FIFO).
 */
const db = require('../../db/knex');
const { badRequest, notFound } = require('../../utils/errors');
const { likeEscape } = require('../../utils/db-utils');
const { hoyISO } = require('../../utils/fechas');

const redondear = (n) => Math.round(Number(n) * 100) / 100;

/** Saldo, vencido y próximo vencimiento a partir de los movimientos */
function analizar(movs, hoy = hoyISO()) {
  let creditos = 0;
  const debitos = [];
  for (const m of movs) {
    if (m.tipo === 'credito') creditos += Number(m.monto);
    else debitos.push({ monto: Number(m.monto), vence: m.fecha_vencimiento || m.fecha });
  }
  debitos.sort((a, b) => (a.vence < b.vence ? -1 : a.vence > b.vence ? 1 : 0));
  let resto = creditos;
  let vencido = 0;
  let proximo = null;
  for (const d of debitos) {
    const aplicado = Math.min(resto, d.monto);
    resto -= aplicado;
    const pendiente = d.monto - aplicado;
    if (pendiente <= 0.005) continue;
    if (d.vence < hoy) vencido += pendiente;
    else if (!proximo || d.vence < proximo) proximo = d.vence;
  }
  const saldo = debitos.reduce((s, d) => s + d.monto, 0) - creditos;
  return { saldo: redondear(saldo), vencido: redondear(vencido), proximo_vencimiento: proximo };
}

/** Clientes con movimientos en cuenta corriente */
async function saldos({ q, solo_deudores, solo_vencidos, page = 1, pageSize = 30 }) {
  const query = db('clientes as c')
    .whereExists(db('cc_movimientos as m').whereRaw('m.cliente_id = c.id').select(db.raw(1)))
    .select('c.id', 'c.nombre', 'c.tipo', 'c.dias_cc', 'c.limite_credito', 'c.telefono', 'c.whatsapp', 'c.email')
    .orderBy('c.nombre');
  if (q) query.where('c.nombre', 'like', `%${likeEscape(q)}%`);
  const clientes = await query;
  const movs = clientes.length
    ? await db('cc_movimientos').whereIn('cliente_id', clientes.map((c) => c.id)).select('cliente_id', 'tipo', 'monto', 'fecha', 'fecha_vencimiento')
    : [];
  const hoy = hoyISO();
  let filas = clientes.map((c) => ({ ...c, ...analizar(movs.filter((m) => m.cliente_id === c.id), hoy) }));
  if (solo_deudores) filas = filas.filter((f) => f.saldo > 0.005);
  if (solo_vencidos) filas = filas.filter((f) => f.vencido > 0.005);
  filas.sort((a, b) => b.vencido - a.vencido || b.saldo - a.saldo);
  const totales = { saldo: redondear(filas.reduce((s, f) => s + f.saldo, 0)), vencido: redondear(filas.reduce((s, f) => s + f.vencido, 0)) };
  page = Math.max(1, Number(page) || 1);
  pageSize = Math.min(100, Math.max(1, Number(pageSize) || 30));
  return {
    data: filas.slice((page - 1) * pageSize, page * pageSize),
    total: filas.length,
    page,
    pageSize,
    pages: Math.max(1, Math.ceil(filas.length / pageSize)),
    totales,
  };
}

const movimientosQuery = (clienteId) =>
  db('cc_movimientos as m')
    .leftJoin('ordenes as o', 'o.id', 'm.orden_id')
    .leftJoin('vehiculos as v', 'v.id', 'o.vehiculo_id')
    .leftJoin('centros_costo as cc', 'cc.id', 'o.centro_costo_id')
    .leftJoin('cobros as co', 'co.id', 'm.cobro_id')
    .leftJoin('comprobantes as cp', 'cp.id', 'm.comprobante_id')
    .leftJoin('usuarios as u', 'u.id', 'm.usuario_id')
    .where('m.cliente_id', clienteId)
    .orderBy([{ column: 'm.fecha' }, { column: 'm.id' }])
    .select(
      'm.*',
      'o.numero as orden_numero',
      'v.dominio',
      'v.marca',
      'v.modelo',
      'cc.nombre as centro_costo',
      'co.numero as recibo_numero',
      'cp.numero as comprobante_numero',
      'u.nombre as usuario'
    );

/** Movimientos con saldo acumulado */
async function detalle(clienteId, { desde, hasta } = {}) {
  const cliente = await db('clientes').where({ id: clienteId }).first('id', 'nombre', 'tipo', 'doc_tipo', 'doc_numero', 'dias_cc', 'limite_credito', 'email', 'telefono', 'whatsapp', 'direccion', 'localidad');
  if (!cliente) throw notFound('Cliente no encontrado');
  const todos = await movimientosQuery(clienteId);
  const estado = analizar(todos);
  let acumulado = 0;
  let saldoAnterior = 0;
  const movimientos = [];
  for (const m of todos) {
    acumulado += (m.tipo === 'debito' ? 1 : -1) * Number(m.monto);
    if (desde && m.fecha < desde) {
      saldoAnterior = acumulado;
      continue;
    }
    if (hasta && m.fecha > hasta) continue;
    movimientos.push({ ...m, saldo: redondear(acumulado) });
  }
  return { cliente, ...estado, saldo_anterior: redondear(saldoAnterior), movimientos: movimientos.reverse(), desde: desde || null, hasta: hasta || null };
}

/** Nota de débito / crédito manual (ajustes, intereses, bonificaciones) */
async function ajuste(clienteId, { tipo, concepto, monto, fecha_vencimiento }, user) {
  const c = await db('clientes').where({ id: clienteId }).first('id', 'dias_cc');
  if (!c) throw notFound('Cliente no encontrado');
  if (!(Number(monto) > 0)) throw badRequest('El monto tiene que ser mayor a 0');
  const hoy = hoyISO();
  await db('cc_movimientos').insert({
    cliente_id: clienteId,
    tipo,
    concepto,
    monto: redondear(monto),
    fecha: hoy,
    fecha_vencimiento: tipo === 'debito' ? fecha_vencimiento || hoy : null,
    origen: 'ajuste',
    usuario_id: user.id,
  });
  return detalle(clienteId);
}

async function eliminarAjuste(clienteId, movId) {
  const m = await db('cc_movimientos').where({ id: movId, cliente_id: clienteId }).first('origen');
  if (!m) throw notFound('Movimiento no encontrado');
  if (m.origen !== 'ajuste') throw badRequest('Solo se pueden borrar ajustes manuales. Los cobros se anulan desde el recibo.');
  await db('cc_movimientos').where({ id: movId }).del();
  return detalle(clienteId);
}

/** Datos del resumen mensual (para el PDF que se le manda a la flota) */
async function resumenMensual(clienteId, mes) {
  const [a, m] = mes.split('-').map(Number);
  const desde = `${mes}-01`;
  const hasta = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
  const d = await detalle(clienteId, { desde, hasta });
  const delMes = [...d.movimientos].reverse();
  return {
    ...d,
    mes,
    desde,
    hasta,
    movimientos: delMes,
    debitos_mes: redondear(delMes.filter((x) => x.tipo === 'debito').reduce((s, x) => s + Number(x.monto), 0)),
    creditos_mes: redondear(delMes.filter((x) => x.tipo === 'credito').reduce((s, x) => s + Number(x.monto), 0)),
    saldo_final: delMes.length ? delMes[delMes.length - 1].saldo : d.saldo_anterior,
  };
}

module.exports = { analizar, saldos, detalle, ajuste, eliminarAjuste, resumenMensual };
