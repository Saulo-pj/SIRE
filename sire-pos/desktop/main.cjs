const {app,BrowserWindow}=require('electron');
const path=require('node:path');
let win,timer;
if(!app.requestSingleInstanceLock())app.quit();else{
 app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus();}});
 app.whenReady().then(()=>{
  win=new BrowserWindow({width:1360,height:940,minWidth:820,minHeight:650,title:'SIRE POS LAN',backgroundColor:'#F2F6F3',autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',(event,url)=>{if(!url.startsWith('http://127.0.0.1:3001/pos/'))event.preventDefault();});
  async function connect(){if(!win||win.isDestroyed())return;try{await win.loadURL('http://127.0.0.1:3001/pos/');}catch{await win.loadFile(path.join(__dirname,'connecting.html'));timer=setTimeout(connect,3000);}}
  void connect();
 });app.on('window-all-closed',()=>{clearTimeout(timer);app.quit();});
}
