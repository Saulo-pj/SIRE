// Interfaz del chofer: solo elige el monto base de una lista autorizada. Sin acceso a configuración.
const COLORS = ['fare-yellow', 'fare-amber', 'fare-orange', 'fare-coral', 'fare-red', 'fare-magenta'];

export default function DriverPanel({ fares, selected, disabled, onSelect }) {
  return (
    <div className="fare-grid">
      {fares.map((fare, index) => (
        <button
          key={fare}
          disabled={disabled}
          onClick={() => onSelect(fare)}
          className={`fare-button ${COLORS[index]}${selected === fare ? ' is-selected' : ''}`}
        >
          <span className="fare-option-label">TARIFA BASE {selected === fare && <span className="fare-check">✓</span>}</span><span className="fare-value"><small>S/</small> {fare.toFixed(2)}</span><span className="fare-option-bottom">{selected === fare ? 'Seleccionada' : 'Seleccionar tarifa'} <span>↗</span></span>
        </button>
      ))}
    </div>
  );
}
