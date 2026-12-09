import { useCallback, useEffect, useState } from 'react';
import { Plus, Search, UserCog, ShieldCheck, Pencil } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { ROLES } from '../config/nav';
import { Avatar, Badge, Campo, Interruptor, Modal, PageHeader, Paginacion, PantallaCarga, Spinner, Vacio } from '../components/ui';
import { cx, relativo } from '../lib/format';

// Los usuarios del portal (flota/cliente) se crean desde la ficha del cliente
const ROLES_INTERNOS = ['admin', 'administracion', 'jefe_taller', 'mecanico'];
const TONO_ROL = { admin: 'orange', administracion: 'sky', jefe_taller: 'violet', mecanico: 'slate', flota: 'emerald', cliente: 'cyan' };

const VACIO = { nombre: '', email: '', rol: 'mecanico', telefono: '', password: '', activo: true };

function FormUsuario({ usuario, onCerrar, onGuardado }) {
  const editando = !!usuario?.id;
  const [form, setForm] = useState(editando ? { ...VACIO, ...usuario, password: '' } : VACIO);
  const [campos, setCampos] = useState({});
  const [guardando, setGuardando] = useState(false);
  const toast = useToast();
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));

  const guardar = async (e) => {
    e?.preventDefault();
    setGuardando(true);
    setCampos({});
    try {
      const body = { nombre: form.nombre, email: form.email, rol: form.rol, telefono: form.telefono || null, activo: form.activo };
      if (form.password) body.password = form.password;
      const r = editando ? await api.put(`/usuarios/${usuario.id}`, body) : await api.post('/usuarios', body);
      toast.ok(editando ? 'Usuario actualizado' : 'Usuario creado');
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
      titulo={editando ? 'Editar usuario' : 'Nuevo usuario'}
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
      <form onSubmit={guardar} className="space-y-4">
        <Campo label="Nombre y apellido" value={form.nombre} onChange={set('nombre')} error={campos.nombre} required autoFocus />
        <Campo label="Email" type="email" value={form.email} onChange={set('email')} error={campos.email} required />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Campo as="select" label="Rol" value={form.rol} onChange={set('rol')} error={campos.rol}>
            {ROLES_INTERNOS.map((r) => (
              <option key={r} value={r}>
                {ROLES[r]}
              </option>
            ))}
          </Campo>
          <Campo label="Teléfono" type="tel" value={form.telefono || ''} onChange={set('telefono')} error={campos.telefono} />
        </div>
        <Campo
          label={editando ? 'Nueva contraseña' : 'Contraseña'}
          type="password"
          autoComplete="new-password"
          value={form.password}
          onChange={set('password')}
          error={campos.password}
          ayuda={editando ? 'Dejala vacía para no cambiarla. Si la cambiás, se cierran sus sesiones.' : 'Mínimo 8 caracteres.'}
          required={!editando}
        />
        {editando && (
          <Interruptor
            label="Usuario activo"
            descripcion="Si lo desactivás, no puede ingresar más."
            checked={form.activo}
            onChange={set('activo')}
          />
        )}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}

function MatrizPermisos() {
  const [datos, setDatos] = useState(null);
  const [guardando, setGuardando] = useState(null);
  const toast = useToast();

  useEffect(() => {
    api.get('/usuarios/permisos').then(setDatos).catch((e) => toast.error(e.message));
  }, [toast]);

  if (!datos) return <PantallaCarga />;
  const roles = ROLES_INTERNOS.filter((r) => r !== 'admin');

  const alternar = async (rol, permiso) => {
    const actuales = new Set(datos.asignados[rol]);
    actuales.has(permiso) ? actuales.delete(permiso) : actuales.add(permiso);
    setGuardando(`${rol}:${permiso}`);
    try {
      setDatos(await api.put(`/usuarios/permisos/${rol}`, { permisos: [...actuales] }));
    } catch (e) {
      toast.error(e.message);
    } finally {
      setGuardando(null);
    }
  };

  const permisos = Object.entries(datos.permisos).filter(([p]) => !p.startsWith('portal.'));

  return (
    <div className="card overflow-x-auto">
      <table className="table-base">
        <thead>
          <tr>
            <th>Permiso</th>
            <th className="text-center">Administrador</th>
            {roles.map((r) => (
              <th key={r} className="text-center">
                {ROLES[r]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {permisos.map(([p, desc]) => (
            <tr key={p}>
              <td className="min-w-[220px]">{desc}</td>
              <td className="text-center">
                <input type="checkbox" checked disabled className="h-5 w-5 accent-brand-600" />
              </td>
              {roles.map((r) => (
                <td key={r} className="text-center">
                  {guardando === `${r}:${p}` ? (
                    <Spinner className="mx-auto h-5 w-5" />
                  ) : (
                    <input
                      type="checkbox"
                      className="h-5 w-5 cursor-pointer accent-brand-600"
                      checked={datos.asignados[r]?.includes(p)}
                      onChange={() => alternar(r, p)}
                      aria-label={`${desc} para ${ROLES[r]}`}
                    />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Usuarios() {
  const { usuario: yo } = useAuth();
  const [tab, setTab] = useState('usuarios');
  const [filtros, setFiltros] = useState({ q: '', rol: '', page: 1 });
  const [res, setRes] = useState(null);
  const [editando, setEditando] = useState(null);
  const toast = useToast();

  const cargar = useCallback(() => {
    api.get('/usuarios', filtros).then(setRes).catch((e) => toast.error(e.message));
  }, [filtros, toast]);

  useEffect(() => {
    const t = setTimeout(cargar, filtros.q ? 250 : 0);
    return () => clearTimeout(t);
  }, [cargar, filtros.q]);

  return (
    <>
      <PageHeader
        titulo="Usuarios y permisos"
        subtitulo="Quién entra al sistema y qué puede hacer cada rol"
        acciones={
          tab === 'usuarios' && (
            <button className="btn-primary" onClick={() => setEditando({})}>
              <Plus className="h-5 w-5" /> Nuevo usuario
            </button>
          )
        }
      />

      <div className="mb-5 inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
        {[
          ['usuarios', 'Usuarios', UserCog],
          ['permisos', 'Permisos por rol', ShieldCheck],
        ].map(([k, label, Icono]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={cx(
              'flex min-h-[40px] items-center gap-2 rounded-lg px-4 text-sm font-medium transition',
              tab === k ? 'bg-white shadow-sm dark:bg-slate-900' : 'text-slate-500'
            )}
          >
            <Icono className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {tab === 'permisos' ? (
        <MatrizPermisos />
      ) : (
        <div className="card">
          <div className="flex flex-col gap-3 border-b border-slate-100 p-4 dark:border-slate-800 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                className="input pl-10"
                placeholder="Buscar por nombre o email"
                value={filtros.q}
                onChange={(e) => setFiltros((f) => ({ ...f, q: e.target.value, page: 1 }))}
              />
            </div>
            <select
              className="input sm:w-56"
              value={filtros.rol}
              onChange={(e) => setFiltros((f) => ({ ...f, rol: e.target.value, page: 1 }))}
            >
              <option value="">Todos los roles</option>
              {Object.entries(ROLES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          {!res ? (
            <PantallaCarga />
          ) : res.data.length === 0 ? (
            <Vacio icono={UserCog} titulo="No hay usuarios" texto="Probá con otra búsqueda." />
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {res.data.map((u) => (
                <li key={u.id}>
                  <button
                    onClick={() => setEditando(u)}
                    className="flex w-full items-center gap-4 px-4 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <Avatar nombre={u.nombre} className="h-11 w-11" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate font-medium">{u.nombre}</span>
                        {u.id === yo.id && <span className="text-xs text-slate-400">(vos)</span>}
                      </span>
                      <span className="block truncate text-sm text-slate-500">{u.email}</span>
                    </span>
                    <span className="hidden flex-col items-end gap-1 sm:flex">
                      <Badge tono={TONO_ROL[u.rol]}>{ROLES[u.rol]}</Badge>
                      <span className="text-xs text-slate-400">Último ingreso: {relativo(u.ultimo_login)}</span>
                    </span>
                    {!u.activo && <Badge tono="red">Inactivo</Badge>}
                    <Pencil className="h-4 w-4 shrink-0 text-slate-300" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {res && <Paginacion {...res} onCambiar={(page) => setFiltros((f) => ({ ...f, page }))} />}
        </div>
      )}

      {editando && (
        <FormUsuario
          usuario={editando}
          onCerrar={() => setEditando(null)}
          onGuardado={() => {
            setEditando(null);
            cargar();
          }}
        />
      )}
    </>
  );
}
