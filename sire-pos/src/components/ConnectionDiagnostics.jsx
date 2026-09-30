export default function ConnectionDiagnostics({ diagnostics, error, apiUrl }) {
  const hardware = diagnostics?.hardware;
  const connected = hardware?.status === 'connected';
  const networkError = /SIN_CONEXION_API|API_TIEMPO_AGOTADO/.test(error || '');
  return <details style={{ background: error ? '#fff1f2' : '#f1f5f9', color: '#334155', padding: 12, borderRadius: 10, margin: 12, fontSize: 13, maxHeight: '45vh', overflowY: 'auto', overflowWrap: 'anywhere', flexShrink: 0, userSelect: 'text' }}>
    <summary style={{ cursor: 'pointer', color: error ? '#b91c1c' : '#334155', fontWeight: 700 }}>
      {networkError ? 'API sin respuesta · ver diagnóstico' : `API conectada · ${connected ? hardware.lastUid ? 'Arduino recibe UID' : 'Arduino sin lectura UID todavía' : hardware?.status === 'error' ? 'Error del puerto serial' : 'Sin lector activo'} · diagnóstico`}
    </summary>
    <p>API: {apiUrl}</p>
    {error && <p role="alert" style={{ color: '#b91c1c' }}>{error}</p>}
    <p>{hardware?.message || 'Esperando estado del servidor…'}</p>
    {hardware?.lastError && <p style={{ color: '#b91c1c' }}>{hardware.lastError}</p>}
    {hardware?.port && <p>Puerto: {hardware.port} · {hardware.baudRate} baudios</p>}
    {connected && !hardware.lastUid && <p><b>SIN_LECTURA_UID:</b> el USB está abierto, pero aún no llegó una línea UID válida. Revisa alimentación y cableado del RC522, tarjeta compatible y salida del sketch. USB conectado no confirma que el lector RFID funcione.</p>}
    {hardware?.lastLine && <p>Última línea serial: <code>{hardware.lastLine}</code></p>}
    {hardware?.lastUid && <p>Último UID: <code>{hardware.lastUid}</code> · {diagnostics.lastUidRegistered ? 'registrado' : 'NO REGISTRADO'}<br />Recibido: {new Date(hardware.lastReadAt).toLocaleTimeString()}</p>}
    {hardware?.lastReply && <p>Última respuesta al LCD: <code>{hardware.lastReply}</code></p>}
    {diagnostics?.cardsConfigured && <p>UID físico Saulo: {diagnostics.cardsConfigured.saulo ? 'configurado' : 'pendiente'} · Segunda tarjeta: {diagnostics.cardsConfigured.regular ? 'configurada' : 'pendiente'}</p>}
    <p>Prueba de API: <a href={`${apiUrl}/api/health`} target="_blank" rel="noreferrer">abrir estado del servicio</a>. Si no abre, revisa servidor, IP WiFi y firewall. El iPhone debe acceder a esta misma IP.</p>
  </details>;
}
