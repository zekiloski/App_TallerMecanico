const { z } = require('zod');
const { badRequest } = require('../utils/errors');

// Mensajes de validación por defecto en español
z.config(z.locales.es());

/**
 * Valida req[origen] con un esquema zod y reemplaza por el valor parseado.
 * Uso: router.post('/', validate(schema), ctrl)  |  validate(schema, 'query')
 */
const validate =
  (schema, origen = 'body') =>
  (req, _res, next) => {
    const r = schema.safeParse(req[origen]);
    if (!r.success) {
      const campos = {};
      for (const issue of r.error.issues) {
        const k = issue.path.join('.') || '_';
        if (!campos[k]) campos[k] = issue.message;
      }
      return next(badRequest('Revisá los datos ingresados', campos));
    }
    // En Express 5 req.query es un getter: guardamos aparte
    if (origen === 'query') req.q = r.data;
    else req[origen] = r.data;
    next();
  };

module.exports = validate;
