const {app,BrowserWindow,ipcMain,Menu}=require('electron');
const fs=require('node:fs');const path=require('node:path');
let win,config,allowedOrigin='';
const configFile=()=>path.join(app.getPath('userData'),'connection.json');
function validate(value){const u=new URL(value),p=u.hostname.split('.').map(Number);const local=u.hostname==='localhost'||u.hostname==='127.0.0.1'||(p.length===4&&p.every(n=>Number.isInteger(n)&&n>=0&&n<=255)&&(p[0]===10||(p[0]===172&&p[1]>=16&&p[1]<=31)||(p[0]===192&&p[1]===168)));if(!local||!['http:','https:'].includes(u.protocol)||u.username||u.password)throw new Error('Usa http://IP_PRIVADA_DEL_SERVIDOR:3001');return u.origin;}
function readConfig(){try{return{serverUrl:validate(JSON.parse(fs.readFileSync(configFile(),'utf8')).serverUrl)};}catch{return{serverUrl:'http://127.0.0.1:3001'};}}
async function check(value){const origin=validate(value);const response=await fetch(origin+'/api/health',{redirect:'error',signal:AbortSignal.timeout(4000)});if(!response.ok)throw new Error(`Servidor HTTP ${response.status}`);const health=await response.json();if(health.mode!=='LAN'||health.storage!=='SQLite')throw new Error('Esta direccion no corresponde al servidor SIRE LAN');return origin;}
async function showConfig(){allowedOrigin='';await win.loadFile(path.join(__dirname,'connect.html'));}
async function connect(value){const origin=await check(value);config={serverUrl:origin};fs.mkdirSync(app.getPath('userData'),{recursive:true});const temp=configFile()+'.tmp';fs.writeFileSync(temp,JSON.stringify(config));fs.renameSync(temp,configFile());allowedOrigin=origin;setTimeout(()=>win.loadURL(origin+'/pos/').catch(()=>showConfig()),50);return{ok:true};}
if(!app.requestSingleInstanceLock())app.quit();else{
 app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus();}});
 app.whenReady().then(async()=>{
  config=readConfig();win=new BrowserWindow({width:1360,height:940,minWidth:820,minHeight:650,title:'SIRE POS LAN',backgroundColor:'#F2F6F3',webPreferences:{preload:path.join(__dirname,'preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,autoplayPolicy:'no-user-gesture-required'}});
  Menu.setApplicationMenu(null);
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',(event,url)=>{try{const u=new URL(url);if(u.origin!==allowedOrigin||!u.pathname.startsWith('/pos/'))event.preventDefault();}catch{event.preventDefault();}});
  const guard=event=>{if(event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||!event.senderFrame.url.startsWith('file:'))throw new Error('Origen no autorizado');};
  ipcMain.handle('client:config',event=>{guard(event);return config;});ipcMain.handle('client:connect',async(event,value)=>{guard(event);try{return await connect(value);}catch(e){return{ok:false,error:e.name==='TimeoutError'?'No responde el servidor. Revisa la IP, Wi-Fi y firewall.':e.message};}});
  ipcMain.handle('client:settings',async(event,value)=>{
   if(event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||event.senderFrame.url!==allowedOrigin+'/pos/')throw new Error('Origen no autorizado');
   try{return await connect(value);}catch(e){return{ok:false,error:e.message};}
  });
  try{await connect(config.serverUrl);}catch{await showConfig();}
 });app.on('window-all-closed',()=>app.quit());
}
