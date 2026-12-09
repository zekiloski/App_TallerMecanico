const P = require('../../utils/pdf');
const config = require('../configuracion/configuracion.service');

const TIPO_ITEM = { mano_obra: 'Mano de obra', repuesto: 'Repuesto', tercero: 'Terceros' };
const ESTADO = {
  borrador: 'Borrador',
  enviado: 'Pendiente de aprobación',
  aprobado: 'Aprobado',
  aprobado_parcial: 'Aprobado en parte',
  rechazado: 'Rechazado',
  vencido: 'Vencido',
  reemplazado: 'Reemplazado por otra versión',
};
const ITEM = { pendiente: '', aprobado: 'Aprobado', rechazado: 'Rechazado' };
const VIA = { cliente: 'el cliente (link online)', flota: 'el responsable de flota', automatico: 'aprobación automática de flota', taller: 'el taller' };

async function dibujarPresupuesto(doc, p, ctx) {
  const cfg = await config.obtener('presupuestos', {});
  const numero = `N° ${p.numero}${p.version > 1 ? ` v${p.version}` : ''}`;
  P.encabezado(doc, ctx, 'PRESUPUESTO', numero, `${ESTADO[p.estado] || p.estado} · Válido hasta ${P.fmt.fecha(p.fecha_vencimiento)}`);

  P.seccion(doc, 'Cliente y vehículo');
  const v = p.vehiculo;
  P.datos(
    doc,
    [
      ['Cliente', p.cliente.nombre],
      ['Documento', [p.cliente.doc_tipo, p.cliente.doc_numero].filter(Boolean).join(' ')],
      ['Fecha', P.fmt.fecha(p.created_at)],
      ['Dominio', v?.dominio],
      ['Vehículo', v ? `${v.familia_nombre} · ${v.marca} ${v.modelo}${v.version ? ' ' + v.version : ''}` : null],
      ['Orden de trabajo', p.orden_numero ? `#${p.orden_numero}` : null],
    ],
    3
  );

  const respondido = ['aprobado', 'aprobado_parcial', 'rechazado'].includes(p.estado);
  P.seccion(doc, 'Detalle');
  const cols = [
    { titulo: 'Tipo', ancho: 1.2 },
    { titulo: 'Descripción', ancho: 4.2 },
    { titulo: 'Cant.', ancho: 0.8, align: 'right' },
    { titulo: 'Precio unit.', ancho: 1.4, align: 'right' },
    { titulo: 'IVA', ancho: 0.7, align: 'right' },
    { titulo: 'Subtotal', ancho: 1.5, align: 'right' },
  ];
  if (respondido) cols.push({ titulo: 'Estado', ancho: 1.1 });
  P.tabla(
    doc,
    cols,
    p.items.map((i) => {
      const fila = [
        TIPO_ITEM[i.tipo],
        `${i.descripcion}${i.codigo_interno ? ` (${i.codigo_interno})` : ''}${Number(i.descuento_pct) ? ` - desc. ${P.fmt.num(i.descuento_pct)}%` : ''}`,
        `${P.fmt.num(i.cantidad)}${i.tipo === 'mano_obra' ? ' h' : ''}`,
        P.fmt.dinero(i.precio_unitario),
        `${P.fmt.num(i.alicuota_iva)}%`,
        P.fmt.dinero(i.subtotal),
      ];
      if (respondido) fila.push(ITEM[i.estado] || '');
      return fila;
    })
  );

  const filas = [['Subtotal (sin IVA)', P.fmt.dinero(p.subtotal)]];
  for (const [al, monto] of Object.entries(p.ivaPorAlicuota || {})) {
    if (Number(monto)) filas.push([`IVA ${P.fmt.num(al)}%`, P.fmt.dinero(monto)]);
  }
  filas.push(['TOTAL', P.fmt.dinero(p.total), true]);
  if (p.estado === 'aprobado_parcial') filas.push(['Total aprobado', P.fmt.dinero(p.aprobado.total), true]);
  P.totales(doc, filas);

  if (respondido) {
    P.seccion(doc, 'Respuesta');
    P.parrafo(
      doc,
      `${ESTADO[p.estado]} por ${VIA[p.aprobado_via] || p.aprobado_via}${p.respondido_por ? ` (${p.respondido_por})` : ''} el ${P.fmt.fecha(p.fecha_respuesta, true)}.`
    );
    if (p.comentario_cliente) P.parrafo(doc, `Comentario: ${p.comentario_cliente}`);
  }

  if (p.notas) {
    P.seccion(doc, 'Observaciones');
    P.parrafo(doc, p.notas);
  }
  if (cfg.texto_pie) {
    doc.moveDown(0.5);
    P.asegurarEspacio(doc, 30);
    doc.font('Helvetica-Oblique').fontSize(8).fillColor(P.COLOR.suave).text(cfg.texto_pie, P.MARGEN, doc.y, { width: doc.page.width - P.MARGEN * 2 });
  }
}

module.exports = { enviar: P.enviar, dibujarPresupuesto };
