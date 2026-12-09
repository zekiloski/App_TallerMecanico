const fs = require('fs');
const path = require('path');
const env = require('../config/env');

const NIVELES = { error: 0, warn: 1, info: 2, debug: 3 };
const nivelActual = NIVELES[env.LOG_LEVEL] ?? NIVELES.info;

const LOG_DIR = path.join(env.ROOT, 'logs');
let stream = null;
if (env.isProd) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    stream = fs.createWriteStream(path.join(LOG_DIR, 'app.log'), { flags: 'a' });
  } catch {
    stream = null; // si no se puede escribir, queda solo la consola
  }
}

function log(nivel, msg, extra) {
  if (NIVELES[nivel] > nivelActual) return;
  const linea = `[${new Date().toISOString()}] ${nivel.toUpperCase()} ${msg}${
    extra ? ' ' + (extra instanceof Error ? extra.stack : JSON.stringify(extra)) : ''
  }`;
  (nivel === 'error' ? console.error : console.log)(linea);
  if (stream) stream.write(linea + '\n');
}

module.exports = {
  error: (m, e) => log('error', m, e),
  warn: (m, e) => log('warn', m, e),
  info: (m, e) => log('info', m, e),
  debug: (m, e) => log('debug', m, e),
};
