const P = require('../../utils/pdf');

const usd = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'USD' });

/** Orden de compra para mandar al proveedor */
function dibujarCompra(doc, c, ctx) {
  const moneda = (v) => (c.moneda === 'USD' ? usd.format(Number(v)) : P.fmt.dinero(v));
  P.encabezado(doc, ctx, 'ORDEN DE COMPRA', `N° ${c.numero}`, `${P.fmt.fecha(c.fecha)}${c.urgente ? ' · URGENTE' : ''}`);
  P.seccion(doc, 'Proveedor');
  P.datos(
    doc,
    [
      ['Razón social', c.proveedor.razon_social],
      ['CUIT', c.proveedor.cuit],
      ['Contacto', c.proveedor.contacto],
      ['Teléfono', c.proveedor.telefono],
      ['Email', c.proveedor.email],
      ['Referencia', c.orden_numero ? `OT #${c.orden_numero}${c.orden_dominio ? ` · ${c.orden_dominio}` : ''}` : null],
    ],
    3
  );
  P.seccion(doc, 'Pedido');
  P.tabla(
    doc,
    [
      { titulo: 'Código', ancho: 1.4 },
      { titulo: 'Descripción', ancho: 4.5 },
      { titulo: 'Cantidad', ancho: 1, align: 'right' },
      { titulo: 'Costo unit.', ancho: 1.4, align: 'right' },
      { titulo: 'Subtotal', ancho: 1.5, align: 'right' },
    ],
    c.items.map((i) => [
      i.codigo_original || i.codigo_interno || '',
      i.descripcion,
      `${P.fmt.num(i.cantidad)} ${i.unidad || ''}`.trim(),
      Number(i.costo_unitario) ? moneda(i.costo_unitario) : '-',
      Number(i.costo_unitario) ? moneda(Number(i.cantidad) * Number(i.costo_unitario)) : '-',
    ])
  );
  if (Number(c.total)) P.totales(doc, [[`Total estimado${c.moneda === 'USD' ? ' (USD)' : ''} sin IVA`, moneda(c.total), true]]);
  if (c.notas) {
    P.seccion(doc, 'Observaciones');
    P.parrafo(doc, c.notas);
  }
}

module.exports = { dibujarCompra };
