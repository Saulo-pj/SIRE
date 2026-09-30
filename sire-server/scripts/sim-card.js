import { loadEnvFile } from 'node:process';
import { demoSession } from '../../scripts/demo-auth.mjs';
try { loadEnvFile(new URL('../.env', import.meta.url)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
let session;
try {
  session = await demoSession(`${process.env.API_URL || `http://127.0.0.1:${process.env.PORT || 5000}`}/api`, 'chofer@sire.pe', 'pos');
  const result = await session.call('/pay', { cardId: process.argv[2] || process.env.CARD_UID_SAULO || '868413-59511-6542', source: 'card' });
  console.log(JSON.stringify(result, null, 2));
} catch (e) { console.error('No se pudo realizar el ensayo:', e.message); process.exitCode = 1; }
finally { if (session) await session.close().catch(e => console.error('No se pudo revocar la sesión de ensayo:', e.message)); }
