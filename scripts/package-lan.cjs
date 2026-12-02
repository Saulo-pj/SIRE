process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL='0';
const fs=require('node:fs'),path=require('node:path');
const esbuild=require('../sire-pos/node_modules/esbuild');
const {build,Platform}=require('../sire-pos/node_modules/electron-builder');
const ROOT=path.resolve(__dirname,'..'),SERVER_VERSION='2.1.7',POS_VERSION=require('../sire-pos/package.json').version,STAGE=path.join(ROOT,'.lan-build'),OUT=path.join(ROOT,'entregables/instaladores-lan'),simulator=path.resolve(ROOT,'../tigrillo-sim/tigrillo-sim');
const serialBinary=path.join(ROOT,'sire-server/node_modules/@serialport/bindings-cpp/prebuilds/win32-x64/@serialport+bindings-cpp.node');
function copy(a,b){fs.mkdirSync(path.dirname(b),{recursive:true});fs.cpSync(a,b,{recursive:true});}
function json(file,value){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(value,null,2));}
async function main(){
 const clientOnly=process.argv.includes('--client-only');
 if(!clientOnly)for(const file of ['sire-admin/dist/index.html','sire-pos/dist/index.html'])if(!fs.existsSync(path.join(ROOT,file)))throw new Error('Falta compilar '+file);
 for(const kind of clientOnly?['client']:process.argv.includes('--server-only')?['server']:['server','client']){
  const dir=path.join(STAGE,kind);copy(path.join(ROOT,'packaging',kind),dir);
  json(path.join(dir,'package.json'),{name:kind==='server'?'sire-servidor-lan':'sire-pos-lan',version:kind==='server'?SERVER_VERSION:POS_VERSION,description:'SIRE LAN Windows',author:'SIRE',main:'main.cjs',private:true});
  if(kind==='server'){
   await esbuild.build({entryPoints:[path.join(ROOT,'sire-server/server.js')],outfile:path.join(dir,'runtime/backend.mjs'),bundle:true,platform:'node',format:'esm',target:'node24',banner:{js:"import { createRequire as __makeRequire } from 'node:module'; const require = __makeRequire(import.meta.url);"},define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'windows-serial-binding',setup(build){
    build.onLoad({filter:/[\\/]bindings-cpp[\\/]dist[\\/]serialport-bindings\.js$/},()=>({contents:"exports.binding = require(require('node:path').join(process.resourcesPath, 'serialport.node'));"}));
   }}]});
   copy(path.join(ROOT,'sire-admin/dist'),path.join(dir,'sire-admin/dist'));
   copy(path.join(ROOT,'sire-pos/dist'),path.join(dir,'sire-pos/dist'));
   copy(path.join(simulator,'server'),path.join(dir,'simulator/server'));
   copy(path.join(simulator,'data'),path.join(dir,'simulator/data'));
   if(fs.existsSync(path.join(simulator,'web')))copy(path.join(simulator,'web'),path.join(dir,'simulator/web'));
   copy(path.join(ROOT,'sire-mobile/assets/icono.png'),path.join(dir,'assets/icon.png'));
  }
  const result=await build({projectDir:dir,targets:Platform.WINDOWS.createTarget(['nsis']),publish:'never',config:{appId:kind==='server'?'pe.sire.servidor.lan':'pe.sire.pos.lan',productName:kind==='server'?'SIRE Servidor LAN':'SIRE POS LAN',electronVersion:'42.0.0',asar:true,compression:'store',npmRebuild:false,directories:{output:path.join(OUT,kind)},files:['**/*','!**/*.test.*'],extraResources:kind==='server'?[{from:serialBinary,to:'serialport.node'}]:[],win:{target:[{target:'nsis',arch:['x64']}],signAndEditExecutable:false},artifactName:kind==='server'?'Sire-Servidor-LAN-${version}.${ext}':'Sire-POS-LAN-${version}.${ext}',nsis:{oneClick:false,perMachine:false,allowToChangeInstallationDirectory:true,createDesktopShortcut:true,createStartMenuShortcut:true,deleteAppDataOnUninstall:false}}});
  console.log(kind,result.join('\n'));
 }
}
main().catch(error=>{console.error(error);process.exit(1);});
