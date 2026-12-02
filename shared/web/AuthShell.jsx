import { useEffect, useRef, useState } from 'react';
import { request, setToken, setExpiredHandler } from './session.js';
import './auth.css';
export default function AuthShell({ client, children }) {
  const storageKey = `sire.device.${client}`;
  const shiftKey = `${storageKey}.shift`;
  const [remembered, setRemembered] = useState(() => { try { const record = JSON.parse(localStorage.getItem(storageKey)); return record?.deviceToken && record?.user?.name ? record : null; } catch { return null; } });
  const [unlocked, setUnlocked] = useState(false), [enrollment, setEnrollment] = useState(null);
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [pin, setPin] = useState(''), [firstPin, setFirstPin] = useState('');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const expiry = useRef(null), hiddenAt = useRef(0);
  function clearSession() {
    if (client === 'pos') localStorage.removeItem(shiftKey);
    setToken(null); setUnlocked(false); setPin(''); clearTimeout(expiry.current);
  }
  function lock() { request('/auth/lock', {}).catch(() => {}); clearSession(); }
  async function closeRoute(currentPin) {
    await request('/auth/close-route', {deviceToken: remembered.deviceToken, pin: currentPin});
    clearSession();
  }
  useEffect(() => {
    setExpiredHandler(lock);
    if (client === 'pos' && remembered?.user.role === 'driver') {
      try {
        const shift = JSON.parse(localStorage.getItem(shiftKey));
        if (shift?.email === remembered.user.email && shift.until > Date.now()) {
          setToken(shift.token);
          setUnlocked(true);
          expiry.current = setTimeout(lock, shift.until - Date.now());
        } else localStorage.removeItem(shiftKey);
      } catch { localStorage.removeItem(shiftKey); }
    }
    const visibility = () => {
      if (document.hidden) hiddenAt.current = Date.now();
      else {
        let role;
        try { role = JSON.parse(localStorage.getItem(storageKey))?.user?.role; } catch {}
        if (hiddenAt.current && Date.now() - hiddenAt.current >= 60000 && role !== 'driver') lock();
      }
    };
    document.addEventListener('visibilitychange', visibility);
    return () => { document.removeEventListener('visibilitychange', visibility); clearTimeout(expiry.current); setExpiredHandler(() => {}); };
  }, []);
  async function logout() {
    const device = remembered; lock(); localStorage.removeItem(storageKey); setRemembered(null); setEnrollment(null); setFirstPin(''); setError('');
    if (device) await request('/auth/logout', { deviceToken: device.deviceToken }).catch(() => {});
  }
  async function accept(result, deviceToken = remembered?.deviceToken) {
    const record = { deviceToken, user: result.user };
    localStorage.setItem(storageKey, JSON.stringify(record)); setRemembered(record); setEnrollment(null); setFirstPin(''); setPin(''); setPassword('');
    if (client === 'pos' && result.user.role === 'driver') {
      localStorage.setItem(shiftKey, JSON.stringify({token:result.accessToken, email:result.user.email, until:Date.now() + result.expiresIn * 1000}));
    } else if (document.hidden) return;
    setToken(result.accessToken); setUnlocked(true); expiry.current = setTimeout(lock, result.expiresIn * 1000);
  }
  async function submit(event) {
    event.preventDefault(); if (busy) return; setError(''); setBusy(true);
    try {
      if (remembered) await accept(await request('/auth/unlock', { deviceToken: remembered.deviceToken, pin, client }));
      else if (!enrollment) { setEnrollment(await request('/auth/login', { email, password, client })); setPassword(''); }
      else if (!firstPin) { if (!/^\d{6}$/.test(pin)) throw new Error('Ingresa exactamente seis dígitos.'); setFirstPin(pin); setPin(''); }
      else {
        if (pin !== firstPin) { setFirstPin(''); setPin(''); throw new Error('Las claves no coinciden. Crea tu clave otra vez.'); }
        const result = await request('/auth/setup-pin', { enrollmentToken: enrollment.enrollmentToken, pin }); await accept(result, result.deviceToken);
      }
    } catch (e) { setError(e.message); setPin(''); } finally { setBusy(false); }
  }
  if (unlocked) return children({ user: remembered.user, lock, logout, closeRoute });
  const pinMode = Boolean(remembered || enrollment);
  const title = remembered ? `Hola, ${remembered.user.name.split(' ')[0]}` : enrollment ? firstPin ? 'Confirma tu clave' : 'Crea tu clave de acceso' : 'Bienvenido a SIRE';
  return <main className="auth-page">
    <section className="auth-story">
      <div className="sire-wordmark"><span className="brand-symbol">S</span>sire<span className="brand-dot">.</span></div>
      <div className="auth-story-copy"><span className="auth-eyebrow">MOVILIDAD QUE CONECTA</span><h1>Una ciudad.<br />Muchas rutas.<br /><em>Un solo SIRE.</em></h1><p>{client === 'pos' ? 'Cada viaje empieza con una experiencia simple. Tu ruta, tus pasajeros y cada cobro, en un solo lugar.' : 'Toda la operación, con una perspectiva más clara. Gestiona la movilidad de la ciudad con confianza.'}</p></div>
      <div className="auth-orbit" aria-hidden="true"><i /><i /><i /><span>↗</span></div>
      <footer>SISTEMA INTEGRADO DE RECAUDO <span>LIMA, PERÚ</span></footer>
    </section>
    <section className="auth-form-panel"><div className="auth-form-wrap" key={remembered ? 'unlock' : enrollment ? firstPin ? 'confirm' : 'setup' : 'login'}>
      <span className="auth-product">{client === 'pos' ? 'SIRE / CONDUCTOR' : 'SIRE / ADMINISTRACIÓN'}</span>
      <div className="auth-lock-icon" aria-hidden="true">{pinMode ? '◇' : '↗'}</div>
      <h2>{title}</h2><p className="auth-subtitle">{remembered ? 'Tu cuenta ya está guardada. Ingresa tus seis dígitos para continuar.' : enrollment ? firstPin ? 'Escribe la misma clave una vez más.' : 'La usarás para entrar sin volver a escribir tu correo y contraseña.' : 'Ingresa a tu cuenta para continuar.'}</p>
      <form onSubmit={submit}>
        {pinMode ? <label className="pin-field"><span className="auth-label">Clave de seis dígitos</span><div className="pin-dots" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <span key={i} className={i < pin.length ? 'filled' : ''}>●</span>)}</div><input autoFocus aria-label="Clave de seis dígitos" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} required pattern="[0-9]{6}" /></label> : <>
          <label className="auth-label">Correo electrónico<input type="email" autoComplete="username" placeholder={client === 'pos' ? 'chofer@sire.pe' : 'atu@sire.pe'} value={email} onChange={e => setEmail(e.target.value)} required autoFocus /></label>
          <label className="auth-label">Contraseña<input type="password" autoComplete="current-password" placeholder="Tu contraseña" value={password} onChange={e => setPassword(e.target.value)} required /></label>
        </>}
        {error && <p role="alert" className="auth-error">{error}</p>}
        <button className="auth-submit" disabled={busy || (pinMode && pin.length !== 6)}>{busy ? 'Verificando…' : remembered ? 'Desbloquear' : enrollment ? firstPin ? 'Guardar mi clave' : 'Continuar' : 'Iniciar sesión'} <span>→</span></button>
      </form>
      {remembered && <button className="auth-switch" onClick={logout} disabled={busy}>Olvidé mi clave / usar otra cuenta</button>}
      {enrollment && <button className="auth-switch" onClick={() => { setEnrollment(null); setFirstPin(''); setPin(''); }}>Volver al inicio de sesión</button>}
      <div className="auth-security"><span>▣</span> Tu PIN nunca se guarda en este navegador.</div>
    </div><p className="auth-bottom">SIRE · Conectamos tu próximo destino.</p></section>
  </main>;
}
