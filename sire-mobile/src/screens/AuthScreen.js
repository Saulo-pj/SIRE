import { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../auth/AuthContext';
import FadeIn from '../components/FadeIn';
export default function AuthScreen() {
  const auth = useAuth(), [name, setName] = useState(''), [email, setEmail] = useState(''), [password, setPassword] = useState(''), [visible, setVisible] = useState(false), [registering, setRegistering] = useState(false);
  const [enrollment, setEnrollment] = useState(null), [pin, setPin] = useState(''), [firstPin, setFirstPin] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const pinMode = Boolean(auth.record || enrollment);
  async function submit(value = pin) {
    if (pending.current) return; pending.current = true; setBusy(true); setError('');
    try {
      if (auth.record) await auth.unlock(value);
      else if (!enrollment) {
        if (registering) await auth.register(name, email, password);
        setEnrollment(await auth.login(email, password)); setPassword(''); setRegistering(false);
      }
      else if (!firstPin) { setFirstPin(value); setPin(''); }
      else { if (value !== firstPin) { setFirstPin(''); throw new Error('Las claves no coinciden. Elige tu clave otra vez.'); } await auth.setup(enrollment.enrollmentToken, value); }
      Haptics.selectionAsync().catch(() => {});
    } catch (e) { setError(e.message); setPin(''); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {}); }
    finally { pending.current = false; setBusy(false); }
  }
  function digit(value) {
    if (busy || pin.length >= 6) return;
    const next = pin + value; setPin(next); setError(''); Haptics.selectionAsync().catch(() => {});
    if (next.length === 6) submit(next);
  }
  async function forget() { try { await auth.logout(); setEnrollment(null); setFirstPin(''); setPin(''); setError(''); } catch { setError('No se pudo borrar la sesión guardada. Intenta nuevamente.'); } }
  if (!auth.ready) return <View style={s.loading}><Text style={s.loadingBrand}>sire.</Text><ActivityIndicator color="#24744e" /></View>;
  return <SafeAreaView style={s.root}><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}><ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
    <View style={s.brandRow}><View style={s.brandMark}><Text style={s.brandS}>S</Text></View><Text style={s.brand}>sire<Text style={{ color: '#63a95e' }}>.</Text></Text><View style={{ flex: 1 }} /><Text style={s.brandCaption}>TU CIUDAD, CONTIGO</Text></View>
    <FadeIn key={pinMode ? 'pin' : 'login'}>
      {pinMode ? <View style={s.pinIntro}><View style={s.avatar}><Ionicons name="lock-closed-outline" size={27} color="#456c4b" /></View><Text style={s.title}>{auth.record ? `Hola, ${auth.user.name}` : firstPin ? 'Una vez más.' : 'Tu nueva clave.'}</Text><Text style={s.subtitle}>{auth.record ? 'Ingresa tus seis dígitos y sigue tu camino.' : firstPin ? 'Confirma los seis dígitos de tu clave.' : 'Elige seis dígitos para entrar más rápido.'}</Text>
        <View style={s.dots}>{Array.from({ length: 6 }, (_, i) => <View key={i} style={[s.dot, i < pin.length && s.dotFilled]} />)}</View>
        {busy && <ActivityIndicator color="#36764e" style={{ marginTop: 12 }} />}
      </View> : <>
        <LinearGradient colors={['#164e3b', '#25634a']} style={s.hero}><View style={s.heroRing} /><View style={[s.heroRing, { right: -90, top: -100, width: 260, height: 260 }]} /><Ionicons name="navigate-outline" size={32} color="#c6e69d" /><Text style={s.heroTitle}>Tu próximo destino{ '\n' }empieza aquí.</Text><Text style={s.heroLabel}>MENOS FILAS. MÁS CAMINO.</Text></LinearGradient>
        <Text style={s.title}>{registering ? 'Crea tu cuenta SIRE' : 'Bienvenido a SIRE'}</Text><Text style={s.subtitle}>{registering ? 'Regístrate como pasajero para consultar tu saldo y pagar tu viaje.' : 'Inicia sesión una vez. Después, solo necesitarás tu clave de seis dígitos.'}</Text>
        {registering && <><Text style={s.label}>Nombre completo</Text><View style={s.inputRow}><Ionicons name="person-outline" size={19} color="#95a58e" /><TextInput style={s.input} placeholder="Tu nombre" placeholderTextColor="#a8b3a1" autoComplete="name" value={name} onChangeText={setName} accessibilityLabel="Nombre completo" /></View></>}
        <Text style={s.label}>Correo electrónico</Text><View style={s.inputRow}><Ionicons name="mail-outline" size={19} color="#95a58e" /><TextInput style={s.input} placeholder="tu@correo.com" placeholderTextColor="#a8b3a1" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" value={email} onChangeText={setEmail} accessibilityLabel="Correo electrónico" /></View>
        <Text style={s.label}>Contraseña</Text><View style={s.inputRow}><Ionicons name="lock-closed-outline" size={19} color="#95a58e" /><TextInput style={s.input} placeholder="Tu contraseña" placeholderTextColor="#a8b3a1" secureTextEntry={!visible} autoCapitalize="none" value={password} onChangeText={setPassword} accessibilityLabel="Contraseña" /><Pressable accessibilityLabel={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'} onPress={() => setVisible(!visible)}><Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color="#81947b" /></Pressable></View>
      </>}
      {(error || auth.storageError) && <Text accessibilityRole="alert" style={s.error}>{error || auth.storageError}</Text>}
      {pinMode ? <><View style={s.keypad}>{['1','2','3','4','5','6','7','8','9','','0','back'].map((value, i) => <Pressable key={i} disabled={busy || !value} accessibilityRole="button" accessibilityLabel={value === 'back' ? 'Borrar dígito' : value || 'Espacio'} onPress={() => value === 'back' ? setPin(pin.slice(0, -1)) : digit(value)} style={({ pressed }) => [s.key, pressed && { backgroundColor: '#e8efe1', transform: [{ scale: 0.94 }] }]}>{value === 'back' ? <Ionicons name="backspace-outline" size={24} color="#56734c" /> : <Text style={s.keyText}>{value}</Text>}</Pressable>)}</View><Pressable onPress={forget} disabled={busy}><Text style={s.forgot}>{auth.record ? 'Olvidé mi clave / cambiar de cuenta' : 'Volver al inicio de sesión'}</Text></Pressable></> : <><Pressable style={({ pressed }) => [s.submit, pressed && { opacity: 0.85 }]} onPress={() => submit()} disabled={busy || !email || !password || (registering && !name.trim())}>{busy ? <ActivityIndicator color="#fff" /> : <><Text style={s.submitText}>{registering ? 'Crear cuenta' : 'Iniciar sesión'}</Text><Ionicons name="arrow-forward" size={20} color="#d6edbc" /></>}</Pressable><Pressable onPress={() => { setRegistering(!registering); setError(''); }} disabled={busy}><Text style={[s.forgot, { textAlign: 'center', marginTop: 18 }]}>{registering ? 'Ya tengo una cuenta' : 'Crear cuenta de pasajero'}</Text></Pressable></>}
      <View style={s.secure}><Ionicons name="shield-checkmark-outline" size={14} color="#9dab94" /><Text style={s.secureText}>Tu acceso, protegido en este dispositivo.</Text></View>
    </FadeIn>
  </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}
const s = StyleSheet.create({
  root:{flex:1,backgroundColor:'#f6f8f2'},scroll:{padding:26,paddingBottom:35,flexGrow:1},loading:{flex:1,justifyContent:'center',alignItems:'center',backgroundColor:'#f6f8f2',gap:25},loadingBrand:{fontSize:50,fontWeight:'800',color:'#174e36',letterSpacing:-3},brandRow:{flexDirection:'row',alignItems:'center',gap:8,marginBottom:30},brandMark:{backgroundColor:'#d4e9b9',width:32,height:32,borderRadius:11,alignItems:'center',justifyContent:'center'},brandS:{fontSize:21,color:'#285437',fontWeight:'800'},brand:{fontSize:30,fontWeight:'800',letterSpacing:-1.8,color:'#294a32'},brandCaption:{fontSize:8,letterSpacing:1.4,color:'#9caa91',fontWeight:'600'},hero:{borderRadius:24,padding:25,marginBottom:28,overflow:'hidden',minHeight:190,justifyContent:'space-between'},heroRing:{position:'absolute',width:200,height:200,borderRadius:130,borderWidth:1,borderColor:'#ffffff25',right:-70,top:40},heroTitle:{fontSize:28,fontWeight:'500',letterSpacing:-.9,color:'#fff',lineHeight:34,marginTop:18},heroLabel:{color:'#adc49b',fontSize:8,letterSpacing:1.8,marginTop:15},title:{fontSize:27,fontWeight:'600',letterSpacing:-.8,color:'#2c4932',marginBottom:10},subtitle:{fontSize:13,color:'#8e9d85',lineHeight:21,marginBottom:24},label:{color:'#607955',fontSize:11,fontWeight:'600',marginBottom:9},inputRow:{flexDirection:'row',alignItems:'center',gap:12,borderWidth:1,borderColor:'#dee7d6',backgroundColor:'#fff',borderRadius:13,paddingHorizontal:15,marginBottom:20},input:{flex:1,paddingVertical:17,fontSize:14,color:'#385633'},submit:{backgroundColor:'#226347',padding:18,borderRadius:14,flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginTop:6},submitText:{color:'#fff',fontWeight:'600',fontSize:14},error:{backgroundColor:'#fff0ec',color:'#b55d52',padding:12,borderRadius:10,fontSize:12,lineHeight:19,marginBottom:12},secure:{flexDirection:'row',gap:7,alignItems:'center',justifyContent:'center',marginTop:26},secureText:{fontSize:10,color:'#9dab94'},pinIntro:{alignItems:'center',paddingTop:18},avatar:{width:68,height:68,borderRadius:25,backgroundColor:'#e5eedb',alignItems:'center',justifyContent:'center',marginBottom:24},dots:{flexDirection:'row',gap:17,marginTop:10,marginBottom:14},dot:{width:13,height:13,borderRadius:7,backgroundColor:'#e0e8d7',borderWidth:1,borderColor:'#d5e0ca'},dotFilled:{backgroundColor:'#3e8154',borderColor:'#3e8154'},keypad:{flexDirection:'row',flexWrap:'wrap',marginTop:22},key:{width:'33.333%',height:68,alignItems:'center',justifyContent:'center',borderRadius:22},keyText:{fontSize:27,fontWeight:'400',color:'#3c5a35'},forgot:{textAlign:'center',fontSize:11,color:'#78906a',padding:15,marginTop:8},
});
