import os from 'node:os';
import {createLANServer} from './server.js';
process.env.SIRE_DEMO_MODE='true';
process.env.SIRE_ALLOW_UNAUTHENTICATED_DEMO='true';
const service=createLANServer(process.env.SIRE_DEMO_DATA_DIR?{directory:process.env.SIRE_DEMO_DATA_DIR}:{});
const port=Number(process.env.PORT||3001);
try{
 await service.start(port);
 const response=await fetch(`http://127.0.0.1:${port}/api/local-driver`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'demo',enabled:true})});
 if(!response.ok)throw new Error('No se pudo activar el recorrido demo');
 console.log(`SIRE DEMO | POS http://localhost:${port}/pos/ | Admin http://localhost:${port}/admin/`);
 for(const a of Object.values(os.networkInterfaces()).flat())if(a?.family==='IPv4'&&!a.internal)console.log(`Android: http://${a.address}:${port}/downloads/sire-demo.apk | URL en Perfil: http://${a.address}:${port}`);
 console.log('Saldo simulado persistente. Sin Arduino/COM3. HCE sigue experimental. Ctrl+C para detener.');
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>service.close().then(()=>process.exit(0)));
}catch(error){console.error(error.code==='EADDRINUSE'?`Puerto ${port} ocupado: usa el servidor existente o detén su terminal antes de iniciar otra instancia.`:error.message);process.exitCode=1;await service.close().catch(()=>{});}
