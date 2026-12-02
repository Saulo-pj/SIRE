import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, CircleMarker, Popup } from 'react-leaflet';
import { request } from '../../../shared/web/session.js';
import 'leaflet/dist/leaflet.css';

export default function TigrilloMap() {
  const [vehicles, setVehicles] = useState([]);
  const [error, setError] = useState('');
  const [at, setAt] = useState(null);
  useEffect(() => {
    let stopped = false, timer;
    async function poll() {
      try {
        const result = await request('/fleet/tigrillo?direction=A');
        if (!stopped) { setVehicles(result.vehicles); setAt(result.fetchedAt); setError(''); }
      } catch (e) { if (!stopped) setError(e.message); }
      finally { if (!stopped) timer = setTimeout(poll, 4000); }
    }
    void poll();
    return () => { stopped = true; clearTimeout(timer); };
  }, []);
  return <section className="rounded-xl bg-white p-4 shadow">
    <h2 className="mb-2 text-lg font-bold">El Tigrillo · Ruta 1287 · Sentido A</h2>
    <p role="status">{error || `${vehicles.length} buses · Consulta: ${at || 'pendiente'}`}</p>
    <MapContainer center={[-12.0464, -77.0428]} zoom={11} style={{ height: 420, zIndex: 0 }}>
      <TileLayer attribution="© OpenStreetMap contributors" url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
      {vehicles.map(v => <CircleMarker key={v.id} center={[v.latitude, v.longitude]} radius={7}>
        <Popup><strong>{v.id}</strong><br />{v.status} · {v.speedKmh} km/h<br />
          Próximo: {v.nextStop?.name || '—'}<br />ETA: {v.etaSeconds ?? '—'} s<br />Tráfico: {v.traffic?.level || '—'}
        </Popup>
      </CircleMarker>)}
    </MapContainer>
  </section>;
}
