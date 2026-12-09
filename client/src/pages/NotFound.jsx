import { Link } from 'react-router-dom';
import { MapPinOff } from 'lucide-react';
import { Vacio } from '../components/ui';

export default function NotFound() {
  return (
    <div className="card">
      <Vacio
        icono={MapPinOff}
        titulo="Página no encontrada"
        texto="La dirección no existe o fue movida."
        accion={
          <Link to="/" className="btn-primary">
            Volver al inicio
          </Link>
        }
      />
    </div>
  );
}
