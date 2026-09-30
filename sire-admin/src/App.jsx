import { useState } from 'react';
import Atu from './pages/Atu.jsx';
import Company from './pages/Company.jsx';
import Inspector from './pages/Inspector.jsx';
import AuthShell from '../../shared/web/AuthShell.jsx';
import Icon from '../../shared/web/Icon.jsx';
import { API_URL } from '../../shared/web/session.js';
import { createUser } from './services/api.js';
const VIEWS = { atu: Atu, empresa: Company, inspector: Inspector };
const TITLES = { atu: ['Control tarifario', 'Una visión clara de las reglas y el recaudo del sistema.'], empresa: ['Tu operación, en tiempo real', 'Cada validación conecta un viaje con tu empresa.'], inspector: ['Supervisión de viajes', 'Consulta una operación y registra lo que sucede en ruta.'] };
function StaffRegistration({ user }) {
  const [name, setName] = useState(''), [email, setEmail] = useState(''), [password, setPassword] = useState(''), [role, setRole] = useState('driver'), [message, setMessage] = useState(''), [busy, setBusy] = useState(false);
  if (!['atu', 'empresa'].includes(user.role)) return null;
  async function submit(event) {
    event.preventDefault(); setBusy(true); setMessage('');
    try { await createUser({ name, email, password, role }); setMessage('Cuenta creada. Comparte sus credenciales de forma segura.'); setName(''); setEmail(''); setPassword(''); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  return <details className="mb-4 rounded-xl bg-white p-4 shadow"><summary className="cursor-pointer font-bold">Registrar personal</summary>
    <form onSubmit={submit} className="mt-4 grid gap-3 md:grid-cols-2">
      <input required value={name} onChange={event => setName(event.target.value)} placeholder="Nombre completo" className="rounded-lg border p-3" />
      <input required type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="Correo de acceso" className="rounded-lg border p-3" />
      <input required minLength={6} type="password" value={password} onChange={event => setPassword(event.target.value)} placeholder="Contraseña temporal (mín. 6)" className="rounded-lg border p-3" />
      <select value={role} onChange={event => setRole(event.target.value)} className="rounded-lg border p-3">
        <option value="driver">Conductor</option>
        {user.role === 'atu' && <><option value="inspector">Supervisor</option><option value="empresa">Empresa operadora</option></>}
      </select>
      <button disabled={busy} className="rounded-lg bg-sire px-4 py-3 font-bold text-white disabled:opacity-60">{busy ? 'Creando…' : 'Crear cuenta'}</button>
      {message && <p role="status" className="self-center text-sm text-slate-600">{message}</p>}
    </form>
  </details>;
}
export default function App() {
  return <AuthShell client="admin">{({ user, lock, logout }) => {
    const Page = VIEWS[user.role], [title, subtitle] = TITLES[user.role];
    return <div className="admin-shell">
      <aside className="admin-sidebar"><div className="sire-wordmark"><span className="brand-symbol">S</span>sire<span className="brand-dot">.</span></div><span className="sidebar-label">WORKSPACE / {user.role.toUpperCase()}</span>
        <nav><a className="sidebar-active" href="#main"><Icon name={user.role === 'atu' ? 'grid' : user.role === 'empresa' ? 'bus' : 'shield'} /><span>{user.role === 'atu' ? 'Control del sistema' : user.role === 'empresa' ? 'Mi empresa' : 'Inspección'}</span><span className="nav-arrow">↗</span></a><a href={`${API_URL}/api/health`} target="_blank" rel="noreferrer"><Icon name="signal" /><span>Estado del servicio</span></a></nav>
        <div className="sidebar-note"><Icon name="route" size={28} /><h3>La ciudad no se detiene.</h3><p>Información conectada para decisiones más claras.</p><span>SIRE · LIMA</span></div>
        <div className="sidebar-bottom"><button onClick={lock}><Icon name="lock" />Bloquear sesión</button><button onClick={logout}><Icon name="logout" />Cambiar cuenta</button></div>
      </aside>
      <div className="admin-workspace"><header className="admin-topbar"><div><span className="breadcrumb">Workspace</span><span className="breadcrumb-divider">/</span><b>{user.role === 'atu' ? 'Autoridad de Transporte' : user.role === 'empresa' ? 'Empresa operadora' : 'Fiscalización'}</b></div><div className="admin-account"><span className="session-badge"><i />Sesión activa</span><span className="admin-avatar">{user.name[0]}</span><span>{user.name}</span></div></header>
        <main id="main"><div className="admin-page-heading"><div><span className="admin-eyebrow">PANEL DE ADMINISTRACIÓN</span><h1>{title}</h1><p>{subtitle}</p></div><div className="admin-date"><Icon name="clock" size={17} />{new Date().toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' })}</div></div><StaffRegistration user={user} /><div className="admin-page-content"><Page /></div></main>
        <footer className="admin-footer"><span>SIRE · Sistema integrado de recaudo</span><span><Icon name="shield" size={13} />Acceso según tu rol</span></footer>
      </div>
    </div>;
  }}</AuthShell>;
}
