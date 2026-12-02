import assert from 'node:assert/strict';
import {test} from 'node:test';
import {signPayment} from '../functions/_shared/payment.ts';

test('El gateway verifica firma y dominio antes de llamar al RPC', async () => {
  const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const spki=Buffer.from(await crypto.subtle.exportKey('spki',pair.publicKey)).toString('base64');
  let serve, rpcCalls=0;
  const originalFetch=globalThis.fetch;
  globalThis.Deno={env:{get:name=>({SUPABASE_URL:'https://db.example',SUPABASE_SERVICE_ROLE_KEY:'fixture',SIRE_PAYMENT_DOMAIN:'sire-test'})[name]},serve:handler=>{serve=handler;}};
  globalThis.fetch=async(url,options)=>{
    if(url.includes('/payment_terminals?'))return Response.json([{public_key:spki}]);
    assert.ok(url.endsWith('/rpc/process_and_sync_transaction'));
    rpcCalls++;
    return Response.json({id:JSON.parse(options.body).p_id,sync_status:'VALIDATED'});
  };
  try{
    await import('../functions/sync-payment/index.ts');
    const payload={id:crypto.randomUUID(),card:crypto.randomUUID(),terminal:crypto.randomUUID(),reserve:crypto.randomUUID(),
      amount:150,nonce:1,occurredAt:new Date().toISOString()};
    const post=event=>serve(new Request('https://gateway.example',{method:'POST',body:JSON.stringify(event)}));
    const signed=await signPayment('sire-test',payload,pair.privateKey);
    assert.equal((await post({...signed,amount:151})).status,403);
    assert.equal((await post(await signPayment('otra-instalacion',payload,pair.privateKey))).status,403);
    assert.equal((await post(await signPayment('sire-test',{...payload,reserve:null},pair.privateKey))).status,403);
    assert.equal((await post(signed)).status,200);
    assert.equal(rpcCalls,1);
  }finally{
    globalThis.fetch=originalFetch;
    delete globalThis.Deno;
  }
});
