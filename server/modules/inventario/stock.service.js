const { notFound } = require('../../utils/errors');

/**
 * Mueve stock dentro de una transacción y deja trazabilidad.
 * cantidad con signo: positiva entra, negativa sale.
 * Se permite stock negativo (el repuesto ya se usó en el box); el tablero lo marca.
 */
async function mover(trx, { repuesto_id, cantidad, tipo, ref_tipo, ref_id, usuario_id, nota, costo_unitario }) {
  const rep = await trx('repuestos').where({ id: repuesto_id }).forUpdate().first('id', 'stock_actual', 'costo');
  if (!rep) throw notFound('Repuesto no encontrado');
  const resultante = Math.round((Number(rep.stock_actual) + Number(cantidad)) * 100) / 100;
  await trx('repuestos').where({ id: repuesto_id }).update({ stock_actual: resultante });
  await trx('stock_movimientos').insert({
    repuesto_id,
    tipo,
    cantidad,
    costo_unitario: costo_unitario ?? rep.costo,
    stock_resultante: resultante,
    ref_tipo,
    ref_id,
    usuario_id,
    nota,
  });
  return resultante;
}

module.exports = { mover };
