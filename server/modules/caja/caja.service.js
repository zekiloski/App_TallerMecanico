/**
 * Caja diaria, cobros (con varios medios y pagos parciales), recibos y
 * comprobantes internos. La cuenta corriente se mueve desde acá:
 *  - Cobrar una orden "a cuenta corriente" genera un débito (el cliente debe).
 *  - Un pago sin orden es un pago a cuenta: genera un crédito.
 * Comprobantes: tipo X (interno). La estructura (tipo, punto de venta, CAE)
 * queda lista para integrar la factura electrónica de AFIP/ARCA.
 */
const db = require('../../db/knex');
const { badRequest, notFound, conflict } = require('../../utils/errors');
const { paginate, siguienteNumero, likeEscape } = require('../../utils/db-utils');
const { hoyISO, sumarDias } = require('../../utils/fechas');

const MEDIOS = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  debito: 'Tarjeta de débito',
  credito: 'Tarjeta de crédito',
  cheque: 'Cheque',
  echeq: 'E-cheq',
  cuenta_corriente: 'Cuenta corriente',
};

const redondear = (n) => Math.round(Number(n) * 100) / 100;

// ================================================================ caja
const cajaAbierta = (trx = db) => trx('cajas').where({ estado: 'abierta' }).orderBy('id', 'desc').first();

async function abrir({ monto_apertura = 0, notas }, user) {
  return db.transaction(async (trx) => {
    const abierta = await trx('cajas').where({ estado: 'abierta' }).forUpdate().first('id', 'fecha');
    if (abierta) throw conflict(`Ya hay una caja abierta (del ${abierta.fecha}). Cerrala antes de abrir otra.`);
    const [id] = await trx('cajas').insert({ fecha: hoyISO(), abierta_por: user.id, monto_apertura, notas: notas ?? null, estado: 'abierta' });
    return id;
  }).then((id) => detalle(id));
}

/** Totales de una caja: por medio, movimientos y efectivo esperado */
async function detalle(id) {
  const caja = await db('cajas as c')
    .leftJoin('usuarios as ua', 'ua.id', 'c.abierta_por')
    .leftJoin('usuarios as uc', 'uc.id', 'c.cerrada_por')
    .where('c.id', id)
    .first('c.*', 'ua.nombre as abierta_por_nombre', 'uc.nombre as cerrada_por_nombre');
  if (!caja) throw notFound('Caja no encontrada');
  const [cobros, movimientos] = await Promise.all([
    db('cobros as co')
      .join('clientes as cl', 'cl.id', 'co.cliente_id')
      .leftJoin('ordenes as o', 'o.id', 'co.orden_id')
      .leftJoin('usuarios as u', 'u.id', 'co.usuario_id')
      .where('co.caja_id', id)
      .orderBy('co.id', 'desc')
      .select('co.*', 'cl.nombre as cliente', 'o.numero as orden_numero', 'u.nombre as usuario'),
    db('caja_movimientos as m').leftJoin('usuarios as u', 'u.id', 'm.usuario_id').where('m.caja_id', id).orderBy('m.id', 'desc').select('m.*', 'u.nombre as usuario'),
  ]);
  const porMedio = {};
  for (const c of cobros) {
    if (c.anulado) continue;
    porMedio[c.medio] = redondear((porMedio[c.medio] || 0) + Number(c.monto));
  }
  let ingresos = 0;
  let egresos = 0;
  let efectivoMov = 0;
  for (const m of movimientos) {
    const v = Number(m.monto) * (m.tipo === 'ingreso' ? 1 : -1);
    if (m.tipo === 'ingreso') ingresos += Number(m.monto);
    else egresos += Number(m.monto);
    if (m.medio === 'efectivo') efectivoMov += v;
  }
  const efectivo_esperado = redondear(Number(caja.monto_apertura) + (porMedio.efectivo || 0) + efectivoMov);
  const total_cobrado = redondear(Object.entries(porMedio).filter(([m]) => m !== 'cuenta_corriente').reduce((s, [, v]) => s + v, 0));
  return {
    ...caja,
    cobros,
    movimientos,
    resumen: { por_medio: porMedio, total_cobrado, ingresos: redondear(ingresos), egresos: redondear(egresos), efectivo_esperado },
  };
}

async function actual() {
  const c = await cajaAbierta();
  return c ? detalle(c.id) : null;
}

async function movimiento({ tipo, concepto, medio = 'efectivo', monto }, user) {
  const c = await cajaAbierta();
  if (!c) throw badRequest('No hay una caja abierta');
  await db('caja_movimientos').insert({ caja_id: c.id, tipo, concepto, medio, monto, usuario_id: user.id });
  return detalle(c.id);
}

async function cerrar({ monto_declarado, notas }, user) {
  const c = await cajaAbierta();
  if (!c) throw badRequest('No hay una caja abierta');
  const d = await detalle(c.id);
  const sistema = d.resumen.efectivo_esperado;
  await db('cajas')
    .where({ id: c.id })
    .update({
      estado: 'cerrada',
      cerrada_por: user.id,
      fecha_cierre: new Date(),
      monto_sistema: sistema,
      monto_declarado,
      diferencia: redondear(Number(monto_declarado) - sistema),
      notas: [c.notas, notas].filter(Boolean).join('\n') || null,
    });
  return detalle(c.id);
}

function listarCajas({ page, pageSize }) {
  const q = db('cajas as c')
    .leftJoin('usuarios as ua', 'ua.id', 'c.abierta_por')
    .leftJoin('usuarios as uc', 'uc.id', 'c.cerrada_por')
    .orderBy('c.id', 'desc')
    .select(
      'c.*',
      'ua.nombre as abierta_por_nombre',
      'uc.nombre as cerrada_por_nombre',
      db.raw("(SELECT COALESCE(SUM(monto),0) FROM cobros WHERE caja_id = c.id AND anulado = 0 AND medio <> 'cuenta_corriente') as total_cobrado")
    );
  return paginate(q, { page, pageSize });
}

// ================================================================ saldos de una orden
/**
 * Cuánto debe cada pagador de una orden. En un siniestro, la aseguradora
 * paga su parte (monto_aseguradora) y el cliente el resto (franquicia, etc.).
 */
async function saldoOrden(ordenId, trx = db) {
  const o = await trx('ordenes').where({ id: ordenId }).first('id', 'numero', 'cliente_id', 'total', 'subtotal', 'iva', 'tipo');
  if (!o) throw notFound('Orden no encontrada');
  const sin = await trx('siniestros').where({ orden_id: ordenId }).first();
  const total = Number(o.total);
  const aseg = sin ? Math.min(total, Number(sin.monto_aseguradora || 0)) : 0;
  const pagos = await trx('cobros').where({ orden_id: ordenId, anulado: false }).groupBy('pagador').select('pagador').sum({ monto: 'monto' });
  const pagado = Object.fromEntries(pagos.map((p) => [p.pagador, Number(p.monto)]));
  const cliente = { debe: redondear(total - aseg), pagado: redondear(pagado.cliente || 0) };
  cliente.saldo = redondear(cliente.debe - cliente.pagado);
  const r = { orden_id: o.id, total, cliente };
  if (sin) {
    r.aseguradora = { nombre: sin.aseguradora, debe: redondear(aseg), pagado: redondear(pagado.aseguradora || 0) };
    r.aseguradora.saldo = redondear(r.aseguradora.debe - r.aseguradora.pagado);
  }
  r.saldo = redondear(cliente.saldo + (r.aseguradora?.saldo || 0));
  return r;
}

// ================================================================ cobros
async function saldoCC(clienteId, trx = db) {
  const r = await trx('cc_movimientos').where({ cliente_id: clienteId }).select(db.raw("COALESCE(SUM(CASE WHEN tipo = 'debito' THEN monto ELSE -monto END), 0) as saldo")).first();
  return Number(r.saldo);
}

/**
 * Registra un cobro con uno o varios medios (todos con el mismo N° de recibo).
 * - Con orden: se aplica a la orden (cliente o aseguradora). "cuenta_corriente"
 *   deja la deuda en la cuenta del cliente.
 * - Sin orden: pago a cuenta corriente del cliente.
 */
async function cobrar({ cliente_id, orden_id, pagador = 'cliente', pagos, notas }, user) {
  if (!pagos?.length) throw badRequest('Cargá al menos un medio de pago');
  const total = redondear(pagos.reduce((s, p) => s + Number(p.monto), 0));
  if (!(total > 0)) throw badRequest('El monto tiene que ser mayor a 0');

  return db.transaction(async (trx) => {
    let clienteId = cliente_id;
    let orden = null;
    if (orden_id) {
      orden = await trx('ordenes').where({ id: orden_id }).forUpdate().first('id', 'numero', 'cliente_id', 'estado_id');
      if (!orden) throw notFound('Orden no encontrada');
      clienteId = orden.cliente_id;
      const saldo = await saldoOrden(orden_id, trx);
      const s = pagador === 'aseguradora' ? saldo.aseguradora : saldo.cliente;
      if (!s) throw badRequest('Esta orden no es un siniestro: no hay parte de la aseguradora');
      if (total > s.saldo + 0.01) throw badRequest(`El cobro (${total}) supera el saldo pendiente (${s.saldo})`);
    } else {
      if (pagador !== 'cliente') throw badRequest('Un pago a cuenta corriente es siempre del cliente');
      if (pagos.some((p) => p.medio === 'cuenta_corriente')) throw badRequest('Un pago a cuenta no puede ser "a cuenta corriente"');
    }
    const cliente = await trx('clientes').where({ id: clienteId }).first('id', 'nombre', 'dias_cc', 'limite_credito');
    if (!cliente) throw badRequest('Cliente inexistente');

    const ccMonto = pagos.filter((p) => p.medio === 'cuenta_corriente').reduce((s, p) => s + Number(p.monto), 0);
    if (ccMonto && pagador === 'aseguradora') throw badRequest('La aseguradora no puede ir a cuenta corriente');
    if (ccMonto && Number(cliente.limite_credito) > 0) {
      const saldo = await saldoCC(clienteId, trx);
      if (saldo + ccMonto > Number(cliente.limite_credito) + 0.01) {
        throw badRequest(`Supera el límite de crédito del cliente (${cliente.limite_credito}). Saldo actual: ${saldo}`);
      }
    }
    let caja = null;
    if (pagos.some((p) => p.medio !== 'cuenta_corriente')) {
      caja = await trx('cajas').where({ estado: 'abierta' }).forUpdate().first('id');
      if (!caja) throw badRequest('Abrí la caja antes de cobrar');
    }

    const numero = await siguienteNumero('recibo', trx);
    const hoy = hoyISO();
    const ids = [];
    for (const p of pagos) {
      const [id] = await trx('cobros').insert({
        numero,
        caja_id: p.medio === 'cuenta_corriente' ? null : caja.id,
        cliente_id: clienteId,
        orden_id: orden?.id ?? null,
        pagador,
        medio: p.medio,
        monto: redondear(p.monto),
        cuotas: p.medio === 'credito' ? p.cuotas || 1 : 1,
        referencia: p.referencia ?? null,
        fecha_cheque: ['cheque', 'echeq'].includes(p.medio) ? p.fecha_cheque ?? null : null,
        notas: notas ?? null,
        usuario_id: user.id,
      });
      ids.push(id);
      if (p.medio === 'cuenta_corriente') {
        await trx('cc_movimientos').insert({
          cliente_id: clienteId,
          tipo: 'debito',
          concepto: `OT #${orden.numero}`,
          orden_id: orden.id,
          cobro_id: id,
          monto: redondear(p.monto),
          fecha: hoy,
          fecha_vencimiento: sumarDias(hoy, Number(cliente.dias_cc) || 0),
          origen: 'orden',
          usuario_id: user.id,
        });
      } else if (!orden) {
        await trx('cc_movimientos').insert({
          cliente_id: clienteId,
          tipo: 'credito',
          concepto: `Pago recibo N° ${numero} (${MEDIOS[p.medio]})`,
          cobro_id: id,
          monto: redondear(p.monto),
          fecha: hoy,
          origen: 'pago',
          usuario_id: user.id,
        });
      }
    }

    // Siniestro: cuando la aseguradora terminó de pagar, queda "cobrado"
    if (orden && pagador === 'aseguradora') {
      const s = await saldoOrden(orden.id, trx);
      if (s.aseguradora && s.aseguradora.saldo <= 0.01) await trx('siniestros').where({ orden_id: orden.id }).update({ estado: 'cobrado' });
    }
    return numero;
  }).then((numero) => recibo(numero));
}

async function recibo(numero) {
  const cobros = await db('cobros as co')
    .join('clientes as cl', 'cl.id', 'co.cliente_id')
    .leftJoin('ordenes as o', 'o.id', 'co.orden_id')
    .leftJoin('vehiculos as v', 'v.id', 'o.vehiculo_id')
    .leftJoin('siniestros as s', 's.orden_id', 'co.orden_id')
    .leftJoin('usuarios as u', 'u.id', 'co.usuario_id')
    .where('co.numero', numero)
    .orderBy('co.id')
    .select(
      'co.*',
      'cl.nombre as cliente',
      'cl.doc_tipo',
      'cl.doc_numero',
      'o.numero as orden_numero',
      'v.dominio',
      'v.marca',
      'v.modelo',
      's.aseguradora',
      'u.nombre as usuario'
    );
  if (!cobros.length) throw notFound('Recibo no encontrado');
  const c = cobros[0];
  const r = {
    numero,
    fecha: c.fecha,
    cliente_id: c.cliente_id,
    cliente: c.cliente,
    doc: c.doc_numero ? `${c.doc_tipo || ''} ${c.doc_numero}`.trim() : null,
    orden_id: c.orden_id,
    orden_numero: c.orden_numero,
    vehiculo: c.dominio ? `${c.dominio} · ${c.marca} ${c.modelo}` : null,
    pagador: c.pagador,
    aseguradora: c.aseguradora,
    usuario: c.usuario,
    notas: c.notas,
    anulado: !!c.anulado,
    anulado_motivo: c.anulado_motivo,
    pagos: cobros.map((x) => ({ id: x.id, medio: x.medio, monto: Number(x.monto), cuotas: x.cuotas, referencia: x.referencia, fecha_cheque: x.fecha_cheque, caja_id: x.caja_id })),
    total: redondear(cobros.reduce((s, x) => s + Number(x.monto), 0)),
  };
  if (r.orden_id) r.saldo = await saldoOrden(r.orden_id);
  return r;
}

/** Anula un recibo completo. Solo mientras su caja siga abierta. */
async function anular(numero, motivo, user) {
  await db.transaction(async (trx) => {
    const cobros = await trx('cobros').where({ numero }).forUpdate();
    if (!cobros.length) throw notFound('Recibo no encontrado');
    if (cobros[0].anulado) throw badRequest('El recibo ya está anulado');
    const cajas = [...new Set(cobros.map((c) => c.caja_id).filter(Boolean))];
    if (cajas.length) {
      const cerradas = await trx('cajas').whereIn('id', cajas).where('estado', 'cerrada').first('fecha');
      if (cerradas) throw badRequest(`La caja del ${cerradas.fecha} ya está cerrada: registrá un egreso o un ajuste en la cuenta corriente`);
    }
    await trx('cobros').where({ numero }).update({ anulado: true, anulado_motivo: motivo, anulado_at: new Date(), anulado_por: user.id });
    await trx('cc_movimientos').whereIn('cobro_id', cobros.map((c) => c.id)).del();
    // Si se anula un cobro de la aseguradora, el siniestro deja de estar "cobrado"
    const sin = cobros.find((c) => c.pagador === 'aseguradora' && c.orden_id);
    if (sin) await trx('siniestros').where({ orden_id: sin.orden_id, estado: 'cobrado' }).update({ estado: 'aprobado' });
  });
  return recibo(numero);
}

function listarCobros({ q, desde, hasta, medio, cliente_id, orden_id, incluir_anulados, page, pageSize }) {
  const query = db('cobros as co')
    .join('clientes as cl', 'cl.id', 'co.cliente_id')
    .leftJoin('ordenes as o', 'o.id', 'co.orden_id')
    .leftJoin('vehiculos as v', 'v.id', 'o.vehiculo_id')
    .leftJoin('usuarios as u', 'u.id', 'co.usuario_id')
    .orderBy('co.id', 'desc')
    .select('co.*', 'cl.nombre as cliente', 'o.numero as orden_numero', 'v.dominio', 'u.nombre as usuario');
  if (desde) query.where('co.fecha', '>=', new Date(`${desde}T00:00:00-03:00`));
  if (hasta) query.where('co.fecha', '<=', new Date(`${hasta}T23:59:59-03:00`));
  if (medio) query.where('co.medio', medio);
  if (cliente_id) query.where('co.cliente_id', cliente_id);
  if (orden_id) query.where('co.orden_id', orden_id);
  if (!incluir_anulados && !orden_id) query.where('co.anulado', false);
  if (q) {
    const like = `%${likeEscape(q)}%`;
    query.where((w) => w.where('cl.nombre', 'like', like).orWhere('v.dominio', 'like', like).orWhere('co.referencia', 'like', like).orWhere('co.numero', Number(q) || -1));
  }
  return paginate(query, { page, pageSize });
}

/** Cobros y comprobantes de una orden (pestaña "Cobros" de la orden) */
async function deOrden(ordenId) {
  const [saldo, cobros, comprobantes] = await Promise.all([
    saldoOrden(ordenId),
    db('cobros as co').leftJoin('usuarios as u', 'u.id', 'co.usuario_id').where('co.orden_id', ordenId).orderBy('co.id').select('co.*', 'u.nombre as usuario'),
    db('comprobantes').where({ orden_id: ordenId }).orderBy('id'),
  ]);
  return { saldo, cobros, comprobantes, caja_abierta: !!(await cajaAbierta()) };
}

// ================================================================ comprobantes
/** Comprobante interno (X) de una orden, por la parte de un pagador */
async function emitirComprobante(ordenId, { pagador = 'cliente', observaciones }, user) {
  const id = await db.transaction(async (trx) => {
    const o = await trx('ordenes').where({ id: ordenId }).forUpdate().first();
    if (!o) throw notFound('Orden no encontrada');
    if (!(Number(o.total) > 0)) throw badRequest('La orden no tiene importe');
    const existe = await trx('comprobantes').where({ orden_id: ordenId, pagador }).whereNot('estado', 'anulado').first('numero');
    if (existe) throw badRequest(`Ya hay un comprobante emitido para esta orden (N° ${existe.numero}). Anulalo para emitir otro.`);
    const saldo = await saldoOrden(ordenId, trx);
    const parte = pagador === 'aseguradora' ? saldo.aseguradora?.debe : saldo.cliente.debe;
    if (!(parte > 0)) throw badRequest(pagador === 'aseguradora' ? 'La orden no tiene parte de la aseguradora' : 'El cliente no tiene importe a su cargo');
    const factor = parte / Number(o.total);
    const neto = redondear(Number(o.subtotal) * factor);
    const iva = redondear(parte - neto);
    const fac = (await trx('configuracion').where({ clave: 'facturacion' }).first('valor'))?.valor;
    const pv = Number((typeof fac === 'string' ? JSON.parse(fac) : fac)?.punto_venta) || 1;
    const numero = await siguienteNumero(`comprobante_X_${pv}`, trx);
    const [cid] = await trx('comprobantes').insert({
      tipo: 'X',
      punto_venta: pv,
      numero,
      cliente_id: o.cliente_id,
      orden_id: o.id,
      fecha: hoyISO(),
      neto,
      iva,
      total: redondear(parte),
      pagador,
      estado: 'emitido',
      observaciones: observaciones ?? null,
      usuario_id: user.id,
    });
    // Los cobros de la orden quedan asociados al comprobante
    await trx('cobros').where({ orden_id: o.id, pagador, anulado: false }).whereNull('comprobante_id').update({ comprobante_id: cid });
    await trx('cc_movimientos').where({ orden_id: o.id }).whereNull('comprobante_id').update({ comprobante_id: cid });
    return cid;
  });
  return obtenerComprobante(id);
}

async function obtenerComprobante(id) {
  const c = await db('comprobantes as c')
    .join('clientes as cl', 'cl.id', 'c.cliente_id')
    .leftJoin('ordenes as o', 'o.id', 'c.orden_id')
    .leftJoin('vehiculos as v', 'v.id', 'o.vehiculo_id')
    .leftJoin('siniestros as s', 's.orden_id', 'c.orden_id')
    .where('c.id', id)
    .first(
      'c.*',
      'cl.nombre as cliente',
      'cl.doc_tipo',
      'cl.doc_numero',
      'cl.condicion_iva',
      'cl.direccion',
      'cl.localidad',
      'o.numero as orden_numero',
      'o.km_egreso',
      'o.km_ingreso',
      'v.dominio',
      'v.marca',
      'v.modelo',
      's.aseguradora',
      's.nro_siniestro'
    );
  if (!c) throw notFound('Comprobante no encontrado');
  c.items = c.orden_id ? await db('orden_items').where({ orden_id: c.orden_id }).orderBy('id') : [];
  return c;
}

async function anularComprobante(id, motivo) {
  const c = await db('comprobantes').where({ id }).first('estado');
  if (!c) throw notFound('Comprobante no encontrado');
  if (c.estado === 'anulado') throw badRequest('Ya está anulado');
  await db.transaction(async (trx) => {
    await trx('comprobantes').where({ id }).update({ estado: 'anulado', anulado_motivo: motivo ?? null });
    await trx('cobros').where({ comprobante_id: id }).update({ comprobante_id: null });
    await trx('cc_movimientos').where({ comprobante_id: id }).update({ comprobante_id: null });
  });
  return obtenerComprobante(id);
}

function listarComprobantes({ q, desde, hasta, page, pageSize }) {
  const query = db('comprobantes as c')
    .join('clientes as cl', 'cl.id', 'c.cliente_id')
    .leftJoin('ordenes as o', 'o.id', 'c.orden_id')
    .orderBy('c.id', 'desc')
    .select('c.*', 'cl.nombre as cliente', 'o.numero as orden_numero');
  if (desde) query.where('c.fecha', '>=', desde);
  if (hasta) query.where('c.fecha', '<=', hasta);
  if (q) query.where((w) => w.where('cl.nombre', 'like', `%${likeEscape(q)}%`).orWhere('c.numero', Number(q) || -1));
  return paginate(query, { page, pageSize });
}

module.exports = {
  MEDIOS,
  cajaAbierta,
  abrir,
  detalle,
  actual,
  movimiento,
  cerrar,
  listarCajas,
  saldoOrden,
  saldoCC,
  cobrar,
  recibo,
  anular,
  listarCobros,
  deOrden,
  emitirComprobante,
  obtenerComprobante,
  anularComprobante,
  listarComprobantes,
};
