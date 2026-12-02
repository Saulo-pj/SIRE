import { readFile } from 'node:fs/promises';
import { Pool } from 'pg';

const migration = new URL('../migrations/001_runtime_state.sql', import.meta.url);
const saveQuery = `
  INSERT INTO sire_runtime_state (singleton, payload, updated_at)
  VALUES (true, $1::jsonb, now())
  ON CONFLICT (singleton) DO UPDATE
  SET payload = EXCLUDED.payload, updated_at = now()
`;

export async function createPostgresPersistence({ connectionString, engine, auth }) {
  const pool = new Pool({ connectionString, max: 4 });
  const client = await pool.connect();
  let startupError;
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['sire-runtime-state']);
    await client.query(await readFile(migration, 'utf8'));
    const { rows } = await client.query('SELECT payload FROM sire_runtime_state WHERE singleton = true FOR UPDATE');
    if (rows.length) {
      const payload = rows[0].payload;
      if (payload.version !== 1) throw new Error('Versión de estado PostgreSQL no compatible');
      engine.restore(payload.engine);
      auth.restore(payload.auth);
    } else {
      const payload = { version: 1, engine: engine.snapshot(), auth: auth.snapshot() };
      await client.query(saveQuery, [JSON.stringify(payload)]);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    startupError = error;
  } finally {
    client.release();
  }
  if (startupError) {
    await pool.end();
    throw startupError;
  }

  let queue = Promise.resolve();
  function mutate(action, { persistOnError = false } = {}) {
    const operation = queue.then(async () => {
      const before = { engine: engine.snapshot(), auth: auth.snapshot() };
      let value, actionError;
      try { value = action(); } catch (error) { actionError = error; }
      if (actionError && !persistOnError) {
        engine.restore(before.engine);
        auth.restore(before.auth);
        throw actionError;
      }
      try {
        const payload = { version: 1, engine: engine.snapshot(), auth: auth.snapshot() };
        await pool.query(saveQuery, [JSON.stringify(payload)]);
      } catch (error) {
        engine.restore(before.engine);
        auth.restore(before.auth);
        throw error;
      }
      if (actionError) throw actionError;
      return value;
    });
    queue = operation.catch(() => {});
    return operation;
  }

  async function health() {
    await pool.query('SELECT 1');
    return true;
  }

  async function close() {
    await queue;
    await pool.end();
  }

  return { mutate, health, close };
}