/**
 * Notificaciones: arma el mensaje desde una plantilla con los datos reales
 * (mantenimiento, documentación, turno, orden lista, presupuesto, compra),
 * registra los avisos por WhatsApp (link wa.me) y manda emails por SMTP
 * con el PDF adjunto cuando corresponde.
 */
const db = require('../../db/knex');
const env = require('../../config/env');
const logger = require('../../utils/logger');
const { badRequest, notFound } = require('../../utils/errors');
const { hoyISO, sumarDias, TZ } = require('../../utils/fechas');
const config = require('../configuracion/configuracion.service');
const mantenimiento = require('../mantenimiento/mantenimiento.service');
const mailer = require('./mailer');
const P = require('../../utils/pdf');

const TIPOS = ['mantenimiento', 'documentos', 'turno', 'orden_lista', 'presupuesto', 'compra'];

const PLANTILLAS = {
  mantenimiento: {
    nombre: 'Mantenimiento preventivo',
    asunto: 'Service pendiente de tu {vehiculo}',
    texto:
      'Hola {nombre}, te escribimos de {taller}.\nTu {vehiculo} ({dominio}) tiene mantenimiento pendiente:\n{detalle}\n¿Querés que te reservemos un turno? Respondé este mensaje o llamanos al {telefono_taller}.',
  },
  documentos: {
    nombre: 'Vencimiento de documentación',
    asunto: 'Documentación por vencer de tu {vehiculo}',
    texto: 'Hola {nombre}, te escribimos de {taller}.\nTu {vehiculo} ({dominio}) tiene documentación vencida o por vencer:\n{detalle}\nSi necesitás que lo preparemos para la verificación, avisanos.',
  },
  turno: {
    nombre: 'Recordatorio de turno',
    asunto: 'Recordatorio de turno en {taller}',
    texto: 'Hola {nombre}, te recordamos tu turno en {taller} el {fecha} a las {hora}{vehiculo_texto}.\n{direccion_taller}\nSi no podés venir, avisanos por favor.',
  },
  orden_lista: {
    nombre: 'Vehículo listo para retirar',
    asunto: 'Tu {vehiculo} está listo',
    texto: 'Hola {nombre}, tu {vehiculo} ({dominio}) ya está listo para retirar.\nOrden #{numero}{total_texto}.\nTe esperamos en {taller}. Horario y dirección: {direccion_taller}.',
  },
  presupuesto: {
    nombre: 'Presupuesto',
    asunto: 'Presupuesto #{numero} de {taller}',
    texto: 'Hola {nombre}, te mandamos el presupuesto #{numero}{vehiculo_texto} por {total}.\nPodés aprobarlo ítem por ítem desde acá: {link}\nEs válido hasta el {vencimiento}.',
  },
  compra: {
    nombre: 'Pedido a proveedor',
    asunto: 'Pedido OC #{numero} - {taller}',
    texto: 'Hola{nombre_espacio}, te pasamos el pedido OC #{numero}{urgente}:\n{detalle}\n{notas}Gracias.\n{taller}',
  },
};

async function plantillas() {
  const guardadas = await config.obtener('plantillas', {});
  return Object.fromEntries(Object.entries(PLANTILLAS).map(([k, p]) => [k, { ...p, ...(guardadas[k] || {}) }]));
}

async function guardarPlantillas(cambios) {
  const actual = await config.obtener('plantillas', {});
  for (const [k, v] of Object.entries(cambios)) {
    if (!PLANTILLAS[k]) continue;
    actual[k] = { asunto: v.asunto ?? actual[k]?.asunto ?? PLANTILLAS[k].asunto, texto: v.texto ?? actual[k]?.texto ?? PLANTILLAS[k].texto };
  }
  await config.guardar('plantillas', actual);
  return plantillas();
}

/** Reemplaza {clave} por su valor; las claves sin valor quedan vacías */
const completar = (texto, datos) => String(texto || '').replace(/\{(\w+)\}/g, (_, k) => (datos[k] == null ? '' : String(datos[k])));

const ars = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' });
const nro = new Intl.NumberFormat('es-AR');
const fechaAr = (iso) => (iso ? new Date(`${String(iso).slice(0, 10)}T12:00:00Z`).toLocaleDateString('es-AR', { timeZone: 'UTC' }) : '');
const enAr = (d, opts) => new Date(d).toLocaleString('es-AR', { timeZone: TZ, ...opts });

function textoRestante(t) {
  const r = t.restante || {};
  const partes = [];
  if (t.estado === 'vencido') {
    if (r.km != null && r.km <= 0) partes.push(`vencido hace ${nro.format(-r.km)} km`);
    if (r.horas != null && r.horas <= 0) partes.push(`vencido hace ${nro.format(-r.horas)} h`);
    if (r.dias != null && r.dias <= 0) partes.push(`venció el ${fechaAr(t.proxima_fecha)}`);
    return partes.join(' / ') || 'vencido';
  }
  if (r.km != null) partes.push(`faltan ${nro.format(r.km)} km`);
  if (r.horas != null) partes.push(`faltan ${nro.format(r.horas)} h`);
  if (r.dias != null) partes.push(`vence el ${fechaAr(t.proxima_fecha)}`);
  return partes.join(' o ');
}

async function datosTaller() {
  const t = await config.obtener('taller', {});
  return {
    taller: t.nombre || 'el taller',
    telefono_taller: t.whatsapp || t.telefono || '',
    direccion_taller: [t.direccion, t.localidad].filter(Boolean).join(', '),
    _taller: t,
  };
}

const vehiculoTexto = (v) => (v ? `${v.marca} ${v.modelo}`.trim() : '');

/**
 * Arma el aviso para una entidad: destinatario, asunto y mensaje.
 * id = vehiculo (mantenimiento, documentos), turno, orden, presupuesto o compra.
 */
async function preparar(tipo, id) {
  if (!TIPOS.includes(tipo)) throw badRequest('Tipo de aviso inválido');
  const [pl, tal] = await Promise.all([plantillas(), datosTaller()]);
  const plantilla = pl[tipo];
  let datos = { ...tal };
  let cliente = null;
  let destino = {};
  let entidad;
  let entidad_id = Number(id);
  let adjunto = null;

  const cargarCliente = async (clienteId) => {
    cliente = await db('clientes').where({ id: clienteId }).first('id', 'nombre', 'telefono', 'whatsapp', 'email', 'tipo');
    if (!cliente) throw notFound('Cliente no encontrado');
    destino = { telefono: cliente.whatsapp || cliente.telefono, email: cliente.email };
    datos.nombre = cliente.tipo === 'empresa' ? cliente.nombre : cliente.nombre.split(' ')[0];
  };

  if (tipo === 'mantenimiento' || tipo === 'documentos') {
    entidad = 'vehiculos';
    const v = await db('vehiculos').where({ id }).first('id', 'cliente_id', 'marca', 'modelo', 'dominio');
    if (!v) throw notFound('Vehículo no encontrado');
    await cargarCliente(v.cliente_id);
    const alertas = await mantenimiento.alertasVehiculo(v.id);
    const lineas =
      tipo === 'mantenimiento'
        ? alertas.tareas.map((t) => `• ${t.descripcion}: ${textoRestante(t)}`)
        : alertas.documentos.map((d) => `• ${d.tipo}: ${d.dias < 0 ? `venció el ${fechaAr(d.fecha_vencimiento)}` : `vence el ${fechaAr(d.fecha_vencimiento)}`}`);
    if (!lineas.length) throw badRequest(tipo === 'mantenimiento' ? 'Este vehículo no tiene mantenimiento vencido ni próximo' : 'Este vehículo no tiene documentación vencida ni por vencer');
    datos = { ...datos, vehiculo: vehiculoTexto(v), dominio: v.dominio || 'sin patente', detalle: lineas.join('\n') };
  } else if (tipo === 'turno') {
    entidad = 'turnos';
    const t = await db('turnos as t').leftJoin('vehiculos as v', 'v.id', 't.vehiculo_id').where('t.id', id).first('t.*', 'v.marca', 'v.modelo', 'v.dominio');
    if (!t) throw notFound('Turno no encontrado');
    if (t.cliente_id) await cargarCliente(t.cliente_id);
    else {
      destino = { telefono: t.contacto_telefono };
      datos.nombre = (t.contacto_nombre || '').split(' ')[0];
    }
    const vt = t.marca ? `${t.marca} ${t.modelo}` : '';
    datos = {
      ...datos,
      fecha: enAr(t.inicio, { weekday: 'long', day: 'numeric', month: 'long' }),
      hora: enAr(t.inicio, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
      vehiculo: vt,
      dominio: t.dominio || '',
      vehiculo_texto: vt ? ` para tu ${vt}${t.dominio ? ` (${t.dominio})` : ''}` : '',
    };
  } else if (tipo === 'orden_lista') {
    entidad = 'ordenes';
    const o = await db('ordenes as o').join('vehiculos as v', 'v.id', 'o.vehiculo_id').where('o.id', id).first('o.*', 'v.marca', 'v.modelo', 'v.dominio');
    if (!o) throw notFound('Orden no encontrada');
    await cargarCliente(o.cliente_id);
    datos = { ...datos, vehiculo: vehiculoTexto(o), dominio: o.dominio || '', numero: o.numero, total: ars.format(o.total), total_texto: Number(o.total) ? `. Total: ${ars.format(o.total)}` : '' };
    adjunto = { tipo: 'orden', nombre: `OT-${o.numero}.pdf` };
  } else if (tipo === 'presupuesto') {
    entidad = 'presupuestos';
    const p = await db('presupuestos as p').leftJoin('vehiculos as v', 'v.id', 'p.vehiculo_id').where('p.id', id).first('p.*', 'v.marca', 'v.modelo', 'v.dominio');
    if (!p) throw notFound('Presupuesto no encontrado');
    await cargarCliente(p.cliente_id);
    datos = {
      ...datos,
      numero: `${p.numero}${p.version > 1 ? ` v${p.version}` : ''}`,
      total: ars.format(p.total),
      vehiculo: p.marca ? vehiculoTexto(p) : '',
      dominio: p.dominio || '',
      vehiculo_texto: p.marca ? ` para tu ${p.marca} ${p.modelo}${p.dominio ? ` (${p.dominio})` : ''}` : '',
      link: `${env.APP_URL.replace(/\/$/, '')}/p/${p.token}`,
      vencimiento: fechaAr(p.fecha_vencimiento),
    };
    adjunto = { tipo: 'presupuesto', nombre: `Presupuesto-${p.numero}.pdf` };
  } else if (tipo === 'compra') {
    entidad = 'compras';
    const c = await db('compras as c').join('proveedores as p', 'p.id', 'c.proveedor_id').where('c.id', id).first('c.*', 'p.contacto', 'p.telefono', 'p.email');
    if (!c) throw notFound('Compra no encontrada');
    const items = await db('compra_items as i').leftJoin('repuestos as r', 'r.id', 'i.repuesto_id').where('i.compra_id', id).select('i.*', 'r.codigo_original', 'r.unidad');
    destino = { telefono: c.telefono, email: c.email };
    datos = {
      ...datos,
      numero: c.numero,
      nombre_espacio: c.contacto ? ` ${c.contacto.split(' ')[0]}` : '',
      urgente: c.urgente ? ' (URGENTE)' : '',
      detalle: items.map((i) => `• ${nro.format(i.cantidad)} ${i.unidad || 'u.'} ${i.descripcion}${i.codigo_original ? ` (${i.codigo_original})` : ''}`).join('\n'),
      notas: c.notas ? `${c.notas}\n` : '',
    };
    adjunto = { tipo: 'compra', nombre: `OC-${c.numero}.pdf` };
  }

  return {
    tipo,
    entidad,
    entidad_id,
    cliente_id: cliente?.id ?? null,
    destinatario: cliente?.nombre ?? datos.nombre ?? null,
    telefono: destino.telefono || null,
    email: destino.email || null,
    asunto: completar(plantilla.asunto, datos).trim(),
    mensaje: completar(plantilla.texto, datos).replace(/\n{3,}/g, '\n\n').trim(),
    adjunto: adjunto?.nombre || null,
    smtp: mailer.configurado(),
  };
}

/** PDF para adjuntar al email (presupuesto, orden o compra) */
async function generarAdjunto(tipo, id) {
  if (tipo === 'presupuesto') {
    const presupuestos = require('../presupuestos/presupuestos.service');
    const pdf = require('../presupuestos/presupuestos.pdf');
    const p = await presupuestos.obtener(id, { publico: true });
    return { filename: `Presupuesto-${p.numero}${p.version > 1 ? `-v${p.version}` : ''}.pdf`, content: await P.generarBuffer('Presupuesto', (doc, ctx) => pdf.dibujarPresupuesto(doc, p, ctx)) };
  }
  if (tipo === 'orden_lista') {
    const ordenes = require('../ordenes/ordenes.service');
    const pdf = require('../ordenes/ordenes.pdf');
    const o = await ordenes.obtener(id, null);
    return { filename: `OT-${o.numero}.pdf`, content: await P.generarBuffer('Orden', (doc, ctx) => pdf.dibujarOrden(doc, o, ctx)) };
  }
  if (tipo === 'compra') {
    const compras = require('../compras/compras.service');
    const { dibujarCompra } = require('../compras/compras.pdf');
    const c = await compras.obtener(id);
    return { filename: `OC-${c.numero}.pdf`, content: await P.generarBuffer('Orden de compra', (doc, ctx) => dibujarCompra(doc, c, ctx)) };
  }
  return null;
}

/** Deja constancia de un aviso por WhatsApp (lo manda la persona desde el link) */
async function registrarWhatsapp({ tipo, entidad, entidad_id, cliente_id, destino, mensaje }, usuario) {
  const [id] = await db('notificaciones').insert({
    canal: 'whatsapp',
    tipo,
    destino,
    mensaje,
    entidad,
    entidad_id,
    cliente_id: cliente_id ?? null,
    estado: 'generada',
    usuario_id: usuario?.id ?? null,
    enviado_at: new Date(),
  });
  return id;
}

/** Manda un email y lo registra (enviada o error) */
async function enviarEmail({ tipo, entidad, entidad_id, cliente_id, destino, asunto, mensaje, adjuntar = true }, usuario) {
  if (!mailer.configurado()) throw badRequest('El email no está configurado. Completá las variables SMTP del .env (ver README).');
  const [id] = await db('notificaciones').insert({
    canal: 'email',
    tipo,
    destino,
    asunto,
    mensaje,
    entidad,
    entidad_id,
    cliente_id: cliente_id ?? null,
    estado: 'generada',
    usuario_id: usuario?.id ?? null,
  });
  try {
    const adjuntos = [];
    if (adjuntar) {
      const a = await generarAdjunto(tipo, entidad_id);
      if (a) adjuntos.push(a);
    }
    const { _taller } = await datosTaller();
    await mailer.enviar({ para: destino, asunto, texto: mensaje, adjuntos, taller: _taller });
    await db('notificaciones').where({ id }).update({ estado: 'enviada', enviado_at: new Date() });
    return { id, estado: 'enviada' };
  } catch (e) {
    logger.error('Error enviando email', e);
    await db('notificaciones').where({ id }).update({ estado: 'error', error: String(e.message).slice(0, 255) });
    throw badRequest(`No se pudo enviar el email: ${e.message}`);
  }
}

async function historial({ entidad, entidad_id, cliente_id, page = 1, pageSize = 30 }) {
  const q = db('notificaciones as n').leftJoin('usuarios as u', 'u.id', 'n.usuario_id').orderBy('n.id', 'desc').select('n.*', 'u.nombre as usuario');
  if (entidad) q.where('n.entidad', entidad);
  if (entidad_id) q.where('n.entidad_id', entidad_id);
  if (cliente_id) q.where('n.cliente_id', cliente_id);
  const { paginate } = require('../../utils/db-utils');
  return paginate(q, { page, pageSize });
}

// ================================================================ avisos masivos y automáticos
/**
 * Manda por email los avisos de mantenimiento o documentación a todos los
 * clientes con email que no recibieron ese aviso en los últimos N días.
 */
async function avisosMasivos(tipo, { dias_entre_avisos = 7 } = {}, usuario = null) {
  if (!['mantenimiento', 'documentos'].includes(tipo)) throw badRequest('Tipo inválido');
  if (!mailer.configurado()) throw badRequest('El email no está configurado (variables SMTP del .env).');
  const ids = new Set();
  for (let page = 1; page < 100; page++) {
    const r = tipo === 'mantenimiento' ? await mantenimiento.vencimientos({ estado: 'alertas', page, pageSize: 100 }) : await mantenimiento.documentos({ estado: 'alertas', page, pageSize: 100 });
    r.data.forEach((x) => ids.add(x.vehiculo_id ?? x.id));
    if (page >= r.pages) break;
  }
  const desde = new Date(Date.now() - Number(dias_entre_avisos) * 86400000);
  const recientes = new Set(
    ids.size
      ? await db('notificaciones').where({ tipo, entidad: 'vehiculos', canal: 'email' }).whereIn('estado', ['enviada']).where('created_at', '>=', desde).whereIn('entidad_id', [...ids]).pluck('entidad_id')
      : []
  );
  const res = { enviados: 0, sin_email: 0, ya_avisados: 0, errores: 0 };
  for (const vid of ids) {
    if (recientes.has(vid)) {
      res.ya_avisados++;
      continue;
    }
    try {
      const a = await preparar(tipo, vid);
      if (!a.email) {
        res.sin_email++;
        continue;
      }
      await enviarEmail({ ...a, destino: a.email, adjuntar: false }, usuario);
      res.enviados++;
    } catch (e) {
      res.errores++;
      logger.warn(`Aviso ${tipo} vehículo ${vid}: ${e.message}`);
    }
  }
  return res;
}

/** Recordatorio por email de los turnos de mañana */
async function recordatoriosTurnos(usuario = null) {
  if (!mailer.configurado()) return { enviados: 0 };
  const manana = sumarDias(hoyISO(), 1);
  const turnos = await db('turnos as t')
    .join('clientes as c', 'c.id', 't.cliente_id')
    .whereIn('t.estado', ['pendiente', 'confirmado'])
    .whereNull('t.recordatorio_at')
    .whereNotNull('c.email')
    // Argentina no tiene horario de verano: UTC-3 fijo
    .whereBetween('t.inicio', [new Date(`${manana}T00:00:00-03:00`), new Date(`${manana}T23:59:59-03:00`)])
    .select('t.id');
  let enviados = 0;
  for (const t of turnos) {
    try {
      const a = await preparar('turno', t.id);
      await enviarEmail({ ...a, destino: a.email, adjuntar: false }, usuario);
      await db('turnos').where({ id: t.id }).update({ recordatorio_at: new Date() });
      enviados++;
    } catch (e) {
      logger.warn(`Recordatorio turno ${t.id}: ${e.message}`);
    }
  }
  return { enviados };
}

/**
 * Programador simple: una vez por día, desde la hora configurada, manda los
 * avisos automáticos si están activados. Corre dentro del mismo proceso.
 */
let programado = null;
function iniciarProgramador() {
  if (programado) return;
  const revisar = async () => {
    try {
      const cfg = await config.obtener('avisos', {});
      if (!cfg.automaticos || !mailer.configurado()) return;
      const hoy = hoyISO();
      const hora = Number(new Date().toLocaleString('en-US', { timeZone: TZ, hour: 'numeric', hour12: false }));
      if (cfg.ultimo_envio === hoy || hora < Number(cfg.hora ?? 9)) return;
      await config.guardar('avisos', { ...cfg, ultimo_envio: hoy });
      const m = await avisosMasivos('mantenimiento', cfg);
      const d = await avisosMasivos('documentos', cfg);
      const t = cfg.recordar_turnos !== false ? await recordatoriosTurnos() : { enviados: 0 };
      logger.info(`Avisos automáticos: mantenimiento ${m.enviados}, documentación ${d.enviados}, turnos ${t.enviados}`);
    } catch (e) {
      logger.error('Avisos automáticos', e);
    }
  };
  programado = setInterval(revisar, 15 * 60 * 1000);
  programado.unref();
  setTimeout(revisar, 60 * 1000).unref();
}

module.exports = {
  TIPOS,
  PLANTILLAS,
  plantillas,
  guardarPlantillas,
  completar,
  preparar,
  registrarWhatsapp,
  enviarEmail,
  historial,
  avisosMasivos,
  recordatoriosTurnos,
  iniciarProgramador,
  smtpConfigurado: mailer.configurado,
};
