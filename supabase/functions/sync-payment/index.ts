import {decodeHex,paymentBytes,type PaymentEvent} from '../_shared/payment.ts'

const project = Deno.env.get('SUPABASE_URL')
const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
const domain = Deno.env.get('SIRE_PAYMENT_DOMAIN')
const origin = Deno.env.get('SIRE_SYNC_WEB_ORIGIN')
const headers = {apikey:secret ?? '',Authorization:'Bearer '+secret,'Content-Type':'application/json'}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

function valid(event: PaymentEvent) {
  return event && [event.id,event.card,event.terminal].every(v=>typeof v==='string'&&uuid.test(v)) &&
    (event.reserve===null||typeof event.reserve==='string'&&uuid.test(event.reserve)) &&
    Number.isSafeInteger(event.amount)&&event.amount>0&&event.amount<=2147483647 &&
    Number.isSafeInteger(event.nonce)&&event.nonce>0 &&
    typeof event.occurredAt==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(event.occurredAt)&&Number.isFinite(Date.parse(event.occurredAt)) &&
    typeof event.signature==='string'&&/^[0-9a-f]{128}$/.test(event.signature)
}

Deno.serve(async req=>{
  const responseHeaders = new Headers({'Cache-Control':'no-store'})
  if(origin&&req.headers.get('origin')===origin){
    responseHeaders.set('Access-Control-Allow-Origin',origin)
    responseHeaders.set('Access-Control-Allow-Methods','POST, OPTIONS')
    responseHeaders.set('Access-Control-Allow-Headers','content-type')
    responseHeaders.set('Vary','Origin')
  }
  const json=(body:unknown,status=200)=>Response.json(body,{status,headers:responseHeaders})
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:responseHeaders})
  if(req.method!=='POST')return json({error:'METHOD_NOT_ALLOWED'},405)
  if(!project||!secret||!domain)return json({error:'SERVER_CONFIGURATION'},503)
  try{
    const reader=req.body?.getReader()
    if(!reader)return json({error:'INVALID_EVENT'},400)
    const buffer=new Uint8Array(2048)
    let size=0
    for(;;){
      const {done,value}=await reader.read()
      if(done)break
      if(size+value.length>buffer.length){await reader.cancel();return json({error:'BODY_LIMIT'},413)}
      buffer.set(value,size);size+=value.length
    }
    let event:PaymentEvent
    try{event=JSON.parse(new TextDecoder().decode(buffer.subarray(0,size)))}catch{return json({error:'INVALID_EVENT'},400)}
    if(!valid(event))return json({error:'INVALID_EVENT'},400)
    if(event.reserve===null)return json({error:'ONLINE_AUTHORIZATION_REQUIRED'},403)
    const registry=await fetch(project+'/rest/v1/payment_terminals?id=eq.'+event.terminal+'&active=is.true&select=public_key',{headers})
    if(!registry.ok)return json({error:'RETRY_SYNC'},503)
    const [terminal]=await registry.json()
    if(!terminal)return json({error:'UNREGISTERED_TERMINAL'},403)
    const publicKey=await crypto.subtle.importKey('spki',Uint8Array.from(atob(terminal.public_key),c=>c.charCodeAt(0)),
      {name:'ECDSA',namedCurve:'P-256'},false,['verify'])
    if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},publicKey,decodeHex(event.signature),paymentBytes(domain,event))){
      return json({error:'INVALID_SIGNATURE'},403)
    }
    const result=await fetch(project+'/rest/v1/rpc/process_and_sync_transaction',{
      method:'POST',headers,body:JSON.stringify({p_id:event.id,p_card:event.card,p_terminal:event.terminal,p_reserve:event.reserve,
        p_amount:event.amount,p_nonce:event.nonce,p_occurred_at:event.occurredAt,p_signature:event.signature})
    })
    return result.ok?json(await result.json()):json({error:'RETRY_SYNC'},503)
  }catch{return json({error:'RETRY_SYNC'},503)}
})
