/** Cálculos de importes. Los precios son SIN IVA (Responsable Inscripto). */

const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

function subtotalItem({ cantidad, precio_unitario, descuento_pct = 0 }) {
  return r2(Number(cantidad) * Number(precio_unitario) * (1 - Number(descuento_pct || 0) / 100));
}

/** Devuelve { subtotal, iva, total, ivaPorAlicuota: { '21': x, '10.5': y } } */
function totalesDe(items) {
  let subtotal = 0;
  const porAlicuota = {};
  for (const it of items) {
    const st = it.subtotal != null ? Number(it.subtotal) : subtotalItem(it);
    subtotal += st;
    const al = Number(it.alicuota_iva ?? 21);
    porAlicuota[al] = (porAlicuota[al] || 0) + (st * al) / 100;
  }
  let iva = 0;
  for (const k of Object.keys(porAlicuota)) {
    porAlicuota[k] = r2(porAlicuota[k]);
    iva += porAlicuota[k];
  }
  subtotal = r2(subtotal);
  iva = r2(iva);
  return { subtotal, iva, total: r2(subtotal + iva), ivaPorAlicuota: porAlicuota };
}

module.exports = { r2, subtotalItem, totalesDe };
