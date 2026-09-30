import { useState } from 'react';
import { DEMO_CARDS } from '../services/nfc.js';
import Icon from '../../../shared/web/Icon.jsx';

// Interfaz del pasajero: espera cobro -> "Acercar tarjeta NFC" -> resultado.
export default function PassengerValidator({ phase, baseFare, result, onTap, onReset }) {
  const [cardId, setCardId] = useState(DEMO_CARDS[0].cardId);

  if (phase === 'idle') return (
    <div className="validator-content validator-idle">
      <div className="reader-orb"><Icon name="card" size={42} /></div>
      <h2>Esperando cobro</h2>
      <p>Elige una tarifa para activar<br />el validador de pasajeros.</p>
    </div>
  );

  if (phase === 'waiting' || phase === 'reading') return (
    <div className="validator-content">
      <div className="validator-heading">
        <button type="button" className="back-button" onClick={onReset} aria-label="Volver a tarifas">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 4-8 8 8 8" /></svg>
        </button>
        <h2>Esperando cobro</h2>
      </div>
      <p className="validator-label">Tarifa de cobro</p>
      <p className="validator-amount"><span>S/ </span>{baseFare.toFixed(2)}</p>
      <div className="reader-orb is-listening"><span /><span /><Icon name="signal" size={40} /></div>
      <p className="validator-instruction">{phase === 'reading' ? 'Leyendo tarjeta...' : 'Esperando tarjeta · acerca tu tarjeta al lector'}</p>
      {import.meta.env.VITE_DEMO === 'true' && <div className="nfc-test-controls">
        <label htmlFor="demo-card">Pasajero a cobrar</label>
        <select id="demo-card" value={cardId} onChange={(event) => setCardId(event.target.value)}>
          {DEMO_CARDS.map((card) => <option key={card.cardId} value={card.cardId}>{card.label}</option>)}
        </select>
        <button type="button" onClick={() => onTap(cardId)} disabled={phase === 'reading'}>
          {phase === 'reading' ? 'Leyendo...' : 'Simular tarjeta'}
        </button>
      </div>}
    </div>
  );

  const ok = result.status === 'APPROVED';
  return (
    <div className="validator-content validator-result">
      <div className={`result-orb ${ok ? 'approved' : 'rejected'}`}>{ok ? <Icon name="check" size={36} /> : '!'}</div>
      <h2 className={ok ? 'result-approved' : 'result-rejected'}>{ok ? 'Pago confirmado' : `Rechazado: ${result.message || result.reason?.replaceAll('_', ' ')}`}</h2>
      <p className="validator-label">Tarifa de cobro</p>
      {result.passenger && <p className="passenger-name">Pasajero: {result.passenger}</p>}
      {result.profileLabel && <p>{result.profileLabel}</p>}
      {result.fare && (
        <div className="result-fare">
          {result.fare.final !== result.fare.baseFare && <p className="original-fare">S/ {result.fare.baseFare.toFixed(2)}</p>}
          <p className="validator-amount"><span>S/ </span>{result.fare.final.toFixed(2)}</p>
          <p className="fare-type">{result.fareType}</p>
        </div>
      )}
      <button type="button" className="new-charge-button" onClick={onReset}>Nuevo cobro</button>
    </div>
  );
}
