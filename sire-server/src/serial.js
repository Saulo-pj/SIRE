const SHORT = { TARJETA_NO_REGISTRADA: 'NO_REGISTRADA', TARJETA_BLOQUEADA: 'BLOQUEADA', SALDO_INSUFICIENTE: 'SIN_SALDO', SIN_TARIFA: 'SIN_TARIFA' };
export function serialErrorMessage(error, path) {
  const text = String(error?.message || error);
  if (/access denied|permission|busy|cannot lock/i.test(text)) return `PUERTO_OCUPADO_O_SIN_PERMISO: ${path}. Cierra Monitor Serie y otros programas que usan el Arduino; verifica permisos y reinicia el servidor.`;
  if (/not found|no such|cannot find/i.test(text)) return `PUERTO_NO_ENCONTRADO: ${path}. Reconecta el USB, ejecuta npm run ports y corrige SERIAL_PORT en .env; reinicia el servidor.`;
  return `ERROR_SERIAL: ${path || 'sin puerto'}: ${text}. Revisa cable USB y puerto; reinicia el servidor.`;
}
function hardwareStatus(engine, changes) { Object.assign(engine.state.hardware, changes); engine.events.emit('hardware', engine.diagnostics()); }
export function handleSerialLine(engine, line) {
  hardwareStatus(engine, { lastLine: String(line).trim().slice(0, 200), lastSeenAt: new Date().toISOString() });
  const match = /^UID:((?:[0-9a-f]{2}){4,10})$/i.exec(line.trim());
  if (!match) {
    if (/^UID:/i.test(line.trim())) hardwareStatus(engine, { lastError: 'UID_INVALIDO: el sketch debe enviar UID: seguido de 8 a 20 caracteres hexadecimales, sin separadores y con salto de línea.' });
    return null;
  }
  hardwareStatus(engine, { lastUid: match[1].toUpperCase(), lastReadAt: new Date().toISOString(), lastError: null });
  const result = engine.pay({ cardId: match[1], source: 'card' });
  if (result.duplicate) { hardwareStatus(engine, { message: 'LECTURA_REPETIDA: UID ignorado durante 3 segundos para evitar doble cobro.' }); return null; }
  const reply = result.status === 'APPROVED' ? `OK,${result.fare.final.toFixed(2)},${result.balance.toFixed(2)}\n` : `ERR,${SHORT[result.reason] ?? 'ERROR'}\n`;
  hardwareStatus(engine, { lastReply: reply.trim(), message: result.status === 'APPROVED' ? 'Lectura procesada: pago aprobado.' : `${result.reason}: ${result.message}${result.reason === 'TARJETA_NO_REGISTRADA' ? '. Copia este UID a CARD_UID_SAULO o CARD_UID_REGULAR en .env y reinicia.' : ''}` });
  return reply;
}
export async function startSerial(engine, path) {
  if (!path) { hardwareStatus(engine, { status: 'disabled', message: 'SIN_HARDWARE: configura SERIAL_PORT en sire-server/.env y reinicia. El pago HTTP sigue disponible.' }); console.warn('[Serial]', engine.state.hardware.message); return null; }
  hardwareStatus(engine, { status: 'connecting', port: path, message: `Abriendo ${path} a 9600 baudios…` });
  try {
    const { SerialPort } = await import('serialport');
    const { ReadlineParser } = await import('@serialport/parser-readline');
    const port = new SerialPort({ path, baudRate: 9600, autoOpen: false });
    port.on('error', e => { const message = serialErrorMessage(e, path); hardwareStatus(engine, { status: 'error', message, lastError: message }); console.error('[Serial]', message); });
    port.on('close', () => { const message = 'ARDUINO_DESCONECTADO: reconecta el cable USB y reinicia el servidor. El pago HTTP sigue disponible.'; hardwareStatus(engine, { status: 'disconnected', message }); console.warn('[Serial]', message); });
    port.pipe(new ReadlineParser({ delimiter: '\n' })).on('data', line => {
      try {
        console.log(`[Serial] ${line.trim()}`);
        const reply = handleSerialLine(engine, line);
        if (reply) {
          console.log(`[Serial → LCD] ${reply.trim()}`);
          port.write(reply, e => { if (e) { const message = `ERROR_RESPUESTA_LCD: ${e.message}. Revisa USB y sketch.`; hardwareStatus(engine, { lastError: message }); console.error('[Serial]', message); } });
        }
      } catch (e) { console.error('[Serial]', e.message); if (port.isOpen) port.write('ERR,ERROR\n'); }
    });
    port.open(e => {
      if (e) { const message = serialErrorMessage(e, path); hardwareStatus(engine, { status: 'error', message, lastError: message }); console.warn('[Serial]', message); }
      else { hardwareStatus(engine, { status: 'connected', lastError: null, message: `Arduino conectado a ${path}. Esperando UID del RC522.` }); console.log(`[Serial] Conectado a ${path}, 9600 baudios`); }
    });
    return port;
  } catch (e) { const message = serialErrorMessage(e, path); hardwareStatus(engine, { status: 'error', message, lastError: message }); console.warn('[Serial]', message); return null; }
}
