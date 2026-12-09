/**
 * Portal de clientes. Dos perfiles:
 * - flota: responsable de una empresa (responsables_flota), opcionalmente
 *   limitado a un centro de costo.
 * - cliente: particular con usuario propio (usuarios.cliente_id).
 * Todo pasa por alcance(user) → qué vehículos puede ver.
 */
const crypto = require('crypto');
const db = require('../../db/knex');
const { forbidden, notFound, badRequest } = require('../../utils/errors');
const { parseJson } = require('../../utils/db-utils');
const { hoyISO } = require('../../utils/fechas');
const config = require('../configuracion/configuracion.service');
const vehiculos = require('../vehiculos/vehiculos.service');
const mantenimiento = require('../mantenimiento/mantenimiento.service');
const turnos = require('../turnos/turnos.service');
const archivos = require('../archivos/archivos.service');

const PORTAL_DEFECTO = { activo: true, seguimiento: true, turnos_online: true, carga_lecturas: true, dias_anticipacion_turno: 30 };

async function ajustes() {
  return { ...PORTAL_DEFECTO, ...(await config.obtener('portal', {})) };
}

async function guardarAjustes(d) {
  await config.guardar('portal', { ...(await ajustes()), ...d });
  return ajustes();
}

/** Clientes y centros de costo que el usuario puede ver */
async function alcance(user) {
  if (user.rol === 'cliente') {
    if (!user.cliente_id) throw forbidden('Tu usuario no está vinculado a un cliente. Consultá con el taller.');
    return { clientes: [{ cliente_id: user.cliente_id, centro_costo_id: null }] };
  }
  if (user.rol === 'flota') {
    const resp = await db('responsables_flota').where({ usuario_id: user.id }).select('cliente_id', 'centro_costo_id', 'limite_aprobacion');
    if (!resp.length) throw forbidden('Tu usuario no tiene empresas asignadas. Consultá con el taller.');
    return { clientes: resp };
  }
  throw forbidden();
}

/** Filtro de vehículos según el alcance (sobre un query con alias "v") */
function filtrarVehiculos(q, al) {
  return q.where((w) => {
    for (const c of al.clientes) {
      w.orWhere((x) => {
        x.where('v.cliente_id', c.cliente_id);
        if (c.centro_costo_id) x.where('v.centro_costo_id', c.centro_costo_id);
      });
    }
  });
}

async function verificarVehiculo(user, vehiculoId) {
  const al = await alcance(user);
  const v = await filtrarVehiculos(db('vehiculos as v').where('v.id', vehiculoId), al).first('v.id');
  if (!v) throw notFound('Vehículo no encontrado');
  return al;
}

async function resumen(user) {
  const al = await alcance(user);
  const ids = al.clientes.map((c) => c.cliente_id);
  const [clientes, aj, vehs] = await Promise.all([
    db('clientes as c')
      .leftJoin('responsables_flota as rf', (j) => j.on('rf.cliente_id', 'c.id').andOn('rf.usuario_id', db.raw('?', [user.id])))
      .leftJoin('centros_costo as cc', 'cc.id', 'rf.centro_costo_id')
      .whereIn('c.id', ids)
      .select('c.id as cliente_id', 'c.nombre as empresa', 'c.tipo', 'cc.nombre as centro_costo', 'rf.limite_aprobacion'),
    ajustes(),
    listarVehiculos(user),
  ]);
  const alertasDocs = vehs.reduce((s, v) => s + v.docs_vencidos + v.docs_proximos, 0);
  const alertasMant = vehs.reduce((s, v) => s + v.mant_vencidos + v.mant_proximos, 0);
  const pendientes = await db('presupuestos as p')
    .join('vehiculos as v', 'v.id', 'p.vehiculo_id')
    .where('p.estado', 'enviado')
    .modify((q) => filtrarVehiculos(q, al))
    .count({ n: 'p.id' })
    .first();
  return {
    rol: user.rol,
    empresas: clientes,
    portal: { turnos_online: aj.turnos_online, carga_lecturas: aj.carga_lecturas },
    contadores: {
      vehiculos: vehs.length,
      en_taller: vehs.filter((v) => v.orden_abierta).length,
      presupuestos_pendientes: Number(pendientes?.n || 0),
      alertas_documentacion: alertasDocs,
      alertas_mantenimiento: alertasMant,
    },
  };
}

async function listarVehiculos(user) {
  const al = await alcance(user);
  await mantenimiento.asegurarActualizado();
  const hoy = hoyISO();
  const rows = await filtrarVehiculos(
    db('vehiculos as v')
      .join('familias_vehiculo as f', 'f.id', 'v.familia_id')
      .leftJoin('centros_costo as cc', 'cc.id', 'v.centro_costo_id')
      .where('v.activo', true),
    al
  )
    .select('v.id', 'v.familia_id', 'v.dominio', 'v.marca', 'v.modelo', 'v.anio', 'v.km_actual', 'v.horas_actual', 'v.fecha_ultima_lectura', 'f.codigo as familia', 'f.nombre as familia_nombre', 'f.usa_km', 'f.usa_horas', 'cc.nombre as centro_costo')
    .orderBy(['v.dominio', 'v.marca']);
  const ids = rows.map((v) => v.id);
  if (!ids.length) return [];
  const [abiertas, mant, docs] = await Promise.all([
    db('ordenes as o')
      .join('estados_orden as e', 'e.id', 'o.estado_id')
      .whereIn('o.vehiculo_id', ids)
      .where('e.es_final', false)
      .orderBy('o.fecha_ingreso', 'desc')
      .select('o.id', 'o.numero', 'o.vehiculo_id', 'o.token_seguimiento', 'o.fecha_ingreso', 'o.fecha_prometida', 'e.nombre as estado', 'e.color as estado_color', 'e.codigo as estado_codigo'),
    db('vehiculo_mantenimiento').whereIn('vehiculo_id', ids).whereIn('estado', ['vencido', 'proximo']).groupBy('vehiculo_id', 'estado').select('vehiculo_id', 'estado').count({ n: 'id' }),
    db('vehiculo_documentos as d')
      .join('tipos_documentacion as t', 't.id', 'd.tipo_documentacion_id')
      .whereIn('d.vehiculo_id', ids)
      .whereNotNull('d.fecha_vencimiento')
      .whereRaw(
        'd.id = (SELECT d2.id FROM vehiculo_documentos d2 WHERE d2.vehiculo_id = d.vehiculo_id AND d2.tipo_documentacion_id = d.tipo_documentacion_id ORDER BY d2.fecha_vencimiento DESC, d2.id DESC LIMIT 1)'
      )
      .whereRaw('d.fecha_vencimiento <= DATE_ADD(?, INTERVAL t.dias_aviso DAY)', [hoy])
      .select('d.vehiculo_id', 'd.fecha_vencimiento'),
  ]);
  const n = (vid, est) => Number(mant.find((m) => m.vehiculo_id === vid && m.estado === est)?.n || 0);
  return rows.map((v) => {
    const o = abiertas.find((x) => x.vehiculo_id === v.id);
    const d = docs.filter((x) => x.vehiculo_id === v.id);
    return {
      ...v,
      orden_abierta: o ? { id: o.id, numero: o.numero, estado: o.estado, estado_color: o.estado_color, estado_codigo: o.estado_codigo, token: o.token_seguimiento, fecha_ingreso: o.fecha_ingreso, fecha_prometida: o.fecha_prometida } : null,
      mant_vencidos: n(v.id, 'vencido'),
      mant_proximos: n(v.id, 'proximo'),
      docs_vencidos: d.filter((x) => x.fecha_vencimiento < hoy).length,
      docs_proximos: d.filter((x) => x.fecha_vencimiento >= hoy).length,
    };
  });
}

async function vehiculo(user, id) {
  await verificarVehiculo(user, id);
  const v = await vehiculos.obtener(id);
  const [mant, proxTurnos] = await Promise.all([
    mantenimiento.delVehiculo(id),
    db('turnos as t')
      .leftJoin('servicios_catalogo as s', 's.id', 't.servicio_id')
      .where('t.vehiculo_id', id)
      .whereIn('t.estado', ['pendiente', 'confirmado'])
      .where('t.inicio', '>=', new Date())
      .orderBy('t.inicio')
      .select('t.id', 't.inicio', 't.fin', 't.estado', 't.origen', 't.notas', 's.nombre as servicio'),
  ]);
  const tokens = await db('ordenes').whereIn('id', v.ordenes.map((o) => o.id)).select('id', 'token_seguimiento');
  return {
    id: v.id,
    dominio: v.dominio,
    marca: v.marca,
    modelo: v.modelo,
    version: v.version,
    anio: v.anio,
    familia: v.familia,
    familia_nombre: v.familia_nombre,
    usa_km: v.usa_km,
    usa_horas: v.usa_horas,
    km_actual: v.km_actual,
    horas_actual: v.horas_actual,
    fecha_ultima_lectura: v.fecha_ultima_lectura,
    centro_costo: v.centro_costo,
    documentos: v.documentos.map((d) => ({ id: d.id, tipo: d.tipo, numero: d.numero, entidad: d.entidad, fecha_vencimiento: d.fecha_vencimiento, estado: d.estado })),
    lecturas: v.lecturas.map((l) => ({ id: l.id, fecha: l.fecha, km: l.km, horas: l.horas, origen: l.origen })),
    ordenes: v.ordenes.map((o) => ({ ...o, token: tokens.find((t) => t.id === o.id)?.token_seguimiento })),
    mantenimiento: mant.tareas.map((t) => ({
      id: t.id,
      descripcion: t.descripcion,
      plan: t.plan,
      estado: t.estado,
      proximo_km: t.proximo_km,
      proximas_horas: t.proximas_horas,
      proxima_fecha: t.proxima_fecha,
      ultima_fecha: t.ultima_fecha,
      restante: t.restante,
    })),
    turnos: proxTurnos,
  };
}

async function cargarLectura(user, id, datos) {
  if (!(await ajustes()).carga_lecturas) throw forbidden('La carga de km/horas desde el portal está desactivada');
  await verificarVehiculo(user, id);
  await vehiculos.registrarLectura(id, { km: datos.km, horas: datos.horas, origen: user.rol === 'flota' ? 'flota' : 'portal' }, user);
  return vehiculo(user, id);
}

/** Vencimientos de documentación y de mantenimiento de todos sus vehículos */
async function vencimientos(user) {
  const vehs = await listarVehiculos(user);
  const ids = vehs.map((v) => v.id);
  if (!ids.length) return { documentos: [], mantenimiento: [] };
  const hoy = hoyISO();
  const [docs, mant] = await Promise.all([
    db('vehiculo_documentos as d')
      .join('tipos_documentacion as t', 't.id', 'd.tipo_documentacion_id')
      .join('vehiculos as v', 'v.id', 'd.vehiculo_id')
      .whereIn('d.vehiculo_id', ids)
      .whereNotNull('d.fecha_vencimiento')
      .whereRaw(
        'd.id = (SELECT d2.id FROM vehiculo_documentos d2 WHERE d2.vehiculo_id = d.vehiculo_id AND d2.tipo_documentacion_id = d.tipo_documentacion_id ORDER BY d2.fecha_vencimiento DESC, d2.id DESC LIMIT 1)'
      )
      .whereRaw('d.fecha_vencimiento <= DATE_ADD(?, INTERVAL GREATEST(t.dias_aviso, 60) DAY)', [hoy])
      .orderBy('d.fecha_vencimiento')
      .select('d.id', 'd.vehiculo_id', 'v.dominio', 'v.marca', 'v.modelo', 't.nombre as tipo', 'd.fecha_vencimiento', 't.dias_aviso'),
    db('vehiculo_mantenimiento as vm')
      .join('plan_tareas as t', 't.id', 'vm.plan_tarea_id')
      .join('vehiculos as v', 'v.id', 'vm.vehiculo_id')
      .whereIn('vm.vehiculo_id', ids)
      .whereIn('vm.estado', ['vencido', 'proximo'])
      .orderByRaw("FIELD(vm.estado, 'vencido', 'proximo')")
      .select('vm.id', 'vm.vehiculo_id', 'v.dominio', 'v.marca', 'v.modelo', 'v.km_actual', 'v.horas_actual', 't.descripcion', 'vm.estado', 'vm.proximo_km', 'vm.proximas_horas', 'vm.proxima_fecha'),
  ]);
  const dias = (f) => Math.round((new Date(`${f}T12:00:00Z`) - new Date(`${hoy}T12:00:00Z`)) / 86400000);
  return {
    documentos: docs.map((d) => {
      const n = dias(d.fecha_vencimiento);
      return { ...d, dias: n, estado: n < 0 ? 'vencido' : n <= d.dias_aviso ? 'proximo' : 'vigente' };
    }),
    mantenimiento: mant,
  };
}

// ---------------------------------------------------------------- turnos online
async function misTurnos(user) {
  const vehs = await listarVehiculos(user);
  if (!vehs.length) return [];
  return db('turnos as t')
    .join('vehiculos as v', 'v.id', 't.vehiculo_id')
    .leftJoin('servicios_catalogo as s', 's.id', 't.servicio_id')
    .whereIn('t.vehiculo_id', vehs.map((v) => v.id))
    .where('t.inicio', '>=', new Date(Date.now() - 30 * 86400000))
    .orderBy('t.inicio', 'desc')
    .limit(100)
    .select('t.id', 't.inicio', 't.fin', 't.estado', 't.origen', 't.notas', 'v.id as vehiculo_id', 'v.dominio', 'v.marca', 'v.modelo', 's.nombre as servicio');
}

async function verificarTurnosOnline() {
  const aj = await ajustes();
  if (!aj.turnos_online) throw forbidden('Los turnos online están desactivados. Pedí tu turno por teléfono o WhatsApp.');
  return aj;
}

async function duracionServicio(servicioId) {
  if (!servicioId) return null;
  const s = await db('servicios_catalogo').where({ id: servicioId, activo: true }).first('horas_estandar');
  if (!s) throw badRequest('Servicio inexistente');
  return Math.max(15, Math.round(Number(s.horas_estandar) * 60));
}

async function turnosDisponibles(user, { vehiculo_id, fecha, servicio_id }) {
  const aj = await verificarTurnosOnline();
  await verificarVehiculo(user, vehiculo_id);
  const hoy = hoyISO();
  const maxFecha = new Date(`${hoy}T12:00:00Z`);
  maxFecha.setUTCDate(maxFecha.getUTCDate() + aj.dias_anticipacion_turno);
  if (fecha < hoy || fecha > maxFecha.toISOString().slice(0, 10)) return [];
  const v = await db('vehiculos as v').join('familias_vehiculo as f', 'f.id', 'v.familia_id').where('v.id', vehiculo_id).first('f.codigo');
  const libres = await turnos.disponibles({ fecha, duracion_min: await duracionServicio(servicio_id), familia: v.codigo });
  // Al cliente no le importa el box: un horario por hora de inicio
  const vistos = new Set();
  return libres.filter((l) => !vistos.has(l.inicio) && vistos.add(l.inicio)).map((l) => ({ inicio: l.inicio, fin: l.fin }));
}

async function pedirTurno(user, { vehiculo_id, servicio_id, inicio, notas }) {
  await verificarTurnosOnline();
  await verificarVehiculo(user, vehiculo_id);
  const fecha = new Date(new Date(inicio).getTime() - 3 * 3600000).toISOString().slice(0, 10);
  const v = await db('vehiculos as v').join('familias_vehiculo as f', 'f.id', 'v.familia_id').where('v.id', vehiculo_id).first('f.codigo');
  const libres = await turnos.disponibles({ fecha, duracion_min: await duracionServicio(servicio_id), familia: v.codigo });
  const hueco = libres.find((l) => +new Date(l.inicio) === +new Date(inicio));
  if (!hueco) throw badRequest('Ese horario ya no está disponible. Elegí otro.');
  const yaTiene = await db('turnos').where({ vehiculo_id }).whereIn('estado', ['pendiente', 'confirmado']).where('inicio', '>=', new Date()).first('id');
  if (yaTiene) throw badRequest('Este vehículo ya tiene un turno pedido. Cancelalo si querés cambiarlo.');
  return turnos.crear({
    vehiculo_id,
    servicio_id: servicio_id || null,
    box_id: hueco.box_id,
    inicio: hueco.inicio,
    fin: hueco.fin,
    estado: 'pendiente',
    origen: 'portal',
    notas: [notas, `Pedido online por ${user.nombre}`].filter(Boolean).join('\n'),
  });
}

async function cancelarTurno(user, id) {
  const t = await db('turnos').where({ id }).first();
  if (!t || !t.vehiculo_id) throw notFound('Turno no encontrado');
  await verificarVehiculo(user, t.vehiculo_id);
  if (!['pendiente', 'confirmado'].includes(t.estado)) throw badRequest('Este turno ya no se puede cancelar');
  if (new Date(t.inicio) < new Date()) throw badRequest('El turno ya pasó');
  await db('turnos').where({ id }).update({ estado: 'cancelado', notas: [t.notas, `Cancelado online por ${user.nombre}`].filter(Boolean).join('\n') });
}

// ---------------------------------------------------------------- presupuestos del cliente particular
async function presupuestosCliente(user) {
  const al = await alcance(user);
  return db('presupuestos as p')
    .join('vehiculos as v', 'v.id', 'p.vehiculo_id')
    .whereIn('p.estado', ['enviado', 'aprobado', 'aprobado_parcial', 'rechazado', 'vencido'])
    .modify((q) => filtrarVehiculos(q, al))
    .orderBy('p.id', 'desc')
    .limit(100)
    .select('p.id', 'p.numero', 'p.version', 'p.estado', 'p.total', 'p.created_at as fecha', 'p.fecha_vencimiento', 'p.token', 'v.dominio', 'v.marca', 'v.modelo');
}

// ---------------------------------------------------------------- seguimiento público de órdenes
async function seguimiento(token) {
  if (!(await ajustes()).seguimiento) throw notFound('El seguimiento online no está disponible');
  const o = await db('ordenes as o')
    .join('estados_orden as e', 'e.id', 'o.estado_id')
    .join('vehiculos as v', 'v.id', 'o.vehiculo_id')
    .join('clientes as c', 'c.id', 'o.cliente_id')
    .where('o.token_seguimiento', token)
    .first(
      'o.id',
      'o.numero',
      'o.tipo',
      'o.fecha_ingreso',
      'o.fecha_prometida',
      'o.fecha_entrega',
      'o.problema_reportado',
      'o.recomendaciones',
      'o.subtotal',
      'o.iva',
      'o.total',
      'e.codigo as estado_codigo',
      'e.nombre as estado',
      'e.color as estado_color',
      'e.es_final',
      'v.dominio',
      'v.marca',
      'v.modelo',
      'c.nombre as cliente'
    );
  if (!o) throw notFound('No encontramos esa orden. Revisá el link.');
  const [historial, estados, presupuestos, fotosOrden, recepcion] = await Promise.all([
    db('orden_historial as h').join('estados_orden as e', 'e.id', 'h.estado_id').where('h.orden_id', o.id).orderBy('h.id').select('e.nombre as estado', 'e.codigo', 'h.created_at as fecha'),
    db('estados_orden').where({ activo: true }).orderBy('orden').select('codigo', 'nombre', 'es_final'),
    db('presupuestos').where({ orden_id: o.id }).whereNot('estado', 'borrador').orderBy('id').select('numero', 'version', 'estado', 'total', 'token'),
    archivos.listar('ordenes', o.id, 'foto'),
    db('recepciones').where({ orden_id: o.id }).first('id'),
  ]);
  const fotosRecepcion = recepcion ? await archivos.listar('recepciones', recepcion.id, 'foto') : [];
  // Línea de tiempo simplificada: estados del sistema que no son "cancelado"
  const pasos = estados.filter((e) => e.codigo !== 'cancelado' && (!e.es_final || e.codigo === 'entregado'));
  return {
    orden: {
      numero: o.numero,
      tipo: o.tipo,
      fecha_ingreso: o.fecha_ingreso,
      fecha_prometida: o.fecha_prometida,
      fecha_entrega: o.fecha_entrega,
      problema_reportado: o.problema_reportado,
      recomendaciones: o.estado_codigo === 'entregado' || o.estado_codigo === 'listo' ? o.recomendaciones : null,
      estado: o.estado,
      estado_codigo: o.estado_codigo,
      estado_color: o.estado_color,
      total: Number(o.total) ? Number(o.total) : null,
      vehiculo: `${o.marca} ${o.modelo}`,
      dominio: o.dominio,
      cliente: o.cliente.split(' ')[0],
    },
    pasos: pasos.map((p) => ({ codigo: p.codigo, nombre: p.nombre, fecha: historial.filter((h) => h.codigo === p.codigo).at(-1)?.fecha || null })),
    historial,
    presupuestos: presupuestos.map((p) => ({ ...p, total: Number(p.total) })),
    fotos: [...fotosRecepcion.map((f) => ({ id: f.id, origen: 'recepcion' })), ...fotosOrden.map((f) => ({ id: f.id, origen: 'trabajo' }))],
  };
}

async function fotoSeguimiento(token, archivoId) {
  if (!(await ajustes()).seguimiento) throw notFound();
  const o = await db('ordenes').where('token_seguimiento', token).first('id');
  if (!o) throw notFound();
  const a = await archivos.obtener(archivoId);
  const rec = await db('recepciones').where({ orden_id: o.id }).first('id');
  const propia = a.categoria === 'foto' && ((a.entidad === 'ordenes' && a.entidad_id === o.id) || (rec && a.entidad === 'recepciones' && a.entidad_id === rec.id));
  if (!propia) throw notFound();
  return a;
}

/** Genera el token de seguimiento si una orden vieja no lo tiene */
async function asegurarToken(ordenId) {
  const o = await db('ordenes').where({ id: ordenId }).first('token_seguimiento');
  if (!o) throw notFound('Orden no encontrada');
  if (o.token_seguimiento) return o.token_seguimiento;
  const t = crypto.randomBytes(24).toString('hex');
  await db('ordenes').where({ id: ordenId }).update({ token_seguimiento: t });
  return t;
}

module.exports = {
  ajustes,
  guardarAjustes,
  alcance,
  resumen,
  listarVehiculos,
  vehiculo,
  cargarLectura,
  vencimientos,
  misTurnos,
  turnosDisponibles,
  pedirTurno,
  cancelarTurno,
  presupuestosCliente,
  seguimiento,
  fotoSeguimiento,
  asegurarToken,
  parseJson,
};
