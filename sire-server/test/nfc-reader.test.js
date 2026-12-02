import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createNfcReader} from '../src/nfc-reader.js';

class Port extends EventEmitter {
 static instance;
 constructor(options){super();this.options=options;Port.instance=this;this.commands=[];}
 open(cb){this.isOpen=true;cb();}
 write(value,cb){this.commands.push(value);cb();}
 drain(cb){cb();}
 close(cb){this.isOpen=false;this.emit('close');cb();}
}
test('Lector: requiere prueba APDU, maneja fragmentos, vence y no autoriza cobros',async()=>{
 let clock=10000;const reader=createNfcReader({path:'COM_TEST',now:()=>clock,openPort:Port});
 await reader.start();const port=Port.instance;
 assert.equal(port.options.lock,true);
 port.emit('data',Buffer.from('HCE_CREDENTIAL|AND-5BC5992991FE1885\n'));
 assert.equal(reader.state().event,null);
 port.emit('data',Buffer.from('APDU 9000 RECIBIDO POR RADIO\r\nHCE_CRED'));
 port.emit('data',Buffer.from('ENTIAL|AND-5BC5992991FE1885\r\n'));
 const event=reader.state().event;
 assert.equal(event.identifier,'AND-5BC5992991FE1885');assert.equal(event.authenticated,false);
 assert.equal(reader.state().paymentEnabled,false);assert.equal(event.expired,false);
 clock+=15001;assert.equal(reader.state().event.expired,true);
 await reader.rearm();assert.deepEqual(port.commands,['r']);assert.equal(reader.state().event,null);
 port.emit('data',Buffer.from('APDU 9000 RECIBIDO POR RADIO\n'));clock+=2001;
 port.emit('data',Buffer.from('HCE_CREDENTIAL|AND-5BC5992991FE1885\n'));assert.equal(reader.state().event,null);
 await reader.close();assert.equal(reader.state().connected,false);
 await assert.rejects(reader.rearm(),{status:409});
});
test('Lector: no intenta abrir un puerto sin configuración y comunica fallo de apertura',async()=>{
 const disabled=createNfcReader();await disabled.start();assert.equal(disabled.state().configured,false);
 class Broken extends Port{open(cb){cb(new Error('ocupado'));}}
 const reader=createNfcReader({path:'COM_TEST',openPort:Broken});await reader.start();
 assert.equal(reader.state().connected,false);assert.match(reader.state().error,/ocupado/);await reader.close();
});
test('Lector físico: publica UID de cuatro bytes y confirma el resultado del pago al Arduino',async()=>{
 const reader=createNfcReader({path:'COM_TEST',paymentEnabled:true,openPort:Port});await reader.start();const port=Port.instance;
 try{
  port.emit('data',Buffer.from('CARD_UID|7D364206\n'));
  assert.equal(reader.state().event.type,'physical');assert.equal(reader.state().event.identifier,'7D364206');
  port.emit('data',Buffer.from('CARD_SAK|08\n'));
  assert.equal(reader.state().event.sak,'08');
  await reader.signalPayment(true);assert.equal(reader.state().indicator,'approved');assert.ok(port.commands.includes('+'));
  await reader.signalPayment(false);assert.equal(reader.state().indicator,'declined');assert.ok(port.commands.includes('-'));
 }finally{await reader.close();}
});
test('Lector autenticado: confirma nonce del firmware y verifica solo la firma esperada',async()=>{
 class AuthPort extends Port{write(value,cb){super.write(value,cb);if(value.startsWith('a'))queueMicrotask(()=>this.emit('data',Buffer.from(`AUTH_READY|${value.slice(1).trim()}\n`)));}}
 const reader=createNfcReader({path:'COM_TEST',openPort:AuthPort});await reader.start();const port=Port.instance;
 const challenge={nonce:'01'.repeat(16),credentialId:'AND-0123456789ABCDEF'};let received=null;
 try{
  await reader.authenticate(challenge,signature=>{received=signature;return{authenticated:true,proofId:'proof-1',paymentEnabled:false};});
  assert.deepEqual(port.commands,[`a${challenge.nonce}\n`,'r']);
  const signature='AB'.repeat(64);
  port.emit('data',Buffer.from(`HCE_PROOF|${challenge.nonce}|${challenge.credentialId}|${signature}\n`));
  assert.equal(received,signature);assert.equal(reader.state().authentication.authenticated,true);assert.equal(reader.state().paymentEnabled,false);
  await reader.rearm();assert.equal(reader.state().authentication,null);
  await reader.authenticate(challenge,()=>{throw new Error('No debe verificar otro identificador');});
  port.emit('data',Buffer.from(`HCE_PROOF|${challenge.nonce}|AND-FFFFFFFFFFFFFFFF|${signature}\n`));
  assert.equal(reader.state().authentication.authenticated,false);
 }finally{await reader.close();}
});
test('Lector autenticado: solo comunica el resultado de pago al Arduino',async()=>{
 class AuthPort extends Port{write(value,cb){super.write(value,cb);if(value.startsWith('a'))queueMicrotask(()=>this.emit('data',Buffer.from(`AUTH_READY|${value.slice(1).trim()}\n`)));}}
 const reader=createNfcReader({path:'COM_TEST',openPort:AuthPort,paymentEnabled:true});await reader.start();const port=Port.instance;
 const challenge={nonce:'02'.repeat(16),credentialId:'AND-0123456789ABCDEF'};
 try{
  await reader.authenticate(challenge,()=>({authenticated:true,payment:{status:'APPROVED'}}));
  port.emit('data',Buffer.from(`HCE_PROOF|${challenge.nonce}|${challenge.credentialId}|${'AB'.repeat(64)}\n`));
  await new Promise(setImmediate);
  assert.equal(reader.state().indicator,'approved');assert.ok(port.commands.includes('+'));
  await reader.rearm();
  await reader.authenticate(challenge,()=>({authenticated:true,payment:{status:'DECLINED'}}));
  port.emit('data',Buffer.from(`HCE_PROOF|${challenge.nonce}|${challenge.credentialId}|${'CD'.repeat(64)}\n`));
  await new Promise(setImmediate);
  assert.equal(reader.state().indicator,'declined');assert.ok(port.commands.includes('-'));
 }finally{await reader.close();}
});
