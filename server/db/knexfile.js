const path = require('path');
const env = require('../config/env');

module.exports = {
  client: 'mysql2',
  connection: {
    ...env.DB,
    charset: 'utf8mb4',
    timezone: 'local',
    dateStrings: ['DATE'],
    decimalNumbers: true,
    // MariaDB devuelve las columnas JSON como texto: las parseamos acá
    typeCast(field, next) {
      if (field.type === 'JSON') {
        const v = field.string('utf8');
        return v == null ? null : JSON.parse(v);
      }
      return next();
    },
  },
  pool: { min: 0, max: 10 },
  migrations: {
    directory: path.join(__dirname, 'migrations'),
    tableName: 'knex_migrations',
  },
  seeds: {
    directory: path.join(__dirname, 'seeds'),
  },
};
