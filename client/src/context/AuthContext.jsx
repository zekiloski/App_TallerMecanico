import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setOnUnauthorized } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [config, setConfig] = useState({ taller: { nombre: 'Taller' }, familias: [], modulos: {} });

  const cargarConfig = useCallback(() => api.get('/config/publica').then(setConfig).catch(() => {}), []);

  useEffect(() => {
    setOnUnauthorized(() => setUsuario(null));
    Promise.all([
      api.get('/auth/me').then((r) => setUsuario(r.usuario)).catch(() => setUsuario(null)),
      cargarConfig(),
    ]).finally(() => setCargando(false));
  }, [cargarConfig]);

  useEffect(() => {
    document.title = config.taller?.nombre || 'Taller';
  }, [config]);

  const login = useCallback(async (email, password) => {
    const r = await api.post('/auth/login', { email, password });
    setUsuario(r.usuario);
    return r.usuario;
  }, []);

  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => {});
    setUsuario(null);
  }, []);

  const puede = useCallback(
    (...permisos) => !!usuario && (usuario.rol === 'admin' || permisos.some((p) => usuario.permisos?.includes(p))),
    [usuario]
  );

  const value = useMemo(
    () => ({ usuario, cargando, login, logout, puede, config, recargarConfig: cargarConfig }),
    [usuario, cargando, login, logout, puede, config, cargarConfig]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
