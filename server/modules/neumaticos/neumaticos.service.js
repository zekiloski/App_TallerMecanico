/**
 * Neumáticos: stock propio o de la flota, montaje por posición, rotaciones,
 * mediciones de profundidad, recapados y descarte. Cada acción queda en
 * neumatico_movimientos.
 */
const db = require('../../db/knex');
const { badRequest, notFound } = require('../../utils/errors');
const { paginate, parseJson, siguienteNumero, likeEscape } = require('../../utils/db-utils');

/** Profundidades de referencia (mm) */
const PROFUNDIDAD = { minima: 1.6, aviso: 3 };

const ESTADOS = ['stock', 'montado', 'recapado', 'descartado'];

// ================================================================ esquema de ejes
/**
 * Arma los ejes del vehículo. Prioridad: esquema_ejes guardado en el vehículo,
 * si no, uno por defecto según la familia y sus campos personalizados.
 * Devuelve [{eje, tipo, duales, posiciones:[{codigo, etiqueta, lado}]}] + auxilio.
 */
function ejesPorDefecto(familia, datosExtra = {}) {
  const simple = (eje, tipo) => ({ eje, tipo, duales: false });
  const dual = (eje, tipo) => ({ eje, tipo, duales: true });
  switch (familia) {
    case 'moto':
      return [];
    case 'camion': {
      const conf = datosExtra.configuracion_ejes || '4x2';
      if (conf === '6x2') return [simple(1, 'direccional'), dual(2, 'traccion'), dual(3, 'portador')];
      if (conf === '6x4') return [simple(1, 'direccional'), dual(2, 'traccion'), dual(3, 'traccion')];
      if (conf === '8x4') return [simple(1, 'direccional'), simple(2, 'direccional'), dual(3, 'traccion'), dual(4, 'traccion')];
      return [simple(1, 'direccional'), dual(2, 'traccion')];
    }
    case 'acoplado': {
      const n = Math.min(6, Math.max(1, Number(datosExtra.cantidad_ejes) || 3));
      return Array.from({ length: n }, (_, i) => dual(i + 1, 'portador'));
    }
    default:
      return [simple(1, 'direccional'), simple(2, 'traccion')];
  }
}

const TIPO_EJE = { direccional: 'Direccional', traccion: 'Tracción', portador: 'Portador' };

function esquema(familia, esquemaGuardado, datosExtra) {
  if (familia === 'moto') {
    return {
      ejes: [
        { eje: 1, tipo: 'direccional', nombre: 'Delantera', duales: false, posiciones: [{ codigo: 'D', etiqueta: 'Delantera', lado: 'centro' }] },
        { eje: 2, tipo: 'traccion', nombre: 'Trasera', duales: false, posiciones: [{ codigo: 'T', etiqueta: 'Trasera', lado: 'centro' }] },
      ],
      auxilio: false,
    };
  }
  const guardado = parseJson(esquemaGuardado);
  const base = Array.isArray(guardado) && guardado.length ? guardado : ejesPorDefecto(familia, datosExtra);
  const ejes = base.map((e, i) => {
    const n = Number(e.eje) || i + 1;
    const pref = `E${n}`;
    const posiciones = e.duales
      ? [
          { codigo: `${pref}-IE`, etiqueta: `Eje ${n} izq. exterior`, lado: 'izq' },
          { codigo: `${pref}-II`, etiqueta: `Eje ${n} izq. interior`, lado: 'izq' },
          { codigo: `${pref}-DI`, etiqueta: `Eje ${n} der. interior`, lado: 'der' },
          { codigo: `${pref}-DE`, etiqueta: `Eje ${n} der. exterior`, lado: 'der' },
        ]
      : [
          { codigo: `${pref}-I`, etiqueta: `Eje ${n} izquierda`, lado: 'izq' },
          { codigo: `${pref}-D`, etiqueta: `Eje ${n} derecha`, lado: 'der' },
        ];
    return { eje: n, tipo: e.tipo || 'portador', nombre: `Eje ${n} · ${TIPO_EJE[e.tipo] || 'Portador'}`, duales: !!e.duales, posiciones };
  });
  return { ejes, auxilio: true };
}

const posicionesDe = (esq) => [...esq.ejes.flatMap((e) => e.posiciones.map((p) => p.codigo)), ...(esq.auxilio ? ['AUX'] : [])];

async function vehiculoBase(vehiculoId, trx = db) {
  const v = await trx('vehiculos as v')
    .join('familias_vehiculo as f', 'f.id', 'v.familia_id')
    .leftJoin('clientes as c', 'c.id', 'v.cliente_id')
    .where('v.id', vehiculoId)
    .first(
      'v.id',
      'v.dominio',
      'v.marca',
      'v.modelo',
      'v.cliente_id',
      'v.km_actual',
      'v.horas_actual',
      'v.esquema_ejes',
      'v.datos_extra',
      'f.codigo as familia',
      'f.nombre as familia_nombre',
      'c.nombre as cliente_nombre'
    );
  if (!v) throw notFound('Vehículo no encontrado');
  v.esquema = esquema(v.familia, v.esquema_ejes, parseJson(v.datos_extra, {}));
  delete v.esquema_ejes;
  delete v.datos_extra;
  return v;
}

function alerta(n) {
  const p = n.profundidad_actual == null ? null : Number(n.profundidad_actual);
  if (p == null) return null;
  if (p <= PROFUNDIDAD.minima) return 'critica';
  if (p <= PROFUNDIDAD.aviso) return 'baja';
  return null;
}

const conAlerta = (n) => (n ? { ...n, alerta: alerta(n) } : n);

/** Km recorridos desde el montaje (para mostrar el uso acumulado en vivo) */
function kmEnUso(n, kmVehiculo) {
  if (n.estado !== 'montado' || n.km_montaje == null || kmVehiculo == null) return 0;
  return Math.max(0, Number(kmVehiculo) - Number(n.km_montaje));
}

// ================================================================ consultas
async function delVehiculo(vehiculoId) {
  const v = await vehiculoBase(vehiculoId);
  const montados = await db('neumaticos').where({ vehiculo_id: vehiculoId, estado: 'montado' });
  const porPosicion = {};
  const fueraDeEsquema = [];
  const validas = new Set(posicionesDe(v.esquema));
  for (const n of montados) {
    const item = { ...conAlerta(n), km_totales: Number(n.km_acumulados) + kmEnUso(n, v.km_actual) };
    if (validas.has(n.posicion)) porPosicion[n.posicion] = item;
    else fueraDeEsquema.push(item);
  }
  const movimientos = await db('neumatico_movimientos as m')
    .join('neumaticos as n', 'n.id', 'm.neumatico_id')
    .leftJoin('usuarios as u', 'u.id', 'm.usuario_id')
    .where('m.vehiculo_id', vehiculoId)
    .orderBy([{ column: 'm.fecha', order: 'desc' }, { column: 'm.id', order: 'desc' }])
    .limit(30)
    .select('m.*', 'n.codigo', 'n.medida', 'u.nombre as usuario_nombre');
  return { vehiculo: v, posiciones: porPosicion, fuera_de_esquema: fueraDeEsquema, movimientos, profundidad: PROFUNDIDAD };
}

async function listar({ q, estado, vehiculo_id, cliente_id, medida, alerta: soloAlerta, page, pageSize }) {
  const query = db('neumaticos as n')
    .leftJoin('vehiculos as v', 'v.id', 'n.vehiculo_id')
    .leftJoin('clientes as c', 'c.id', 'n.cliente_id')
    .select('n.*', 'v.dominio', 'v.marca as vehiculo_marca', 'v.modelo as vehiculo_modelo', 'v.km_actual', 'c.nombre as cliente_nombre')
    .orderBy([{ column: 'n.estado' }, { column: 'n.codigo' }]);
  if (estado === 'disponibles') query.whereIn('n.estado', ['stock', 'recapado']);
  else if (estado) query.where('n.estado', estado);
  else query.whereNot('n.estado', 'descartado');
  if (vehiculo_id) query.where('n.vehiculo_id', vehiculo_id);
  if (cliente_id) query.where('n.cliente_id', cliente_id);
  if (medida) query.where('n.medida', 'like', `%${likeEscape(medida)}%`);
  if (soloAlerta) query.whereNotNull('n.profundidad_actual').where('n.profundidad_actual', '<=', PROFUNDIDAD.aviso);
  if (q) {
    const like = `%${likeEscape(q)}%`;
    query.where((w) => w.where('n.codigo', 'like', like).orWhere('n.marca', 'like', like).orWhere('n.serie_dot', 'like', like).orWhere('v.dominio', 'like', like));
  }
  const r = await paginate(query, { page, pageSize });
  r.data = r.data.map((n) => ({ ...conAlerta(n), km_totales: Number(n.km_acumulados) + kmEnUso(n, n.km_actual) }));
  return r;
}

async function obtener(id) {
  const n = await db('neumaticos as n')
    .leftJoin('vehiculos as v', 'v.id', 'n.vehiculo_id')
    .leftJoin('clientes as c', 'c.id', 'n.cliente_id')
    .where('n.id', id)
    .first('n.*', 'v.dominio', 'v.marca as vehiculo_marca', 'v.modelo as vehiculo_modelo', 'v.km_actual', 'c.nombre as cliente_nombre');
  if (!n) throw notFound('Neumático no encontrado');
  n.movimientos = await db('neumatico_movimientos as m')
    .leftJoin('vehiculos as v', 'v.id', 'm.vehiculo_id')
    .leftJoin('usuarios as u', 'u.id', 'm.usuario_id')
    .leftJoin('ordenes as o', 'o.id', 'm.orden_id')
    .where('m.neumatico_id', id)
    .orderBy([{ column: 'm.fecha', order: 'desc' }, { column: 'm.id', order: 'desc' }])
    .select('m.*', 'v.dominio', 'u.nombre as usuario_nombre', 'o.numero as orden_numero');
  n.km_totales = Number(n.km_acumulados) + kmEnUso(n, n.km_actual);
  return conAlerta(n);
}

/** Medidas usadas, para autocompletar */
async function medidas() {
  const rows = await db('neumaticos').distinct('medida').orderBy('medida').limit(200);
  return rows.map((r) => r.medida);
}

// ================================================================ alta / edición
async function crear(d, user) {
  const id = await db.transaction(async (trx) => {
    let codigo = d.codigo;
    if (!codigo) codigo = `N${String(await siguienteNumero('neumatico', trx)).padStart(5, '0')}`;
    const existe = await trx('neumaticos').where({ codigo }).first('id');
    if (existe) throw badRequest('Revisá los datos', { codigo: 'Ya existe un neumático con ese código' });
    const [nid] = await trx('neumaticos').insert({
      codigo,
      marca: d.marca ?? null,
      modelo: d.modelo ?? null,
      medida: d.medida,
      serie_dot: d.serie_dot ?? null,
      estado: 'stock',
      profundidad_inicial: d.profundidad_inicial ?? null,
      profundidad_actual: d.profundidad_inicial ?? null,
      cant_recapados: d.cant_recapados ?? 0,
      costo: d.costo ?? 0,
      cliente_id: d.cliente_id ?? null,
      km_acumulados: d.km_acumulados ?? 0,
    });
    if (d.vehiculo_id && d.posicion) {
      await montarEn(trx, nid, { vehiculo_id: d.vehiculo_id, posicion: d.posicion, km: d.km, horas: d.horas, orden_id: d.orden_id, notas: 'Alta y montaje' }, user);
    }
    return nid;
  });
  return obtener(id);
}

async function actualizar(id, d) {
  const n = await db('neumaticos').where({ id }).first('id');
  if (!n) throw notFound('Neumático no encontrado');
  if (d.codigo) {
    const otro = await db('neumaticos').where({ codigo: d.codigo }).whereNot({ id }).first('id');
    if (otro) throw badRequest('Revisá los datos', { codigo: 'Ya existe un neumático con ese código' });
  }
  const campos = ['codigo', 'marca', 'modelo', 'medida', 'serie_dot', 'profundidad_inicial', 'costo', 'cliente_id'];
  const cambios = Object.fromEntries(campos.filter((c) => c in d).map((c) => [c, d[c]]));
  if ('costo' in cambios) cambios.costo = cambios.costo ?? 0;
  if (Object.keys(cambios).length) await db('neumaticos').where({ id }).update(cambios);
  return obtener(id);
}

async function eliminar(id) {
  const n = await db('neumaticos').where({ id }).first('estado');
  if (!n) throw notFound('Neumático no encontrado');
  const movs = await db('neumatico_movimientos').where({ neumatico_id: id }).count({ c: '*' }).first();
  if (Number(movs.c) > 0) throw badRequest('Tiene historial: en lugar de eliminarlo, descartalo');
  await db('neumaticos').where({ id }).del();
}

// ================================================================ acciones
async function bloquear(trx, id) {
  const n = await trx('neumaticos').where({ id }).forUpdate().first();
  if (!n) throw notFound('Neumático no encontrado');
  return n;
}

const movimiento = (trx, datos, user) =>
  trx('neumatico_movimientos').insert({ ...datos, usuario_id: user?.id ?? null, fecha: datos.fecha ? new Date(`${datos.fecha}T12:00:00`) : new Date() });

async function validarKm(trx, vehiculo, km) {
  if (km != null && vehiculo.km_actual != null && Number(km) > Number(vehiculo.km_actual) + 50000) {
    throw badRequest('Revisá los km', { km: 'Los km son muy superiores a la última lectura del vehículo' });
  }
}

async function montarEn(trx, id, d, user) {
  const n = await bloquear(trx, id);
  if (n.estado === 'montado') throw badRequest(`El neumático ${n.codigo} ya está montado`);
  if (n.estado === 'descartado') throw badRequest(`El neumático ${n.codigo} está descartado`);
  const v = await vehiculoBase(d.vehiculo_id, trx);
  if (!posicionesDe(v.esquema).includes(d.posicion)) throw badRequest('Revisá los datos', { posicion: 'Posición inválida para este vehículo' });
  const ocupado = await trx('neumaticos').where({ vehiculo_id: v.id, posicion: d.posicion, estado: 'montado' }).first('codigo');
  if (ocupado) throw badRequest(`La posición ${d.posicion} ya tiene el neumático ${ocupado.codigo}. Desmontalo o usá "rotar".`);
  await validarKm(trx, v, d.km);
  const km = d.km ?? v.km_actual ?? null;
  await trx('neumaticos')
    .where({ id })
    .update({
      estado: 'montado',
      vehiculo_id: v.id,
      posicion: d.posicion,
      km_montaje: km,
      horas_montaje: d.horas ?? v.horas_actual ?? null,
      cliente_id: n.cliente_id ?? v.cliente_id,
    });
  await movimiento(trx, { neumatico_id: id, tipo: 'montaje', vehiculo_id: v.id, posicion_destino: d.posicion, km, horas: d.horas ?? null, orden_id: d.orden_id ?? null, notas: d.notas ?? null, fecha: d.fecha }, user);
}

const montar = (id, d, user) => db.transaction((trx) => montarEn(trx, id, d, user)).then(() => obtener(id));

/** Km recorridos en el montaje actual; se suman al acumulado al desmontar */
async function desmontarEn(trx, n, d, user, tipo = 'desmontaje') {
  const v = await trx('vehiculos').where({ id: n.vehiculo_id }).first('id', 'km_actual');
  const km = d.km ?? v?.km_actual ?? null;
  if (km != null && n.km_montaje != null && Number(km) < Number(n.km_montaje)) {
    throw badRequest('Revisá los km', { km: `No puede ser menor a los km de montaje (${n.km_montaje})` });
  }
  const recorridos = km != null && n.km_montaje != null ? Number(km) - Number(n.km_montaje) : 0;
  const cambios = {
    estado: 'stock',
    vehiculo_id: null,
    posicion: null,
    km_montaje: null,
    horas_montaje: null,
    km_acumulados: Number(n.km_acumulados) + recorridos,
  };
  if (d.profundidad != null) cambios.profundidad_actual = d.profundidad;
  await trx('neumaticos').where({ id: n.id }).update(cambios);
  await movimiento(
    trx,
    { neumatico_id: n.id, tipo, vehiculo_id: n.vehiculo_id, posicion_origen: n.posicion, km, profundidad: d.profundidad ?? null, orden_id: d.orden_id ?? null, notas: d.notas ?? null, fecha: d.fecha },
    user
  );
}

async function desmontar(id, d, user) {
  await db.transaction(async (trx) => {
    const n = await bloquear(trx, id);
    if (n.estado !== 'montado') throw badRequest('El neumático no está montado');
    await desmontarEn(trx, n, d, user);
    if (d.destino === 'descarte') await descartarEn(trx, { ...n, estado: 'stock' }, d, user);
    if (d.destino === 'recapado') await recaparEn(trx, { ...n, estado: 'stock' }, d, user);
  });
  return obtener(id);
}

/**
 * Rotación dentro del mismo vehículo. Si la posición destino está ocupada,
 * se intercambian (swap). No cambia los km acumulados.
 */
async function rotar(vehiculoId, { origen, destino, km, orden_id, notas }, user) {
  if (origen === destino) throw badRequest('Elegí dos posiciones distintas');
  await db.transaction(async (trx) => {
    const v = await vehiculoBase(vehiculoId, trx);
    const validas = posicionesDe(v.esquema);
    if (!validas.includes(origen) || !validas.includes(destino)) throw badRequest('Posición inválida para este vehículo');
    const a = await trx('neumaticos').where({ vehiculo_id: v.id, posicion: origen, estado: 'montado' }).forUpdate().first();
    if (!a) throw badRequest(`No hay neumático en ${origen}`);
    const b = await trx('neumaticos').where({ vehiculo_id: v.id, posicion: destino, estado: 'montado' }).forUpdate().first();
    const kmMov = km ?? v.km_actual ?? null;
    await trx('neumaticos').where({ id: a.id }).update({ posicion: destino });
    await movimiento(trx, { neumatico_id: a.id, tipo: 'rotacion', vehiculo_id: v.id, posicion_origen: origen, posicion_destino: destino, km: kmMov, orden_id: orden_id ?? null, notas: notas ?? null }, user);
    if (b) {
      await trx('neumaticos').where({ id: b.id }).update({ posicion: origen });
      await movimiento(trx, { neumatico_id: b.id, tipo: 'rotacion', vehiculo_id: v.id, posicion_origen: destino, posicion_destino: origen, km: kmMov, orden_id: orden_id ?? null, notas: notas ?? null }, user);
    }
  });
  return delVehiculo(vehiculoId);
}

async function medir(id, { profundidad, km, notas, orden_id, fecha }, user) {
  await db.transaction(async (trx) => {
    const n = await bloquear(trx, id);
    if (n.estado === 'descartado') throw badRequest('El neumático está descartado');
    if (n.profundidad_inicial != null && Number(profundidad) > Number(n.profundidad_inicial) + 0.5 && n.estado !== 'recapado') {
      throw badRequest('Revisá la medición', { profundidad: `Supera la profundidad inicial (${n.profundidad_inicial} mm)` });
    }
    await trx('neumaticos').where({ id }).update({ profundidad_actual: profundidad });
    await movimiento(trx, { neumatico_id: id, tipo: 'medicion', vehiculo_id: n.vehiculo_id, posicion_origen: n.posicion, km: km ?? null, profundidad, orden_id: orden_id ?? null, notas: notas ?? null, fecha }, user);
  });
  return obtener(id);
}

/** Mide varios neumáticos montados de una vez (recorrida de la flota) */
async function medirVarios(vehiculoId, { mediciones, km, orden_id }, user) {
  await db.transaction(async (trx) => {
    for (const m of mediciones) {
      const n = await trx('neumaticos').where({ id: m.neumatico_id, vehiculo_id: vehiculoId }).forUpdate().first('id', 'posicion');
      if (!n) throw badRequest('Un neumático no pertenece a este vehículo');
      await trx('neumaticos').where({ id: n.id }).update({ profundidad_actual: m.profundidad });
      await movimiento(trx, { neumatico_id: n.id, tipo: 'medicion', vehiculo_id: vehiculoId, posicion_origen: n.posicion, km: km ?? null, profundidad: m.profundidad, orden_id: orden_id ?? null }, user);
    }
  });
  return delVehiculo(vehiculoId);
}

async function recaparEn(trx, n, d, user) {
  if (n.estado === 'montado') throw badRequest('Desmontá el neumático antes de mandarlo a recapar');
  if (n.estado === 'descartado') throw badRequest('El neumático está descartado');
  await trx('neumaticos')
    .where({ id: n.id })
    .update({ estado: 'recapado', cant_recapados: Number(n.cant_recapados) + 1, profundidad_actual: d.profundidad_nueva ?? n.profundidad_actual });
  await movimiento(trx, { neumatico_id: n.id, tipo: 'recapado', profundidad: d.profundidad_nueva ?? null, notas: d.notas ?? null, fecha: d.fecha }, user);
}

const recapar = (id, d, user) => db.transaction(async (trx) => recaparEn(trx, await bloquear(trx, id), d, user)).then(() => obtener(id));

async function descartarEn(trx, n, d, user) {
  if (n.estado === 'descartado') throw badRequest('Ya está descartado');
  if (n.estado === 'montado') throw badRequest('Desmontá el neumático antes de descartarlo');
  await trx('neumaticos').where({ id: n.id }).update({ estado: 'descartado' });
  await movimiento(trx, { neumatico_id: n.id, tipo: 'descarte', profundidad: d.profundidad ?? null, notas: d.motivo || d.notas || null, fecha: d.fecha }, user);
}

const descartar = (id, d, user) => db.transaction(async (trx) => descartarEn(trx, await bloquear(trx, id), d, user)).then(() => obtener(id));

/** Guarda un esquema de ejes propio para el vehículo (null = volver al de la familia) */
async function guardarEsquema(vehiculoId, ejes) {
  const v = await vehiculoBase(vehiculoId);
  if (v.familia === 'moto') throw badRequest('Las motos no usan esquema de ejes');
  const extra = parseJson((await db('vehiculos').where({ id: vehiculoId }).first('datos_extra')).datos_extra, {});
  const nuevo = esquema(v.familia, ejes?.length ? ejes : null, extra);
  const validas = new Set(posicionesDe(nuevo));
  const montados = await db('neumaticos').where({ vehiculo_id: vehiculoId, estado: 'montado' }).select('codigo', 'posicion');
  const huerfanos = montados.filter((m) => !validas.has(m.posicion));
  if (huerfanos.length) {
    throw badRequest(`Desmontá primero: ${huerfanos.map((h) => `${h.codigo} (${h.posicion})`).join(', ')}. Esas posiciones dejan de existir.`);
  }
  await db('vehiculos')
    .where({ id: vehiculoId })
    .update({ esquema_ejes: ejes?.length ? JSON.stringify(ejes.map((e, i) => ({ eje: i + 1, tipo: e.tipo, duales: !!e.duales }))) : null });
  return delVehiculo(vehiculoId);
}

/** Resumen para el tablero */
async function resumen() {
  const [r] = await db('neumaticos')
    .whereNot('estado', 'descartado')
    .select(
      db.raw('SUM(CASE WHEN profundidad_actual IS NOT NULL AND profundidad_actual <= ? THEN 1 ELSE 0 END) as criticos', [PROFUNDIDAD.minima]),
      db.raw('SUM(CASE WHEN profundidad_actual IS NOT NULL AND profundidad_actual <= ? THEN 1 ELSE 0 END) as bajos', [PROFUNDIDAD.aviso]),
      db.raw("SUM(CASE WHEN estado IN ('stock','recapado') THEN 1 ELSE 0 END) as disponibles")
    );
  return { criticos: Number(r.criticos) || 0, bajos: Number(r.bajos) || 0, disponibles: Number(r.disponibles) || 0 };
}

module.exports = {
  ESTADOS,
  PROFUNDIDAD,
  esquema,
  delVehiculo,
  listar,
  obtener,
  medidas,
  crear,
  actualizar,
  eliminar,
  montar,
  desmontar,
  rotar,
  medir,
  medirVarios,
  recapar,
  descartar,
  guardarEsquema,
  resumen,
};
