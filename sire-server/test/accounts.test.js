import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createLANServer} from '../server.js';
import {generateKeyPairSync,sign} from 'node:crypto';
import {hceMessage} from '../src/hce-security.js';

async function setup(directory=mkdtempSync(path.join(os.tmpdir(),'sire-accounts-'))){
 const service=createLANServer({directory,demoAccess:false,enableHcePayments:false,serialPort:'',autoDiscoverReader:false});
 const listener=await service.start(0),base=`http://127.0.0.1:${listener.address().port}`;
 const api=async(url,body,token,method)=>{const r=await fetch(base+url,{method:method||(body?'POST':'GET'),headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:`Bearer ${token}`}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json()};};
 const enroll=async(email,client)=>{const login=await api('/api/auth/login',{email,password:'SireDemo2026!',client});assert.equal(login.status,200);const session=await api('/api/auth/setup-pin',{enrollmentToken:login.data.enrollmentToken,pin:'246810'});assert.equal(session.status,200);return session.data;};
 return {service,api,enroll,directory};
}

test('API HCE: clave del pasajero, retos solo para conductor y firma sin descuento',async()=>{
 const {service,api,enroll}=await setup();
 try{
  const passenger=await enroll('saulo@sire.pe','mobile'),other=await enroll('ana@sire.pe','mobile'),driver=await enroll('chofer@sire.pe','pos');
  const credentialId='AND-1111222233334444';
  const keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const body={credentialId,publicKey:keys.publicKey.export({format:'der',type:'spki'}).toString('base64')};
  await api('/api/me/virtual-credentials',{credentialId},passenger.accessToken);
  assert.equal((await api('/api/me/hce-key',body,other.accessToken)).status,403);
  assert.equal((await api('/api/me/hce-key',body,passenger.accessToken)).status,200);
  assert.equal((await api('/api/pos/hce/challenges',{credentialId},passenger.accessToken)).status,403);
  await api('/api/local-fare',{amountCents:150},driver.accessToken);
  const challenge=await api('/api/pos/hce/challenges',{credentialId},driver.accessToken);assert.equal(challenge.status,201);
  const signature=sign('sha256',hceMessage(credentialId,Buffer.from(challenge.data.nonce,'hex')),{key:keys.privateKey,dsaEncoding:'ieee-p1363'}).toString('hex');
  const proof=await api('/api/pos/hce/verify',{challengeId:challenge.data.id,signature},driver.accessToken);
  assert.equal(proof.status,200);assert.equal(proof.data.authenticated,true);assert.equal(proof.data.paymentEnabled,false);
  assert.equal((await api('/api/me/dashboard',null,passenger.accessToken)).data.account.balanceCents,4250);
 }finally{await service.close();}
});

test('Acceso normal: roles, cuentas separadas, ledger y pago idempotente',async()=>{
 const {service,api,enroll}=await setup();
 try{
  const config=(await api('/api/client-config')).data;assert.equal(config.authenticationRequired,true);assert.equal(config.hcePaymentEnabled,false);
  assert.equal((await api('/api/local-state')).status,401);
  assert.equal((await api('/api/local-pay',{requestId:'anonymous-test'})).status,401);
  const saulo=await enroll('saulo@sire.pe','mobile'),ana=await enroll('ana@sire.pe','mobile'),driver=await enroll('chofer@sire.pe','pos');
  assert.equal((await api('/api/pos/reader')).status,401);
  assert.equal((await api('/api/pos/reader',null,saulo.accessToken)).status,403);
  const reader=await api('/api/pos/reader',null,driver.accessToken);
  assert.equal(reader.status,200);assert.equal(reader.data.configured,false);assert.equal(reader.data.paymentEnabled,false);
  assert.equal((await api('/api/pos/reader/rearm',{},driver.accessToken)).status,409);
  assert.equal((await api('/api/local-passengers',null,saulo.accessToken)).status,403);
  const initial=await api('/api/me/dashboard',null,saulo.accessToken);assert.equal(initial.data.account.id,'saulo-demo');assert.equal(initial.data.reconciliation.consistent,true);
  assert.equal((await api('/api/local-fare',{amountCents:200},saulo.accessToken)).status,403);
  const fare=(await api('/api/local-fare',{amountCents:200},driver.accessToken)).data.selected;
  const payload={requestId:'secure-payment-0001',selectionId:fare.id,passengerId:'regular-demo',amountCents:1,profile:'regular'};
  const paid=await api('/api/me/pay',payload,saulo.accessToken);assert.equal(paid.status,200);assert.equal(paid.data.passengerId,'saulo-demo');assert.equal(paid.data.amountCents,100);
  assert.deepEqual((await api('/api/me/pay',payload,saulo.accessToken)).data,paid.data);
  assert.equal((await api('/api/me/dashboard',null,ana.accessToken)).data.account.balanceCents,1000);
  assert.equal((await api('/api/me/dashboard',null,saulo.accessToken)).data.account.balanceCents,4150);
  const recharge={requestId:'secure-recharge-001',amountCents:500,passengerId:'regular-demo',paymentMethod:'plin'};
  const recharged=await api('/api/me/recharges',recharge,saulo.accessToken);
  assert.equal(recharged.data.balanceCents,4650);assert.equal(recharged.data.paymentMethod,'plin');
  await api('/api/me/recharges',recharge,saulo.accessToken);
  const view=(await api('/api/me/dashboard',null,saulo.accessToken)).data;assert.equal(view.history.length,2);assert.equal(view.reconciliation.consistent,true);
  assert.equal(service.core.db.prepare("SELECT COUNT(*) n FROM wallet_ledger WHERE passenger_id='saulo-demo'").get().n,3);
 }finally{await service.close();}
});

test('Vinculación de laboratorio: código de un solo uso, propiedad y bloqueo',async()=>{
 const {service,api,enroll}=await setup();
 try{
  const saulo=await enroll('saulo@sire.pe','mobile'),ana=await enroll('ana@sire.pe','mobile'),driver=await enroll('chofer@sire.pe','pos');
  assert.equal((await api('/api/pos/card-enrollments',{uid:'7D364206'},saulo.accessToken)).status,403);
  const enrollment=await api('/api/pos/card-enrollments',{uid:'7D 36 42 06'},driver.accessToken);assert.equal(enrollment.status,201);
  assert.equal((await api('/api/me/cards/claim',{code:enrollment.data.code,expectedUid:'7D364207'},saulo.accessToken)).status,409);
  const claimed=await api('/api/me/cards/claim',{code:enrollment.data.code,expectedUid:'7D364206'},saulo.accessToken);assert.equal(claimed.data.physicalCards[0].uid,'7D364206');
  assert.equal((await api('/api/me/cards/claim',{code:enrollment.data.code},ana.accessToken)).status,409);
  const credentialId='AND-479ED7934DF0F922';
  assert.equal((await api('/api/me/virtual-credentials',{credentialId},saulo.accessToken)).status,200);
  assert.equal((await api('/api/me/virtual-credentials',{credentialId},ana.accessToken)).status,409);
  assert.equal((await api('/api/pos/resolve',{type:'physical',identifier:'7D364206'},driver.accessToken)).data.account.id,'saulo-demo');
  assert.equal((await api('/api/pos/pay',{type:'virtual',identifier:credentialId,authorize:true},driver.accessToken)).status,409);
  assert.equal((await api('/api/me/credentials',{type:'physical',identifier:'7D364206',status:'blocked'},ana.accessToken,'PATCH')).status,404);
  await api('/api/me/credentials',{type:'physical',identifier:'7D364206',status:'blocked'},saulo.accessToken,'PATCH');
  assert.equal((await api('/api/pos/resolve',{type:'physical',identifier:'7D364206'},driver.accessToken)).status,403);
  await api('/api/me/credentials',{type:'physical',identifier:'7D364206',status:'active'},saulo.accessToken,'PATCH');
  assert.equal((await api('/api/me/credentials',{type:'physical',identifier:'7D364206'},ana.accessToken,'DELETE')).status,404);
  assert.equal((await api('/api/me/credentials',{type:'physical',identifier:'7D364206'},saulo.accessToken,'DELETE')).status,200);
  assert.equal((await api('/api/pos/resolve',{type:'physical',identifier:'7D364206'},driver.accessToken)).status,404);
 }finally{await service.close();}
});

test('Registro atómico, beneficio sujeto a aprobación y PIN persistente en SQLite',async()=>{
 const first=await setup();let device;
 try{
  const registration=await first.api('/api/auth/register',{name:'Lucía',email:'lucia.final@sire.pe',password:'PruebaFinal2026!',document:'12345678',requestedProfile:'universitario',role:'atu'});
  assert.equal(registration.status,201);assert.equal(registration.data.user.role,'passenger');
  assert.equal(registration.data.user.document,undefined);
  const login=await first.api('/api/auth/login',{email:'12345678',password:'PruebaFinal2026!',client:'mobile'});
  assert.equal(login.status,200);
  device=(await first.api('/api/auth/setup-pin',{enrollmentToken:login.data.enrollmentToken,pin:'135790'})).data;
  assert.equal((await first.api('/api/me/security/pin',{deviceToken:device.deviceToken,currentPin:'135790',newPin:'246810'},device.accessToken)).status,200);
  assert.equal((await first.api('/api/me/security/password',{currentPassword:'PruebaFinal2026!',newPassword:'NuevaClaveSegura2026!'},device.accessToken)).status,200);
  assert.equal((await first.api('/api/auth/login',{email:'12345678',password:'NuevaClaveSegura2026!',client:'mobile'})).status,200);
  assert.equal((await first.api('/api/auth/register',{name:'Otra pasajera',email:'otra-dni@sire.pe',password:'PruebaFinal2026!',document:'12345678'})).status,409);
  assert.equal((await first.api('/api/auth/register',{name:'DNI inválido',email:'dni-invalido@sire.pe',password:'PruebaFinal2026!',document:'1234'})).status,400);
  const dashboard=(await first.api('/api/me/dashboard',null,device.accessToken)).data;assert.equal(dashboard.account.profile,'regular');assert.equal(dashboard.account.requestedProfile,'universitario');
  assert.equal((await first.api('/api/auth/register',{name:'Otra',email:'lucia.final@sire.pe',password:'PruebaFinal2026!'})).status,409);
  const atu=await first.enroll('atu@sire.pe','admin');
  assert.equal((await first.api(`/api/accounts/${dashboard.account.id}/profile`,{profile:'universitario',reason:'Validación de laboratorio'},atu.accessToken,'PATCH')).status,200);
 }finally{await first.service.close();}
 const next=await setup(first.directory);
 try{
  const unlocked=await next.api('/api/auth/unlock',{deviceToken:device.deviceToken,pin:'246810',client:'mobile'});assert.equal(unlocked.status,200);
  const view=(await next.api('/api/me/dashboard',null,unlocked.data.accessToken)).data;assert.equal(view.account.profile,'universitario');assert.equal(view.reconciliation.consistent,true);
  assert.equal((await next.api('/api/me/dashboard',null,device.accessToken)).status,401);
 }finally{await next.service.close();}
});

test('ATU configura beneficios y tramos; inspector registra resultado y no modifica saldo',async()=>{
 const {service,api,enroll}=await setup();
 try{
  const atu=await enroll('atu@sire.pe','admin'),inspector=await enroll('inspector@sire.pe','admin'),driver=await enroll('chofer@sire.pe','pos'),ana=await enroll('ana@sire.pe','mobile');
  const settings={baseFares:[100,175,250],profiles:[{name:'universitario',discount_bps:2500}],distance:{shortStops:4,shortCents:175,longCents:250},transfer:{active:true,windowSeconds:3600,discountBps:5000,requireDifferentRoute:true}};
  assert.equal((await api('/api/fare-policy',settings,inspector.accessToken,'PATCH')).status,403);
  assert.equal((await api('/api/fare-policy',settings,atu.accessToken,'PATCH')).status,200);
  assert.deepEqual((await api('/api/local-state',null,driver.accessToken)).data.fares,[100,175,250]);
  const fare=(await api('/api/pos/distance-fare',{stopCount:4},driver.accessToken)).data.selected;
  assert.equal(fare.amountCents,175);
  const paid=(await api('/api/me/pay',{requestId:'inspector-payment-001',selectionId:fare.id},ana.accessToken)).data;
  assert.equal(paid.amountCents,175);assert.equal(paid.authorizedStops,4);
  const valid=await api('/api/inspections',{paymentId:paid.id,stopCount:4,observations:'Verificado en laboratorio'},inspector.accessToken);
  assert.equal(valid.status,201);assert.equal(valid.data.outcome,'VALID');
  assert.equal((await api('/api/inspections',{paymentId:paid.id,stopCount:5},inspector.accessToken)).data.reason,'SEGMENT_EXCEEDED');
  assert.equal((await api('/api/inspections',{paymentId:'missing'},inspector.accessToken)).data.reason,'PAYMENT_NOT_FOUND');
  assert.equal((await api('/api/me/recharges',{requestId:'invalid-role-001',amountCents:500},inspector.accessToken)).status,403);
  assert.equal((await api('/api/accounts/regular-demo/reconciliation',null,atu.accessToken)).data.consistent,true);
 }finally{await service.close();}
});
