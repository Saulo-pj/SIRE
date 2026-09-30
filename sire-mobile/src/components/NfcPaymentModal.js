import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { payWithIphone, ticketFromValidation } from '../services/api';

export default function NfcPaymentModal({ onClose, onPaid }) {
  const [result, setResult] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(true);
  const waves = useRef([new Animated.Value(0), new Animated.Value(0), new Animated.Value(0)]).current;
  const requestId = useRef(`iphone-${Date.now()}-${Math.random().toString(36).slice(2)}`).current;
  const mounted = useRef(false), pending = useRef(false);
  async function charge() {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError('');
    try {
      const [payment] = await Promise.all([payWithIphone(requestId), new Promise(resolve => setTimeout(resolve, 1400))]);
      if (!mounted.current) return;
      setResult(payment); onPaid();
      Haptics.notificationAsync(payment.status === 'APPROVED' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {});
    } catch (e) { if (mounted.current) setError(e.message); }
    finally { pending.current = false; if (mounted.current) setBusy(false); }
  }
  useEffect(() => {
    mounted.current = true;
    const animations = waves.map((wave, i) => Animated.loop(Animated.sequence([
      Animated.delay(i * 250), Animated.timing(wave, { toValue: 1, duration: 1300, useNativeDriver: true }),
      Animated.timing(wave, { toValue: 0, duration: 0, useNativeDriver: true }),
    ])));
    animations.forEach(a => a.start()); charge();
    return () => { mounted.current = false; animations.forEach(a => a.stop()); };
  }, []);
  const ok = result?.status === 'APPROVED';
  return <Modal transparent animationType="fade" onRequestClose={() => { if (!busy) onClose(ok ? ticketFromValidation(result) : null); }}>
    <View style={s.overlay}><View style={s.panel}>
      <Text style={s.title}>Pago NFC</Text>
      <Text style={s.note}>Simulación por HTTP · no usa Apple Pay ni NFC del iPhone</Text>
      <View style={s.animation}>
        {busy ? waves.map((wave, i) => <Animated.View key={i} style={[s.wave, {
          opacity: wave.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }),
          transform: [{ scale: wave.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1.6] }) }],
        }]} />) : <Text style={{ fontSize: 64, color: ok ? '#16843a' : '#b91c1c' }}>{ok ? '✓' : '!'}</Text>}
      </View>
      {busy ? <Text style={s.message}>Acerca tu iPhone al validador</Text> : result ? <>
        <Text style={[s.message, { color: ok ? '#16843a' : '#b91c1c' }]}>{result.message}</Text>
        {ok && <><Text style={s.amount}>S/ {result.fare.final.toFixed(2)}</Text><Text>Nuevo saldo: S/ {result.balance.toFixed(2)}</Text></>}
      </> : <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      {!busy && error && <Pressable style={s.button} onPress={charge}><Text style={s.buttonText}>Consultar / reintentar el mismo pago</Text></Pressable>}
      {!busy && <Pressable style={s.button} onPress={() => onClose(ok ? ticketFromValidation(result) : null)}><Text style={s.buttonText}>{ok ? 'Ver ticket digital' : 'Cerrar'}</Text></Pressable>}
    </View></View>
  </Modal>;
}
const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: '#112b20b0', alignItems: 'center', justifyContent: 'center', padding: 24 },
  panel: { backgroundColor: '#fbfcf8', borderRadius: 30, padding: 28, width: '100%', alignItems: 'center', gap: 14 },
  title: { fontSize: 27, fontWeight: '600', color: '#345837', letterSpacing: -.8 }, note: { textAlign: 'center', color: '#a0b28e', fontSize: 10, lineHeight: 17 },
  animation: { width: 170, height: 170, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  wave: { position: 'absolute', width: 100, height: 100, borderRadius: 50, borderWidth: 2, borderColor: '#7ba667' },
  message: { textAlign: 'center', fontSize: 16, fontWeight: '500', color: '#6d8a58' }, amount: { fontSize: 43, fontWeight: '600', color: '#385e37', letterSpacing: -1.3 },
  error: { color: '#b76555', textAlign: 'center', fontSize: 12, lineHeight: 19 }, button: { backgroundColor: '#2f6140', padding: 17, borderRadius: 14, width: '100%', marginTop: 10 }, buttonText: { color: '#e2efd4', textAlign: 'center', fontWeight: '500', fontSize: 12 },
});
