/**
 * Configuración avanzada: ABM de los catálogos que usan los formularios
 * (tipos de vehículo, campos personalizados, checklists, servicios con tiempos,
 * tipos de documentación, estados de orden y silueta de cada familia).
 * Nada se borra si está en uso: se desactiva.
 */
const { Router } = require('express');
const { z } = require('zod');
const db = require('../../db/knex');
const validate = require('../../middlewares/validate');
const { requirePermiso } = require('../../middlewares/auth');
const { auditar } = require('../../utils/auditoria');
const { parseJson } = require('../../utils/db-utils');
const { conflict, notFound, badRequest } = require('../../utils/errors');
const { txt, req, id } = require('../../utils/zod');
const SILUETAS = require('../../../shared/siluetas.json');

const router = Router();
router.use(requirePermiso('config.editar'));

const ESTADOS_SISTEMA = ['recibido', 'en_diagnostico', 'presupuestado', 'aprobado', 'en_reparacion', 'esperando_repuestos', 'control_calidad', 'listo', 'entregado', 'cancelado'];
const COLORES = ['slate', 'sky', 'violet', 'indigo', 'blue', 'amber', 'cyan', 'green', 'emerald', 'red', 'orange'];
const LISTA_SILUETAS = Object.keys(SILUETAS).filter((k) => !k.startsWith('_') && k !== 'tiposDano');

const slug = (s) =>
  String(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 28) || 'item';

const json = (v) => (v === undefined ? undefined : v == null ? null : JSON.stringify(v));

/**
 * Registra GET/POST/PUT/DELETE para un catálogo.
 * - antes(body, existente): transforma/valida la fila antes de guardar
 * - salida(fila): cómo se devuelve
 * - usos: [[tabla, columna]] que lo referencian con ON DELETE SET NULL
 *   (sin esto, borrar dejaría vehículos/órdenes sin el dato en silencio)
 */
function abm(ruta, tabla, schema, { orden = 'nombre', antes = (b) => b, salida = (f) => f, borrar, usos = [] } = {}) {
  router.get(`/${ruta}`, async (_r, res) => res.json((await db(tabla).orderBy(orden)).map(salida)));

  router.post(`/${ruta}`, validate(schema), async (r, res) => {
    const fila = await antes(r.body, null);
    try {
      const [nuevo] = await db(tabla).insert(fila);
      auditar(r, 'crear', tabla, nuevo, r.body);
      res.status(201).json(salida(await db(tabla).where({ id: nuevo }).first()));
    } catch (e) {
      if (e.code === 'ER_DUP_ENTRY') throw conflict('Ya existe uno con ese nombre o código');
      throw e;
    }
  });

  router.put(`/${ruta}/:id`, validate(schema.partial()), async (r, res) => {
    const existente = await db(tabla).where({ id: r.params.id }).first();
    if (!existente) throw notFound();
    const fila = await antes(r.body, existente);
    try {
      if (Object.keys(fila).length) await db(tabla).where({ id: existente.id }).update(fila);
    } catch (e) {
      if (e.code === 'ER_DUP_ENTRY') throw conflict('Ya existe uno con ese nombre o código');
      throw e;
    }
    auditar(r, 'editar', tabla, existente.id, r.body);
    res.json(salida(await db(tabla).where({ id: existente.id }).first()));
  });

  router.delete(`/${ruta}/:id`, async (r, res) => {
    const existente = await db(tabla).where({ id: r.params.id }).first();
    if (!existente) throw notFound();
    if (borrar) await borrar(existente);
    const desactivar = async () => {
      const campo = 'activa' in existente ? 'activa' : 'activo';
      await db(tabla).where({ id: existente.id }).update({ [campo]: false });
      auditar(r, 'desactivar', tabla, existente.id);
      res.json({ ok: true, eliminado: false, mensaje: 'Está en uso, así que se desactivó en lugar de borrarse' });
    };
    for (const [t, c] of usos) {
      if (await db(t).where(c, existente.id).first(c)) return desactivar();
    }
    try {
      await db(tabla).where({ id: existente.id }).del();
      auditar(r, 'eliminar', tabla, existente.id);
      res.json({ ok: true, eliminado: true });
    } catch (e) {
      // En uso: se desactiva en lugar de borrar
      if (String(e.code).startsWith('ER_ROW_IS_REFERENCED')) return desactivar();
      throw e;
    }
  });
}

// ---------------------------------------------------------------- tipos de vehículo
abm(
  'tipos-vehiculo',
  'tipos_vehiculo',
  z.object({ familia_id: id(), nombre: req(60, 'Ingresá el nombre'), activo: z.boolean().optional() }),
  { orden: ['familia_id', 'nombre'], usos: [['vehiculos', 'tipo_id']] }
);

// ---------------------------------------------------------------- campos personalizados
const TIPOS_CAMPO = ['texto', 'numero', 'select', 'booleano', 'fecha'];
abm(
  'campos',
  'campos_personalizados',
  z.object({
    familia_id: id(),
    etiqueta: req(80, 'Ingresá la etiqueta'),
    clave: z.string().trim().max(50).regex(/^[a-z0-9_]*$/, 'Solo minúsculas, números y _').optional(),
    tipo: z.enum(TIPOS_CAMPO),
    opciones: z.array(z.string().trim().min(1).max(80)).max(50).nullable().optional(),
    requerido: z.boolean().optional(),
    orden: z.coerce.number().int().min(0).max(999).optional(),
    activo: z.boolean().optional(),
  }),
  {
    orden: ['familia_id', 'orden'],
    antes: (b, ex) => {
      const tipo = b.tipo ?? ex?.tipo;
      if (tipo === 'select' && !(b.opciones ?? parseJson(ex?.opciones))?.length) throw badRequest('Cargá las opciones de la lista', { opciones: 'Cargá al menos una opción' });
      const fila = { ...b, opciones: json(b.opciones) };
      // La clave no cambia una vez creada: los vehículos ya guardaron datos con ella
      if (ex) delete fila.clave;
      else fila.clave = b.clave || slug(b.etiqueta);
      return fila;
    },
    salida: (c) => ({ ...c, opciones: parseJson(c.opciones) }),
  }
);

// ---------------------------------------------------------------- checklists de recepción
const itemChecklist = z.object({
  clave: z.string().trim().max(50).optional(),
  etiqueta: req(120, 'Ingresá el texto del ítem'),
  tipo: z.enum(['ok_mal', 'si_no', 'nivel', 'texto']),
});
abm(
  'checklists',
  'checklists',
  z.object({ familia_id: id(), nombre: req(100, 'Ingresá el nombre'), items: z.array(itemChecklist).min(1, 'Agregá al menos un ítem').max(80), activo: z.boolean().optional() }),
  {
    orden: ['familia_id', 'nombre'],
    antes: async (b, ex) => {
      const fila = { ...b };
      if (b.items) {
        const usadas = new Set();
        fila.items = JSON.stringify(
          b.items.map((i) => {
            let clave = i.clave || slug(i.etiqueta);
            while (usadas.has(clave)) clave += '_2';
            usadas.add(clave);
            return { clave, etiqueta: i.etiqueta, tipo: i.tipo };
          })
        );
      }
      // Una familia usa un único checklist activo
      const familia = b.familia_id ?? ex?.familia_id;
      if ((b.activo ?? ex?.activo ?? true) && familia) await db('checklists').where({ familia_id: familia, activo: true }).whereNot('id', ex?.id || 0).update({ activo: false });
      return fila;
    },
    salida: (c) => ({ ...c, items: parseJson(c.items, []) }),
    usos: [['recepciones', 'checklist_id']],
  }
);

// ---------------------------------------------------------------- servicios con tiempos estándar
abm(
  'servicios',
  'servicios_catalogo',
  z.object({
    nombre: req(120, 'Ingresá el nombre'),
    categoria: txt(60),
    familia_id: z.coerce.number().int().positive().nullable().optional(),
    horas_estandar: z.coerce.number({ error: 'Ingresá las horas' }).min(0).max(999),
    precio: z.preprocess((v) => (v === '' ? null : v), z.coerce.number().min(0).nullable()).optional(),
    activo: z.boolean().optional(),
  }),
  {
    orden: ['categoria', 'nombre'],
    usos: [
      ['orden_items', 'servicio_id'],
      ['presupuesto_items', 'servicio_id'],
      ['turnos', 'servicio_id'],
      ['plan_tareas', 'servicio_id'],
    ],
  }
);

// ---------------------------------------------------------------- tipos de documentación
abm(
  'tipos-documentacion',
  'tipos_documentacion',
  z.object({
    nombre: req(80, 'Ingresá el nombre'),
    familias: z.array(z.string().max(30)).nullable().optional(),
    dias_aviso: z.coerce.number().int().min(0).max(365),
    activo: z.boolean().optional(),
  }),
  {
    antes: (b, ex) => ({ ...b, familias: b.familias === undefined ? undefined : b.familias?.length ? JSON.stringify(b.familias) : null, ...(ex ? {} : { codigo: `${slug(b.nombre)}_${Date.now().toString(36).slice(-4)}` }) }),
    salida: (t) => ({ ...t, familias: parseJson(t.familias) }),
  }
);

// ---------------------------------------------------------------- estados de orden
abm(
  'estados',
  'estados_orden',
  z.object({
    nombre: req(60, 'Ingresá el nombre'),
    color: z.enum(COLORES),
    orden: z.coerce.number().int().min(0).max(999).optional(),
    es_final: z.boolean().optional(),
    activo: z.boolean().optional(),
  }),
  {
    orden: 'orden',
    antes: async (b, ex) => {
      const fila = { ...b };
      if (ex && ESTADOS_SISTEMA.includes(ex.codigo)) {
        // Los estados del sistema se pueden renombrar y recolorear, nada más
        if (b.activo === false) throw badRequest(`"${ex.nombre}" lo usa el sistema y no se puede desactivar`);
        delete fila.es_final;
      }
      if (!ex) {
        let codigo = slug(b.nombre);
        if (await db('estados_orden').where({ codigo }).first()) codigo = `${codigo}_${Date.now().toString(36).slice(-4)}`;
        fila.codigo = codigo;
        if (fila.orden == null) fila.orden = ((await db('estados_orden').max({ m: 'orden' }).first()).m || 0) + 1;
      }
      return fila;
    },
    borrar: (e) => {
      if (ESTADOS_SISTEMA.includes(e.codigo)) throw badRequest(`"${e.nombre}" lo usa el sistema y no se puede eliminar`);
    },
  }
);

// ---------------------------------------------------------------- familias: silueta y orden
router.get('/siluetas', (_r, res) => res.json(LISTA_SILUETAS));

router.put(
  '/familias/:id',
  validate(z.object({ silueta: z.enum(LISTA_SILUETAS).optional(), orden: z.coerce.number().int().min(0).max(999).optional(), icono: txt(30) })),
  async (r, res) => {
    const f = await db('familias_vehiculo').where({ id: r.params.id }).first();
    if (!f) throw notFound();
    await db('familias_vehiculo').where({ id: f.id }).update(r.body);
    auditar(r, 'editar', 'familias_vehiculo', f.id, r.body);
    res.json(await db('familias_vehiculo').where({ id: f.id }).first());
  }
);

module.exports = router;
