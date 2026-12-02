import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {once} from 'node:events';
import {createLANServer} from '../server.js';
test('Un solo backend LAN: POS, Admin, perfiles, 50%, proxy y CORS',async()=>{
 const bus={bus_id:'A-20261104-0730',status:'moving',position:{lat:-12.04,lon:-77.04},last_stop:'A001',next_stop:{id:'A002',name:'Destino'},speed_kmh:25};
 const stops=[{id:'A000',name:'Inicio'},{id:'A001',name:'Anterior'},{id:'A002',name:'Destino'}];
 const simulator=http.createServer((req,res)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(req.url.includes('geojson')?{type:'FeatureCollection',features:[]}:req.url.includes('/route/stops')?{stops}:req.url.includes('/buses?')?{buses:[bus]}:bus));}).listen(0,'127.0.0.1');await once(simulator,'listening');
 const service=createLANServer({directory:mkdtempSync(path.join(os.tmpdir(),'sire-local-')),simulator:`http://127.0.0.1:${simulator.address().port}`,busId:bus.bus_id,demoAccess:false});
 const listener=await service.start(0),base=`http://127.0.0.1:${listener.address().port}`;
 const tokens={}, devices={};
 async function api(url,{body,token,method,origin}={}){const response=await fetch(base+url,{method:method||(body?'POST':'GET'),headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:`Bearer ${token}`} : {}),...(origin?{Origin:origin}:{})},body:body?JSON.stringify(body):undefined});return{status:response.status,data:await response.json(),origin:response.headers.get('access-control-allow-origin')};}
 try{
  assert.equal((await api('/api/health')).data.mode,'LAN');
  assert.equal((await api('/api/health',{origin:'http://127.0.0.1:5173'})).origin,'http://127.0.0.1:5173');
  assert.equal((await api('/api/health',{origin:'https://external.invalid'})).status,403);
  assert.equal((await api('/api/admin/dashboard')).status,401);
  for(const [role,email]of[['atu','atu@sire.pe'],['empresa','empresa@sire.pe'],['inspector','inspector@sire.pe'],['driver','chofer@sire.pe']]){const login=await api('/api/auth/login',{body:{email,password:'SireDemo2026!',client:role==='driver'?'pos':'admin'}});assert.equal(login.status,200);const session=await api('/api/auth/setup-pin',{body:{enrollmentToken:login.data.enrollmentToken,pin:'246810'}});tokens[role]=session.data.accessToken;devices[role]=session.data.deviceToken;}
  let fare=await api('/api/local-fare',{token:tokens.driver,body:{amountCents:150}});
  const intent={requestId:'local-test-student',passengerId:'saulo-demo',selectionId:fare.data.selected.id};
  const payment=await api('/api/local-pay',{token:tokens.driver,body:intent});assert.equal(payment.status,200);assert.equal(payment.data.amountCents,75);
  assert.deepEqual((await api('/api/local-pay',{token:tokens.driver,body:intent})).data,payment.data);
  for(const role of ['atu','empresa','inspector']){const dashboard=await api('/api/admin/dashboard',{token:tokens[role]});assert.equal(dashboard.status,200);assert.equal(dashboard.data.payments[0].id,payment.data.id);assert.equal(dashboard.data.totalCents,75);}
  assert.equal((await api('/api/profiles/saulo-demo',{method:'PATCH',token:tokens.empresa,body:{profile:'regular'}})).status,403);
  assert.equal((await api('/api/profiles/saulo-demo',{method:'PATCH',token:tokens.atu,body:{profile:'regular'}})).status,200);
  fare=await api('/api/local-fare',{token:tokens.driver,body:{amountCents:150}});const regular=await api('/api/local-pay',{token:tokens.driver,body:{requestId:'local-test-regular',passengerId:'saulo-demo',selectionId:fare.data.selected.id,profile:'universitario'}});assert.equal(regular.data.amountCents,150);
  const fleet=await api('/api/fleet/tigrillo?direction=A',{token:tokens.empresa});assert.equal(fleet.data.vehicles[0].id,bus.bus_id);assert.equal(fleet.data.vehicles[0].latitude,-12.04);
  const driverFleet=await api('/api/fleet/tigrillo?direction=A',{token:tokens.driver});assert.equal(driverFleet.status,200);assert.equal(driverFleet.data.vehicles[0].id,bus.bus_id);assert.equal((await api('/api/admin/dashboard',{token:tokens.driver})).status,403);
  assert.equal((await api('/api/local-driver',{token:tokens.driver,body:{action:'start',plate:bus.bus_id}})).status,200);
  assert.equal((await api('/api/local-driver',{token:tokens.driver,body:{action:'close'}})).status,403);
  assert.equal((await api('/api/auth/close-route',{token:tokens.driver,body:{deviceToken:devices.driver,pin:'000000'}})).status,401);
  assert.equal((await api('/api/local-state',{token:tokens.driver})).data.journey.status,'active');
  assert.equal((await api('/api/auth/close-route',{token:tokens.driver,body:{deviceToken:devices.driver,pin:'246810'}})).status,200);
  assert.equal(service.core.state().journey.status,'closed');
  assert.equal((await api('/api/fleet/tigrillo?direction=A',{token:tokens.driver})).status,401);
  assert.throws(()=>createLANServer({simulator:'https://external.invalid'}),/LAN/);
 }finally{await service.close();simulator.closeAllConnections();await new Promise(r=>simulator.close(r));}
});
