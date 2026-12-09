/** Envío de emails por SMTP (configurado en .env) */
const nodemailer = require('nodemailer');
const env = require('../../config/env');

let transporte = null;

const configurado = () => !!(env.SMTP.host && env.SMTP.from);

function obtenerTransporte() {
  if (!transporte) {
    transporte = nodemailer.createTransport({
      host: env.SMTP.host,
      port: env.SMTP.port,
      secure: env.SMTP.secure,
      auth: env.SMTP.user ? { user: env.SMTP.user, pass: env.SMTP.pass } : undefined,
      connectionTimeout: 15000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
    });
  }
  return transporte;
}

const escapar = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** HTML simple a partir del texto (los links quedan clickeables) */
function html(texto, taller) {
  const cuerpo = escapar(texto)
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#ea580c">$1</a>')
    .replace(/\n/g, '<br>');
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#0f172a;line-height:1.5;max-width:600px">
<p>${cuerpo}</p>
<hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0">
<p style="font-size:12px;color:#64748b">${escapar(taller?.nombre || '')}${taller?.telefono ? ` · ${escapar(taller.telefono)}` : ''}${taller?.direccion ? ` · ${escapar(taller.direccion)}` : ''}</p>
</div>`;
}

/** adjuntos: [{ filename, content (Buffer) }] */
async function enviar({ para, asunto, texto, adjuntos, taller, responderA }) {
  if (!configurado()) throw new Error('El email no está configurado (faltan las variables SMTP en el .env)');
  return obtenerTransporte().sendMail({
    from: env.SMTP.from,
    to: para,
    replyTo: responderA || taller?.email || undefined,
    subject: asunto,
    text: texto,
    html: html(texto, taller),
    attachments: adjuntos,
  });
}

module.exports = { configurado, enviar };
