/**
 * Roles y permisos por defecto. Desde Configuración se pueden sobreescribir
 * por rol (tabla permisos_rol); el rol admin siempre tiene todo.
 */

const ROLES = {
  admin: 'Administrador',
  administracion: 'Recepción / Administración',
  jefe_taller: 'Jefe de taller',
  mecanico: 'Mecánico',
  flota: 'Responsable de flota',
  cliente: 'Cliente',
};

const PERMISOS = {
  'dashboard.ver': 'Ver tablero',
  'dashboard.finanzas': 'Ver facturación en el tablero',
  'clientes.ver': 'Ver clientes',
  'clientes.editar': 'Crear y editar clientes',
  'vehiculos.ver': 'Ver vehículos',
  'vehiculos.editar': 'Crear y editar vehículos',
  'ordenes.ver': 'Ver órdenes de trabajo',
  'ordenes.editar': 'Crear y editar órdenes',
  'ordenes.precios': 'Ver y editar precios en órdenes',
  'ordenes.tiempos': 'Registrar horas de trabajo',
  'presupuestos.ver': 'Ver presupuestos',
  'presupuestos.editar': 'Crear y enviar presupuestos',
  'mantenimiento.ver': 'Ver mantenimiento preventivo',
  'mantenimiento.editar': 'Editar planes de mantenimiento',
  'turnos.ver': 'Ver agenda',
  'turnos.editar': 'Gestionar turnos',
  'inventario.ver': 'Ver inventario',
  'inventario.editar': 'Editar repuestos y stock',
  'compras.ver': 'Ver proveedores y compras',
  'compras.editar': 'Gestionar compras',
  'caja.ver': 'Ver caja y cuentas corrientes',
  'caja.operar': 'Cobrar y cerrar caja',
  'reportes.ver': 'Ver reportes',
  'config.editar': 'Configuración del taller',
  'usuarios.editar': 'Gestionar usuarios',
  'portal.flota': 'Portal de flota',
  'portal.cliente': 'Portal de cliente',
};

const TODOS = Object.keys(PERMISOS).filter((p) => !p.startsWith('portal.'));

const POR_DEFECTO = {
  admin: TODOS,
  administracion: TODOS.filter((p) => !['config.editar', 'usuarios.editar'].includes(p)),
  jefe_taller: [
    'dashboard.ver',
    'clientes.ver',
    'clientes.editar',
    'vehiculos.ver',
    'vehiculos.editar',
    'ordenes.ver',
    'ordenes.editar',
    'ordenes.precios',
    'ordenes.tiempos',
    'presupuestos.ver',
    'presupuestos.editar',
    'mantenimiento.ver',
    'mantenimiento.editar',
    'turnos.ver',
    'turnos.editar',
    'inventario.ver',
    'inventario.editar',
    'compras.ver',
    'reportes.ver',
  ],
  mecanico: [
    'dashboard.ver',
    'vehiculos.ver',
    'ordenes.ver',
    'ordenes.editar',
    'ordenes.tiempos',
    'mantenimiento.ver',
    'turnos.ver',
    'inventario.ver',
  ],
  flota: ['portal.flota'],
  cliente: ['portal.cliente'],
};

/** Roles internos del taller (los otros usan el portal) */
const ROLES_TALLER = ['admin', 'administracion', 'jefe_taller', 'mecanico'];

module.exports = { ROLES, PERMISOS, POR_DEFECTO, ROLES_TALLER };
