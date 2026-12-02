import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { existsSync, readFileSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';
const digest = value => createHash('sha256').update(value).digest('hex');
const secret = () => randomBytes(32).toString('hex');
const hash = value => { const salt = randomBytes(16).toString('hex'); return `${salt}:${scryptSync(value, salt, 32).toString('hex')}`; };
const matches = (value, stored) => { const [salt, expected] = stored.split(':'); return timingSafeEqual(scryptSync(value, salt, 32), Buffer.from(expected, 'hex')); };
const fail = (message, status = 401) => { const error = new Error(message); error.status = status; throw error; };

export function createAuth({ file, store, env = {}, clock = Date.now } = {}) {
  const passwordHash = hash(env.DEMO_PASSWORD || 'SireDemo2026!');
  const stored = store?.load() || (file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {});
  let devices = stored.devices || {};
  const enrollments = new Map(), access = new Map(), attempts = new Map(), eventTickets = new Map();
  const users = [
    { name: 'Saulo', email: (env.DEMO_EMAIL || 'saulo@sire.pe').toLowerCase(), role: 'passenger', accountId: 1, cardId: '868413-59511-6542', passwordHash },
    { name: 'Ana', email: 'ana@sire.pe', role: 'passenger', accountId: 2, cardId: '112233-44556-7788', passwordHash },
    { name: 'Carlos Quispe', email: 'chofer@sire.pe', role: 'driver', companyId: 7, passwordHash },
    { name: 'Supervisor ATU', email: 'atu@sire.pe', role: 'atu', passwordHash },
    { name: 'Transport Tigrillo', email: 'empresa@sire.pe', role: 'empresa', companyId: 7, passwordHash },
    { name: 'Inspector SIRE', email: 'inspector@sire.pe', role: 'inspector', passwordHash },
  ];
  for (const user of stored.users || []) { const index=users.findIndex(existing=>existing.email===user.email);if(index<0)users.push(user);else users[index]={...users[index],...user}; }
  const roleNames = new Set(['passenger', 'driver', 'atu', 'empresa', 'inspector']);
  const findUser = email => users.find(u => u.email === email);
  const publicUser = user => Object.fromEntries(Object.entries(user).filter(([key]) => !['passwordHash', 'document'].includes(key)));
  const getUser = email => { const user = findUser(email); return user && publicUser(user); };
  function register({ name, email, password, role, cardId, companyId }) {
    const userName = typeof name === 'string' ? name.trim() : '';
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const roleName = typeof role === 'string' ? role.trim().toLowerCase() : 'passenger';
    if (!userName) fail('Indica el nombre del usuario.', 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) fail('Ingresa un correo válido.', 400);
    if (findUser(normalizedEmail)) fail('Este correo ya está registrado.', 409);
    if (typeof password !== 'string' || password.length < 6) fail('La contraseña debe tener al menos 6 caracteres.', 400);
    if (!roleNames.has(roleName)) fail('El tipo de usuario no es válido.', 400);
    const nextAccountId = Math.max(0, ...users.filter(u => u.role === 'passenger').map(u => u.accountId || 0)) + 1;
    const user = {
      name: userName,
      email: normalizedEmail,
      role: roleName,
      passwordHash: hash(password),
      ...(roleName === 'passenger' ? { accountId: nextAccountId, cardId: typeof cardId === 'string' && cardId.trim() ? cardId.trim() : `P-${String(nextAccountId).padStart(6, '0')}` } : {}),
      ...(['empresa', 'driver'].includes(roleName) && typeof companyId === 'number' ? { companyId } : {}),
    };
    users.push(user);
    save();
    return { ok: true, user: publicUser(user) };
  }
  function linkPassenger(email, account) {
    const user = findUser(String(email).trim().toLowerCase());
    if (user?.role === 'passenger') { Object.assign(user, account); save(); }
    return getUser(email);
  }
  function save() {
    if (store) { store.save({devices, users}); return; }
    if (!file) return;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify({ devices, users }, null, 2), { mode: 0o600 }); renameSync(`${file}.tmp`, file);
  }
  function rate(key) {
    const entry = attempts.get(key);
    if (entry && entry.until > clock() && entry.count >= 5) fail(`Demasiados intentos. Espera ${Math.ceil((entry.until - clock()) / 1000)} segundos.`, 429);
  }
  function wrong(key) {
    let entry = attempts.get(key); if (!entry || entry.until <= clock()) entry = { count: 0, until: clock() + 60000 };
    entry.count++; attempts.set(key, entry);
  }
  function issue(deviceKey) {
    const accessToken = secret();
    const user = findUser(devices[deviceKey].email), expiresIn = user.role === 'driver' ? 12 * 60 * 60 : 15 * 60;
    access.set(digest(accessToken), { deviceKey, until: clock() + expiresIn * 1000 });
    return { accessToken, user: publicUser(user), expiresIn };
  }
  function login({ email: input, password, client }, ip = 'local') {
    rate(`login:${ip}`);
    const identity = typeof input === 'string' ? input.trim() : '';
    const user = identity && findUser(identity.toLowerCase());
    const valid = typeof password === 'string' && password.length <= 200 && user && matches(password, user.passwordHash || passwordHash);
    if (!user || !valid) { wrong(`login:${ip}`); fail('Correo o contraseña incorrectos.'); }
    if ((client === 'mobile' && user.role !== 'passenger') || (client === 'pos' && user.role !== 'driver') || (client === 'admin' && !['atu', 'empresa', 'inspector'].includes(user.role))) fail('Esta cuenta no tiene acceso a esta aplicación.', 403);
    attempts.delete(`login:${ip}`);
    const enrollmentToken = secret(); enrollments.set(digest(enrollmentToken), { until: clock() + 10 * 60000, email: user.email });
    return { enrollmentToken, user: publicUser(user) };
  }
  function setup({ enrollmentToken, pin }) {
    const enrollment = typeof enrollmentToken === 'string' && enrollments.get(digest(enrollmentToken));
    if (!enrollment || enrollment.until <= clock()) fail('El ingreso venció. Vuelve a iniciar sesión.');
    if (typeof pin !== 'string' || !/^\d{6}$/.test(pin)) fail('La clave debe tener exactamente seis dígitos.', 400);
    const deviceToken = secret(), key = digest(deviceToken);
    devices[key] = { email: enrollment.email, pinHash: hash(pin), failures: 0, lockedUntil: 0, createdAt: clock() };
    save(); enrollments.delete(digest(enrollmentToken));
    return { deviceToken, ...issue(key) };
  }
  function verifyDevice({ deviceToken, pin, client }, sessionDeviceKey) {
    if (typeof deviceToken !== 'string') fail('Este dispositivo no está registrado. Inicia sesión otra vez.');
    const key = digest(deviceToken), device = devices[key];
    if (sessionDeviceKey && key !== sessionDeviceKey) fail('El dispositivo no corresponde a este turno.', 403);
    if (!device || !findUser(device.email)) fail('Este dispositivo ya no está registrado. Inicia sesión otra vez.');
    const role = findUser(device.email).role;
    if ((client === 'mobile' && role !== 'passenger') || (client === 'pos' && role !== 'driver') || (client === 'admin' && !['atu','empresa','inspector'].includes(role))) fail('Esta cuenta no tiene acceso a esta aplicación.', 403);
    if (device.lockedUntil > clock()) fail(`Por seguridad, espera ${Math.ceil((device.lockedUntil - clock()) / 1000)} segundos.`, 429);
    if (typeof pin !== 'string' || !/^\d{6}$/.test(pin) || !matches(pin, device.pinHash)) {
      device.failures++;
      if (device.failures >= 5) { device.lockedUntil = clock() + 60000; device.failures = 0; }
      save(); fail(device.lockedUntil > clock() ? 'Cinco intentos incorrectos. Espera un minuto.' : 'Clave incorrecta. Inténtalo nuevamente.', device.lockedUntil > clock() ? 429 : 401);
    }
    device.failures = 0; device.lockedUntil = 0; save(); return key;
  }
  function unlock(input) { return issue(verifyDevice(input)); }
  function verifyDriverPin(header, input) {
    const user = authenticate(header);
    if (user.role !== 'driver') fail('Requiere conductor.', 403);
    const token = header.slice(7);
    verifyDevice({...input, client:'pos'}, access.get(digest(token)).deviceKey);
    return user;
  }
  function authenticate(header) {
    const token = /^Bearer ([a-f0-9]{64})$/.exec(header || '')?.[1];
    const session = token && access.get(digest(token));
    if (!session || session.until <= clock() || !devices[session.deviceKey]) fail('Tu sesión está bloqueada. Ingresa tu clave de seis dígitos.');
    const user = findUser(devices[session.deviceKey].email);
    if (!user) fail('La cuenta ya no existe.');
    return user;
  }
  function lock(header) { const token = /^Bearer (.+)$/.exec(header || '')?.[1]; if (token) access.delete(digest(token)); }
  function logout({ deviceToken }) {
    if (typeof deviceToken !== 'string') return;
    const key = digest(deviceToken); delete devices[key]; save();
    for (const [token, session] of access) if (session.deviceKey === key) access.delete(token);
  }
  function changePin({ email, deviceToken, currentPin, newPin }) {
    if (typeof deviceToken !== 'string') fail('Este dispositivo no está registrado.');
    const key = digest(deviceToken), device = devices[key];
    if (!device || devices[key].email !== email) fail('El dispositivo no pertenece a esta cuenta.', 403);
    if (typeof currentPin !== 'string' || !matches(currentPin, device.pinHash)) fail('El PIN actual es incorrecto.', 401);
    if (typeof newPin !== 'string' || !/^\d{6}$/.test(newPin)) fail('El nuevo PIN debe tener exactamente seis dígitos.', 400);
    device.pinHash = hash(newPin);
    device.failures = 0;
    device.lockedUntil = 0;
    save();
    return { ok: true };
  }
  function changePassword({ email, currentPassword, newPassword }) {
    const user = findUser(email);
    if (!user || typeof currentPassword !== 'string' || !matches(currentPassword, user.passwordHash)) fail('La contraseña actual es incorrecta.', 401);
    if (typeof newPassword !== 'string' || newPassword.length < 10 || newPassword.length > 200) fail('La nueva contraseña debe tener entre 10 y 200 caracteres.', 400);
    user.passwordHash = hash(newPassword);
    save();
    return { ok: true };
  }
  function eventTicket(header) {
    const user = authenticate(header);
    if (!['driver', 'atu'].includes(user.role)) fail('Sin permiso para eventos del POS.', 403);
    const ticket = secret(); eventTickets.set(digest(ticket), { header, until: clock() + 60000 }); return { ticket };
  }
  function consumeEventTicket(ticket) {
    const key = typeof ticket === 'string' ? digest(ticket) : '';
    const entry = eventTickets.get(key); eventTickets.delete(key);
    if (!entry || entry.until <= clock()) fail('Suscripción vencida.');
    authenticate(entry.header); return entry.header;
  }
  function snapshot() { return structuredClone({ users, devices }); }
  function restore(saved) {
    if (!Array.isArray(saved?.users) || !saved.devices || typeof saved.devices !== 'object') throw new Error('Estado persistido de autenticación inválido');
    users.splice(0, users.length, ...structuredClone(saved.users));
    devices = structuredClone(saved.devices);
  }
  return { login, setup, unlock, verifyDriverPin, authenticate, lock, logout, changePin, changePassword, eventTicket, consumeEventTicket, register, findUser, getUser, linkPassenger, snapshot, restore };
}
