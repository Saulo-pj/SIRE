import { networkInterfaces } from 'node:os';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { isIP } from 'node:net';
const addresses = Object.entries(networkInterfaces()).flatMap(([name, items]) => items.filter(a => a.family === 'IPv4' && !a.internal).map(a => ({ name, ip: a.address })));
const selected = process.argv[2] || (addresses.length === 1 ? addresses[0].ip : null);
if (!selected || isIP(selected) !== 4) {
  console.table(addresses); console.error('Uso: node scripts/configure-lan.mjs 192.168.x.x'); process.exit(1);
}
const root = new URL('../', import.meta.url), apiUrl = `http://${selected}:5000`;
for (const name of ['sire-pos', 'sire-admin']) {
  const file = new URL(`${name}/.env`, root);
  const prior = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const next = /^VITE_API_URL=.*$/m.test(prior) ? prior.replace(/^VITE_API_URL=.*$/m, `VITE_API_URL=${apiUrl}`) : `VITE_API_URL=${apiUrl}\n${prior}`;
  writeFileSync(file, next);
}
const file = new URL('sire-mobile/app.json', root), config = JSON.parse(readFileSync(file, 'utf8'));
config.expo.extra = { ...config.expo.extra, apiUrl }; writeFileSync(file, JSON.stringify(config, null, 2) + '\n');
console.log(`API configurada: ${apiUrl}. Reinicia Vite y Expo. No se cambió ningún UID.`);
