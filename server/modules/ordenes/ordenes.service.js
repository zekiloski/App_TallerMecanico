const crypto = require('crypto');
const db = require('../../db/knex');
const { paginate, likeEscape, parseJson, toJson, siguienteNumero } = require('../../utils/db-utils');
const { notFound, badRequest, forbidden } = require('../../utils/errors');
const { subtotalItem, totalesDe } = require('../../utils/totales');
const vehiculos = require('../vehiculos/vehiculos.service');
const archivos = require('../archivos/archivos.service');
const stock = require('../inventario/stock.service');
const mantenimiento = require('../mantenimiento/mantenimiento.service');

const puede = (user, p) => user.rol === 'admin' || user.permisos.includes(p);
const verPrecios = (user) => puede(user, 'ordenes.precios');

async function estadoPorCodigo(codigo, trx = db) {
  const e = await trx('estados_orden').where({ codigo }).first();
  if (!e) throw badRequest(`Falta el estado "${codigo}" en la configuración`);
  return e;
}

// ================================================================ listado
function listar({ q, estado, familia, prioridad, tipo, mecanico_id, cliente_id, page, pageSize }) {
  const query = db('ordenes as o')
    .join('vehiculos as v', 'v.id', 'o.vehiculo_id')
    .join('familias_vehiculo as f', 'f.id', 'v.familia_id')
    .join('clientes as c', 'c.id', 'o.cliente_id')
    .join('estados_orden as e', 'e.id', 'o.estado_id')
    .leftJoin('boxes as b', 'b.id', 'o.box_id')
    .select(
      'o.id',
      'o.numero',
      'o.tipo',
      'o.prioridad',
      'o.fecha_ingreso',
      'o.fecha_prometida',
      'o.total',
      'o.problema_reportado',
      'v.dominio',
      'v.marca',
      'v.modelo',
      'v.anio',
      'f.codigo as familia',
      'c.nombre as cliente',
      'e.codigo as estado_codigo',
      'e.nombre as estado',
      'e.color as estado_color',
      'b.nombre as box',
      db.raw(`(SELECT GROUP_CONCAT(u.nombre ORDER BY om.principal DESC SEPARATOR ', ')
               FROM orden_mecanicos om JOIN usuarios u ON u.id = om.usuario_id
               WHERE om.orden_id = o.id) as mecanicos`)
    );

  if (q) {
    const like = `%${likeEscape(q)}%`;
    const num = Number(String(q).replace(/^#/, ''));
    const dom = likeEscape(vehiculos.normalizarDominio(q));
    query.where((w) => {
      if (Number.isInteger(num) && num > 0) w.orWhere('o.numero', num);
      w.orWhere(db.raw("REPLACE(REPLACE(v.dominio, ' ', ''), '-', '')"), 'like', `%${dom}%`)
        .orWhere('c.nombre', 'like', like)
        .orWhere('v.marca', 'like', like)
        .orWhere('v.modelo', 'like', like);
    });
  }
  if (estado === 'abiertas') query.where('e.es_final', false);
  else if (estado) query.where('e.codigo', estado);
  if (familia) query.where('f.codigo', familia);
  if (prioridad) query.where('o.prioridad', prioridad);
  if (tipo) query.where('o.tipo', tipo);
  if (cliente_id) query.where('o.cliente_id', cliente_id);
  if (mecanico_id) {
    query.whereExists(db('orden_mecanicos as om').whereRaw('om.orden_id = o.id').where('om.usuario_id', mecanico_id));
  }
  // Urgentes primero, después las más viejas (las que más esperan)
  query.orderByRaw("FIELD(o.prioridad, 'urgente', 'alta', 'normal'), o.fecha_ingreso DESC");
  return paginate(query, { page, pageSize });
}

/** Cantidad de órdenes por estado (para los filtros rápidos) */
async function conteoPorEstado() {
  const rows = await db('estados_orden as e')
    .leftJoin('ordenes as o', 'o.estado_id', 'e.id')
    .where('e.activo', true)
    .groupBy('e.id', 'e.codigo', 'e.nombre', 'e.color', 'e.orden', 'e.es_final')
    .orderBy('e.orden')
    .select('e.codigo', 'e.nombre', 'e.color', 'e.es_final')
    .count({ cantidad: 'o.id' });
  return rows.map((r) => ({ ...r, cantidad: Number(r.cantidad) }));
}

// ================================================================ detalle
async function obtener(id, user) {
  const o = await db('ordenes as o')
    .join('estados_orden as e', 'e.id', 'o.estado_id')
    .leftJoin('boxes as b', 'b.id', 'o.box_id')
    .leftJoin('usuarios as cu', 'cu.id', 'o.creado_por')
    .where('o.id', id)
    .first(
      'o.*',
      'e.codigo as estado_codigo',
      'e.nombre as estado',
      'e.color as estado_color',
      'e.es_final',
      'b.nombre as box',
      'cu.nombre as creado_por_nombre'
    );
  if (!o) throw notFound('Orden no encontrada');

  const [cliente, vehiculo, items, dtc, mecanicos, historial, tiempos, siniestro, recepcion, fotos, presupuestos, compras] = await Promise.all([
    db('clientes').where({ id: o.cliente_id }).first('id', 'nombre', 'tipo', 'doc_tipo', 'doc_numero', 'telefono', 'whatsapp', 'email', 'direccion', 'localidad', 'condicion_iva'),
    db('vehiculos as v')
      .join('familias_vehiculo as f', 'f.id', 'v.familia_id')
      .leftJoin('tipos_vehiculo as t', 't.id', 'v.tipo_id')
      .where('v.id', o.vehiculo_id)
      .first('v.id', 'v.dominio', 'v.marca', 'v.modelo', 'v.version', 'v.anio', 'v.vin', 'v.combustible', 'v.color', 'v.km_actual', 'v.horas_actual', 'v.datos_extra', 'f.codigo as familia', 'f.nombre as familia_nombre', 'f.usa_km', 'f.usa_horas', 'f.tarifa_hora', 'f.silueta', 't.nombre as tipo'),
    db('orden_items as i')
      .leftJoin('usuarios as u', 'u.id', 'i.mecanico_id')
      .leftJoin('repuestos as r', 'r.id', 'i.repuesto_id')
      .where('i.orden_id', id)
      .orderBy(['i.orden_linea', 'i.id'])
      .select('i.*', 'u.nombre as mecanico', 'r.codigo_interno', 'r.unidad'),
    db('orden_dtc').where({ orden_id: id }).orderBy('id'),
    db('orden_mecanicos as om')
      .join('usuarios as u', 'u.id', 'om.usuario_id')
      .where('om.orden_id', id)
      .orderBy('om.principal', 'desc')
      .select('u.id', 'u.nombre', 'om.principal'),
    db('orden_historial as h')
      .join('estados_orden as e', 'e.id', 'h.estado_id')
      .leftJoin('usuarios as u', 'u.id', 'h.usuario_id')
      .where('h.orden_id', id)
      .orderBy([{ column: 'h.created_at', order: 'desc' }, { column: 'h.id', order: 'desc' }])
      .select('h.id', 'h.nota', 'h.created_at', 'e.nombre as estado', 'e.color', 'u.nombre as usuario'),
    db('orden_tiempos as t')
      .join('usuarios as u', 'u.id', 't.mecanico_id')
      .where('t.orden_id', id)
      .orderBy('t.inicio', 'desc')
      .select('t.*', 'u.nombre as mecanico'),
    db('siniestros').where({ orden_id: id }).first(),
    db('recepciones as r').leftJoin('usuarios as u', 'u.id', 'r.usuario_id').where('r.orden_id', id).first('r.*', 'u.nombre as recibido_por'),
    archivos.listar('ordenes', id),
    db('presupuestos').where({ orden_id: id }).whereNot('estado', 'reemplazado').orderBy('id', 'desc').select('id', 'numero', 'version', 'estado', 'total', 'created_at'),
    db('compras as c').join('proveedores as p', 'p.id', 'c.proveedor_id').where('c.orden_id', id).orderBy('c.id', 'desc').select('c.id', 'c.numero', 'c.estado', 'c.urgente', 'c.fecha', 'p.razon_social as proveedor'),
  ]);

  vehiculo.datos_extra = parseJson(vehiculo.datos_extra, {});
  if (recepcion) {
    recepcion.checklist_resultado = parseJson(recepcion.checklist_resultado, {});
    recepcion.danos = parseJson(recepcion.danos, []);
    if (recepcion.checklist_id) {
      const c = await db('checklists').where({ id: recepcion.checklist_id }).first('items');
      recepcion.checklist_items = parseJson(c?.items, []);
    }
  }

  // Minutos trabajados por mecánico (incluye los cronómetros en curso)
  const ahora = Date.now();
  const resumenTiempos = {};
  for (const t of tiempos) {
    const min = t.fin ? t.minutos : Math.round((ahora - new Date(t.inicio).getTime()) / 60000);
    resumenTiempos[t.mecanico_id] ??= { mecanico_id: t.mecanico_id, mecanico: t.mecanico, minutos: 0, en_curso: false };
    resumenTiempos[t.mecanico_id].minutos += min || 0;
    if (!t.fin) resumenTiempos[t.mecanico_id].en_curso = true;
  }

  const orden = {
    ...o,
    cliente,
    vehiculo,
    items,
    dtc,
    mecanicos,
    historial,
    tiempos,
    resumenTiempos: Object.values(resumenTiempos),
    siniestro: siniestro || null,
    recepcion: recepcion || null,
    fotos,
    presupuestos,
    compras,
    ivaPorAlicuota: totalesDe(items).ivaPorAlicuota,
  };
  return user && !verPrecios(user) ? ocultarPrecios(orden) : orden;
}

function ocultarPrecios(o) {
  const sin = { ...o, subtotal: null, iva: null, total: null, ivaPorAlicuota: null, precios_ocultos: true };
  sin.vehiculo = { ...o.vehiculo, tarifa_hora: null };
  sin.presupuestos = (o.presupuestos || []).map((p) => ({ ...p, total: null }));
  sin.items = o.items.map((i) => ({ ...i, precio_unitario: null, costo_unitario: null, subtotal: null, descuento_pct: null }));
  if (sin.siniestro) sin.siniestro = { ...sin.siniestro, franquicia: null, monto_aseguradora: null, monto_cliente: null };
  return sin;
}

async function verificarEditable(trx, ordenId) {
  const o = await trx('ordenes as o').join('estados_orden as e', 'e.id', 'o.estado_id').where('o.id', ordenId).first('o.id', 'e.es_final', 'e.nombre');
  if (!o) throw notFound('Orden no encontrada');
  if (o.es_final) throw badRequest(`La orden está "${o.nombre}" y no se puede modificar`);
  return o;
}

// ================================================================ alta
async function crear(datos, user) {
  const v = await db('vehiculos as v')
    .join('familias_vehiculo as f', 'f.id', 'v.familia_id')
    .where('v.id', datos.vehiculo_id)
    .first('v.id', 'v.cliente_id', 'v.centro_costo_id', 'v.activo', 'f.usa_km', 'f.usa_horas', 'f.silueta', 'f.id as familia_id');
  if (!v) throw badRequest('Revisá los datos', { vehiculo_id: 'Vehículo inexistente' });
  if (!v.activo) throw badRequest('El vehículo está dado de baja');

  // Lectura obligatoria de km y/u horas según la familia
  const errores = {};
  if (v.usa_km && datos.km_ingreso == null) errores.km_ingreso = 'Ingresá los km del odómetro';
  if (v.usa_horas && datos.horas_ingreso == null) errores.horas_ingreso = 'Ingresá las horas de motor';
  if (Object.keys(errores).length) throw badRequest('Falta la lectura de ingreso', errores);

  const abierta = await db('ordenes as o')
    .join('estados_orden as e', 'e.id', 'o.estado_id')
    .where({ 'o.vehiculo_id': v.id, 'e.es_final': false })
    .first('o.numero');
  if (abierta && !datos.permitir_duplicada) {
    throw badRequest(`Este vehículo ya tiene la orden #${abierta.numero} abierta`, { vehiculo_id: 'Ya tiene una orden abierta' });
  }

  const id = await db.transaction(async (trx) => {
    const estado = await estadoPorCodigo('recibido', trx);
    const numero = await siguienteNumero('orden', trx);
    const [ordenId] = await trx('ordenes').insert({
      numero,
      cliente_id: v.cliente_id,
      vehiculo_id: v.id,
      centro_costo_id: v.centro_costo_id,
      tipo: datos.tipo,
      prioridad: datos.prioridad,
      estado_id: estado.id,
      box_id: datos.box_id ?? null,
      turno_id: datos.turno_id ?? null,
      problema_reportado: datos.problema_reportado,
      km_ingreso: datos.km_ingreso ?? null,
      horas_ingreso: datos.horas_ingreso ?? null,
      fecha_prometida: datos.fecha_prometida ? new Date(datos.fecha_prometida) : null,
      token_seguimiento: crypto.randomBytes(24).toString('hex'),
      creado_por: user.id,
    });
    await trx('orden_historial').insert({ orden_id: ordenId, estado_id: estado.id, usuario_id: user.id, nota: 'Ingreso del vehículo' });

    if (datos.mecanicos?.length) {
      await trx('orden_mecanicos').insert(datos.mecanicos.map((uid, i) => ({ orden_id: ordenId, usuario_id: uid, principal: i === 0 })));
    }
    await vehiculos.registrarLectura(
      v.id,
      { km: datos.km_ingreso, horas: datos.horas_ingreso, origen: 'orden', orden_id: ordenId, forzar: datos.forzar_lectura },
      user,
      trx
    );
    if (datos.recepcion) await guardarRecepcion(ordenId, datos.recepcion, user, trx, { vehiculo: v, km: datos.km_ingreso, horas: datos.horas_ingreso });
    if (datos.tipo === 'siniestro' && datos.siniestro) await guardarSiniestro(ordenId, datos.siniestro, trx);
    if (datos.turno_id) await trx('turnos').where({ id: datos.turno_id }).update({ estado: 'convertido' });
    return ordenId;
  });
  return obtener(id, user);
}

// ================================================================ cabecera
async function actualizar(id, datos, user) {
  await verificarEditable(db, id);
  const cambios = { ...datos };
  if (cambios.fecha_prometida !== undefined) cambios.fecha_prometida = cambios.fecha_prometida ? new Date(cambios.fecha_prometida) : null;
  if (Object.keys(cambios).length) await db('ordenes').where({ id }).update(cambios);
  return obtener(id, user);
}

async function cambiarEstado(id, { estado_id, nota, km_egreso, horas_egreso }, user) {
  const o = await db('ordenes as o').join('estados_orden as e', 'e.id', 'o.estado_id').where('o.id', id).first('o.*', 'e.codigo as estado_codigo', 'e.es_final');
  if (!o) throw notFound('Orden no encontrada');
  const nuevo = await db('estados_orden').where({ id: estado_id, activo: true }).first();
  if (!nuevo) throw badRequest('Estado inválido');
  if (nuevo.id === o.estado_id) return obtener(id, user);
  if (o.estado_codigo === 'cancelado') throw badRequest('Una orden cancelada no se puede reabrir. Creá una nueva.');
  if (o.es_final && !['admin', 'jefe_taller'].includes(user.rol)) {
    throw forbidden('Solo el administrador o el jefe de taller pueden reabrir una orden entregada');
  }

  await db.transaction(async (trx) => {
    const cambios = { estado_id: nuevo.id };
    if (nuevo.codigo === 'entregado') {
      cambios.fecha_entrega = new Date();
      if (km_egreso != null) cambios.km_egreso = km_egreso;
      if (horas_egreso != null) cambios.horas_egreso = horas_egreso;
      if (km_egreso != null || horas_egreso != null) {
        await vehiculos.registrarLectura(o.vehiculo_id, { km: km_egreso, horas: horas_egreso, origen: 'orden', orden_id: id }, user, trx);
      }
    }
    if (nuevo.codigo === 'cancelado') {
      // Los repuestos cargados vuelven al stock
      const reps = await trx('orden_items').where({ orden_id: id, tipo: 'repuesto' }).whereNotNull('repuesto_id');
      for (const it of reps) {
        await stock.mover(trx, {
          repuesto_id: it.repuesto_id,
          cantidad: Number(it.cantidad),
          tipo: 'entrada',
          ref_tipo: 'orden',
          ref_id: id,
          usuario_id: user.id,
          nota: `Cancelación OT #${o.numero}`,
        });
      }
      // Se cierran los cronómetros abiertos
      await cerrarTiemposAbiertos(trx, { orden_id: id });
    }
    if (nuevo.codigo === 'entregado' || nuevo.codigo === 'listo') await cerrarTiemposAbiertos(trx, { orden_id: id });
    await trx('ordenes').where({ id }).update(cambios);
    await trx('orden_historial').insert({ orden_id: id, estado_id: nuevo.id, usuario_id: user.id, nota: nota || null });
    // Al entregar, las tareas de mantenimiento hechas en la orden quedan registradas
    if (nuevo.codigo === 'entregado') await mantenimiento.realizarPorOrden(trx, id);
  });
  return obtener(id, user);
}

// ================================================================ líneas (mano de obra, repuestos, terceros)
async function recalcularTotales(trx, ordenId) {
  const items = await trx('orden_items').where({ orden_id: ordenId }).select('subtotal', 'alicuota_iva');
  const { subtotal, iva, total } = totalesDe(items);
  await trx('ordenes').where({ id: ordenId }).update({ subtotal, iva, total });
}

/** Completa precio, costo e IVA sugeridos según el tipo de línea */
async function completarItem(trx, ordenId, d, user, anterior = null) {
  const item = { ...d };
  const conPrecios = verPrecios(user);
  if (!conPrecios) {
    // Sin permiso de precios: los valores los pone el sistema
    delete item.precio_unitario;
    delete item.descuento_pct;
    delete item.costo_unitario;
  }

  if (item.tipo === 'mano_obra' || (anterior?.tipo === 'mano_obra' && !item.tipo)) {
    if (item.servicio_id && !anterior) {
      const s = await trx('servicios_catalogo').where({ id: item.servicio_id }).first();
      if (!s) throw badRequest('Servicio inexistente');
      item.descripcion ??= s.nombre;
      if (s.precio != null) {
        item.cantidad ??= 1;
        item.precio_unitario ??= Number(s.precio);
      } else {
        item.cantidad ??= Number(s.horas_estandar);
      }
    }
    if (item.precio_unitario == null && !anterior) {
      const f = await trx('ordenes as o')
        .join('vehiculos as v', 'v.id', 'o.vehiculo_id')
        .join('familias_vehiculo as f', 'f.id', 'v.familia_id')
        .where('o.id', ordenId)
        .first('f.tarifa_hora');
      item.precio_unitario = Number(f?.tarifa_hora || 0);
    }
  }

  if ((item.tipo === 'repuesto' || anterior?.tipo === 'repuesto') && item.repuesto_id && item.repuesto_id !== anterior?.repuesto_id) {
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
  const base = { ...(anterior || {}), ...item };
  item.subtotal = subtotalItem(base);
  return { item, base };
}

async function agregarItem(ordenId, datos, user) {
  await db.transaction(async (trx) => {
    await verificarEditable(trx, ordenId);
    const { item } = await completarItem(trx, ordenId, datos, user);
    const ultimo = await trx('orden_items').where({ orden_id: ordenId }).max({ m: 'orden_linea' }).first();
    const [itemId] = await trx('orden_items').insert({ ...item, orden_id: ordenId, orden_linea: (ultimo?.m || 0) + 1 });
    if (item.tipo === 'repuesto' && item.repuesto_id) {
      const o = await trx('ordenes').where({ id: ordenId }).first('numero');
      await stock.mover(trx, {
        repuesto_id: item.repuesto_id,
        cantidad: -Number(item.cantidad),
        tipo: 'salida',
        ref_tipo: 'orden',
        ref_id: ordenId,
        usuario_id: user.id,
        nota: `OT #${o.numero} (línea ${itemId})`,
      });
    }
    await recalcularTotales(trx, ordenId);
  });
  return obtener(ordenId, user);
}

async function actualizarItem(ordenId, itemId, datos, user) {
  await db.transaction(async (trx) => {
    await verificarEditable(trx, ordenId);
    const anterior = await trx('orden_items').where({ id: itemId, orden_id: ordenId }).first();
    if (!anterior) throw notFound('Línea no encontrada');
    const { tipo, ...resto } = datos; // el tipo de línea no cambia
    const { item, base } = await completarItem(trx, ordenId, resto, user, anterior);
    await trx('orden_items').where({ id: itemId }).update(item);

    // Ajuste de stock por cambio de cantidad o de repuesto
    if (anterior.tipo === 'repuesto') {
      const o = await trx('ordenes').where({ id: ordenId }).first('numero');
      const mov = (repuesto_id, cantidad) =>
        stock.mover(trx, { repuesto_id, cantidad, tipo: cantidad > 0 ? 'entrada' : 'salida', ref_tipo: 'orden', ref_id: ordenId, usuario_id: user.id, nota: `Ajuste OT #${o.numero}` });
      if (anterior.repuesto_id && anterior.repuesto_id !== base.repuesto_id) {
        await mov(anterior.repuesto_id, Number(anterior.cantidad));
        if (base.repuesto_id) await mov(base.repuesto_id, -Number(base.cantidad));
      } else if (base.repuesto_id) {
        const delta = Number(base.cantidad) - Number(anterior.repuesto_id ? anterior.cantidad : 0);
        if (delta) await mov(base.repuesto_id, -delta);
      }
    }
    await recalcularTotales(trx, ordenId);
  });
  return obtener(ordenId, user);
}

async function eliminarItem(ordenId, itemId, user) {
  await db.transaction(async (trx) => {
    await verificarEditable(trx, ordenId);
    const it = await trx('orden_items').where({ id: itemId, orden_id: ordenId }).first();
    if (!it) throw notFound('Línea no encontrada');
    await trx('orden_items').where({ id: itemId }).del();
    if (it.tipo === 'repuesto' && it.repuesto_id) {
      const o = await trx('ordenes').where({ id: ordenId }).first('numero');
      await stock.mover(trx, {
        repuesto_id: it.repuesto_id,
        cantidad: Number(it.cantidad),
        tipo: 'entrada',
        ref_tipo: 'orden',
        ref_id: ordenId,
        usuario_id: user.id,
        nota: `Línea quitada de OT #${o.numero}`,
      });
    }
    await recalcularTotales(trx, ordenId);
  });
  return obtener(ordenId, user);
}

// ================================================================ códigos de falla
async function agregarDtc(ordenId, datos, user) {
  await verificarEditable(db, ordenId);
  await db('orden_dtc').insert({ ...datos, codigo: datos.codigo.toUpperCase(), orden_id: ordenId });
  return obtener(ordenId, user);
}
async function actualizarDtc(ordenId, dtcId, datos, user) {
  const n = await db('orden_dtc').where({ id: dtcId, orden_id: ordenId }).update(datos);
  if (!n) throw notFound('Código no encontrado');
  return obtener(ordenId, user);
}
async function eliminarDtc(ordenId, dtcId, user) {
  await verificarEditable(db, ordenId);
  await db('orden_dtc').where({ id: dtcId, orden_id: ordenId }).del();
  return obtener(ordenId, user);
}

// ================================================================ mecánicos y tiempos
async function asignarMecanicos(ordenId, ids, user) {
  await db.transaction(async (trx) => {
    await verificarEditable(trx, ordenId);
    await trx('orden_mecanicos').where({ orden_id: ordenId }).del();
    if (ids.length) {
      await trx('orden_mecanicos').insert(ids.map((uid, i) => ({ orden_id: ordenId, usuario_id: uid, principal: i === 0 })));
    }
  });
  return obtener(ordenId, user);
}

async function cerrarTiemposAbiertos(trx, filtro) {
  const abiertos = await trx('orden_tiempos').where(filtro).whereNull('fin');
  const ahora = new Date();
  for (const t of abiertos) {
    await trx('orden_tiempos')
      .where({ id: t.id })
      .update({ fin: ahora, minutos: Math.max(0, Math.round((ahora - new Date(t.inicio)) / 60000)) });
  }
  return abiertos.length;
}

/** Inicia el cronómetro del mecánico. Si tenía otro abierto (en otra orden), lo pausa. */
async function iniciarTiempo(ordenId, user) {
  await db.transaction(async (trx) => {
    await verificarEditable(trx, ordenId);
    await cerrarTiemposAbiertos(trx, { mecanico_id: user.id });
    await trx('orden_tiempos').insert({ orden_id: ordenId, mecanico_id: user.id, inicio: new Date() });
    // Si no estaba asignado, se asigna
    const asignado = await trx('orden_mecanicos').where({ orden_id: ordenId, usuario_id: user.id }).first();
    if (!asignado) await trx('orden_mecanicos').insert({ orden_id: ordenId, usuario_id: user.id, principal: false });
  });
  return obtener(ordenId, user);
}

async function detenerTiempo(ordenId, user, nota) {
  await db.transaction(async (trx) => {
    const n = await cerrarTiemposAbiertos(trx, { orden_id: ordenId, mecanico_id: user.id });
    if (!n) throw badRequest('No tenés un cronómetro en marcha en esta orden');
    if (nota) {
      const ultimo = await trx('orden_tiempos').where({ orden_id: ordenId, mecanico_id: user.id }).orderBy('id', 'desc').first('id');
      await trx('orden_tiempos').where({ id: ultimo.id }).update({ nota });
    }
  });
  return obtener(ordenId, user);
}

/** Cronómetro abierto del usuario (en cualquier orden) */
function tiempoEnCurso(userId) {
  return db('orden_tiempos as t')
    .join('ordenes as o', 'o.id', 't.orden_id')
    .join('vehiculos as v', 'v.id', 'o.vehiculo_id')
    .where('t.mecanico_id', userId)
    .whereNull('t.fin')
    .first('t.id', 't.inicio', 't.orden_id', 'o.numero', 'v.dominio', 'v.marca', 'v.modelo');
}

// ================================================================ siniestro y recepción
async function guardarSiniestro(ordenId, datos, trx = db) {
  const existe = await trx('siniestros').where({ orden_id: ordenId }).first('id');
  if (existe) await trx('siniestros').where({ id: existe.id }).update(datos);
  else await trx('siniestros').insert({ ...datos, orden_id: ordenId });
}

async function guardarRecepcion(ordenId, datos, user, trx = db, ctx = null) {
  let info = ctx;
  if (!info) {
    const o = await trx('ordenes as o')
      .join('vehiculos as v', 'v.id', 'o.vehiculo_id')
      .join('familias_vehiculo as f', 'f.id', 'v.familia_id')
      .where('o.id', ordenId)
      .first('o.km_ingreso', 'o.horas_ingreso', 'v.id', 'f.silueta', 'f.id as familia_id');
    if (!o) throw notFound('Orden no encontrada');
    info = { vehiculo: o, km: o.km_ingreso, horas: o.horas_ingreso };
  }
  let checklistId = datos.checklist_id;
  if (!checklistId) {
    const c = await trx('checklists').where({ familia_id: info.vehiculo.familia_id, activo: true }).first('id');
    checklistId = c?.id ?? null;
  }
  const fila = {
    orden_id: ordenId,
    vehiculo_id: info.vehiculo.id,
    km: info.km ?? null,
    horas: info.horas ?? null,
    nivel_combustible: datos.nivel_combustible ?? null,
    checklist_id: checklistId,
    checklist_resultado: toJson(datos.checklist_resultado || {}),
    danos: toJson(datos.danos || []),
    silueta: datos.silueta || info.vehiculo.silueta,
    observaciones: datos.observaciones ?? null,
    entregado_por: datos.entregado_por ?? null,
    usuario_id: user.id,
  };
  const existe = await trx('recepciones').where({ orden_id: ordenId }).first('id');
  if (existe) {
    const { orden_id, vehiculo_id, km, horas, usuario_id, ...cambios } = fila;
    await trx('recepciones').where({ id: existe.id }).update(cambios);
    return existe.id;
  }
  const [id] = await trx('recepciones').insert(fila);
  return id;
}

module.exports = {
  estadoPorCodigo,
  recalcularTotales,
  listar,
  conteoPorEstado,
  obtener,
  crear,
  actualizar,
  cambiarEstado,
  agregarItem,
  actualizarItem,
  eliminarItem,
  agregarDtc,
  actualizarDtc,
  eliminarDtc,
  asignarMecanicos,
  iniciarTiempo,
  detenerTiempo,
  tiempoEnCurso,
  guardarSiniestro,
  guardarRecepcion,
  verPrecios,
};
