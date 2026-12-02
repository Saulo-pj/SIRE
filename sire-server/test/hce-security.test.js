import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {createRequire} from 'node:module';
import {mkdtempSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHceSecurity,hceMessage} from '../src/hce-security.js';
const {createLocalPOS}=createRequire(import.meta.url)('../../sire-pos/desktop/local-server.cjs');

test('HCE: clave propia, reto por tarifa, firma, repetición, vencimiento y bloqueo',async()=>{
 const core=createLocalPOS({directory:mkdtempSync(path.join(os.tmpdir(),'sire-hce-')),env:{}});
 let clock=100000;const hce=createHceSecurity({core,now:()=>clock});
 const credential='AND-0123456789ABCDEF',actor='chofer@sire.pe';
 const keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),other=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 const spki=key=>key.export({type:'spki',format:'der'}).toString('base64');
 const signature=(challenge,key=keys.privateKey)=>sign('sha256',hceMessage(credential,Buffer.from(challenge.nonce,'hex')),{key,dsaEncoding:'ieee-p1363'}).toString('hex');
 try{
  core.accounts.linkVirtual('saulo-demo',credential);
  assert.throws(()=>hce.register('regular-demo',credential,spki(keys.publicKey)),{status:403});
  hce.register('saulo-demo',credential,spki(keys.publicKey));
  assert.throws(()=>hce.register('saulo-demo',credential,spki(other.publicKey)),{status:409});
  assert.throws(()=>hce.challenge(actor,credential),{status:409});
  core.selectFare(150);const challenge=hce.challenge(actor,credential),signed=signature(challenge);
  assert.throws(()=>hce.confirm('otro',challenge.id,signed),{status:404});
  assert.throws(()=>hce.confirm(actor,challenge.id,signature(challenge,other.privateKey)),{status:403});
  const proof=hce.confirm(actor,challenge.id,signed);assert.equal(proof.authenticated,true);assert.equal(proof.paymentEnabled,false);
  assert.deepEqual(hce.confirm(actor,challenge.id,signed),proof);
  const lastAttempt=hce.challenge(actor,credential);
  for(let i=0;i<2;i++)assert.throws(()=>hce.confirm(actor,lastAttempt.id,signature(lastAttempt,other.privateKey)),{status:403});
  const lastSignature=signature(lastAttempt),lastProof=hce.confirm(actor,lastAttempt.id,lastSignature);
  assert.deepEqual(hce.confirm(actor,lastAttempt.id,lastSignature),lastProof);
  const expired=hce.challenge(actor,credential);clock+=15000;assert.throws(()=>hce.confirm(actor,expired.id,signature(expired)),{status:409});
  const changed=hce.challenge(actor,credential);core.selectFare(200);assert.throws(()=>hce.confirm(actor,changed.id,signature(changed)),{status:409});
  const locked=hce.challenge(actor,credential);for(let i=0;i<3;i++)assert.throws(()=>hce.confirm(actor,locked.id,signature(locked,other.privateKey)),{status:403});
  assert.throws(()=>hce.confirm(actor,locked.id,signature(locked)),{status:409});
  const blocked=hce.challenge(actor,credential);core.accounts.setCredentialStatus('saulo-demo','virtual',credential,'blocked');
  assert.throws(()=>hce.confirm(actor,blocked.id,signature(blocked)),{status:403});
  assert.equal(core.db.prepare("SELECT balance_cents FROM passengers WHERE id='saulo-demo'").get().balance_cents,4250);
 }finally{await core.close();}
});

test('HCE: paymentEnabled refleja la configuración, pero la verificación no cobra por sí sola',async()=>{
 const core=createLocalPOS({directory:mkdtempSync(path.join(os.tmpdir(),'sire-hce-enabled-')),env:{}});
 const hce=createHceSecurity({core,paymentEnabled:true});
 const credential='AND-ABCDEF0123456789',actor='chofer@sire.pe';
 const keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 const spki=keys.publicKey.export({type:'spki',format:'der'}).toString('base64');
 try{
  core.accounts.linkVirtual('saulo-demo',credential);
  assert.equal(hce.register('saulo-demo',credential,spki).paymentEnabled,true);
  core.selectFare(100);const challenge=hce.challenge(actor,credential);
  assert.equal(challenge.paymentEnabled,true);
  const signature=sign('sha256',hceMessage(credential,Buffer.from(challenge.nonce,'hex')),{key:keys.privateKey,dsaEncoding:'ieee-p1363'}).toString('hex');
  const proof=hce.confirm(actor,challenge.id,signature);
  assert.equal(proof.paymentEnabled,true);
  assert.equal(core.db.prepare("SELECT balance_cents FROM passengers WHERE id='saulo-demo'").get().balance_cents,4250);
 }finally{await core.close();}
});
