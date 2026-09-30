import Icon from '../../../shared/web/Icon.jsx';

export default function RouteStrip({ stops, currentStop }) {
  return (
    <div className="route-strip" aria-label="Paradas de la ruta">
      <div className="route-line" aria-hidden="true" />
      {stops.map((stop, index) => (
        <div key={stop.name} className={`route-stop${index === currentStop ? ' is-current' : ''}`} aria-current={index === currentStop ? 'step' : undefined}>
          <span className="route-stop-name">{stop.name}</span>
          <span className={`route-stop-marker${index === currentStop ? ' has-bus' : ''}`} aria-hidden="true"><span />{index === currentStop && <Icon name="bus" size={17} />}</span>
          <span className="route-stop-time">{stop.time}</span>
        </div>
      ))}
    </div>
  );
}
