const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env'), quiet: true });

const ROOT = path.join(__dirname, '..', '..');
const isProd = process.env.NODE_ENV === 'production';

const env = {
  ROOT,
  isProd,
  PORT: Number(process.env.PORT) || 3000,
  APP_URL: process.env.APP_URL || 'http://localhost:3000',
  CORS_ORIGINS: (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  DB: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || '',
    database: process.env.DB_NAME || 'taller',
  },
  JWT_SECRET: process.env.JWT_SECRET || '',
  JWT_EXPIRES_DAYS: Number(process.env.JWT_EXPIRES_DAYS) || 7,
  UPLOAD_DIR: path.resolve(ROOT, process.env.UPLOAD_DIR || './uploads'),
  UPLOAD_MAX_MB: Number(process.env.UPLOAD_MAX_MB) || 10,
  SMTP: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || '',
  },
  LOG_LEVEL: process.env.LOG_LEVEL || 'info',
};

if (!env.JWT_SECRET || env.JWT_SECRET.startsWith('cambiar')) {
  if (isProd) {
    throw new Error('JWT_SECRET no está configurado. Definilo en las variables de entorno.');
  }
  env.JWT_SECRET = env.JWT_SECRET || 'dev-secret-no-usar-en-produccion';
}

module.exports = env;
