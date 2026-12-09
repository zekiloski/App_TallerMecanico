const { Router } = require('express');
const db = require('../../db/knex');
const { likeEscape } = require('../../utils/db-utils');

const router = Router();

/**
 * Búsqueda global: patente, VIN, cliente/flota, número de orden y código de repuesto.
 * Devuelve hasta 6 resultados por grupo, respetando los permisos del usuario.
 */
router.get('/', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  if (q.length < 2) return res.json({ grupos: [] });

  const puede = (p) => req.user.rol === 'admin' || req.user.permisos.includes(p);
  const like = `%${likeEscape(q)}%`;
  const patente = q.replace(/[\s-]/g, '').toUpperCase();
  const tareas = [];

  if (puede('vehiculos.ver')) {
    tareas.push(
      db('vehiculos as v')
        .join('clientes as c', 'c.id', 'v.cliente_id')
        .join('familias_vehiculo as f', 'f.id', 'v.familia_id')
        .where((w) =>
          w
            .where(db.raw("REPLACE(REPLACE(v.dominio, ' ', ''), '-', '')"), 'like', `%${likeEscape(patente)}%`)
            .orWhere('v.vin', 'like', like)
            .orWhere('v.nro_motor', 'like', like)
        )
        .limit(6)
        .select('v.id', 'v.dominio', 'v.marca', 'v.modelo', 'v.anio', 'c.nombre as cliente', 'f.codigo as familia')
        .then((rows) => ({
          grupo: 'vehiculos',
          titulo: 'Vehículos',
          items: rows.map((r) => ({
            id: r.id,
            titulo: `${r.dominio || 'S/D'} · ${r.marca} ${r.modelo}${r.anio ? ' ' + r.anio : ''}`,
            subtitulo: r.cliente,
            familia: r.familia,
            url: `/vehiculos/${r.id}`,
          })),
        }))
    );
  }

  if (puede('clientes.ver')) {
    tareas.push(
      db('clientes')
        .where((w) =>
          w
            .where('nombre', 'like', like)
            .orWhere('nombre_fantasia', 'like', like)
            .orWhere('doc_numero', 'like', like)
            .orWhere('telefono', 'like', like)
        )
        .limit(6)
        .select('id', 'nombre', 'tipo', 'doc_numero', 'telefono')
        .then((rows) => ({
          grupo: 'clientes',
          titulo: 'Clientes y flotas',
          items: rows.map((r) => ({
            id: r.id,
            titulo: r.nombre,
            subtitulo: [r.tipo === 'empresa' ? 'Flota' : 'Particular', r.doc_numero, r.telefono]
              .filter(Boolean)
              .join(' · '),
            url: `/clientes/${r.id}`,
          })),
        }))
    );
  }

  if (puede('ordenes.ver')) {
    const num = Number(q.replace(/^#/, ''));
    tareas.push(
      db('ordenes as o')
        .join('vehiculos as v', 'v.id', 'o.vehiculo_id')
        .join('clientes as c', 'c.id', 'o.cliente_id')
        .join('estados_orden as e', 'e.id', 'o.estado_id')
        .where((w) => {
          if (Number.isInteger(num) && num > 0) w.where('o.numero', num);
          w.orWhere(db.raw("REPLACE(REPLACE(v.dominio, ' ', ''), '-', '')"), 'like', `%${likeEscape(patente)}%`);
        })
        .orderBy('o.fecha_ingreso', 'desc')
        .limit(6)
        .select('o.id', 'o.numero', 'v.dominio', 'v.marca', 'v.modelo', 'c.nombre as cliente', 'e.nombre as estado')
        .then((rows) => ({
          grupo: 'ordenes',
          titulo: 'Órdenes',
          items: rows.map((r) => ({
            id: r.id,
            titulo: `OT #${r.numero} · ${r.dominio || ''} ${r.marca} ${r.modelo}`,
            subtitulo: `${r.cliente} · ${r.estado}`,
            url: `/ordenes/${r.id}`,
          })),
        }))
    );
  }

  if (puede('inventario.ver')) {
    tareas.push(
      db('repuestos')
        .where((w) =>
          w
            .where('codigo_interno', 'like', like)
            .orWhere('codigo_original', 'like', like)
            .orWhere('descripcion', 'like', like)
        )
        .orWhereIn(
          'id',
          db('repuesto_equivalencias').where('codigo', 'like', like).select('repuesto_id')
        )
        .limit(6)
        .select('id', 'codigo_interno', 'descripcion', 'marca', 'stock_actual')
        .then((rows) => ({
          grupo: 'repuestos',
          titulo: 'Repuestos',
          items: rows.map((r) => ({
            id: r.id,
            titulo: `${r.codigo_interno} · ${r.descripcion}`,
            subtitulo: `${r.marca || ''} · Stock: ${r.stock_actual}`,
            url: `/inventario/${r.id}`,
          })),
        }))
    );
  }

  const grupos = (await Promise.all(tareas)).filter((g) => g.items.length);
  res.json({ grupos });
});

module.exports = router;
