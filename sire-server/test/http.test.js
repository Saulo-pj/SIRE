import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createEngine, CARD_SAULO } from '../src/engine.js';
import { createApp } from '../src/app.js';
test('REST autenticado, permisos por rol, cobros, consultas y SSE', { timeout: 20000 }, async () => {
  const engine = createEngine(); const server = createApp(engine).listen(0, '127.0.0.1'); await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}`, tokens = {};
  const request = async (path, body, method = 'POST', role = 'driver') => {
    const res = await fetch(url + '/api' + path, { headers: { ...(tokens[role] ? { Authorization: `Bearer ${tokens[role]}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { method, body: JSON.stringify(body) } : {}) });
    return { status: res.status, data: await res.json() };
  };
  const controller = new AbortController();
  try {
    for (const [role, email, client] of [['passenger','saulo@sire.pe','mobile'],['driver','chofer@sire.pe','pos'],['atu','atu@sire.pe','admin'],['empresa','empresa@sire.pe','admin'],['inspector','inspector@sire.pe','admin']]) {
      const login = await request('/auth/login', { email, password: 'SireDemo2026!', client }); assert.equal(login.status, 200);
      const device = await request('/auth/setup-pin', { enrollmentToken: login.data.enrollmentToken, pin: '246810' }); tokens[role] = device.data.accessToken;
    }
    const signup = await request('/auth/register', { name: 'Pasajera nueva', email: 'nueva@sire.pe', password: 'clave123', role: 'driver' }, 'POST', 'anonymous');
    assert.equal(signup.status, 201); assert.equal(signup.data.user.role, 'passenger');
    assert.equal((await request('/users', { name: 'No autorizado', email: 'no@sire.pe', password: 'clave123', role: 'driver' }, 'POST', 'anonymous')).status, 401);
    assert.equal((await request('/users', { name: 'No autorizado', email: 'no@sire.pe', password: 'clave123', role: 'driver' }, 'POST', 'inspector')).status, 403);
    const created = await request('/users', { name: 'Nuevo conductor', email: 'conductor.nuevo@sire.pe', password: 'clave123', role: 'driver' }, 'POST', 'atu');
    assert.equal(created.status, 201); assert.equal(created.data.user.role, 'driver');
    assert.equal((await request('/me/dashboard', null, 'GET', 'anonymous')).status, 401);
    assert.equal((await request('/pay', { cardId: CARD_SAULO, source: 'card' }, 'POST', 'passenger')).status, 403);
    assert.equal((await request('/pay', { cardId: '112233-44556-7788', source: 'iphone' }, 'POST', 'passenger')).status, 403);
    assert.equal((await request('/trips/fare', { baseFare: 1.5 }, 'POST', 'inspector')).status, 403);
    const { data: { ticket } } = await request('/auth/events-ticket', {});
    const stream = await fetch(url + '/api/events?ticket=' + ticket, { signal: controller.signal }); const reader = stream.body.getReader();
    assert.match(new TextDecoder().decode((await reader.read()).value), /event: ready/);
    assert.equal((await request('/pay', { source: 'iphone' }, 'POST', 'passenger')).data.reason, 'SIN_TARIFA');
    assert.equal((await request('/trips/fare', { baseFare: 1.2 })).status, 400);
    await request('/trips/fare', { baseFare: 1.5 });
    const { data: payment } = await request('/pay', { source: 'iphone' }, 'POST', 'passenger'); assert.equal(payment.fare.final, .75);
    assert.match(String(payment.operationNo), /^\d{7,8}$/); assert.match(String(payment.ticketNo), /^\d{7,8}$/);
    let events = ''; while (!events.includes(payment.operationNo)) events += new TextDecoder().decode((await reader.read()).value); assert.match(events, /event: validation/);
    assert.equal((await request('/me/dashboard', null, 'GET', 'passenger')).data.balance, 41.75);
    assert.equal((await request('/tickets/last', null, 'GET', 'passenger')).data.amount, .75);
    assert.equal((await request('/me/dashboard?cardId=112233-44556-7788', null, 'GET', 'passenger')).status, 403);
    assert.equal((await request('/pos/state')).data.lastResult.id, payment.id);
    assert.equal((await request(`/validations/lookup?q=${payment.operationNo}`, null, 'GET', 'inspector')).data.length, 1);
    assert.equal((await request(`/validations/lookup?q=${payment.ticketNo}`, null, 'GET', 'inspector')).data.length, 1);
    assert.equal((await request('/pos/state')).data.baseFare, null);
    const trip = (await request('/trips/active', null, 'GET', 'driver')).data;
    assert.equal(trip.driver, 'Carlos Quispe'); assert.ok(trip.currentTime); assert.equal(trip.status, 'EN_RUTA');
    assert.equal((await request('/fleet', null, 'GET', 'empresa')).data[0].driver, 'Carlos Quispe');
    assert.equal((await request('/settlements', null, 'GET', 'empresa')).data[0].total, .75);
    const recharge = await request('/wallet/recharge', { amount: 20, requestId: 'mobile-recharge-1' }, 'POST', 'passenger');
    assert.equal(recharge.status, 200); assert.equal(recharge.data.balance, 61.75);
    assert.equal((await request('/wallet/recharge', { amount: 20, requestId: 'mobile-recharge-1' }, 'POST', 'passenger')).data.balance, 61.75);
    assert.equal((await request('/wallet/recharge', { amount: 20 }, 'POST', 'driver')).status, 403);
    engine.state.settlements[9] = { companyId: 9, total: 100, count: 2 };
    assert.equal((await request('/settlements', null, 'GET', 'empresa')).data.length, 1);
    assert.equal((await request('/pay', { cardId: CARD_SAULO, source: 'bad' })).status, 400);
    const tariffs = (await request('/tariffs')).data;
    assert.equal((await request('/tariffs', { tariffs, role: 'atu', reason: 'Intento' }, 'PUT', 'inspector')).status, 403);
    await request('/tariffs', { tariffs, reason: 'Demo' }, 'PUT', 'atu'); assert.equal((await request('/audit', null, 'GET', 'atu')).data.length, 1);
    assert.equal((await request('/diagnostics')).data.hardware.status, 'disabled');
  } finally { controller.abort(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
