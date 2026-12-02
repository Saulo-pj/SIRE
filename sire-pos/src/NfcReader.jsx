import {useEffect,useRef,useState} from 'react';
import {request} from '../../shared/web/session.js';

export default function NfcReader({onPayment,onState}){
 const [reader,setReader]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[cardPayment,setCardPayment]=useState(null);
 const processedEvent=useRef(null),paymentHandler=useRef(onPayment),stateHandler=useRef(onState);
 useEffect(()=>{paymentHandler.current=onPayment;},[onPayment]);
 useEffect(()=>{stateHandler.current=onState;},[onState]);
 useEffect(()=>{let active=true;const load=()=>request('/pos/reader').then(s=>{if(active){setReader(s);stateHandler.current?.(s);}}).catch(e=>{if(active)setError(e.message);});load();const timer=setInterval(load,1500);return()=>{active=false;clearInterval(timer);};},[]);
 useEffect(()=>{
  const event=reader?.event;
  if(!reader?.paymentEnabled||event?.type!=='physical'||event.expired||processedEvent.current===event.id)return;
  processedEvent.current=event.id;setCardPayment(null);setError('');
  request('/pos/reader/card-payment',{eventId:event.id}).then(payment=>{setCardPayment(payment);setError('');paymentHandler.current?.(payment);}).catch(e=>{setError(e.message);paymentHandler.current?.({status:e.status===402||e.code==='INSUFFICIENT_BALANCE'?'DECLINED':'ERROR',message:e.message,code:e.code});});
 },[reader?.event?.id,reader?.event?.expired,reader?.paymentEnabled]);
 async function rearm(){setBusy(true);try{setReader(await request('/pos/reader/rearm',{}));setError('');}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function authenticate(){setBusy(true);try{const result=await request('/pos/reader/authenticate',{credentialId:reader.event.identifier});setReader(result);setError('');const payment=result.authentication?.payment;if(payment)paymentHandler.current?.(payment);}catch(e){setError(e.message);}finally{setBusy(false);}}
 const physical=reader?.event?.type==='physical';
 const identifier=reader?.event?.identifier||'',maskedIdentifier=identifier.length>6?`${identifier.slice(0,3)}•••${identifier.slice(-3)}`:identifier;
 return <section className="surface reader-panel" aria-live="polite"><div className="section-title"><div><small>LECTOR FÍSICO / RC522</small><h2>{reader?.connected?'Listo para leer tarjetas':'Lector desconectado'}</h2></div><span className={'pill '+(reader?.connected?'good':'warn')}>{reader?.port||'Sin puerto configurado'}</span></div>
 <p>{reader?.paymentEnabled?'El servidor autoriza cada operación; la lectura del UID por sí sola no prueba autenticidad.':'Modo de lectura: no se descuenta saldo.'}</p>
 {(error||reader?.error)&&<p role="alert">{error||reader.error}</p>}
 {reader?.event?<div><strong>{reader.event.expired?'Última lectura vencida':physical?'Tarjeta detectada':'Respuesta del teléfono recibida'}</strong><p><code>{maskedIdentifier}</code> · {new Date(reader.event.receivedAt).toLocaleTimeString('es-PE',{timeZone:'America/Lima'})}</p><p>{physical?(reader.event.expired?'Prepara una nueva lectura y acerca la tarjeta.':reader.paymentEnabled?'Validando la tarjeta vinculada con el servidor.':'Lectura recibida; no se descuenta saldo.'):(reader.event.expired?'Prepara una nueva lectura y acerca el teléfono.':'El servidor recibió la respuesta. Pulsa autenticar para verificar.')}</p></div>:<p className="muted">Prepara la lectura y acerca una tarjeta o el teléfono desbloqueado.</p>}
 {cardPayment&&<p role="status">{cardPayment.status==='APPROVED'?`Pago con tarjeta aprobado: S/ ${(cardPayment.amountCents/100).toFixed(2)}. Saldo S/ ${(cardPayment.balanceCents/100).toFixed(2)}.${cardPayment.indicatorError?` ${cardPayment.indicatorError}`:''}`:`Pago rechazado: ${cardPayment.message}. Saldo S/ ${(cardPayment.balanceCents/100).toFixed(2)}.${cardPayment.indicatorError?` ${cardPayment.indicatorError}`:''}`}</p>}
 <button disabled={busy||!reader?.connected} onClick={rearm}>{busy?'Preparando…':'Preparar lectura'}</button>
 {!physical&&<button disabled={busy||!reader?.connected||!reader?.event||reader.event.expired} onClick={authenticate}>{reader?.paymentEnabled?'Autenticar y cobrar':'Autenticar: preparar otra lectura'}</button>}
 {reader?.pendingAuthentication&&<p role="status">Acerca de nuevo el teléfono ahora. El reto vence a las {new Date(reader.pendingAuthentication.expiresAt).toLocaleTimeString('es-PE',{timeZone:'America/Lima'})}. Si vence, pulsa Preparar lectura y repite.</p>}
 {reader?.authentication&&<p role="status">{reader.authentication.authenticated?reader.authentication.payment?.status==='APPROVED'?`Pago aprobado: S/ ${(reader.authentication.payment.amountCents/100).toFixed(2)}. Saldo: S/ ${(reader.authentication.payment.balanceCents/100).toFixed(2)}. LED verde: ${reader.indicator==='approved'?'aprobado':'pendiente'}.`:reader.authentication.payment?.status==='DECLINED'?`Pago rechazado: ${reader.authentication.payment.message}. LED rojo: ${reader.indicator==='declined'?'rechazado':'pendiente'}.`:'Firma del Android verificada por el servidor. Sin descuento de saldo.':reader.authentication.error}</p>}
 </section>;
}
