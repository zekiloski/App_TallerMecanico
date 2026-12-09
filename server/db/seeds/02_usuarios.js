/**
 * Usuarios iniciales: solo se crean si la tabla está vacía.
 * ¡Cambiá las contraseñas después del primer ingreso!
 */
const bcrypt = require('bcryptjs');

exports.seed = async (knex) => {
  const [{ n }] = await knex('usuarios').count({ n: '*' });
  if (Number(n) > 0) return;

  const admin = await bcrypt.hash('admin1234', 10);
  const demo = await bcrypt.hash('taller1234', 10);

  await knex('usuarios').insert([
    { nombre: 'Administrador', email: 'admin@taller.demo', password_hash: admin, rol: 'admin' },
    { nombre: 'Laura Gómez', email: 'recepcion@taller.demo', password_hash: demo, rol: 'administracion' },
    { nombre: 'Carlos Ferreyra', email: 'jefe@taller.demo', password_hash: demo, rol: 'jefe_taller' },
    { nombre: 'Matías Romero', email: 'matias@taller.demo', password_hash: demo, rol: 'mecanico' },
    { nombre: 'Diego Sosa', email: 'diego@taller.demo', password_hash: demo, rol: 'mecanico' },
    { nombre: 'Julián Acosta', email: 'julian@taller.demo', password_hash: demo, rol: 'mecanico' },
  ]);
};
