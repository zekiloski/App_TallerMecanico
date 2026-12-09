import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Eraser } from 'lucide-react';

/** Firma en pantalla con el dedo o el mouse. ref.current.obtener() → dataURL o null */
const FirmaCanvas = forwardRef(function FirmaCanvas({ alto = 180 }, ref) {
  const canvasRef = useRef(null);
  const dibujando = useRef(false);
  const ultimo = useRef(null);
  const [vacia, setVacia] = useState(true);

  const ajustar = () => {
    const c = canvasRef.current;
    const ratio = window.devicePixelRatio || 1;
    const ancho = c.parentElement.clientWidth;
    c.width = ancho * ratio;
    c.height = alto * ratio;
    c.style.width = `${ancho}px`;
    c.style.height = `${alto}px`;
    const ctx = c.getContext('2d');
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f172a';
    setVacia(true);
  };

  useEffect(() => {
    ajustar();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pos = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const inicio = (e) => {
    e.preventDefault();
    canvasRef.current.setPointerCapture(e.pointerId);
    dibujando.current = true;
    ultimo.current = pos(e);
  };
  const mover = (e) => {
    if (!dibujando.current) return;
    const p = pos(e);
    const ctx = canvasRef.current.getContext('2d');
    ctx.beginPath();
    ctx.moveTo(ultimo.current.x, ultimo.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ultimo.current = p;
    if (vacia) setVacia(false);
  };
  const fin = () => (dibujando.current = false);

  useImperativeHandle(ref, () => ({
    obtener: () => (vacia ? null : canvasRef.current.toDataURL('image/png')),
    limpiar: ajustar,
    vacia,
  }));

  return (
    <div>
      <div className="relative overflow-hidden rounded-xl border-2 border-dashed border-slate-300 bg-white dark:border-slate-600">
        <canvas
          ref={canvasRef}
          className="block touch-none"
          onPointerDown={inicio}
          onPointerMove={mover}
          onPointerUp={fin}
          onPointerLeave={fin}
        />
        {vacia && (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400">
            Firmá acá con el dedo
          </p>
        )}
        <div className="pointer-events-none absolute inset-x-6 bottom-8 border-b border-slate-300" />
      </div>
      <button type="button" onClick={ajustar} className="btn-ghost mt-2 min-h-[36px] text-xs">
        <Eraser className="h-4 w-4" /> Borrar firma
      </button>
    </div>
  );
});

export default FirmaCanvas;
