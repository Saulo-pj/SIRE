import assert from 'node:assert/strict';
import { loadEnvFile } from 'node:process';
import { demoSession } from './demo-auth.mjs';
try { loadEnvFile(new URL('../sire-server/.env', import.meta.url)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
const api = process.argv[2] || 'http://127.0.0.1:5000/api', sessions = [];
try {
  const passenger = await demoSession(api, process.env.DEMO_EMAIL || 'saulo@sire.pe', 'mobile'); sessions.push(passenger);
  const driver = await demoSession(api, 'chofer@sire.pe', 'pos'); sessions.push(driver);
  const atu = await demoSession(api, 'atu@sire.pe', 'admin'); sessions.push(atu);
  const cardId = '868413-59511-6542';
  assert.equal((await passenger.call('/me/dashboard')).balance, 42.5, 'Reinicia el servidor antes del ensayo');
  assert.equal((await driver.call('/pos/state')).baseFare, null, 'El ensayo requiere un servidor sin tarifa seleccionada');
  assert.equal((await passenger.call('/pay', { source: 'iphone' })).reason, 'SIN_TARIFA');
  await driver.call('/trips/fare', { baseFare: 1.5 });
  const card = await driver.call('/pay', { cardId, source: 'card' }); assert.equal(card.balance, 41.75); assert.equal(card.fare.final, .75);
  const duplicate = await driver.call('/pay', { cardId, source: 'card' }); assert.equal(duplicate.duplicate, true);
  const iphone = await passenger.call('/pay', { source: 'iphone', requestId: 'live-demo-check' }); assert.equal(iphone.balance, 41);
  const repeated = await passenger.call('/pay', { source: 'iphone', requestId: 'live-demo-check' }); assert.equal(repeated.operationNo, iphone.operationNo);
  assert.equal((await driver.call('/pay', { cardId: '998877-66554-3322', source: 'card' })).reason, 'SALDO_INSUFICIENTE');
  assert.equal((await driver.call('/pay', { cardId: 'UNKNOWN', source: 'card' })).reason, 'TARJETA_NO_REGISTRADA');
  const dashboard = await passenger.call('/me/dashboard'); assert.equal(dashboard.balance, 41); assert.equal(dashboard.movements.length, 2);
  assert.equal((await passenger.call('/tickets/last')).operationNo, iphone.operationNo);
  const settlement = (await atu.call('/settlements')).find(s => s.companyId === 7); assert.equal(settlement.total, 1.5); assert.equal(settlement.count, 2);
  console.log('OK: autenticación de pasajero/chofer/ATU, dos cobros de S/0.75, duplicados sin débito, rechazos, saldo S/41.00, 2 movimientos y liquidación S/1.50.');
  console.log('Ensayo HTTP sin hardware. Reinicia el servidor para restablecer los saldos antes de presentar.');
} finally { for (const session of sessions) await session.close().catch(() => {}); }
