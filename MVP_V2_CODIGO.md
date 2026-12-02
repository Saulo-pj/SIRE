# Sire MVP v2 ? c?digo integrado

## scripts/start-v2.ps1

```powershell
param(
 [ValidateSet('server','admin','pos','charge','android')][string]$Module='server',
 [string]$LanIP='192.168.1.20',
 [string]$Tigrillo='http://127.0.0.1:8002'
)
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
# Define DATABASE_URL en el entorno cuando uses el servidor PostgreSQL heredado.
$env:ENABLE_MOCK_YAPE='true'
$env:TIGRILLO_BASE_URL=$Tigrillo
$env:SIRE_POS_DEVICE_ID='POS-1287-001'
$env:SIRE_POS_TOKEN='sire-local-device-demo-2026-only'
$env:SIRE_SERVER_URL="http://${LanIP}:5000"
$env:EXPO_PUBLIC_API_URL=$env:SIRE_SERVER_URL
$env:VITE_API_URL=$env:SIRE_SERVER_URL
$env:SIRE_POS_DATA_DIR=Join-Path $env:LOCALAPPDATA 'Sire/POS'
switch ($Module) {
 'server' { $env:PORT='5000'; node sire-server/server.js }
 'admin' { npm.cmd --prefix sire-admin run dev -- --host 0.0.0.0 --port 5173 }
 'pos' { node --experimental-sqlite sire-pos/run-pos.cjs }
 'charge' { node --experimental-sqlite sire-pos/run-pos.cjs --charge }
 'android' { Set-Location sire-mobile; npx.cmd expo start --lan --android }
}
exit $LASTEXITCODE

```

## database/001_gtfs.sql

```sql
BEGIN;
CREATE SCHEMA IF NOT EXISTS gtfs;
SET LOCAL search_path TO gtfs,public;
CREATE DOMAIN gtfs_time AS text CHECK(VALUE ~ '^[0-9]{2,}:[0-5][0-9]:[0-5][0-9]$');
CREATE TABLE feeds(feed_id text PRIMARY KEY, source_url text, imported_at timestamptz DEFAULT now());
CREATE TABLE agency(
 feed_id text REFERENCES feeds NOT NULL, agency_id text NOT NULL,
 agency_name text NOT NULL, agency_url text NOT NULL, agency_timezone text NOT NULL,
 PRIMARY KEY(feed_id,agency_id));
CREATE TABLE services(feed_id text REFERENCES feeds NOT NULL,service_id text NOT NULL,PRIMARY KEY(feed_id,service_id));
CREATE TABLE calendar(
 feed_id text NOT NULL,service_id text NOT NULL,
 monday smallint NOT NULL CHECK(monday IN(0,1)), tuesday smallint NOT NULL CHECK(tuesday IN(0,1)),
 wednesday smallint NOT NULL CHECK(wednesday IN(0,1)), thursday smallint NOT NULL CHECK(thursday IN(0,1)),
 friday smallint NOT NULL CHECK(friday IN(0,1)), saturday smallint NOT NULL CHECK(saturday IN(0,1)),
 sunday smallint NOT NULL CHECK(sunday IN(0,1)),start_date date NOT NULL,end_date date NOT NULL CHECK(end_date>=start_date),
 PRIMARY KEY(feed_id,service_id),FOREIGN KEY(feed_id,service_id) REFERENCES services);
CREATE TABLE calendar_dates(
 feed_id text NOT NULL,service_id text NOT NULL,date date NOT NULL,
 exception_type smallint NOT NULL CHECK(exception_type IN(1,2)),PRIMARY KEY(feed_id,service_id,date),
 FOREIGN KEY(feed_id,service_id) REFERENCES services);
CREATE TABLE routes(
 feed_id text NOT NULL,route_id text NOT NULL,agency_id text NOT NULL,
 route_short_name text,route_long_name text,route_desc text,route_type integer NOT NULL CHECK(route_type IN(0,1,2,3,4,5,6,7,11,12)),
 route_color text CHECK(route_color ~ '^[0-9A-Fa-f]{6}$'),route_text_color text CHECK(route_text_color ~ '^[0-9A-Fa-f]{6}$'),
 PRIMARY KEY(feed_id,route_id),FOREIGN KEY(feed_id,agency_id) REFERENCES agency,
 CHECK(NULLIF(trim(route_short_name),'') IS NOT NULL OR NULLIF(trim(route_long_name),'') IS NOT NULL));
CREATE TABLE stops(
 feed_id text REFERENCES feeds NOT NULL,stop_id text NOT NULL,stop_code text,stop_name text,stop_desc text,
 stop_lat double precision CHECK(stop_lat BETWEEN -90 AND 90),stop_lon double precision CHECK(stop_lon BETWEEN -180 AND 180),
 location_type smallint NOT NULL DEFAULT 0 CHECK(location_type BETWEEN 0 AND 4),parent_station text,
 wheelchair_boarding smallint DEFAULT 0 CHECK(wheelchair_boarding BETWEEN 0 AND 2),platform_code text,
 PRIMARY KEY(feed_id,stop_id),FOREIGN KEY(feed_id,parent_station) REFERENCES stops DEFERRABLE INITIALLY DEFERRED,
 CHECK(location_type NOT IN(0,1,2) OR (NULLIF(trim(stop_name),'') IS NOT NULL AND stop_lat IS NOT NULL AND stop_lon IS NOT NULL)),
 CHECK(location_type NOT IN(2,3,4) OR parent_station IS NOT NULL),CHECK(location_type<>1 OR parent_station IS NULL));
CREATE TABLE shape_ids(feed_id text REFERENCES feeds NOT NULL,shape_id text NOT NULL,PRIMARY KEY(feed_id,shape_id));
CREATE TABLE shapes(
 feed_id text NOT NULL,shape_id text NOT NULL,shape_pt_lat double precision NOT NULL CHECK(shape_pt_lat BETWEEN -90 AND 90),
 shape_pt_lon double precision NOT NULL CHECK(shape_pt_lon BETWEEN -180 AND 180),shape_pt_sequence integer NOT NULL CHECK(shape_pt_sequence>=0),
 shape_dist_traveled double precision CHECK(shape_dist_traveled>=0),PRIMARY KEY(feed_id,shape_id,shape_pt_sequence),
 FOREIGN KEY(feed_id,shape_id) REFERENCES shape_ids);
CREATE TABLE trips(
 feed_id text NOT NULL,route_id text NOT NULL,service_id text NOT NULL,trip_id text NOT NULL,
 trip_headsign text,trip_short_name text,direction_id smallint CHECK(direction_id IN(0,1)),block_id text,shape_id text,
 wheelchair_accessible smallint DEFAULT 0 CHECK(wheelchair_accessible BETWEEN 0 AND 2),
 bikes_allowed smallint DEFAULT 0 CHECK(bikes_allowed BETWEEN 0 AND 2),PRIMARY KEY(feed_id,trip_id),
 FOREIGN KEY(feed_id,route_id) REFERENCES routes,FOREIGN KEY(feed_id,service_id) REFERENCES services,
 FOREIGN KEY(feed_id,shape_id) REFERENCES shape_ids);
CREATE TABLE stop_times(
 feed_id text NOT NULL,trip_id text NOT NULL,arrival_time gtfs_time,departure_time gtfs_time,
 stop_id text NOT NULL,stop_sequence integer NOT NULL CHECK(stop_sequence>=0),stop_headsign text,
 pickup_type smallint DEFAULT 0 CHECK(pickup_type BETWEEN 0 AND 3),drop_off_type smallint DEFAULT 0 CHECK(drop_off_type BETWEEN 0 AND 3),
 shape_dist_traveled double precision CHECK(shape_dist_traveled>=0),timepoint smallint NOT NULL DEFAULT 1 CHECK(timepoint IN(0,1)),
 PRIMARY KEY(feed_id,trip_id,stop_sequence),FOREIGN KEY(feed_id,trip_id) REFERENCES trips,FOREIGN KEY(feed_id,stop_id) REFERENCES stops,
 CHECK(timepoint=0 OR (arrival_time IS NOT NULL AND departure_time IS NOT NULL)));
CREATE INDEX trips_route_idx ON trips(feed_id,route_id);
CREATE INDEX stop_times_stop_idx ON stop_times(feed_id,stop_id);
COMMIT;

```

## database/002_corredor_azul_demo.sql

```sql
-- Servicio real 301; operador interno, puntos, horarios y geometría didácticos.
-- No es un feed oficial. Referencia: https://corredorazul.pe/servicio/
BEGIN;
SET LOCAL search_path TO gtfs,public;
INSERT INTO feeds(feed_id,source_url) VALUES('demo_azul_301','https://corredorazul.pe/servicio/');
INSERT INTO agency VALUES('demo_azul_301','demo_operador','Corredor Azul - ejemplo','https://corredorazul.pe','America/Lima');
INSERT INTO services VALUES('demo_azul_301','demo_diario');
INSERT INTO calendar VALUES('demo_azul_301','demo_diario',1,1,1,1,1,1,1,'2026-01-01','2026-12-31');
INSERT INTO routes(feed_id,route_id,agency_id,route_short_name,route_long_name,route_type,route_color,route_text_color)
VALUES('demo_azul_301','demo_301','demo_operador','301','Corredor Azul - muestra parcial',3,'005BBB','FFFFFF');
INSERT INTO stops(feed_id,stop_id,stop_name,stop_lat,stop_lon) VALUES
('demo_azul_301','demo_a','Punto didáctico A',-12.0800,-77.0350),
('demo_azul_301','demo_b','Punto didáctico B',-12.0900,-77.0320);
INSERT INTO shape_ids VALUES('demo_azul_301','demo_shape');
INSERT INTO shapes VALUES('demo_azul_301','demo_shape',-12.0800,-77.0350,0,0),('demo_azul_301','demo_shape',-12.0900,-77.0320,1,1200);
INSERT INTO trips(feed_id,route_id,service_id,trip_id,trip_headsign,direction_id,shape_id)
VALUES('demo_azul_301','demo_301','demo_diario','demo_trip','Recorrido de prueba',0,'demo_shape');
INSERT INTO stop_times(feed_id,trip_id,arrival_time,departure_time,stop_id,stop_sequence,shape_dist_traveled)
VALUES('demo_azul_301','demo_trip','23:55:00','23:55:00','demo_a',0,0),('demo_azul_301','demo_trip','24:05:00','24:05:00','demo_b',1,1200);
COMMIT;

```

## sire-server/package.json

```json
{
  "name": "sire-server",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "start": "node src/index.js",
    "dev": "node --watch src/index.js",
    "test": "node --test",
    "sim:card": "node scripts/sim-card.js",
    "ports": "node scripts/ports.js"
  },
  "engines": {
    "node": ">=22.12.0"
  },
  "dependencies": {
    "@serialport/parser-readline": "^13.0.0",
    "cors": "^2.8.5",
    "express": "^4.21.2",
    "pg": "^8.23.1",
    "serialport": "^13.0.0"
  }
}

```

## sire-server/server.js

```javascript
import './src/index.js';

```

## sire-server/src/index.js

```javascript
import { loadEnvFile } from 'node:process';
import { networkInterfaces } from 'node:os';
import { createEngine } from './engine.js';
import { createApp } from './app.js';
import { startSerial } from './serial.js';
import { createAuth } from './auth.js';
import { createPostgresPersistence } from './postgres.js';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
try { loadEnvFile(new URL('../.env', import.meta.url)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
const engine = createEngine(process.env);
engine.events.on('validation', v => console.log(`[Cobro] ${v.status} · ${v.source} · ${v.passenger ?? v.cardId} · S/ ${v.fare.final.toFixed(2)} · ${v.reason ?? v.operationNo}`));
const port = Number(process.env.PORT || 5000);
const dataDirectory = process.env.SIRE_DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || fileURLToPath(new URL('../data/', import.meta.url));
const auth = createAuth({ file: process.env.DATABASE_URL ? undefined : join(dataDirectory, 'auth.json'), env: process.env });
const persistence = process.env.DATABASE_URL ? await createPostgresPersistence({ connectionString: process.env.DATABASE_URL, engine, auth }) : null;
const server = createApp(engine, auth, persistence).listen(port, '0.0.0.0', () => {
  console.log(`SIRE demo: http://localhost:${port} · Persistencia: ${persistence ? 'PostgreSQL' : 'memoria'}`);
  for (const entries of Object.values(networkInterfaces())) for (const address of entries ?? []) if (address.family === 'IPv4' && !address.internal) console.log(`LAN / iPhone: http://${address.address}:${port}`);
  if (!process.env.CARD_UID_SAULO) console.warn('[Semilla] CARD_UID_SAULO vacío. Configura tu UID físico; la tarjeta virtual de Saulo ya funciona.');
});
server.on('error', e => { console.error(`[Servidor] ${e.message}`); process.exitCode = 1; });
await startSerial(engine, process.env.SERIAL_PORT);
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
  server.close(async () => {
    await persistence?.close();
    process.exit(0);
  });
  server.closeAllConnections();
});

```

## sire-server/src/app.js

```javascript
import express from 'express';
import cors from 'cors';
import { createAuth } from './auth.js';
import { registerV2 } from './v2.js';
export function createApp(engine, auth = createAuth(), persistence = null) {
  const app = express();
  const asyncRoute = handler => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
  const mutate = (action, options) => persistence ? persistence.mutate(action, options) : action();
  const allowedOrigins = (process.env.CORS_ORIGINS || '').split(',').map(origin => origin.trim()).filter(Boolean);
  app.use(cors(allowedOrigins.length ? { origin(origin, callback) { callback(null, !origin || allowedOrigins.includes(origin)); } } : undefined));
  app.use(express.json({ limit: '32kb' }));
  app.use('/api/auth', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.post('/api/auth/login', (req, res) => res.json(auth.login(req.body, req.ip)));
  app.post('/api/auth/register', asyncRoute(async (req, res) => {
    const user = await mutate(() => {
      const result = auth.register({ name: req.body.name, email: req.body.email, password: req.body.password, role: 'passenger' });
      const account = engine.registerUser({ name: result.user.name, email: result.user.email, role: 'passenger', cardId: result.user.cardId });
      return auth.linkPassenger(result.user.email, account);
    });
    res.status(201).json({ ok: true, user });
  }));
  app.post('/api/auth/setup-pin', asyncRoute(async (req, res) => res.json(await mutate(() => auth.setup(req.body)))));
  app.post('/api/auth/unlock', asyncRoute(async (req, res) => res.json(await mutate(() => auth.unlock(req.body), { persistOnError: true }))));
  app.post('/api/auth/lock', (req, res) => { auth.lock(req.headers.authorization); res.json({ ok: true }); });
  app.post('/api/auth/logout', asyncRoute(async (req, res) => { await mutate(() => auth.logout(req.body)); res.json({ ok: true }); }));
  app.post('/api/auth/events-ticket', (req, res) => res.json(auth.eventTicket(req.headers.authorization)));
  const allow = (...roles) => (req, res, next) => {
    req.user = auth.authenticate(req.headers.authorization);
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'Tu rol no tiene permiso para esta acción.' });
    next();
  };
  app.post('/api/users', allow('atu', 'empresa'), asyncRoute(async (req, res) => {
    const { name, email, password, role } = req.body;
    const requestedRole = typeof role === 'string' ? role.trim().toLowerCase() : '';
    const permitted = req.user.role === 'empresa' ? ['driver'] : ['driver', 'atu', 'empresa', 'inspector'];
    if (!permitted.includes(requestedRole)) return res.status(403).json({ error: 'No puedes registrar ese tipo de cuenta.' });
    const companyId = ['driver', 'empresa'].includes(requestedRole) ? (req.user.companyId || 7) : undefined;
    res.status(201).json(await mutate(() => auth.register({ name, email, password, role: requestedRole, companyId })));
  }));
  function currentCard(req) {
    const user = auth.authenticate(req.headers.authorization);
    if (user.role !== 'passenger') { const e = new Error('Esta vista requiere una cuenta de pasajero.'); e.status = 403; throw e; }
    if (req.query.cardId && engine.getCard(req.query.cardId)?.accountId !== user.accountId) { const e = new Error('No tienes acceso a esta cuenta.'); e.status = 403; throw e; }
    return user.cardId;
  }
  app.get('/api/health', asyncRoute(async (req, res) => {
    const ready = persistence ? await persistence.health().then(() => true, () => false) : true;
    res.status(ready ? 200 : 503).json({ ok: ready, storage: persistence ? 'postgres' : 'memory', authStorage: persistence ? 'postgres' : process.env.SIRE_DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH ? 'volume' : 'local-file', demo: true, hardwareStatus: engine.state.hardware.status });
  }));
  app.get('/api/diagnostics', allow('driver', 'atu'), (req, res) => res.json(engine.diagnostics()));
  app.get('/api/trips/active', allow('driver', 'atu', 'passenger', 'empresa', 'inspector'), asyncRoute(async (req, res) => res.json(req.user.role === 'driver' ? await mutate(() => engine.assignDriver(req.user)) : engine.getTrip())));
  app.get('/api/fleet', allow('atu', 'empresa'), (req, res) => res.json(engine.getFleet(req.user.role === 'empresa' ? req.user.companyId : undefined)));
  app.post('/api/trips/fare', allow('driver', 'atu'), asyncRoute(async (req, res) => res.json(await mutate(() => engine.selectFare(req.body.baseFare)))));
  app.get('/api/pos/state', allow('driver', 'atu'), (req, res) => res.json(engine.posState()));
  app.post('/api/pay', asyncRoute(async (req, res) => {
    let { cardId, source, requestId } = req.body;
    if (source === 'iphone') {
      const user = auth.authenticate(req.headers.authorization);
      if (user.role !== 'passenger') return res.status(403).json({ error: 'Se requiere una cuenta de pasajero.' });
      if (cardId && engine.getCard(cardId)?.accountId !== user.accountId) return res.status(403).json({ error: 'No puedes cobrar a otra cuenta.' });
      cardId = user.cardId;
    }
    if (source === 'card' && auth.authenticate(req.headers.authorization).role !== 'driver') return res.status(403).json({ error: 'Solo el chofer puede simular una tarjeta.' });
    if (requestId !== undefined && (typeof requestId !== 'string' || requestId.length > 128)) return res.status(400).json({ error: 'requestId inválido' });
    const result = await mutate(() => engine.pay({ cardId, source, requestId }));
    res.json(result);
  }));
  app.post('/api/wallet/recharge', asyncRoute(async (req, res) => {
    const user = auth.authenticate(req.headers.authorization);
    if (user.role !== 'passenger') return res.status(403).json({ error: 'Solo una cuenta de pasajero puede recargar saldo.' });
    if (req.body.requestId !== undefined && (typeof req.body.requestId !== 'string' || req.body.requestId.length > 128)) return res.status(400).json({ error: 'requestId inválido' });
    res.json(await mutate(() => engine.recharge(user.cardId, req.body.amount, req.body.requestId)));
  }));
  app.get('/api/me/dashboard', (req, res) => {
    const data = engine.dashboard(currentCard(req));
    res.set('Cache-Control', 'no-store');
    res.status(data ? 200 : 404).json(data ?? { error: 'Tarjeta no registrada' });
  });
  app.get('/api/tickets/last', (req, res) => { res.set('Cache-Control', 'no-store'); res.json(engine.lastTicket(currentCard(req))); });
  app.get('/api/tariffs', allow('driver', 'atu', 'passenger', 'empresa', 'inspector'), (req, res) => res.json(engine.state.tariffs));
  app.put('/api/tariffs', allow('atu'), asyncRoute(async (req, res) => res.json(await mutate(() => engine.updateTariffs(req.body.tariffs, { reason: req.body.reason, role: req.user.role })))));
  app.get('/api/audit', allow('atu'), (req, res) => res.json(engine.state.audit));
  const validations = req => [...engine.state.validations].reverse().filter(v => {
    const q = String(req.query.q ?? '').trim().toUpperCase();
    const accountId = engine.getCard(q)?.accountId;
    return (req.user.role !== 'empresa' || v.companyId === req.user.companyId) && (!req.query.companyId || String(v.companyId) === req.query.companyId) && (!q || v.cardId === q || String(v.operationNo).toUpperCase() === q || String(v.ticketNo).toUpperCase() === q || (accountId && v.accountId === accountId));
  });
  app.get('/api/validations', allow('atu', 'empresa', 'inspector'), (req, res) => res.json(validations(req)));
  app.get('/api/validations/lookup', allow('atu', 'inspector'), (req, res) => res.json(req.query.q?.trim() ? validations(req).slice(0, 3) : []));
  app.get('/api/settlements', allow('atu', 'empresa'), (req, res) => res.json(Object.values(engine.state.settlements).filter(s => (req.user.role !== 'empresa' || s.companyId === req.user.companyId) && (!req.query.companyId || String(s.companyId) === req.query.companyId))));
  app.get('/api/incidents', allow('atu', 'inspector'), (req, res) => res.json(engine.state.incidents));
  app.post('/api/incidents', allow('inspector'), asyncRoute(async (req, res) => {
    const { type, note, plate, query } = req.body;
    if (![type, note, plate, query].every(v => typeof v === 'string') || !type.trim()) return res.status(400).json({ error: 'Incidencia inválida' });
    const incident = await mutate(() => {
      const item = { id: engine.state.incidents.length + 1, at: new Date().toISOString(), inspector: 'insp.0142', type, note, plate, query };
      engine.state.incidents.unshift(item);
      return item;
    });
    res.status(201).json(incident);
  }));
  app.get('/api/events', (req, res) => {
    const eventAuthorization = auth.consumeEventTicket(req.query.ticket);
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    res.write(`event: ready\ndata: ${JSON.stringify(engine.posState())}\n\n`);
    const handlers = ['validation', 'fare', 'tariffs'].map(event => {
      const fn = data => { try { auth.authenticate(eventAuthorization); res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch { res.end(); } };
      engine.events.on(event, fn); return [event, fn];
    });
    const heartbeat = setInterval(() => { try { auth.authenticate(eventAuthorization); res.write(': heartbeat\n\n'); } catch { res.end(); } }, 15000);
    res.on('close', () => { clearInterval(heartbeat); handlers.forEach(([event, fn]) => engine.events.off(event, fn)); });
  });
  registerV2(app, { engine, allow, mutate, persistence });
  app.use((req, res) => res.status(404).json({ error: 'Endpoint no encontrado' }));
  app.use((err, req, res, next) => { console.error(`[HTTP] ${req.method} ${req.path}: ${err.message}`); res.status(err.status || 400).json({ error: err.message }); });
  return app;
}

```

## sire-server/src/v2.js

```javascript
import { randomUUID, timingSafeEqual } from 'node:crypto';
import tigrillo from './tigrillo.cjs';

const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
function keyFor(req) {
  const key = req.get('Idempotency-Key') || req.body.requestId;
  if (typeof key !== 'string' || !/^[a-zA-Z0-9_-]{8,128}$/.test(key)) fail('requestId inválido');
  return key;
}
function memo(engine, namespace, key, payload, action) {
  const receipts = engine.state.v2Receipts ??= {};
  const id = `${namespace}:${key}`;
  const fingerprint = JSON.stringify(payload);
  if (Object.hasOwn(receipts, id)) {
    if (receipts[id].fingerprint !== fingerprint) fail('Identificador reutilizado con otros datos', 409);
    return receipts[id].result;
  }
  const result = action();
  receipts[id] = { fingerprint, result };
  return result;
}

export function registerV2(app, { engine, allow, mutate, persistence, env = process.env }) {
  const route = handler => (req, res, next) => Promise.resolve().then(() => handler(req, res)).catch(error => { if (!error.status) error.status = 500; next(error); });
  const durable = () => { if (!persistence) fail('Configura DATABASE_URL para operaciones v2', 503); };

  app.get('/api/fleet/tigrillo', allow('atu', 'empresa'), route(async (req, res) => {
    if (req.user.role === 'empresa' && req.user.companyId !== 7) fail('Empresa no autorizada', 403);
    const direction = req.query.direction || 'A';
    if (!['A', 'B'].includes(direction)) fail('Sentido inválido');
    const url = new URL('/api/v1/buses', env.TIGRILLO_BASE_URL || 'http://127.0.0.1:8002');
    url.searchParams.set('direction', direction);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(3500), redirect: 'error' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      res.set('Cache-Control', 'no-store').json({ vehicles: tigrillo.adaptBuses(await response.json()), fetchedAt: new Date().toISOString() });
    } catch { fail('No se pudo consultar El Tigrillo', 502); }
  }));

  app.post('/api/mock/yape/recharges', allow('passenger'), route(async (req, res) => {
    if (env.ENABLE_MOCK_YAPE !== 'true') fail('Mock deshabilitado', 404);
    durable();
    const id = keyFor(req), amount = req.body.amountCents;
    if (!Number.isSafeInteger(amount) || amount < 100 || amount > 50000) fail('Importe inválido');
    const result = await mutate(() => memo(engine, `yape:${req.user.accountId}`, id, { amount }, () => ({
      ...engine.recharge(req.user.cardId, amount / 100, `v2-${id}`), id, mock: true
    })));
    res.json(result);
  }));

  app.post('/api/pos/payments', route(async (req, res) => {
    const expected = env.SIRE_POS_TOKEN;
    const provided = req.get('Authorization')?.replace(/^Bearer /, '') || '';
    if (!expected) fail('POS no configurado', 503);
    const a = Buffer.from(expected), b = Buffer.from(provided);
    if (a.length !== b.length || !timingSafeEqual(a, b)) fail('Dispositivo no autorizado', 401);
    durable();
    const id = keyFor(req);
    const { deviceId, cardId, amountCents, routeId, occurredAt } = req.body;
    if (req.body.id !== id || deviceId !== (env.SIRE_POS_DEVICE_ID || 'POS-1287-001') || routeId !== '1287' || typeof cardId !== 'string' || cardId.length > 128 || !Number.isSafeInteger(amountCents) || amountCents < 1 || amountCents > 10000 || typeof occurredAt !== 'string' || !Number.isFinite(Date.parse(occurredAt))) fail('Pago inválido');
    const payload = { deviceId, cardId, amountCents, routeId, occurredAt };
    const result = await mutate(() => memo(engine, `pos:${deviceId}`, id, payload, () => {
      const card = engine.getCard(cardId), account = card && engine.state.accounts[card.accountId];
      const reason = !account ? 'TARJETA_NO_REGISTRADA' : account.blocked || card.status === 'BLOCKED' ? 'TARJETA_BLOQUEADA' : Math.round(account.balance * 100) < amountCents ? 'SALDO_INSUFICIENTE' : null;
      if (!reason) account.balance = (Math.round(account.balance * 100) - amountCents) / 100;
      const validation = { id: randomUUID(), cardId, accountId: account?.accountId ?? null,
        source: 'pos-offline', timestamp: occurredAt, receivedAt: new Date().toISOString(),
        routeId, vehicle: deviceId, companyId: 7, company: 'Transport Tigrillo S.A.',
        status: reason ? 'REJECTED' : 'APPROVED', reason, passenger: account?.name,
        fareType: 'Importe POS', fare: { baseFare: amountCents / 100, benefit: 0, transferDisc: 0, final: amountCents / 100 },
        balance: account?.balance ?? null, operationNo: id, ticketNo: reason ? null : id,
        securityCode: '000', boardingStop: 'POS offline' };
      engine.state.validations.push(validation);
      if (!reason) {
        const settlement = engine.state.settlements[7] ??= { companyId: 7, name: validation.company, count: 0, total: 0 };
        settlement.count++;
        settlement.total = (Math.round(settlement.total * 100) + amountCents) / 100;
      }
      return { id, status: 'accepted', paymentStatus: validation.status, reason, balance: validation.balance };
    }));
    res.json(result);
  }));
}

```

## sire-server/src/tigrillo.cjs

```javascript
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

```

## sire-admin/src/pages/TigrilloMap.jsx

```jsx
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

```

## sire-admin/src/pages/Company.jsx

```jsx
import { useEffect, useState } from 'react';
import TigrilloMap from './TigrilloMap.jsx';
import { COMPANIES, ROLES, getFleet, getSettlement, getValidations } from '../services/api.js';

export default function Company() {
  const cid = ROLES.empresa.companyId;
  const [rows, setRows] = useState([]), [settle, setSettle] = useState(null), [fleet, setFleet] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true, busy = false;
    const load = async () => {
      if (busy) return; busy = true;
      try { const [rows, settlements, fleet] = await Promise.all([getValidations({ companyId: cid }), getSettlement(cid), getFleet()]); if (active) { setRows(rows); setSettle(settlements[0]); setFleet(fleet); setError(''); } }
      catch (e) { if (active) setError(e.message); } finally { busy = false; }
    };
    load(); const timer = setInterval(load, 2000); return () => { active = false; clearInterval(timer); };
  }, [cid]);
  return (
    <div className="grid gap-4">
      <TigrilloMap />
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-3">
        {[['Recaudo liquidable', `S/ ${settle?.total.toFixed(2) ?? '0.00'}`], ['Validaciones aprobadas', settle?.count ?? 0], ['Vehículos', fleet.length]].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-white p-4 shadow"><p className="text-sm text-slate-500">{k}</p><p className="text-3xl font-black text-sire">{v}</p></div>))}
      </div>
      <section className="rounded-xl bg-white p-4 shadow">
        <h2 className="mb-2 text-lg font-bold">Flota · {COMPANIES[cid]}</h2>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead className="text-left text-slate-500"><tr><th>Bus</th><th>Ruta</th><th>Conductor</th><th>Paradero actual</th><th>Estado</th></tr></thead><tbody>{fleet.map((v) => <tr key={v.vehicle} className="border-t"><td className="py-2 font-semibold">{v.vehicle}</td><td>Ruta {v.route}</td><td>{v.driver || 'Sin conductor asignado'}</td><td>{v.status === 'EN_RUTA' ? v.stops[v.currentStop]?.name : 'Aún no inicia'}</td><td className="text-right">{v.status === 'EN_RUTA' ? `En ruta · ${v.currentTime}` : 'Programado'}</td></tr>)}</tbody></table></div>
      </section>
      <section className="overflow-x-auto rounded-xl bg-white p-4 shadow">
        <h2 className="mb-2 text-lg font-bold">Operaciones recientes</h2>
        <table className="w-full text-sm"><thead className="text-left text-slate-500"><tr><th>Hora</th><th>Bus</th><th>Perfil</th><th>Base</th><th>Cobrado</th><th>Estado</th></tr></thead>
          <tbody>{rows.slice(0, 12).map((v) => <tr key={v.id} className="border-t"><td className="py-1">{new Date(v.at).toLocaleTimeString()}</td><td>{v.plate}</td><td className="capitalize">{v.fareType}</td><td>S/ {v.base.toFixed(2)}</td><td>S/ {v.final.toFixed(2)}</td>
            <td className={v.status === 'APPROVED' ? 'text-sire' : 'text-red-600'}>{v.status === 'APPROVED' ? 'Aprobada' : 'Rechazada'}</td></tr>)}</tbody></table>
      </section>
    </div>
  );
}

```

## sire-pos/payment-queue.cjs

```javascript
const { DatabaseSync } = require('node:sqlite');
const { randomUUID } = require('node:crypto');
const { mkdirSync } = require('node:fs');
const path = require('node:path');

class PaymentQueue {
  constructor({ directory, serverUrl, token, deviceId = 'POS-1287-001' }) {
    mkdirSync(directory, { recursive: true });
    this.db = new DatabaseSync(path.join(directory, 'payments.sqlite'));
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS queue (
        id TEXT PRIMARY KEY, payload TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
        next_at INTEGER NOT NULL DEFAULT 0, error TEXT, ack TEXT,
        created_at INTEGER NOT NULL
      );`);
    this.url = new URL('/api/pos/payments', serverUrl);
    this.token = token; this.deviceId = deviceId;
    this.stopped = true; this.flight = null;
  }
  enqueue({ cardId, amountCents, routeId = '1287' }) {
    if (typeof cardId !== 'string' || !cardId.trim() || !Number.isSafeInteger(amountCents) || amountCents < 1 || amountCents > 10000 || routeId !== '1287') throw new Error('Pago inválido');
    const id = randomUUID();
    const payload = { id, deviceId: this.deviceId, cardId, amountCents, routeId, occurredAt: new Date().toISOString() };
    this.db.prepare('INSERT INTO queue(id,payload,created_at) VALUES(?,?,?)').run(id, JSON.stringify(payload), Date.now());
    return { id, status: 'pending' };
  }
  list() { return this.db.prepare('SELECT id,status,attempts,error,ack FROM queue ORDER BY created_at').all(); }
  sync() {
    if (this.flight) return this.flight;
    this.flight = this.flush().finally(() => { this.flight = null; });
    return this.flight;
  }
  async flush() {
    const rows = this.db.prepare("SELECT * FROM queue WHERE status='pending' AND next_at<=? ORDER BY created_at LIMIT 50").all(Date.now());
    for (const row of rows) {
      try {
        const response = await fetch(this.url, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.token}`, 'Idempotency-Key': row.id }, body: row.payload
        });
        if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { permanent: [400,409,422].includes(response.status) });
        const ack = await response.json();
        if (ack.id !== row.id || ack.status !== 'accepted' || !['APPROVED','REJECTED'].includes(ack.paymentStatus)) throw new Error('ACK inválido');
        this.db.prepare('UPDATE queue SET status=?,ack=?,error=NULL WHERE id=?').run(ack.paymentStatus === 'APPROVED' ? 'synced' : 'rejected', JSON.stringify(ack), row.id);
      } catch (error) {
        const attempts = row.attempts + 1;
        const delay = Math.min(300000, 1000 * 2 ** Math.min(attempts, 8)) + Math.floor(Math.random() * 1000);
        this.db.prepare('UPDATE queue SET status=?,attempts=?,next_at=?,error=? WHERE id=?').run(error.permanent ? 'rejected' : 'pending', attempts, Date.now() + delay, error.message, row.id);
      }
    }
  }
  start() {
    if (!this.stopped) return;
    this.stopped = false;
    const tick = async () => {
      try { await this.sync(); } catch (e) { console.error(e.message); }
      finally { if (!this.stopped) this.timer = setTimeout(tick, 3000); }
    };
    void tick();
  }
  async stop() { this.stopped = true; clearTimeout(this.timer); await this.flight; this.db.close(); }
}
module.exports = { PaymentQueue };

```

## sire-pos/run-pos.cjs

```javascript
const path = require('node:path');
const { PaymentQueue } = require('./payment-queue.cjs');
if (!process.env.SIRE_POS_TOKEN) throw new Error('Falta SIRE_POS_TOKEN');
const queue = new PaymentQueue({
  directory: process.env.SIRE_POS_DATA_DIR || path.join(process.env.LOCALAPPDATA || process.cwd(), 'Sire', 'POS'),
  serverUrl: process.env.SIRE_SERVER_URL || 'http://127.0.0.1:5000',
  token: process.env.SIRE_POS_TOKEN,
  deviceId: process.env.SIRE_POS_DEVICE_ID || 'POS-1287-001'
});
if (process.argv.includes('--charge')) console.log(queue.enqueue({ cardId: '112233-44556-7788', amountCents: 250 }));
console.table(queue.list());
queue.start();
console.log('POS activo. Ctrl+C para salir. --charge crea un cobro nuevo.');
for (const signal of ['SIGINT','SIGTERM']) process.once(signal, async () => { await queue.stop(); process.exit(0); });

```

## sire-mobile/App.jsx

```jsx
import 'react-native-gesture-handler';
import { NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import AppNavigator from './src/navigation/AppNavigator';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import ErrorBoundary from './src/components/ErrorBoundary';
import { AuthProvider, useAuth } from './src/auth/AuthContext';
import AuthScreen from './src/screens/AuthScreen';
import { SafeAreaProvider } from 'react-native-safe-area-context';

function Content() {
  const auth = useAuth();
  if (!auth.unlocked) return <AuthScreen />;
  return (
    <NavigationContainer>
      <StatusBar style="dark" />
      <AppNavigator />
    </NavigationContainer>
  );
}
export default function App() { return <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><ErrorBoundary><AuthProvider><StatusBar style="dark" /><Content /></AuthProvider></ErrorBoundary></SafeAreaProvider></GestureHandlerRootView>; }

```

## sire-mobile/src/components/MockYapeRecharge.jsx

```jsx
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getDashboard, rechargeBalance } from '../services/api';
import * as SecureStore from 'expo-secure-store';
import { useAuth } from '../auth/AuthContext';
import FadeIn from '../components/FadeIn';

const AMOUNTS = [10, 20, 50];

export default function MockYapeRecharge({ navigation }) {
  const [balance, setBalance] = useState(null), [amount, setAmount] = useState(10), [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState('');
  useEffect(() => { let active = true; getDashboard().then(data => { if (active) setBalance(data.balance); }).catch(e => { if (active) setError(e.message); }); return () => { active = false; }; }, []);
  const lock = useRef(false);
  const auth = useAuth();
  const intentKey = `sire-yape-${auth.user.cardId}`;
  async function simulateRecharge() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true); setMessage(''); setError('');
    try {
      let intent = JSON.parse(await SecureStore.getItemAsync(intentKey) || 'null');
      if (!intent) {
        intent = { amount, id: 'yape-' + Date.now() + '-' + Math.random().toString(36).slice(2) };
        await SecureStore.setItemAsync(intentKey, JSON.stringify(intent));
      }
      const result = await rechargeBalance(intent.amount, intent.id);
      await SecureStore.deleteItemAsync(intentKey);
      setBalance(result.balance); setMessage(`Recarga simulada por S/ ${result.amount.toFixed(2)}. Tu nuevo saldo ya está disponible.`);
    } catch (e) { setError(e.message); }
    finally { lock.current = false; setBusy(false); }
  }
  return <SafeAreaView style={s.root}>
    <View style={s.header}><Pressable onPress={() => navigation.goBack()} accessibilityLabel="Volver"><Ionicons name="arrow-back" size={23} color="#2d6949" /></Pressable><Text style={s.heading}>Recargar saldo</Text><View style={{ width: 28 }} /></View>
    <FadeIn><View style={s.balance}><View><Text style={s.balanceLabel}>SALDO DISPONIBLE</Text><Text style={s.balanceValue}>{balance === null ? '—' : `S/ ${balance.toFixed(2)}`}</Text></View><Ionicons name="wallet-outline" size={26} color="#2b7952" /></View>
      <View style={s.content}><Text style={s.title}>Elige un monto</Text><Text style={s.subtitle}>Yape mock: simulaci?n sin movimiento de dinero real.</Text>
        <View style={s.amounts}>{AMOUNTS.map(value => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: amount === value }} disabled={busy} onPress={() => { setAmount(value); setMessage(''); }} style={[s.amountOption, amount === value && s.amountSelected]}><Text style={[s.amountText, amount === value && s.amountTextSelected]}>S/ {value}</Text></Pressable>)}</View>
        {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
        {message ? <View accessibilityRole="alert" style={s.success}><Ionicons name="checkmark-circle" size={21} color="#347750" /><Text style={s.successText}>{message}</Text></View> : null}
        <Pressable accessibilityRole="button" disabled={busy || balance === null} onPress={simulateRecharge} style={({ pressed }) => [s.button, pressed && s.buttonPressed, (busy || balance === null) && s.buttonDisabled]}>{busy ? <ActivityIndicator color="#fff" /> : <><Text style={s.buttonText}>Simular recarga de S/ {amount.toFixed(2)}</Text><Ionicons name="arrow-forward" size={20} color="#fff" /></>}</Pressable>
      </View>
    </FadeIn>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  root:{flex:1,backgroundColor:'#f5f8f3'},header:{height:62,flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:22},heading:{fontSize:19,fontWeight:'700',color:'#254d35'},balance:{marginHorizontal:20,marginTop:12,padding:20,borderRadius:16,backgroundColor:'#e7f2e9',flexDirection:'row',justifyContent:'space-between',alignItems:'center'},balanceLabel:{fontSize:10,fontWeight:'700',letterSpacing:1.2,color:'#65806b'},balanceValue:{fontSize:29,fontWeight:'700',color:'#254d35',marginTop:7},content:{padding:24,paddingTop:34},title:{fontSize:23,fontWeight:'700',color:'#294b35'},subtitle:{fontSize:14,lineHeight:21,color:'#77877a',marginTop:8,marginBottom:24},amounts:{flexDirection:'row',gap:12,marginBottom:24},amountOption:{flex:1,minHeight:58,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'#dce7dd',borderRadius:12,backgroundColor:'#fff'},amountSelected:{borderColor:'#29734c',backgroundColor:'#eaf4e9'},amountText:{fontSize:17,fontWeight:'600',color:'#5a6d5d'},amountTextSelected:{color:'#236241'},button:{minHeight:56,paddingHorizontal:17,borderRadius:13,backgroundColor:'#216548',flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:10},buttonPressed:{opacity:.86,transform:[{scale:.99}]},buttonDisabled:{opacity:.55},buttonText:{fontSize:15,fontWeight:'700',color:'#fff'},success:{flexDirection:'row',alignItems:'center',gap:10,backgroundColor:'#e9f4e9',borderRadius:11,padding:13,marginBottom:14},successText:{flex:1,fontSize:13,lineHeight:19,color:'#356947'},error:{fontSize:13,lineHeight:20,color:'#a34f45',backgroundColor:'#fff0ec',padding:13,borderRadius:10,marginBottom:14},
});
```

## sire-mobile/src/config.js

```javascript
import Constants from 'expo-constants';
const origin = process.env.EXPO_PUBLIC_API_URL || Constants.expoConfig?.extra?.apiUrl || 'http://192.168.1.20:5000';
const url = new URL(origin);
const parts = url.hostname.split('.').map(Number);
const ipv4 = parts.length === 4 && parts.every(n => Number.isInteger(n) && n >= 0 && n <= 255);
const privateIP = ipv4 && (parts[0] === 10 || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) || (parts[0] === 192 && parts[1] === 168));
if (!privateIP || !['http:', 'https:'].includes(url.protocol)) throw new Error('EXPO_PUBLIC_API_URL debe usar IPv4 privada LAN');
export const API_URL = url.origin;

```

## sire-mobile/src/services/api.js

```javascript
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

```

## sire-mobile/withLanAndroid.cjs

```javascript
const { withAndroidManifest } = require('expo/config-plugins');
module.exports = config => withAndroidManifest(config, result => {
  result.modResults.manifest.application[0].$['android:usesCleartextTraffic'] = 'true';
  return result;
});

```

## sire-mobile/app.json

```json
{
  "expo": {
    "name": "SIRE",
    "slug": "sire-mobile",
    "version": "0.1.0",
    "orientation": "portrait",
    "extra": {
      "apiUrl": "http://172.20.10.5:5000"
    },
    "plugins": [
      "expo-status-bar",
      "expo-secure-store",
      "./withLanAndroid.cjs"
    ],
    "android": {
      "package": "pe.sire.mobile"
    }
  }
}

```

## sire-mobile/eas.json

```json
{
  "build": {
    "preview": { "distribution": "internal", "android": { "buildType": "apk" } }
  }
}

```

