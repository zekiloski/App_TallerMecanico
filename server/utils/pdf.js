/**
 * Helpers comunes para los PDF (pdfkit, sin navegador).
 * Fuentes estándar (Helvetica): soportan acentos y ñ.
 */
const fs = require('fs');
const PDFDocument = require('pdfkit');
const db = require('../db/knex');
const config = require('../modules/configuracion/configuracion.service');
const archivos = require('../modules/archivos/archivos.service');

const COLOR = { texto: '#0f172a', suave: '#64748b', linea: '#e2e8f0', marca: '#ea580c', fondo: '#f8fafc' };
const MARGEN = 40;

const ars = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2 });
const nro = new Intl.NumberFormat('es-AR');
const fmt = {
  dinero: (v) => (v == null ? '-' : ars.format(Number(v))),
  num: (v) => (v == null ? '-' : nro.format(Number(v))),
  fecha: (v, hora = false) => {
    if (!v) return '-';
    const d = typeof v === 'string' && v.length === 10 ? new Date(`${v}T00:00:00`) : new Date(v);
    return d.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', ...(hora ? { hour: '2-digit', minute: '2-digit' } : {}) });
  },
};

/** Ruta del logo del taller si es JPG/PNG (pdfkit no lee WEBP) */
async function rutaImagen(archivoId) {
  if (!archivoId) return null;
  const a = await db('archivos').where({ id: archivoId }).first();
  if (!a || !['image/jpeg', 'image/png'].includes(a.mime)) return null;
  const ruta = archivos.rutaAbsoluta(a);
  return fs.existsSync(ruta) ? ruta : null;
}

async function crear(nombre) {
  const taller = await config.obtener('taller', {});
  const ctx = { taller, logo: await rutaImagen(taller.logo_archivo_id), rutaImagen };
  const doc = new PDFDocument({ size: 'A4', margin: MARGEN, bufferPages: true, info: { Title: nombre, Author: taller.nombre || 'Taller' } });
  return { doc, ctx, taller };
}

/** Genera el PDF en memoria (para adjuntarlo a un email) */
async function generarBuffer(nombre, dibujar) {
  const { doc, ctx, taller } = await crear(nombre);
  const partes = [];
  doc.on('data', (c) => partes.push(c));
  const fin = new Promise((ok, mal) => {
    doc.on('end', ok);
    doc.on('error', mal);
  });
  await dibujar(doc, ctx);
  pie(doc, taller);
  doc.end();
  await fin;
  return Buffer.concat(partes);
}

/** Crea el documento, lo manda como respuesta y llama a dibujar(doc, ctx) */
async function enviar(res, nombre, dibujar, descargar = false) {
  const { doc, ctx, taller } = await crear(nombre);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${descargar ? 'attachment' : 'inline'}; filename="${nombre}"`);
  doc.pipe(res);
  await dibujar(doc, ctx);
  pie(doc, taller);
  doc.end();
}

/** Encabezado: logo + datos del taller a la izquierda, título y número a la derecha */
function encabezado(doc, { taller, logo }, titulo, numero, subtitulo) {
  const top = MARGEN;
  let x = MARGEN;
  if (logo) {
    try {
      doc.image(logo, x, top, { fit: [60, 60] });
      x += 72;
    } catch {
      /* imagen dañada: se ignora */
    }
  }
  doc.fillColor(COLOR.texto).font('Helvetica-Bold').fontSize(14).text(taller.nombre || 'Taller', x, top, { width: 280 });
  doc.font('Helvetica').fontSize(8.5).fillColor(COLOR.suave);
  const lineas = [
    taller.razon_social,
    [taller.cuit && `CUIT ${taller.cuit}`, taller.condicion_iva === 'responsable_inscripto' ? 'IVA Responsable Inscripto' : null].filter(Boolean).join(' · '),
    [taller.direccion, taller.localidad].filter(Boolean).join(', '),
    [taller.telefono && `Tel. ${taller.telefono}`, taller.email].filter(Boolean).join(' · '),
  ].filter(Boolean);
  doc.text(lineas.join('\n'), x, doc.y + 2, { width: 280 });

  const derecha = doc.page.width - MARGEN - 180;
  doc.font('Helvetica-Bold').fontSize(16).fillColor(COLOR.marca).text(titulo, derecha, top, { width: 180, align: 'right' });
  doc.fontSize(12).fillColor(COLOR.texto).text(numero, derecha, doc.y, { width: 180, align: 'right' });
  if (subtitulo) doc.font('Helvetica').fontSize(8.5).fillColor(COLOR.suave).text(subtitulo, derecha, doc.y + 2, { width: 180, align: 'right' });

  const y = Math.max(doc.y, top + 64) + 10;
  doc.moveTo(MARGEN, y).lineTo(doc.page.width - MARGEN, y).lineWidth(1.5).strokeColor(COLOR.marca).stroke();
  doc.y = y + 12;
  doc.x = MARGEN;
}

/** Título de sección */
function seccion(doc, texto) {
  asegurarEspacio(doc, 40);
  doc.moveDown(0.4);
  doc.font('Helvetica-Bold').fontSize(10).fillColor(COLOR.marca).text(texto.toUpperCase(), MARGEN, doc.y, { characterSpacing: 0.5 });
  doc.moveDown(0.3);
  doc.fillColor(COLOR.texto).font('Helvetica').fontSize(9);
}

/** Pares etiqueta/valor en columnas */
function datos(doc, pares, columnas = 2) {
  const ancho = (doc.page.width - MARGEN * 2) / columnas;
  const filas = [];
  for (let i = 0; i < pares.length; i += columnas) filas.push(pares.slice(i, i + columnas));
  for (const fila of filas) {
    asegurarEspacio(doc, 28);
    const y = doc.y;
    let alto = 0;
    fila.forEach(([etq, val], i) => {
      const x = MARGEN + i * ancho;
      doc.font('Helvetica').fontSize(7.5).fillColor(COLOR.suave).text(etq, x, y, { width: ancho - 10 });
      doc.font('Helvetica-Bold').fontSize(9).fillColor(COLOR.texto).text(val == null || val === '' ? '-' : String(val), x, doc.y + 1, { width: ancho - 10 });
      alto = Math.max(alto, doc.y - y);
    });
    doc.y = y + alto + 6;
  }
  doc.x = MARGEN;
}

function parrafo(doc, texto) {
  if (!texto) return;
  asegurarEspacio(doc, 30);
  doc.font('Helvetica').fontSize(9).fillColor(COLOR.texto).text(texto, MARGEN, doc.y, { width: doc.page.width - MARGEN * 2 });
  doc.moveDown(0.5);
}

function asegurarEspacio(doc, alto) {
  if (doc.y + alto > doc.page.height - MARGEN - 30) {
    doc.addPage();
    doc.y = MARGEN;
  }
}

/**
 * Tabla simple con salto de página y encabezado repetido.
 * columnas: [{ titulo, ancho (proporción), align }], filas: [[...valores]]
 */
function tabla(doc, columnas, filas) {
  const total = doc.page.width - MARGEN * 2;
  const suma = columnas.reduce((s, c) => s + c.ancho, 0);
  const anchos = columnas.map((c) => (c.ancho / suma) * total);
  const pad = 5;

  const dibujarEncabezado = () => {
    const y = doc.y;
    doc.rect(MARGEN, y, total, 18).fill(COLOR.fondo);
    let x = MARGEN;
    doc.font('Helvetica-Bold').fontSize(7.5).fillColor(COLOR.suave);
    columnas.forEach((c, i) => {
      doc.text(c.titulo.toUpperCase(), x + pad, y + 5, { width: anchos[i] - pad * 2, align: c.align || 'left' });
      x += anchos[i];
    });
    doc.y = y + 20;
  };

  asegurarEspacio(doc, 40);
  dibujarEncabezado();
  doc.font('Helvetica').fontSize(8.5).fillColor(COLOR.texto);
  for (const fila of filas) {
    const alto = Math.max(...fila.map((v, i) => doc.heightOfString(String(v ?? ''), { width: anchos[i] - pad * 2 }))) + 8;
    if (doc.y + alto > doc.page.height - MARGEN - 30) {
      doc.addPage();
      doc.y = MARGEN;
      dibujarEncabezado();
      doc.font('Helvetica').fontSize(8.5).fillColor(COLOR.texto);
    }
    const y = doc.y;
    let x = MARGEN;
    fila.forEach((v, i) => {
      doc.text(String(v ?? ''), x + pad, y + 4, { width: anchos[i] - pad * 2, align: columnas[i].align || 'left' });
      x += anchos[i];
    });
    doc.moveTo(MARGEN, y + alto).lineTo(MARGEN + total, y + alto).lineWidth(0.5).strokeColor(COLOR.linea).stroke();
    doc.y = y + alto;
  }
  doc.x = MARGEN;
  doc.moveDown(0.5);
}

/** Bloque de totales alineado a la derecha */
function totales(doc, filas) {
  asegurarEspacio(doc, filas.length * 16 + 10);
  const ancho = 220;
  const x = doc.page.width - MARGEN - ancho;
  filas.forEach(([etq, val, destacado]) => {
    const y = doc.y;
    if (destacado) doc.rect(x, y - 2, ancho, 20).fill(COLOR.fondo);
    doc.font(destacado ? 'Helvetica-Bold' : 'Helvetica').fontSize(destacado ? 11 : 9).fillColor(COLOR.texto);
    doc.text(etq, x + 6, y + (destacado ? 3 : 0), { width: 110 });
    doc.text(val, x + 110, y + (destacado ? 3 : 0), { width: ancho - 116, align: 'right' });
    doc.y = y + (destacado ? 22 : 15);
  });
  doc.x = MARGEN;
}

function pie(doc, taller) {
  const rango = doc.bufferedPageRange();
  for (let i = rango.start; i < rango.start + rango.count; i++) {
    doc.switchToPage(i);
    const y = doc.page.height - MARGEN + 10;
    doc.font('Helvetica').fontSize(7).fillColor(COLOR.suave);
    doc.text(`${taller.nombre || ''} · Generado el ${fmt.fecha(new Date(), true)}`, MARGEN, y, { lineBreak: false });
    doc.text(`Página ${i + 1} de ${rango.count}`, doc.page.width - MARGEN - 100, y, { width: 100, align: 'right', lineBreak: false });
  }
}

module.exports = { enviar, generarBuffer, encabezado, seccion, datos, parrafo, tabla, totales, asegurarEspacio, fmt, COLOR, MARGEN };
