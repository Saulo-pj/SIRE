import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createAuth } from '../src/auth.js';
const credentials = { email: 'saulo@sire.pe', password: 'SireDemo2026!', client: 'mobile' };
function enroll(auth) { return auth.setup({ enrollmentToken: auth.login(credentials).enrollmentToken, pin: '246810' }); }
test('login verifica credenciales, aplicación y seis dígitos; PIN no sustituye primer ingreso', () => {
  const auth = createAuth();
  assert.throws(() => auth.login({ ...credentials, password: 'incorrecta' }), /incorrectos/);
  assert.throws(() => auth.login({ ...credentials, client: 'pos' }), /no tiene acceso/);
  assert.throws(() => auth.setup({ enrollmentToken: 'invalid', pin: '246810' }), /venció/);
  const login = auth.login(credentials);
  assert.throws(() => auth.setup({ enrollmentToken: login.enrollmentToken, pin: '12345a' }), /seis dígitos/);
  const device = auth.setup({ enrollmentToken: login.enrollmentToken, pin: '246810' });
  assert.equal(auth.authenticate(`Bearer ${device.accessToken}`).accountId, 1);
  assert.throws(() => auth.unlock({ deviceToken: device.deviceToken, pin: '246810', client: 'admin' }), /no tiene acceso/);
  assert.throws(() => auth.setup({ enrollmentToken: login.enrollmentToken, pin: '246810' }), /venció/);
});
test('dispositivo y PIN persisten al reiniciar; no se guarda PIN ni token en claro en servidor', () => {
  const directory = mkdtempSync(join(tmpdir(), 'sire-auth-')), file = join(directory, 'auth.json');
  try {
    const first = createAuth({ file }), device = enroll(first);
    first.register({ name: 'Conductor nuevo', email: 'nuevo.persistente@sire.pe', password: 'SireDemo2026!', role: 'driver', companyId: 7 });
    const stored = readFileSync(file, 'utf8'); assert.ok(!stored.includes(device.deviceToken)); assert.ok(!stored.includes('"246810"'));
    const next = createAuth({ file }); const session = next.unlock({ deviceToken: device.deviceToken, pin: '246810' });
    assert.equal(next.authenticate(`Bearer ${session.accessToken}`).name, 'Saulo');
    assert.equal(next.login({ email: 'nuevo.persistente@sire.pe', password: 'SireDemo2026!', client: 'pos' }).user.name, 'Conductor nuevo');
    assert.throws(() => next.authenticate(`Bearer ${device.accessToken}`), /bloqueada/);
  } finally { unlinkSync(file); rmdirSync(directory); }
});
test('cinco PIN incorrectos bloquean un minuto; lock y logout revocan acceso', () => {
  let now = Date.now(); const auth = createAuth({ clock: () => now }), device = enroll(auth);
  for (let i = 0; i < 5; i++) assert.throws(() => auth.unlock({ deviceToken: device.deviceToken, pin: '000000' }));
  assert.throws(() => auth.unlock({ deviceToken: device.deviceToken, pin: '246810' }), e => e.status === 429);
  now += 61000;
  const session = auth.unlock({ deviceToken: device.deviceToken, pin: '246810' });
  auth.lock(`Bearer ${session.accessToken}`); assert.throws(() => auth.authenticate(`Bearer ${session.accessToken}`));
  const second = auth.unlock({ deviceToken: device.deviceToken, pin: '246810' });
  auth.logout({ deviceToken: device.deviceToken });
  assert.throws(() => auth.authenticate(`Bearer ${second.accessToken}`));
  assert.throws(() => auth.unlock({ deviceToken: device.deviceToken, pin: '246810' }));
});
test('sesión y tickets SSE vencen; ticket SSE es de un solo uso', () => {
  let now = Date.now(); const auth = createAuth({ clock: () => now });
  const login = auth.login({ email: 'chofer@sire.pe', password: credentials.password, client: 'pos' });
  const device = auth.setup({ enrollmentToken: login.enrollmentToken, pin: '246810' }); const header = `Bearer ${device.accessToken}`;
  const { ticket } = auth.eventTicket(header); assert.equal(auth.consumeEventTicket(ticket), header); assert.throws(() => auth.consumeEventTicket(ticket));
  const pending = auth.eventTicket(header); now += 61000; assert.throws(() => auth.consumeEventTicket(pending.ticket));
  now += 12 * 60 * 60000; assert.throws(() => auth.authenticate(header));
});

test('registro de usuarios nuevo y numeración corta de operación/ticket', () => {
  const auth = createAuth();
  const added = auth.register({ name: 'Lucía Pérez', email: 'lucia@sire.pe', password: 'SireDemo2026!', role: 'passenger', cardId: '123456-78901', companyId: 7 });
  assert.equal(added.user.email, 'lucia@sire.pe');
  assert.equal(auth.findUser('lucia@sire.pe').role, 'passenger');
  const registration = auth.register({ name: 'Nuevo chofer', email: 'nuevochofer@sire.pe', password: 'SireDemo2026!', role: 'driver' });
  assert.ok(registration.user.email.endsWith('@sire.pe'));
  assert.equal(Object.hasOwn(registration.user, 'passwordHash'), false);
  assert.equal(auth.login({ email: registration.user.email, password: 'SireDemo2026!', client: 'pos' }).user.role, 'driver');
  const login = auth.login({ email: 'lucia@sire.pe', password: 'SireDemo2026!', client: 'mobile' });
  const device = auth.setup({ enrollmentToken: login.enrollmentToken, pin: '135792' });
  const session = auth.authenticate(`Bearer ${device.accessToken}`);
  assert.equal(String(session.accountId).length, 1);
  assert.equal(session.cardId.length >= 7, true);
});
test('cambiar PIN y contraseña requiere las credenciales actuales', () => {
  const auth = createAuth(), device = enroll(auth);
  assert.throws(() => auth.changePin({
    email: 'saulo@sire.pe', deviceToken: device.deviceToken, currentPin: '000000', newPin: '135790',
  }), /PIN actual/);
  auth.changePin({ email: 'saulo@sire.pe', deviceToken: device.deviceToken, currentPin: '246810', newPin: '135790' });
  assert.equal(auth.unlock({ deviceToken: device.deviceToken, pin: '135790', client: 'mobile' }).user.email, 'saulo@sire.pe');
  assert.throws(() => auth.changePassword({
    email: 'saulo@sire.pe', currentPassword: 'incorrecta', newPassword: 'OtraClaveSegura2026!',
  }), /contraseña actual/);
  auth.changePassword({ email: 'saulo@sire.pe', currentPassword: 'SireDemo2026!', newPassword: 'OtraClaveSegura2026!' });
  assert.equal(auth.login({ email: 'saulo@sire.pe', password: 'OtraClaveSegura2026!', client: 'mobile' }).user.email, 'saulo@sire.pe');
});
test('snapshot de autenticación conserva usuarios y PIN con sus hashes', () => {
  const original = createAuth(), device = enroll(original);
  original.register({ name: 'Usuario persistido', email: 'persistido@sire.pe', password: 'clave123', role: 'driver', companyId: 7 });
  const restored = createAuth(); restored.restore(JSON.parse(JSON.stringify(original.snapshot())));
  assert.equal(restored.login({ email: 'persistido@sire.pe', password: 'clave123', client: 'pos' }).user.name, 'Usuario persistido');
  assert.equal(restored.unlock({ deviceToken: device.deviceToken, pin: '246810', client: 'mobile' }).user.email, 'saulo@sire.pe');
});
