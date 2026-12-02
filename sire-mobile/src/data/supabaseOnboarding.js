function parseResponse(response, text) {
  let value = {};
  try { value = text ? JSON.parse(text) : {}; } catch { value = { message: text }; }
  if (!response.ok) {
    throw new Error(value.msg || value.message || value.error_description || `Supabase HTTP ${response.status}`);
  }
  return value;
}

export function createSupabaseOnboarding(url, anonKey) {
  if (!url || !anonKey) return null;
  const base = url.replace(/\/$/, '');
  const headers = { apikey: anonKey, 'Content-Type': 'application/json' };

  async function request(path, { token, method = 'GET', body, extraHeaders = {} } = {}) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { ...headers, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extraHeaders },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return parseResponse(response, await response.text());
  }

  return {
    async sendOtp(email, metadata) {
      return request('/auth/v1/otp', {
        method: 'POST',
        body: { email, create_user: true, data: metadata },
      });
    },
    async verifyOtp(email, token) {
      return request('/auth/v1/verify', {
        method: 'POST',
        body: { email, token, type: 'email' },
      });
    },
    async saveProfile(session, { document, firstName, lastName, phone, district, fareType, cardPhoto }) {
      const userId = session?.user?.id;
      if (!userId || !session.access_token) throw new Error('Verifica el correo antes de guardar tu perfil.');
      let documentPath = null;
      if (cardPhoto) {
        const content = await fetch(cardPhoto.uri);
        if (!content.ok) throw new Error('No se pudo leer la foto del carné seleccionado.');
        const blob = await content.blob();
        const extension = cardPhoto.mimeType === 'image/png' ? 'png' : 'jpg';
        const fileName = `benefit-${fareType}.${extension}`;
        documentPath = `${userId}/${fileName}`;
        const response = await fetch(`${base}/storage/v1/object/sire-benefit-documents/${userId}/${fileName}`, {
          method: 'POST',
          headers: {
            apikey: anonKey,
            Authorization: `Bearer ${session.access_token}`,
            'Content-Type': cardPhoto.mimeType || 'image/jpeg',
            'x-upsert': 'true',
          },
          body: blob,
        });
        parseResponse(response, await response.text());
      }

      await request(`/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`, {
        token: session.access_token,
        method: 'PATCH',
        body: {
          dni: document,
          first_name: firstName,
          last_name: lastName,
          phone,
          district,
          requested_fare_type: fareType,
          verification_status: documentPath ? 'pending' : 'not_required',
        },
        extraHeaders: { Prefer: 'return=minimal' },
      });

      if (documentPath) {
        await request('/rest/v1/fare_applications', {
          token: session.access_token,
          method: 'POST',
          body: { user_id: userId, fare_type: fareType, document_object_path: documentPath, status: 'pending' },
          extraHeaders: { Prefer: 'return=minimal' },
        });
      }
      return { userId, documentPath };
    },
  };
}
