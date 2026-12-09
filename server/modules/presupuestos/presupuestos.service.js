/**
 * Presupuestos: se crean desde una orden o sueltos, se envían por link con
 * token y el cliente aprueba o rechaza ítem por ítem. En flotas se aprueban
 * solos debajo del límite del cliente o los aprueba el responsable de flota.
 * Si el presupuesto está ligado a una orden, lo aprobado pasa a la orden.
 */
const crypto = require('crypto');
const db = require('../../db/knex');
const { paginate, likeEscape, siguienteNumero } = require('../../utils/db-utils');
const { notFound, badRequest, forbidden } = require('../../utils/errors');
const { subtotalItem, totalesDe } = require('../../utils/totales');
const { hoyISO, sumarDias } = require('../../utils/fechas');
const config = require('../configuracion/configuracion.service');
const stock = require('../inventario/stock.service');
const ordenes = require('../ordenes/ordenes.service');

const { z } = require('zod');
/** { [itemId]: 'aprobado' | 'rechazado' } (lo usan las rutas del taller, el link público y el portal) */
const decisiones = z.record(z.string().regex(/^\d+$/), z.enum(['aprobado', 'rechazado']));

const ESTADOS = ['borrador', 'enviado', 'aprobado', 'aprobado_parcial', 'rechazado', 'vencido', 'reemplazado'];
const nuevoToken = () => crypto.randomBytes(24).toString('hex');

/** Los enviados con fecha pasada quedan vencidos (se evalúa al consultar) */
function marcarVencidos(trx = db) {
  return trx('presupuestos').where('estado', 'enviado').whereNotNull('fecha_vencimiento').where('fecha_vencimiento', '<', hoyISO()).update({ estado: 'vencido' });
}

// ================================================================ consultas
async function listar({ q, estado, cliente_id, vehiculo_id, orden_id, clientes_ids, centro_costo_id, sin_borradores, page, pageSize }) {
  await marcarVencidos();
  const query = db('presupuestos as p')
    .join('clientes as c', 'c.id', 'p.cliente_id')
    .leftJoin('vehiculos as v', 'v.id', 'p.vehiculo_id')
    .leftJoin('ordenes as o', 'o.id', 'p.orden_id')
    .select(
      'p.id',
      'p.numero',
      'p.version',
      'p.estado',
      'p.fecha_vencimiento',
      'p.subtotal',
      'p.total',
      'p.aprobado_via',
      'p.fecha_respuesta',
      'p.created_at',
      'p.orden_id',
      'o.numero as orden_numero',
      'c.id as cliente_id',
      'c.nombre as cliente',
      'v.dominio',
      'v.marca',
      'v.modelo'
    )
    .orderBy('p.id', 'desc');

  if (estado === 'pendientes') query.whereIn('p.estado', ['borrador', 'enviado']);
  else if (estado) query.where('p.estado', estado);
  else query.whereNot('p.estado', 'reemplazado');
  if (sin_borradores) query.whereNot('p.estado', 'borrador');
  if (cliente_id) query.where('p.cliente_id', cliente_id);
  if (clientes_ids) query.whereIn('p.cliente_id', clientes_ids);
  if (centro_costo_id) query.where('v.centro_costo_id', centro_costo_id);
  if (vehiculo_id) query.where('p.vehiculo_id', vehiculo_id);
  if (orden_id) query.where('p.orden_id', orden_id);
  if (q) {
    const like = `%${likeEscape(q)}%`;
    query.where((w) => {
      w.where('c.nombre', 'like', like).orWhere('v.dominio', 'like', like);
      if (/^\d+$/.test(q)) w.orWhere('p.numero', Number(q));
    });
  }
  return paginate(query, { page, pageSize });
}

async function conteo() {
  await marcarVencidos();
  const rows = await db('presupuestos').whereNot('estado', 'reemplazado').groupBy('estado').select('estado').count({ n: '*' });
  return Object.fromEntries(rows.map((r) => [r.estado, Number(r.n)]));
}

/**
 * Presupuesto completo. publico=true quita costos y datos internos
 * (se usa en el link del cliente y en el portal de flota).
 */
async function obtener(id, { publico = false } = {}) {
  await marcarVencidos();
  const p = await db('presupuestos as p')
    .leftJoin('usuarios as u', 'u.id', 'p.creado_por')
    .leftJoin('usuarios as ua', 'ua.id', 'p.aprobado_por_usuario_id')
    .leftJoin('ordenes as o', 'o.id', 'p.orden_id')
    .where('p.id', id)
    .first('p.*', 'u.nombre as creado_por_nombre', 'ua.nombre as aprobado_por_nombre', 'o.numero as orden_numero');
  if (!p) throw notFound('Presupuesto no encontrado');

  const [cliente, vehiculo, items, versiones] = await Promise.all([
    db('clientes')
      .where({ id: p.cliente_id })
      .first('id', 'nombre', 'tipo', 'doc_tipo', 'doc_numero', 'telefono', 'whatsapp', 'email', 'direccion', 'localidad', 'condicion_iva', 'limite_aprobacion_auto'),
    p.vehiculo_id
      ? db('vehiculos as v')
          .join('familias_vehiculo as f', 'f.id', 'v.familia_id')
          .where('v.id', p.vehiculo_id)
          .first('v.id', 'v.dominio', 'v.marca', 'v.modelo', 'v.version', 'v.anio', 'v.vin', 'v.centro_costo_id', 'f.codigo as familia', 'f.nombre as familia_nombre', 'f.tarifa_hora')
      : null,
    db('presupuesto_items as i')
      .leftJoin('repuestos as r', 'r.id', 'i.repuesto_id')
      .where('i.presupuesto_id', id)
      .orderBy(['i.orden_linea', 'i.id'])
      .select('i.*', 'r.codigo_interno', 'r.unidad', 'r.stock_actual'),
    db('presupuestos').where({ numero: p.numero }).orderBy('version').select('id', 'version', 'estado', 'total', 'created_at'),
  ]);

  const res = {
    ...p,
    cliente,
    vehiculo,
    items,
    versiones,
    ivaPorAlicuota: totalesDe(items).ivaPorAlicuota,
    // Totales de lo aprobado (para presupuestos aprobados en parte)
    aprobado: totalesDe(items.filter((i) => i.estado === 'aprobado')),
  };
  if (!publico) return res;

  const { token, respuesta_ip, creado_por, aprobado_por_usuario_id, creado_por_nombre, ...resto } = res;
  return {
    ...resto,
    vehiculo: vehiculo && { ...vehiculo, tarifa_hora: undefined, centro_costo_id: undefined },
    cliente: { id: cliente.id, nombre: cliente.nombre, tipo: cliente.tipo },
    items: items.map(({ costo_unitario, stock_actual, proveedor_id, mecanico_id, ...i }) => i),
  };
}

async function porToken(token) {
  const p = await db('presupuestos').where({ token }).first('id');
  if (!p) throw notFound('El link no es válido o el presupuesto ya no existe');
  return obtener(p.id, { publico: true });
}

// ================================================================ alta y cabecera
async function crear(datos, user) {
  let { cliente_id, vehiculo_id } = datos;
  if (datos.orden_id) {
    const o = await db('ordenes').where({ id: datos.orden_id }).first('id', 'cliente_id', 'vehiculo_id');
    if (!o) throw badRequest('Revisá los datos', { orden_id: 'Orden inexistente' });
    cliente_id = o.cliente_id;
    vehiculo_id = o.vehiculo_id;
  }
  if (!cliente_id) throw badRequest('Revisá los datos', { cliente_id: 'Elegí el cliente' });
  if (vehiculo_id) {
    const v = await db('vehiculos').where({ id: vehiculo_id }).first('cliente_id');
    if (!v || v.cliente_id !== Number(cliente_id)) throw badRequest('Revisá los datos', { vehiculo_id: 'El vehículo no es de este cliente' });
  }
  const cfg = await config.obtener('presupuestos', {});
  const id = await db.transaction(async (trx) => {
    const numero = await siguienteNumero('presupuesto', trx);
    const [nuevoId] = await trx('presupuestos').insert({
      numero,
      version: 1,
      orden_id: datos.orden_id ?? null,
      cliente_id,
      vehiculo_id: vehiculo_id ?? null,
      estado: 'borrador',
      fecha_vencimiento: datos.fecha_vencimiento || sumarDias(hoyISO(), cfg.dias_vencimiento ?? 15),
      token: nuevoToken(),
      notas: datos.notas ?? null,
      creado_por: user.id,
    });
    return nuevoId;
  });
  return obtener(id);
}

async function verificarBorrador(trx, id) {
  const p = await trx('presupuestos').where({ id }).first();
  if (!p) throw notFound('Presupuesto no encontrado');
  if (p.estado !== 'borrador') throw badRequest('Solo se puede modificar un presupuesto en borrador. Creá una nueva versión para cambiarlo.');
  return p;
}

async function actualizar(id, datos) {
  const p = await db('presupuestos').where({ id }).first('estado');
  if (!p) throw notFound('Presupuesto no encontrado');
  if (!['borrador', 'enviado'].includes(p.estado)) throw badRequest('Este presupuesto ya no se puede modificar');
  const cambios = {};
  if (datos.notas !== undefined) cambios.notas = datos.notas;
  if (datos.fecha_vencimiento !== undefined) cambios.fecha_vencimiento = datos.fecha_vencimiento;
  if (Object.keys(cambios).length) await db('presupuestos').where({ id }).update(cambios);
  return obtener(id);
}

// ================================================================ líneas
async function recalcular(trx, id) {
  const items = await trx('presupuesto_items').where({ presupuesto_id: id }).select('subtotal', 'alicuota_iva');
  const { subtotal, iva, total } = totalesDe(items);
  await trx('presupuestos').where({ id }).update({ subtotal, iva, total });
}

/** Completa precio, costo e IVA sugeridos (igual que en la orden) */
async function completarItem(trx, p, d, anterior = null) {
  const item = { ...d };
  if (item.tipo === 'mano_obra' && !anterior) {
    if (item.servicio_id) {
      const s = await trx('servicios_catalogo').where({ id: item.servicio_id }).first();
      if (!s) throw badRequest('Servicio inexistente');
      item.descripcion ??= s.nombre;
      if (s.precio != null) {
        item.cantidad ??= 1;
        item.precio_unitario ??= Number(s.precio);
      } else item.cantidad ??= Number(s.horas_estandar);
    }
    if (item.precio_unitario == null && p.vehiculo_id) {
      const f = await trx('vehiculos as v').join('familias_vehiculo as f', 'f.id', 'v.familia_id').where('v.id', p.vehiculo_id).first('f.tarifa_hora');
      item.precio_unitario = Number(f?.tarifa_hora || 0);
    }
  }
  if (item.repuesto_id && item.repuesto_id !== anterior?.repuesto_id) {
    const r = await trx('repuestos').where({ id: item.repuesto_id }).first();
    if (!r) throw badRequest('Repuesto inexistente');
    item.descripcion ??= r.descripcion;
    item.precio_unitario ??= Number(r.precio_venta);
    item.costo_unitario ??= Number(r.costo);
    item.alicuota_iva ??= Number(r.alicuota_iva);
  }
  if (!anterior) {
    item.cantidad ??= 1;
    item.precio_unitario ??= 0;
    if (!item.descripcion) throw badRequest('Revisá los datos', { descripcion: 'Ingresá una descripción' });
  }
  // Campos vacíos en el formulario llegan como null: las columnas de importes no admiten null
  for (const k of ['costo_unitario', 'descuento_pct', 'precio_unitario']) if (k in item && item[k] == null) item[k] = 0;
  for (const k of ['alicuota_iva', 'cantidad']) if (k in item && item[k] == null) delete item[k];
  item.subtotal = subtotalItem({ ...(anterior || {}), ...item });
  return item;
}

async function agregarItem(id, datos) {
  await db.transaction(async (trx) => {
    const p = await verificarBorrador(trx, id);
    const item = await completarItem(trx, p, datos);
    const ultimo = await trx('presupuesto_items').where({ presupuesto_id: id }).max({ m: 'orden_linea' }).first();
    await trx('presupuesto_items').insert({ ...item, presupuesto_id: id, orden_linea: (ultimo?.m || 0) + 1 });
    await recalcular(trx, id);
  });
  return obtener(id);
}

async function actualizarItem(id, itemId, datos) {
  await db.transaction(async (trx) => {
    const p = await verificarBorrador(trx, id);
    const anterior = await trx('presupuesto_items').where({ id: itemId, presupuesto_id: id }).first();
    if (!anterior) throw notFound('Línea no encontrada');
    const { tipo, ...resto } = datos;
    const item = await completarItem(trx, p, resto, anterior);
    await trx('presupuesto_items').where({ id: itemId }).update(item);
    await recalcular(trx, id);
  });
  return obtener(id);
}

async function eliminarItem(id, itemId) {
  await db.transaction(async (trx) => {
    await verificarBorrador(trx, id);
    const n = await trx('presupuesto_items').where({ id: itemId, presupuesto_id: id }).del();
    if (!n) throw notFound('Línea no encontrada');
    await recalcular(trx, id);
  });
  return obtener(id);
}

// ================================================================ envío y respuesta
/**
 * Pasa a "enviado". Si el cliente es una flota con límite de aprobación
 * automática y el total no lo supera, queda aprobado en el acto.
 */
async function enviar(id, user) {
  let automatico = false;
  await db.transaction(async (trx) => {
    const p = await verificarBorrador(trx, id);
    const n = await trx('presupuesto_items').where({ presupuesto_id: id }).count({ n: '*' }).first();
    if (!Number(n.n)) throw badRequest('Agregá al menos un ítem antes de enviar');
    const cfg = await config.obtener('presupuestos', {});
    const venc = !p.fecha_vencimiento || p.fecha_vencimiento < hoyISO() ? sumarDias(hoyISO(), cfg.dias_vencimiento ?? 15) : p.fecha_vencimiento;
    await trx('presupuestos').where({ id }).update({ estado: 'enviado', fecha_vencimiento: venc });

    // La orden pasa a "Presupuestado" si todavía estaba antes en el circuito
    if (p.orden_id) await moverOrden(trx, p.orden_id, 'presupuestado', `Presupuesto #${p.numero}${p.version > 1 ? ` v${p.version}` : ''} enviado`, user.id);

    const c = await trx('clientes').where({ id: p.cliente_id }).first('tipo', 'limite_aprobacion_auto');
    if (c.tipo === 'empresa' && Number(c.limite_aprobacion_auto) > 0 && Number(p.total) <= Number(c.limite_aprobacion_auto)) {
      automatico = true;
      const items = await trx('presupuesto_items').where({ presupuesto_id: id }).select('id');
      await aplicarRespuesta(trx, id, Object.fromEntries(items.map((i) => [i.id, 'aprobado'])), {
        via: 'automatico',
        nota: `Aprobación automática: el total no supera el límite de la flota`,
      });
    }
  });
  return { ...(await obtener(id)), automatico };
}

/**
 * Mueve la orden a un estado solo si está antes en el circuito (nunca hacia atrás).
 * Sin código (o si no corresponde mover) deja solo la nota en el historial.
 */
async function moverOrden(trx, ordenId, codigo, nota, usuarioId) {
  const o = await trx('ordenes as o').join('estados_orden as e', 'e.id', 'o.estado_id').where('o.id', ordenId).first('o.id', 'e.orden', 'e.es_final', 'e.id as estado_id');
  if (!o || o.es_final) return;
  const destino = codigo ? await trx('estados_orden').where({ codigo }).first() : null;
  if (destino && destino.orden > o.orden) {
    await trx('ordenes').where({ id: ordenId }).update({ estado_id: destino.id });
    await trx('orden_historial').insert({ orden_id: ordenId, estado_id: destino.id, usuario_id: usuarioId ?? null, nota });
  } else {
    await trx('orden_historial').insert({ orden_id: ordenId, estado_id: o.estado_id, usuario_id: usuarioId ?? null, nota });
  }
}

/**
 * Registra la respuesta: decisiones = { [itemId]: 'aprobado' | 'rechazado' }.
 * Los ítems que no vienen se toman como rechazados.
 */
async function aplicarRespuesta(trx, id, decisiones, { via, usuario, nota, comentario, nombre, ip }) {
  const p = await trx('presupuestos').where({ id }).forUpdate().first();
  const items = await trx('presupuesto_items').where({ presupuesto_id: id });
  let aprobados = 0;
  for (const it of items) {
    const estado = decisiones[it.id] === 'aprobado' ? 'aprobado' : 'rechazado';
    if (estado === 'aprobado') aprobados++;
    await trx('presupuesto_items').where({ id: it.id }).update({ estado });
  }
  const estado = aprobados === 0 ? 'rechazado' : aprobados === items.length ? 'aprobado' : 'aprobado_parcial';
  await trx('presupuestos')
    .where({ id })
    .update({
      estado,
      aprobado_via: via,
      aprobado_por_usuario_id: usuario?.id ?? null,
      fecha_respuesta: new Date(),
      comentario_cliente: comentario ?? null,
      respondido_por: nombre ?? usuario?.nombre ?? null,
      respuesta_ip: ip ?? null,
    });

  // Lo aprobado se agrega a la orden (si sigue abierta)
  if (p.orden_id) {
    const o = await trx('ordenes as o').join('estados_orden as e', 'e.id', 'o.estado_id').where('o.id', p.orden_id).first('o.numero', 'e.es_final');
    const ref = `Presupuesto #${p.numero}${p.version > 1 ? ` v${p.version}` : ''}`;
    const texto = { aprobado: 'aprobado', aprobado_parcial: 'aprobado en parte', rechazado: 'rechazado' }[estado];
    const quien = { cliente: 'por el cliente', flota: 'por el responsable de flota', automatico: 'automáticamente', taller: 'en el taller' }[via] || '';
    if (o && !o.es_final && aprobados) {
      const ya = await trx('orden_items').where({ orden_id: p.orden_id }).whereIn('presupuesto_item_id', items.map((i) => i.id)).pluck('presupuesto_item_id');
      const ultimo = await trx('orden_items').where({ orden_id: p.orden_id }).max({ m: 'orden_linea' }).first();
      let linea = ultimo?.m || 0;
      for (const it of items) {
        if (decisiones[it.id] !== 'aprobado' || ya.includes(it.id)) continue;
        const [lineaId] = await trx('orden_items').insert({
          orden_id: p.orden_id,
          tipo: it.tipo,
          descripcion: it.descripcion,
          servicio_id: it.servicio_id,
          repuesto_id: it.repuesto_id,
          proveedor_id: it.proveedor_id,
          mecanico_id: it.mecanico_id,
          cantidad: it.cantidad,
          precio_unitario: it.precio_unitario,
          costo_unitario: it.costo_unitario,
          alicuota_iva: it.alicuota_iva,
          descuento_pct: it.descuento_pct,
          subtotal: it.subtotal,
          orden_linea: ++linea,
          presupuesto_item_id: it.id,
        });
        if (it.tipo === 'repuesto' && it.repuesto_id) {
          await stock.mover(trx, {
            repuesto_id: it.repuesto_id,
            cantidad: -Number(it.cantidad),
            tipo: 'salida',
            ref_tipo: 'orden',
            ref_id: p.orden_id,
            usuario_id: usuario?.id ?? null,
            nota: `OT #${o.numero} (línea ${lineaId}, ${ref})`,
          });
        }
      }
      await ordenes.recalcularTotales(trx, p.orden_id);
    }
    if (o && !o.es_final) {
      const msg = `${ref} ${texto} ${quien}${nota ? `. ${nota}` : ''}`.trim();
      if (aprobados) await moverOrden(trx, p.orden_id, 'aprobado', msg, usuario?.id);
      else await moverOrden(trx, p.orden_id, null, msg, usuario?.id);
    }
  }
  return estado;
}

/** Validaciones comunes antes de responder */
async function verificarRespondible(trx, id, { permitirBorrador = false } = {}) {
  await marcarVencidos(trx);
  const p = await trx('presupuestos').where({ id }).first();
  if (!p) throw notFound('Presupuesto no encontrado');
  if (p.estado === 'vencido') throw badRequest('El presupuesto venció. Pedile al taller una versión actualizada.');
  if (p.estado === 'reemplazado') throw badRequest('Este presupuesto fue reemplazado por una versión más nueva.');
  if (!(p.estado === 'enviado' || (permitirBorrador && p.estado === 'borrador'))) throw badRequest('Este presupuesto ya fue respondido.');
  return p;
}

/** Respuesta desde el link público (sin login) */
async function responderPublico(token, { decisiones, comentario, nombre }, ip) {
  const p = await db('presupuestos').where({ token }).first('id');
  if (!p) throw notFound('El link no es válido');
  await db.transaction(async (trx) => {
    await verificarRespondible(trx, p.id);
    await aplicarRespuesta(trx, p.id, decisiones, { via: 'cliente', comentario, nombre, ip });
  });
  return obtener(p.id, { publico: true });
}

/** Respuesta cargada por el taller (el cliente aprobó por teléfono, en persona...) */
async function responderTaller(id, { decisiones, nota }, user) {
  await db.transaction(async (trx) => {
    await verificarRespondible(trx, id, { permitirBorrador: true });
    await aplicarRespuesta(trx, id, decisiones, { via: 'taller', usuario: user, nota, comentario: nota });
  });
  return obtener(id);
}

/**
 * Datos del responsable de flota logueado: clientes que maneja, centro de costo
 * y límite. limite_aprobacion = 0 significa sin límite.
 */
async function responsabilidades(user) {
  return db('responsables_flota').where({ usuario_id: user.id }).select('cliente_id', 'centro_costo_id', 'limite_aprobacion');
}

async function verificarAccesoFlota(user, presupuesto) {
  const resp = (await responsabilidades(user)).find((r) => r.cliente_id === presupuesto.cliente_id);
  if (!resp) throw forbidden('Este presupuesto no es de tu empresa');
  if (resp.centro_costo_id && presupuesto.vehiculo?.centro_costo_id !== resp.centro_costo_id) throw forbidden('Este vehículo no está a tu cargo');
  return resp;
}

async function responderFlota(id, { decisiones, comentario }, user, ip) {
  const p = await obtener(id);
  const resp = await verificarAccesoFlota(user, p);
  const limite = Number(resp.limite_aprobacion || 0);
  const aprobado = totalesDe(p.items.filter((i) => decisiones[i.id] === 'aprobado')).total;
  if (limite > 0 && aprobado > limite) {
    throw badRequest(`Lo que querés aprobar (${aprobado.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}) supera tu límite de aprobación. Consultá con tu empresa o con el taller.`);
  }
  await db.transaction(async (trx) => {
    await verificarRespondible(trx, id);
    await aplicarRespuesta(trx, id, decisiones, { via: 'flota', usuario: user, comentario, ip });
  });
  return obtener(id, { publico: true });
}

// ================================================================ versiones
/**
 * Crea una nueva versión (mismo número, versión + 1) en borrador.
 * Si el original fue aprobado en parte, se copian solo los ítems no aprobados
 * y el original queda como está (lo aprobado ya pasó a la orden).
 */
async function nuevaVersion(id, user) {
  const nuevoId = await db.transaction(async (trx) => {
    const p = await trx('presupuestos').where({ id }).forUpdate().first();
    if (!p) throw notFound('Presupuesto no encontrado');
    if (['aprobado', 'reemplazado'].includes(p.estado)) throw badRequest('Este presupuesto no admite una nueva versión');
    const parcial = p.estado === 'aprobado_parcial';
    let items = await trx('presupuesto_items').where({ presupuesto_id: id }).orderBy('orden_linea');
    if (parcial) items = items.filter((i) => i.estado !== 'aprobado');
    const max = await trx('presupuestos').where({ numero: p.numero }).max({ v: 'version' }).first();
    const cfg = await config.obtener('presupuestos', {});
    const [nid] = await trx('presupuestos').insert({
      numero: p.numero,
      version: Number(max.v) + 1,
      presupuesto_origen_id: p.id,
      orden_id: p.orden_id,
      cliente_id: p.cliente_id,
      vehiculo_id: p.vehiculo_id,
      estado: 'borrador',
      fecha_vencimiento: sumarDias(hoyISO(), cfg.dias_vencimiento ?? 15),
      token: nuevoToken(),
      notas: p.notas,
      creado_por: user.id,
    });
    if (items.length) {
      await trx('presupuesto_items').insert(
        items.map(({ id: _id, presupuesto_id, created_at, updated_at, estado, ...i }) => ({ ...i, presupuesto_id: nid, estado: 'pendiente' }))
      );
    }
    await recalcular(trx, nid);
    if (!parcial) await trx('presupuestos').where({ id }).update({ estado: 'reemplazado' });
    return nid;
  });
  return obtener(nuevoId);
}

async function eliminar(id) {
  const p = await db('presupuestos').where({ id }).first('estado', 'presupuesto_origen_id');
  if (!p) throw notFound('Presupuesto no encontrado');
  if (p.estado !== 'borrador') throw badRequest('Solo se pueden eliminar presupuestos en borrador');
  await db.transaction(async (trx) => {
    await trx('presupuestos').where({ id }).del();
    // Si era una versión nueva, la anterior vuelve a quedar vigente
    if (p.presupuesto_origen_id) {
      await trx('presupuestos').where({ id: p.presupuesto_origen_id, estado: 'reemplazado' }).update({ estado: 'enviado' });
    }
  });
}

module.exports = {
  ESTADOS,
  decisiones,
  listar,
  conteo,
  obtener,
  porToken,
  crear,
  actualizar,
  agregarItem,
  actualizarItem,
  eliminarItem,
  enviar,
  responderPublico,
  responderTaller,
  responderFlota,
  responsabilidades,
  verificarAccesoFlota,
  nuevaVersion,
  eliminar,
  marcarVencidos,
};
