import { useState } from 'react';
import { User, Building2 } from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { CONDICIONES_IVA } from '../../lib/etiquetas';
import { Campo, Modal, Spinner } from '../../components/ui';
import { Opciones } from '../../components/ui/extra';

const VACIO = {
  tipo: 'particular',
  nombre: '',
  nombre_fantasia: '',
  doc_tipo: 'DNI',
  doc_numero: '',
  condicion_iva: 'consumidor_final',
  telefono: '',
  whatsapp: '',
  email: '',
  direccion: '',
  localidad: '',
  provincia: '',
  limite_aprobacion_auto: '',
  dias_cc: '',
  limite_credito: '',
  notas: '',
};

export default function ClienteForm({ cliente, onCerrar, onGuardado }) {
  const editando = !!cliente?.id;
  const [form, setForm] = useState(() => {
    const base = { ...VACIO, ...(cliente || {}) };
    for (const k of Object.keys(base)) if (base[k] == null) base[k] = '';
    return base;
  });
  const [campos, setCampos] = useState({});
  const [guardando, setGuardando] = useState(false);
  const toast = useToast();
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));
  const empresa = form.tipo === 'empresa';

  const cambiarTipo = (tipo) =>
    setForm((f) => ({
      ...f,
      tipo,
      doc_tipo: tipo === 'empresa' ? 'CUIT' : 'DNI',
      condicion_iva: tipo === 'empresa' ? 'responsable_inscripto' : 'consumidor_final',
    }));

  const guardar = async (e) => {
    e?.preventDefault();
    setGuardando(true);
    setCampos({});
    try {
      const body = Object.fromEntries(Object.keys(VACIO).map((k) => [k, form[k]]));
      if (!body.whatsapp && body.telefono) body.whatsapp = body.telefono;
      const r = editando ? await api.put(`/clientes/${cliente.id}`, body) : await api.post('/clientes', body);
      toast.ok(editando ? 'Cliente actualizado' : 'Cliente creado');
      onGuardado(r);
    } catch (err) {
      setCampos(err.campos);
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={editando ? 'Editar cliente' : 'Nuevo cliente'}
      ancho="max-w-2xl"
      pie={
        <>
          <button className="btn-secondary" onClick={onCerrar}>
            Cancelar
          </button>
          <button className="btn-primary" onClick={guardar} disabled={guardando}>
            {guardando && <Spinner className="h-4 w-4 text-white" />} Guardar
          </button>
        </>
      }
    >
      <form onSubmit={guardar} className="space-y-5">
        <Opciones
          columnas="grid-cols-2"
          valor={form.tipo}
          onCambiar={cambiarTipo}
          opciones={[
            { valor: 'particular', label: 'Particular', icono: User },
            { valor: 'empresa', label: 'Empresa / flota', icono: Building2 },
          ]}
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Campo
            label={empresa ? 'Razón social' : 'Nombre y apellido'}
            value={form.nombre}
            onChange={set('nombre')}
            error={campos.nombre}
            required
            autoFocus
            className="sm:col-span-2"
          />
          {empresa && <Campo label="Nombre de fantasía" value={form.nombre_fantasia} onChange={set('nombre_fantasia')} className="sm:col-span-2" />}
          <div className="flex gap-2">
            <Campo as="select" label="Doc." value={form.doc_tipo} onChange={set('doc_tipo')} className="w-24 shrink-0">
              {['DNI', 'CUIT', 'CUIL', 'PAS'].map((d) => (
                <option key={d}>{d}</option>
              ))}
            </Campo>
            <Campo label="Número" inputMode="numeric" value={form.doc_numero} onChange={set('doc_numero')} error={campos.doc_numero} className="flex-1" />
          </div>
          <Campo as="select" label="Condición frente al IVA" value={form.condicion_iva} onChange={set('condicion_iva')}>
            {Object.entries(CONDICIONES_IVA).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Campo>
          <Campo label="Teléfono" type="tel" value={form.telefono} onChange={set('telefono')} error={campos.telefono} />
          <Campo label="WhatsApp" type="tel" value={form.whatsapp} onChange={set('whatsapp')} ayuda="Si lo dejás vacío se usa el teléfono." />
          <Campo label="Email" type="email" value={form.email} onChange={set('email')} error={campos.email} className="sm:col-span-2" />
          <Campo label="Dirección" value={form.direccion} onChange={set('direccion')} className="sm:col-span-2" />
          <Campo label="Localidad" value={form.localidad} onChange={set('localidad')} />
          <Campo label="Provincia" value={form.provincia} onChange={set('provincia')} />
        </div>

        {empresa && (
          <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
            <p className="mb-3 text-sm font-semibold">Flota y cuenta corriente</p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Campo
                label="Aprobación automática hasta ($)"
                type="number"
                min="0"
                inputMode="decimal"
                value={form.limite_aprobacion_auto}
                onChange={set('limite_aprobacion_auto')}
                ayuda="Presupuestos debajo de este monto (sin IVA) se aprueban solos. 0 = nunca."
              />
              <Campo label="Días de cuenta corriente" type="number" min="0" inputMode="numeric" value={form.dias_cc} onChange={set('dias_cc')} />
              <Campo label="Límite de crédito ($)" type="number" min="0" inputMode="decimal" value={form.limite_credito} onChange={set('limite_credito')} />
            </div>
          </div>
        )}
        <Campo as="textarea" label="Notas internas" value={form.notas} onChange={set('notas')} />
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
