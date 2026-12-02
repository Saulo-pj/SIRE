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
