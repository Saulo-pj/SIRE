import {useEffect, useRef, useState} from 'react';
import {request} from '../../shared/web/session.js';
import './desktop-pos.css';

const money = cents => `S/ ${(cents / 100).toFixed(2)}`;
const masked = name => {
  const [first, last] = (name || 'Pasajero').trim().split(/\s+/);
  return last ? `${first} ${last[0]}.` : first;
};
const fareType = profile => ({regular: 'Regular', universitario: 'Medio Pasaje', escolar: 'Medio Pasaje', conadis: 'CONADIS'})[profile];
function readerHelp(message) {
  if (/access denied|permission|busy|ocupado|denegado/i.test(message)) return 'El puerto está ocupado. Cierra el Monitor Serie u otra aplicación que esté usando el Arduino y vuelve a conectar.';
  if (/not found|cannot find|desconectado|no such|no se encuentra|no existe|error code 433/i.test(message)) return 'Windows no encuentra el Arduino. Revisa el cable USB y vuelve a conectar el puerto.';
  return 'No se pudo preparar el lector. Revisa el cable USB y vuelve a conectar el puerto.';
}
function ProgressDots() {
  return <span className="pos-progress-dots" aria-hidden="true"><i/><i/><i/></span>;
}

function Timeline({tracking}) {
  const stops = tracking?.timeline || [];
  const current = stops.findIndex(stop => stop?.kind === 'current');
  const next = stops.findIndex(stop => stop?.kind === 'next');
  const eta = tracking?.error ? null : tracking?.etaSeconds;
  return <section className="pos-timeline" aria-label="Paraderos de la ruta">
    {stops.some(Boolean) ? <ol>{stops.map((stop, index) => stop ?
      <li key={`${index}-${stop.id}`} className={index === current || (current < 0 && index === next) ? 'current' : ''}>
        <span>{index === current ? 'Actual' : stop.kind === 'previous' ? 'Anterior' : index === next ? 'Próximo' : 'Siguiente'}</span>
        <strong>{stop.name}</strong>
        {index === next && Number.isFinite(eta) && <small>{Math.max(0, Math.ceil(eta / 60))} min</small>}
      </li> : null)}</ol> : <p>Esperando paraderos…</p>}
  </section>;
}

function Payment({payment, selected, reading, detected, readerDisconnected}) {
  const approved = payment?.status === 'APPROVED';
  const declined = payment?.code === 'INSUFFICIENT_BALANCE';
  const waiting = !payment && !detected && !readerDisconnected && !reading;
  const status = approved ? 'Cobro confirmado' : declined ? 'Saldo insuficiente' : payment ? 'Cobro sin confirmar' : detected === 'physical' ? 'Tarjeta leída' : detected === 'virtual' ? 'Celular detectado' : readerDisconnected ? 'Lector desconectado' : reading ? 'Cobrando' : 'Esperando cobro';
  const base = payment?.baseFareCents ?? selected?.amountCents;
  return <section className={`pos-payment ${approved ? 'approved' : payment ? 'declined' : ''}`} aria-label="Estado del cobro" aria-live="polite">
    {Number.isFinite(base) && <div className="pos-base">Tarifa seleccionada <strong>{money(base)}</strong></div>}
    <div className="pos-feedback">
      <div key={payment?.sequence || status} className={`pos-payment-icon ${payment ? 'pop' : ''}`} aria-hidden="true">{waiting ? <span className="pos-waiting-spinner"/> : approved ? '✓' : payment ? '!' : '◌'}</div>
      <h1>{status}{waiting && <span className="pos-waiting-ellipsis" aria-hidden="true"><span>.</span><span>.</span><span>.</span></span>}</h1>
      {payment?.name && <p>{masked(payment.name)}</p>}
      {detected && <p>Lectura de prueba, sin cobro</p>}
    </div>
    {approved && <div className="pos-amount"><span>{fareType(payment.profile) || payment.fareType || 'Pasaje'}</span><strong>{money(payment.amountCents)}</strong></div>}
    {declined && <div className="pos-amount"><span>{fareType(payment.profile) || 'Importe cobrado'}</span><strong>{money(0)}</strong></div>}
  </section>;
}

export default function DesktopPOS({user, lock, closeRoute, demoAccess = false}) {
  const [state, setState] = useState(null);
  const [serverOnline, setServerOnline] = useState(null);
  const [reader, setReader] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [readerAction, setReaderAction] = useState('');
  const [readerError, setReaderError] = useState('');
  const [enrollment, setEnrollment] = useState(null);
  const [copyMessage, setCopyMessage] = useState('');
  const enrollmentInput = useRef(null);
  const [payment, setPayment] = useState(null);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pin, setPin] = useState('');
  const [draft, setDraft] = useState({plate: '', direction: 'A', baseUrl: '', busId: '', port: '', serverUrl: ''});
  const settings = useRef(null), closing = useRef(null), audio = useRef(null), sequence = useRef(0);
  const paymentTimer = useRef(null), operation = useRef(false);
  const seenEvent = useRef(null), seenProof = useRef(null);
  const journey = state?.journey;
  const active = journey && !journey.endedAt;
  const owned = !journey?.driverEmail || !user || journey.driverEmail === user.email;
  const canCharge = Boolean(state && (!active || owned));

  useEffect(() => {
    let stopped = false, timer;
    async function poll() {
      try {
        const value = await request('/local-state');
        if (!stopped) {
          setServerOnline(true);
          if (!operation.current) setState(value);
        }
      } catch (e) {
        if (!stopped) {
          setServerOnline(false);
          if (!operation.current) setError(e.message);
        }
      } finally {
        if (!stopped) timer = setTimeout(poll, 2500);
      }
    }
    poll();
    return () => { stopped = true; clearTimeout(timer); clearTimeout(paymentTimer.current); audio.current?.close(); };
  }, []);

  function showPayment(result) {
    clearTimeout(paymentTimer.current);
    setPayment({...result, sequence: ++sequence.current});
    paymentTimer.current = setTimeout(() => setPayment(null), 5000);
    const context = audio.current || enableSound();
    if (!context) return;
    if (context.state === 'suspended') void context.resume().catch(() => {});
    const tones = result.status === 'APPROVED' ? [540, 740] : [310, 220];
    tones.forEach((frequency, index) => {
      const tone = context.createOscillator(), volume = context.createGain();
      const start = context.currentTime + index * .13;
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(.09, start);
      volume.gain.exponentialRampToValueAtTime(.001, start + .16);
      tone.connect(volume).connect(context.destination);
      tone.start(start);
      tone.stop(start + .17);
    });
  }

  useEffect(() => {
    if ((!settingsOpen && !canCharge) || demoAccess) return;
    let stopped = false, timer, armed = false;
    async function poll() {
      let delay = 850;
      try {
        const value = await request('/pos/reader');
        if (stopped) return;
        setReader(value);
        if (operation.current || (!canCharge && !settingsOpen)) return;
        const result = value.authentication?.payment;
        if (result?.id && result.id !== seenProof.current) {
          seenProof.current = result.id;
          showPayment(result);
        }
        setReading(Boolean(value.pendingAuthentication && Date.parse(value.pendingAuthentication.expiresAt) > Date.now()));
        if (!value.connected) { armed = false; return; }
        const event = value.event;
        if (!event && !value.pendingAuthentication && (!armed || !value.diagnostics?.commandAt)) {
          await request('/pos/reader/rearm', {});
          armed = true;
        } else if (event && !event.expired && event.id !== seenEvent.current && value.selectionId && canCharge &&
          (event.type === 'physical' ? value.cardPaymentEnabled : value.paymentEnabled)) {
          armed = false;
          if (event.type === 'physical') {
            setReading(true);
            try {
              const receipt = await request('/pos/reader/card-payment', {eventId: event.id});
              seenEvent.current = event.id;
              if (!stopped) {setError('');showPayment(receipt);}
            } catch (error) {
              if (error.status && error.status < 500) {
                seenEvent.current = event.id;
                await request('/pos/reader/rearm', {});
              }
              throw error;
            } finally {
              if (!stopped) setReading(false);
            }
          } else if (event.type === 'virtual') {
            await request('/pos/reader/authenticate', {credentialId: event.identifier});
            seenEvent.current = event.id;
            if (!stopped) setReading(true);
          }
        } else if (event?.expired || value.authentication || (value.pendingAuthentication && Date.parse(value.pendingAuthentication.expiresAt) <= Date.now())) {
          await request('/pos/reader/rearm', {});
          armed = true;
        }
      } catch (e) {
        if (!stopped) setError(e.message);
        delay = 1500;
      } finally {
        if (!stopped) timer = setTimeout(poll, delay);
      }
    }
    poll();
    return () => { stopped = true; clearTimeout(timer); };
  }, [canCharge, demoAccess, settingsOpen]);

  async function run(action) {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    setError('');
    try { await action(); } catch (e) { setError(e.message); }
    finally { operation.current = false; setBusy(false); }
  }
  function enableSound() {
    const Audio = window.AudioContext;
    if (Audio) {
      audio.current ||= new Audio();
      audio.current.resume().catch(() => {});
      return audio.current;
    }
  }
  function openSettings() {
    const config = state?.trackingConfig;
    setDraft(value => ({...value, baseUrl: config?.baseUrl || '', busId: config?.busId || '', port: reader?.port || '', serverUrl: window.location.origin}));
    setError('');
    setReaderError('');
    setSettingsOpen(true);
    settings.current.showModal();
    if (!demoAccess) void request('/pos/reader').then(setReader).catch(e => setError(e.message));
  }
  async function testReader(action) {
    setReaderAction(action);
    setReaderError('');
    try {
      setReader(await request(`/pos/reader/${action}`, action === 'configure' ? {port:draft.port.trim()} : {}));
    } catch (e) {
      setReaderError(e.message);
    } finally {
      setReaderAction('');
    }
  }
  async function copyEnrollment() {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(enrollment.code);
      else {
        enrollmentInput.current.select();
        if (!document.execCommand('copy')) throw new Error();
      }
      setCopyMessage('Código copiado.');
    } catch {
      enrollmentInput.current.select();
      setCopyMessage('Código seleccionado. Pulsa Ctrl+C.');
    }
  }
  const readerIssue = readerError || reader?.error;
  const diagnosis = reader?.diagnostics;
  const readerWaiting = Boolean(reader?.connected && diagnosis?.commandAt && !reader?.event && !readerIssue);
  const readerElapsed = diagnosis?.commandAt ? Date.now() - diagnosis.commandAt : 0;
  const lanAddress = state?.lanAddresses?.find(address => address === '192.168.18.130') ||
    state?.lanAddresses?.find(address => address.startsWith('192.168.'));
  const mobileOrigin = lanAddress ? `http://${lanAddress}:${location.port || '3001'}` : location.origin;
  async function start() {
    const config = state.trackingConfig;
    if (!demoAccess && config?.baseUrl) {
      await request('/local-tracking', {...config, plate: draft.plate.trim(), direction: draft.direction});
    }
    setState(await request('/local-driver', {action:'start', plate:draft.plate.trim(), direction:draft.direction}));
  }
  return <main className="pos-shell">
    {payment?.status === 'APPROVED' && <aside key={payment.sequence} className="pos-payment-toast" role="status">
      <span aria-hidden="true">✓</span><div><strong>Pago aprobado</strong><div>{money(payment.amountCents)} descontados</div></div>
    </aside>}
    <header className="pos-header">
      <Timeline tracking={state?.tracking}/>
      <div className="pos-shift">
        <div><strong>{active ? journey.plate : 'SiRE POS'}</strong><span>Tigrillo · Ruta 1287</span>{reader?.connected && <small role="status">Arduino conectado</small>}</div>
        <button className="pos-icon" type="button" title="Ajustes" aria-label="Ajustes" onClick={openSettings}>⚙</button>
        {active && owned && <button className="pos-icon pos-exit" title="Cerrar Ruta" aria-label="Cerrar Ruta" onClick={() => {setPin(''); setError(''); closing.current.showModal();}}><span aria-hidden="true">⇥</span> Cerrar Ruta</button>}
      </div>
    </header>
    {canCharge ? <div className="pos-workspace">
      <section className="pos-fares" aria-label="Tarifas">{state.fares.map(cents => <button key={cents} disabled={busy || reading} aria-pressed={state.selected?.amountCents === cents} onClick={() => {
        enableSound();
        void run(async () => {
          setState(await request(demoAccess ? '/local-fare' : '/pos/reader/fare', {amountCents:cents}));
          setPayment(null);
        });
      }}>{money(cents)}</button>)}</section>
      <Payment selected={state.selected} payment={payment} reading={reading} readerDisconnected={reader?.connected === false} detected={reader?.event?.type === 'virtual' && !reader.paymentEnabled && !reader.event.expired ? 'virtual' : null}/>
      {error && <p role="alert">{error}</p>}
    </div> : <section className="pos-pretrip">
      <h1>{active ? 'Ruta asignada a otro conductor' : 'Preparando cabina…'}</h1>
      {error && <p role="alert">{error}</p>}
    </section>}
    <dialog className="pos-settings" ref={settings} onClose={() => {setSettingsOpen(false);setEnrollment(null);setCopyMessage('');}}>
      <header><h2>Ajustes</h2><button className="pos-icon" aria-label="Cerrar ajustes" onClick={() => settings.current.close()}>×</button></header>
      {state && !active && <form onSubmit={e => {e.preventDefault(); void run(start);}}>
        <label>Placa<input required maxLength={16} placeholder="ABC-123" value={draft.plate} onChange={e => setDraft({...draft, plate:e.target.value.toUpperCase()})}/></label>
        <label>Sentido<select value={draft.direction} onChange={e => setDraft({...draft, direction:e.target.value})}><option value="A">Profam → Jicamarca</option><option value="B">Jicamarca → Profam</option></select></label>
        <button disabled={busy || !draft.plate.trim()}>Iniciar ruta</button>
      </form>}
      <div className="pos-reader-status" role="status">
        <p><span className={`pos-state-dot ${serverOnline === true ? 'online' : serverOnline === false ? 'offline' : ''}`}/>{serverOnline === true ? 'Windows conectado al servidor SiRE' : serverOnline === false ? 'Windows no recibió respuesta de SiRE' : 'Comprobando la red de SiRE'}</p>
        <p><span className={`pos-state-dot ${serverOnline && reader?.mobileRecentlySeen ? 'online' : ''}`}/>{serverOnline && reader?.mobileRecentlySeen ? 'SiRE Móvil activo en este servidor' : 'Sin actividad móvil reciente. Abre SiRE Móvil e inicia sesión.'}</p>
      </div>
      <label>Servidor SiRE LAN<input value={draft.serverUrl} onChange={e => setDraft({...draft, serverUrl:e.target.value})}/></label>
      <label>Dirección para SiRE Móvil<input readOnly value={mobileOrigin} onFocus={e => e.target.select()}/></label>
      {window.sirePOS?.openSettings && <button disabled={busy} onClick={() => void run(async () => {
        const result = await window.sirePOS.openSettings(draft.serverUrl);
        if (!result.ok) throw new Error(result.error);
      })}>Cambiar servidor LAN</button>}
      <button disabled={busy} onClick={() => void run(async () => {await request('/health'); setError('Servidor SiRE operativo.');})}>Validar servidor actual</button>
      <label>URL de telemetría<input value={draft.baseUrl} onChange={e => setDraft({...draft, baseUrl:e.target.value})}/></label>
      <label>ID de bus<input value={draft.busId} onChange={e => setDraft({...draft, busId:e.target.value})}/></label>
      <button disabled={busy || !state} onClick={() => void run(async () => setState(await request('/local-tracking', {...state.trackingConfig, baseUrl:draft.baseUrl, busId:draft.busId, plate:journey?.plate || draft.plate, direction:journey?.direction || draft.direction})))}>Guardar y conectar</button>
      {!demoAccess && <><label>Puerto serial del Arduino<input placeholder="COM3" value={draft.port} onChange={e => setDraft({...draft, port:e.target.value.toUpperCase()})}/></label>
        <button disabled={busy || !!readerAction || !/^COM[1-9]\d{0,2}$/i.test(draft.port.trim())} onClick={() => void testReader('configure')}>Conectar puerto</button>
        <button disabled={busy || !!readerAction || !reader?.connected} onClick={() => void testReader('rearm')}>Preparar lectura</button>
        <div className="pos-reader-status" role="status">
          <strong>{readerAction === 'configure' ? 'Conectando con el Arduino…' : readerIssue ? 'Hay un problema con el lector' : reader?.connected ? `USB conectado correctamente (${reader.port})` : reader ? 'Arduino desconectado' : 'Comprobando el Arduino…'}</strong>
          {readerIssue && <><p>{readerHelp(readerIssue)}</p><details><summary>Detalle técnico</summary>{readerIssue}</details></>}
          {diagnosis?.hardwareWarning && <p>{diagnosis.hardwareWarning}</p>}
          {diagnosis?.readingHint && <p>{diagnosis.readingHint}</p>}
          {readerAction === 'rearm' && <p>Preparando lectura <ProgressDots/></p>}
          {readerAction !== 'rearm' && readerWaiting && (readerElapsed < 20000 ? <p>{diagnosis.acknowledgedAt ? 'Arduino respondió. Esperando lectura' : 'Esperando confirmación del Arduino'} <ProgressDots/> <small>{Math.floor(readerElapsed / 1000)} s</small>. Acerca una tarjeta al RC522.</p> : <p>{diagnosis.acknowledgedAt ? 'Pasaron 20 segundos sin detectar una tarjeta.' : 'El Arduino no confirmó la orden en 20 segundos.'} Retira la tarjeta, pulsa Preparar lectura y vuelve a acercarla. Si persiste, revisa el cable USB y las conexiones del RC522 con la placa desconectada.</p>)}
        </div>
        {reader?.event && !reader.event.expired && <p role="status">{reader.event.type === 'physical' ? 'Tarjeta detectada' : 'Celular detectado por NFC'}</p>}
        {reader?.event?.type === 'physical' && !reader.event.expired && <button disabled={busy} onClick={() => void run(async () => {
          const value = await request('/pos/card-enrollments', {uid:reader.event.identifier});
          setEnrollment(value);
          setCopyMessage('');
        })}>Generar código de vinculación</button>}</>}
      {enrollment && <div className="pos-reader-status">
        <label>Código de vinculación<input ref={enrollmentInput} readOnly value={enrollment.code} onFocus={e => e.target.select()}/></label>
        <button type="button" className="pos-icon" disabled={Date.parse(enrollment.expiresAt) <= Date.now()} onClick={copyEnrollment}>Copiar código</button>
        <p role="status">{Date.parse(enrollment.expiresAt) <= Date.now() ? 'El código venció. Acerca la tarjeta y genera otro.' : copyMessage || 'Pégalo en SiRE Móvil. El código vence a los dos minutos.'}</p>
      </div>}
      <div className="pos-diagnostics" role="status">{[error, state?.tracking?.error, ...(state?.lanAddresses || [])].filter(Boolean).map((line, index) => <p key={index}>{typeof line === 'string' ? line : JSON.stringify(line)}</p>)}</div>
    </dialog>
    <dialog className="pos-close-dialog" ref={closing}>
      <h2>Cerrar Ruta</h2>
      <form onSubmit={e => {e.preventDefault(); void run(async () => {
        if (demoAccess) {
          setState(await request('/local-driver', {action:'close'}));
          lock?.();
        } else await closeRoute(pin);
        closing.current?.close();
      });}}>
        {!demoAccess && <label>PIN del conductor<input autoFocus required type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{6}" maxLength={6} value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))}/></label>}
        {error && <p role="alert">{error}</p>}
        <div><button type="button" onClick={() => closing.current.close()}>Cancelar</button><button className="pos-confirm" disabled={busy || (!demoAccess && pin.length !== 6)}>Cerrar Ruta</button></div>
      </form>
    </dialog>
  </main>;
}

