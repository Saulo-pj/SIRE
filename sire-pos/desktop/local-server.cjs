const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {randomUUID} = require('node:crypto');
const {DatabaseSync} = require('node:sqlite');
const {createAccounts} = require('./accounts.cjs');
const telemetry = require('./telemetry.cjs');

const fail=(message,status=400,code='INVALID_REQUEST')=>{throw Object.assign(new Error(message),{status,code});};
const stopId=s=>typeof s==='string'?s:s?.stop_id||s?.id;
const normalizeStop=s=>({id:stopId(s),name:s.stop_name||s.name||s.published_name||stopId(s)});
function timelineFor(bus,stops){
 const current=stopId(bus.current_stop),last=stopId(bus.last_stop),next=stopId(bus.next_stop);
 const ci=stops.findIndex(s=>s.id===current),li=stops.findIndex(s=>s.id===last),ni=stops.findIndex(s=>s.id===next);
 if(ci>=0)return [
  ci>0?{...stops[ci-1],kind:'previous'}:null,
  {...stops[ci],kind:'current',label:bus.status==='finished'?'Final del recorrido':'Paradero actual'},
  stops[ci+1]?{...stops[ci+1],kind:'next'}:null,
  stops[ci+2]?{...stops[ci+2],kind:'next'}:null
 ];
 if(bus.status==='scheduled')return [
  null,
  {id:'pending',name:'Salida pendiente',kind:'current'},
  stops[0]?{...stops[0],kind:'next'}:null,
  stops[1]?{...stops[1],kind:'next'}:null
 ];
 if(li<0||ni<0)throw new Error('El bus referencia paraderos que no figuran en el catalogo');
 return [
  {...stops[li],kind:'previous'},
  {id:'moving',name:`En camino a ${stops[ni].name}`,kind:'current',label:'Bus en movimiento'},
  {...stops[ni],kind:'next'},
  stops[ni+1]?{...stops[ni+1],kind:'next'}:null
 ];
}
function privateAddress(address){
 const host=(address||'').replace(/^::ffff:/,'');if(host==='::1'||host==='127.0.0.1')return true;
 const p=host.split('.').map(Number);return p.length===4&&p.every(n=>Number.isInteger(n)&&n>=0&&n<=255)&&(p[0]===10||(p[0]===172&&p[1]>=16&&p[1]<=31)||(p[0]===192&&p[1]===168));
}
function createLocalPOS({directory,staticRoot,env=process.env,fetchImpl=fetch,discoverTigrillo=telemetry.desktopOrigins,paymentSink}={}){
 fs.mkdirSync(directory,{recursive:true});
 const db=new DatabaseSync(path.join(directory,'pos-lan.sqlite'));
 db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS passengers(id TEXT PRIMARY KEY,name TEXT NOT NULL,profile TEXT NOT NULL,card_id TEXT NOT NULL,balance_cents INTEGER NOT NULL CHECK(balance_cents>=0));
 CREATE TABLE IF NOT EXISTS receipts(key TEXT PRIMARY KEY,payload TEXT NOT NULL,response TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS outbox(id TEXT PRIMARY KEY,payload TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',attempts INTEGER NOT NULL DEFAULT 0,next_at INTEGER NOT NULL DEFAULT 0,error TEXT);
 INSERT OR IGNORE INTO passengers VALUES('saulo-demo','Saulo','universitario','868413-59511-6542',4250);
 INSERT OR IGNORE INTO passengers VALUES('regular-demo','Ana','regular','112233-44556-7788',1000);`);
 const accounts=createAccounts({db});
 const read=(key,fallback)=>{const r=db.prepare('SELECT value FROM meta WHERE key=?').get(key);return r?JSON.parse(r.value):fallback;};
 const write=(key,value)=>db.prepare('INSERT INTO meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key,JSON.stringify(value));
 let selected=read('selected',null),lastPayment=read('lastPayment',null);
 let journey=read('journey',null),demoMode=read('demoMode',env.SIRE_DEMO_MODE==='true');
 db.exec('CREATE TABLE IF NOT EXISTS driver_incidents(id TEXT PRIMARY KEY,created_at TEXT NOT NULL,note TEXT NOT NULL); CREATE TABLE IF NOT EXISTS rejected_payments(id TEXT PRIMARY KEY,created_at TEXT NOT NULL,reason TEXT NOT NULL)');
 const history=passengerId=>{
  const records=passengerId===undefined
   ?db.prepare('SELECT key,response FROM receipts ORDER BY rowid DESC LIMIT 500').all()
   :db.prepare("SELECT key,response FROM receipts WHERE json_extract(response,'$.passengerId')=? ORDER BY rowid DESC LIMIT 500").all(passengerId);
  return records.map(r=>({...JSON.parse(r.response),kind:r.key.startsWith('pay:')?'payment':'recharge'}));
 };
 const summary=()=>{const payments=db.prepare("SELECT response FROM receipts WHERE key LIKE 'pay:%'").all().map(r=>JSON.parse(r.response)).filter(p=>journey&&p.occurredAt>=journey.startedAt&&(!journey.endedAt||p.occurredAt<=journey.endedAt));return {count:payments.length,totalCents:payments.reduce((n,p)=>n+p.amountCents,0),rejected:journey?db.prepare('SELECT count(*) n FROM rejected_payments WHERE created_at>=? AND created_at<=?').get(journey.startedAt,journey.endedAt||new Date().toISOString()).n:0};};
 let trackingConfig=read('trackingConfig',{baseUrl:env.TIGRILLO_API_BASE_URL||env.TIGRILLO_BASE_URL||'http://127.0.0.1:8002',busId:env.SIRE_BUS_ID||'',direction:'A'});
 const elapsedService=()=>journey?(journey.elapsedMs||0)+(journey.status==='active'?Date.now()-Date.parse(journey.tickAt||journey.startedAt):0):0;
 let tracking={busId:trackingConfig.busId,timeline:[],error:'Conectando con El Tigrillo...',updatedAt:null};
 let closed=false,trackingBusy=false,syncBusy=false,trackingTimer,syncTimer;
 const controllers=new Set(),streams=new Set(),routeCache=new Map();
 const lanAddresses=()=>Object.values(os.networkInterfaces()).flat().filter(a=>a&&a.family==='IPv4'&&!a.internal&&privateAddress(a.address)).map(a=>a.address);
 const state=()=>({fares:accounts.fares().baseFares,selected,lastPayment,tracking,trackingConfig,journey,summary:summary(),demoMode,connectivity:{server:true,arduino:false,reader:false,telemetry:!tracking.error&&!!tracking.updatedAt},incidents:db.prepare('SELECT * FROM driver_incidents ORDER BY created_at DESC LIMIT 20').all(),lanAddresses:lanAddresses(),currency:'PEN',farePolicy:accounts.fares()});
 const emit=()=>{const data=`event: state\ndata: ${JSON.stringify(state())}\n\n`;for(const stream of streams){if(stream.destroyed||stream.writableEnded){streams.delete(stream);continue;}stream.write(data);}};
 function atomic(action){db.exec('BEGIN IMMEDIATE');try{const result=action();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}
 function memo(key,payload,action){const fingerprint=JSON.stringify(payload),previous=db.prepare('SELECT * FROM receipts WHERE key=?').get(key);if(previous){if(previous.payload!==fingerprint)fail('requestId reutilizado con otros datos',409,'IDEMPOTENCY_CONFLICT');return JSON.parse(previous.response);}const result=action();db.prepare('INSERT INTO receipts VALUES(?,?,?)').run(key,fingerprint,JSON.stringify(result));return result;}
 function requestKey(body){if(typeof body.requestId!=='string'||!/^[A-Za-z0-9_-]{8,128}$/.test(body.requestId))fail('requestId invalido');return body.requestId;}
 function account(id){if(typeof id!=='string')fail('Pasajero invalido');const value=db.prepare('SELECT * FROM passengers WHERE id=?').get(id);if(!value)fail('Pasajero no registrado',404,'PASSENGER_NOT_FOUND');return value;}
 function selectFare(cents,context={}){if(!accounts.fares().baseFares.includes(cents)&&!context.distanceAuthorized)fail('Tarifa invalida');selected={id:randomUUID(),amountCents:cents,selectedAt:new Date().toISOString(),routeId:context.routeId||'1287',stopCount:context.stopCount||null};write('selected',selected);emit();return state();}
 function pay(body){
  const id=requestKey(body),payload={passengerId:body.passengerId,selectionId:body.selectionId};
  const result=atomic(()=>memo(`pay:${id}`,payload,()=>{
   const passenger=account(body.passengerId);
   // Releer dentro de la misma transaccion; el cliente nunca decide el precio o perfil.
   const fare=read('selected',null);
   if(!fare||fare.id!==body.selectionId)fail('El chofer debe seleccionar o confirmar la tarifa',409,'FARE_CHANGED');
   const quote=accounts.quote(passenger.id,fare.amountCents,{routeId:fare.routeId||'1287'});
   const {discountPercent,amountCents}=quote;
   if(passenger.balance_cents<amountCents)fail('Saldo insuficiente',402,'INSUFFICIENT_BALANCE');
   const balanceCents=passenger.balance_cents-amountCents,occurredAt=new Date().toISOString();
   db.prepare('UPDATE passengers SET balance_cents=? WHERE id=?').run(balanceCents,passenger.id);
   const receipt={...quote,id,requestId:id,status:'APPROVED',passengerId:passenger.id,name:passenger.name,profile:passenger.profile,baseFareCents:fare.amountCents,discountPercent,discountCents:fare.amountCents-amountCents,amountCents,balanceCents,occurredAt,recordedLocally:true,method:body.method||'HTTP_DEMO',company:'El Tigrillo',routeId:fare.routeId||'1287',plate:journey?.plate||null,direction:journey?.direction||null,boardingStop:tracking.timeline?.[1]?.name||null,authorizedStops:fare.stopCount,journeyId:journey&&!journey.endedAt?journey.id:null,syncStatus:'LOCAL_ONLY'};
   accounts.ledger({id:`pay:${id}`,passengerId:passenger.id,kind:'PAYMENT',deltaCents:-amountCents,balanceCents,reference:`pay:${id}`,occurredAt,metadata:{...receipt}});
   accounts.audit(body.actor||'demo','PAYMENT_APPROVED',id,{passengerId:passenger.id,amountCents});
   write('selected',null);write('lastPayment',receipt);
   db.prepare('INSERT INTO outbox(id,payload) VALUES(?,?)').run(id,JSON.stringify({id,deviceId:'POS-1287-001',cardId:body.credentialUid||passenger.card_id,passengerId:passenger.id,amountCents,previousBalanceCents:passenger.balance_cents,balanceCents,routeId:receipt.routeId,occurredAt,method:receipt.method}));
   return receipt;
  }));
  selected=read('selected',null);lastPayment=read('lastPayment',null);emit();return result;
 }
 async function syncPayments(){
  if(!paymentSink||closed||syncBusy)return;
  syncBusy=true;
  try{
   const rows=db.prepare("SELECT id,payload,attempts FROM outbox WHERE status='pending' ORDER BY rowid LIMIT 50").all();
   for(const row of rows){
    if(closed)break;
    const controller=new AbortController();controllers.add(controller);
    const timeout=setTimeout(()=>controller.abort(),5000);
    try{
     const ack=await paymentSink(JSON.parse(row.payload),{signal:controller.signal,idempotencyKey:row.id});
     if(ack?.id!==row.id||ack.status!=='accepted')throw new Error('Confirmación de sincronización inválida');
     db.prepare("UPDATE outbox SET status='synced',error=NULL WHERE id=?").run(row.id);
    }catch(error){
     db.prepare('UPDATE outbox SET attempts=attempts+1,error=? WHERE id=?').run(String(error.message||error),row.id);
     break;
    }finally{clearTimeout(timeout);controllers.delete(controller);}
   }
  }finally{syncBusy=false;if(!closed)syncTimer=setTimeout(()=>void syncPayments().catch(console.error),3000);}
 }
 function recharge(body){const id=requestKey(body);if(!Number.isSafeInteger(body.amountCents)||body.amountCents<100||body.amountCents>50000)fail('Monto invalido');const paymentMethod=body.paymentMethod||'yape';if(!['card','yape','plin'].includes(paymentMethod))fail('Metodo de recarga invalido');const payload={passengerId:body.passengerId,amountCents:body.amountCents,...(body.paymentMethod?{paymentMethod}:{})};const result=atomic(()=>memo(`recharge:${id}`,payload,()=>{const passenger=account(body.passengerId),balanceCents=passenger.balance_cents+body.amountCents;if(!Number.isSafeInteger(balanceCents))fail('Saldo fuera de rango');db.prepare('UPDATE passengers SET balance_cents=? WHERE id=?').run(balanceCents,passenger.id);const occurredAt=new Date().toISOString();accounts.ledger({id:`recharge:${id}`,passengerId:passenger.id,kind:'RECHARGE',deltaCents:body.amountCents,balanceCents,reference:`recharge:${id}`,occurredAt,metadata:{paymentMethod}});accounts.audit(body.actor||'demo','RECHARGE_RECORDED',id,{passengerId:passenger.id,amountCents:body.amountCents,paymentMethod});return{id,mock:true,passengerId:passenger.id,name:passenger.name,occurredAt,amountCents:body.amountCents,balanceCents,paymentMethod};}));emit();return result;}
 function driver(body){
  const now=new Date().toISOString();
  if(journey&&!journey.endedAt&&journey.driverEmail&&body.actor&&journey.driverEmail!==body.actor&&!body.administrator&&!['demo','incident'].includes(body.action))fail('Jornada asignada a otro conductor',403);
  if(body.action==='start'){if(journey&&!journey.endedAt)fail('Cierra la jornada actual antes de iniciar otra');journey={id:randomUUID(),driver:String(body.driver||'Juan Pérez').slice(0,80),plate:String(body.plate||'MAX-645').slice(0,16),direction:body.direction==='B'?'B':'A',startedAt:now,tickAt:now,elapsedMs:0,status:'active',trips:0,driverEmail:body.actor||null};}
  else if(body.action==='demo'){if(typeof body.enabled!=='boolean')fail('Modo inválido');demoMode=body.enabled;write('demoMode',demoMode);tracking={busId:trackingConfig.busId,timeline:[],updatedAt:null,error:'Cambiando fuente...'};clearTimeout(trackingTimer);void pollTracking();}
  else if(body.action==='reset-fare'){selected=null;write('selected',null);}
  else if(body.action==='incident'){const note=String(body.note||'').trim();if(!note||note.length>500)fail('Escribe una incidencia de hasta 500 caracteres');db.prepare('INSERT INTO driver_incidents VALUES(?,?,?)').run(randomUUID(),now,note);}
  else {if(!journey||journey.endedAt)fail('No hay jornada activa');
   if(body.action==='pause')journey={...journey,elapsedMs:elapsedService(),status:'paused'};
   else if(body.action==='resume'){if(journey.status!=='paused')fail('El servicio no está pausado');journey={...journey,tickAt:now,status:'active'};}
   else if(body.action==='trip-end')journey={...journey,trips:journey.trips+1};
   else if(body.action==='reverse')journey={...journey,direction:journey.direction==='A'?'B':'A'};
   else if(body.action==='close'){journey={...journey,elapsedMs:elapsedService(),status:'closed',endedAt:now};selected=null;write('selected',null);}
   else fail('Acción desconocida');
  }
  write('journey',journey);emit();return state();
 }
 async function remote(url,options={}){const controller=new AbortController();controllers.add(controller);try{return await fetchImpl(url,{...options,redirect:'error',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(4000)])});}finally{controllers.delete(controller);}}
 async function upstream(pathname,config){const response=await remote(telemetry.endpoint(config.baseUrl,pathname));if(!response.ok)throw new Error(`Simulador HTTP ${response.status}`);return response.json();}
 function automaticTigrillo(config) {
  const host = new URL(config.baseUrl).hostname;
  return env.SIRE_TIGRILLO_AUTO==='true' && ['127.0.0.1','localhost'].includes(host);
 }
 async function activeTigrillo(config) {
  let lastError;
  for(const baseUrl of [...await discoverTigrillo(), env.TIGRILLO_BASE_URL || 'http://127.0.0.1:8002']){
   const source={...config,baseUrl,contract:'legacy'};
   try{
    const bus=await upstream(`/api/v1/buses/latest?direction=${config.direction}`,source);
    if(typeof bus.bus_id!=='string')throw new Error('Tigrillo no devolvió un bus activo');
    return {source,bus};
   }catch(e){lastError=e;}
  }
  throw lastError;
 }
 async function pollTracking(){if(closed||trackingBusy)return;trackingBusy=true;const config={...trackingConfig},mode=demoMode;try{
   if(demoMode){const names=['Profam','Santa Rosa','Óvalo Puente Piedra','Panamericana Norte','Jicamarca'];if(journey?.direction==='B')names.reverse();const elapsed=elapsedService(),index=Math.floor(elapsed/20000)%names.length;const stops=names.map((name,i)=>({id:`demo-${i}`,name}));tracking={busId:'DEMO-1287',status:journey?.status==='active'?'moving':'at_stop',speedKmh:journey?.status==='active'?24:0,etaSeconds:20-Math.floor(elapsed/1000)%20,delaySeconds:0,timeline:timelineFor({current_stop:stops[index],status:'at_stop'},stops),updatedAt:new Date().toISOString(),error:null,source:'demo',plate:journey?.plate||'MAX-645',direction:journey?.direction||'A'};emit();return;}
   const automatic=automaticTigrillo(config);
   const {source,bus:activeBus}=automatic?await activeTigrillo(config):{source:config,bus:null};
   if(source.contract==='integration'){
    if(!config.plate)throw new Error('Selecciona una placa para el contrato de integracion');
    const [bus,catalog]=await Promise.all([upstream(`/api/v1/pos/bus/${encodeURIComponent(config.plate)}`,config),upstream(`/api/v1/routes/tigrillo/stops?direction=${config.direction}`,config)]);
    if(JSON.stringify(config)!==JSON.stringify(trackingConfig)||mode!==demoMode)return;
    const value=telemetry.integrationBus(bus);
    const stops=Array.isArray(catalog)?catalog:catalog.stops;
    tracking={...value,stops:Array.isArray(stops)?stops:[],updatedAt:new Date().toISOString(),error:null};
   }else{
    const latest=activeBus||(!config.busId?await upstream(`/api/v1/buses/latest?direction=${config.direction}`,source):null);
    const id=latest?.bus_id||config.busId;
    if(!id)throw new Error('Tigrillo no devolvió un bus activo');
    const [bus,catalog]=await Promise.all([latest||upstream(`/api/v1/buses/${encodeURIComponent(id)}`,source),upstream(`/api/v1/route/stops?direction=${config.direction}`,source)]);
    if(JSON.stringify(config)!==JSON.stringify(trackingConfig)||mode!==demoMode)return;
    const raw=Array.isArray(catalog)?catalog:catalog.stops;
    if(!Array.isArray(raw)||!raw.length)throw new Error('Catalogo de paraderos invalido');
    const stops=raw.map(normalizeStop);if(stops.some(s=>!s.id))throw new Error('Paradero sin ID');
    if(bus.bus_id!==id)throw new Error('El simulador devolvio otro bus');
    tracking={...telemetry.legacyBus(bus,timelineFor(bus,stops)),stops,updatedAt:new Date().toISOString(),error:null};
   }
   const routeKey=`${source.baseUrl}|${source.contract||'legacy'}|${source.direction}`;
   if(!routeCache.has(routeKey)){
    try{const data=await upstream(source.contract==='integration'?`/api/v1/routes/tigrillo/geojson?direction=${source.direction}`:`/api/v1/route/geojson?direction=${source.direction}`,source);routeCache.set(routeKey,data.type==='FeatureCollection'?data:null);}catch{}
   }
   if(JSON.stringify(config)!==JSON.stringify(trackingConfig)||mode!==demoMode)return;
   tracking={...tracking,apiBaseUrl:source.baseUrl,geometry:routeCache.get(routeKey),updatedAt:new Date().toISOString()};emit();
  }catch(e){if(!closed){tracking={...tracking,error:e.message};emit();}}finally{trackingBusy=false;if(!closed)trackingTimer=setTimeout(pollTracking,2500);}}
 function configureTracking(body){
  const url=new URL(body.baseUrl||trackingConfig.baseUrl);
  if(!privateAddress(url.hostname)&&url.hostname!=='localhost')fail('El simulador debe estar en LAN');
  const baseUrl=telemetry.apiBase(url.href),contract=body.contract==='integration'?'integration':'legacy';
  const busId=String(body.busId||'').trim(),plate=String(body.plate||'').trim().toUpperCase();
  if(contract==='legacy'&&busId&&!/^[AB]-\d{8}-\d{4}$/.test(busId))fail('bus_id invalido');
  if(contract==='integration'&&!/^[A-Z0-9-]{3,16}$/.test(plate))fail('Placa invalida');
  trackingConfig={baseUrl,busId:contract==='legacy'?busId:'',plate,contract,direction:contract==='legacy'&&busId?busId[0]:(body.direction==='B'?'B':'A')};
  write('trackingConfig',trackingConfig);tracking={busId,timeline:[],updatedAt:null,error:'Conectando...'};routeCache.clear();clearTimeout(trackingTimer);emit();void pollTracking();return state();
 }
 // Simulacion LAN: el operador puede estar en otra PC privada, sin token de hardware.
 const operator=req=>privateAddress(req.socket.remoteAddress);
 async function readBody(req){let bytes=0,text='';for await(const chunk of req){bytes+=chunk.length;if(bytes>8192)fail('Cuerpo demasiado grande',413);text+=chunk;}try{const value=JSON.parse(text);if(!value||typeof value!=='object'||Array.isArray(value))throw new Error();return value;}catch{fail('JSON invalido');}}
 const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
 const server=http.createServer(async(req,res)=>{try{
  if(!privateAddress(req.socket.remoteAddress))return json(res,403,{error:'Solo LAN'});
  const url=new URL(req.url,'http://localhost');
  if(req.method==='GET'&&url.pathname==='/api/local-state')return json(res,200,state());
  if(req.method==='GET'&&url.pathname==='/api/local-passengers')return json(res,200,db.prepare('SELECT id,name,profile,balance_cents AS balanceCents FROM passengers').all());
  if(req.method==='GET'&&url.pathname==='/api/local-history')return json(res,200,history().filter(p=>!url.searchParams.get('passengerId')||p.passengerId===url.searchParams.get('passengerId')));
  if(req.method==='POST'&&url.pathname==='/api/local-driver'){if(!operator(req))fail('Solo operador LAN',403);const body=await readBody(req);if(req.sireUser){body.actor=req.sireUser.email;body.administrator=req.sireUser.role==='atu';if(body.action==='close'&&!body.administrator)fail('Confirma el cierre con tu PIN.',403);if(body.action==='start')body.driver=req.sireUser.name;}return json(res,200,driver(body));}
  if(req.method==='GET'&&url.pathname==='/api/local-events'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache',Connection:'keep-alive'});res.write(`event: state\ndata: ${JSON.stringify(state())}\n\n`);streams.add(res);const heartbeat=setInterval(()=>res.write(': heartbeat\n\n'),15000);req.on('close',()=>{clearInterval(heartbeat);streams.delete(res);});return;}
  if(req.method==='POST'&&['/api/local-pay','/api/local-fare','/api/local-tracking','/api/mock/yape/recharges'].includes(url.pathname)){
   if(['/api/local-fare','/api/local-tracking'].includes(url.pathname)&&!operator(req))fail('Seleccion de chofer solo desde esta PC',403);
   const body=await readBody(req);
   let result;try{result=url.pathname==='/api/local-pay'?pay(body):url.pathname==='/api/local-fare'?selectFare(body.amountCents):url.pathname==='/api/local-tracking'?configureTracking(body):recharge(body);}catch(e){if(url.pathname==='/api/local-pay'&&e.code==='INSUFFICIENT_BALANCE'){db.prepare('INSERT OR IGNORE INTO rejected_payments VALUES(?,?,?)').run(body.requestId,new Date().toISOString(),e.code);emit();}throw e;}
   return json(res,200,result);
  }
  if(url.pathname.startsWith('/api/'))return json(res,404,{error:'Endpoint inexistente'});
  if(!['GET','HEAD'].includes(req.method))return json(res,405,{error:'Metodo invalido'});
  if(!staticRoot)return json(res,404,{error:'Ejecuta npm run build en sire-pos'});
  const root=path.resolve(staticRoot),target=path.resolve(root,'.'+decodeURIComponent(url.pathname));
  if(target!==root&&!target.startsWith(root+path.sep))return json(res,403,{error:'Ruta invalida'});
  let file=target;if(!fs.existsSync(file)||fs.statSync(file).isDirectory())file=path.join(root,'index.html');
  const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'};
  res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'self'");
  if(req.method==='HEAD')return res.end();if(path.extname(file)==='.html')return res.end(fs.readFileSync(file,'utf8').replace('<head>','<head><meta name="sire-local-pos" content="true">'));
  fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
 }catch(error){if(!res.headersSent)json(res,error.status||500,{error:error.message,code:error.code||'SERVER_ERROR'});else res.end();}});
 server.requestTimeout=15000;server.headersTimeout=10000;
 return {server,state,db,accounts,pay,recharge,selectFare,driver,configureTracking,history,notify:emit,start(){void pollTracking();void syncPayments().catch(console.error);},async close(){closed=true;clearTimeout(trackingTimer);clearTimeout(syncTimer);for(const c of controllers)c.abort();for(const s of streams)s.end();await new Promise(resolve=>server.close(resolve));server.closeAllConnections();while(trackingBusy||syncBusy)await new Promise(r=>setTimeout(r,20));db.close();}};
}
module.exports={createLocalPOS,timelineFor,privateAddress};
if(require.main===module){const instance=createLocalPOS({directory:process.env.SIRE_POS_DATA_DIR||path.join(process.env.LOCALAPPDATA||process.cwd(),'Sire','POS-LAN'),staticRoot:path.join(__dirname,'../dist')});instance.server.listen(Number(process.env.POS_PORT||3001),'0.0.0.0',()=>{instance.start();console.log('SIRE POS LAN: http://0.0.0.0:3001');});for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>instance.close().then(()=>process.exit(0)));}

