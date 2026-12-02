import { useEffect, useRef, useState } from 'react';
import DesktopPOS from './DesktopPOS.jsx';
import DriverPanel from './components/DriverPanel.jsx';
import PassengerValidator from './components/PassengerValidator.jsx';
import RouteStrip from './components/RouteStrip.jsx';
import ConnectionDiagnostics from './components/ConnectionDiagnostics.jsx';
import AuthShell from '../../shared/web/AuthShell.jsx';
import Icon from '../../shared/web/Icon.jsx';
import { subscribe } from '../../shared/web/session.js';
import { API_URL, getActiveTrip, getTariffs, getState, selectFare as saveFare, validateCard } from './services/api.js';
import './pos-polish.css';

export default function App() { if (window.sirePOS || document.querySelector('meta[name="sire-local-pos"]')) return <DesktopPOS />; return <AuthShell client="pos">{auth => <PosScreen {...auth} />}</AuthShell>; }
function PosScreen({ user, lock, logout }) {
  const [trip, setTrip] = useState(null);
  const [baseFare, setBaseFare] = useState(null);
  const [phase, setPhase] = useState('idle'); // idle | waiting | reading | done
  const [result, setResult] = useState(null);
  const [fares, setFares] = useState([]);
  const [error, setError] = useState('');
  const [diagnostics, setDiagnostics] = useState(null);
  const lastId = useRef(null), resultTimer = useRef(null), showing = useRef(false);
  function receive(rec) {
    if (!rec || lastId.current === rec.id) return;
    lastId.current = rec.id; clearTimeout(resultTimer.current);
    if (Date.now() - Date.parse(rec.timestamp) >= 4000) return;
    showing.current = true; setResult(rec); setPhase('done');
    resultTimer.current = setTimeout(() => { showing.current = false; setResult(null); setPhase('waiting'); }, Math.max(0, 4000 - (Date.now() - Date.parse(rec.timestamp))));
  }
  useEffect(() => {
    let active = true, busy = false;
    const sync = async () => {
      if (busy) return; busy = true;
      try {
        const [trip, tariffs, state] = await Promise.all([getActiveTrip(), getTariffs(), getState()]);
        if (!active) return;
        setTrip(trip); setFares(tariffs.catalog); setBaseFare(state.baseFare); setDiagnostics(state.diagnostics); setError('');
        if (!showing.current) setPhase(state.baseFare === null ? 'idle' : 'waiting');
        receive(state.lastResult);
      } catch (e) { if (active) setError(e.message); } finally { busy = false; }
    };
    sync(); const polling = setInterval(sync, 1000);
    const unsubscribe = subscribe(rec => { if (active) receive(rec); }, sync);
    return () => { active = false; unsubscribe(); clearInterval(polling); clearTimeout(resultTimer.current); };
  }, []);
  if (!trip) return <div className="loading-screen"><div>{error || 'Cargando viaje...'}{error && <><p>Reintentando la conexión…</p><ConnectionDiagnostics diagnostics={diagnostics} error={error} apiUrl={API_URL} /></>}</div></div>;
  const selectFare = async f => {
    setPhase('reading');
    try { const state = await saveFare(f); clearTimeout(resultTimer.current); showing.current = false; setBaseFare(state.baseFare); setPhase('waiting'); setResult(null); setError(''); }
    catch (e) { setError(e.message); setPhase(baseFare === null ? 'idle' : 'waiting'); }
  };
  const reset = () => { clearTimeout(resultTimer.current); showing.current = false; setPhase(baseFare === null ? 'idle' : 'waiting'); setResult(null); };
  const endShift = () => { if (window.confirm('¿Cerrar la sesión del conductor? Podrás volver con tu PIN.')) logout(); };

  async function onTap(cardId) {
    setPhase('reading');
    try {
      const rec = await validateCard({ cardId });
      if (rec.duplicate) { setPhase('waiting'); setError('Lectura repetida ignorada. Espera 3 segundos.'); }
      else receive(rec);
    } catch (e) { setError(e.message + '. Consulta el resultado antes de volver a cobrar.'); setPhase('waiting'); }
  }

  return (
    <div className="app-shell">
      <header className="pos-topbar"><div className="sire-wordmark"><span className="brand-symbol">S</span>sire<span className="brand-dot">.</span><span className="product-label">CONDUCTOR</span></div><div className="topbar-actions"><span className="connection-pill"><i />{error ? 'Revisar conexión' : 'Sistema conectado'}</span><button className="icon-button" onClick={lock} aria-label="Bloquear con PIN"><Icon name="lock" /></button><button className="icon-button" onClick={endShift} aria-label="Cerrar jornada"><Icon name="logout" /></button><span className="operator-avatar" title={user.name}>{user.name.slice(0, 1)}</span></div></header>
      <section className="work-area">
        <header className="route-header">
        <div className="route-heading"><div><span className="eyebrow">TU RECORRIDO</span><h2>Ruta {trip.route}<span className="status-pill">En ruta</span></h2></div><div className="route-meta"><span className="clock-pill"><Icon name="clock" />{trip.currentTime}</span><span className="vehicle-pill"><Icon name="bus" />{trip.vehicle}</span></div></div>
        <RouteStrip stops={trip.stops} currentStop={trip.currentStop} />
        </header>
        <main className="fare-area">
          <div className="section-heading"><div><span className="eyebrow">01 / PREPARAR COBRO</span><h1>Selecciona la tarifa</h1><p>El beneficio del pasajero se aplica automáticamente.</p></div><span className="section-icon"><Icon name="card" size={25} /></span></div>
          <DriverPanel fares={fares} selected={baseFare} disabled={phase === 'reading'} onSelect={selectFare} />
          <div className="fare-footnote"><Icon name="shield" size={17} /><span>Tarifas autorizadas · Descuentos por perfil y transbordo</span></div>
        </main>
      </section>
      <aside className="payment-sidebar">
        <header className="operator-header">
          <div className="operator-copy">
            <p className="vehicle-label">02 / VALIDACIÓN</p>
            <h1>Un viaje, un toque.</h1>
            <p className="company-name">{trip.company}</p>
          </div>
          <div className="bus-symbol" aria-hidden="true">
            <svg viewBox="0 0 48 48" focusable="false">
              <path d="M12 8h24a4 4 0 0 1 4 4v24a3 3 0 0 1-3 3h-1v3h-5v-3H17v3h-5v-3h-1a3 3 0 0 1-3-3V12a4 4 0 0 1 4-4Zm1 5v13h22V13H13Zm1 19a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm20 0a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" />
            </svg>
          </div>
        </header>
        <section className={`payment-card phase-${phase}`} aria-live="polite">
          {error && <p role="alert" style={{ color: '#b91c1c', padding: 16 }}>{error}</p>}
          <PassengerValidator phase={phase} baseFare={baseFare ?? 0} result={result} onTap={onTap} onReset={reset} />
        </section>
        <ConnectionDiagnostics diagnostics={diagnostics} error={error} apiUrl={API_URL} />
      </aside>
      <footer className="pos-footer"><span>SIRE · MOVILIDAD CONECTADA</span><span><Icon name="shield" size={14} />Sesión de {user.name}</span></footer>
    </div>
  );
}
