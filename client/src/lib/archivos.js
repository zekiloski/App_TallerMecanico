import { api } from './api';

/**
 * Comprime una imagen en el navegador antes de subirla
 * (las fotos de celular pesan 4-8 MB; quedan en ~300 KB).
 */
export async function comprimirImagen(file, { maxLado = 1600, calidad = 0.8 } = {}) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const escala = Math.min(1, maxLado / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', calidad));
  if (!blob || blob.size >= file.size) return file;
  return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
}

/** Sube un archivo y devuelve el registro creado */
export async function subirArchivo(file, { entidad, entidad_id, categoria = 'foto', comprimir = true }) {
  const final = comprimir ? await comprimirImagen(file) : file;
  const fd = new FormData();
  fd.append('entidad', entidad);
  if (entidad_id) fd.append('entidad_id', entidad_id);
  fd.append('categoria', categoria);
  fd.append('archivo', final, final.name || 'archivo.jpg');
  return api.post('/archivos', fd);
}

export const urlArchivo = (id) => `/api/archivos/${id}/ver`;

/** Convierte un dataURL (firma del canvas) en File */
export function dataUrlAFile(dataUrl, nombre = 'firma.png') {
  const [cab, datos] = dataUrl.split(',');
  const mime = cab.match(/:(.*?);/)[1];
  const bin = atob(datos);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new File([arr], nombre, { type: mime });
}
