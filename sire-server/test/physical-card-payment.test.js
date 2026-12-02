import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createServer} from 'node:http';
import {mkdtempSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createLANServer} from '../server.js';

class CardPort extends EventEmitter {
 static instance;
 constructor(options){super();this.options=options;this.commands=[];CardPort.instance=this;}
 open(callback){this.isOpen=true;callback();}
 write(value,callback){this.commands.push(value);callback();}
 drain(callback){callback();}
 close(callback){this.isOpen=false;this.emit('close');callback();}
}

test('Tarjeta física: vinculación con código, cobro idempotente y notificación LED por saldo',async()=>{
 const service=createLANServer({directory:mkdtempSync(path.join(os.tmpdir(),'sire-card-pay-')),demoAccess:false,
  serialPort:'COM_TEST',enableHcePayments:false,openReaderPort:CardPort});
 const listener=await service.start(0),base=`http://127.0.0.1:${listener.address().port}`,port=CardPort.instance;
 const api=async(url,body,token)=>{const response=await fetch(base+url,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:`Bearer ${token}`}:{})},body:body?JSON.stringify(body):undefined});return{status:response.status,data:await response.json()};};
 const enroll=async(email,client,password='SireDemo2026!')=>{const login=await api('/api/auth/login',{email,password,client});assert.equal(login.status,200);const session=await api('/api/auth/setup-pin',{enrollmentToken:login.data.enrollmentToken,pin:'246810'});assert.equal(session.status,200);return session.data;};
 const driver=await enroll('chofer@sire.pe','pos');
 async function linkCard(uid,passengerToken){
  const enrollment=await api('/api/pos/card-enrollments',{uid},driver.accessToken);assert.equal(enrollment.status,201);
  const claim=await api('/api/me/cards/claim',{code:enrollment.data.code},passengerToken);assert.equal(claim.status,200);
  assert.equal(claim.data.physicalCards.at(-1).uid,uid);
 }
 async function payCard(uid,amountCents=100){
  const fare=await api('/api/pos/reader/fare',{amountCents},driver.accessToken);assert.equal(fare.status,200);
  assert.equal(port.commands.at(-1),'r');
  port.emit('data',Buffer.from(`CARD_UID|${uid}\n`));
  const reader=(await api('/api/pos/reader',null,driver.accessToken)).data;
  assert.equal(reader.selectionId,fare.data.selected.id);
  const event=reader.event;
  assert.equal(event.type,'physical');assert.equal(event.identifier,uid);
  return api('/api/pos/reader/card-payment',{eventId:event.id},driver.accessToken);
 }
 try{
  const passenger=await enroll('saulo@sire.pe','mobile'),credential='7D364206';
  await linkCard(credential,passenger.accessToken);
  const before=(await api('/api/me/dashboard',null,passenger.accessToken)).data.account.balanceCents;
  const approved=await payCard(credential);assert.equal(approved.status,200);assert.equal(approved.data.status,'APPROVED');assert.equal(approved.data.method,'MIFARE_UID_LAB');
  assert.equal(approved.data.balanceCents,before-approved.data.amountCents);
  assert.equal(service.reader.state().indicator,'approved');assert.ok(port.commands.includes('+'));
  const duplicate=await api('/api/pos/reader/card-payment',{eventId:service.reader.state().event.id},driver.accessToken);
  assert.deepEqual(duplicate.data,approved.data);
  assert.equal((await api('/api/me/dashboard',null,passenger.accessToken)).data.account.balanceCents,approved.data.balanceCents);
  const queued=service.core.db.prepare('SELECT payload,status FROM outbox WHERE id=?').get(approved.data.id);
  assert.equal(queued.status,'pending');
  assert.equal(JSON.parse(queued.payload).cardId,credential);
  assert.equal(JSON.parse(queued.payload).previousBalanceCents,before);
  assert.equal(JSON.parse(queued.payload).balanceCents,approved.data.balanceCents);

  await service.reader.rearm();
  const registration=await api('/api/auth/register',{name:'Cuenta vacía',email:'card-empty@sire.pe',password:'PruebaTarjeta2026!',requestedProfile:'regular'});
  assert.equal(registration.status,201);
  const empty=await enroll('card-empty@sire.pe','mobile','PruebaTarjeta2026!'),emptyUid='A1B2C3D4';await linkCard(emptyUid,empty.accessToken);
  const declined=await payCard(emptyUid);assert.equal(declined.status,200);assert.equal(declined.data.status,'DECLINED');
  assert.equal(declined.data.code,'INSUFFICIENT_BALANCE');assert.equal(declined.data.balanceCents,0);
  assert.equal(service.reader.state().indicator,'declined');assert.ok(port.commands.includes('-'));

  const regular=await enroll('ana@sire.pe','mobile'),regularUid='AABBCCDD';
  await linkCard(regularUid,regular.accessToken);
  let mobileConnected=true;
  const mobileLink=createServer(async(req,res)=>{
   if(!mobileConnected){req.socket.destroy();return;}
   try{
    const upstream=await fetch(base+'/api/me/dashboard',{headers:{authorization:req.headers.authorization}});
    res.writeHead(upstream.status,{'Content-Type':'application/json'});
    res.end(await upstream.text());
   }catch{res.writeHead(502);res.end();}
  });
  await new Promise(resolve=>mobileLink.listen(0,'127.0.0.1',resolve));
  const dashboard=()=>fetch(`http://127.0.0.1:${mobileLink.address().port}/api/me/dashboard`,{
   headers:{Authorization:`Bearer ${regular.accessToken}`}
  });
  try{
   const initial=await (await dashboard()).json();
   mobileConnected=false;
   await assert.rejects(dashboard(),TypeError);
   const offline=await payCard(regularUid,500);
   assert.equal(offline.data.status,'APPROVED');
   assert.equal(offline.data.amountCents,500);
   assert.equal(service.core.db.prepare('SELECT status FROM outbox WHERE id=?').get(offline.data.id).status,'pending');

   mobileConnected=true;
   for(let refresh=0;refresh<2;refresh++){
    const recovered=await (await dashboard()).json();
    assert.equal(recovered.account.balanceCents,initial.account.balanceCents-500);
    assert.equal(recovered.history.filter(item=>item.id===offline.data.id).length,1);
   }
  }finally{
   mobileLink.closeAllConnections();
   await new Promise(resolve=>mobileLink.close(resolve));
  }
 }finally{await service.close();}
});
