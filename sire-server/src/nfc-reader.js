import {randomUUID} from 'node:crypto';

// Processes signed HCE proofs; payment callbacks run only when explicitly enabled.
export function createNfcReader({path='',now=Date.now,openPort,paymentEnabled=false,autoDiscover=false}={}) {
 let port=null,buffer='',proofAt=null,event=null,error=null,connected=false,closed=false,indicator='idle';
 let commandAt=null,acknowledgedAt=null,hardwareWarning=null,readingHint=null;
 const session=randomUUID();let sequence=0;
 let pending=null,ready=null,authentication=null;
 let opening=null,retry,activePath=null;
 const write=value=>new Promise((resolve,reject)=>port.write(value,e=>e?reject(e):port.drain(e=>e?reject(e):resolve())));
 function line(value){
  if(/^Rearmado\b/i.test(value))acknowledgedAt=now();
  if(value==='CARD_READ_RETRY')readingHint='Detecté una tarjeta, pero la lectura quedó incompleta. Acerca una sola tarjeta, plana y centrada.';
  if(value==='PHONE_READ_RETRY')readingHint='Detecté el celular, pero SiRE no respondió por NFC. Desbloquéalo, activa NFC y vuelve a acercarlo.';
  if(/Firmware Version:\s*0x(?:00|FF)\b|communication failure/i.test(value))hardwareWarning='El Arduino responde, pero no detecta el RC522. Revisa la alimentación de 3.3 V y los cables del lector con el USB desconectado.';
  if(pending&&value===`AUTH_READY|${pending.nonce}`&&ready){const accept=ready;ready=null;accept();return;}
 if(pending&&value===`HCE_RECEIPT_READY|${pending.nonce}`){pending.returnReceipt=true;return;}
  const proof=/^HCE_PROOF\|([A-F0-9]{32})\|(AND-[A-F0-9]{16})\|([A-F0-9]{128})$/.exec(value);
  if(proof&&pending){
   const current=pending;pending=null;
   try{
    if(proof[1]!==current.nonce||proof[2]!==current.credentialId)throw new Error('Firma recibida para otra credencial o reto');
    const {receipt,...result}=current.confirm(proof[3]);
    authentication=result;error=null;
    if(authentication.payment?.status==='APPROVED'||authentication.payment?.status==='DECLINED'){
     const approved=authentication.payment.status==='APPROVED';
     (async()=>{
      try{
       if(approved&&current.returnReceipt&&receipt)await write(`v${receipt()}\n`);
      }catch(e){error=`Cobro guardado, pero falló el envío del saldo al celular: ${e.message}`;}
      await signalPayment(approved);
     })().catch(e=>{indicator='error';error=`Pago ${approved?'aprobado':'rechazado'}, pero falló el LED del Arduino: ${e.message}`;});
    }
   }catch(e){authentication={authenticated:false,error:e.message};error=e.message;}
   return;
  }
  if(value.startsWith('HCE_AUTH_ERROR')){pending=null;authentication={authenticated:false,error:'No llegó la firma completa del teléfono'};}
 const card=/^CARD_UID\|([A-F0-9]{8}|[A-F0-9]{14}|[A-F0-9]{20})$/.exec(value);
  if(card){
   event={id:`${session}:${++sequence}`,type:'physical',identifier:card[1],receivedAt:new Date(now()).toISOString(),transport:'MIFARE_UID_LAB',authenticated:false};
   readingHint=null;proofAt=null;return;
  }
  const sak=/^CARD_SAK\|([A-F0-9]{2})$/.exec(value);
  if(sak&&event?.type==='physical'&&now()-Date.parse(event.receivedAt)<=1500){
   event={...event,sak:sak[1]};return;
  }
  if(value==='APDU 9000 RECIBIDO POR RADIO'){proofAt=now();return;}
  const match=/^HCE_CREDENTIAL\|(AND-[0-9A-F]{16})$/.exec(value);
  if(match&&proofAt!==null&&now()-proofAt<=2000){
   event={id:`${session}:${++sequence}`,type:'virtual',identifier:match[1],receivedAt:new Date(now()).toISOString(),transport:'ISO_DEP_SELECT_9000',authenticated:false};
   readingHint=null;proofAt=null;
  }
 }
 function consume(chunk){
  buffer+=chunk.toString('utf8');
  if(buffer.length>8192&&!buffer.includes('\n')){buffer='';proofAt=null;error='Trama serie demasiado larga';return;}
  let end;
  while((end=buffer.indexOf('\n'))>=0){const value=buffer.slice(0,end).trim();buffer=buffer.slice(end+1);if(value.length<=2048)line(value);else proofAt=null;}
 }
 const state=()=>({configured:!!path||!!activePath,connected,port:activePath||path||null,error,indicator,
  event:event?{...event,expired:now()-Date.parse(event.receivedAt)>15000}:null,
  authentication,diagnostics:{commandAt,acknowledgedAt,hardwareWarning,readingHint},pendingAuthentication:pending?{credentialId:pending.credentialId,expiresAt:pending.expiresAt}:null,paymentEnabled,mode:paymentEnabled?'AUTHENTICATED_HCE_PAYMENT':'READ_ONLY_DIAGNOSTIC'});
 function scheduleRetry(){
  if(!autoDiscover||closed||retry)return;
  retry=setTimeout(()=>{retry=null;void start();},2500);
  retry.unref();
 }
 async function connect(){
  try{
   const factory=openPort||((await import('serialport')).SerialPort);
   activePath=path;
   if(!activePath&&autoDiscover&&factory.list){
    const devices=(await factory.list()).filter(device=>/^(2341|2a03|1a86)$/i.test(device.vendorId||''));
    if(devices.length===1)activePath=devices[0].path;
    if(devices.length>1)error='Hay varios lectores USB candidatos. Selecciona el puerto del Arduino en Ajustes.';
   }
   if(!activePath||closed)return;
   const candidate=new factory({path:activePath,baudRate:115200,autoOpen:false,lock:true});
   port=candidate;
   candidate.on('data',consume);
   candidate.on('error',e=>{error=e.message;proofAt=null;});
   candidate.on('close',()=>{if(port!==candidate)return;port=null;connected=false;buffer='';proofAt=null;event=null;pending=null;authentication=null;commandAt=null;acknowledgedAt=null;scheduleRetry();});
   await new Promise((resolve,reject)=>candidate.open(e=>e?reject(e):resolve()));
   connected=true;error=null;indicator='idle';
  }catch(e){error=`No se pudo abrir el lector: ${e.message}`;connected=false;port=null;}
  finally{if(!connected)scheduleRetry();}
 }
 function start(){
  if(closed||connected||(!path&&!autoDiscover))return;
  opening??=connect().finally(()=>{opening=null;});
  return opening;
 }
 async function rearm(){
  if(!connected||!port?.isOpen)throw Object.assign(new Error('Lector serie desconectado'),{status:409});
  event=null;proofAt=null;pending=null;authentication=null;indicator='idle';
  commandAt=now();acknowledgedAt=null;readingHint=null;
  await new Promise((resolve,reject)=>port.write('r',e=>e?reject(e):port.drain(e=>e?reject(e):resolve())));
  return state();
 }
 async function signalPayment(approved){
  if(!connected||!port?.isOpen)throw Object.assign(new Error('Lector serie desconectado'),{status:409});
  await write(approved?'+':'-');
  indicator=approved?'approved':'declined';
  return state();
 }
 async function authenticate(challenge,confirm){
  if(!connected||!port?.isOpen)throw Object.assign(new Error('Lector serie desconectado'),{status:409});
  if(pending)throw Object.assign(new Error('Ya hay una autenticación en curso. Rearma para repetir.'),{status:409});
  if(!/^[A-F0-9]{32}$/.test(challenge.nonce))throw new Error('Reto inválido');
  authentication=null;event=null;pending={...challenge,confirm};
  let timer;
  try{
   const acknowledged=new Promise((resolve,reject)=>{ready=resolve;timer=setTimeout(()=>reject(new Error('Firmware sin soporte de autenticación o sin respuesta')),2000);});
   // Install rejection handling before writing to avoid an unhandled timed-out promise.
   const sending=write(`a${challenge.nonce}\n`);
   await Promise.all([sending,acknowledged]);
   clearTimeout(timer);ready=null;await write('r');return state();
  }catch(e){clearTimeout(timer);ready=null;pending=null;throw Object.assign(e,{status:409});}
 }
 async function close(){closed=true;clearTimeout(retry);await opening;connected=false;event=null;if(port?.isOpen)await new Promise(resolve=>port.close(resolve));}
 return{start,state,rearm,authenticate,signalPayment,close};
}
