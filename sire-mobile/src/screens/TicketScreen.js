import { useEffect, useState } from 'react';
import { Image, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { getLastTicket } from '../services/api';
import { colors } from '../theme/colors';
import { Ionicons } from '@expo/vector-icons';
import FadeIn from '../components/FadeIn';

const Row = ({ k, v }) => <View style={s.row}><Text style={s.k}>{k}</Text><Text style={s.v}>{v}</Text></View>;

export default function TicketScreen({ navigation, route }) {
  const [t, setT] = useState(route.params?.ticket ?? null), [error, setError] = useState(''), [loading, setLoading] = useState(true);
  useEffect(() => { let active = true; if (route.params?.ticket) { setT(route.params.ticket); setLoading(false); return; } getLastTicket().then(next => { if (active) setT(next); }).catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [route.params?.ticket]);
  if (!t) return <SafeAreaView style={s.root}><Text>{loading ? 'Cargando ticket…' : error || 'Aún no tienes un pago aprobado.'}</Text><Pressable style={s.btn} onPress={() => navigation.goBack()}><Text style={s.btnText}>Volver</Text></Pressable></SafeAreaView>;
  return (
    <SafeAreaView style={s.root}>
      <ScrollView contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10 }}><Text style={{ fontSize: 31, fontWeight: '800', letterSpacing: -1.5, color: '#355731' }}>sire.</Text><Text style={{ color: '#97aa8b', fontSize: 10, letterSpacing: 1 }}>TICKET DIGITAL</Text></View>
      <FadeIn>
      <View style={s.ticket}>
        <View style={{ width: 56, height: 56, borderRadius: 20, backgroundColor: '#edf5e6', justifyContent: 'center', alignItems: 'center', alignSelf: 'center', marginBottom: 12 }}><Ionicons name="checkmark" size={29} color="#7da368" /></View>
        <Text style={s.paid}>¡Pagaste!</Text>
        {t.baseFare !== t.amount && <Text style={s.old}>S/ {t.baseFare.toFixed(2)}</Text>}
        <Text style={s.amount}><Text style={s.cur}>S/ </Text>{t.amount.toFixed(2)}</Text>
        <Text style={s.type}>{t.fareType}</Text>
        <Text style={s.company}>{t.company}</Text>
        <Text style={s.date}>{t.date}   |   {t.time}</Text>
        <View style={s.code}>
          <Text style={s.codeLabel}>CÓDIGO DE SEGURIDAD</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>{t.securityCode.map((d, i) => <Text key={i} style={s.digit}>{d}</Text>)}</View>
        </View>
        <Text style={s.data}>DATOS TICKET</Text>
        <Row k="Paradero de Subida" v={t.boardingStop} />
        <Row k="Nro. de operación" v={t.operationNo} />
        <Row k="Nro. de Ticket" v={t.ticketNo} />
      </View>
      </FadeIn>
      <Pressable style={s.btn} onPress={() => navigation.goBack()}><Text style={s.btnText}>Volver</Text></Pressable>
      <Text style={s.help}>Un viaje más. Un destino más cerca.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f5f7f1', padding: 24, justifyContent: 'space-between' },
  logo: { width: 140, height: 64 },
  ticket: { backgroundColor: '#fff', padding: 26, borderRadius: 24, gap: 6, borderWidth: 1, borderColor: '#e2ead9' },
  paid: { color: '#587849', fontSize: 17, fontWeight: '500', textAlign: 'center' },
  old: { fontSize: 12, color: '#afbaa3', textDecorationLine: 'line-through', textAlign: 'center', marginTop: 6 },
  amount: { fontSize: 49, fontWeight: '600', letterSpacing: -2, textAlign: 'center', color: '#355f37' }, cur: { fontSize: 23, fontWeight: '400', color: '#9bae8d' },
  type: { fontSize: 11, color: '#89a475', fontWeight: '500', textAlign: 'center' },
  company: { fontSize: 13, marginTop: 16, color: '#5b794e', textAlign: 'center' }, date: { fontSize: 11, color: '#a5b295', textAlign: 'center' },
  code: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderBottomWidth: 1, borderStyle: 'dashed', borderColor: '#e3ecd9', paddingVertical: 18, marginVertical: 18 },
  codeLabel: { color: '#a0b08f', fontSize: 8, letterSpacing: 1 },
  digit: { backgroundColor: '#f0f5e9', color: '#72915c', paddingHorizontal: 10, paddingVertical: 7, borderRadius: 9, fontSize: 18, fontWeight: '500' },
  data: { color: '#a6b299', fontSize: 8, letterSpacing: 1.5, marginBottom: 6 },
  row: { paddingVertical: 6, gap: 5 }, k: { color: '#abb79d', fontSize: 10 }, v: { fontSize: 11, fontWeight: '500', color: '#768e63', flexShrink: 1 },
  btn: { backgroundColor: '#285c3b', padding: 18, borderRadius: 14, alignItems: 'center' }, btnText: { color: '#e6f0db', fontWeight: '500', fontSize: 13 },
  help: { color: '#afbaa2', textAlign: 'center', fontSize: 10 },
});
