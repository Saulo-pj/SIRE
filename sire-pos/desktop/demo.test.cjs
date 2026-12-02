const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mkdtempSync}=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createLocalPOS}=require('./local-server.cjs');
test('Demo: jornada, historial por cuenta, rechazo idempotente y cierre persistente',async()=>{
 const directory=mkdtempSync(path.join(os.tmpdir(),'sire-journey-'));
 let pos=createLocalPOS({directory,env:{SIRE_DEMO_MODE:'true'}});
 await new Promise(r=>pos.server.listen(0,'127.0.0.1',r));
 let base=`http://127.0.0.1:${pos.server.address().port}`;
 const post=async(url,body)=>{const response=await fetch(base+url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:response.status,data:await response.json()};};
 try{
  assert.equal(pos.state().demoMode,true);
  let r=await post('/api/local-driver',{action:'start',driver:'Conductor prueba',plate:'MAX-645'});assert.equal(r.status,200);
  assert.equal((await post('/api/local-driver',{action:'start'})).status,400);
  const selection=(await post('/api/local-fare',{amountCents:200})).data.selected;
  const payload={requestId:'journey-demo-001',passengerId:'saulo-demo',selectionId:selection.id};
  assert.equal((await post('/api/local-pay',payload)).data.amountCents,100);
  await post('/api/local-pay',payload);
  assert.equal(pos.state().summary.count,1);assert.equal(pos.state().summary.totalCents,100);
  await post('/api/mock/yape/recharges',{requestId:'journey-recharge-001',passengerId:'regular-demo',amountCents:500});
  const history=await (await fetch(base+'/api/local-history?passengerId=regular-demo')).json();assert.equal(history.length,1);assert.equal(history[0].kind,'recharge');assert.ok(history[0].occurredAt);
  pos.db.prepare("UPDATE passengers SET balance_cents=0 WHERE id='regular-demo'").run();
  const fare=(await post('/api/local-fare',{amountCents:200})).data.selected;
  const denied={requestId:'journey-denied-001',passengerId:'regular-demo',selectionId:fare.id};
  assert.equal((await post('/api/local-pay',denied)).status,402);await post('/api/local-pay',denied);assert.equal(pos.state().summary.rejected,1);
  assert.equal((await post('/api/local-driver',{action:'pause'})).data.journey.status,'paused');
  assert.equal((await post('/api/local-driver',{action:'resume'})).data.journey.status,'active');
  assert.equal((await post('/api/local-driver',{action:'reverse'})).data.journey.direction,'B');
  assert.equal((await post('/api/local-driver',{action:'trip-end'})).data.journey.trips,1);
  await post('/api/local-driver',{action:'incident',note:'Prueba de reporte'});assert.equal(pos.state().incidents.length,1);
  r=await post('/api/local-driver',{action:'close'});assert.equal(r.data.journey.status,'closed');assert.equal(r.data.selected,null);assert.equal(r.data.summary.totalCents,100);
  await pos.close();pos=createLocalPOS({directory,env:{}});await new Promise(r=>pos.server.listen(0,'127.0.0.1',r));base=`http://127.0.0.1:${pos.server.address().port}`;
  assert.equal(pos.state().journey.status,'closed');assert.equal(pos.state().summary.count,1);assert.equal(pos.state().incidents.length,1);
 }finally{await pos.close();}
});
test('Recorrido demo no consulta servidores y emite cuatro posiciones',async()=>{
 const pos=createLocalPOS({directory:mkdtempSync(path.join(os.tmpdir(),'sire-route-demo-')),env:{SIRE_DEMO_MODE:'true'},fetchImpl:()=>{throw new Error('No debe hacer HTTP');}});
 await new Promise(r=>pos.server.listen(0,'127.0.0.1',r));
 try{pos.start();assert.equal(pos.state().tracking.source,'demo');assert.equal(pos.state().tracking.timeline.length,4);assert.equal(pos.state().tracking.error,null);assert.equal(pos.state().connectivity.arduino,false);}finally{await pos.close();}
});
