/**
 * Agenda de turnos por box. Controla superposición en el mismo box y que el
 * box admita la familia del vehículo (boxes.familias).
 */
const db = require('../../db/knex');
const { badRequest, notFound, AppError } = require('../../utils/errors');
const { parseJson } = require('../../utils/db-utils');
const config = require('../configuracion/configuracion.service');

const ESTADOS = ['pendiente', 'confirmado', 'cancelado', 'convertido'];
const ACTIVOS = ['pendiente', 'confirmado'];

const AGENDA_DEFECTO = { hora_inicio: '08:00', hora_fin: '18:00', intervalo_min: 30, dias: [1, 2, 3, 4, 5, 6], duracion_defecto_min: 60 };

async function agenda() {
  return { ...AGENDA_DEFECTO, ...(await config.obtener('agenda', {})) };
}

async function guardarAgenda(d) {
  if (d.hora_inicio >= d.hora_fin) throw badRequest('Revisá los datos', { hora_fin: 'Tiene que ser posterior a la hora de inicio' });
  await config.guardar('agenda', { ...(await agenda()), ...d });
  return agenda();
}

function base() {
  return db('turnos as t')
    .leftJoin('clientes as c', 'c.id', 't.cliente_id')
    .leftJoin('vehiculos as v', 'v.id', 't.vehiculo_id')
    .leftJoin('familias_vehiculo as f', 'f.id', 'v.familia_id')
    .leftJoin('boxes as b', 'b.id', 't.box_id')
    .leftJoin('servicios_catalogo as s', 's.id', 't.servicio_id')
    .leftJoin('ordenes as o', 'o.turno_id', 't.id')
    .select(
      't.*',
      'c.nombre as cliente_nombre',
      'c.telefono as cliente_telefono',
      'c.whatsapp as cliente_whatsapp',
      'c.email as cliente_email',
      'v.dominio',
      'v.marca',
      'v.modelo',
      'f.codigo as familia',
      'b.nombre as box_nombre',
      's.nombre as servicio_nombre',
      'o.id as orden_id',
      'o.numero as orden_numero'
    );
}

async function listar({ desde, hasta, box_id, estado, cliente_id, vehiculo_id, incluir_cancelados }) {
  const q = base().orderBy([{ column: 't.inicio' }, { column: 't.id' }]);
  if (desde) q.where('t.fin', '>', new Date(desde));
  if (hasta) q.where('t.inicio', '<', new Date(hasta));
  if (box_id) q.where('t.box_id', box_id);
  if (estado) q.where('t.estado', estado);
  else if (!incluir_cancelados) q.whereNot('t.estado', 'cancelado');
  if (cliente_id) q.where('t.cliente_id', cliente_id);
  if (vehiculo_id) q.where('t.vehiculo_id', vehiculo_id);
  return q.limit(1000);
}

async function obtener(id) {
  const t = await base().where('t.id', id).first();
  if (!t) throw notFound('Turno no encontrado');
  return t;
}

/** Próximos turnos de un vehículo o cliente (para fichas) */
const proximos = ({ vehiculo_id, cliente_id }) =>
  base()
    .whereIn('t.estado', ACTIVOS)
    .where('t.fin', '>', new Date())
    .modify((q) => {
      if (vehiculo_id) q.where('t.vehiculo_id', vehiculo_id);
      if (cliente_id) q.where('t.cliente_id', cliente_id);
    })
    .orderBy('t.inicio')
    .limit(10);

// ================================================================ validaciones
async function completar(d, actual = {}) {
  const m = { ...actual, ...d };
  const errores = {};

  let vehiculo = null;
  if (m.vehiculo_id) {
    vehiculo = await db('vehiculos as v')
      .join('familias_vehiculo as f', 'f.id', 'v.familia_id')
      .where('v.id', m.vehiculo_id)
      .first('v.id', 'v.cliente_id', 'v.activo', 'f.codigo as familia', 'f.nombre as familia_nombre');
    if (!vehiculo) errores.vehiculo_id = 'Vehículo inexistente';
    else {
      if (!vehiculo.activo) errores.vehiculo_id = 'El vehículo está dado de baja';
      // El turno queda a nombre del dueño del vehículo
      if (!m.cliente_id || 'vehiculo_id' in d) m.cliente_id = vehiculo.cliente_id;
    }
  }
  if (!m.cliente_id && !m.contacto_nombre) errores.cliente_id = 'Elegí un cliente o cargá un nombre de contacto';

  let servicio = null;
  if (m.servicio_id) {
    servicio = await db('servicios_catalogo').where({ id: m.servicio_id }).first('id', 'horas_estandar', 'nombre');
    if (!servicio) errores.servicio_id = 'Servicio inexistente';
  }

  if (m.box_id) {
    const box = await db('boxes').where({ id: m.box_id }).first('id', 'nombre', 'familias', 'activo');
    if (!box || !box.activo) errores.box_id = 'Box inexistente o inactivo';
    else if (vehiculo) {
      const fams = parseJson(box.familias);
      if (fams?.length && !fams.includes(vehiculo.familia)) errores.box_id = `"${box.nombre}" no admite ${vehiculo.familia_nombre.toLowerCase()}`;
    }
  }

  const inicio = new Date(m.inicio);
  if (Number.isNaN(inicio.getTime())) errores.inicio = 'Fecha y hora inválidas';
  let fin;
  if (d.fin) fin = new Date(d.fin);
  else if (d.duracion_min) fin = new Date(inicio.getTime() + d.duracion_min * 60000);
  else if ('inicio' in d && actual.inicio && actual.fin) fin = new Date(inicio.getTime() + (new Date(actual.fin) - new Date(actual.inicio)));
  else if (actual.fin && !('servicio_id' in d)) fin = new Date(actual.fin);
  else {
    const minutos = servicio ? Math.max(15, Math.round(Number(servicio.horas_estandar) * 60)) : (await agenda()).duracion_defecto_min;
    fin = new Date(inicio.getTime() + minutos * 60000);
  }
  if (!errores.inicio && !(fin > inicio)) errores.fin = 'La hora de fin tiene que ser posterior al inicio';

  if (Object.keys(errores).length) throw badRequest('Revisá los datos', errores);
  return { ...m, inicio, fin };
}

/** Turnos activos del mismo box que se pisan con [inicio, fin) */
function superpuestos({ box_id, inicio, fin, excluir }) {
  if (!box_id) return [];
  return base()
    .where('t.box_id', box_id)
    .whereIn('t.estado', ACTIVOS)
    .where('t.inicio', '<', fin)
    .where('t.fin', '>', inicio)
    .modify((q) => excluir && q.whereNot('t.id', excluir))
    .orderBy('t.inicio');
}

async function controlarSuperposicion(m, excluir, forzar) {
  if (forzar) return;
  const choques = await superpuestos({ box_id: m.box_id, inicio: m.inicio, fin: m.fin, excluir });
  if (choques.length) {
    const c = choques[0];
    const quien = c.dominio || c.cliente_nombre || c.contacto_nombre || 'otro turno';
    const err = new AppError(409, `El box ya tiene un turno en ese horario (${quien}). Podés elegir otro horario o agendarlo igual.`);
    err.details = { superpuesto: true, turnos: choques.map((t) => t.id) };
    throw err;
  }
}

const CAMPOS = ['cliente_id', 'vehiculo_id', 'box_id', 'servicio_id', 'inicio', 'fin', 'estado', 'origen', 'contacto_nombre', 'contacto_telefono', 'notas'];
const fila = (m) => Object.fromEntries(CAMPOS.filter((c) => c in m).map((c) => [c, m[c] ?? null]));

// ================================================================ ABM
async function crear(d, _user) {
  const m = await completar({ estado: 'pendiente', origen: 'taller', ...d });
  if (!ACTIVOS.includes(m.estado)) m.estado = 'pendiente';
  await controlarSuperposicion(m, null, d.forzar);
  const [id] = await db('turnos').insert(fila(m));
  return obtener(id);
}

async function actualizar(id, d) {
  const actual = await db('turnos').where({ id }).first();
  if (!actual) throw notFound('Turno no encontrado');
  if (actual.estado === 'convertido') throw badRequest('El turno ya se convirtió en orden de trabajo');
  const m = await completar(d, actual);
  if (ACTIVOS.includes(m.estado)) await controlarSuperposicion(m, id, d.forzar);
  const cambios = fila(m);
  if (!('vehiculo_id' in d) && !('cliente_id' in d)) delete cambios.cliente_id;
  // Si se reprograma, se vuelve a mandar el recordatorio
  if (+new Date(actual.inicio) !== +m.inicio) cambios.recordatorio_at = null;
  await db('turnos').where({ id }).update(cambios);
  return obtener(id);
}

async function cambiarEstado(id, estado) {
  const t = await db('turnos').where({ id }).first();
  if (!t) throw notFound('Turno no encontrado');
  if (t.estado === 'convertido') throw badRequest('El turno ya se convirtió en orden de trabajo');
  if (estado === 'convertido') throw badRequest('Para convertirlo, creá la orden desde el turno');
  if (ACTIVOS.includes(estado) && t.estado === 'cancelado') {
    await controlarSuperposicion({ box_id: t.box_id, inicio: t.inicio, fin: t.fin }, id, false);
  }
  await db('turnos').where({ id }).update({ estado });
  return obtener(id);
}

async function eliminar(id) {
  const t = await db('turnos').where({ id }).first('estado');
  if (!t) throw notFound('Turno no encontrado');
  if (t.estado === 'convertido') throw badRequest('El turno tiene una orden asociada: no se puede eliminar');
  await db('turnos').where({ id }).del();
}

/**
 * Horarios libres de un día para un box (o cualquier box que admita la familia).
 * Devuelve [{inicio, fin, box_id}] cada intervalo_min, con la duración pedida.
 */
async function disponibles({ fecha, duracion_min, box_id, familia }) {
  const ag = await agenda();
  const dia = new Date(`${fecha}T12:00:00-03:00`).getUTCDay();
  if (!ag.dias.includes(dia)) return [];
  const duracion = duracion_min || ag.duracion_defecto_min;
  let boxes = await db('boxes').where({ activo: true }).orderBy('orden').select('id', 'nombre', 'familias');
  boxes = boxes.filter((b) => {
    if (box_id) return b.id === Number(box_id);
    const f = parseJson(b.familias);
    return !familia || !f?.length || f.includes(familia);
  });
  if (!boxes.length) return [];

  const desde = new Date(`${fecha}T${ag.hora_inicio}:00-03:00`);
  const hasta = new Date(`${fecha}T${ag.hora_fin}:00-03:00`);
  const ocupados = await db('turnos')
    .whereIn('box_id', boxes.map((b) => b.id))
    .whereIn('estado', ACTIVOS)
    .where('inicio', '<', hasta)
    .where('fin', '>', desde)
    .select('box_id', 'inicio', 'fin');
  const ahora = Date.now();
  const libres = [];
  for (let t = desde.getTime(); t + duracion * 60000 <= hasta.getTime(); t += ag.intervalo_min * 60000) {
    if (t < ahora) continue;
    const fin = t + duracion * 60000;
    const box = boxes.find((b) => !ocupados.some((o) => o.box_id === b.id && new Date(o.inicio).getTime() < fin && new Date(o.fin).getTime() > t));
    if (box) libres.push({ inicio: new Date(t).toISOString(), fin: new Date(fin).toISOString(), box_id: box.id, box_nombre: box.nombre });
  }
  return libres;
}

/** Cantidades para el tablero: turnos de hoy (hora argentina) */
async function hoy() {
  const { hoyISO } = require('../../utils/fechas');
  const f = hoyISO();
  const desde = new Date(`${f}T00:00:00-03:00`);
  const hasta = new Date(`${f}T23:59:59-03:00`);
  return base().whereIn('t.estado', [...ACTIVOS, 'convertido']).where('t.inicio', '>=', desde).where('t.inicio', '<=', hasta).orderBy('t.inicio');
}

module.exports = { ESTADOS, agenda, guardarAgenda, listar, obtener, proximos, crear, actualizar, cambiarEstado, eliminar, disponibles, hoy };
