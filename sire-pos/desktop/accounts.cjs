const {randomBytes, randomUUID} = require('node:crypto');

class AccountError extends Error {
  constructor(message, status = 400, code = 'INVALID_REQUEST') {
    super(message);
    Object.assign(this, {status, code});
  }
}
const reject = (message, status, code) => { throw new AccountError(message, status, code); };
const profileNames = new Set(['regular', 'universitario', 'escolar', 'conadis']);

function normalizeUid(value) {
  const uid = typeof value === 'string' ? value.replace(/[ :\-]/g, '').toUpperCase() : '';
  if (!/^(?:[A-F0-9]{8}|[A-F0-9]{14}|[A-F0-9]{20})$/.test(uid)) reject('UID inválido: debe contener 4, 7 o 10 bytes hexadecimales.');
  return uid;
}

/** Additive domain schema. The existing passengers table remains authoritative. */
function createAccounts({db, now = () => new Date().toISOString()}) {
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS passenger_details(
      passenger_id TEXT PRIMARY KEY REFERENCES passengers(id), public_id TEXT NOT NULL UNIQUE,
      email TEXT UNIQUE, phone TEXT, document TEXT, requested_profile TEXT,
      created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active'
    );
    CREATE TABLE IF NOT EXISTS physical_cards(
      uid TEXT PRIMARY KEY, passenger_id TEXT NOT NULL REFERENCES passengers(id),
      status TEXT NOT NULL DEFAULT 'active', linked_at TEXT NOT NULL, validator_id TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS virtual_credentials(
      id TEXT PRIMARY KEY, passenger_id TEXT NOT NULL REFERENCES passengers(id),
      status TEXT NOT NULL DEFAULT 'active', linked_at TEXT NOT NULL,
      authentication TEXT NOT NULL DEFAULT 'LAB_IDENTIFIER_ONLY'
    );
    CREATE TABLE IF NOT EXISTS card_enrollments(
      code TEXT PRIMARY KEY, uid TEXT NOT NULL, validator_id TEXT NOT NULL,
      created_at TEXT NOT NULL, expires_at TEXT NOT NULL, consumed_by TEXT
    );
    CREATE TABLE IF NOT EXISTS wallet_ledger(
      id TEXT PRIMARY KEY, passenger_id TEXT NOT NULL REFERENCES passengers(id),
      kind TEXT NOT NULL, delta_cents INTEGER NOT NULL, balance_cents INTEGER NOT NULL,
      occurred_at TEXT NOT NULL, reference TEXT NOT NULL UNIQUE, metadata TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ledger_passenger_time ON wallet_ledger(passenger_id, occurred_at);
    CREATE TABLE IF NOT EXISTS fare_profiles(
      name TEXT PRIMARY KEY, discount_bps INTEGER NOT NULL CHECK(discount_bps BETWEEN 0 AND 10000),
      label TEXT NOT NULL, laboratory INTEGER NOT NULL DEFAULT 1
    );
    INSERT OR IGNORE INTO fare_profiles VALUES('regular',0,'Regular',1);
    INSERT OR IGNORE INTO fare_profiles VALUES('universitario',5000,'Universitario',1);
    INSERT OR IGNORE INTO fare_profiles VALUES('escolar',5000,'Escolar',1);
    INSERT OR IGNORE INTO fare_profiles VALUES('conadis',10000,'CONADIS · beneficio de laboratorio',1);
    CREATE TABLE IF NOT EXISTS fare_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS domain_audit(
      id TEXT PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL,
      occurred_at TEXT NOT NULL, details TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS inspections(
      id TEXT PRIMARY KEY, inspector TEXT NOT NULL, passenger_id TEXT,
      payment_id TEXT, outcome TEXT NOT NULL, reason TEXT NOT NULL,
      occurred_at TEXT NOT NULL, observations TEXT NOT NULL, context TEXT NOT NULL
    );
  `);
  const transaction = action => {
    db.exec('BEGIN IMMEDIATE');
    try { const value = action(); db.exec('COMMIT'); return value; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };
  function audit(actor, action, target, details = {}) {
    db.prepare('INSERT INTO domain_audit VALUES(?,?,?,?,?,?)').run(randomUUID(), actor, action, target, now(), JSON.stringify(details));
  }
  function passenger(id) {
    const row = db.prepare('SELECT * FROM passengers WHERE id=?').get(id);
    if (!row) reject('Cuenta de pasajero inexistente.', 404, 'PASSENGER_NOT_FOUND');
    return row;
  }
  function details(id) {
    passenger(id);
    db.prepare('INSERT OR IGNORE INTO passenger_details(passenger_id,public_id,created_at) VALUES(?,?,?)')
      .run(id, `SIRE-${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`, now());
    return db.prepare('SELECT * FROM passenger_details WHERE passenger_id=?').get(id);
  }
  function ledger({id = randomUUID(), passengerId, kind, deltaCents, balanceCents, reference, occurredAt = now(), metadata = {}}) {
    if (![deltaCents, balanceCents].every(Number.isSafeInteger) || balanceCents < 0) reject('Movimiento monetario inválido.');
    db.prepare('INSERT INTO wallet_ledger VALUES(?,?,?,?,?,?,?,?)')
      .run(id, passengerId, kind, deltaCents, balanceCents, occurredAt, reference, JSON.stringify(metadata));
  }
  // Import the opening balance once. Existing receipts remain available as historical evidence.
  transaction(() => {
    for (const p of db.prepare('SELECT * FROM passengers').all()) {
      details(p.id);
      if (!db.prepare('SELECT 1 FROM wallet_ledger WHERE passenger_id=? LIMIT 1').get(p.id)) {
        ledger({passengerId:p.id, kind:'OPENING', deltaCents:p.balance_cents, balanceCents:p.balance_cents,
          reference:`opening:${p.id}`, metadata:{importedSnapshot:true, historicalReceiptsRetained:true}});
      }
    }
  });
  function view(id) {
    const p = passenger(id), d = details(id);
    return {id:p.id, accountId:d.public_id, name:p.name, profile:p.profile, balanceCents:p.balance_cents,
      status:d.status, requestedProfile:d.requested_profile, email:d.email,
      physicalCards:db.prepare('SELECT uid,status,linked_at AS linkedAt FROM physical_cards WHERE passenger_id=?').all(id),
      virtualCredentials:db.prepare('SELECT id,status,authentication,linked_at AS linkedAt FROM virtual_credentials WHERE passenger_id=?').all(id)};
  }
  function create({id = randomUUID(), name, email, phone = '', document = '', requestedProfile = 'regular'}) {
    if (typeof name !== 'string' || !name.trim() || name.length > 100) reject('Nombre inválido.');
    if (!profileNames.has(requestedProfile)) reject('Perfil solicitado inválido.');
    const identityDocument = String(document).trim();
    if (identityDocument && !/^\d{8}$/.test(identityDocument)) reject('El DNI debe tener ocho dígitos.');
    if (identityDocument && db.prepare('SELECT 1 FROM passenger_details WHERE document=?').get(identityDocument)) reject('Este DNI ya está registrado.', 409, 'DNI_ALREADY_REGISTERED');
    db.prepare('INSERT INTO passengers VALUES(?,?,?,?,?)').run(id, name.trim(), 'regular', `ACCOUNT-${randomUUID()}`, 0);
    const d = details(id);
    db.prepare('UPDATE passenger_details SET email=?,phone=?,document=?,requested_profile=? WHERE passenger_id=?')
      .run(email.toLowerCase(), String(phone).slice(0, 30), identityDocument.slice(0, 30), requestedProfile, id);
    ledger({passengerId:id, kind:'OPENING', deltaCents:0, balanceCents:0, reference:`opening:${id}`});
    audit(email, 'ACCOUNT_CREATED', d.public_id, {requestedProfile, effectiveProfile:'regular'});
    return view(id);
  }
  function setProfile(id, profile, actor, reason) {
    if (!profileNames.has(profile)) reject('Perfil inválido.');
    if (typeof reason !== 'string' || !reason.trim()) reject('Indica el motivo de la aprobación del beneficio.');
    return transaction(() => {
      passenger(id);
      db.prepare('UPDATE passengers SET profile=? WHERE id=?').run(profile, id);
      audit(actor, 'PROFILE_APPROVED', id, {profile, reason:reason.slice(0, 500)});
      return view(id);
    });
  }
  function createEnrollment(uid, validatorId) {
    uid = normalizeUid(uid);
    if (db.prepare('SELECT 1 FROM physical_cards WHERE uid=?').get(uid)) reject('La tarjeta ya está vinculada.', 409, 'CARD_ALREADY_LINKED');
    const code = randomBytes(6).toString('hex').toUpperCase();
    const createdAt = now(), expiresAt = new Date(Date.parse(createdAt) + 120000).toISOString();
    db.prepare('INSERT INTO card_enrollments VALUES(?,?,?,?,?,NULL)').run(code, uid, validatorId, createdAt, expiresAt);
    audit(validatorId, 'CARD_ENROLLMENT_CREATED', uid);
    return {code, expiresAt, uid, laboratory:true};
  }
  function claimEnrollment(passengerId, code, expectedUid) {
    if (typeof code !== 'string' || !/^[0-9A-Fa-f]{12}$/.test(code)) reject('Código de vinculación inválido.');
    if (expectedUid !== undefined) expectedUid = normalizeUid(expectedUid);
    return transaction(() => {
      passenger(passengerId);
      const enrollment = db.prepare('SELECT * FROM card_enrollments WHERE code=?').get(code.toUpperCase());
      if (!enrollment || enrollment.consumed_by || enrollment.expires_at <= now()) reject('Código vencido o utilizado.', 409, 'ENROLLMENT_EXPIRED');
      if (expectedUid && enrollment.uid !== expectedUid) reject('El UID leído no coincide con la tarjeta autorizada por el lector.', 409, 'CARD_UID_MISMATCH');
      if (db.prepare('SELECT 1 FROM physical_cards WHERE uid=?').get(enrollment.uid)) reject('La tarjeta ya está vinculada.', 409, 'CARD_ALREADY_LINKED');
      db.prepare('INSERT INTO physical_cards VALUES(?,?,?,?,?)').run(enrollment.uid, passengerId, 'active', now(), enrollment.validator_id);
      db.prepare('UPDATE card_enrollments SET consumed_by=? WHERE code=?').run(passengerId, enrollment.code);
      audit(passengerId, 'PHYSICAL_CARD_LINKED', enrollment.uid);
      return view(passengerId);
    });
  }
  function linkVirtual(passengerId, id) {
    if (typeof id !== 'string' || !/^AND-[A-F0-9]{16}$/.test(id)) reject('Credencial HCE inválida.');
    return transaction(() => {
      passenger(passengerId);
      const existing = db.prepare('SELECT * FROM virtual_credentials WHERE id=?').get(id);
      if (existing && existing.passenger_id !== passengerId) reject('Credencial vinculada a otra cuenta.', 409, 'CREDENTIAL_ALREADY_LINKED');
      if (!existing) { db.prepare('INSERT INTO virtual_credentials(id,passenger_id,linked_at) VALUES(?,?,?)').run(id, passengerId, now()); audit(passengerId, 'VIRTUAL_CREDENTIAL_LINKED', id); }
      return view(passengerId);
    });
  }
  function setCredentialStatus(passengerId, type, identifier, status) {
    if (!['active', 'blocked'].includes(status)) reject('Estado inválido.');
    const table = type === 'physical' ? 'physical_cards' : type === 'virtual' ? 'virtual_credentials' : null;
    if (!table) reject('Tipo de credencial inválido.');
    const key = type === 'physical' ? 'uid' : 'id';
    if (type === 'physical') identifier = normalizeUid(identifier);
    const result = db.prepare(`UPDATE ${table} SET status=? WHERE ${key}=? AND passenger_id=?`).run(status, identifier, passengerId);
    if (!result.changes) reject('Credencial inexistente en esta cuenta.', 404, 'CREDENTIAL_NOT_FOUND');
    audit(passengerId, 'CREDENTIAL_STATUS_CHANGED', identifier, {type, status});
    return view(passengerId);
  }
  function unlinkCredential(passengerId, type, identifier) {
    if (type !== 'physical') reject('Solo se permite desvincular tarjetas físicas desde este flujo.');
    const uid = normalizeUid(identifier);
    return transaction(() => {
      passenger(passengerId);
      const result = db.prepare('DELETE FROM physical_cards WHERE uid=? AND passenger_id=?').run(uid, passengerId);
      if (!result.changes) reject('Tarjeta inexistente en esta cuenta.', 404, 'CREDENTIAL_NOT_FOUND');
      audit(passengerId, 'PHYSICAL_CARD_UNLINKED', uid);
      return view(passengerId);
    });
  }
  function resolveCredential(type, identifier) {
    const table = type === 'physical' ? 'physical_cards' : type === 'virtual' ? 'virtual_credentials' : null;
    if (!table) reject('Tipo de credencial inválido.');
    if (type === 'physical') identifier = normalizeUid(identifier);
    const row = db.prepare(`SELECT * FROM ${table} WHERE ${type === 'physical' ? 'uid' : 'id'}=?`).get(identifier);
    if (!row) reject('Credencial no registrada.', 404, 'CREDENTIAL_NOT_FOUND');
    if (row.status !== 'active' || details(row.passenger_id).status !== 'active') reject('Credencial bloqueada.', 403, 'CREDENTIAL_BLOCKED');
    return view(row.passenger_id);
  }
  const readSetting = (key, fallback) => { const row = db.prepare('SELECT value FROM fare_settings WHERE key=?').get(key); return row ? JSON.parse(row.value) : fallback; };
  function fares() {
    return {profiles:db.prepare('SELECT * FROM fare_profiles').all(), baseFares:readSetting('baseFares', [100,150,200,250,350,500]),
      transfer:readSetting('transfer', {active:false, windowSeconds:3600, discountBps:5000, requireDifferentRoute:true}),
      distance:readSetting('distance', {shortStops:4, shortCents:150, longCents:200}), laboratory:true};
  }
  function configureFares(settings, actor) {
    const current = fares();
    const baseFares = settings.baseFares ?? current.baseFares;
    if (!Array.isArray(baseFares) || baseFares.length < 1 || baseFares.length > 12 || baseFares.some(n => !Number.isSafeInteger(n) || n < 1 || n > 50000)) reject('Tarifas base inválidas.');
    const transfer = settings.transfer ?? current.transfer, distance = settings.distance ?? current.distance;
    if (typeof transfer.active !== 'boolean' || typeof transfer.requireDifferentRoute !== 'boolean' || !Number.isSafeInteger(transfer.windowSeconds) || transfer.windowSeconds < 60 || transfer.windowSeconds > 86400 || !Number.isSafeInteger(transfer.discountBps) || transfer.discountBps < 0 || transfer.discountBps > 10000) reject('Regla de transbordo inválida.');
    if (!Number.isSafeInteger(distance.shortStops) || distance.shortStops < 1 || distance.shortStops > 100 || ![distance.shortCents, distance.longCents].every(n => Number.isSafeInteger(n) && n > 0 && n <= 50000)) reject('Regla por distancia inválida.');
    if (settings.profiles && (!Array.isArray(settings.profiles) || settings.profiles.some(p => !profileNames.has(p.name) || !Number.isSafeInteger(p.discount_bps) || p.discount_bps < 0 || p.discount_bps > 10000))) reject('Beneficios inválidos.');
    return transaction(() => {
      for (const [key,value] of Object.entries({baseFares:[...new Set(baseFares)], transfer, distance})) db.prepare('INSERT INTO fare_settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, JSON.stringify(value));
      for (const p of settings.profiles || []) db.prepare('UPDATE fare_profiles SET discount_bps=? WHERE name=?').run(p.discount_bps, p.name);
      audit(actor, 'FARES_CONFIGURED', 'laboratory', settings);
      return fares();
    });
  }
  function quote(passengerId, baseFareCents, context = {}) {
    const p = passenger(passengerId), policy = fares();
    if (details(passengerId).status !== 'active') reject('Cuenta bloqueada.', 403, 'ACCOUNT_BLOCKED');
    if (!Number.isSafeInteger(baseFareCents) || baseFareCents < 0 || baseFareCents > 50000) reject('Tarifa inválida.');
    const benefit = policy.profiles.find(x => x.name === p.profile)?.discount_bps || 0;
    const afterProfile = Math.floor((baseFareCents * (10000 - benefit) + 5000) / 10000);
    let transferDiscountCents = 0, firstJourneyAt = now();
    if (policy.transfer.active) {
      const row = db.prepare("SELECT response FROM receipts WHERE key LIKE 'pay:%' AND json_extract(response,'$.passengerId')=? ORDER BY rowid DESC LIMIT 1").get(passengerId);
      const previous = row && JSON.parse(row.response), first = previous?.firstJourneyAt || previous?.occurredAt;
      const elapsed = first ? Date.parse(now()) - Date.parse(first) : Infinity;
      if (previous && elapsed >= 0 && elapsed <= policy.transfer.windowSeconds * 1000 && (!policy.transfer.requireDifferentRoute || previous.routeId !== context.routeId)) {
        firstJourneyAt = first;
        transferDiscountCents = Math.floor((afterProfile * policy.transfer.discountBps + 5000) / 10000);
      }
    }
    return {baseFareCents, profile:p.profile, discountPercent:benefit / 100, profileDiscountCents:baseFareCents-afterProfile,
      transferDiscountCents, discountCents:baseFareCents-afterProfile+transferDiscountCents,
      amountCents:afterProfile-transferDiscountCents, firstJourneyAt, laboratory:true};
  }
  function reconciliation(id) {
    const p = passenger(id), total = db.prepare('SELECT COALESCE(SUM(delta_cents),0) total FROM wallet_ledger WHERE passenger_id=?').get(id).total;
    return {passengerId:id, balanceCents:p.balance_cents, ledgerCents:total, differenceCents:p.balance_cents-total, consistent:p.balance_cents===total};
  }
  return {view, create, setProfile, createEnrollment, claimEnrollment, linkVirtual, setCredentialStatus, unlinkCredential,
    resolveCredential, fares, configureFares, quote, ledger, audit, reconciliation, transaction};
}
module.exports = {createAccounts, normalizeUid, AccountError};

