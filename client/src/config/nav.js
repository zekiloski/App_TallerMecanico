import {
  LayoutDashboard,
  ClipboardList,
  CalendarDays,
  Users,
  Car,
  FileText,
  Wrench,
  CircleDot,
  Package,
  ShoppingCart,
  Wallet,
  BarChart3,
  UserCog,
  Settings,
  Bike,
  CarFront,
  Truck,
  Container,
} from 'lucide-react';

/**
 * Menú principal. `fase` indica en qué fase del proyecto se implementa;
 * los módulos pendientes muestran una pantalla "Próximamente".
 */
export const NAV = [
  {
    grupo: 'Taller',
    items: [
      { to: '/', label: 'Tablero', icono: LayoutDashboard, permiso: 'dashboard.ver', fase: 1, fin: true },
      { to: '/ordenes', label: 'Órdenes de trabajo', corto: 'Órdenes', icono: ClipboardList, permiso: 'ordenes.ver', fase: 2 },
      { to: '/turnos', label: 'Turnos', icono: CalendarDays, permiso: 'turnos.ver', fase: 4 },
      { to: '/presupuestos', label: 'Presupuestos', icono: FileText, permiso: 'presupuestos.ver', fase: 3 },
      { to: '/mantenimiento', label: 'Mantenimiento', icono: Wrench, permiso: 'mantenimiento.ver', fase: 4 },
    ],
  },
  {
    grupo: 'Clientes',
    items: [
      { to: '/clientes', label: 'Clientes y flotas', icono: Users, permiso: 'clientes.ver', fase: 2 },
      { to: '/vehiculos', label: 'Vehículos', icono: Car, permiso: 'vehiculos.ver', fase: 2 },
      { to: '/neumaticos', label: 'Neumáticos', icono: CircleDot, permiso: 'vehiculos.ver', fase: 4 },
    ],
  },
  {
    grupo: 'Gestión',
    items: [
      { to: '/inventario', label: 'Inventario', icono: Package, permiso: 'inventario.ver', fase: 3 },
      { to: '/compras', label: 'Proveedores y compras', icono: ShoppingCart, permiso: 'compras.ver', fase: 3 },
      { to: '/caja', label: 'Caja y cobros', icono: Wallet, permiso: 'caja.ver', fase: 5 },
      { to: '/reportes', label: 'Reportes', icono: BarChart3, permiso: 'reportes.ver', fase: 5 },
    ],
  },
  {
    grupo: 'Sistema',
    items: [
      { to: '/usuarios', label: 'Usuarios y permisos', icono: UserCog, permiso: 'usuarios.editar', fase: 1 },
      { to: '/configuracion', label: 'Configuración', icono: Settings, permiso: 'config.editar', fase: 1 },
    ],
  },
];

export const ITEMS = NAV.flatMap((g) => g.items);

export const ICONOS_FAMILIA = {
  auto: Car,
  moto: Bike,
  camioneta: CarFront,
  camion: Truck,
  acoplado: Container,
};

export const ROLES = {
  admin: 'Administrador',
  administracion: 'Recepción / Administración',
  jefe_taller: 'Jefe de taller',
  mecanico: 'Mecánico',
  flota: 'Responsable de flota',
  cliente: 'Cliente',
};
