import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import MapView, { Marker, Polyline, UrlTile } from 'react-native-maps';
import { searchRoutes, PLACES } from '../services/api';
import { colors } from '../theme/colors';

export default function RoutePlannerScreen() {
  const [origin, setOrigin] = useState('Estación Bayóvar');
  const [dest, setDest] = useState('Universidad Continental');
  const [routes, setRoutes] = useState([]);
  const [sel, setSel] = useState(null);
  const [loading, setLoading] = useState(false);

  const go = async () => { setLoading(true); const r = await searchRoutes(origin, dest); setRoutes(r); setSel(r[0]); setLoading(false); };
  const a = PLACES[origin], b = PLACES[dest];

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <View style={s.form}>
        <Text style={{ color: '#829c70', fontSize: 10, letterSpacing: 1.2, marginBottom: 5 }}>ENCUENTRA TU PRÓXIMO CAMINO</Text>
        <Text style={{ color: '#a7b59a', fontSize: 10, marginBottom: 8 }}>Rutas ilustrativas · sin horarios en vivo</Text>
        <TextInput style={s.input} value={origin} onChangeText={setOrigin} placeholder="Origen" />
        <TextInput style={s.input} value={dest} onChangeText={setDest} placeholder="Destino" />
        <Pressable style={s.btn} onPress={go}><Text style={s.btnText}>Buscar rutas</Text></Pressable>
      </View>

      {/* OpenStreetMap (gratis). En producción: usar un proveedor con API key (Mapbox) y respetar la política de tiles de OSM. */}
      <MapView style={{ flex: 1 }} mapType={Platform.OS === 'android' ? 'none' : 'standard'} initialRegion={{ latitude: -11.96, longitude: -77.02, latitudeDelta: 0.15, longitudeDelta: 0.15 }}>
        <UrlTile urlTemplate="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maximumZ={19} />
        {a && <Marker coordinate={a} title={origin} />}
        {b && <Marker coordinate={b} title={dest} pinColor={colors.sire} />}
        {sel && <Polyline coordinates={sel.coords} strokeColor={colors.sire} strokeWidth={5} />}
      </MapView>

      <ScrollView style={s.sheet}>
        {loading && <ActivityIndicator color={colors.sire} />}
        {routes.map((r) => (
          <Pressable key={r.id} onPress={() => setSel(r)} style={[s.card, sel?.id === r.id && s.cardOn]}>
            <Text style={s.time}>{Math.floor(r.minutes / 60)} h {r.minutes % 60} min</Text>
            <Text>{r.legs.map((l) => `🚌 ${l}`).join('  ›  ')}</Text>
            <Text style={s.meta}>{r.frequency} desde {r.boarding}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  form: { padding: 22, gap: 10, backgroundColor: '#f5f7f1' },
  input: { borderWidth: 1, borderColor: '#e0e8d7', backgroundColor: '#fff', borderRadius: 13, padding: 15, fontSize: 13, color: '#5d7d4b' },
  btn: { backgroundColor: '#2e6242', padding: 16, borderRadius: 13, alignItems: 'center', marginTop: 3 }, btnText: { color: '#e6f1da', fontWeight: '500', fontSize: 12 },
  sheet: { maxHeight: 240, backgroundColor: '#f5f7f1' },
  card: { marginHorizontal: 20, marginVertical: 8, padding: 18, borderRadius: 18, borderWidth: 1, borderColor: '#e1e9d9', backgroundColor: '#fff', gap: 7 }, cardOn: { borderColor: '#8daa77', backgroundColor: '#f0f6e9' },
  time: { fontSize: 21, fontWeight: '500', color: '#5a7b48', letterSpacing: -.5 }, meta: { color: '#a1b190', fontSize: 10 },
});
