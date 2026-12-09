class AppError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const badRequest = (msg = 'Datos inválidos', details) => new AppError(400, msg, details);
const unauthorized = (msg = 'Tenés que iniciar sesión') => new AppError(401, msg);
const forbidden = (msg = 'No tenés permiso para hacer esto') => new AppError(403, msg);
const notFound = (msg = 'No encontrado') => new AppError(404, msg);
const conflict = (msg = 'Conflicto con datos existentes') => new AppError(409, msg);

module.exports = { AppError, badRequest, unauthorized, forbidden, notFound, conflict };
