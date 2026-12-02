const path = require('node:path');
const { PaymentQueue } = require('./payment-queue.cjs');
if (!process.env.SIRE_POS_TOKEN) throw new Error('Falta SIRE_POS_TOKEN');
const queue = new PaymentQueue({
  directory: process.env.SIRE_POS_DATA_DIR || path.join(process.env.LOCALAPPDATA || process.cwd(), 'Sire', 'POS'),
  serverUrl: process.env.SIRE_SERVER_URL || 'http://127.0.0.1:5000',
  token: process.env.SIRE_POS_TOKEN,
  deviceId: process.env.SIRE_POS_DEVICE_ID || 'POS-1287-001'
});
if (process.argv.includes('--charge')) console.log(queue.enqueue({ cardId: '112233-44556-7788', amountCents: 250 }));
console.table(queue.list());
queue.start();
console.log('POS activo. Ctrl+C para salir. --charge crea un cobro nuevo.');
for (const signal of ['SIGINT','SIGTERM']) process.once(signal, async () => { await queue.stop(); process.exit(0); });
