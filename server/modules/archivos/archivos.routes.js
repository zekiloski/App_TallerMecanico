const { Router } = require('express');
const multer = require('multer');
const { z } = require('zod');
const db = require('../../db/knex');
const env = require('../../config/env');
const { requireAuth } = require('../../middlewares/auth');
const { forbidden, badRequest, unauthorized } = require('../../utils/errors');
const { auditar } = require('../../utils/auditoria');
const service = require('./archivos.service');

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.UPLOAD_MAX_MB * 1024 * 1024, files: 1 },
});

/** Qué permiso hace falta para ver / subir archivos de cada entidad */
const PERMISOS = {
  ordenes: { ver: 'ordenes.ver', editar: 'ordenes.editar' },
  recepciones: { ver: 'ordenes.ver', editar: 'ordenes.editar' },
  vehiculos: { ver: 'vehiculos.ver', editar: 'vehiculos.editar' },
  vehiculo_documentos: { ver: 'vehiculos.ver', editar: 'vehiculos.editar' },
  configuracion: { ver: null, editar: 'config.editar' },
};

const puede = (user, permiso) => !permiso || user.rol === 'admin' || user.permisos.includes(permiso);

const subirSchema = z.object({
  entidad: z.enum(Object.keys(PERMISOS)),
  entidad_id: z.coerce.number().int().positive().optional(),
  categoria: z.enum(['foto', 'documento', 'firma', 'logo']).default('foto'),
});

router.post('/', requireAuth, upload.single('archivo'), async (req, res) => {
  const datos = subirSchema.safeParse(req.body);
  if (!datos.success) throw badRequest('Datos del archivo inválidos');
  const { entidad, entidad_id, categoria } = datos.data;
  if (!req.file) throw badRequest('No llegó ningún archivo');
  if (!puede(req.user, PERMISOS[entidad].editar)) throw forbidden();

  const archivo = await db.transaction(async (trx) => {
    const a = await service.guardar(
      {
        buffer: req.file.buffer,
        nombreOriginal: req.file.originalname,
        entidad,
        entidadId: entidad_id ?? null,
        categoria,
        usuarioId: req.user.id,
        soloImagen: ['foto', 'firma', 'logo'].includes(categoria),
      },
      trx
    );
    // La firma queda vinculada a la recepción automáticamente
    if (categoria === 'firma' && entidad === 'recepciones' && entidad_id) {
      await trx('recepciones').where({ id: entidad_id }).update({ firma_archivo_id: a.id });
    }
    return a;
  });
  auditar(req, 'subir', 'archivos', archivo.id, { entidad, entidad_id, categoria });
  res.status(201).json(archivo);
});

/** Ver / descargar. Los logos son públicos (se muestran en el login y en PDF). */
router.get('/:id/ver', async (req, res) => {
  const a = await service.obtener(req.params.id);
  if (a.categoria !== 'logo') {
    if (!req.user) throw unauthorized();
    if (!puede(req.user, PERMISOS[a.entidad]?.ver ?? 'config.editar')) throw forbidden();
  }
  res.setHeader('Content-Type', a.mime);
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const disp = req.query.descargar ? 'attachment' : 'inline';
  res.setHeader('Content-Disposition', `${disp}; filename*=UTF-8''${encodeURIComponent(a.nombre_original || 'archivo')}`);
  res.sendFile(service.rutaAbsoluta(a));
});

router.delete('/:id', requireAuth, async (req, res) => {
  const a = await service.obtener(req.params.id);
  if (!puede(req.user, PERMISOS[a.entidad]?.editar ?? 'config.editar')) throw forbidden();
  await service.eliminar(a.id);
  auditar(req, 'eliminar', 'archivos', a.id, { entidad: a.entidad, entidad_id: a.entidad_id });
  res.json({ ok: true });
});

module.exports = router;
