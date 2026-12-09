import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { CatalogosProvider } from './context/CatalogosContext';
import AppLayout from './components/layout/AppLayout';
import { PantallaCarga } from './components/ui';
import { ITEMS } from './config/nav';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Usuarios from './pages/Usuarios';
import Configuracion from './pages/Configuracion';
import MiCuenta from './pages/MiCuenta';
import Proximamente from './pages/Proximamente';
import NotFound from './pages/NotFound';
import Portal from './pages/Portal';
import Clientes from './pages/clientes/Clientes';
import ClienteDetalle from './pages/clientes/ClienteDetalle';
import Vehiculos from './pages/vehiculos/Vehiculos';
import VehiculoDetalle from './pages/vehiculos/VehiculoDetalle';
import Ordenes from './pages/ordenes/Ordenes';
import NuevaOrden from './pages/ordenes/NuevaOrden';
import OrdenDetalle from './pages/ordenes/OrdenDetalle';
import Presupuestos from './pages/presupuestos/Presupuestos';
import PresupuestoDetalle from './pages/presupuestos/PresupuestoDetalle';
import PresupuestoPublico from './pages/publico/PresupuestoPublico';
import Inventario from './pages/inventario/Inventario';
import RepuestoDetalle from './pages/inventario/RepuestoDetalle';
import Compras from './pages/compras/Compras';
import CompraForm from './pages/compras/CompraForm';
import CompraDetalle from './pages/compras/CompraDetalle';
import Mantenimiento from './pages/mantenimiento/Mantenimiento';
import Neumaticos from './pages/neumaticos/Neumaticos';
import Turnos from './pages/turnos/Turnos';
import Caja from './pages/caja/Caja';
import Reportes from './pages/reportes/Reportes';
import Seguimiento from './pages/publico/Seguimiento';

const ROLES_PORTAL = ['flota', 'cliente'];

function Privada({ children }) {
  const { usuario, cargando } = useAuth();
  const location = useLocation();
  if (cargando) return <PantallaCarga />;
  if (!usuario) return <Navigate to="/login" state={{ desde: location.pathname + location.search }} replace />;
  return <CatalogosProvider>{children}</CatalogosProvider>;
}

/** Bloquea rutas sin permiso mostrando el aviso en lugar de redirigir */
function ConPermiso({ permiso, children }) {
  const { puede } = useAuth();
  if (!puede(permiso)) {
    return <div className="card p-10 text-center text-slate-500">No tenés permiso para ver esta sección.</div>;
  }
  return children;
}

/** Módulos ya implementados: listado + rutas internas */
const MODULOS = {
  '/clientes': (
    <Routes>
      <Route index element={<Clientes />} />
      <Route path=":id" element={<ClienteDetalle />} />
    </Routes>
  ),
  '/vehiculos': (
    <Routes>
      <Route index element={<Vehiculos />} />
      <Route path=":id" element={<VehiculoDetalle />} />
    </Routes>
  ),
  '/ordenes': (
    <Routes>
      <Route index element={<Ordenes />} />
      <Route path="nueva" element={<NuevaOrden />} />
      <Route path=":id" element={<OrdenDetalle />} />
    </Routes>
  ),
  '/presupuestos': (
    <Routes>
      <Route index element={<Presupuestos />} />
      <Route path=":id" element={<PresupuestoDetalle />} />
    </Routes>
  ),
  '/inventario': (
    <Routes>
      <Route index element={<Inventario />} />
      <Route path=":id" element={<RepuestoDetalle />} />
    </Routes>
  ),
  '/compras': (
    <Routes>
      <Route index element={<Compras />} />
      <Route path="nueva" element={<CompraForm />} />
      <Route path=":id" element={<CompraDetalle />} />
      <Route path=":id/editar" element={<CompraForm />} />
    </Routes>
  ),
  '/turnos': <Turnos />,
  '/caja': <Caja />,
  '/reportes': <Reportes />,
  '/mantenimiento': <Mantenimiento />,
  '/neumaticos': <Neumaticos />,
  '/usuarios': <Usuarios />,
  '/configuracion': <Configuracion />,
};

export default function App() {
  const { usuario, cargando } = useAuth();
  const location = useLocation();

  // Links públicos (sin login): aprobación de presupuestos y seguimiento de órdenes
  if (location.pathname.startsWith('/p/') || location.pathname.startsWith('/s/')) {
    return (
      <Routes>
        <Route path="/p/:token" element={<PresupuestoPublico />} />
        <Route path="/s/:token" element={<Seguimiento />} />
      </Routes>
    );
  }

  if (cargando) return <PantallaCarga />;

  if (usuario && ROLES_PORTAL.includes(usuario.rol)) {
    return (
      <Routes>
        <Route path="*" element={<Portal />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        element={
          <Privada>
            <AppLayout />
          </Privada>
        }
      >
        <Route
          index
          element={
            <ConPermiso permiso="dashboard.ver">
              <Dashboard />
            </ConPermiso>
          }
        />
        <Route path="mi-cuenta" element={<MiCuenta />} />
        {ITEMS.filter((i) => i.to !== '/').map((i) => (
          <Route key={i.to} path={`${i.to.slice(1)}/*`} element={<ConPermiso permiso={i.permiso}>{MODULOS[i.to] || <Proximamente />}</ConPermiso>} />
        ))}
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
