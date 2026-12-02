export function createHttpTransport(baseUrl) {
  return async (path, body) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch(`${baseUrl}${path}`, {
        method: body ? 'POST' : 'GET',
        headers: body ? { 'Content-Type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);
      return result;
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('La conexión HTTP agotó el tiempo de espera.');
      if (error.message === 'Network request failed') throw new Error(`No se pudo conectar con ${baseUrl}. Revisa la red local.`);
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  };
}

export function createTransportRepository(request) {
  return {
    getClientConfig: () => request('/api/client-config'),
    signIn: (identifier, password) => request('/api/auth/login', { email: identifier, password, client: 'mobile' }),
    registerPassenger: account => request('/api/auth/register', account),
    unlock: (deviceToken, pin) => request('/api/auth/unlock', { deviceToken, pin, client: 'mobile' }),
    createDevicePin: (enrollmentToken, pin) => request('/api/auth/setup-pin', { enrollmentToken, pin }),
  };
}
