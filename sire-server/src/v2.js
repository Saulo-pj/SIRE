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

  app.get('/api/fleet/tigrillo', allow('atu', 'empresa', 'passenger'), route(async (req, res) => {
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
