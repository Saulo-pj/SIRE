const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {once}=require('node:events');
const {mkdtempSync}=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createLocalPOS,timelineFor}=require('./local-server.cjs');
const stops=Array.from({length:8},(_,i)=>({id:`A00${i}`,name:`Paradero ${i}`}));
test('Pago y recarga con el mismo identificador conservan movimientos separados e idempotentes',async()=>{
 const pos=createLocalPOS({directory:mkdtempSync(path.join(os.tmpdir(),'sire-ledger-')),env:{}});
 try{
  const id='shared-operation-001',passengerId='regular-demo';
  const before=pos.db.prepare('SELECT balance_cents FROM passengers WHERE id=?').get(passengerId).balance_cents;
  const selectionId=pos.selectFare(150).selected.id;
  const payment=pos.pay({requestId:id,passengerId,selectionId});
  const recharge=pos.recharge({requestId:id,passengerId,amountCents:1000});
  assert.equal(recharge.balanceCents,before-150+1000);
  assert.deepEqual(pos.pay({requestId:id,passengerId,selectionId}),payment);
  assert.deepEqual(pos.recharge({requestId:id,passengerId,amountCents:1000}),recharge);
  const rows=pos.db.prepare('SELECT kind,delta_cents FROM wallet_ledger WHERE reference IN (?,?) ORDER BY kind').all(`pay:${id}`,`recharge:${id}`);
  assert.deepEqual(rows.map(r=>[r.kind,r.delta_cents]),[['PAYMENT',-150],['RECHARGE',1000]]);
 }finally{await pos.close();}
});
test('Timeline: cuatro posiciones fijas, paraderos reales y nulos en los extremos',()=>{
 const parked=timelineFor({status:'at_stop',current_stop:{id:'A003'}},stops);assert.equal(parked.length,4);assert.deepEqual(parked.map(s=>s&&[s.id,s.kind]),[['A002','previous'],['A003','current'],['A004','next'],['A005','next']]);
 const moving=timelineFor({status:'moving',current_stop:null,last_stop:'A003',next_stop:{stop_id:'A004'}},stops);assert.equal(moving.length,4);assert.deepEqual(moving.map(s=>s&&s.id),['A003','moving','A004','A005']);
 const first=timelineFor({status:'at_stop',current_stop:{id:'A000'}},stops);assert.deepEqual(first.map(s=>s&&s.id),[null,'A000','A001','A002']);
 const last=timelineFor({status:'at_stop',current_stop:{id:'A007'}},stops);assert.deepEqual(last.map(s=>s&&s.id),['A006','A007',null,null]);
 const scheduled=timelineFor({status:'scheduled'},stops);assert.deepEqual(scheduled.map(s=>s&&s.id),[null,'pending','A000','A001']);
});
test('Pago LAN: 50%, SSE, idempotencia persistida, tarifa vencida y perfil en servidor',async()=>{
 const directory=mkdtempSync(path.join(os.tmpdir(),'sire-v21-'));
 let pos=createLocalPOS({directory,env:{}});await new Promise(r=>pos.server.listen(0,'127.0.0.1',r));
 let base=`http://127.0.0.1:${pos.server.address().port}`;
 const post=async(url,body)=>{const r=await fetch(base+url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return{status:r.status,data:await r.json()};};
 try{
  const selected=(await post('/api/local-fare',{amountCents:150})).data.selected;
  const streamAbort=new AbortController(),stream=await fetch(base+'/api/local-events',{signal:streamAbort.signal});const reader=stream.body.getReader();await reader.read();
  const body={requestId:'universitario-001',passengerId:'saulo-demo',selectionId:selected.id};
  const paid=await post('/api/local-pay',body);assert.equal(paid.status,200);assert.equal(paid.data.amountCents,75);assert.equal(paid.data.discountPercent,50);assert.equal(paid.data.balanceCents,4175);
  let event='';while(!event.includes('universitario-001'))event+=new TextDecoder().decode((await reader.read()).value);assert.match(event,/Pago|APPROVED/);streamAbort.abort();
  assert.deepEqual(await post('/api/local-pay',body),paid);
  assert.equal((await post('/api/local-pay',{...body,passengerId:'regular-demo'})).status,409);
  const fare1=(await post('/api/local-fare',{amountCents:200})).data.selected;await post('/api/local-fare',{amountCents:350});assert.equal((await post('/api/local-pay',{requestId:'expired-fare-001',passengerId:'saulo-demo',selectionId:fare1.id})).data.code,'FARE_CHANGED');
  let state=await (await fetch(base+'/api/local-state')).json();const regular=await post('/api/local-pay',{requestId:'regular-test-001',passengerId:'regular-demo',selectionId:state.selected.id,profile:'universitario',amountCents:1});assert.equal(regular.data.amountCents,350);assert.equal(regular.data.discountPercent,0);
  const recharge={requestId:'yape-local-001',passengerId:'saulo-demo',amountCents:1000};const first=await post('/api/mock/yape/recharges',recharge);assert.equal(first.data.balanceCents,5175);assert.deepEqual(await post('/api/mock/yape/recharges',recharge),first);
  await pos.close();pos=createLocalPOS({directory,env:{}});await new Promise(r=>pos.server.listen(0,'127.0.0.1',r));base=`http://127.0.0.1:${pos.server.address().port}`;
  assert.deepEqual(await post('/api/local-pay',body),paid);assert.equal(pos.db.prepare("SELECT balance_cents FROM passengers WHERE id='saulo-demo'").get().balance_cents,5175);
  assert.equal(pos.db.prepare('SELECT count(*) count FROM outbox').get().count,2);
 }finally{await pos.close();}
});
test('Proxy sigue un bus_id concreto contra el simulador y ordena catalogo',async()=>{
 const calls=[];
 const upstream=http.createServer((req,res)=>{calls.push(req.url);res.setHeader('Content-Type','application/json');res.end(JSON.stringify(req.url.includes('/route/stops')?{stops}: {bus_id:'A-20261104-0730',status:'at_stop',current_stop:{id:'A003'},speed_kmh:0}));}).listen(0,'127.0.0.1');await once(upstream,'listening');
 const pos=createLocalPOS({directory:mkdtempSync(path.join(os.tmpdir(),'sire-track-')),env:{TIGRILLO_BASE_URL:`http://127.0.0.1:${upstream.address().port}`,SIRE_BUS_ID:'A-20261104-0730'}});await new Promise(r=>pos.server.listen(0,'127.0.0.1',r));
 try{pos.start();const deadline=Date.now()+3000;while(!pos.state().tracking.updatedAt&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));assert.equal(pos.state().tracking.error,null);assert.ok(calls.includes('/api/v1/buses/A-20261104-0730'));assert.deepEqual(pos.state().tracking.timeline.map(s=>s&&s.id),['A002','A003','A004','A005']);}finally{await pos.close();upstream.closeAllConnections();await new Promise(r=>upstream.close(r));}
});
