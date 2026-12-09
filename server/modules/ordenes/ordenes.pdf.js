const P = require('../../utils/pdf');
const SILUETAS = require('../../../shared/siluetas.json');

const TIPOS = { service: 'Service / preventivo', reparacion: 'Reparación', diagnostico: 'Diagnóstico', garantia: 'Garantía', siniestro: 'Siniestro', auxilio: 'Auxilio / a domicilio' };
const TIPO_ITEM = { mano_obra: 'Mano de obra', repuesto: 'Repuesto', tercero: 'Trabajo de terceros' };
const COMBUSTIBLE = { nafta: 'Nafta', diesel: 'Diésel', gnc: 'GNC', nafta_gnc: 'Nafta + GNC', hibrido: 'Híbrido', electrico: 'Eléctrico' };

function datosClienteVehiculo(doc, o) {
  const v = o.vehiculo;
  P.seccion(doc, 'Cliente y vehículo');
  P.datos(
    doc,
    [
      ['Cliente', o.cliente.nombre],
      ['Documento', [o.cliente.doc_tipo, o.cliente.doc_numero].filter(Boolean).join(' ')],
      ['Teléfono', o.cliente.telefono || o.cliente.whatsapp],
      ['Dominio', v.dominio],
      ['Vehículo', `${v.familia_nombre} · ${v.marca} ${v.modelo}${v.version ? ' ' + v.version : ''}`],
      ['Año / combustible', [v.anio, COMBUSTIBLE[v.combustible]].filter(Boolean).join(' · ')],
      ['VIN / chasis', v.vin],
      [v.usa_horas ? 'Km / horas de ingreso' : 'Km de ingreso', [o.km_ingreso != null && `${P.fmt.num(o.km_ingreso)} km`, o.horas_ingreso != null && `${P.fmt.num(o.horas_ingreso)} h`].filter(Boolean).join(' · ')],
      ['Ingreso', P.fmt.fecha(o.fecha_ingreso, true)],
    ],
    3
  );
}

async function dibujarOrden(doc, o, ctx) {
  P.encabezado(doc, ctx, 'ORDEN DE TRABAJO', `N° ${o.numero}`, `${TIPOS[o.tipo] || o.tipo} · ${o.estado}${o.prioridad !== 'normal' ? ` · Prioridad ${o.prioridad}` : ''}`);
  datosClienteVehiculo(doc, o);

  if (o.siniestro) {
    P.seccion(doc, 'Siniestro');
    P.datos(doc, [
      ['Aseguradora', o.siniestro.aseguradora],
      ['N° de siniestro', o.siniestro.nro_siniestro],
      ['Póliza', o.siniestro.poliza],
      ['Franquicia', o.precios_ocultos ? '-' : P.fmt.dinero(o.siniestro.franquicia)],
    ], 4);
  }

  if (o.problema_reportado) {
    P.seccion(doc, 'Problema reportado por el cliente');
    P.parrafo(doc, o.problema_reportado);
  }
  if (o.diagnostico) {
    P.seccion(doc, 'Diagnóstico técnico');
    P.parrafo(doc, o.diagnostico);
  }
  if (o.dtc.length) {
    P.seccion(doc, 'Códigos de falla (OBD / DTC)');
    P.tabla(
      doc,
      [{ titulo: 'Código', ancho: 1 }, { titulo: 'Descripción', ancho: 4 }, { titulo: 'Sistema', ancho: 1.5 }, { titulo: 'Estado', ancho: 1 }],
      o.dtc.map((d) => [d.codigo, d.descripcion || '', d.sistema || '', d.estado])
    );
  }

  if (o.items.length) {
    P.seccion(doc, 'Trabajos y repuestos');
    const conPrecios = !o.precios_ocultos;
    const cols = [
      { titulo: 'Tipo', ancho: 1.3 },
      { titulo: 'Descripción', ancho: 4.2 },
      { titulo: 'Cant.', ancho: 0.8, align: 'right' },
    ];
    if (conPrecios) cols.push({ titulo: 'Precio unit.', ancho: 1.4, align: 'right' }, { titulo: 'IVA', ancho: 0.7, align: 'right' }, { titulo: 'Subtotal', ancho: 1.5, align: 'right' });
    P.tabla(
      doc,
      cols,
      o.items.map((i) => {
        const fila = [
          TIPO_ITEM[i.tipo],
          `${i.descripcion}${i.codigo_interno ? ` (${i.codigo_interno})` : ''}${Number(i.descuento_pct) ? ` - desc. ${i.descuento_pct}%` : ''}`,
          `${P.fmt.num(i.cantidad)}${i.tipo === 'mano_obra' ? ' h' : ''}`,
        ];
        if (conPrecios) fila.push(P.fmt.dinero(i.precio_unitario), `${P.fmt.num(i.alicuota_iva)}%`, P.fmt.dinero(i.subtotal));
        return fila;
      })
    );
    if (conPrecios) {
      const filas = [['Subtotal (sin IVA)', P.fmt.dinero(o.subtotal)]];
      for (const [al, monto] of Object.entries(o.ivaPorAlicuota || {})) {
        if (Number(monto)) filas.push([`IVA ${P.fmt.num(al)}%`, P.fmt.dinero(monto)]);
      }
      filas.push(['TOTAL', P.fmt.dinero(o.total), true]);
      P.totales(doc, filas);
    }
  }

  if (o.recomendaciones || o.proximo_km || o.proxima_fecha || o.proximas_horas) {
    P.seccion(doc, 'Recomendaciones y próximo service');
    P.parrafo(doc, o.recomendaciones);
    const prox = [
      o.proximo_km && `${P.fmt.num(o.proximo_km)} km`,
      o.proximas_horas && `${P.fmt.num(o.proximas_horas)} h`,
      o.proxima_fecha && P.fmt.fecha(o.proxima_fecha),
    ].filter(Boolean);
    if (prox.length) P.parrafo(doc, `Próximo service: ${prox.join(' o ')} (lo que ocurra primero).`);
  }

  if (o.km_egreso != null || o.fecha_entrega) {
    P.seccion(doc, 'Egreso');
    P.datos(doc, [
      ['Fecha de entrega', P.fmt.fecha(o.fecha_entrega, true)],
      ['Km de egreso', o.km_egreso != null ? `${P.fmt.num(o.km_egreso)} km` : '-'],
      ['Horas de egreso', o.horas_egreso != null ? `${P.fmt.num(o.horas_egreso)} h` : '-'],
    ], 3);
  }

  if (o.mecanicos.length) {
    P.parrafo(doc, `Mecánico/s: ${o.mecanicos.map((m) => m.nombre).join(', ')}`);
  }

  // Firmas
  P.asegurarEspacio(doc, 80);
  doc.moveDown(3);
  const y = doc.y;
  const ancho = 200;
  doc.moveTo(P.MARGEN, y).lineTo(P.MARGEN + ancho, y).strokeColor(P.COLOR.suave).lineWidth(0.5).stroke();
  doc.moveTo(doc.page.width - P.MARGEN - ancho, y).lineTo(doc.page.width - P.MARGEN, y).stroke();
  doc.font('Helvetica').fontSize(8).fillColor(P.COLOR.suave);
  doc.text('Firma y aclaración del cliente', P.MARGEN, y + 4, { width: ancho, align: 'center' });
  doc.text('Por el taller', doc.page.width - P.MARGEN - ancho, y + 4, { width: ancho, align: 'center' });
}

/** Silueta con los daños marcados, escalada dentro de un rectángulo */
function dibujarSilueta(doc, codigo, danos, x, y, alto) {
  const s = SILUETAS[codigo] || SILUETAS.auto;
  const escala = alto / 400;
  doc.save();
  doc.translate(x, y).scale(escala);
  doc.lineWidth(2);
  for (const r of s.ruedas) doc.path(r).fillAndStroke('#cbd5e1', '#94a3b8');
  doc.path(s.contorno).fillAndStroke('#f8fafc', '#64748b');
  for (const d of s.detalles) doc.path(d).stroke('#94a3b8');
  doc.restore();

  danos.forEach((d, i) => {
    const cx = x + (d.x / 100) * 200 * escala;
    const cy = y + (d.y / 100) * 400 * escala;
    const color = SILUETAS.tiposDano[d.tipo]?.color || '#dc2626';
    doc.circle(cx, cy, 7).fill(color);
    doc.font('Helvetica-Bold').fontSize(7).fillColor('#ffffff').text(String(i + 1), cx - 7, cy - 3.5, { width: 14, align: 'center', lineBreak: false });
  });
}

async function dibujarRecepcion(doc, o, ctx) {
  const r = o.recepcion;
  P.encabezado(doc, ctx, 'CONSTANCIA DE INGRESO', `OT N° ${o.numero}`, P.fmt.fecha(r?.fecha || o.fecha_ingreso, true));
  datosClienteVehiculo(doc, o);

  if (o.problema_reportado) {
    P.seccion(doc, 'Motivo del ingreso');
    P.parrafo(doc, o.problema_reportado);
  }
  if (!r) {
    P.parrafo(doc, 'No se registró checklist de recepción para esta orden.');
    return;
  }

  // Checklist (izquierda) + silueta (derecha)
  P.seccion(doc, 'Estado al ingreso');
  const yInicio = doc.y;
  const anchoIzq = 310;
  // El ítem "nivel" (combustible) se muestra desde nivel_combustible
  const items = (r.checklist_items || []).filter((i) => i.tipo !== 'nivel');
  const valor = (it) => {
    const v = r.checklist_resultado?.[it.clave];
    if (v == null || v === '') return '-';
    if (v === true) return 'Sí';
    if (v === false) return 'No';
    return { ok: 'OK', mal: 'Con observaciones', si: 'Sí', no: 'No' }[v] || String(v);
  };
  doc.font('Helvetica').fontSize(9);
  if (r.nivel_combustible) items.unshift({ clave: '_comb', etiqueta: 'Nivel de combustible', _v: r.nivel_combustible });
  for (const it of items) {
    const y = doc.y;
    doc.fillColor(P.COLOR.suave).text(it.etiqueta, P.MARGEN, y, { width: 170 });
    const yFin = doc.y;
    doc.fillColor(P.COLOR.texto).font('Helvetica-Bold').text(it._v ?? valor(it), P.MARGEN + 175, y, { width: anchoIzq - 175 });
    doc.font('Helvetica');
    doc.y = Math.max(yFin, doc.y) + 3;
  }
  const yChecklist = doc.y;

  const altoSil = 230;
  dibujarSilueta(doc, r.silueta || o.vehiculo.silueta, r.danos || [], doc.page.width - P.MARGEN - altoSil / 2 - 40, yInicio, altoSil);
  doc.y = Math.max(yChecklist, yInicio + altoSil) + 10;

  if (r.danos?.length) {
    P.seccion(doc, 'Daños marcados');
    P.tabla(
      doc,
      [{ titulo: '#', ancho: 0.5 }, { titulo: 'Tipo', ancho: 1.5 }, { titulo: 'Detalle', ancho: 6 }],
      r.danos.map((d, i) => [i + 1, SILUETAS.tiposDano[d.tipo]?.nombre || d.tipo, d.nota || ''])
    );
  }
  if (r.observaciones) {
    P.seccion(doc, 'Observaciones');
    P.parrafo(doc, r.observaciones);
  }

  P.asegurarEspacio(doc, 130);
  doc.moveDown(0.5);
  P.parrafo(
    doc,
    'El cliente declara que el vehículo ingresa en el estado descripto y autoriza al taller a realizar el diagnóstico. El taller no se responsabiliza por objetos de valor no declarados.'
  );
  const firma = await ctx.rutaImagen(r.firma_archivo_id);
  const y = doc.y + 6;
  if (firma) {
    try {
      doc.image(firma, P.MARGEN, y, { fit: [200, 70] });
    } catch {
      /* firma dañada */
    }
  }
  doc.moveTo(P.MARGEN, y + 74).lineTo(P.MARGEN + 200, y + 74).strokeColor(P.COLOR.suave).lineWidth(0.5).stroke();
  doc.font('Helvetica').fontSize(8).fillColor(P.COLOR.suave).text(`Firma del cliente${r.entregado_por ? ` - ${r.entregado_por}` : ''}`, P.MARGEN, y + 78, { width: 200, align: 'center' });
  doc.text(`Recibió: ${r.recibido_por || '-'}`, doc.page.width - P.MARGEN - 200, y + 78, { width: 200, align: 'center' });
  doc.y = y + 100;
}

module.exports = { enviar: P.enviar, dibujarOrden, dibujarRecepcion };
