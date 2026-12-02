import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createPublicKey,generateKeyPairSync,sign,verify} from 'node:crypto';
import {mkdtempSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createLANServer} from '../server.js';
import {hceMessage,hceReceiptMessage} from '../src/hce-security.js';

class PaymentPort extends EventEmitter {
 static instance;
 constructor(options){super();this.options=options;this.commands=[];PaymentPort.instance=this;}
 open(callback){this.isOpen=true;callback();}
 write(value,callback){this.commands.push(value);if(value.startsWith('a'))queueMicrotask(()=>this.emit('data',Buffer.from(`AUTH_READY|${value.slice(1).trim()}\n`)));callback();}
 drain(callback){callback();}
 close(callback){this.isOpen=false;this.emit('close');callback();}
}

test('El pago HCE requiere modo autenticado y puerto serie configurado',()=>{
 assert.throws(()=>createLANServer({demoAccess:true,serialPort:'COM_TEST',enableHcePayments:true}),/autenticación obligatoria/);
 assert.throws(()=>createLANServer({demoAccess:false,serialPort:'',enableHcePayments:true}),/SIRE_SERIAL_PORT/);
});

test('HCE autenticado: descuenta una vez si alcanza el saldo y rechaza sin descontar si no alcanza',async()=>{
 const service=createLANServer({directory:mkdtempSync(path.join(os.tmpdir(),'sire-hce-pay-')),demoAccess:false,
  serialPort:'COM_TEST',enableHcePayments:true,openReaderPort:PaymentPort});
 const listener=await service.start(0),base=`http://127.0.0.1:${listener.address().port}`,port=PaymentPort.instance;
 const api=async(url,body,token)=>{const response=await fetch(base+url,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:`Bearer ${token}`}:{})},body:body?JSON.stringify(body):undefined});return{status:response.status,data:await response.json()};};
 const enroll=async(email,client)=>{const login=await api('/api/auth/login',{email,password:'SireDemo2026!',client});assert.equal(login.status,200);const session=await api('/api/auth/setup-pin',{enrollmentToken:login.data.enrollmentToken,pin:'246810'});assert.equal(session.status,200);return session.data;};
 let driver;
 const registerEmptyPassenger=async()=>{
  const email='hce-empty@sire.pe',password='PruebaHce2026!';
  const registered=await api('/api/auth/register',{name:'Sin saldo',email,password,requestedProfile:'regular'});assert.equal(registered.status,201);
  const login=await api('/api/auth/login',{email,password,client:'mobile'});assert.equal(login.status,200);
  const session=await api('/api/auth/setup-pin',{enrollmentToken:login.data.enrollmentToken,pin:'135790'});assert.equal(session.status,200);return{...session.data,passengerId:registered.data.user.passengerId};
 };
 const tap=async(credentialId,privateKey)=>{
  const started=await api('/api/pos/reader/authenticate',{credentialId},driver.accessToken);assert.equal(started.status,200);
  const command=port.commands.filter(value=>value.startsWith('a')).at(-1),nonce=command.slice(1).trim();
  const signature=sign('sha256',hceMessage(credentialId,Buffer.from(nonce,'hex')),{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('hex').toUpperCase();
  port.emit('data',Buffer.from(`HCE_RECEIPT_READY|${nonce}\n`));
  port.emit('data',Buffer.from(`HCE_PROOF|${nonce}|${credentialId}|${signature}\n`));
  await new Promise(setImmediate);
  return service.reader.state().authentication;
 };
 try{
  assert.equal((await api('/api/client-config')).data.hcePaymentEnabled,true);
  driver=await enroll('chofer@sire.pe','pos');
  const passenger=await enroll('saulo@sire.pe','mobile');
  const credential='AND-1111222233334444',keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  await api('/api/me/virtual-credentials',{credentialId:credential},passenger.accessToken);
  const registration=await api('/api/me/hce-key',{credentialId:credential,publicKey:keys.publicKey.export({format:'der',type:'spki'}).toString('base64')},passenger.accessToken);
  assert.equal(registration.status,200);
  const before=(await api('/api/me/dashboard',null,passenger.accessToken)).data.account.balanceCents;
  await api('/api/local-fare',{amountCents:150},driver.accessToken);
  const approved=await tap(credential,keys.privateKey);
  assert.equal(approved.payment.status,'APPROVED');
  assert.equal(approved.payment.balanceCents,before-approved.payment.amountCents);
  assert.equal(service.reader.state().indicator,'approved');assert.ok(port.commands.includes('+'));
  const balance=approved.payment.balanceCents;
  const duplicate=port.commands.filter(value=>value.startsWith('a')).at(-1),nonce=duplicate.slice(1).trim();
  const receipt=Buffer.from(port.commands.find(value=>value.startsWith('v')).slice(1).trim(),'hex');
  assert.equal(receipt.length,72);
  assert.equal(receipt.readUInt32BE(),approved.payment.amountCents);
  assert.equal(receipt.readUInt32BE(4),approved.payment.balanceCents);
  const receiptKey=createPublicKey({key:Buffer.from(registration.data.receiptPublicKey,'base64'),format:'der',type:'spki'});
  const amounts=receipt.subarray(0,8),signed={key:receiptKey,dsaEncoding:'ieee-p1363'};
  assert.ok(verify('sha256',hceReceiptMessage(credential,Buffer.from(nonce,'hex'),amounts),signed,receipt.subarray(8)));
  assert.equal(verify('sha256',hceReceiptMessage(credential,Buffer.alloc(16),amounts),signed,receipt.subarray(8)),false);
  const signature=sign('sha256',hceMessage(credential,Buffer.from(nonce,'hex')),{key:keys.privateKey,dsaEncoding:'ieee-p1363'}).toString('hex').toUpperCase();
  port.emit('data',Buffer.from(`HCE_PROOF|${nonce}|${credential}|${signature}\n`));
  assert.equal(service.core.db.prepare("SELECT balance_cents FROM passengers WHERE id='saulo-demo'").get().balance_cents,balance);

  const empty=await registerEmptyPassenger(),emptyCredential='AND-2222333344445555',emptyKeys=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  await api('/api/me/virtual-credentials',{credentialId:emptyCredential},empty.accessToken);
  await api('/api/me/hce-key',{credentialId:emptyCredential,publicKey:emptyKeys.publicKey.export({format:'der',type:'spki'}).toString('base64')},empty.accessToken);
  await api('/api/local-fare',{amountCents:100},driver.accessToken);
  const declined=await tap(emptyCredential,emptyKeys.privateKey);
  assert.equal(declined.payment.status,'DECLINED');
  assert.equal(declined.payment.code,'INSUFFICIENT_BALANCE');
  assert.equal(service.core.db.prepare("SELECT balance_cents FROM passengers WHERE id=?").get(empty.passengerId).balance_cents,0);
  assert.equal(service.reader.state().indicator,'declined');assert.ok(port.commands.includes('-'));
  assert.equal(port.commands.filter(value=>value.startsWith('v')).length,1);
 }finally{await service.close();}
});
