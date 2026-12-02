const {app,BrowserWindow,ipcMain,Tray,Menu,nativeImage,shell}=require('electron');
const path=require('node:path');
const fs=require('node:fs');
const os=require('node:os');
const {pathToFileURL}=require('node:url');
let win,tray,backend,simulator,stopping=false,exitReady=false;
const info={ready:false,error:null,port:3001,simulatorPort:8002,ownedSimulator:false};
const dataPath=()=>process.env.SIRE_SMOKE_DATA||path.join(app.getPath('userData'),'data');
async function get(url){return fetch(url,{redirect:'error',signal:AbortSignal.timeout(2000)});}
function snapshot(){return {...info,storage:dataPath(),addresses:Object.values(os.networkInterfaces()).flat().filter(a=>a?.family==='IPv4'&&!a.internal&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)).map(a=>`http://${a.address}:3001`),local:'http://127.0.0.1:3001'};}
async function start({smoke=false}={}){
 const module=await import(pathToFileURL(path.join(__dirname,'runtime/backend.mjs')).href);
 const {createServer}=require('./simulator/server/index.cjs');
 let simURL='http://127.0.0.1:8002';
 let exists=false;if(!smoke){try{const r=await get(simURL+'/api/v1/route');exists=r.ok;}catch{}}
 if(!exists){simulator=createServer({host:'127.0.0.1',port:smoke?0:8002,dataDir:path.join(dataPath(),'simulator')});const address=await simulator.start();simURL=`http://127.0.0.1:${address.port}`;info.ownedSimulator=true;}
 backend=module.createLANServer({directory:path.join(dataPath(),'sire'),simulator:simURL});
 const listener=await backend.start(smoke?0:3001);info.port=listener.address().port;info.ready=true;info.simulatorURL=simURL;
 return listener;
}
async function stop(){if(stopping)return;stopping=true;try{if(backend)await backend.close();if(simulator){simulator.server.closeAllConnections();await new Promise(r=>simulator.server.close(r));}}finally{info.ready=false;exitReady=true;}}
async function smoke(){
 process.env.DEMO_PASSWORD='SireDemo2026!';const listener=await start({smoke:true}),base=`http://127.0.0.1:${listener.address().port}`;
 const api=async(url,body,token)=>{const r=await fetch(base+url,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:`Bearer ${token}`}:{})},body:body?JSON.stringify(body):undefined});if(!r.ok)throw new Error(`HTTP ${r.status} ${url}`);return r.json();};
 const admin=await get(base+'/admin/');const html=await admin.text();if(!admin.ok||!html.includes('/admin/assets/'))throw new Error('Admin no empaquetado correctamente');
 const pos=await get(base+'/pos/');if(!pos.ok)throw new Error('POS no empaquetado');
 async function token(email,client){const login=await api('/api/auth/login',{email,password:'SireDemo2026!',client});return (await api('/api/auth/setup-pin',{enrollmentToken:login.enrollmentToken,pin:'246810'})).accessToken;}
 const driver=await token('chofer@sire.pe','pos'),passenger=await token('saulo@sire.pe','mobile'),administrator=await token('atu@sire.pe','admin');
 const reader=await api('/api/pos/reader',undefined,driver);if(/serialport\.node|Cannot find module|__dirname/.test(reader.error||''))throw new Error(reader.error);
 const before=(await api('/api/me/dashboard',undefined,passenger)).account.balanceCents;
 const fare=await api('/api/local-fare',{amountCents:150},driver);const payment=await api('/api/local-pay',{requestId:'installer-smoke-payment',passengerId:'saulo-demo',selectionId:fare.selected.id},driver);if(payment.amountCents!==75)throw new Error('Descuento incorrecto');
 const mobile=await api('/api/me/dashboard',undefined,passenger);if(mobile.account.balanceCents!==before-75||mobile.history[0]?.id!==payment.id)throw new Error('La app no recibió el cobro');
 const dashboard=await api('/api/admin/dashboard',undefined,administrator);if(dashboard.totalCents!==75)throw new Error('Admin y POS no comparten datos');
 fs.writeFileSync(path.join(dataPath(),'smoke-result.json'),JSON.stringify({ok:true,admin:true,pos:true,paymentCents:payment.amountCents,dashboardTotalCents:dashboard.totalCents,simulatorIncluded:info.ownedSimulator},null,2));await stop();app.exit(0);
}
if(!app.requestSingleInstanceLock())app.quit();else{
 app.on('second-instance',()=>{if(win){win.show();win.focus();}});
 app.whenReady().then(async()=>{
  if(process.argv.includes('--smoke')){try{await smoke();}catch(e){fs.mkdirSync(dataPath(),{recursive:true});fs.writeFileSync(path.join(dataPath(),'smoke-error.txt'),e.stack);await stop();app.exit(1);}return;}
  win=new BrowserWindow({width:880,height:720,minWidth:720,minHeight:600,title:'SIRE Servidor LAN',autoHideMenuBar:true,backgroundColor:'#F2F6F3',icon:path.join(__dirname,'assets/icon.png'),webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',event=>event.preventDefault());
  const guard=event=>{if(event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||!event.senderFrame.url.startsWith('file:'))throw new Error('Origen no autorizado');};
  ipcMain.handle('server:status',event=>{guard(event);return snapshot();});
  ipcMain.handle('server:open',(event,view)=>{guard(event);if(!['admin','pos'].includes(view))throw new Error('Vista invalida');return shell.openExternal(`http://127.0.0.1:3001/${view}/`);});
  ipcMain.handle('server:simulate',async event=>{guard(event);if(!info.ready)throw new Error('Servidor no iniciado');const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());const r=await fetch(info.simulatorURL+'/api/v1/simulation',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({at:day+'T07:30:00-05:00',speed:60,running:true}),signal:AbortSignal.timeout(3000)});if(!r.ok)throw new Error('No se pudo iniciar el reloj del simulador');return{ok:true};});
  ipcMain.handle('server:quit',event=>{guard(event);app.quit();});
  await win.loadFile(path.join(__dirname,'index.html'));
  const icon=nativeImage.createFromPath(path.join(__dirname,'assets/icon.png')).resize({width:16,height:16});tray=new Tray(icon);tray.setToolTip('SIRE Servidor LAN');tray.setContextMenu(Menu.buildFromTemplate([{label:'Abrir servidor SIRE',click:()=>win.show()},{label:'Salir y detener servidor',click:()=>app.quit()}]));tray.on('double-click',()=>win.show());
  win.on('close',event=>{if(!stopping){event.preventDefault();win.hide();}});
  try{await start();}catch(e){info.error=e.code==='EADDRINUSE'?'El puerto 3001 u 8002 esta ocupado. Cierra el servidor anterior y vuelve a abrir esta app.':e.message;}
 }).catch(e=>{require('electron').dialog.showErrorBox('SIRE Servidor LAN',e.message);app.quit();});
 app.on('before-quit',event=>{if(exitReady)return;event.preventDefault();stop().finally(()=>app.exit(0));});
}
