import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Modal } from '../components/ui';

const ConfirmContext = createContext(null);

/** const confirmar = useConfirm(); if (await confirmar({ titulo, texto })) ... */
export function ConfirmProvider({ children }) {
  const [opts, setOpts] = useState(null);
  const resolver = useRef(null);

  const confirmar = useCallback(
    (o) =>
      new Promise((resolve) => {
        resolver.current = resolve;
        setOpts(o);
      }),
    []
  );

  const cerrar = (valor) => {
    resolver.current?.(valor);
    setOpts(null);
  };

  return (
    <ConfirmContext.Provider value={confirmar}>
      {children}
      <Modal
        abierto={!!opts}
        onCerrar={() => cerrar(false)}
        titulo={opts?.titulo || '¿Confirmás?'}
        ancho="max-w-md"
        pie={
          <>
            <button className="btn-secondary" onClick={() => cerrar(false)}>
              Cancelar
            </button>
            <button className={opts?.peligro ? 'btn-danger' : 'btn-primary'} onClick={() => cerrar(true)} autoFocus>
              {opts?.boton || 'Confirmar'}
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-600 dark:text-slate-300">{opts?.texto}</p>
      </Modal>
    </ConfirmContext.Provider>
  );
}

export const useConfirm = () => useContext(ConfirmContext);
