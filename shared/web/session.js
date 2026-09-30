export const API_URL = (import.meta.env.VITE_API_URL || `http://${window.location.hostname}:5000`).replace(/\/$/, '');
let token = null, onExpired = () => {};
export const setToken = value => { token = value; };
export const setExpiredHandler = handler => { onExpired = handler; };
export async function request(path, body, method = 'POST') {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 5000), requestToken = token;
  try {
    const response = await fetch(`${API_URL}/api${path}`, { signal: controller.signal, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { method, body: JSON.stringify(body) } : {}) });
    const data = await response.json();
    if (!response.ok) { if (response.status === 401 && !path.startsWith('/auth/') && requestToken === token) onExpired(); throw new Error(data.error || `HTTP ${response.status}`); }
    return data;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`API_TIEMPO_AGOTADO: ${API_URL} no respondió en 5 segundos.`);
    if (e.message === 'Failed to fetch') throw new Error(`SIN_CONEXION_API: revisa el servidor, WiFi y firewall. ${API_URL}`);
    throw e;
  } finally { clearTimeout(timer); }
}
export function subscribe(onValidation, onChange) {
  let stopped = false, stream, retry;
  async function connect() {
    try {
      const { ticket } = await request('/auth/events-ticket', {});
      if (stopped) return;
      stream = new EventSource(`${API_URL}/api/events?ticket=${encodeURIComponent(ticket)}`);
      stream.addEventListener('validation', event => onValidation(JSON.parse(event.data)));
      stream.addEventListener('fare', onChange); stream.addEventListener('tariffs', onChange);
      stream.onerror = () => { stream.close(); if (!stopped) retry = setTimeout(connect, 5000); };
    } catch { if (!stopped) retry = setTimeout(connect, 5000); }
  }
  connect(); return () => { stopped = true; stream?.close(); clearTimeout(retry); };
}
