const P = require('../../utils/pdf');
const { MEDIOS } = require('./caja.service');

const condicionIva = {
  consumidor_final: 'Consumidor final',
  responsable_inscripto: 'Responsable inscripto',
  monotributo: 'Monotributo',
  exento: 'Exento',
  no_responsable: 'No responsable',
};

function medioTexto(p) {
  let t = MEDIOS[p.medio] || p.medio;
  if (p.medio === 'credito' && p.cuotas > 1) t += ` (${p.cuotas} cuotas)`;
  if (p.referencia) t += ` · ${p.referencia}`;
  if (p.fecha_cheque) t += ` · vence ${P.fmt.fecha(p.fecha_cheque)}`;
  return t;
}

/** Recibo de un cobro (puede tener varios medios) */
function dibujarRecibo(doc, r, ctx) {
  P.encabezado(doc, ctx, 'RECIBO', `N° ${String(r.numero).padStart(8, '0')}`, P.fmt.fecha(r.fecha, true));
  if (r.anulado) {
    doc.save().fontSize(60).fillColor('#dc2626').opacity(0.15).rotate(-30, { origin: [300, 400] }).text('ANULADO', 120, 380).restore();
    doc.opacity(1);
  }
  P.seccion(doc, 'Recibimos de');
  P.datos(
    doc,
    [
      ['Cliente', r.pagador === 'aseguradora' ? `${r.aseguradora} (aseguradora) por cuenta de ${r.cliente}` : r.cliente],
      ['Documento', r.doc],
      ['Orden de trabajo', r.orden_numero ? `OT #${r.orden_numero}` : 'Pago a cuenta corriente'],
      ['Vehículo', r.vehiculo],
    ],
    2
  );
  P.seccion(doc, 'Detalle del pago');
  P.tabla(
    doc,
    [
      { titulo: 'Medio de pago', ancho: 6 },
      { titulo: 'Importe', ancho: 2, align: 'right' },
    ],
    r.pagos.map((p) => [medioTexto(p), P.fmt.dinero(p.monto)])
  );
  P.totales(doc, [['Total recibido', P.fmt.dinero(r.total), true]]);
  if (r.saldo) {
    const s = r.pagador === 'aseguradora' ? r.saldo.aseguradora : r.saldo.cliente;
    if (s) P.parrafo(doc, s.saldo > 0.01 ? `Saldo pendiente de la orden: ${P.fmt.dinero(s.saldo)}` : 'La orden quedó saldada.');
  }
  if (r.notas) P.parrafo(doc, r.notas);
  P.parrafo(doc, `Atendido por ${r.usuario || '-'}. Documento no válido como factura.`);
}

/** Comprobante interno (X) de una orden */
function dibujarComprobante(doc, c, ctx) {
  const nro = `${String(c.punto_venta).padStart(4, '0')}-${String(c.numero).padStart(8, '0')}`;
  P.encabezado(doc, ctx, `COMPROBANTE ${c.tipo}`, `N° ${nro}`, P.fmt.fecha(c.fecha));
  if (c.estado === 'anulado') {
    doc.save().fontSize(60).fillColor('#dc2626').opacity(0.15).rotate(-30, { origin: [300, 400] }).text('ANULADO', 120, 380).restore();
    doc.opacity(1);
  }
  P.seccion(doc, c.pagador === 'aseguradora' ? 'Aseguradora' : 'Cliente');
  P.datos(
    doc,
    [
      [c.pagador === 'aseguradora' ? 'Aseguradora' : 'Razón social / nombre', c.pagador === 'aseguradora' ? c.aseguradora : c.cliente],
      [c.pagador === 'aseguradora' ? 'Asegurado' : 'Documento', c.pagador === 'aseguradora' ? c.cliente : c.doc_numero ? `${c.doc_tipo || ''} ${c.doc_numero}` : null],
      ['Condición frente al IVA', c.pagador === 'aseguradora' ? null : condicionIva[c.condicion_iva] || c.condicion_iva],
      ['Domicilio', c.pagador === 'aseguradora' ? null : [c.direccion, c.localidad].filter(Boolean).join(', ') || null],
      ['Orden / vehículo', c.orden_numero ? `OT #${c.orden_numero}${c.dominio ? ` · ${c.dominio} ${c.marca} ${c.modelo}` : ''}` : null],
      ['Siniestro', c.nro_siniestro ? `N° ${c.nro_siniestro}` : null],
    ],
    2
  );
  if (c.items.length) {
    P.seccion(doc, 'Detalle de la orden');
    P.tabla(
      doc,
      [
        { titulo: 'Descripción', ancho: 5 },
        { titulo: 'Cant.', ancho: 0.8, align: 'right' },
        { titulo: 'P. unit.', ancho: 1.5, align: 'right' },
        { titulo: 'IVA', ancho: 0.8, align: 'right' },
        { titulo: 'Subtotal', ancho: 1.6, align: 'right' },
      ],
      c.items.map((i) => [i.descripcion, P.fmt.num(i.cantidad), P.fmt.dinero(i.precio_unitario), `${P.fmt.num(i.alicuota_iva)}%`, P.fmt.dinero(i.subtotal)])
    );
  }
  P.totales(doc, [
    ['Neto gravado', P.fmt.dinero(c.neto)],
    ['IVA', P.fmt.dinero(c.iva)],
    [c.pagador === 'aseguradora' ? 'Total a cargo de la aseguradora' : 'Total', P.fmt.dinero(c.total), true],
  ]);
  if (c.observaciones) P.parrafo(doc, c.observaciones);
  P.parrafo(doc, 'Comprobante interno. No válido como factura.');
}

/** Cierre de caja */
function dibujarCaja(doc, c, ctx) {
  P.encabezado(doc, ctx, 'CIERRE DE CAJA', P.fmt.fecha(c.fecha), c.estado === 'cerrada' ? `Cerrada ${P.fmt.fecha(c.fecha_cierre, true)}` : 'ABIERTA');
  P.datos(
    doc,
    [
      ['Abrió', c.abierta_por_nombre],
      ['Cerró', c.cerrada_por_nombre],
      ['Monto de apertura', P.fmt.dinero(c.monto_apertura)],
      ['Total cobrado', P.fmt.dinero(c.resumen.total_cobrado)],
    ],
    2
  );
  P.seccion(doc, 'Cobrado por medio de pago');
  P.tabla(
    doc,
    [
      { titulo: 'Medio', ancho: 5 },
      { titulo: 'Importe', ancho: 2, align: 'right' },
    ],
    Object.entries(c.resumen.por_medio).map(([m, v]) => [MEDIOS[m] || m, P.fmt.dinero(v)])
  );
  if (c.movimientos.length) {
    P.seccion(doc, 'Ingresos y egresos');
    P.tabla(
      doc,
      [
        { titulo: 'Concepto', ancho: 5 },
        { titulo: 'Medio', ancho: 2 },
        { titulo: 'Importe', ancho: 2, align: 'right' },
      ],
      c.movimientos.map((m) => [m.concepto, MEDIOS[m.medio] || m.medio, `${m.tipo === 'egreso' ? '-' : ''}${P.fmt.dinero(m.monto)}`])
    );
  }
  const filas = [['Efectivo esperado', P.fmt.dinero(c.resumen.efectivo_esperado)]];
  if (c.estado === 'cerrada') {
    filas.push(['Efectivo contado', P.fmt.dinero(c.monto_declarado)]);
    filas.push(['Diferencia', P.fmt.dinero(c.diferencia), true]);
  }
  P.totales(doc, filas);
  const activos = c.cobros.filter((x) => !x.anulado);
  if (activos.length) {
    P.seccion(doc, 'Cobros');
    P.tabla(
      doc,
      [
        { titulo: 'Recibo', ancho: 1.2 },
        { titulo: 'Cliente', ancho: 3.5 },
        { titulo: 'OT', ancho: 1 },
        { titulo: 'Medio', ancho: 2 },
        { titulo: 'Importe', ancho: 1.8, align: 'right' },
      ],
      activos.map((x) => [x.numero, x.cliente, x.orden_numero ? `#${x.orden_numero}` : 'a cta.', MEDIOS[x.medio], P.fmt.dinero(x.monto)])
    );
  }
  if (c.notas) {
    P.seccion(doc, 'Notas');
    P.parrafo(doc, c.notas);
  }
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** Resumen mensual de cuenta corriente (para la flota) */
function dibujarResumen(doc, r, ctx) {
  const [a, m] = r.mes.split('-').map(Number);
  P.encabezado(doc, ctx, 'RESUMEN DE CUENTA', `${MESES[m - 1]} ${a}`, `Emitido ${P.fmt.fecha(new Date().toISOString())}`);
  P.datos(
    doc,
    [
      ['Cliente', r.cliente.nombre],
      ['Documento', r.cliente.doc_numero ? `${r.cliente.doc_tipo || ''} ${r.cliente.doc_numero}` : null],
      ['Plazo de pago', r.cliente.dias_cc ? `${r.cliente.dias_cc} días` : 'Contado'],
      ['Límite de crédito', Number(r.cliente.limite_credito) ? P.fmt.dinero(r.cliente.limite_credito) : null],
    ],
    2
  );
  P.seccion(doc, 'Movimientos del mes');
  P.tabla(
    doc,
    [
      { titulo: 'Fecha', ancho: 1.2 },
      { titulo: 'Concepto', ancho: 4 },
      { titulo: 'Vence', ancho: 1.2 },
      { titulo: 'Debe', ancho: 1.5, align: 'right' },
      { titulo: 'Haber', ancho: 1.5, align: 'right' },
      { titulo: 'Saldo', ancho: 1.6, align: 'right' },
    ],
    [
      ['', 'Saldo anterior', '', '', '', P.fmt.dinero(r.saldo_anterior)],
      ...r.movimientos.map((x) => [
        P.fmt.fecha(x.fecha),
        [x.concepto, x.dominio && `${x.dominio} ${x.marca} ${x.modelo}`, x.centro_costo].filter(Boolean).join(' · '),
        x.fecha_vencimiento ? P.fmt.fecha(x.fecha_vencimiento) : '',
        x.tipo === 'debito' ? P.fmt.dinero(x.monto) : '',
        x.tipo === 'credito' ? P.fmt.dinero(x.monto) : '',
        P.fmt.dinero(x.saldo),
      ]),
    ]
  );
  P.totales(doc, [
    ['Total del mes (debe)', P.fmt.dinero(r.debitos_mes)],
    ['Pagos del mes', P.fmt.dinero(r.creditos_mes)],
    ['Saldo al cierre del mes', P.fmt.dinero(r.saldo_final), true],
    ['Saldo a hoy', P.fmt.dinero(r.saldo)],
    ['Vencido a hoy', P.fmt.dinero(r.vencido)],
  ]);
}

module.exports = { dibujarRecibo, dibujarComprobante, dibujarCaja, dibujarResumen };
