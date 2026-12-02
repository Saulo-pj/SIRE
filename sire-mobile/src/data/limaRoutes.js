export const LIMA_STATIONS = [
  { id: 'bayovar', name: 'Bayóvar', x: 303, y: 35, latitude: -11.941, longitude: -76.969 },
  { id: 'sanMartin', name: 'San Martín', x: 283, y: 70, latitude: -11.95, longitude: -76.973 },
  { id: 'sanCarlos', name: 'San Carlos', x: 263, y: 105, latitude: -11.96, longitude: -76.976 },
  { id: 'losPostes', name: 'Los Postes', x: 244, y: 137, latitude: -11.973, longitude: -76.979 },
  { id: 'cajaAgua', name: 'Caja de Agua', x: 224, y: 169, latitude: -11.987, longitude: -77.005 },
  { id: 'gamarra', name: 'Gamarra', x: 205, y: 210, latitude: -12.06, longitude: -77.014 },
  { id: 'miguelGrau', name: 'Miguel Grau', x: 188, y: 237, latitude: -12.06, longitude: -77.018 },
  { id: 'laCultura', name: 'La Cultura', x: 167, y: 264, latitude: -12.087, longitude: -76.999 },
  { id: 'angamos', name: 'Angamos', x: 146, y: 291, latitude: -12.11, longitude: -77.005 },
  { id: 'cabitos', name: 'Cabitos', x: 125, y: 318, latitude: -12.126, longitude: -76.99 },
  { id: 'ayacucho', name: 'Ayacucho', x: 105, y: 345, latitude: -12.14, longitude: -76.984 },
  { id: 'atocongo', name: 'Atocongo', x: 84, y: 372, latitude: -12.15, longitude: -76.977 },
  { id: 'villa', name: 'Villa El Salvador', x: 63, y: 399, latitude: -12.21, longitude: -76.94 },
  { id: 'sjl', name: 'SJL · Av. Próceres', x: 319, y: 108, latitude: -11.965, longitude: -76.99 },
  { id: 'jicamarca', name: 'Jicamarca', x: 315, y: 30, latitude: -11.91, longitude: -76.93 },
  { id: 'abancay', name: 'Av. Abancay', x: 211, y: 250, latitude: -12.05, longitude: -77.03 },
  { id: 'central', name: 'Centro de Lima', x: 188, y: 267, latitude: -12.047, longitude: -77.043 },
  { id: 'magdalena', name: 'Magdalena', x: 75, y: 206, latitude: -12.09, longitude: -77.07 },
  { id: 'naranjal', name: 'Naranjal', x: 48, y: 58, latitude: -11.98, longitude: -77.06 },
  { id: 'plazaNorte', name: 'Plaza Norte', x: 64, y: 91, latitude: -11.99, longitude: -77.06 },
  { id: 'metropolitanoCentral', name: 'Estación Central', x: 153, y: 235, latitude: -12.06, longitude: -77.04 },
  { id: 'matellini', name: 'Matellini', x: 208, y: 390, latitude: -12.18, longitude: -77.01 },
  { id: 'rimac', name: 'Rímac', x: 145, y: 170, latitude: -12.03, longitude: -77.04 },
  { id: 'tacna', name: 'Av. Tacna', x: 155, y: 205, latitude: -12.05, longitude: -77.04 },
  { id: 'miraflores', name: 'Miraflores', x: 52, y: 270, latitude: -12.12, longitude: -77.03 },
  { id: 'evitamiento', name: 'Evitamiento', x: 250, y: 302, latitude: -12.05, longitude: -76.96 },
  { id: 'santaAnita', name: 'Santa Anita', x: 278, y: 281, latitude: -12.04, longitude: -76.97 },
  { id: 'vitarte', name: 'Ate · Vitarte', x: 311, y: 252, latitude: -12.03, longitude: -76.92 },
  { id: 'profam', name: 'Profam', x: 285, y: 73, latitude: -11.92, longitude: -76.94 },
  { id: 'carapongo', name: 'Carapongo', x: 287, y: 130, latitude: -11.95, longitude: -76.91 },
];

export const LIMA_LINES = [
  { id: 'linea1', name: 'Línea 1 · Metro de Lima', color: '#008D36', minutesPerStop: 2.7, fareCents: 150, stops: ['bayovar', 'sanMartin', 'sanCarlos', 'losPostes', 'cajaAgua', 'gamarra', 'miguelGrau', 'laCultura', 'angamos', 'cabitos', 'ayacucho', 'atocongo', 'villa'] },
  { id: 'metropolitano', name: 'Metropolitano', color: '#D83A3A', minutesPerStop: 4, fareCents: 320, stops: ['naranjal', 'plazaNorte', 'metropolitanoCentral', 'matellini'] },
  { id: 'morado', name: 'Corredor Morado', color: '#7856A8', minutesPerStop: 5, fareCents: 250, stops: ['jicamarca', 'sjl', 'abancay', 'central', 'magdalena'] },
  { id: 'azul', name: 'Corredor Azul', color: '#3682C4', minutesPerStop: 5, fareCents: 220, stops: ['rimac', 'tacna', 'central', 'miraflores'] },
  { id: 'rojo', name: 'Corredor Rojo', color: '#E85E44', minutesPerStop: 5, fareCents: 220, stops: ['santaAnita', 'evitamiento', 'laCultura', 'angamos', 'miraflores'] },
  { id: 'linea2', name: 'Línea 2 · Metro de Lima', color: '#2D9CA6', minutesPerStop: 3, fareCents: 150, stops: ['evitamiento', 'santaAnita', 'vitarte'] },
  { id: 'tigrillo', name: 'Empresa Tigrillo · Ruta 1287', color: '#D79524', minutesPerStop: 6, fareCents: 200, stops: ['jicamarca', 'carapongo', 'profam'] },
];

const WALK_LINKS = [
  ['gamarra', 'abancay', 10],
  ['sanCarlos', 'sjl', 9],
  ['plazaNorte', 'naranjal', 5],
  ['central', 'metropolitanoCentral', 7],
];

const stationById = new Map(LIMA_STATIONS.map(station => [station.id, station]));
const graph = new Map(LIMA_STATIONS.map(station => [station.id, []]));

function connect(from, to, edge) {
  graph.get(from).push({ to, ...edge });
  graph.get(to).push({ to: from, ...edge });
}

for (const line of LIMA_LINES) {
  for (let index = 1; index < line.stops.length; index += 1) {
    connect(line.stops[index - 1], line.stops[index], {
      lineId: line.id,
      lineName: line.name,
      color: line.color,
      minutes: line.minutesPerStop,
      fareCents: line.fareCents,
      walk: false,
    });
  }
}

for (const [from, to, minutes] of WALK_LINKS) {
  connect(from, to, { lineId: 'walk', lineName: 'Conexión a pie', color: '#91A796', minutes, fareCents: 0, walk: true });
}

export function searchLimaStations(query) {
  const normalized = query.trim().toLocaleLowerCase('es-PE');
  if (!normalized) return LIMA_STATIONS;
  return LIMA_STATIONS.filter(station => station.name.toLocaleLowerCase('es-PE').includes(normalized));
}

function shortestPath(from, to) {
  if (!stationById.has(from) || !stationById.has(to) || from === to) return null;
  const distances = new Map([[from, 0]]);
  const previous = new Map();
  const pending = new Set(graph.keys());

  while (pending.size) {
    let current = null;
    for (const id of pending) {
      if (current === null || (distances.get(id) ?? Infinity) < (distances.get(current) ?? Infinity)) current = id;
    }
    if (current === null || !Number.isFinite(distances.get(current))) break;
    pending.delete(current);
    if (current === to) break;

    for (const edge of graph.get(current)) {
      if (!pending.has(edge.to)) continue;
      const nextDistance = distances.get(current) + edge.minutes;
      if (nextDistance < (distances.get(edge.to) ?? Infinity)) {
        distances.set(edge.to, nextDistance);
        previous.set(edge.to, { from: current, edge });
      }
    }
  }

  if (!previous.has(to)) return null;
  const path = [];
  for (let current = to; current !== from;) {
    const step = previous.get(current);
    path.unshift({ from: step.from, to: current, ...step.edge });
    current = step.from;
  }
  return path;
}

function fareFor(baseCents, profile, farePolicy) {
  const profileName = profile === 'escolar' ? 'escolar' : profile.startsWith('conadis') ? 'conadis' : profile;
  const discount = farePolicy?.profiles?.find(item => item.name === profileName)?.discount_bps ?? 0;
  return Math.round(baseCents * (10000 - discount) / 10000);
}

export function recommendLimaRoute(from, to, { profile = 'regular', farePolicy } = {}) {
  const path = shortestPath(from, to);
  if (!path) return null;
  const segments = [];

  for (const edge of path) {
    const current = segments[segments.length - 1];
    if (current?.lineId === edge.lineId) {
      current.to = edge.to;
      current.stops.push(edge.to);
      current.minutes += edge.minutes;
      continue;
    }
    segments.push({
      lineId: edge.lineId,
      lineName: edge.lineName,
      color: edge.color,
      from: edge.from,
      to: edge.to,
      stops: [edge.from, edge.to],
      minutes: edge.minutes,
      baseFareCents: edge.fareCents,
      fareCents: edge.walk ? 0 : fareFor(edge.fareCents, profile, farePolicy),
      walk: edge.walk,
    });
  }

  const payableSegments = segments.filter(segment => !segment.walk);
  const fareCents = payableSegments.reduce((sum, segment) => sum + segment.fareCents, 0);
  return {
    from: stationById.get(from),
    to: stationById.get(to),
    minutes: Math.ceil(path.reduce((sum, edge) => sum + edge.minutes, 0)),
    fareCents,
    segments,
    stops: [from, ...path.map(edge => edge.to)],
    fareStatus: farePolicy?.laboratory ? 'Tarifa del tarifario local de laboratorio' : 'Tarifa referencial',
  };
}
