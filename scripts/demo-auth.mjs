import { randomInt } from 'node:crypto';
// Sesión efímera para los scripts de ensayo. Se revoca al terminar; no imprime tokens ni PIN.
export async function demoSession(api, email, client, password = process.env.DEMO_PASSWORD || 'SireDemo2026!') {
  async function call(path, body, token) {
    const response = await fetch(api + path, { signal: AbortSignal.timeout(5000), headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) });
    const data = await response.json(); if (!response.ok) throw new Error(`HTTP ${response.status}: ${data.error}`); return data;
  }
  const login = await call('/auth/login', { email, password, client });
  const device = await call('/auth/setup-pin', { enrollmentToken: login.enrollmentToken, pin: String(randomInt(1000000)).padStart(6, '0') });
  return { call: (path, body) => call(path, body, device.accessToken), close: () => call('/auth/logout', { deviceToken: device.deviceToken }) };
}
