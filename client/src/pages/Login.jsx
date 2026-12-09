import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, LogIn, Car, Bike, Truck, CarFront } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Campo, Spinner } from '../components/ui';
import { BotonTema } from '../components/layout/AppLayout';

export default function Login() {
  const { usuario, login, config } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [ver, setVer] = useState(false);
  const [error, setError] = useState('');
  const [campos, setCampos] = useState({});
  const [enviando, setEnviando] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  if (usuario) return <Navigate to={location.state?.desde || '/'} replace />;

  const enviar = async (e) => {
    e.preventDefault();
    setError('');
    setCampos({});
    setEnviando(true);
    try {
      await login(email, password);
      navigate(location.state?.desde || '/', { replace: true });
    } catch (err) {
      setError(err.message);
      setCampos(err.campos || {});
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="flex min-h-screen">
      {/* Panel de marca (solo en pantallas grandes) */}
      <div className="relative hidden w-1/2 overflow-hidden bg-slate-900 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-600/30 blur-3xl" />
        <div className="absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-brand-500/20 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <img src="/favicon.svg" alt="" className="h-11 w-11" />
          <span className="text-lg font-bold text-white">{config.taller?.nombre}</span>
        </div>
        <div className="relative">
          <h2 className="max-w-md text-4xl font-bold leading-tight text-white">
            Todo el taller en un solo lugar.
          </h2>
          <p className="mt-4 max-w-md text-lg text-slate-300">
            Órdenes de trabajo, flotas, mantenimiento preventivo y repuestos, para autos, motos, camionetas y camiones.
          </p>
          <div className="mt-10 flex gap-3 text-slate-400">
            {[Car, Bike, CarFront, Truck].map((Icono, i) => (
              <span key={i} className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/5 ring-1 ring-white/10">
                <Icono className="h-6 w-6" />
              </span>
            ))}
          </div>
        </div>
        <p className="relative text-sm text-slate-500">© {new Date().getFullYear()} {config.taller?.nombre}</p>
      </div>

      {/* Formulario */}
      <div className="relative flex flex-1 items-center justify-center px-5 py-12">
        <div className="absolute right-4 top-4">
          <BotonTema />
        </div>
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <img src="/favicon.svg" alt="" className="mb-4 h-14 w-14" />
            <p className="text-sm font-medium text-slate-500">{config.taller?.nombre}</p>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Ingresá a tu cuenta</h1>
          <p className="mt-1 text-sm text-slate-500">Usá el email y la contraseña que te dio el taller.</p>

          <form onSubmit={enviar} className="mt-8 space-y-5" noValidate>
            {error && (
              <div className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">
                {error}
              </div>
            )}
            <Campo
              label="Email"
              type="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={campos.email}
              placeholder="nombre@taller.com"
              autoFocus
            />
            <div>
              <label className="label" htmlFor="password">
                Contraseña
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={ver ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`input pr-12 ${campos.password ? 'input-error' : ''}`}
                />
                <button
                  type="button"
                  onClick={() => setVer((v) => !v)}
                  className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-slate-400 hover:text-slate-600"
                  aria-label={ver ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {ver ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
              {campos.password && <p className="mt-1 text-sm text-red-600">{campos.password}</p>}
            </div>
            <button type="submit" disabled={enviando} className="btn-primary h-12 w-full text-base">
              {enviando ? <Spinner className="h-5 w-5 text-white" /> : <LogIn className="h-5 w-5" />}
              Ingresar
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
