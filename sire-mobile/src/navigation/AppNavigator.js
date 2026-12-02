import { createDrawerNavigator, DrawerContentScrollView } from '@react-navigation/drawer';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import DashboardScreen from '../screens/ModernDashboard';
import TrackingScreen from '../screens/TrackingScreen';
import RoutePlannerScreen from '../screens/RoutePlannerScreen';
import TicketScreen from '../screens/TicketScreen';
import PlaceholderScreen from '../screens/PlaceholderScreen';
import RechargeScreen from '../components/MockYapeRecharge';
import { colors } from '../theme/colors';
import { useAuth } from '../auth/AuthContext';

const MENU = [
  { section: 'Mi Sire', items: [['Ver Perfil', 'person', 'Perfil'], ['Ajustes', 'settings', 'Ajustes'], ['Notificación', 'notifications-outline', 'Notificaciones']] },
  { section: 'Mi Tarjeta Sire', items: [['Recargar Sire', 'cash-outline', 'Recargar'], ['Configurar Tarjeta', 'card-outline', 'Configurar'], ['Puntos Sire', 'location-outline', 'Puntos']] },
  { section: 'Sire Rutas', items: [['Cómo Llegar a', 'map-outline', 'Rutas'], ['Buscar Rutas', 'git-network-outline', 'Rutas'], ['Ver Inf. de Bus / Línea', 'bus-outline', 'Bus']] },
];

function DrawerContent({ navigation }) {
  const auth = useAuth();
  return (
    <DrawerContentScrollView contentContainerStyle={s.drawer}>
      <Text style={s.menuTitle}>sire<Text style={{ color: '#c2dc9d' }}>.</Text></Text><Text style={s.identity}>{auth.user.name} · Mi cuenta</Text>
      {MENU.map((g) => (
        <View key={g.section} style={{ marginBottom: 20 }}>
          <Text style={s.section}>{g.section}</Text>
          {g.items.map(([label, icon, to]) => (
            <Pressable key={label} style={s.item} onPress={() => navigation.navigate(to)}>
              <Ionicons name={icon} size={22} color="#fff" /><Text style={s.itemText}>{label}</Text>
            </Pressable>
          ))}
        </View>
      ))}
      <Pressable style={[s.item, s.logout]} onPress={auth.lock}><Ionicons name="lock-closed-outline" size={20} color="#c4dda7" /><Text style={s.itemText}>Bloquear con mi clave</Text></Pressable>
      <Pressable style={s.item} onPress={() => auth.logout().catch(() => Alert.alert('No se pudo cerrar sesión', 'Intenta nuevamente.'))}><Ionicons name="log-out-outline" size={20} color="#c4dda7" /><Text style={s.itemText}>Cerrar sesión</Text></Pressable>
    </DrawerContentScrollView>
  );
}

const Drawer = createDrawerNavigator();
function Main() {
  return (
    <Drawer.Navigator drawerContent={(p) => <DrawerContent {...p} />} screenOptions={{ headerShown: false, drawerStyle: { backgroundColor: colors.menu, width: '82%' } }}>
      <Drawer.Screen name="Inicio" component={DashboardScreen} />
      <Drawer.Screen name="Rutas" component={RoutePlannerScreen} options={{ headerShown: true, title: 'Planificar ruta' }} />
      <Drawer.Screen name="Flota" component={TrackingScreen} />
      <Drawer.Screen name="Recargar" component={RechargeScreen} />
      {['Perfil', 'Ajustes', 'Notificaciones', 'Configurar', 'Puntos', 'Bus'].map((n) => <Drawer.Screen key={n} name={n} component={PlaceholderScreen} />)}
    </Drawer.Navigator>
  );
}

const Stack = createNativeStackNavigator();
export default function AppNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Main" component={Main} />
      <Stack.Screen name="Ticket" component={TicketScreen} options={{ presentation: 'modal' }} />
    </Stack.Navigator>
  );
}
const s = StyleSheet.create({
  drawer: { padding: 24, paddingTop: 58 },
  menuTitle: { color: '#fff', fontSize: 37, fontWeight: '800', letterSpacing: -2 },
  identity: { color: '#94b17b', fontSize: 11, marginTop: 7, marginBottom: 35 },
  section: { color: '#729263', fontSize: 10, fontWeight: '500', letterSpacing: 1.5, marginBottom: 12 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 13, backgroundColor: '#ffffff06', padding: 13, borderRadius: 11, marginBottom: 5 },
  itemText: { color: '#c5d8b5', fontSize: 12, fontWeight: '400' },
  logout: { marginTop: 25 },
});
