import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ROLES } from '../config/nav';
import { Avatar, Campo, PageHeader, Spinner } from '../components/ui';

export default function MiCuenta() {
  const { usuario } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ actual: '', nueva: '', repetir: '' });
  const [campos, setCampos] = useState({});
  const [guardando, setGuardando] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const guardar = async (e) => {
    e.preventDefault();
    if (form.nueva !== form.repetir) return setCampos({ repetir: 'Las contraseñas no coinciden' });
    setGuardando(true);
    setCampos({});
    try {
      await api.put('/auth/password', { actual: form.actual, nueva: form.nueva });
      setForm({ actual: '', nueva: '', repetir: '' });
      toast.ok('Contraseña actualizada. Se cerraron tus otras sesiones.');
    } catch (err) {
      setCampos(err.campos);
      toast.error(err.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <>
      <PageHeader titulo="Mi cuenta" />
      <div className="grid max-w-3xl grid-cols-1 gap-6">
        <div className="card flex items-center gap-4 p-5">
          <Avatar nombre={usuario.nombre} className="h-14 w-14 text-lg" />
          <div>
            <p className="text-lg font-semibold">{usuario.nombre}</p>
            <p className="text-sm text-slate-500">
              {usuario.email} · {ROLES[usuario.rol]}
            </p>
          </div>
        </div>
        <form onSubmit={guardar} className="card space-y-4 p-5">
          <h2 className="flex items-center gap-2 font-semibold">
            <KeyRound className="h-5 w-5 text-brand-600" /> Cambiar contraseña
          </h2>
          <Campo label="Contraseña actual" type="password" autoComplete="current-password" value={form.actual} onChange={set('actual')} error={campos.actual} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Campo label="Nueva contraseña" type="password" autoComplete="new-password" value={form.nueva} onChange={set('nueva')} error={campos.nueva} ayuda="Mínimo 8 caracteres." />
            <Campo label="Repetila" type="password" autoComplete="new-password" value={form.repetir} onChange={set('repetir')} error={campos.repetir} />
          </div>
          <div className="flex justify-end">
            <button className="btn-primary" disabled={guardando || !form.actual || !form.nueva}>
              {guardando && <Spinner className="h-4 w-4 text-white" />} Actualizar contraseña
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
