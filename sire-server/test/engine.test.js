import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine, CARD_SAULO } from '../src/engine.js';
import { handleSerialLine, serialErrorMessage, startSerial } from '../src/serial.js';

test('sin tarifa, desconocida, bloqueada e insuficiente se registran sin debitar', () => {
  const e = createEngine();
  for (const [cardId, reason] of [[CARD_SAULO, 'SIN_TARIFA'], ['UNKNOWN', 'TARJETA_NO_REGISTRADA'], ['BLOCKED', 'TARJETA_BLOQUEADA']]) {
    const v = e.pay({ cardId, source: 'iphone' }); assert.equal(v.reason, reason); assert.match(v.securityCode, /^\d{3}$/); assert.ok(v.operationNo); assert.equal(v.companyId, 7);
  }
  e.selectFare(1.5);
  assert.equal(e.pay({ cardId: '998877-66554-3322', source: 'iphone' }).reason, 'SALDO_INSUFICIENTE');
  assert.equal(e.state.accounts[1].balance, 42.5); assert.deepEqual(e.state.settlements, {}); assert.equal(e.state.validations.length, 4);
});
test('cada pago aprobado consume la tarifa, genera números cortos y avanza la ruta', () => {
  let now = Date.now(); const e = createEngine({}, () => now); e.assignDriver({ name: 'Chofer prueba' }); e.selectFare(1.5);
  const payment = e.pay({ cardId: CARD_SAULO, source: 'iphone' });
  assert.match(String(payment.operationNo), /^\d{7,8}$/);
  assert.match(String(payment.ticketNo), /^\d{7,8}$/);
  assert.equal(e.posState().baseFare, null);
  assert.equal(e.pay({ cardId: CARD_SAULO, source: 'iphone' }).reason, 'SIN_TARIFA');
  assert.equal(e.getTrip().currentStop, 0);
  now += 4 * 60000;
  assert.equal(e.getTrip().currentStop, 1);
  assert.equal(e.getTrip().currentTime, new Date(now).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima' }));
});
test('recarga demo acredita saldo una sola vez y valida el monto', () => {
  const e = createEngine();
  const first = e.recharge(CARD_SAULO, 20, 'reload-1');
  assert.equal(first.balance, 62.5);
  assert.deepEqual(e.recharge(CARD_SAULO, 20, 'reload-1'), first);
  assert.equal(e.dashboard(CARD_SAULO).balance, 62.5);
  assert.throws(() => e.recharge(CARD_SAULO, 0, 'reload-2'), /monto/);
});
test('tarjeta física e iPhone comparten cuenta, movimientos, ticket y liquidación', () => {
  const e = createEngine({ CARD_UID_SAULO: 'AABBCCDD' }); e.selectFare(1.5);
  assert.equal(handleSerialLine(e, 'UID:aabbccdd\r'), 'OK,0.75,41.75\n');
  e.selectFare(1.5);
  const v = e.pay({ cardId: CARD_SAULO, source: 'iphone' });
  assert.equal(v.balance, 41); assert.equal(v.fare.final, 0.75);
  assert.equal(e.dashboard(CARD_SAULO).movements.length, 2); assert.equal(e.lastTicket(CARD_SAULO).operationNo, v.operationNo);
  assert.equal(e.state.settlements[7].total, 1.5); assert.equal(e.state.settlements[7].count, 2);
});
test('antidoble lectura serial/HTTP y reintento idempotente iPhone', () => {
  let now = Date.now(); const e = createEngine({ CARD_UID_SAULO: 'AABBCCDD' }, () => now); e.selectFare(1.5);
  assert.ok(handleSerialLine(e, 'UID:AABBCCDD'));
  assert.equal(handleSerialLine(e, 'UID:AABBCCDD'), null);
  assert.equal(e.pay({ cardId: 'AABBCCDD', source: 'card' }).duplicate, true);
  assert.equal(e.state.validations.length, 1); now += 3000; assert.ok(handleSerialLine(e, 'UID:AABBCCDD'));
  const first = e.pay({ cardId: CARD_SAULO, source: 'iphone', requestId: 'one' });
  assert.deepEqual(e.pay({ cardId: CARD_SAULO, source: 'iphone', requestId: 'one' }), first);
  assert.equal(e.state.validations.length, 3);
});
test('transbordo entre rutas y alias; misma ruta, vencido y futuro no aplican', () => {
  let now = Date.now(); const e = createEngine({ CARD_UID_SAULO: 'AABBCCDD' }, () => now); e.selectFare(1.5);
  e.pay({ cardId: 'AABBCCDD', source: 'card' });
  e.selectFare(1.5);
  assert.equal(e.pay({ cardId: CARD_SAULO, source: 'iphone' }).fare.transferDisc, 0);
  e.selectFare(1.5); e.state.trip.route = '1299'; now += 90 * 60000;
  assert.equal(e.pay({ cardId: CARD_SAULO, source: 'iphone' }).fare.final, 0.25);
  e.selectFare(1.5); e.state.trip.route = '1300'; now += 90 * 60000 + 1;
  assert.equal(e.pay({ cardId: CARD_SAULO, source: 'iphone' }).fare.transferDisc, 0);
  e.selectFare(1.5); e.state.trip.route = '1301'; now -= 1000;
  assert.equal(e.pay({ cardId: CARD_SAULO, source: 'iphone' }).fare.transferDisc, 0);
});
test('mínimo cero, tarifa válida y auditoría sin mutación en error', () => {
  const e = createEngine(); assert.throws(() => e.selectFare(1.2)); assert.throws(() => e.selectFare('1.5'));
  const next = structuredClone(e.state.tariffs); next.transferDiscount = 10;
  assert.throws(() => e.updateTariffs(next, { role: 'atu', reason: '' })); assert.equal(e.state.audit.length, 0);
  e.updateTariffs(next, { role: 'atu', reason: 'Prueba de transbordo' }); assert.equal(e.state.audit[0].before.transferDiscount, 0.5);
  e.selectFare(1); e.pay({ cardId: CARD_SAULO, source: 'iphone' }); e.state.trip.route = '1299';
  assert.equal(e.pay({ cardId: CARD_SAULO, source: 'iphone' }).fare.final, 0);
});
test('serial ignora ruido y limita motivos del LCD', () => {
  const e = createEngine(); assert.equal(handleSerialLine(e, 'ruido'), null);
  assert.equal(handleSerialLine(e, 'UID:DEADBEEF'), 'ERR,NO_REGISTRADA\n');
});
test('segunda tarjeta física con saldo de demo insuficiente conserva saldo y no liquida', () => {
  const e = createEngine({ CARD_UID_REGULAR: '1122AABB', BALANCE_REGULAR: '0.50' }); e.selectFare(1.5);
  assert.equal(handleSerialLine(e, 'UID:1122AABB'), 'ERR,SIN_SALDO\n');
  assert.equal(e.dashboard('112233-44556-7788').balance, 0.5);
  assert.deepEqual(e.state.settlements, {});
  assert.throws(() => createEngine({ BALANCE_REGULAR: 'invalido' }));
});
test('diagnóstico distingue puerto ocupado, desconectado, UID inválido y no registrado', async () => {
  assert.match(serialErrorMessage(new Error('Access denied'), 'COM3'), /PUERTO_OCUPADO_O_SIN_PERMISO/);
  assert.match(serialErrorMessage(new Error('File not found'), 'COM3'), /PUERTO_NO_ENCONTRADO/);
  const e = createEngine(); await startSerial(e, ''); assert.equal(e.diagnostics().hardware.status, 'disabled');
  handleSerialLine(e, 'UID:XX'); assert.match(e.diagnostics().hardware.lastError, /UID_INVALIDO/);
  handleSerialLine(e, 'UID:AABBCCDD');
  assert.equal(e.diagnostics().hardware.lastUid, 'AABBCCDD'); assert.equal(e.diagnostics().lastUidRegistered, false);
  assert.equal(e.diagnostics().hardware.lastReply, 'ERR,NO_REGISTRADA'); assert.equal(e.diagnostics().hardware.lastError, null);
});
test('snapshot del motor conserva saldos, movimientos y claves idempotentes', () => {
  const original = createEngine(); original.selectFare(1.5);
  const payment = original.pay({ cardId: CARD_SAULO, source: 'iphone', requestId: 'persisted-payment' });
  const restored = createEngine(); restored.restore(JSON.parse(JSON.stringify(original.snapshot())));
  assert.equal(restored.dashboard(CARD_SAULO).balance, payment.balance);
  assert.deepEqual(restored.pay({ cardId: CARD_SAULO, source: 'iphone', requestId: 'persisted-payment' }), payment);
  assert.equal(restored.state.validations.length, 1);
});
