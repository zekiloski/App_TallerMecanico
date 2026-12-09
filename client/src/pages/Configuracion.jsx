import { useEffect, useState } from 'react';
import { Building2, Shapes, Save, ImagePlus, BadgeDollarSign, Settings2, Library, Globe } from 'lucide-react';
import { useRef } from 'react';
import { subirArchivo, urlArchivo } from '../lib/archivos';
import { useCatalogos } from '../context/CatalogosContext';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { ICONOS_FAMILIA } from '../config/nav';
import { Campo, Interruptor, PageHeader, PantallaCarga, Spinner } from '../components/ui';
import { Agenda, Avisos, Boxes } from './configuracion/ConfigAgendaAvisos';
import ConfigCatalogos, { PortalConfig } from './configuracion/ConfigCatalogos';
import { Tabs } from '../components/ui/extra';
import { useSearchParams } from 'react-router-dom';

function DatosTaller() {
  const [form, setForm] = useState(null);
  const [campos, setCampos] = useState({});
  const [guardando, setGuardando] = useState(false);
  const toast = useToast();
  const { recargarConfig } = useAuth();
  const logoRef = useRef(null);

  useEffect(() => {
    api.get('/config').then((c) => setForm(c.taller || {})).catch((e) => toast.error(e.message));
  }, [toast]);

  if (!form) return <PantallaCarga />;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const subirLogo = async (file) => {
    if (!file) return;
    setGuardando(true);
    try {
      const a = await subirArchivo(file, { entidad: 'configuracion', categoria: 'logo' });
      const nuevo = { ...form, logo_archivo_id: a.id };
      await api.put('/config/taller', nuevo);
      setForm(nuevo);
      await recargarConfig();
      toast.ok('Logo actualizado');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const guardar = async (e) => {
    e.preventDefault();
    setGuardando(true);
    setCampos({});
    try {
      await api.put('/config/taller', form);
      await recargarConfig();
      toast.ok('Datos del taller guardados');
    } catch (err) {
      setCampos(err.campos);
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form onSubmit={guardar} className="card p-5 sm:p-6">
      <div className="mb-5 flex items-center gap-3">
        <Building2 className="h-5 w-5 text-brand-600" />
        <div>
          <h2 className="font-semibold">Datos del taller</h2>
          <p className="text-sm text-slate-500">Aparecen en los PDF de órdenes, presupuestos y comprobantes.</p>
        </div>
      </div>
      <div className="mb-5 flex items-center gap-4">
        {form.logo_archivo_id ? (
          <img src={urlArchivo(form.logo_archivo_id)} alt="Logo" className="h-16 w-16 rounded-xl border border-slate-200 object-contain p-1 dark:border-slate-700" />
        ) : (
          <img src="/favicon.svg" alt="" className="h-16 w-16 opacity-60" />
        )}
        <div>
          <button type="button" className="btn-secondary" onClick={() => logoRef.current.click()} disabled={guardando}>
            <ImagePlus className="h-4 w-4" /> {form.logo_archivo_id ? 'Cambiar logo' : 'Subir logo'}
          </button>
          <p className="mt-1 text-xs text-slate-500">JPG o PNG (para que salga en los PDF).</p>
          <input ref={logoRef} type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => (subirLogo(e.target.files[0]), (e.target.value = ''))} />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Campo label="Nombre del taller" value={form.nombre || ''} onChange={set('nombre')} error={campos.nombre} required />
        <Campo label="Razón social" value={form.razon_social || ''} onChange={set('razon_social')} />
        <Campo label="CUIT" value={form.cuit || ''} onChange={set('cuit')} placeholder="30-12345678-9" />
        <Campo as="select" label="Condición frente al IVA" value={form.condicion_iva || ''} onChange={set('condicion_iva')}>
          <option value="responsable_inscripto">Responsable inscripto</option>
          <option value="monotributo">Monotributo</option>
          <option value="exento">Exento</option>
        </Campo>
        <Campo label="Dirección" value={form.direccion || ''} onChange={set('direccion')} />
        <Campo label="Localidad" value={form.localidad || ''} onChange={set('localidad')} />
        <Campo label="Teléfono" type="tel" value={form.telefono || ''} onChange={set('telefono')} />
        <Campo label="WhatsApp" type="tel" value={form.whatsapp || ''} onChange={set('whatsapp')} placeholder="5491122334455" ayuda="Con código de país, sin + ni espacios." />
        <Campo label="Email" type="email" value={form.email || ''} onChange={set('email')} className="sm:col-span-2" />
      </div>
      <div className="mt-6 flex justify-end">
        <button className="btn-primary" disabled={guardando}>
          {guardando ? <Spinner className="h-4 w-4 text-white" /> : <Save className="h-4 w-4" />} Guardar
        </button>
      </div>
    </form>
  );
}

function Familias() {
  const [familias, setFamilias] = useState(null);
  const toast = useToast();
  const { recargarConfig } = useAuth();
  const { recargar } = useCatalogos();

  useEffect(() => {
    api.get('/config/familias').then(setFamilias).catch((e) => toast.error(e.message));
  }, [toast]);

  const actualizar = async (id, cambios) => {
    try {
      const f = await api.put(`/config/familias/${id}`, cambios);
      setFamilias((lista) => lista.map((x) => (x.id === id ? f : x)));
      recargarConfig();
      recargar();
      toast.ok('Cambios guardados');
    } catch (e) {
      toast.error(e.message);
    }
  };

  if (!familias) return <PantallaCarga />;

  return (
    <section className="card p-5 sm:p-6">
      <div className="mb-5 flex items-center gap-3">
        <Shapes className="h-5 w-5 text-brand-600" />
        <div>
          <h2 className="font-semibold">Familias de vehículos</h2>
          <p className="text-sm text-slate-500">
            Activá solo las que atiende el taller. La tarifa de mano de obra (sin IVA) se sugiere en cada orden.
          </p>
        </div>
      </div>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {familias.map((f) => {
          const Icono = ICONOS_FAMILIA[f.codigo] || Shapes;
          return (
            <li key={f.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
              <div className="flex flex-1 items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800">
                  <Icono className="h-6 w-6" />
                </span>
                <div>
                  <p className="font-medium">{f.nombre}</p>
                  <p className="text-xs text-slate-500">
                    Controla por {[f.usa_km && 'km', f.usa_horas && 'horas de motor'].filter(Boolean).join(' y ')}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 text-sm">
                  <span className="text-slate-500">$/hora</span>
                  <input
                    type="number"
                    min="0"
                    step="500"
                    defaultValue={f.tarifa_hora}
                    onBlur={(e) => Number(e.target.value) !== Number(f.tarifa_hora) && actualizar(f.id, { tarifa_hora: Number(e.target.value) })}
                    className="input w-32 text-right"
                  />
                </label>
                <Interruptor label="" checked={!!f.activa} onChange={(v) => actualizar(f.id, { activa: v })} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Precios() {
  const toast = useToast();
  const { recargar } = useCatalogos();
  const [form, setForm] = useState(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    api
      .get('/config')
      .then((c) => {
        const f = c.facturacion || {};
        const p = c.presupuestos || {};
        setForm({
          cotizacion_usd: f.cotizacion_usd ?? '',
          margen_default: f.margen_default ?? 40,
          iva_default: f.iva_default ?? 21,
          punto_venta: f.punto_venta ?? 1,
          dias_vencimiento: p.dias_vencimiento ?? 15,
          texto_pie: p.texto_pie || '',
        });
      })
      .catch((e) => toast.error(e.message));
  }, [toast]);

  const guardar = async (e) => {
    e.preventDefault();
    setGuardando(true);
    try {
      await api.put('/config/precios', form);
      recargar();
      toast.ok('Cambios guardados');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  if (!form) return <PantallaCarga />;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <form onSubmit={guardar} className="card p-5 sm:p-6 xl:col-span-2">
      <div className="mb-5 flex items-center gap-3">
        <BadgeDollarSign className="h-5 w-5 text-brand-600" />
        <div>
          <h2 className="font-semibold">Precios y presupuestos</h2>
          <p className="text-sm text-slate-500">Los precios se cargan sin IVA (Responsable Inscripto). La cotización se usa para los repuestos con costo en dólares.</p>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Campo label="Cotización del dólar (ARS)" type="number" min="0" step="0.01" inputMode="decimal" value={form.cotizacion_usd} onChange={set('cotizacion_usd')} />
        <Campo label="Margen sugerido de repuestos %" type="number" min="0" inputMode="decimal" value={form.margen_default} onChange={set('margen_default')} />
        <Campo as="select" label="IVA por defecto" value={form.iva_default} onChange={set('iva_default')}>
          {[21, 10.5, 27, 0].map((a) => (
            <option key={a} value={a}>{a}%</option>
          ))}
        </Campo>
        <Campo label="Punto de venta (comprobantes)" type="number" min="1" inputMode="numeric" value={form.punto_venta ?? 1} onChange={set('punto_venta')} />
        <Campo label="Validez de presupuestos (días)" type="number" min="1" max="365" inputMode="numeric" value={form.dias_vencimiento} onChange={set('dias_vencimiento')} />
        <Campo as="textarea" rows={2} label="Texto al pie de los presupuestos" value={form.texto_pie} onChange={set('texto_pie')} className="sm:col-span-2 lg:col-span-4" />
      </div>
      <div className="mt-5 flex justify-end">
        <button className="btn-primary" disabled={guardando}>
          {guardando ? <Spinner className="h-4 w-4 text-white" /> : <Save className="h-4 w-4" />} Guardar
        </button>
      </div>
    </form>
  );
}

export default function Configuracion() {
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') || 'general';
  return (
    <>
      <PageHeader titulo="Configuración" subtitulo="Datos del taller, familias, precios, agenda, avisos, catálogos y portal" />
      <Tabs
        tabs={[
          { id: 'general', label: 'General', icono: Settings2 },
          { id: 'catalogos', label: 'Catálogos', icono: Library },
          { id: 'portal', label: 'Portal de clientes', icono: Globe },
        ]}
        activa={tab}
        onCambiar={(t) => setSp({ tab: t }, { replace: true })}
      />
      {tab === 'general' && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <DatosTaller />
          <Familias />
          <Precios />
          <Agenda />
          <Boxes />
          <Avisos />
        </div>
      )}
      {tab === 'catalogos' && <ConfigCatalogos />}
      {tab === 'portal' && (
        <div className="max-w-2xl">
          <PortalConfig />
        </div>
      )}
    </>
  );
}
