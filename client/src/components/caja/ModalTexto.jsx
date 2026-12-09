import { useState } from 'react';
import { Campo, Modal, Spinner } from '../ui';

/** Pide un texto (motivo de anulación, etc.) */
export default function ModalTexto({ titulo, label, boton = 'Confirmar', peligro, onCerrar, onAceptar }) {
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const aceptar = async () => {
    setEnviando(true);
    try {
      await onAceptar(texto);
    } finally {
      setEnviando(false);
    }
  };
  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={titulo}
      pie={
        <>
          <button className="btn-secondary" onClick={onCerrar}>
            Cancelar
          </button>
          <button className={peligro ? 'btn-danger' : 'btn-primary'} disabled={!texto.trim() || enviando} onClick={aceptar}>
            {enviando && <Spinner className="h-4 w-4" />} {boton}
          </button>
        </>
      }
    >
      <Campo label={label} value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus />
    </Modal>
  );
}

