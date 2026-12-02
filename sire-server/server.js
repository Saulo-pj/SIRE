import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createAuth} from './src/auth.js';
import {registerAccountAPI} from './src/account-api.js';
import {createNfcReader} from './src/nfc-reader.js';
import local from '../sire-pos/desktop/local-server.cjs';
const ROOT=fileURLToPath(new URL('../',import.meta.url));
const isLAN=host=>host==='localhost'||local.privateAddress(host);
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
export function createLANServer({directory=path.join(ROOT,'sire-server/data/lan'),simulator=process.env.TIGRILLO_API_BASE_URL||process.env.TIGRILLO_BASE_URL||'http://127.0.0.1:8002',busId=process.env.SIRE_BUS_ID||'',demoAccess=process.env.SIRE_ALLOW_UNAUTHENTICATED_DEMO==='true',serialPort=process.env.SIRE_SERIAL_PORT||'',enableHcePayments=process.env.SIRE_ENABLE_HCE_PAYMENTS==='true'&&process.env.SIRE_HCE_RF_VALIDATED==='true',openReaderPort,paymentSink,autoDiscoverReader=true}={}){
 if(enableHcePayments&&demoAccess)throw new Error('Los pagos HCE requieren autenticación obligatoria.');
 if(enableHcePayments&&!serialPort)throw new Error('Los pagos HCE requieren configurar SIRE_SERIAL_PORT.');
 const upstream=new URL(simulator);if(!isLAN(upstream.hostname)||!['http:','https:'].includes(upstream.protocol)||upstream.username||upstream.password)throw new Error('El simulador debe usar localhost o una IP privada LAN');
 const core=local.createLocalPOS({directory,paymentSink,env:{TIGRILLO_BASE_URL:upstream.origin,SIRE_BUS_ID:busId,SIRE_DEMO_MODE:process.env.SIRE_DEMO_MODE,
  SIRE_TIGRILLO_AUTO:process.env.SIRE_TIGRILLO_AUTO??(upstream.origin==='http://127.0.0.1:8002'&&!busId?'true':'false')}});
 core.db.exec('CREATE TABLE IF NOT EXISTS pos_reader_config(id INTEGER PRIMARY KEY CHECK(id=1), port TEXT NOT NULL)');
 const savedPort=core.db.prepare('SELECT port FROM pos_reader_config WHERE id=1').get()?.port;
 const cardPaymentEnabled=!demoAccess;
 const makeReader=port=>createNfcReader({path:port,paymentEnabled:enableHcePayments,autoDiscover:autoDiscoverReader,openPort:openReaderPort});
 let reader=makeReader(serialPort||savedPort), changingReader=false;
 core.db.exec('CREATE TABLE IF NOT EXISTS auth_state(id INTEGER PRIMARY KEY CHECK(id=1),payload TEXT NOT NULL)');
 const auth=createAuth({file:path.join(directory,'staff-auth.json'),env:{DEMO_PASSWORD:process.env.DEMO_PASSWORD||'SireDemo2026!'},store:{
  load(){const row=core.db.prepare('SELECT payload FROM auth_state WHERE id=1').get();return row?JSON.parse(row.payload):null;},
  save(value){core.db.prepare('INSERT INTO auth_state VALUES(1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').run(JSON.stringify(value));}
 }});
 for(const [email,passengerId] of [['saulo@sire.pe','saulo-demo'],['ana@sire.pe','regular-demo']])if(auth.findUser(email)&&auth.findUser(email).passengerId!==passengerId)auth.linkPassenger(email,{passengerId});
 const app=express();app.disable('x-powered-by');app.use((req,res,next)=>{res.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'self'");next();});
 const hosts=new Set(['localhost','127.0.0.1',...Object.values(os.networkInterfaces()).flat().filter(a=>a?.family==='IPv4'&&isLAN(a.address)).map(a=>a.address)]);
 if(process.env.LAN_IP){if(!isLAN(process.env.LAN_IP))throw new Error('LAN_IP debe ser privada');hosts.add(process.env.LAN_IP);}
 app.use((req,res,next)=>{if(!local.privateAddress(req.socket.remoteAddress))return res.status(403).json({error:'Solo acceso LAN'});next();});
 app.use(cors({origin(origin,done){if(!origin)return done(null,true);try{const u=new URL(origin);if(!hosts.has(u.hostname)||!['http:','https:'].includes(u.protocol))return done(Object.assign(new Error('Origen CORS no autorizado'),{status:403}));done(null,true);}catch(error){done(error);}},methods:['GET','POST','PATCH','OPTIONS'],allowedHeaders:['Content-Type','Authorization','Idempotency-Key']}));
 const localPaths=new Set(['/api/local-state','/api/local-passengers','/api/local-history','/api/local-driver','/api/local-events','/api/local-pay','/api/local-fare','/api/local-tracking','/api/mock/yape/recharges']);
 app.use((req,res,next)=>{if(!localPaths.has(req.path))return next();try{
  if(!demoAccess){let header=req.headers.authorization;if(req.path==='/api/local-events'&&req.query.ticket)header=auth.consumeEventTicket(req.query.ticket);const user=auth.authenticate(header);if(!['driver','atu'].includes(user.role))return res.status(403).json({error:'Requiere conductor o ATU.'});req.sireUser=user;}
  core.server.emit('request',req,res);
 }catch(error){next(error);}});
 app.use(express.json({limit:'16kb'}));
 app.use('/api',(req,res,next)=>{res.set('Cache-Control','no-store');next();});
 const route=fn=>(req,res,next)=>Promise.resolve().then(()=>fn(req,res)).catch(next);
 const allow=(...roles)=>(req,res,next)=>{try{req.user=auth.authenticate(req.headers.authorization);if(!roles.includes(req.user.role))return res.status(403).json({error:'Rol no autorizado'});if(['empresa','driver'].includes(req.user.role)&&req.user.companyId!==7)return res.status(403).json({error:'Empresa no autorizada'});next();}catch(error){next(error);}};
 app.post('/api/auth/login',route((req,res)=>{
  const identifier=typeof req.body?.email==='string'?req.body.email.trim():'';
  if(/^\d{8}$/.test(identifier)){
   const account=core.db.prepare('SELECT email FROM passenger_details WHERE document=?').get(identifier);
   req.body={...req.body,email:account?.email||''};
  }
  res.json(auth.login(req.body,req.ip));
 }));
 app.post('/api/auth/setup-pin',route((req,res)=>res.json(auth.setup(req.body))));
 app.post('/api/auth/unlock',route((req,res)=>res.json(auth.unlock(req.body))));
 app.post('/api/me/security/pin',allow('passenger'),route((req,res)=>res.json(auth.changePin({...req.body,email:req.user.email}))));
 app.post('/api/me/security/password',allow('passenger'),route((req,res)=>res.json(auth.changePassword({...req.body,email:req.user.email}))));
 app.post('/api/auth/lock',route((req,res)=>{auth.lock(req.headers.authorization);res.json({ok:true});}));
 app.post('/api/auth/close-route',route((req,res)=>{
  const driver=auth.verifyDriverPin(req.headers.authorization,req.body);
  if(driver.companyId!==7)fail('Empresa no autorizada',403);
  core.driver({action:'close',actor:driver.email});
  auth.lock(req.headers.authorization);
  res.json({ok:true});
 }));
 app.post('/api/auth/logout',route((req,res)=>{auth.logout(req.body);res.json({ok:true});}));
 app.get('/api/health',(req,res)=>res.json({ok:true,mode:'LAN',storage:'SQLite',authenticationRequired:!demoAccess,admin:'/admin/',pos:'/pos/'}));
 let lastMobileActivity=null;
 const accountAPI=registerAccountAPI({app,core,auth,allow,route,demoAccess,hcePaymentsEnabled:enableHcePayments,onMobileActivity:()=>{lastMobileActivity=Date.now();}});
 app.get('/api/pos/reader',allow('driver','atu'),(req,res)=>res.json({...reader.state(),selectionId:core.state().selected?.id??null,cardPaymentEnabled,mobileRecentlySeen:lastMobileActivity!==null&&Date.now()-lastMobileActivity<12000}));
 app.post('/api/pos/reader/fare',allow('driver','atu'),route(async(req,res)=>{
  if(!reader.state().connected)fail('Arduino desconectado. Conecta el lector para cobrar.',409);
  if(!core.state().fares.includes(req.body.amountCents))fail('Tarifa inválida.');
  await reader.rearm();
  res.json(core.selectFare(req.body.amountCents));
 }));
 app.post('/api/pos/reader/configure',allow('driver','atu'),route(async(req,res)=>{
  const port=req.body?.port;
  if(typeof port!=='string'||!/^COM[1-9]\d{0,2}$/i.test(port))fail('Indica un puerto de Windows, por ejemplo COM3.');
  if(changingReader)fail('El lector ya se está configurando.',409);
  changingReader=true;
  try{
   await reader.close();
   reader=makeReader(port);
   await reader.start();
   core.db.prepare('INSERT INTO pos_reader_config VALUES(1,?) ON CONFLICT(id) DO UPDATE SET port=excluded.port').run(port);
   res.json(reader.state());
  }finally{changingReader=false;}
 }));
 app.post('/api/pos/reader/authenticate',allow('driver','atu'),route(async(req,res)=>{
  const selection=core.state().selected;
  const challenge=accountAPI.hce.challenge(req.user.email,req.body.credentialId);
  res.json(await reader.authenticate(challenge,signature=>{
   const proof=accountAPI.hce.confirm(req.user.email,challenge.id,signature);
   if(!enableHcePayments)return proof;
   const account=core.accounts.resolveCredential('virtual',challenge.credentialId);
   const requestId=`hce_${proof.proofId.replaceAll('-','')}`;
   try{
    const payment=core.pay({requestId,selectionId:challenge.selectionId,passengerId:account.id,actor:req.user.email,method:'ANDROID_HCE'});
    return{...proof,payment,receipt:()=>accountAPI.hce.paymentReceipt(challenge,payment)};
   }catch(error){
    if(error.code!=='INSUFFICIENT_BALANCE')throw error;
    core.accounts.audit(req.user.email,'PAYMENT_REJECTED',requestId,{passengerId:account.id,selectionId:challenge.selectionId,code:error.code});
    const quote=core.accounts.quote(account.id,selection.amountCents,{routeId:selection.routeId});
    return{...proof,payment:{...quote,id:requestId,status:'DECLINED',name:account.name,profile:account.profile,code:error.code,message:error.message}};
   }
  }));
 }));
 app.post('/api/pos/reader/card-payment',allow('driver','atu'),route(async(req,res)=>{
  if(!cardPaymentEnabled)fail('Pago con tarjeta física deshabilitado.',409);
  const event=reader.state().event;
  if(!event||event.type!=='physical'||req.body.eventId!==event.id)fail('Acerca de nuevo la tarjeta al lector.',409);
  const requestId=`card_${event.id.replace(/[^A-Za-z0-9_-]/g,'_')}`;
  const previous=core.db.prepare('SELECT response FROM receipts WHERE key=?').get(`pay:${requestId}`);
  if(previous){
   const payment=JSON.parse(previous.response);
   try{await reader.signalPayment(payment.status==='APPROVED');}catch(error){payment.indicatorError=`Pago ${payment.status==='APPROVED'?'aprobado':'rechazado'}, pero falló el LED: ${error.message}`;}
   res.json(payment);return;
  }
  if(event.expired)fail('La lectura venció. Acerca de nuevo la tarjeta.',409);
  const selected=core.state().selected;
  if(!selected)fail('Selecciona una tarifa antes de cobrar.',409);
  const account=core.accounts.resolveCredential('physical',event.identifier);
  try{
   const payment=core.pay({requestId,selectionId:selected.id,passengerId:account.id,actor:req.user.email,method:'MIFARE_UID_LAB',credentialUid:event.identifier});
   try{await reader.signalPayment(true);}catch(error){payment.indicatorError=`Pago aprobado, pero no se pudo encender el LED: ${error.message}`;}
   res.json(payment);
  }catch(error){
   if(error.code!=='INSUFFICIENT_BALANCE')throw error;
   const quote=core.accounts.quote(account.id,selected.amountCents,{routeId:selected.routeId});
   const balanceCents=core.db.prepare('SELECT balance_cents FROM passengers WHERE id=?').get(account.id).balance_cents;
   core.accounts.audit(req.user.email,'PAYMENT_REJECTED',requestId,{passengerId:account.id,amountCents:quote.amountCents,code:error.code});
   let indicatorError;
   try{await reader.signalPayment(false);}catch(signalError){indicatorError=`No se pudo encender el LED rojo: ${signalError.message}`;}
   res.json({id:requestId,requestId,status:'DECLINED',code:error.code,message:error.message,passengerId:account.id,name:account.name,
    baseFareCents:selected.amountCents,profile:account.profile,amountCents:quote.amountCents,balanceCents,method:'MIFARE_UID_LAB',occurredAt:new Date().toISOString(),...(indicatorError?{indicatorError}:{})});
  }
 }));
 app.post('/api/pos/reader/rearm',allow('driver','atu'),route(async(req,res)=>res.json(await reader.rearm())));
 app.get('/downloads/sire-demo.apk',(req,res)=>{const apk=path.join(ROOT,'nfc-lab/android/app/build/outputs/apk/debug/app-debug.apk');if(!fs.existsSync(apk))return res.status(404).send('APK pendiente de compilación');res.download(apk,'SIRE-Demo-Universitaria.apk');});
 const profiles=()=>core.db.prepare('SELECT id,name,profile,balance_cents AS balanceCents FROM passengers ORDER BY name').all();
 const payments=()=>core.db.prepare("SELECT response FROM receipts WHERE key LIKE 'pay:%' ORDER BY rowid DESC LIMIT 1000").all().map(r=>JSON.parse(r.response));
 app.get('/api/admin/dashboard',allow('atu','empresa','inspector'),(req,res)=>{const history=payments();res.json({role:req.user.role,company:'El Tigrillo',routeId:'1287',payments:history,profiles:req.user.role==='atu'?profiles():[],totalCents:history.reduce((sum,p)=>sum+p.amountCents,0),count:history.length,selected:core.state().selected});});
 app.get('/api/profiles',allow('atu'),(req,res)=>res.json(profiles()));
 app.post('/api/profiles',allow('atu'),route((req,res)=>{const {name,profile}=req.body;if(typeof name!=='string'||!name.trim()||name.length>80||!['regular','universitario'].includes(profile))fail('Perfil invalido');const id=randomUUID();core.db.prepare('INSERT INTO passengers VALUES(?,?,?,?,?)').run(id,name.trim(),profile,`LAN-${id}`,0);core.notify();res.status(201).json({id,name:name.trim(),profile,balanceCents:0});}));
 app.patch('/api/profiles/:id',allow('atu'),route((req,res)=>{core.accounts.setProfile(req.params.id,req.body.profile,req.user.email,req.body.reason||'Aprobación ATU en laboratorio');core.notify();res.json(profiles());}));
 async function proxy(pathname){const state=core.state();const response=await fetch(new URL(pathname,state.tracking.apiBaseUrl||state.trackingConfig.baseUrl),{redirect:'error',signal:AbortSignal.timeout(4000)});if(!response.ok)fail(`Simulador HTTP ${response.status}`,502);return response.json();}
 app.get('/api/fleet/tigrillo',allow('atu','empresa','inspector','driver'),route(async(req,res)=>{const direction=req.query.direction||'A';if(!['A','B'].includes(direction))fail('Sentido invalido');const body=await proxy(`/api/v1/buses?direction=${direction}`),buses=Array.isArray(body)?body:body.buses;if(!Array.isArray(buses))fail('Respuesta de flota invalida',502);const vehicles=buses.filter(b=>b.position).map(b=>{const {lat,lon}=b.position;if(typeof b.bus_id!=='string'||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)fail('Coordenadas invalidas',502);return{id:b.bus_id,latitude:lat,longitude:lon,status:b.status,speedKmh:b.speed_kmh,nextStop:b.next_stop,etaSeconds:b.eta_next_stop_s};});res.json({vehicles,fetchedAt:new Date().toISOString()});}));
 app.get('/api/route/tigrillo',allow('atu','empresa','inspector'),route(async(req,res)=>{const d=req.query.direction||'A';if(!['A','B'].includes(d))fail('Sentido invalido');res.json(await proxy(`/api/v1/route/geojson?direction=${d}`));}));
 const admin=path.join(ROOT,'sire-admin/dist'),pos=path.join(ROOT,'sire-pos/dist');
 app.get('/',(req,res)=>res.redirect('/admin/'));
 app.use('/admin',express.static(admin));app.get(['/admin','/admin/*'],(req,res)=>{if(!fs.existsSync(path.join(admin,'index.html')))return res.status(503).send('Ejecuta npm run build en sire-admin');res.sendFile(path.join(admin,'index.html'));});
 app.use('/pos',express.static(pos));app.get(['/pos','/pos/*'],(req,res)=>{if(!fs.existsSync(path.join(pos,'index.html')))return res.status(503).send('Ejecuta npm run build en sire-pos');res.sendFile(path.join(pos,'index.html'));});
 app.use((req,res)=>res.status(404).json({error:'Ruta inexistente'}));app.use((error,req,res,next)=>{if(res.headersSent)return next(error);res.status(error.status||500).json({error:error.message});});
 let listener;
 return {app,core,get reader(){return reader;},start(port=3001){return new Promise((resolve,reject)=>{listener=app.listen(port,'0.0.0.0',()=>{core.start();void reader.start();resolve(listener);});listener.once('error',reject);});},async close(){await reader.close();await core.close();if(listener){listener.closeAllConnections();await new Promise(resolve=>listener.close(resolve));}}};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const service=createLANServer(),port=Number(process.env.PORT||3001);await service.start(port);console.log(`Admin http://localhost:${port}/admin/ | POS http://localhost:${port}/pos/ | Pagos HCE: ${service.reader.state().paymentEnabled?'HABILITADOS':'deshabilitados'}`);
 for(const addresses of Object.values(os.networkInterfaces()))for(const a of addresses||[])if(a.family==='IPv4'&&!a.internal&&isLAN(a.address))console.log(`LAN http://${a.address}:${port}/admin/`);
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>service.close().then(()=>process.exit(0)));
}
