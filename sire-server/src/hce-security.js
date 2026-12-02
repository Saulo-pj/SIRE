import {createPrivateKey,createPublicKey,generateKeyPairSync,randomBytes,randomUUID,sign,verify} from 'node:crypto';

const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
export const hceMessage=(credential,nonce)=>Buffer.concat([Buffer.from(`SIRE-HCE-V1|${credential}|`,'ascii'),nonce]);
export const hceReceiptMessage=(credential,nonce,amounts)=>Buffer.concat([Buffer.from(`SIRE-HCE-RECEIPT-V1|${credential}|`,'ascii'),nonce,amounts]);

export function createHceSecurity({core,now=Date.now,paymentEnabled=false}){
 const {db,accounts}=core;
 db.exec(`CREATE TABLE IF NOT EXISTS hce_public_keys(
  credential_id TEXT PRIMARY KEY REFERENCES virtual_credentials(id),spki TEXT NOT NULL,created_at TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS hce_challenges(
  id TEXT PRIMARY KEY,credential_id TEXT NOT NULL,actor TEXT NOT NULL,selection_id TEXT NOT NULL,
  nonce TEXT NOT NULL UNIQUE,expires_at INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,
  signature TEXT,proof_id TEXT,verified_at INTEGER);`);
 let receiptKey;
 function receiptKeys(){
  if(receiptKey)return receiptKey;
  db.exec('CREATE TABLE IF NOT EXISTS hce_receipt_key(id INTEGER PRIMARY KEY CHECK(id=1),private_key TEXT NOT NULL)');
  let row=db.prepare('SELECT private_key FROM hce_receipt_key WHERE id=1').get();
  if(!row){
   const {privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
   db.prepare('INSERT OR IGNORE INTO hce_receipt_key VALUES(1,?)').run(privateKey.export({type:'pkcs8',format:'pem'}));
   row=db.prepare('SELECT private_key FROM hce_receipt_key WHERE id=1').get();
  }
  const privateKey=createPrivateKey(row.private_key);
  receiptKey={privateKey,publicKey:createPublicKey(privateKey).export({type:'spki',format:'der'}).toString('base64')};
  return receiptKey;
 }
 function paymentReceipt(challenge,payment){
  if(payment.status!=='APPROVED')return null;
  const amounts=Buffer.alloc(8);
  amounts.writeUInt32BE(payment.amountCents);
  amounts.writeUInt32BE(payment.balanceCents,4);
  const message=hceReceiptMessage(challenge.credentialId,Buffer.from(challenge.nonce,'hex'),amounts);
  const signature=sign('sha256',message,{key:receiptKeys().privateKey,dsaEncoding:'ieee-p1363'});
  return Buffer.concat([amounts,signature]).toString('hex').toUpperCase();
 }
 function register(passengerId,credentialId,spki){
  const account=accounts.resolveCredential('virtual',credentialId);
  if(account.id!==passengerId)fail('La credencial pertenece a otra cuenta.',403);
  if(typeof spki!=='string'||spki.length>256||!/^[A-Za-z0-9+/]+={0,2}$/.test(spki))fail('Clave pública inválida.');
  let key;
  try{key=createPublicKey({key:Buffer.from(spki,'base64'),format:'der',type:'spki'});}catch{fail('Clave pública inválida.');}
  if(key.asymmetricKeyType!=='ec'||key.asymmetricKeyDetails?.namedCurve!=='prime256v1')fail('Se requiere ECDSA P-256.');
  const canonical=key.export({format:'der',type:'spki'}).toString('base64');
  const existing=db.prepare('SELECT spki FROM hce_public_keys WHERE credential_id=?').get(credentialId);
  if(existing&&existing.spki!==canonical)fail('La credencial ya tiene otra clave. Requiere recuperación de cuenta.',409);
  accounts.transaction(()=>{
   db.prepare('INSERT OR IGNORE INTO hce_public_keys VALUES(?,?,?)').run(credentialId,canonical,new Date(now()).toISOString());
   accounts.audit(passengerId,'HCE_PUBLIC_KEY_REGISTERED',credentialId,{algorithm:'ECDSA_P256_SHA256'});
  });
  return{credentialId,algorithm:'ECDSA_P256_SHA256',paymentEnabled,...(paymentEnabled?{receiptPublicKey:receiptKeys().publicKey}:{})};
 }
 function challenge(actor,credentialId){
  accounts.resolveCredential('virtual',credentialId);
  if(!db.prepare('SELECT 1 FROM hce_public_keys WHERE credential_id=?').get(credentialId))fail('Vincula primero la clave de este Android.',409);
  const selected=core.state().selected;if(!selected)fail('Selecciona una tarifa antes de autenticar.',409);
  db.prepare('DELETE FROM hce_challenges WHERE expires_at<?').run(now()-86400000);
  db.prepare('UPDATE hce_challenges SET expires_at=0 WHERE actor=? AND verified_at IS NULL').run(actor);
  const id=randomUUID(),nonce=randomBytes(16).toString('hex').toUpperCase(),expiresAt=now()+15000;
  db.prepare('INSERT INTO hce_challenges(id,credential_id,actor,selection_id,nonce,expires_at) VALUES(?,?,?,?,?,?)').run(id,credentialId,actor,selected.id,nonce,expiresAt);
  return{id,credentialId,nonce,selectionId:selected.id,expiresAt:new Date(expiresAt).toISOString(),algorithm:'ECDSA_P256_SHA256',signatureFormat:'IEEE_P1363',paymentEnabled};
 }
 function confirm(actor,id,signature){
  const c=db.prepare('SELECT * FROM hce_challenges WHERE id=?').get(id);
  if(!c||c.actor!==actor)fail('Reto no encontrado.',404);
  if(c.expires_at<=now()||(c.attempts>=3&&c.verified_at===null))fail('Reto vencido o bloqueado. Retira el teléfono y repite.',409);
  accounts.resolveCredential('virtual',c.credential_id);
  if(core.state().selected?.id!==c.selection_id)fail('La tarifa cambió. Repite la autenticación.',409);
  if(typeof signature!=='string'||!/^[A-Fa-f0-9]{128}$/.test(signature))fail('Firma inválida.');
  const normalized=signature.toUpperCase();
  if(c.verified_at!==null){if(c.signature!==normalized)fail('Reto ya utilizado.',409);return{proofId:c.proof_id,credentialId:c.credential_id,authenticated:true,paymentEnabled};}
  const stored=db.prepare('SELECT spki FROM hce_public_keys WHERE credential_id=?').get(c.credential_id);
  const key=createPublicKey({key:Buffer.from(stored.spki,'base64'),format:'der',type:'spki'});
  db.prepare('UPDATE hce_challenges SET attempts=attempts+1 WHERE id=?').run(id);
  if(!verify('sha256',hceMessage(c.credential_id,Buffer.from(c.nonce,'hex')),{key,dsaEncoding:'ieee-p1363'},Buffer.from(normalized,'hex')))fail('Firma NFC no válida.',403);
  const proofId=randomUUID();
  accounts.transaction(()=>{
   db.prepare('UPDATE hce_challenges SET signature=?,proof_id=?,verified_at=? WHERE id=?').run(normalized,proofId,now(),id);
   accounts.audit(actor,'HCE_CHALLENGE_VERIFIED',c.credential_id,{proofId,selectionId:c.selection_id});
  });
  return{proofId,credentialId:c.credential_id,authenticated:true,paymentEnabled};
 }
 return{register,challenge,confirm,paymentReceipt};
}
