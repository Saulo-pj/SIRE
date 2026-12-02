import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createEngine } from '../src/engine.js';
import { createApp } from '../src/app.js';
import tigrillo from '../src/tigrillo.cjs';
test('Contrato Tigrillo',()=>{
 const v=tigrillo.adaptBuses([{bus_id:'A-001',position:{lat:-12.0464,lon:-77.0428}}])[0];
 assert.equal(v.id,'A-001');assert.equal(v.latitude,-12.0464);assert.equal(v.longitude,-77.0428);
 assert.throws(()=>tigrillo.adaptBuses({vehicles:[]}));
});
test('Idempotencia, conflicto, rechazo y recarga',async()=>{
 process.env.SIRE_POS_TOKEN='test-token';process.env.ENABLE_MOCK_YAPE='true';
 const engine=createEngine(),persistence={mutate:fn=>fn(),health:async()=>true};
 const server=createApp(engine,undefined,persistence).listen(0,'127.0.0.1');await once(server,'listening');
 const post=async(path,body,token='test-token')=>{
  const r=await fetch(`http://127.0.0.1:${server.address().port}/api${path}`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify(body)});
  return {status:r.status,data:await r.json()};
 };
 try {
  const body={id:'payment-001',requestId:'payment-001',deviceId:'POS-1287-001',cardId:'112233-44556-7788',amountCents:250,routeId:'1287',occurredAt:new Date().toISOString()};
  const first=await post('/pos/payments',body);assert.equal(first.status,200);assert.equal(first.data.paymentStatus,'APPROVED');
  assert.deepEqual(await post('/pos/payments',body),first);assert.equal(engine.state.accounts[2].balance,7.5);
  assert.equal((await post('/pos/payments',{...body,amountCents:300})).status,409);
  assert.equal((await post('/pos/payments',body,'wrong')).status,401);
  assert.equal((await post('/pos/payments',{...body,id:'payment-002',requestId:'payment-002',amountCents:10000})).data.paymentStatus,'REJECTED');
  const restored=createEngine();restored.restore(engine.snapshot());assert.ok(restored.state.v2Receipts);
  const login=await post('/auth/login',{email:'saulo@sire.pe',password:'SireDemo2026!',client:'mobile'});
  const enrollment=await post('/auth/setup-pin',{enrollmentToken:login.data.enrollmentToken,pin:'246810'});
  const token=enrollment.data.accessToken,recharge={requestId:'yape-test-001',amountCents:1000};
  const result=await post('/mock/yape/recharges',recharge,token);assert.equal(result.status,200);assert.equal(result.data.balance,52.5);
  assert.deepEqual(await post('/mock/yape/recharges',recharge,token),result);
  assert.equal((await post('/mock/yape/recharges',{...recharge,amountCents:2000},token)).status,409);
 } finally {server.closeAllConnections();await new Promise(r=>server.close(r));}
});
