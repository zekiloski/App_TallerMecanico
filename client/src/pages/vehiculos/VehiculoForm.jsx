import { useEffect, useMemo, useState } from 'react';
import { User, Building2, X } from 'lucide-react';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { useCatalogos } from '../../context/CatalogosContext';
import { COMBUSTIBLES } from '../../lib/etiquetas';
import { Campo, Modal, Spinner } from '../../components/ui';
import { Autocompletar } from '../../components/ui/extra';
import { SelectorFamilia, CamposExtra } from '../../components/vehiculos/CamposFamilia';

/** Alta / edición de vehículo. `cliente` opcional para precargar el titular. */
export default function VehiculoForm({ vehiculo, cliente: clienteInicial, onCerrar, onGuardado }) {
  const editando = !!vehiculo?.id;
  const { catalogos, familiaPorId } = useCatalogos();
  const toast = useToast();
  const [cliente, setCliente] = useState(
    clienteInicial || (vehiculo ? { id: vehiculo.cliente_id, nombre: vehiculo.cliente, tipo: vehiculo.cliente_tipo } : null)
  );
  const [centros, setCentros] = useState(clienteInicial?.centros || []);
  const [form, setForm] = useState(() => ({
    familia_id: vehiculo?.familia_id || catalogos?.familias[0]?.id || null,
    tipo_id: vehiculo?.tipo_id || '',
    centro_costo_id: vehiculo?.centro_costo_id || '',
    dominio: vehiculo?.dominio || '',
    marca: vehiculo?.marca || '',
    modelo: vehiculo?.modelo || '',
    version: vehiculo?.version || '',
    anio: vehiculo?.anio || '',
    vin: vehiculo?.vin || '',
    nro_motor: vehiculo?.nro_motor || '',
    combustible: vehiculo?.combustible || '',
    color: vehiculo?.color || '',
    titular: vehiculo?.titular || '',
    km_actual: '',
    horas_actual: '',
    datos_extra: vehiculo?.datos_extra || {},
    notas: vehiculo?.notas || '',
  }));
  const [campos, setCampos] = useState({});
  const [guardando, setGuardando] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));
  const familia = useMemo(() => familiaPorId[form.familia_id], [familiaPorId, form.familia_id]);

  // Al editar un vehículo de flota, se cargan sus centros de costo
  useEffect(() => {
    if (editando && vehiculo.cliente_tipo === 'empresa' && !centros.length) {
      api.get(`/clientes/${vehiculo.cliente_id}`).then((d) => setCentros(d.centros || [])).catch(() => {});
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const elegirCliente = async (c) => {
    setCliente(c);
    setForm((f) => ({ ...f, centro_costo_id: '' }));
    if (c.tipo === 'empresa') {
      const det = await api.get(`/clientes/${c.id}`).catch(() => null);
      setCentros(det?.centros || []);
    } else setCentros([]);
  };

  const guardar = async (e) => {
    e?.preventDefault();
    if (!cliente) return setCampos({ cliente_id: 'Elegí el cliente' });
    setGuardando(true);
    setCampos({});
    try {
      const { km_actual, horas_actual, ...resto } = form;
      const body = { ...resto, cliente_id: cliente.id };
      if (!editando) Object.assign(body, { km_actual, horas_actual });
      const r = editando ? await api.put(`/vehiculos/${vehiculo.id}`, body) : await api.post('/vehiculos', body);
      toast.ok(editando ? 'Vehículo actualizado' : 'Vehículo cargado');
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
      titulo={editando ? 'Editar vehículo' : 'Nuevo vehículo'}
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
        {/* Titular */}
        {cliente ? (
          <div className="flex items-center gap-3 rounded-xl bg-slate-50 px-4 py-3 dark:bg-slate-800/50">
            {cliente.tipo === 'empresa' ? <Building2 className="h-5 w-5 text-slate-400" /> : <User className="h-5 w-5 text-slate-400" />}
            <span className="flex-1 text-sm">
              <span className="block text-xs text-slate-500">Cliente</span>
              <span className="font-medium">{cliente.nombre}</span>
            </span>
            {!clienteInicial && (
              <button type="button" className="btn-ghost btn-icon" onClick={() => setCliente(null)} aria-label="Cambiar cliente">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        ) : (
          <Autocompletar
            label="Cliente"
            placeholder="Buscá por nombre, DNI/CUIT o teléfono"
            error={campos.cliente_id}
            buscar={(q) => api.get('/clientes', { q, pageSize: 8 }).then((r) => r.data)}
            onElegir={elegirCliente}
            renderItem={(c) => (
              <span>
                <span className="block text-sm font-medium">{c.nombre}</span>
                <span className="block text-xs text-slate-500">{[c.tipo === 'empresa' ? 'Flota' : 'Particular', c.doc_numero].filter(Boolean).join(' · ')}</span>
              </span>
            )}
          />
        )}

        {!editando && <SelectorFamilia valor={form.familia_id} onCambiar={(id) => setForm((f) => ({ ...f, familia_id: id, tipo_id: '', datos_extra: {} }))} error={campos.familia_id} />}

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Campo
            label="Dominio / patente"
            value={form.dominio}
            onChange={(e) => setForm((f) => ({ ...f, dominio: e.target.value.toUpperCase() }))}
            error={campos.dominio}
            placeholder="AB123CD"
            autoCapitalize="characters"
            className="col-span-2 sm:col-span-1"
          />
          <Campo as="select" label="Tipo" value={form.tipo_id} onChange={set('tipo_id')} error={campos.tipo_id}>
            <option value="">—</option>
            {familia?.tipos.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nombre}
              </option>
            ))}
          </Campo>
          <Campo label="Año" type="number" inputMode="numeric" value={form.anio} onChange={set('anio')} error={campos.anio} />
          <Campo label="Marca" value={form.marca} onChange={set('marca')} error={campos.marca} required />
          <Campo label="Modelo" value={form.modelo} onChange={set('modelo')} error={campos.modelo} required />
          <Campo label="Versión" value={form.version} onChange={set('version')} className="col-span-2 sm:col-span-1" />
          <Campo as="select" label="Combustible" value={form.combustible} onChange={set('combustible')}>
            <option value="">—</option>
            {Object.entries(COMBUSTIBLES).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Campo>
          <Campo label="Color" value={form.color} onChange={set('color')} />
          <Campo label="VIN / chasis" value={form.vin} onChange={(e) => setForm((f) => ({ ...f, vin: e.target.value.toUpperCase() }))} className="col-span-2 sm:col-span-1" />
          <Campo label="N° de motor" value={form.nro_motor} onChange={set('nro_motor')} className="col-span-2 sm:col-span-1" />
          <Campo label="Titular (si es otro)" value={form.titular} onChange={set('titular')} className="col-span-2" />
          {!editando && familia?.usa_km ? (
            <Campo label="Km actuales" type="number" inputMode="numeric" value={form.km_actual} onChange={set('km_actual')} error={campos.km_actual || campos.km} />
          ) : null}
          {!editando && familia?.usa_horas ? (
            <Campo label="Horas de motor" type="number" inputMode="decimal" value={form.horas_actual} onChange={set('horas_actual')} error={campos.horas_actual || campos.horas} />
          ) : null}
          {centros.length > 0 && (
            <Campo as="select" label="Centro de costo" value={form.centro_costo_id} onChange={set('centro_costo_id')} className="col-span-2 sm:col-span-1">
              <option value="">—</option>
              {centros.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </Campo>
          )}
        </div>

        {familia?.campos.length > 0 && (
          <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/50">
            <p className="mb-3 text-sm font-semibold">Datos técnicos · {familia.nombre}</p>
            <CamposExtra campos={familia.campos} valores={form.datos_extra} onCambiar={set('datos_extra')} errores={campos} />
          </div>
        )}
        <Campo as="textarea" label="Notas" value={form.notas} onChange={set('notas')} />
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
