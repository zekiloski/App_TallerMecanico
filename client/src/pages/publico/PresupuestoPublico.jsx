import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { FileText, FileDown, CheckCircle2, XCircle, Clock, Phone } from 'lucide-react';
import { api } from '../../lib/api';
import { ESTADOS_PRESUPUESTO } from '../../lib/etiquetas';
import { Badge, Campo, PantallaCarga, Spinner } from '../../components/ui';
import Decision, { decisionesIniciales } from '../../components/presupuestos/Decision';
import { BotonTema } from '../../components/layout/AppLayout';
import { dinero, fecha } from '../../lib/format';

export function Encabezado({ taller }) {
  return (
    <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="mx-auto flex h-16 max-w-2xl items-center justify-between gap-3 px-4">
        <div className="flex min-w-0 items-center gap-3">
          {taller?.logo_url ? <img src={taller.logo_url} alt="" className="h-10 w-10 rounded-lg object-contain" /> : <FileText className="h-8 w-8 text-brand-600" />}
          <span className="truncate font-semibold">{taller?.nombre || 'Taller'}</span>
        </div>
        <div className="flex items-center gap-1">
          {taller?.telefono && (
            <a href={`tel:${taller.telefono}`} className="btn-ghost btn-icon" aria-label="Llamar al taller">
              <Phone className="h-5 w-5" />
            </a>
          )}
          <BotonTema />
        </div>
      </div>
    </header>
  );
}

/** Resultado final (ya respondido, vencido o reemplazado) */
function Estado({ p }) {
  const ok = ['aprobado', 'aprobado_parcial'].includes(p.estado);
  const Icono = ok ? CheckCircle2 : p.estado === 'rechazado' ? XCircle : Clock;
  const textos = {
    aprobado: 'Aprobaste el presupuesto. ¡Gracias! Ya nos ponemos a trabajar.',
    aprobado_parcial: 'Aprobaste parte del presupuesto. ¡Gracias! Hacemos lo que aprobaste.',
    rechazado: 'No aprobaste este presupuesto. Si querés hablarlo, comunicate con el taller.',
    vencido: 'Este presupuesto venció. Pedile al taller una versión actualizada.',
    reemplazado: 'Este presupuesto fue reemplazado por una versión más nueva. Pedile al taller el link actualizado.',
    borrador: 'Este presupuesto todavía no está listo.',
  };
  return (
    <div className="card p-6 text-center">
      <Icono className={`mx-auto h-14 w-14 ${ok ? 'text-emerald-500' : p.estado === 'rechazado' ? 'text-red-500' : 'text-slate-400'}`} />
      <p className="mt-3 text-lg font-semibold">{ESTADOS_PRESUPUESTO[p.estado]?.nombre}</p>
      <p className="mt-1 text-slate-500">{textos[p.estado]}</p>
      {p.estado === 'aprobado_parcial' && <p className="mt-3 text-xl font-bold">{dinero(p.aprobado.total)}</p>}
    </div>
  );
}

export default function PresupuestoPublico() {
  const { token } = useParams();
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [decisiones, setDecisiones] = useState({});
  const [nombre, setNombre] = useState('');
  const [comentario, setComentario] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState('');

  useEffect(() => {
    api
      .get(`/publico/presupuestos/${token}`)
      .then((d) => {
        setDatos(d);
        setDecisiones(decisionesIniciales(d.presupuesto.items));
        document.title = `Presupuesto #${d.presupuesto.numero} · ${d.taller?.nombre || 'Taller'}`;
      })
      .catch((e) => setError(e.message));
  }, [token]);

  if (error) {
    return (
      <div className="min-h-screen">
        <Encabezado />
        <main className="mx-auto max-w-2xl px-4 py-10">
          <div className="card p-8 text-center">
            <XCircle className="mx-auto h-12 w-12 text-slate-400" />
            <p className="mt-3 font-semibold">No pudimos abrir el presupuesto</p>
            <p className="mt-1 text-sm text-slate-500">{error}</p>
          </div>
        </main>
      </div>
    );
  }
  if (!datos) return <PantallaCarga />;

  const p = datos.presupuesto;
  const pendiente = p.estado === 'enviado';

  const responder = async (todoRechazado = false) => {
    setEnviando(true);
    setErrorEnvio('');
    try {
      const dec = todoRechazado ? Object.fromEntries(p.items.map((i) => [i.id, 'rechazado'])) : decisiones;
      const r = await api.post(`/publico/presupuestos/${token}/responder`, { decisiones: dec, nombre, comentario });
      setDatos((d) => ({ ...d, presupuesto: r }));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setErrorEnvio(e.message);
    } finally {
      setEnviando(false);
    }
  };

  const aprobados = p.items.filter((i) => decisiones[i.id] === 'aprobado').length;

  return (
    <div className="min-h-screen pb-10">
      <Encabezado taller={datos.taller} />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-6">
        <div className="card p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold">
              Presupuesto #{p.numero}
              {p.version > 1 && <span className="text-slate-400"> v{p.version}</span>}
            </h1>
            <Badge tono={ESTADOS_PRESUPUESTO[p.estado]?.tono}>{ESTADOS_PRESUPUESTO[p.estado]?.nombre}</Badge>
          </div>
          <p className="mt-1 text-slate-600 dark:text-slate-300">Hola {p.cliente.nombre.split(' ')[0]} 👋</p>
          {p.vehiculo && (
            <p className="text-sm text-slate-500">
              <span className="font-mono font-semibold">{p.vehiculo.dominio || 'S/D'}</span> · {p.vehiculo.marca} {p.vehiculo.modelo} {p.vehiculo.anio || ''}
            </p>
          )}
          <p className="mt-2 text-sm text-slate-500">
            Fecha {fecha(p.created_at)} · Válido hasta <b>{fecha(p.fecha_vencimiento)}</b>
          </p>
          <a href={`/api/publico/presupuestos/${token}/pdf`} target="_blank" rel="noreferrer" className="btn-secondary mt-4 w-full sm:w-auto">
            <FileDown className="h-4 w-4" /> Descargar PDF
          </a>
        </div>

        {!pendiente && <Estado p={p} />}

        {p.notas && (
          <div className="card p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Observaciones del taller</p>
            <p className="mt-1 whitespace-pre-line text-sm">{p.notas}</p>
          </div>
        )}

        <div className="card p-4 sm:p-5">
          {pendiente ? (
            <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">
              Elegí qué trabajos querés que hagamos. Los precios están <b>sin IVA</b>; abajo ves el total final.
            </p>
          ) : (
            <p className="mb-3 text-sm font-semibold">Detalle</p>
          )}
          <Decision
            items={p.items}
            decisiones={pendiente ? decisiones : Object.fromEntries(p.items.map((i) => [i.id, i.estado === 'pendiente' ? 'aprobado' : i.estado]))}
            onCambiar={setDecisiones}
            deshabilitado={!pendiente}
          />
        </div>

        {pendiente && (
          <div className="card space-y-4 p-5">
            <Campo label="Tu nombre" placeholder="Para saber quién aprobó" value={nombre} onChange={(e) => setNombre(e.target.value)} />
            <Campo as="textarea" rows={3} label="¿Algo para comentarnos? (opcional)" value={comentario} onChange={(e) => setComentario(e.target.value)} />
            {errorEnvio && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">{errorEnvio}</p>}
            <button className="btn-primary w-full py-4 text-base" disabled={enviando || aprobados === 0} onClick={() => responder(false)}>
              {enviando ? <Spinner className="h-5 w-5 text-white" /> : <CheckCircle2 className="h-5 w-5" />}
              {aprobados === p.items.length ? 'Aprobar presupuesto' : `Aprobar ${aprobados} de ${p.items.length} ítems`}
            </button>
            <button className="btn-ghost w-full text-red-600" disabled={enviando} onClick={() => responder(true)}>
              No aprobar nada por ahora
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
