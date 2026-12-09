/**
 * Reportes. Todos devuelven { titulo, columnas, filas, totales? } para que
 * el frontend los muestre con la misma tabla y se exporten a CSV (Excel).
 * Se toman las órdenes ENTREGADAS dentro del período (fecha de entrega).
 */
const db = require('../../db/knex');
const { hoyISO, sumarDias } = require('../../utils/fechas');
const mantenimiento = require('../mantenimiento/mantenimiento.service');

const redondear = (n, d = 2) => Math.round(Number(n || 0) * 10 ** d) / 10 ** d;
const col = (clave, titulo, tipo = 'texto') => ({ clave, titulo, tipo });

/** Rango en hora argentina → objetos Date para comparar con DATETIME */
function rango({ desde, hasta }) {
  const h = hasta || hoyISO();
  const d = desde || sumarDias(h, -30);
  return { desde: d, hasta: h, ini: new Date(`${d}T00:00:00-03:00`), fin: new Date(`${h}T23:59:59-03:00`) };
}

/** Órdenes entregadas en el período */
const entregadas = (r) =>
  db('ordenes as o')
    .join('estados_orden as e', 'e.id', 'o.estado_id')
    .where('e.codigo', 'entregado')
    .whereBetween('o.fecha_entrega', [r.ini, r.fin]);

const sumaTipo = (tipo) => db.raw(`COALESCE(SUM(CASE WHEN i.tipo = '${tipo}' THEN i.subtotal ELSE 0 END), 0) as ${tipo}`);

function totalesDe(filas, claves) {
  const t = {};
  for (const k of claves) t[k] = redondear(filas.reduce((s, f) => s + Number(f[k] || 0), 0));
  return t;
}

// ---------------------------------------------------------------- facturación
async function facturacion(p) {
  const r = rango(p);
  const agrupar = p.agrupar || 'mes';
  const exprGrupo = {
    mes: "DATE_FORMAT(o.fecha_entrega, '%Y-%m')",
    familia: 'f.nombre',
    tipo: 'o.tipo',
    cliente: 'c.nombre',
  }[agrupar];
  const base = entregadas(r).join('vehiculos as v', 'v.id', 'o.vehiculo_id').join('familias_vehiculo as f', 'f.id', 'v.familia_id').join('clientes as c', 'c.id', 'o.cliente_id');
  if (p.familia) base.where('f.codigo', p.familia);
  const [porGrupo, porTipoItem] = await Promise.all([
    base
      .clone()
      .groupByRaw(exprGrupo)
      .select(db.raw(`${exprGrupo} as grupo`))
      .count({ ordenes: 'o.id' })
      .sum({ neto: 'o.subtotal', iva: 'o.iva', total: 'o.total' })
      .orderByRaw(agrupar === 'mes' ? 'grupo' : 'total DESC'),
    base
      .clone()
      .join('orden_items as i', 'i.orden_id', 'o.id')
      .groupByRaw(exprGrupo)
      .select(db.raw(`${exprGrupo} as grupo`), sumaTipo('mano_obra'), sumaTipo('repuesto'), sumaTipo('tercero')),
  ]);
  const TIPOS = { service: 'Service', reparacion: 'Reparación', diagnostico: 'Diagnóstico', garantia: 'Garantía', siniestro: 'Siniestro', auxilio: 'Auxilio' };
  const filas = porGrupo.map((g) => {
    const t = porTipoItem.find((x) => x.grupo === g.grupo) || {};
    return {
      grupo: agrupar === 'tipo' ? TIPOS[g.grupo] || g.grupo : g.grupo,
      ordenes: Number(g.ordenes),
      mano_obra: redondear(t.mano_obra),
      repuesto: redondear(t.repuesto),
      tercero: redondear(t.tercero),
      neto: redondear(g.neto),
      iva: redondear(g.iva),
      total: redondear(g.total),
      ticket: redondear(Number(g.total) / Number(g.ordenes)),
    };
  });
  const nombre = { mes: 'Mes', familia: 'Familia', tipo: 'Tipo de orden', cliente: 'Cliente' }[agrupar];
  return {
    titulo: `Facturación por ${nombre.toLowerCase()}`,
    ...r,
    columnas: [
      col('grupo', nombre),
      col('ordenes', 'Órdenes', 'numero'),
      col('mano_obra', 'Mano de obra', 'dinero'),
      col('repuesto', 'Repuestos', 'dinero'),
      col('tercero', 'Terceros', 'dinero'),
      col('neto', 'Neto', 'dinero'),
      col('iva', 'IVA', 'dinero'),
      col('total', 'Total', 'dinero'),
      col('ticket', 'Ticket promedio', 'dinero'),
    ],
    filas,
    totales: { grupo: 'Total', ...totalesDe(filas, ['ordenes', 'mano_obra', 'repuesto', 'tercero', 'neto', 'iva', 'total']) },
    grafico: { etiqueta: 'grupo', valor: 'total' },
  };
}

// ---------------------------------------------------------------- mecánicos
async function mecanicos(p) {
  const r = rango(p);
  const [usuarios, tiempos, mo, ordenes] = await Promise.all([
    db('usuarios').whereIn('rol', ['mecanico', 'jefe_taller']).select('id', 'nombre', 'activo'),
    db('orden_tiempos').whereBetween('inicio', [r.ini, r.fin]).whereNotNull('minutos').groupBy('mecanico_id').select('mecanico_id').sum({ minutos: 'minutos' }),
    entregadas(r)
      .join('orden_items as i', 'i.orden_id', 'o.id')
      .where('i.tipo', 'mano_obra')
      .whereNotNull('i.mecanico_id')
      .groupBy('i.mecanico_id')
      .select('i.mecanico_id')
      .sum({ horas: 'i.cantidad', monto: 'i.subtotal' }),
    entregadas(r).join('orden_mecanicos as om', 'om.orden_id', 'o.id').groupBy('om.usuario_id').select('om.usuario_id').countDistinct({ n: 'o.id' }),
  ]);
  const filas = usuarios
    .map((u) => {
      const t = tiempos.find((x) => x.mecanico_id === u.id);
      const m = mo.find((x) => x.mecanico_id === u.id);
      const o = ordenes.find((x) => x.usuario_id === u.id);
      const horasTrab = redondear(Number(t?.minutos || 0) / 60, 1);
      const horasFact = redondear(m?.horas || 0, 1);
      return {
        mecanico: u.nombre + (u.activo ? '' : ' (inactivo)'),
        ordenes: Number(o?.n || 0),
        horas_trabajadas: horasTrab,
        horas_facturadas: horasFact,
        eficiencia: horasTrab ? redondear((horasFact / horasTrab) * 100, 0) : null,
        mano_obra: redondear(m?.monto || 0),
        por_hora: horasTrab ? redondear(Number(m?.monto || 0) / horasTrab) : null,
      };
    })
    .filter((f) => f.ordenes || f.horas_trabajadas || f.horas_facturadas)
    .sort((a, b) => b.mano_obra - a.mano_obra);
  return {
    titulo: 'Productividad por mecánico',
    ...r,
    nota: 'Horas trabajadas: las registradas con el cronómetro de la orden. Horas facturadas: la mano de obra asignada al mecánico en órdenes entregadas.',
    columnas: [
      col('mecanico', 'Mecánico'),
      col('ordenes', 'Órdenes', 'numero'),
      col('horas_trabajadas', 'Horas trabajadas', 'numero'),
      col('horas_facturadas', 'Horas facturadas', 'numero'),
      col('eficiencia', 'Eficiencia', 'porcentaje'),
      col('mano_obra', 'Mano de obra facturada', 'dinero'),
      col('por_hora', 'Facturado por hora trabajada', 'dinero'),
    ],
    filas,
    totales: { mecanico: 'Total', ...totalesDe(filas, ['ordenes', 'horas_trabajadas', 'horas_facturadas', 'mano_obra']) },
    grafico: { etiqueta: 'mecanico', valor: 'horas_trabajadas' },
  };
}

// ---------------------------------------------------------------- rentabilidad por orden
async function rentabilidad(p) {
  const r = rango(p);
  const filas = (
    await entregadas(r)
      .join('clientes as c', 'c.id', 'o.cliente_id')
      .join('vehiculos as v', 'v.id', 'o.vehiculo_id')
      .leftJoin('orden_items as i', 'i.orden_id', 'o.id')
      .groupBy('o.id', 'o.numero', 'o.fecha_entrega', 'o.tipo', 'o.subtotal', 'c.nombre', 'v.dominio', 'v.marca', 'v.modelo')
      .select('o.id', 'o.numero', 'o.fecha_entrega', 'o.subtotal', 'c.nombre as cliente', 'v.dominio', 'v.marca', 'v.modelo', db.raw('COALESCE(SUM(i.cantidad * i.costo_unitario), 0) as costo'))
      .orderBy('o.fecha_entrega', 'desc')
  ).map((o) => {
    const neto = Number(o.subtotal);
    const costo = redondear(o.costo);
    return {
      id: o.id,
      orden: `#${o.numero}`,
      fecha: String(new Date(o.fecha_entrega).toISOString()).slice(0, 10),
      cliente: o.cliente,
      vehiculo: `${o.dominio || 'S/D'} · ${o.marca} ${o.modelo}`,
      neto,
      costo,
      margen: redondear(neto - costo),
      margen_pct: neto ? redondear(((neto - costo) / neto) * 100, 1) : null,
    };
  });
  const t = totalesDe(filas, ['neto', 'costo', 'margen']);
  return {
    titulo: 'Rentabilidad por orden',
    ...r,
    nota: 'Costo: repuestos y trabajos de terceros al costo cargado en la orden. La mano de obra propia no tiene costo cargado.',
    columnas: [
      col('orden', 'Orden'),
      col('fecha', 'Entregada', 'fecha'),
      col('cliente', 'Cliente'),
      col('vehiculo', 'Vehículo'),
      col('neto', 'Neto', 'dinero'),
      col('costo', 'Costo', 'dinero'),
      col('margen', 'Margen', 'dinero'),
      col('margen_pct', 'Margen %', 'porcentaje'),
    ],
    filas,
    totales: { orden: 'Total', ...t, margen_pct: t.neto ? redondear((t.margen / t.neto) * 100, 1) : null },
    enlace: { clave: 'id', ruta: '/ordenes/' },
  };
}

// ---------------------------------------------------------------- costo por vehículo / flota
async function costoVehiculo(p) {
  const r = rango(p);
  const q = entregadas(r)
    .join('vehiculos as v', 'v.id', 'o.vehiculo_id')
    .join('clientes as c', 'c.id', 'v.cliente_id')
    .leftJoin('centros_costo as cc', 'cc.id', 'o.centro_costo_id')
    .groupBy('v.id', 'v.dominio', 'v.marca', 'v.modelo', 'c.nombre')
    .select('v.id', 'v.dominio', 'v.marca', 'v.modelo', 'c.nombre as cliente')
    .count({ ordenes: 'o.id' })
    .sum({ neto: 'o.subtotal', total: 'o.total' })
    .orderBy('total', 'desc');
  if (p.cliente_id) q.where('v.cliente_id', p.cliente_id);
  if (p.clientes_ids) q.whereIn('v.cliente_id', p.clientes_ids);
  if (p.centro_costo_id) q.where('o.centro_costo_id', p.centro_costo_id);
  if (p.vehiculo_id) q.where('v.id', p.vehiculo_id);
  const vehs = await q;
  const ids = vehs.map((v) => v.id);
  // Uso en el período: diferencia entre la primera y la última lectura
  const lecturas = ids.length
    ? await db('lecturas')
        .whereIn('vehiculo_id', ids)
        .whereBetween('fecha', [r.ini, r.fin])
        .groupBy('vehiculo_id')
        .select('vehiculo_id', db.raw('MAX(km) - MIN(km) as km'), db.raw('MAX(horas) - MIN(horas) as horas'))
    : [];
  const filas = vehs.map((v) => {
    const l = lecturas.find((x) => x.vehiculo_id === v.id) || {};
    const km = Number(l.km) || null;
    const hs = Number(l.horas) || null;
    return {
      id: v.id,
      vehiculo: `${v.dominio || 'S/D'} · ${v.marca} ${v.modelo}`,
      cliente: v.cliente,
      ordenes: Number(v.ordenes),
      neto: redondear(v.neto),
      total: redondear(v.total),
      km,
      costo_km: km ? redondear(Number(v.neto) / km) : null,
      horas: hs,
      costo_hora: hs ? redondear(Number(v.neto) / hs) : null,
    };
  });
  return {
    titulo: 'Costo de mantenimiento por vehículo',
    ...r,
    nota: 'Km y horas: uso registrado en el período (diferencia entre la primera y la última lectura). Costo por km/hora calculado sobre el neto.',
    columnas: [
      col('vehiculo', 'Vehículo'),
      col('cliente', 'Cliente / flota'),
      col('ordenes', 'Órdenes', 'numero'),
      col('neto', 'Neto', 'dinero'),
      col('total', 'Total con IVA', 'dinero'),
      col('km', 'Km recorridos', 'numero'),
      col('costo_km', 'Costo por km', 'dinero'),
      col('horas', 'Horas de uso', 'numero'),
      col('costo_hora', 'Costo por hora', 'dinero'),
    ],
    filas,
    totales: { vehiculo: 'Total', ...totalesDe(filas, ['ordenes', 'neto', 'total', 'km']) },
    enlace: { clave: 'id', ruta: '/vehiculos/' },
    grafico: { etiqueta: 'vehiculo', valor: 'neto' },
  };
}

/** Costo agrupado por flota (cliente empresa) */
async function costoFlota(p) {
  const base = await costoVehiculo(p);
  const r = rango(p);
  const filas = (
    await entregadas(r)
      .join('clientes as c', 'c.id', 'o.cliente_id')
      .where('c.tipo', 'empresa')
      .groupBy('c.id', 'c.nombre')
      .select('c.id', 'c.nombre as cliente')
      .countDistinct({ vehiculos: 'o.vehiculo_id' })
      .count({ ordenes: 'o.id' })
      .sum({ neto: 'o.subtotal', total: 'o.total' })
      .orderBy('total', 'desc')
  ).map((f) => {
    const vs = base.filas.filter((v) => v.cliente === f.cliente);
    const km = vs.reduce((s, v) => s + (v.km || 0), 0);
    return {
      id: f.id,
      cliente: f.cliente,
      vehiculos: Number(f.vehiculos),
      ordenes: Number(f.ordenes),
      neto: redondear(f.neto),
      total: redondear(f.total),
      por_vehiculo: redondear(Number(f.neto) / Number(f.vehiculos)),
      km: km || null,
      costo_km: km ? redondear(vs.reduce((s, v) => s + (v.km ? v.neto : 0), 0) / km) : null,
    };
  });
  return {
    titulo: 'Costo de mantenimiento por flota',
    ...r,
    columnas: [
      col('cliente', 'Flota'),
      col('vehiculos', 'Vehículos atendidos', 'numero'),
      col('ordenes', 'Órdenes', 'numero'),
      col('neto', 'Neto', 'dinero'),
      col('total', 'Total con IVA', 'dinero'),
      col('por_vehiculo', 'Promedio por vehículo', 'dinero'),
      col('km', 'Km recorridos', 'numero'),
      col('costo_km', 'Costo por km', 'dinero'),
    ],
    filas,
    totales: { cliente: 'Total', ...totalesDe(filas, ['vehiculos', 'ordenes', 'neto', 'total']) },
    enlace: { clave: 'id', ruta: '/clientes/' },
  };
}

// ---------------------------------------------------------------- DTC
async function dtc(p) {
  const r = rango(p);
  const q = db('orden_dtc as d')
    .join('ordenes as o', 'o.id', 'd.orden_id')
    .join('vehiculos as v', 'v.id', 'o.vehiculo_id')
    .whereBetween('o.fecha_ingreso', [r.ini, r.fin])
    .groupBy('d.codigo', 'v.marca', 'v.modelo')
    .select('d.codigo', 'v.marca', 'v.modelo', db.raw('MAX(d.descripcion) as descripcion'), db.raw('MAX(d.sistema) as sistema'))
    .count({ veces: 'd.id' })
    .orderBy('veces', 'desc')
    .limit(200);
  if (p.marca) q.where('v.marca', p.marca);
  const filas = (await q).map((f) => ({ ...f, veces: Number(f.veces) }));
  return {
    titulo: 'Códigos de falla (DTC) más frecuentes',
    ...r,
    columnas: [col('codigo', 'Código'), col('descripcion', 'Descripción'), col('sistema', 'Sistema'), col('marca', 'Marca'), col('modelo', 'Modelo'), col('veces', 'Veces', 'numero')],
    filas,
    grafico: { etiqueta: 'codigo', valor: 'veces' },
  };
}

// ---------------------------------------------------------------- repuestos y servicios
async function repuestos(p) {
  const r = rango(p);
  const filas = (
    await entregadas(r)
      .join('orden_items as i', 'i.orden_id', 'o.id')
      .leftJoin('repuestos as rp', 'rp.id', 'i.repuesto_id')
      .where('i.tipo', 'repuesto')
      .groupByRaw('COALESCE(i.repuesto_id, i.descripcion)')
      .select(db.raw('MAX(rp.codigo_interno) as codigo'), db.raw('MAX(COALESCE(rp.descripcion, i.descripcion)) as descripcion'))
      .sum({ cantidad: 'i.cantidad', monto: 'i.subtotal' })
      .select(db.raw('SUM(i.subtotal - i.cantidad * i.costo_unitario) as margen'))
      .count({ ordenes: 'o.id' })
      .orderBy('monto', 'desc')
      .limit(200)
  ).map((f) => ({ ...f, cantidad: redondear(f.cantidad), monto: redondear(f.monto), margen: redondear(f.margen), ordenes: Number(f.ordenes) }));
  return {
    titulo: 'Repuestos más vendidos',
    ...r,
    columnas: [col('codigo', 'Código'), col('descripcion', 'Repuesto'), col('cantidad', 'Cantidad', 'numero'), col('ordenes', 'Órdenes', 'numero'), col('monto', 'Vendido (neto)', 'dinero'), col('margen', 'Margen', 'dinero')],
    filas,
    totales: { codigo: 'Total', ...totalesDe(filas, ['monto', 'margen']) },
    grafico: { etiqueta: 'descripcion', valor: 'monto' },
  };
}

async function servicios(p) {
  const r = rango(p);
  const filas = (
    await entregadas(r)
      .join('orden_items as i', 'i.orden_id', 'o.id')
      .join('servicios_catalogo as s', 's.id', 'i.servicio_id')
      .groupBy('s.id', 's.nombre', 's.horas_estandar')
      .select('s.nombre as servicio', 's.horas_estandar')
      .countDistinct({ veces: 'o.id' })
      .sum({ horas: 'i.cantidad', monto: 'i.subtotal' })
      .orderBy('veces', 'desc')
      .limit(200)
  ).map((f) => ({ servicio: f.servicio, veces: Number(f.veces), horas_estandar: Number(f.horas_estandar), horas: redondear(f.horas, 1), monto: redondear(f.monto) }));
  return {
    titulo: 'Servicios más realizados',
    ...r,
    columnas: [col('servicio', 'Servicio'), col('veces', 'Veces', 'numero'), col('horas_estandar', 'Tiempo estándar (h)', 'numero'), col('horas', 'Horas facturadas', 'numero'), col('monto', 'Facturado (neto)', 'dinero')],
    filas,
    totales: { servicio: 'Total', ...totalesDe(filas, ['veces', 'horas', 'monto']) },
    grafico: { etiqueta: 'servicio', valor: 'veces' },
  };
}

// ---------------------------------------------------------------- neumáticos
async function neumaticos(p) {
  const q = db('neumaticos as n')
    .leftJoin('vehiculos as v', 'v.id', 'n.vehiculo_id')
    .select('n.marca', 'n.modelo', 'n.medida', 'n.estado', 'n.km_acumulados', 'n.km_montaje', 'n.profundidad_inicial', 'n.profundidad_actual', 'n.cant_recapados', 'v.km_actual');
  if (p.cliente_id) q.where('n.cliente_id', p.cliente_id);
  if (p.clientes_ids) q.whereIn('n.cliente_id', p.clientes_ids);
  const rows = await q;
  const grupos = new Map();
  for (const n of rows) {
    const clave = `${n.marca || 'Sin marca'}|${n.modelo || ''}|${n.medida}`;
    if (!grupos.has(clave)) grupos.set(clave, { marca: n.marca || 'Sin marca', modelo: n.modelo || '', medida: n.medida, cubiertas: 0, descartadas: 0, km: 0, mm: 0, conMm: 0, recapados: 0 });
    const g = grupos.get(clave);
    const enUso = n.estado === 'montado' && n.km_montaje != null && n.km_actual != null ? Math.max(0, n.km_actual - n.km_montaje) : 0;
    const km = Number(n.km_acumulados) + enUso;
    g.cubiertas++;
    g.km += km;
    g.recapados += Number(n.cant_recapados);
    if (n.estado === 'descartado') g.descartadas++;
    if (n.profundidad_inicial != null && n.profundidad_actual != null && km > 0 && !n.cant_recapados) {
      const gastado = Number(n.profundidad_inicial) - Number(n.profundidad_actual);
      if (gastado > 0) {
        g.mm += gastado;
        g.conMm += km;
      }
    }
  }
  const filas = [...grupos.values()]
    .map((g) => ({
      marca: g.marca,
      modelo: g.modelo,
      medida: g.medida,
      cubiertas: g.cubiertas,
      descartadas: g.descartadas,
      recapados: g.recapados,
      km_promedio: Math.round(g.km / g.cubiertas),
      km_por_mm: g.mm ? Math.round(g.conMm / g.mm) : null,
    }))
    .sort((a, b) => b.km_promedio - a.km_promedio);
  return {
    titulo: 'Rendimiento de neumáticos',
    nota: 'Km por cubierta: acumulados + los del montaje actual. Km por mm: cuánto recorre por cada milímetro de dibujo gastado (sin contar recapadas). Más es mejor.',
    columnas: [
      col('marca', 'Marca'),
      col('modelo', 'Modelo'),
      col('medida', 'Medida'),
      col('cubiertas', 'Cubiertas', 'numero'),
      col('descartadas', 'Descartadas', 'numero'),
      col('recapados', 'Recapados', 'numero'),
      col('km_promedio', 'Km promedio por cubierta', 'numero'),
      col('km_por_mm', 'Km por mm de dibujo', 'numero'),
    ],
    filas,
    grafico: { etiqueta: 'marca', valor: 'km_promedio' },
  };
}

// ---------------------------------------------------------------- clientes sin volver
async function clientesInactivos(p) {
  const meses = Number(p.meses) || 6;
  const limite = new Date(`${sumarDias(hoyISO(), -Math.round(meses * 30.4))}T00:00:00-03:00`);
  const filas = (
    await db('clientes as c')
      .join('ordenes as o', 'o.cliente_id', 'c.id')
      .where('c.activo', true)
      .groupBy('c.id', 'c.nombre', 'c.tipo', 'c.telefono', 'c.whatsapp', 'c.email')
      .having(db.raw('MAX(o.fecha_ingreso) < ?', [limite]))
      .select('c.id', 'c.nombre', 'c.tipo', 'c.telefono', 'c.whatsapp', 'c.email', db.raw('MAX(o.fecha_ingreso) as ultima'))
      .count({ ordenes: 'o.id' })
      .sum({ facturado: 'o.total' })
      .orderBy('ultima', 'desc')
      .limit(500)
  ).map((c) => ({
    id: c.id,
    cliente: c.nombre,
    tipo: c.tipo === 'empresa' ? 'Empresa' : 'Particular',
    telefono: c.whatsapp || c.telefono,
    email: c.email,
    ultima: new Date(c.ultima).toISOString().slice(0, 10),
    ordenes: Number(c.ordenes),
    facturado: redondear(c.facturado),
  }));
  return {
    titulo: `Clientes sin volver hace más de ${meses} meses`,
    columnas: [col('cliente', 'Cliente'), col('tipo', 'Tipo'), col('telefono', 'Teléfono'), col('email', 'Email'), col('ultima', 'Última visita', 'fecha'), col('ordenes', 'Órdenes', 'numero'), col('facturado', 'Facturado histórico', 'dinero')],
    filas,
    enlace: { clave: 'id', ruta: '/clientes/' },
  };
}

// ---------------------------------------------------------------- vencimientos de documentación
async function vencimientos(p) {
  const filas = [];
  for (let page = 1; page <= 10; page++) {
    const r = await mantenimiento.documentos({ estado: p.estado || 'alertas', cliente_id: p.cliente_id, page, pageSize: 100 });
    filas.push(...r.data);
    if (page >= r.pages) break;
  }
  return {
    titulo: 'Vencimientos de documentación',
    columnas: [
      col('dominio', 'Patente'),
      col('vehiculo', 'Vehículo'),
      col('cliente', 'Cliente'),
      col('tipo', 'Documento'),
      col('fecha_vencimiento', 'Vence', 'fecha'),
      col('dias', 'Días', 'numero'),
      col('telefono', 'Teléfono'),
    ],
    filas: filas.map((d) => ({ id: d.vehiculo_id, dominio: d.dominio, vehiculo: `${d.marca} ${d.modelo}`, cliente: d.cliente, tipo: d.tipo, fecha_vencimiento: d.fecha_vencimiento, dias: d.dias, telefono: d.whatsapp || d.telefono })),
    enlace: { clave: 'id', ruta: '/vehiculos/' },
  };
}

const REPORTES = {
  facturacion: { nombre: 'Facturación', fn: facturacion },
  mecanicos: { nombre: 'Productividad por mecánico', fn: mecanicos },
  rentabilidad: { nombre: 'Rentabilidad por orden', fn: rentabilidad },
  costo_vehiculo: { nombre: 'Costo por vehículo', fn: costoVehiculo },
  costo_flota: { nombre: 'Costo por flota', fn: costoFlota },
  servicios: { nombre: 'Servicios más realizados', fn: servicios },
  repuestos: { nombre: 'Repuestos más vendidos', fn: repuestos },
  dtc: { nombre: 'Fallas y códigos DTC', fn: dtc },
  neumaticos: { nombre: 'Rendimiento de neumáticos', fn: neumaticos },
  clientes_inactivos: { nombre: 'Clientes sin volver', fn: clientesInactivos },
  vencimientos: { nombre: 'Vencimientos de documentación', fn: vencimientos },
};

/** CSV para Excel en español: separador ";" y coma decimal, con BOM */
function aCsv(rep) {
  const celda = (v, tipo) => {
    if (v == null) return '';
    if (['dinero', 'numero', 'porcentaje'].includes(tipo) && typeof v === 'number') return String(v).replace('.', ',');
    const s = String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lineas = [rep.columnas.map((c) => celda(c.titulo)).join(';')];
  for (const f of rep.filas) lineas.push(rep.columnas.map((c) => celda(f[c.clave], c.tipo)).join(';'));
  if (rep.totales) lineas.push(rep.columnas.map((c) => celda(rep.totales[c.clave], c.tipo)).join(';'));
  return '﻿' + lineas.join('\r\n');
}

// ---------------------------------------------------------------- gráficos del tablero
async function graficosTablero() {
  const hoy = hoyISO();
  const desde12 = `${sumarDias(hoy, -335).slice(0, 7)}-01`;
  const r12 = rango({ desde: desde12, hasta: hoy });
  const rMes = rango({ desde: `${hoy.slice(0, 7)}-01`, hasta: hoy });
  const [porMes, porFamilia, serv, horas] = await Promise.all([
    entregadas(r12).select(db.raw("DATE_FORMAT(o.fecha_entrega, '%Y-%m') as mes")).sum({ total: 'o.subtotal' }).groupByRaw("DATE_FORMAT(o.fecha_entrega, '%Y-%m')").orderBy('mes'),
    entregadas(r12)
      .join('vehiculos as v', 'v.id', 'o.vehiculo_id')
      .join('familias_vehiculo as f', 'f.id', 'v.familia_id')
      .groupBy('f.codigo', 'f.nombre')
      .select('f.codigo', 'f.nombre')
      .sum({ total: 'o.subtotal' })
      .orderBy('total', 'desc'),
    servicios({ desde: r12.desde, hasta: hoy }),
    mecanicos({ desde: rMes.desde, hasta: hoy }),
  ]);
  // Completa los 12 meses aunque alguno no tenga ventas
  const meses = [];
  for (let i = 11; i >= 0; i--) {
    const [a, m] = hoy.split('-').map(Number);
    const d = new Date(Date.UTC(a, m - 1 - i, 1));
    meses.push(d.toISOString().slice(0, 7));
  }
  return {
    ingresosPorMes: meses.map((mes) => ({ mes, total: redondear(porMes.find((x) => x.mes === mes)?.total || 0) })),
    ingresosPorFamilia: porFamilia.map((f) => ({ codigo: f.codigo, nombre: f.nombre, total: redondear(f.total) })),
    serviciosTop: serv.filas.slice(0, 8).map((s) => ({ nombre: s.servicio, veces: s.veces })),
    horasPorMecanico: horas.filas.map((m) => ({ nombre: m.mecanico, horas: m.horas_trabajadas, facturadas: m.horas_facturadas })),
  };
}

module.exports = { REPORTES, aCsv, rango, costoVehiculo, neumaticos, graficosTablero };
