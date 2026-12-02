import Constants from 'expo-constants';
export function validateLanOrigin(value) {
 const url=new URL(value),p=url.hostname.split('.').map(Number);
 const ipv4=p.length===4&&p.every(n=>Number.isInteger(n)&&n>=0&&n<=255);
 if(!ipv4||!(p[0]===10||(p[0]===172&&p[1]>=16&&p[1]<=31)||(p[0]===192&&p[1]===168))||!['http:','https:'].includes(url.protocol)||url.username||url.password)throw new Error('Ingresa la IP privada del servidor, por ejemplo http://192.168.1.20:5000');
 return url.origin;
}
export let API_URL=validateLanOrigin(process.env.EXPO_PUBLIC_API_URL||Constants.expoConfig?.extra?.apiUrl||'http://192.168.1.20:5000');
export function setLanOrigin(value){API_URL=validateLanOrigin(value);return API_URL;}
