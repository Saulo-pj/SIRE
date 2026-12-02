function adaptBuses(body) {
  if (!Array.isArray(body)) throw new Error('La API debe devolver un arreglo');
  return body.filter(bus => bus.position != null).map(bus => {
    const { lat, lon } = bus.position;
    if (typeof bus.bus_id !== 'string' || typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error('Bus con coordenadas inválidas');
    return { id: bus.bus_id, routeId: '1287', latitude: lat, longitude: lon,
      heading: bus.position.heading_deg, status: bus.status, speedKmh: bus.speed_kmh,
      nextStop: bus.next_stop, etaSeconds: bus.eta_next_stop_s, etaNextStopAt: bus.eta_next_stop_at,
      traffic: bus.traffic, delaySeconds: bus.delay_trip_vs_freeflow_s, progressPct: bus.progress_pct };
  });
}
module.exports = { adaptBuses };
