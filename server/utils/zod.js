/** Helpers de zod para formularios: '' se trata como null */
const { z } = require('zod');

const vacioANull = (v) => (v === '' || v === undefined ? null : v);

/** Texto opcional (acepta '', null o ausente → null) */
const txt = (max = 255) =>
  z.preprocess(
    (v) => (typeof v === 'string' ? vacioANull(v.trim()) : vacioANull(v)),
    z.string().max(max).nullable()
  ).optional();

/** Texto obligatorio */
const req = (max = 255, msg = 'Campo obligatorio') => z.string().trim().min(1, msg).max(max);

/** Número opcional */
const num = (schema = z.number()) =>
  z.preprocess((v) => (v === '' || v == null ? null : Number(v)), schema.nullable()).optional();

/** id opcional */
const idOpt = () => num(z.number().int().positive());
/** id obligatorio */
const id = () => z.coerce.number().int().positive();

const bool = () => z.preprocess((v) => (v === 'true' || v === 1 || v === '1' ? true : v === 'false' || v === 0 || v === '0' ? false : v), z.boolean()).optional();

const paginacion = {
  page: z.coerce.number().int().positive().optional(),
  pageSize: z.coerce.number().int().positive().optional(),
};

module.exports = { txt, req, num, idOpt, id, bool, paginacion };
