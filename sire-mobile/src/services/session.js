import { API_URL } from '../config';
let accessToken = null, onExpired = () => {};
export const setAccessToken = value => { accessToken = value; };
export const onSessionExpired = handler => { onExpired = handler; };
export async function sessionRequest(path, body) {
  const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 5000), token = accessToken;
  try {
    const response = await fetch(`${API_URL}/api${path}`, { signal: controller.signal, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) });
    const data = await response.json();
    if (!response.ok) { if (response.status === 401 && !path.startsWith('/auth/') && token === accessToken) onExpired(); throw new Error(data.error || `HTTP ${response.status}`); }
    return data;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`API_TIEMPO_AGOTADO: ${API_URL} no respondió. Si estabas pagando, revisa el saldo antes de repetir.`);
    if (e.message === 'Network request failed') throw new Error(`SIN_CONEXION_API: ${API_URL}. Revisa WiFi, servidor y permiso de red local.`);
    throw e;
  } finally { clearTimeout(timeout); }
}
