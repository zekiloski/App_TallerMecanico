/**
 * Mantenimiento preventivo y vencimientos de documentación.
 *
 * Cada vehículo tiene las tareas de los planes que le corresponden
 * (automáticos por familia/marca/modelo + los asignados a mano). Para cada
 * tarea se guarda el último service y se calcula el próximo por km, horas
 * o fecha: el que ocurra primero.
 */
const db = require('../../db/knex');
const { likeEscape } = require('../../utils/db-utils');
const { notFound, badRequest } = require('../../utils/errors');
const { hoyISO, sumarDias } = require('../../utils/fechas');

// ================================================================ cálculo
function sumarMeses(iso, meses) {
  const d = new Date(`${iso}T12:00:00Z`);
  const dia = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + Number(meses));
  const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(dia, ultimo));
  return d.toISOString().slice(0, 10);
}

const diasEntre = (desde, hasta) => Math.round((new Date(`${hasta}T12:00:00Z`) - new Date(`${desde}T12:00:00Z`)) / 86400000);

/**
 * Próximo vencimiento y estado de una tarea para un vehículo.
 * Sin último service registrado: por km/horas se toma el próximo múltiplo
 * (ej.: cada 10.000 con 53.000 km → 60.000) y esa estimación queda fija
 * (si no, se correría con cada lectura y nunca vencería). Por fecha no se
 * puede estimar.
 */
function calcular(tarea, reg, v, hoy = hoyISO()) {
  const kmAct = v.km_actual != null ? Number(v.km_actual) : null;
  const hsAct = v.horas_actual != null ? Number(v.horas_actual) : null;
  const ultKm = reg?.ultimo_km != null ? Number(reg.ultimo_km) : null;
  const ultHs = reg?.ultimas_horas != null ? Number(reg.ultimas_horas) : null;
  const ultFecha = reg?.ultima_fecha || null;

  let proximo_km = null;
  if (tarea.cada_km) {
    if (ultKm != null) proximo_km = ultKm + Number(tarea.cada_km);
    else if (reg?.proximo_km != null) proximo_km = Number(reg.proximo_km);
    else if (kmAct != null) proximo_km = (Math.floor(kmAct / tarea.cada_km) + 1) * tarea.cada_km;
  }
  let proximas_horas = null;
  if (tarea.cada_horas) {
    if (ultHs != null) proximas_horas = ultHs + Number(tarea.cada_horas);
    else if (reg?.proximas_horas != null) proximas_horas = Number(reg.proximas_horas);
    else if (hsAct != null) proximas_horas = (Math.floor(hsAct / tarea.cada_horas) + 1) * tarea.cada_horas;
  }
  const proxima_fecha = tarea.cada_meses && ultFecha ? sumarMeses(String(ultFecha).slice(0, 10), tarea.cada_meses) : null;

  let estado = 'ok';
  const vencido =
    (proximo_km != null && kmAct != null && kmAct >= proximo_km) ||
    (proximas_horas != null && hsAct != null && hsAct >= proximas_horas) ||
    (proxima_fecha != null && hoy >= proxima_fecha);
  const proximo =
    (proximo_km != null && kmAct != null && kmAct >= proximo_km - Number(tarea.aviso_km || 0)) ||
    (proximas_horas != null && hsAct != null && hsAct >= proximas_horas - Number(tarea.aviso_horas || 0)) ||
    (proxima_fecha != null && hoy >= sumarDias(proxima_fecha, -Number(tarea.aviso_dias || 0)));
  if (vencido) estado = 'vencido';
  else if (proximo) estado = 'proximo';
  else if (proximo_km == null && proximas_horas == null && proxima_fecha == null) estado = 'sin_datos';

  return { proximo_km, proximas_horas, proxima_fecha, estado };
}

/** Restante para el próximo (para mostrar "faltan 1.200 km" / "vencido hace 10 días") */
function restante(fila, v, hoy = hoyISO()) {
  return {
    km: fila.proximo_km != null && v.km_actual != null ? Number(fila.proximo_km) - Number(v.km_actual) : null,
    horas: fila.proximas_horas != null && v.horas_actual != null ? Math.round((Number(fila.proximas_horas) - Number(v.horas_actual)) * 10) / 10 : null,
    dias: fila.proxima_fecha ? diasEntre(hoy, String(fila.proxima_fecha).slice(0, 10)) : null,
  };
}

/** ¿Qué planes le corresponden a un vehículo? */
function planesDe(v, planes, asignados) {
  const igual = (a, b) => !a || String(a).trim().toLowerCase() === String(b || '').trim().toLowerCase();
  const manuales = new Set(asignados.filter((a) => a.vehiculo_id === v.id).map((a) => a.plan_id));
  return planes.filter((p) => manuales.has(p.id) || (p.automatico && p.familia_id === v.familia_id && igual(p.marca, v.marca) && igual(p.modelo, v.modelo)));
}

let ultimoRecalculoTotal = 0;

/**
 * Recalcula el estado de las tareas (de un vehículo o de todos).
 * Borra las filas de tareas que ya no le corresponden.
 */
async function recalcular({ vehiculoId } = {}, trx = db) {
  const vq = trx('vehiculos').where('activo', true).select('id', 'familia_id', 'marca', 'modelo', 'km_actual', 'horas_actual');
  if (vehiculoId) vq.where('id', vehiculoId);
  const [vehiculos, planes] = await Promise.all([vq, trx('planes_mantenimiento').where('activo', true)]);
  const filtro = (q) => (vehiculoId ? q.where('vehiculo_id', vehiculoId) : q);
  const [tareas, asignados, registros] = await Promise.all([
    planes.length ? trx('plan_tareas').whereIn('plan_id', planes.map((p) => p.id)) : [],
    filtro(trx('vehiculo_planes')),
    filtro(trx('vehiculo_mantenimiento')),
  ]);
  const regPor = new Map(registros.map((r) => [`${r.vehiculo_id}-${r.plan_tarea_id}`, r]));
  const tareasPor = new Map();
  for (const t of tareas) {
    if (!tareasPor.has(t.plan_id)) tareasPor.set(t.plan_id, []);
    tareasPor.get(t.plan_id).push(t);
  }

  const hoy = hoyISO();
  const filas = [];
  const vigentes = new Set();
  for (const v of vehiculos) {
    for (const p of planesDe(v, planes, asignados)) {
      for (const t of tareasPor.get(p.id) || []) {
        const clave = `${v.id}-${t.id}`;
        vigentes.add(clave);
        const reg = regPor.get(clave);
        const c = calcular(t, reg, v, hoy);
        if (reg && reg.estado === c.estado && Number(reg.proximo_km ?? -1) === Number(c.proximo_km ?? -1) && Number(reg.proximas_horas ?? -1) === Number(c.proximas_horas ?? -1) && (reg.proxima_fecha || null) === c.proxima_fecha) continue;
        filas.push({ vehiculo_id: v.id, plan_tarea_id: t.id, ...c });
      }
    }
  }
  for (let i = 0; i < filas.length; i += 300) {
    await trx('vehiculo_mantenimiento').insert(filas.slice(i, i + 300)).onConflict(['vehiculo_id', 'plan_tarea_id']).merge(['proximo_km', 'proximas_horas', 'proxima_fecha', 'estado']);
  }
  const sobran = registros.filter((r) => !vigentes.has(`${r.vehiculo_id}-${r.plan_tarea_id}`) && vehiculos.some((v) => v.id === r.vehiculo_id)).map((r) => r.id);
  if (sobran.length) await trx('vehiculo_mantenimiento').whereIn('id', sobran).del();
  if (!vehiculoId) ultimoRecalculoTotal = Date.now();
  return filas.length;
}

/** Los vencimientos por fecha cambian solos con los días: se recalcula todo cada 30 minutos como mucho */
async function asegurarActualizado() {
  if (Date.now() - ultimoRecalculoTotal > 30 * 60 * 1000) await recalcular();
}
const invalidar = () => {
  ultimoRecalculoTotal = 0;
};

// ================================================================ registro de services
/** Marca tareas como hechas (desde una orden o carga manual) */
async function registrarRealizado(vehiculoId, { tarea_ids, km, horas, fecha, orden_id }, trx = db) {
  const v = await trx('vehiculos').where({ id: vehiculoId }).first('id', 'km_actual', 'horas_actual');
  if (!v) throw notFound('Vehículo no encontrado');
  if (!tarea_ids?.length) throw badRequest('Elegí al menos una tarea');
  const filas = tarea_ids.map((id) => ({
    vehiculo_id: vehiculoId,
    plan_tarea_id: id,
    ultimo_km: km ?? v.km_actual ?? null,
    ultimas_horas: horas ?? v.horas_actual ?? null,
    ultima_fecha: fecha || hoyISO(),
    ultima_orden_id: orden_id ?? null,
  }));
  await trx('vehiculo_mantenimiento').insert(filas).onConflict(['vehiculo_id', 'plan_tarea_id']).merge(['ultimo_km', 'ultimas_horas', 'ultima_fecha', 'ultima_orden_id']);
  await recalcular({ vehiculoId }, trx);
}

/**
 * Al entregar una orden: las tareas cuyo servicio del catálogo se hizo en la
 * orden quedan registradas con los km/horas de la orden.
 */
async function realizarPorOrden(trx, ordenId) {
  const o = await trx('ordenes').where({ id: ordenId }).first('id', 'vehiculo_id', 'km_egreso', 'km_ingreso', 'horas_egreso', 'horas_ingreso');
  const servicios = await trx('orden_items').where({ orden_id: ordenId }).whereNotNull('servicio_id').pluck('servicio_id');
  if (!o || !servicios.length) return [];
  await recalcular({ vehiculoId: o.vehiculo_id }, trx);
  const tareas = await trx('vehiculo_mantenimiento as vm')
    .join('plan_tareas as t', 't.id', 'vm.plan_tarea_id')
    .where('vm.vehiculo_id', o.vehiculo_id)
    .whereIn('t.servicio_id', servicios)
    .pluck('t.id');
  if (tareas.length) {
    await registrarRealizado(
      o.vehiculo_id,
      { tarea_ids: tareas, km: o.km_egreso ?? o.km_ingreso, horas: o.horas_egreso ?? o.horas_ingreso, orden_id: ordenId },
      trx
    );
  }
  return tareas;
}

// ================================================================ consultas por vehículo
async function delVehiculo(vehiculoId) {
  const v = await db('vehiculos').where({ id: vehiculoId }).first('id', 'familia_id', 'marca', 'modelo', 'km_actual', 'horas_actual', 'activo');
  if (!v) throw notFound('Vehículo no encontrado');
  await recalcular({ vehiculoId });
  const [tareas, asignados, disponibles] = await Promise.all([
    db('vehiculo_mantenimiento as vm')
      .join('plan_tareas as t', 't.id', 'vm.plan_tarea_id')
      .join('planes_mantenimiento as p', 'p.id', 't.plan_id')
      .leftJoin('ordenes as o', 'o.id', 'vm.ultima_orden_id')
      .where('vm.vehiculo_id', vehiculoId)
      .orderByRaw("FIELD(vm.estado, 'vencido', 'proximo', 'sin_datos', 'ok')")
      .orderBy(['p.nombre', 't.orden'])
      .select(
        'vm.*',
        't.descripcion',
        't.cada_km',
        't.cada_horas',
        't.cada_meses',
        't.servicio_id',
        'p.id as plan_id',
        'p.nombre as plan',
        'o.numero as ultima_orden_numero'
      ),
    db('vehiculo_planes as vp').join('planes_mantenimiento as p', 'p.id', 'vp.plan_id').where('vp.vehiculo_id', vehiculoId).select('p.id', 'p.nombre'),
    db('planes_mantenimiento').where({ activo: true, familia_id: v.familia_id }).select('id', 'nombre', 'automatico'),
  ]);
  const hoy = hoyISO();
  return {
    km_actual: v.km_actual,
    horas_actual: v.horas_actual,
    tareas: tareas.map((t) => ({ ...t, restante: restante(t, v, hoy) })),
    planes_asignados: asignados,
    planes_disponibles: disponibles.filter((p) => !p.automatico && !asignados.some((a) => a.id === p.id)),
  };
}

async function asignarPlan(vehiculoId, planId) {
  const p = await db('planes_mantenimiento').where({ id: planId }).first('id');
  if (!p) throw notFound('Plan no encontrado');
  await db('vehiculo_planes').insert({ vehiculo_id: vehiculoId, plan_id: planId }).onConflict(['vehiculo_id', 'plan_id']).ignore();
  await recalcular({ vehiculoId });
}

async function quitarPlan(vehiculoId, planId) {
  await db('vehiculo_planes').where({ vehiculo_id: vehiculoId, plan_id: planId }).del();
  await recalcular({ vehiculoId });
}

// ================================================================ listados globales
const ESTADOS_ALERTA = { vencido: ['vencido'], proximo: ['proximo'], alertas: ['vencido', 'proximo'], sin_datos: ['sin_datos'] };

/** Vehículos con tareas vencidas/próximas (una fila por vehículo con sus tareas) */
async function vencimientos({ estado = 'alertas', familia, cliente_id, q, page = 1, pageSize = 20 }) {
  await asegurarActualizado();
  const estados = ESTADOS_ALERTA[estado] || ESTADOS_ALERTA.alertas;
  const base = db('vehiculo_mantenimiento as vm')
    .join('vehiculos as v', 'v.id', 'vm.vehiculo_id')
    .join('clientes as c', 'c.id', 'v.cliente_id')
    .join('familias_vehiculo as f', 'f.id', 'v.familia_id')
    .where('v.activo', true)
    .whereIn('vm.estado', estados);
  if (familia) base.where('f.codigo', familia);
  if (cliente_id) base.where('v.cliente_id', cliente_id);
  if (q) {
    const like = `%${likeEscape(q)}%`;
    base.where((w) => w.where('v.dominio', 'like', like).orWhere('c.nombre', 'like', like).orWhere('v.marca', 'like', like).orWhere('v.modelo', 'like', like));
  }
  page = Math.max(1, Number(page) || 1);
  pageSize = Math.min(100, Math.max(1, Number(pageSize) || 20));
  const [{ total }] = await base.clone().countDistinct({ total: 'v.id' });
  const vehiculos = await base
    .clone()
    .groupBy('v.id', 'v.dominio', 'v.marca', 'v.modelo', 'v.km_actual', 'v.horas_actual', 'c.id', 'c.nombre', 'c.telefono', 'c.whatsapp', 'c.email', 'c.tipo', 'f.codigo', 'f.nombre')
    .select(
      'v.id',
      'v.dominio',
      'v.marca',
      'v.modelo',
      'v.km_actual',
      'v.horas_actual',
      'c.id as cliente_id',
      'c.nombre as cliente',
      'c.tipo as cliente_tipo',
      'c.telefono',
      'c.whatsapp',
      'c.email',
      'f.codigo as familia',
      'f.nombre as familia_nombre',
      db.raw("SUM(vm.estado = 'vencido') as vencidas"),
      db.raw("SUM(vm.estado = 'proximo') as proximas")
    )
    .orderBy([{ column: 'vencidas', order: 'desc' }, { column: 'proximas', order: 'desc' }, { column: 'v.dominio' }])
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const ids = vehiculos.map((v) => v.id);
  const [tareas, avisos] = ids.length
    ? await Promise.all([
        db('vehiculo_mantenimiento as vm')
          .join('plan_tareas as t', 't.id', 'vm.plan_tarea_id')
          .whereIn('vm.vehiculo_id', ids)
          .whereIn('vm.estado', estados)
          .orderByRaw("FIELD(vm.estado, 'vencido', 'proximo', 'sin_datos')")
          .select('vm.vehiculo_id', 'vm.estado', 'vm.proximo_km', 'vm.proximas_horas', 'vm.proxima_fecha', 'vm.ultima_fecha', 't.id as tarea_id', 't.descripcion'),
        ultimosAvisos('mantenimiento', ids),
      ])
    : [[], {}];
  const hoy = hoyISO();
  return {
    data: vehiculos.map((v) => ({
      ...v,
      vencidas: Number(v.vencidas),
      proximas: Number(v.proximas),
      ultimo_aviso: avisos[v.id] || null,
      tareas: tareas.filter((t) => t.vehiculo_id === v.id).map((t) => ({ ...t, restante: restante(t, v, hoy) })),
    })),
    total: Number(total),
    page,
    pageSize,
    pages: Math.max(1, Math.ceil(Number(total) / pageSize)),
  };
}

/** Fecha del último aviso de un tipo, por vehículo */
async function ultimosAvisos(tipo, vehiculoIds) {
  const rows = await db('notificaciones')
    .where({ tipo, entidad: 'vehiculos' })
    .whereIn('entidad_id', vehiculoIds)
    .groupBy('entidad_id')
    .select('entidad_id')
    .max({ ultimo: 'created_at' });
  return Object.fromEntries(rows.map((r) => [r.entidad_id, r.ultimo]));
}

/** Último documento de cada tipo por vehículo (si se renovó, cuenta el más nuevo) */
function documentosVigentes() {
  return db('vehiculo_documentos as d')
    .join('tipos_documentacion as t', 't.id', 'd.tipo_documentacion_id')
    .join('vehiculos as v', 'v.id', 'd.vehiculo_id')
    .join('clientes as c', 'c.id', 'v.cliente_id')
    .join('familias_vehiculo as f', 'f.id', 'v.familia_id')
    .where('v.activo', true)
    .whereNotNull('d.fecha_vencimiento')
    .whereRaw(
      'd.id = (SELECT d2.id FROM vehiculo_documentos d2 WHERE d2.vehiculo_id = d.vehiculo_id AND d2.tipo_documentacion_id = d.tipo_documentacion_id ORDER BY d2.fecha_vencimiento DESC, d2.id DESC LIMIT 1)'
    );
}

function filtroEstadoDoc(q, estado, hoy) {
  if (estado === 'vencido') q.where('d.fecha_vencimiento', '<', hoy);
  else if (estado === 'proximo') q.where('d.fecha_vencimiento', '>=', hoy).whereRaw('d.fecha_vencimiento <= DATE_ADD(?, INTERVAL t.dias_aviso DAY)', [hoy]);
  else q.whereRaw('d.fecha_vencimiento <= DATE_ADD(?, INTERVAL t.dias_aviso DAY)', [hoy]);
  return q;
}

async function documentos({ estado = 'alertas', familia, cliente_id, tipo, q, page = 1, pageSize = 20 }) {
  const hoy = hoyISO();
  const base = filtroEstadoDoc(documentosVigentes(), estado, hoy);
  if (familia) base.where('f.codigo', familia);
  if (cliente_id) base.where('v.cliente_id', cliente_id);
  if (tipo) base.where('t.codigo', tipo);
  if (q) {
    const like = `%${likeEscape(q)}%`;
    base.where((w) => w.where('v.dominio', 'like', like).orWhere('c.nombre', 'like', like));
  }
  page = Math.max(1, Number(page) || 1);
  pageSize = Math.min(100, Math.max(1, Number(pageSize) || 20));
  const [{ total }] = await base.clone().count({ total: '*' });
  const data = await base
    .clone()
    .orderBy('d.fecha_vencimiento')
    .limit(pageSize)
    .offset((page - 1) * pageSize)
    .select(
      'd.id',
      'd.numero',
      'd.entidad',
      'd.fecha_vencimiento',
      't.nombre as tipo',
      't.codigo as tipo_codigo',
      'v.id as vehiculo_id',
      'v.dominio',
      'v.marca',
      'v.modelo',
      'f.codigo as familia',
      'c.id as cliente_id',
      'c.nombre as cliente',
      'c.tipo as cliente_tipo',
      'c.telefono',
      'c.whatsapp',
      'c.email'
    );
  const avisos = data.length ? await ultimosAvisos('documentos', [...new Set(data.map((d) => d.vehiculo_id))]) : {};
  return {
    data: data.map((d) => ({ ...d, dias: diasEntre(hoy, d.fecha_vencimiento), estado: d.fecha_vencimiento < hoy ? 'vencido' : 'proximo', ultimo_aviso: avisos[d.vehiculo_id] || null })),
    total: Number(total),
    page,
    pageSize,
    pages: Math.max(1, Math.ceil(Number(total) / pageSize)),
  };
}

/** Alertas de un vehículo para armar el mensaje de aviso */
async function alertasVehiculo(vehiculoId) {
  await recalcular({ vehiculoId });
  const hoy = hoyISO();
  const v = await db('vehiculos').where({ id: vehiculoId }).first('km_actual', 'horas_actual');
  const [tareas, docs] = await Promise.all([
    db('vehiculo_mantenimiento as vm')
      .join('plan_tareas as t', 't.id', 'vm.plan_tarea_id')
      .where('vm.vehiculo_id', vehiculoId)
      .whereIn('vm.estado', ['vencido', 'proximo'])
      .orderByRaw("FIELD(vm.estado, 'vencido', 'proximo')")
      .select('vm.*', 't.descripcion'),
    filtroEstadoDoc(documentosVigentes(), 'alertas', hoy).where('d.vehiculo_id', vehiculoId).orderBy('d.fecha_vencimiento').select('d.fecha_vencimiento', 't.nombre as tipo'),
  ]);
  return {
    tareas: tareas.map((t) => ({ ...t, restante: restante(t, v, hoy) })),
    documentos: docs.map((d) => ({ ...d, dias: diasEntre(hoy, d.fecha_vencimiento) })),
  };
}

async function resumen() {
  await asegurarActualizado();
  const hoy = hoyISO();
  const [mant, docsVenc, docsProx] = await Promise.all([
    db('vehiculo_mantenimiento as vm')
      .join('vehiculos as v', 'v.id', 'vm.vehiculo_id')
      .where('v.activo', true)
      .whereIn('vm.estado', ['vencido', 'proximo'])
      .groupBy('vm.estado')
      .select('vm.estado')
      .countDistinct({ n: 'vm.vehiculo_id' }),
    filtroEstadoDoc(documentosVigentes(), 'vencido', hoy).count({ n: '*' }).first(),
    filtroEstadoDoc(documentosVigentes(), 'proximo', hoy).count({ n: '*' }).first(),
  ]);
  const m = Object.fromEntries(mant.map((r) => [r.estado, Number(r.n)]));
  return {
    mantenimientoVencido: m.vencido || 0,
    mantenimientoProximo: m.proximo || 0,
    documentosVencidos: Number(docsVenc?.n || 0),
    documentosProximos: Number(docsProx?.n || 0),
  };
}

// ================================================================ planes
async function listarPlanes() {
  const [planes, tareas, asignados] = await Promise.all([
    db('planes_mantenimiento as p').join('familias_vehiculo as f', 'f.id', 'p.familia_id').orderBy(['f.orden', 'p.nombre']).select('p.*', 'f.nombre as familia', 'f.codigo as familia_codigo'),
    db('plan_tareas as t').leftJoin('servicios_catalogo as s', 's.id', 't.servicio_id').orderBy(['t.plan_id', 't.orden']).select('t.*', 's.nombre as servicio'),
    db('vehiculo_planes').groupBy('plan_id').select('plan_id').count({ n: '*' }),
  ]);
  const n = Object.fromEntries(asignados.map((a) => [a.plan_id, Number(a.n)]));
  return planes.map((p) => ({ ...p, tareas: tareas.filter((t) => t.plan_id === p.id), vehiculos_asignados: n[p.id] || 0 }));
}

async function guardarPlan(id, datos) {
  const { tareas, ...plan } = datos;
  for (const t of tareas || []) {
    if (!t.cada_km && !t.cada_horas && !t.cada_meses) throw badRequest(`"${t.descripcion}" necesita al menos un disparador: km, horas o meses`);
  }
  const planId = await db.transaction(async (trx) => {
    let pid = id;
    if (id) {
      const n = await trx('planes_mantenimiento').where({ id }).update(plan);
      if (!n && !(await trx('planes_mantenimiento').where({ id }).first('id'))) throw notFound('Plan no encontrado');
    } else {
      [pid] = await trx('planes_mantenimiento').insert(plan);
    }
    if (tareas) {
      // Se actualizan en el lugar para no perder el último service registrado
      const existentes = await trx('plan_tareas').where({ plan_id: pid }).pluck('id');
      const quedan = tareas.filter((t) => t.id && existentes.includes(t.id)).map((t) => t.id);
      const borrar = existentes.filter((x) => !quedan.includes(x));
      if (borrar.length) await trx('plan_tareas').whereIn('id', borrar).del();
      let orden = 0;
      for (const t of tareas) {
        const fila = {
          descripcion: t.descripcion,
          servicio_id: t.servicio_id ?? null,
          cada_km: t.cada_km ?? null,
          cada_horas: t.cada_horas ?? null,
          cada_meses: t.cada_meses ?? null,
          aviso_km: t.aviso_km ?? 1000,
          aviso_horas: t.aviso_horas ?? 50,
          aviso_dias: t.aviso_dias ?? 30,
          orden: ++orden,
        };
        if (t.id && existentes.includes(t.id)) {
          const antes = await trx('plan_tareas').where({ id: t.id }).first('cada_km', 'cada_horas');
          await trx('plan_tareas').where({ id: t.id }).update(fila);
          // Cambió el intervalo: las estimaciones sin historial se rehacen
          if (Number(antes.cada_km || 0) !== Number(fila.cada_km || 0)) {
            await trx('vehiculo_mantenimiento').where({ plan_tarea_id: t.id }).whereNull('ultimo_km').update({ proximo_km: null });
          }
          if (Number(antes.cada_horas || 0) !== Number(fila.cada_horas || 0)) {
            await trx('vehiculo_mantenimiento').where({ plan_tarea_id: t.id }).whereNull('ultimas_horas').update({ proximas_horas: null });
          }
        }
        else await trx('plan_tareas').insert({ ...fila, plan_id: pid });
      }
    }
    return pid;
  });
  invalidar();
  return (await listarPlanes()).find((p) => p.id === planId);
}

async function eliminarPlan(id) {
  const n = await db('planes_mantenimiento').where({ id }).del();
  if (!n) throw notFound('Plan no encontrado');
  invalidar();
}

module.exports = {
  calcular,
  sumarMeses,
  recalcular,
  asegurarActualizado,
  invalidar,
  registrarRealizado,
  realizarPorOrden,
  delVehiculo,
  asignarPlan,
  quitarPlan,
  vencimientos,
  documentos,
  alertasVehiculo,
  resumen,
  listarPlanes,
  guardarPlan,
  eliminarPlan,
};
