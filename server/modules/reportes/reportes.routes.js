const { Router } = require('express');
const { z } = require('zod');
const validate = require('../../middlewares/validate');
const { requirePermiso } = require('../../middlewares/auth');
const { notFound } = require('../../utils/errors');
const { idOpt } = require('../../utils/zod');
const service = require('./reportes.service');

const router = Router();
router.use(requirePermiso('reportes.ver'));

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida').optional();
const filtros = z.object({
  desde: fecha,
  hasta: fecha,
  agrupar: z.enum(['mes', 'familia', 'tipo', 'cliente']).optional(),
  familia: z.string().max(30).optional(),
  marca: z.string().max(60).optional(),
  cliente_id: idOpt(),
  vehiculo_id: idOpt(),
  centro_costo_id: idOpt(),
  meses: z.coerce.number().int().min(1).max(60).optional(),
  estado: z.enum(['alertas', 'vencido', 'proximo']).optional(),
  formato: z.enum(['json', 'csv']).optional(),
});

router.get('/', (_r, res) => res.json(Object.entries(service.REPORTES).map(([codigo, x]) => ({ codigo, nombre: x.nombre }))));

router.get('/graficos', async (_r, res) => res.json(await service.graficosTablero()));

router.get('/:codigo', validate(filtros, 'query'), async (r, res) => {
  const rep = service.REPORTES[r.params.codigo];
  if (!rep) throw notFound('Ese reporte no existe');
  const datos = await rep.fn(r.q);
  if (r.q.formato === 'csv') {
    const nombre = `${r.params.codigo}${datos.desde ? `_${datos.desde}_${datos.hasta}` : ''}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    return res.send(service.aCsv(datos));
  }
  res.json(datos);
});

module.exports = router;
