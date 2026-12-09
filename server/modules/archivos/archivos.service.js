const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../../db/knex');
const env = require('../../config/env');
const { badRequest, notFound } = require('../../utils/errors');

// Se valida por "magic bytes", no por la extensión ni el mime que manda el navegador
const FIRMAS = [
  { mime: 'image/jpeg', ext: '.jpg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/png', ext: '.png', test: (b) => b.slice(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
  { mime: 'image/webp', ext: '.webp', test: (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
  { mime: 'application/pdf', ext: '.pdf', test: (b) => b.toString('ascii', 0, 5) === '%PDF-' },
];

const detectar = (buffer) => FIRMAS.find((f) => buffer.length > 12 && f.test(buffer));

/** Guarda el archivo en UPLOAD_DIR/AAAA/MM/<aleatorio>.<ext> y lo registra */
async function guardar({ buffer, nombreOriginal, entidad, entidadId, categoria, usuarioId, soloImagen = false }, trx = db) {
  const tipo = detectar(buffer);
  if (!tipo) throw badRequest('Formato no permitido. Subí JPG, PNG, WEBP o PDF.');
  if (soloImagen && !tipo.mime.startsWith('image/')) throw badRequest('Tiene que ser una imagen.');

  const hoy = new Date();
  const rel = path.posix.join(
    String(hoy.getFullYear()),
    String(hoy.getMonth() + 1).padStart(2, '0'),
    crypto.randomBytes(16).toString('hex') + tipo.ext
  );
  const destino = path.join(env.UPLOAD_DIR, rel);
  await fs.promises.mkdir(path.dirname(destino), { recursive: true });
  await fs.promises.writeFile(destino, buffer);

  // Nombre original saneado (solo para mostrar)
  const nombre = String(nombreOriginal || 'archivo')
    .replace(/[^\p{L}\p{N}._ -]/gu, '_')
    .slice(0, 200);

  const [id] = await trx('archivos').insert({
    entidad,
    entidad_id: entidadId,
    categoria,
    ruta: rel,
    nombre_original: nombre,
    mime: tipo.mime,
    tamano: buffer.length,
    usuario_id: usuarioId,
  });
  return trx('archivos').where({ id }).first();
}

async function obtener(id) {
  const a = await db('archivos').where({ id }).first();
  if (!a) throw notFound('Archivo no encontrado');
  return a;
}

/** Ruta absoluta, verificando que no se salga de UPLOAD_DIR */
function rutaAbsoluta(archivo) {
  const abs = path.resolve(env.UPLOAD_DIR, archivo.ruta);
  if (!abs.startsWith(path.resolve(env.UPLOAD_DIR) + path.sep)) throw notFound();
  return abs;
}

function listar(entidad, entidadId, categoria) {
  const q = db('archivos').where({ entidad, entidad_id: entidadId }).orderBy('id');
  if (categoria) q.where({ categoria });
  return q.select('id', 'categoria', 'nombre_original', 'mime', 'tamano', 'created_at');
}

async function eliminar(id) {
  const a = await obtener(id);
  await db('archivos').where({ id }).del();
  await fs.promises.unlink(rutaAbsoluta(a)).catch(() => {});
  return a;
}

module.exports = { guardar, obtener, rutaAbsoluta, listar, eliminar };
