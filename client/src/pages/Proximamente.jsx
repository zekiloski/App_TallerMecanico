import { Hammer } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { ITEMS } from '../config/nav';
import { PageHeader, Vacio } from '../components/ui';

export default function Proximamente() {
  const { pathname } = useLocation();
  const item = ITEMS.find((i) => i.to !== '/' && pathname.startsWith(i.to));
  return (
    <>
      <PageHeader titulo={item?.label || 'Próximamente'} />
      <div className="card">
        <Vacio
          icono={Hammer}
          titulo="Módulo en construcción"
          texto={item ? `Este módulo se construye en la Fase ${item.fase} del proyecto.` : 'Esta sección todavía no está disponible.'}
        />
      </div>
    </>
  );
}
