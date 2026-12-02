import { randomInt, randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';

export const CARD_SAULO = '868413-59511-6542';
export const PROFILE_LABELS = { regular: 'Regular', universitario: 'Universitario', escolar: 'Escolar' };
export const normalizeCard = value => typeof value === 'string' ? value.trim().toUpperCase() : '';
const cents = value => Math.round(value * 100);
export const REASONS = {
  TARJETA_NO_REGISTRADA: 'Tarjeta no registrada', TARJETA_BLOQUEADA: 'Tarjeta bloqueada',
  SALDO_INSUFICIENTE: 'Saldo insuficiente', SIN_TARIFA: 'El chofer debe seleccionar una tarifa',
};
export function createEngine(env = {}, clock = () => Date.now()) {
  const regularBalance = Number(env.BALANCE_REGULAR ?? 10);
  if (!Number.isFinite(regularBalance) || regularBalance < 0 || Math.abs(cents(regularBalance) / 100 - regularBalance) > 1e-9) throw new Error('BALANCE_REGULAR inválido');
  const events = new EventEmitter();
  let nextShortId = randomInt(1000000, 90000000);
  const shortId = () => { const value = nextShortId; nextShortId = nextShortId === 99999999 ? 1000000 : nextShortId + 1; return value; };
  const state = {
    accounts: {
      1: { accountId: 1, name: 'Saulo', profileId: 'universitario', balance: 42.5, blocked: false },
      2: { accountId: 2, name: 'Ana', profileId: 'regular', balance: regularBalance, blocked: false },
      3: { accountId: 3, name: 'Luis', profileId: 'escolar', balance: 0.5, blocked: false },
      4: { accountId: 4, name: 'Tarjeta bloqueada de prueba', profileId: 'regular', balance: 10, blocked: true },
    },
    cards: {}, validations: [], settlements: {}, audit: [], incidents: [], baseFare: null, lastResult: null,
    hardware: { status: 'disabled', port: null, baudRate: 9600, message: 'Sin hardware configurado. El pago HTTP sigue disponible.', lastError: null, lastLine: null, lastSeenAt: null, lastUid: null, lastReadAt: null, lastReply: null },
    tariffs: { catalog: [1, 1.5, 2, 2.5, 3, 3.5], profiles: { regular: 0, universitario: 0.5, escolar: 0.5 }, transferWindowMin: 90, transferDiscount: Number(env.TRANSFER_DISCOUNT ?? 0.5) },
    trip: { tripId: 501, route: '1287', vehicle: 'MAX-645', companyId: 7, company: 'Transport Tigrillo S.A.', startedAt: null, driver: null,
      stops: [{ name: 'Mercado De Flores', offsetMin: 0 }, { name: 'Acho', offsetMin: 4 }, { name: 'Puente Trujillo', offsetMin: 9 }, { name: 'Panamericana Norte', offsetMin: 15 }, { name: 'Caquetá', offsetMin: 22 }, { name: 'Control', offsetMin: 30 }, { name: 'Habich', offsetMin: 38 }] },
  };
  if (!Number.isFinite(state.tariffs.transferDiscount) || state.tariffs.transferDiscount < 0) throw new Error('TRANSFER_DISCOUNT inválido');
  for (const [cardId, accountId] of [[CARD_SAULO, 1], ['112233-44556-7788', 2], ['998877-66554-3322', 3], ['BLOCKED', 4]]) state.cards[cardId] = { cardId, accountId, status: 'ACTIVE' };
  for (const [uid, accountId] of [[env.CARD_UID_SAULO, 1], [env.CARD_UID_REGULAR, 2]]) {
    if (!uid?.trim()) continue;
    const cardId = normalizeCard(uid);
    if (!/^(?:[0-9A-F]{2}){4,10}$/.test(cardId) || state.cards[cardId]) throw new Error('Los UID deben ser hexadecimales distintos (4 a 10 bytes)');
    state.cards[cardId] = { cardId, accountId, status: 'ACTIVE' };
  }
  const getCard = id => Object.hasOwn(state.cards, normalizeCard(id)) ? state.cards[normalizeCard(id)] : undefined;
  let nextAccountId = Object.keys(state.accounts).length + 1;
  const recentReads = new Map();
  const requests = new Map();
  const rechargeRequests = new Map();
  function registerUser({ name, email, role = 'passenger', cardId }) {
    if (role !== 'passenger') return { ok: true };
    const cleanedName = typeof name === 'string' && name.trim() ? name.trim() : `Pasajero ${nextAccountId}`;
    const cleanedCardId = normalizeCard(typeof cardId === 'string' && cardId.trim() ? cardId : `P-${String(nextAccountId).padStart(6, '0')}`);
    if (Object.hasOwn(state.cards, cleanedCardId)) throw new Error('Esta tarjeta ya está registrada.');
    const accountId = nextAccountId++;
    state.accounts[accountId] = { accountId, name: cleanedName, email: typeof email === 'string' ? email.trim().toLowerCase() : null, profileId: 'regular', balance: 0, blocked: false };
    state.cards[cleanedCardId] = { cardId: cleanedCardId, accountId, status: 'ACTIVE' };
    return { ok: true, accountId, cardId: cleanedCardId };
  }
  function pay({ cardId: input, source, requestId }) {
    const cardId = normalizeCard(input);
    if (!cardId || !['card', 'iphone'].includes(source)) throw new Error('Indica cardId y source: card o iphone');
    const key = requestId ? `${cardId}:${source}:${requestId}` : null;
    if (key && requests.has(key)) return requests.get(key);
    const now = clock();
    // El lector y el botón de simulación comparten protección contra doble lectura.
    const recent = recentReads.get(cardId);
    if (source === 'card' && recent && now - recent.at < 3000) return { ...recent.result, duplicate: true };
    const card = getCard(cardId), account = card && state.accounts[card.accountId];
    const trip = state.trip;
    let reason = !account ? 'TARJETA_NO_REGISTRADA' : account.blocked || card.status === 'BLOCKED' ? 'TARJETA_BLOQUEADA' : state.baseFare === null ? 'SIN_TARIFA' : null;
    const base = cents(state.baseFare ?? 0);
    const benefit = Math.round(base * (state.tariffs.profiles[account?.profileId] ?? 0));
    // Se busca por CUENTA: tarjeta física y virtual comparten saldo y transbordos.
    const previous = [...state.validations].reverse().find(v => account && v.accountId === account.accountId && v.status === 'APPROVED');
    const elapsed = previous ? now - Date.parse(previous.timestamp) : Infinity;
    const transfer = Boolean(previous && previous.routeId !== trip.route && elapsed >= 0 && elapsed <= state.tariffs.transferWindowMin * 60000);
    const transferDisc = transfer ? Math.min(cents(state.tariffs.transferDiscount), base - benefit) : 0;
    const final = Math.max(0, base - benefit - transferDisc);
    if (!reason && cents(account.balance) < final) reason = 'SALDO_INSUFICIENTE';
    // Todos los importes se calculan en céntimos, sin awaits entre validar y debitar.
    if (!reason) account.balance = (cents(account.balance) - final) / 100;
    const operationNo = shortId();
    const result = {
      id: randomUUID(), cardId, accountId: account?.accountId ?? null, source, timestamp: new Date(now).toISOString(),
      status: reason ? 'REJECTED' : 'APPROVED', reason, message: reason ? REASONS[reason] : 'Pago confirmado',
      routeId: trip.route, vehicle: trip.vehicle, companyId: trip.companyId, company: trip.company,
      passenger: account?.name ?? null, profileId: account?.profileId ?? null,
      profileLabel: PROFILE_LABELS[account?.profileId] ?? 'Desconocido',
      fareType: transfer ? 'Transbordo' : PROFILE_LABELS[account?.profileId] ?? 'Desconocido',
      fare: { baseFare: base / 100, benefit: benefit / 100, transferDisc: transferDisc / 100, final: final / 100 },
      balance: account?.balance ?? null, operationNo, ticketNo: reason ? null : shortId(),
      securityCode: String(randomInt(1000)).padStart(3, '0'), boardingStop: getTrip().stops[getTrip().currentStop].name,
    };
    state.validations.push(result);
    if (!reason) {
      const s = state.settlements[trip.companyId] ??= { companyId: trip.companyId, name: trip.company, count: 0, total: 0 };
      s.count++; s.total = (cents(s.total) + final) / 100;
      state.baseFare = null;
    }
    state.lastResult = result;
    if (source === 'card') recentReads.set(cardId, { at: now, result });
    if (key) requests.set(key, result);
    events.emit('validation', result);
    return result;
  }
  function recharge(cardId, amount, requestId) {
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 1 || amount > 500 || cents(amount) / 100 !== amount) throw new Error('El monto de recarga debe estar entre S/ 1 y S/ 500.');
    const card = getCard(cardId), account = card && state.accounts[card.accountId];
    if (!account || account.blocked || card.status === 'BLOCKED') throw new Error('No se puede recargar esta cuenta.');
    const key = requestId ? `${account.accountId}:${requestId}` : null;
    if (key && rechargeRequests.has(key)) return rechargeRequests.get(key);
    account.balance = (cents(account.balance) + cents(amount)) / 100;
    const result = { amount, balance: account.balance, rechargedAt: new Date(clock()).toISOString() };
    if (key) rechargeRequests.set(key, result);
    return result;
  }
  function selectFare(baseFare) {
    if (typeof baseFare !== 'number' || !state.tariffs.catalog.includes(baseFare)) throw new Error('Tarifa fuera del catálogo autorizado');
    state.baseFare = baseFare; state.lastResult = null; events.emit('fare', posState());
    return posState();
  }
  function diagnostics() {
    return { api: 'online', hardware: state.hardware, cardsConfigured: { saulo: Boolean(env.CARD_UID_SAULO?.trim()), regular: Boolean(env.CARD_UID_REGULAR?.trim()) },
      lastUidRegistered: state.hardware.lastUid ? Boolean(getCard(state.hardware.lastUid)) : null };
  }
  function getTrip() {
    const now = clock(), startedAt = state.trip.startedAt ?? now, elapsed = Math.max(0, now - startedAt);
    const currentStop = state.trip.stops.reduce((last, stop, index) => elapsed >= stop.offsetMin * 60000 ? index : last, 0);
    const stops = state.trip.stops.map(stop => ({ ...stop, time: new Date(startedAt + stop.offsetMin * 60000).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima' }) }));
    return { ...state.trip, status: state.trip.driver ? 'EN_RUTA' : 'PROGRAMADO', currentStop, currentTime: new Date(now).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima' }), stops };
  }
  function assignDriver(user) { if (!state.trip.driver) state.trip.startedAt = clock(); state.trip.driver = user.name; return getTrip(); }
  function getFleet(companyId) { return companyId === undefined || state.trip.companyId === companyId ? [getTrip()] : []; }
  function posState() { return { phase: state.lastResult && clock() - Date.parse(state.lastResult.timestamp) < 4000 ? 'done' : state.baseFare === null ? 'idle' : 'waiting', baseFare: state.baseFare, lastResult: state.lastResult, diagnostics: diagnostics(), currentTime: getTrip().currentTime }; }
  function dashboard(cardId) {
    const card = getCard(cardId); if (!card) return null;
    const account = state.accounts[card.accountId];
    return { user: { name: account.name, profileId: account.profileId, profileLabel: PROFILE_LABELS[account.profileId] }, card, balance: account.balance,
      movements: state.validations.filter(v => v.accountId === account.accountId && v.status === 'APPROVED').reverse().map(v => ({ id: v.id, service: `${v.company} · ${v.routeId}`, type: 'bus', amount: v.fare.final, when: new Date(v.timestamp).toLocaleString('es-PE', { timeZone: 'America/Lima' }), ticket: ticket(v) })) };
  }
  function ticket(v) {
    if (!v) return null;
    const date = new Date(v.timestamp);
    return { ...v, baseFare: v.fare.baseFare, amount: v.fare.final, date: date.toLocaleDateString('es-PE', { timeZone: 'America/Lima' }), time: date.toLocaleTimeString('es-PE', { timeZone: 'America/Lima' }), securityCode: [...v.securityCode] };
  }
  function lastTicket(cardId) {
    const card = getCard(cardId);
    return ticket([...state.validations].reverse().find(v => card && v.accountId === card.accountId && v.status === 'APPROVED'));
  }
  function updateTariffs(next, { reason, role }) {
    if (role !== 'atu' || typeof reason !== 'string' || !reason.trim()) throw new Error('Se requiere rol ATU y motivo');
    const money = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && Math.abs(cents(v) / 100 - v) < 1e-9;
    if (!next || !Array.isArray(next.catalog) || next.catalog.length !== 6 || new Set(next.catalog).size !== 6 || !next.catalog.every(v => money(v) && v >= 1 && v <= 3.5) ||
      !next.profiles || !Object.keys(PROFILE_LABELS).every(k => typeof next.profiles[k] === 'number' && Number.isFinite(next.profiles[k]) && next.profiles[k] >= 0 && next.profiles[k] <= 1) ||
      !Number.isInteger(next.transferWindowMin) || next.transferWindowMin < 1 || next.transferWindowMin > 1440 || !money(next.transferDiscount)) throw new Error('Configuración tarifaria inválida');
    const after = { catalog: [...next.catalog], profiles: Object.fromEntries(Object.keys(PROFILE_LABELS).map(k => [k, next.profiles[k]])), transferWindowMin: next.transferWindowMin, transferDiscount: next.transferDiscount };
    state.audit.unshift({ at: new Date(clock()).toISOString(), user: 'atu.supervisor', role, reason: reason.trim(), before: structuredClone(state.tariffs), after: structuredClone(after) });
    state.tariffs = after;
    if (!after.catalog.includes(state.baseFare)) { state.baseFare = null; state.lastResult = null; }
    events.emit('tariffs', after); events.emit('fare', posState());
    return after;
  }
  function snapshot() {
    return { state: structuredClone(state), nextShortId, nextAccountId, recentReads: [...recentReads], requests: [...requests], rechargeRequests: [...rechargeRequests] };
  }
  function restore(saved) {
    if (!saved?.state?.accounts || !saved.state.cards) throw new Error('Estado persistido del motor inválido');
    for (const key of Object.keys(state)) delete state[key];
    Object.assign(state, structuredClone(saved.state));
    nextShortId = saved.nextShortId;
    nextAccountId = saved.nextAccountId ?? Object.keys(state.accounts).length + 1;
    for (const [target, entries] of [[recentReads, saved.recentReads], [requests, saved.requests], [rechargeRequests, saved.rechargeRequests]]) {
      target.clear();
      for (const [key, value] of entries || []) target.set(key, value);
    }
  }
  return { state, events, pay, recharge, selectFare, posState, dashboard, lastTicket, ticket, updateTariffs, getCard, diagnostics, getTrip, assignDriver, getFleet, registerUser, snapshot, restore };
}
