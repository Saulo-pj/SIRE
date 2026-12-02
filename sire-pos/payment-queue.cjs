const { DatabaseSync } = require('node:sqlite');
const { randomUUID } = require('node:crypto');
const { mkdirSync } = require('node:fs');
const path = require('node:path');

class PaymentQueue {
  constructor({ directory, serverUrl, token, deviceId = 'POS-1287-001' }) {
    mkdirSync(directory, { recursive: true });
    this.db = new DatabaseSync(path.join(directory, 'payments.sqlite'));
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS queue (
        id TEXT PRIMARY KEY, payload TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
        next_at INTEGER NOT NULL DEFAULT 0, error TEXT, ack TEXT,
        created_at INTEGER NOT NULL
      );`);
    this.url = new URL('/api/pos/payments', serverUrl);
    this.token = token; this.deviceId = deviceId;
    this.stopped = true; this.flight = null;
  }
  enqueue({ cardId, amountCents, routeId = '1287' }) {
    if (typeof cardId !== 'string' || !cardId.trim() || !Number.isSafeInteger(amountCents) || amountCents < 1 || amountCents > 10000 || routeId !== '1287') throw new Error('Pago inválido');
    const id = randomUUID();
    const payload = { id, deviceId: this.deviceId, cardId, amountCents, routeId, occurredAt: new Date().toISOString() };
    this.db.prepare('INSERT INTO queue(id,payload,created_at) VALUES(?,?,?)').run(id, JSON.stringify(payload), Date.now());
    return { id, status: 'pending' };
  }
  list() { return this.db.prepare('SELECT id,status,attempts,error,ack FROM queue ORDER BY created_at').all(); }
  sync() {
    if (this.flight) return this.flight;
    this.flight = this.flush().finally(() => { this.flight = null; });
    return this.flight;
  }
  async flush() {
    const rows = this.db.prepare("SELECT * FROM queue WHERE status='pending' AND next_at<=? ORDER BY created_at LIMIT 50").all(Date.now());
    for (const row of rows) {
      try {
        const response = await fetch(this.url, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.token}`, 'Idempotency-Key': row.id }, body: row.payload
        });
        if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { permanent: [400,409,422].includes(response.status) });
        const ack = await response.json();
        if (ack.id !== row.id || ack.status !== 'accepted' || !['APPROVED','REJECTED'].includes(ack.paymentStatus)) throw new Error('ACK inválido');
        this.db.prepare('UPDATE queue SET status=?,ack=?,error=NULL WHERE id=?').run(ack.paymentStatus === 'APPROVED' ? 'synced' : 'rejected', JSON.stringify(ack), row.id);
      } catch (error) {
        const attempts = row.attempts + 1;
        const delay = Math.min(300000, 1000 * 2 ** Math.min(attempts, 8)) + Math.floor(Math.random() * 1000);
        this.db.prepare('UPDATE queue SET status=?,attempts=?,next_at=?,error=? WHERE id=?').run(error.permanent ? 'rejected' : 'pending', attempts, Date.now() + delay, error.message, row.id);
      }
    }
  }
  start() {
    if (!this.stopped) return;
    this.stopped = false;
    const tick = async () => {
      try { await this.sync(); } catch (e) { console.error(e.message); }
      finally { if (!this.stopped) this.timer = setTimeout(tick, 3000); }
    };
    void tick();
  }
  async stop() { this.stopped = true; clearTimeout(this.timer); await this.flight; this.db.close(); }
}
module.exports = { PaymentQueue };
