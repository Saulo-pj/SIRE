import fs from 'node:fs';
import {isIP} from 'node:net';
const ip=process.argv[2],parts=ip?.split('.').map(Number);
if(isIP(ip||'')!==4||!(parts[0]===10||(parts[0]===172&&parts[1]>=16&&parts[1]<=31)||(parts[0]===192&&parts[1]===168)))throw new Error('Usa una IPv4 privada LAN');
const file=new URL('app.json',import.meta.url),p=JSON.parse(fs.readFileSync(file,'utf8'));p.expo.extra.posUrl='http://'+ip+':3001';fs.writeFileSync(file,JSON.stringify(p,null,2)+'\n');console.log(p.expo.extra.posUrl);
