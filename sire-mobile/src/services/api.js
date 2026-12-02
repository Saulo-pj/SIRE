import { sessionRequest as request } from './session';
export const getDashboard = () => request('/me/dashboard');
export const getLastTicket = () => request('/tickets/last');
export const payWithIphone = requestId => request('/pay', { source: 'iphone', requestId });
export const rechargeBalance = (amount, requestId) => request('/mock/yape/recharges', { amountCents: Math.round(amount * 100), requestId });
export function ticketFromValidation(v) {
  const date = new Date(v.timestamp);
  return { ...v, baseFare: v.fare.baseFare, amount: v.fare.final, securityCode: [...v.securityCode], date: date.toLocaleDateString('es-PE', { timeZone: 'America/Lima' }), time: date.toLocaleTimeString('es-PE', { timeZone: 'America/Lima' }) };
}

// ---------- Planificador (reemplazable por OSRM/Mapbox Directions/Overpass, gratuitos) ----------
export const PLACES = {
  'Estación Bayóvar': { latitude: -11.9803, longitude: -76.9873 },
  'Universidad Continental': { latitude: -11.9455, longitude: -77.0575 },
};
// El planificador conserva itinerarios ilustrativos; no representa horarios en vivo.
export const searchRoutes = async (origin, destination) => {
  const a = PLACES[origin] ?? PLACES['Estación Bayóvar'], b = PLACES[destination] ?? PLACES['Universidad Continental'];
  const mid = { latitude: (a.latitude + b.latitude) / 2 - 0.006, longitude: (a.longitude + b.longitude) / 2 + 0.004 };
  return [
    { id: 'r1', minutes: 96, legs: ['1056', '1240'], boarding: 'Fernando Wiesse', frequency: 'cada 5 min', coords: [a, mid, b] },
    { id: 'r2', minutes: 69, legs: ['1299', '1240'], boarding: 'Bayóvar', frequency: 'cada 7 min',
      coords: [a, { latitude: a.latitude + 0.008, longitude: a.longitude - 0.02 }, mid, b] },
  ];
};
