import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { Campo, Modal, Spinner } from '../ui';
import { Autocompletar } from '../ui/extra';

/**
 * Alta / edición de un neumático. Con `montarEn` se da de alta y se monta
 * directamente en la posición indicada.
 */
export default function NeumaticoForm({ neumatico, montarEn, onCerrar, onGuardado }) {
  const toast = useToast();
  const { puede } = useAuth();
  const [f, setF] = useState(() => ({
    codigo: neumatico?.codigo || '',
    marca: neumatico?.marca || '',
    modelo: neumatico?.modelo || '',
    medida: neumatico?.medida || '',
    serie_dot: neumatico?.serie_dot || '',
    profundidad_inicial: neumatico?.profundidad_inicial ?? '',
    cant_recapados: neumatico?.cant_recapados ?? 0,
    costo: neumatico?.costo ?? '',
    cliente_id: neumatico?.cliente_id ?? null,
  }));
  const [cliente, setCliente] = useState(neumatico?.cliente_nombre ? { id: neumatico.cliente_id, nombre: neumatico.cliente_nombre } : null);
  const [medidas, setMedidas] = useState([]);
  const [errores, setErrores] = useState({});
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    api.get('/neumaticos/medidas').then(setMedidas).catch(() => {});
  }, []);

  const guardar = async () => {
    setGuardando(true);
    setErrores({});
    try {
      const body = { ...f, cliente_id: cliente?.id ?? null };
      if (!puede('ordenes.precios')) delete body.costo;
      const n = neumatico ? await api.put(`/neumaticos/${neumatico.id}`, body) : await api.post('/neumaticos', { ...body, ...(montarEn || {}) });
      toast.ok(neumatico ? 'Neumático actualizado' : montarEn ? `Neumático ${n.codigo} dado de alta y montado` : `Neumático ${n.codigo} dado de alta`);
      onGuardado(n);
    } catch (e) {
      setErrores(e.campos || {});
      toast.error(e.message);
      setGuardando(false);
    }
  };

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={neumatico ? `Editar ${neumatico.codigo}` : montarEn ? `Nuevo neumático en ${montarEn.posicion}` : 'Nuevo neumático'}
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
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo label="Código / N° de fuego" value={f.codigo} onChange={(e) => setF({ ...f, codigo: e.target.value })} error={errores.codigo} ayuda={neumatico ? undefined : 'Vacío = se numera solo (N00001)'} />
        <Campo label="Medida" required list="medidas-neumatico" value={f.medida} onChange={(e) => setF({ ...f, medida: e.target.value })} error={errores.medida} placeholder="295/80 R22.5" />
        <datalist id="medidas-neumatico">
          {medidas.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
        <Campo label="Marca" value={f.marca} onChange={(e) => setF({ ...f, marca: e.target.value })} />
        <Campo label="Modelo" value={f.modelo} onChange={(e) => setF({ ...f, modelo: e.target.value })} />
        <Campo label="DOT / serie" value={f.serie_dot} onChange={(e) => setF({ ...f, serie_dot: e.target.value })} ayuda="Ej: DOT 2524 (semana 25 de 2024)" />
        <Campo
          label="Profundidad inicial (mm)"
          type="number"
          step="0.1"
          min="0"
          inputMode="decimal"
          value={f.profundidad_inicial}
          onChange={(e) => setF({ ...f, profundidad_inicial: e.target.value })}
          error={errores.profundidad_inicial}
        />
        <Campo label="Recapados previos" type="number" min="0" value={f.cant_recapados} onChange={(e) => setF({ ...f, cant_recapados: e.target.value })} disabled={!!neumatico} />
        {puede('ordenes.precios') && <Campo label="Costo" type="number" min="0" step="0.01" value={f.costo} onChange={(e) => setF({ ...f, costo: e.target.value })} />}
        <div className="sm:col-span-2">
          {cliente ? (
            <div className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">
              <span>
                Dueño: <span className="font-medium">{cliente.nombre}</span>
              </span>
              <button className="text-brand-600 underline" onClick={() => setCliente(null)}>
                Quitar
              </button>
            </div>
          ) : (
            <Autocompletar
              label={montarEn ? 'Dueño (vacío = el dueño del vehículo)' : 'Dueño (vacío = stock del taller)'}
              placeholder="Buscar cliente o flota…"
              buscar={(q) => api.get('/clientes', { q, pageSize: 10 }).then((r) => r.data)}
              onElegir={setCliente}
              renderItem={(c) => <span className="text-sm">{c.nombre}</span>}
            />
          )}
        </div>
      </div>
    </Modal>
  );
}
