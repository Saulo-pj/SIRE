import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createLANServer} from '../sire-server/server.js';

const root=fileURLToPath(new URL('../',import.meta.url));
const port=Number(process.env.PORT||3033);
if(!Number.isInteger(port)||port<1||port>65535)throw new Error('PORT inválido');
const service=createLANServer({directory:path.join(root,'nfc-lab/data/pos'),demoAccess:false,serialPort:process.env.SIRE_SERIAL_PORT||'COM6'});
await service.start(port);
console.log(`SIRE POS NFC: http://localhost:${port}/pos/`);
console.log('Lectura física de diagnóstico; no se realizan cobros al acercar el teléfono.');
console.log('Abre el POS, inicia sesión como conductor y pulsa Preparar lectura.');
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>service.close().then(()=>process.exit(0)));
