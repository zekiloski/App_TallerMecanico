import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { CONDICIONES_IVA, ESTADOS_COMPRA } from '../../lib/etiquetas';
import { Badge, Campo, Interruptor, Modal, Spinner } from '../../components/ui';
import { dinero, fecha } from '../../lib/format';

export default function ProveedorForm({ proveedor, onCerrar, onGuardado }) {
  const { puede } = useAuth();
  const toast = useToast();
  const editando = !!proveedor;
  const [form, setForm] = useState({
    razon_social: proveedor?.razon_social || '',
    cuit: proveedor?.cuit || '',
    condicion_iva: proveedor?.condicion_iva || 'responsable_inscripto',
    rubro: proveedor?.rubro || '',
    contacto: proveedor?.contacto || '',
    telefono: proveedor?.telefono || '',
    email: proveedor?.email || '',
    direccion: proveedor?.direccion || '',
    notas: proveedor?.notas || '',
    activo: proveedor ? !!proveedor.activo : true,
  });
  const [compras, setCompras] = useState([]);
  const [campos, setCampos] = useState({});
  const [guardando, setGuardando] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  useEffect(() => {
    if (editando) api.get(`/compras/proveedores/${proveedor.id}`).then((p) => setCompras(p.compras)).catch(() => {});
  }, [editando, proveedor?.id]);

  const guardar = async () => {
    setGuardando(true);
    setCampos({});
    try {
      const p = editando ? await api.put(`/compras/proveedores/${proveedor.id}`, form) : await api.post('/compras/proveedores', form);
      toast.ok(editando ? 'Proveedor actualizado' : 'Proveedor creado');
      onGuardado(p);
    } catch (e) {
      setCampos(e.campos);
      toast.error(e.message);
    } finally {
      setGuardando(false);
    }
  };

  const soloLectura = !puede('compras.editar');
  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={editando ? proveedor.razon_social : 'Nuevo proveedor'}
      ancho="max-w-2xl"
      pie={
        !soloLectura && (
          <>
            <button className="btn-secondary" onClick={onCerrar}>Cancelar</button>
            <button className="btn-primary" onClick={guardar} disabled={guardando}>
              {guardando && <Spinner className="h-4 w-4 text-white" />} Guardar
            </button>
          </>
        )
      }
    >
      <fieldset disabled={soloLectura} className="grid gap-4 sm:grid-cols-2">
        <Campo label="Razón social" autoFocus value={form.razon_social} onChange={set('razon_social')} error={campos.razon_social} className="sm:col-span-2" />
        <Campo label="CUIT" inputMode="numeric" value={form.cuit} onChange={set('cuit')} />
        <Campo as="select" label="Condición de IVA" value={form.condicion_iva} onChange={set('condicion_iva')}>
          {Object.entries(CONDICIONES_IVA).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </Campo>
        <Campo label="Rubro" placeholder="Repuestos, lubricantes, tornería, rectificación…" value={form.rubro} onChange={set('rubro')} />
        <Campo label="Contacto" value={form.contacto} onChange={set('contacto')} />
        <Campo label="Teléfono / WhatsApp" type="tel" value={form.telefono} onChange={set('telefono')} />
        <Campo label="Email" type="email" value={form.email} onChange={set('email')} error={campos.email} />
        <Campo label="Dirección" value={form.direccion} onChange={set('direccion')} className="sm:col-span-2" />
        <Campo as="textarea" rows={2} label="Notas" value={form.notas} onChange={set('notas')} className="sm:col-span-2" />
        {editando && (
          <div className="sm:col-span-2">
            <Interruptor checked={form.activo} onChange={(v) => setForm((f) => ({ ...f, activo: v }))} label="Activo" descripcion="Los inactivos no aparecen al armar compras" />
          </div>
        )}
      </fieldset>
      {compras.length > 0 && (
        <div className="mt-6">
          <p className="mb-2 font-semibold">Últimas compras</p>
          <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
            {compras.map((c) => (
              <li key={c.id}>
                <Link to={`/compras/${c.id}`} className="flex items-center gap-3 py-2 hover:underline">
                  <span className="flex-1">
                    OC #{c.numero} · {fecha(c.fecha)}
                  </span>
                  <Badge tono={ESTADOS_COMPRA[c.estado]?.tono}>{ESTADOS_COMPRA[c.estado]?.nombre}</Badge>
                  <span className="w-28 text-right tabular-nums">{dinero(c.total, c.moneda)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}
