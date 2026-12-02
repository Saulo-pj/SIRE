const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { once } = require('node:events');
const { PaymentQueue } = require('./payment-queue.cjs');
test('Cola sobrevive reinicio; un ACK perdido reenvía el mismo identificador', async () => {
  let calls=0,seen=[];
  const server=http.createServer(async(req,res)=>{
    let text='';for await(const chunk of req)text+=chunk;
    const payment=JSON.parse(text);seen.push(payment.id);calls++;
    if(calls===1){res.destroy();return;}
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify({id:payment.id,status:'accepted',paymentStatus:'APPROVED'}));
  }).listen(0,'127.0.0.1');await once(server,'listening');
  const options={directory:mkdtempSync(path.join(tmpdir(),'sire-queue-')),serverUrl:`http://127.0.0.1:${server.address().port}`,token:'test'};
  let q=new PaymentQueue(options);
  try {
    const payment=q.enqueue({cardId:'demo',amountCents:250});await q.stop();q=new PaymentQueue(options);
    assert.equal(q.list()[0].id,payment.id);await q.sync();assert.equal(q.list()[0].status,'pending');
    q.db.prepare('UPDATE queue SET next_at=0').run();await q.sync();assert.equal(q.list()[0].status,'synced');assert.deepEqual(seen,[payment.id,payment.id]);
  } finally {await q.stop();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
