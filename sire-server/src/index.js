import { loadEnvFile } from 'node:process';
import { networkInterfaces } from 'node:os';
import { createEngine } from './engine.js';
import { createApp } from './app.js';
import { startSerial } from './serial.js';
import { createAuth } from './auth.js';
import { createPostgresPersistence } from './postgres.js';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
try { loadEnvFile(new URL('../.env', import.meta.url)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
const engine = createEngine(process.env);
engine.events.on('validation', v => console.log(`[Cobro] ${v.status} · ${v.source} · ${v.passenger ?? v.cardId} · S/ ${v.fare.final.toFixed(2)} · ${v.reason ?? v.operationNo}`));
const port = Number(process.env.PORT || 5000);
const dataDirectory = process.env.SIRE_DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || fileURLToPath(new URL('../data/', import.meta.url));
const auth = createAuth({ file: process.env.DATABASE_URL ? undefined : join(dataDirectory, 'auth.json'), env: process.env });
const persistence = process.env.DATABASE_URL ? await createPostgresPersistence({ connectionString: process.env.DATABASE_URL, engine, auth }) : null;
const server = createApp(engine, auth, persistence).listen(port, '0.0.0.0', () => {
  console.log(`SIRE demo: http://localhost:${port} · Persistencia: ${persistence ? 'PostgreSQL' : 'memoria'}`);
  for (const entries of Object.values(networkInterfaces())) for (const address of entries ?? []) if (address.family === 'IPv4' && !address.internal) console.log(`LAN / iPhone: http://${address.address}:${port}`);
  if (!process.env.CARD_UID_SAULO) console.warn('[Semilla] CARD_UID_SAULO vacío. Configura tu UID físico; la tarjeta virtual de Saulo ya funciona.');
});
server.on('error', e => { console.error(`[Servidor] ${e.message}`); process.exitCode = 1; });
await startSerial(engine, process.env.SERIAL_PORT);
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
  server.close(async () => {
    await persistence?.close();
    process.exit(0);
  });
  server.closeAllConnections();
});
