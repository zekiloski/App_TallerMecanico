import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';

const CatalogosContext = createContext(null);

/** Familias, campos, estados, boxes, servicios y mecánicos: se cargan una vez */
export function CatalogosProvider({ children }) {
  const [catalogos, setCatalogos] = useState(null);

  const recargar = useCallback(() => api.get('/catalogos').then(setCatalogos).catch(() => {}), []);
  useEffect(() => {
    recargar();
  }, [recargar]);

  const value = useMemo(() => {
    const familiaPorId = Object.fromEntries((catalogos?.familias || []).map((f) => [f.id, f]));
    const familiaPorCodigo = Object.fromEntries((catalogos?.familias || []).map((f) => [f.codigo, f]));
    return { catalogos, recargar, familiaPorId, familiaPorCodigo };
  }, [catalogos, recargar]);

  return <CatalogosContext.Provider value={value}>{children}</CatalogosContext.Provider>;
}

export const useCatalogos = () => useContext(CatalogosContext);
