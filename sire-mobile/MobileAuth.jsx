import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import * as SecureStore from './src/services/secureStorage';
import SireLogo from './src/components/SireLogo';
import OnboardingIllustration from './src/components/OnboardingIllustration';
import useKeyboardScroll from './src/components/useKeyboardScroll';
import { createHttpTransport, createTransportRepository } from './src/data/transportRepository';
import { createSupabaseOnboarding } from './src/data/supabaseOnboarding';

const districts = ['Lima', 'Miraflores', 'San Juan de Lurigancho', 'Santiago de Surco', 'Callao', 'San Miguel', 'Los Olivos', 'Comas', 'Ate', 'La Victoria'];
const fares = [
  { id: 'regular', title: 'Pasajero Regular', detail: 'Tarifa completa', icon: '●', color: '#E8F8EC' },
  { id: 'universitario', title: 'Universitario', detail: 'Medio pasaje · Carné vigente', icon: '▤', color: '#E9F1FF', document: true },
  { id: 'escolar', title: 'Escolar', detail: 'Medio pasaje · Carné vigente', icon: '✳', color: '#FFF6D8', document: true },
  { id: 'conadis_azul', title: 'CONADIS Azul', detail: 'Tarifa preferencial · Sujeto a validación', icon: '♿', color: '#E7F1FF', document: true },
  { id: 'conadis_amarillo', title: 'CONADIS Amarillo', detail: 'Pase libre S/ 0.00 · Sujeto a validación', icon: '♿', color: '#FFF6D8', document: true },
];

const shuffle = values => [...values].sort(() => Math.random() - 0.5);

export default function MobileAuth({ origin, draft, setDraft, saveOrigin, defaultOrigin, lanStatus, onReady }) {
  const formScroll = useKeyboardScroll();
  const [stage, setStage] = useState('loading');
  const [config, setConfig] = useState({ demoAccess: false });
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [district, setDistrict] = useState(districts[0]);
  const [document, setDocument] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [pin, setPin] = useState('');
  const [firstPin, setFirstPin] = useState('');
  const [enrollment, setEnrollment] = useState(null);
  const [remembered, setRemembered] = useState(null);
  const [fare, setFare] = useState('regular');
  const [cardPhoto, setCardPhoto] = useState(null);
  const [supabaseSession, setSupabaseSession] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [settings, setSettings] = useState(false);
  const [keypad, setKeypad] = useState(() => shuffle(['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']));
  const signupKey = `sire.session.${origin.replace(/[^A-Za-z0-9_.-]/g, '_')}`;
  const chosenFare = useMemo(() => fares.find(item => item.id === fare), [fare]);
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  const supabase = useMemo(() => createSupabaseOnboarding(supabaseUrl, supabaseAnonKey), [supabaseUrl, supabaseAnonKey]);
  const supabaseOtpReady = Boolean(supabase);
  const repository = useMemo(() => createTransportRepository(createHttpTransport(origin)), [origin]);

  useEffect(() => {
    let active = true;
    setStage('loading');
    setError('');
    (async () => {
      try {
        const [nextConfig, stored] = await Promise.all([
          repository.getClientConfig(),
          SecureStore.getItemAsync(signupKey),
        ]);
        if (!active) return;
        setConfig(nextConfig);
        const saved = JSON.parse(stored || 'null');
        setRemembered(saved);
        setEmail(saved?.user?.email || '');
        setStage(saved?.deviceToken ? 'unlock' : 'login');
      } catch (e) {
        if (active) {
          setError(e.name === 'AbortError' ? 'El servidor no respondió. Verifica la conexión LAN.' : e.message);
          setStage('login');
          setSettings(true);
        }
      }
    })();
    return () => { active = false; };
  }, [origin, repository]);

  useEffect(() => {
    if (stage === 'verify') {
      const timer = setTimeout(() => setStage('personal'), 1450);
      return () => clearTimeout(timer);
    }
  }, [stage]);

  useEffect(() => {
    if (['unlock', 'pin', 'otp'].includes(stage)) setKeypad(shuffle(['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']));
  }, [stage]);

  function setDigits(value, setter) {
    setter(current => `${current}${value}`.slice(0, 6));
  }

  function clearDigits(setter) {
    setter(current => current.slice(0, -1));
  }

  async function accept(result, accountProfile) {
    const deviceToken = result.deviceToken || remembered?.deviceToken;
    const profile = accountProfile || remembered?.accountProfile || null;
    const saved = { deviceToken, user: result.user || remembered?.user, accountProfile: profile };
    await SecureStore.setItemAsync(signupKey, JSON.stringify(saved));
    setPin('');
    setPassword('');
    onReady({ ...result, deviceToken, demoAccess: false, accountProfile: profile });
  }

  async function login() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (stage === 'unlock') {
        if (!/^\d{6}$/.test(pin)) throw new Error('Ingresa los seis dígitos de tu PIN.');
        await accept(await repository.unlock(remembered.deviceToken, pin));
        return;
      }
      if (!identifier.trim() || !password) throw new Error('Completa tu correo o DNI y contraseña.');
      const result = await repository.signIn(identifier.trim(), password);
      setEnrollment(result);
      setRemembered({ user: result.user, accountProfile: null });
      setPin('');
      setFirstPin('');
      setPassword('');
      setStage('pin');
    } catch (e) {
      setError(e.name === 'AbortError' ? 'El servidor no respondió. Verifica la conexión LAN.' : e.message);
      setPin('');
      setKeypad(shuffle(['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']));
    } finally {
      setBusy(false);
    }
  }

  async function saveNewPin() {
    if (!/^\d{6}$/.test(pin)) throw new Error('El PIN debe tener seis dígitos.');
    if (!firstPin) {
      setFirstPin(pin);
      setPin('');
      return;
    }
    if (pin !== firstPin) {
      setFirstPin('');
      setPin('');
      setKeypad(shuffle(['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']));
      throw new Error('Los PIN no coinciden. Vuelve a crearlo.');
    }
    const result = await repository.createDevicePin(enrollment?.enrollmentToken, pin);
    const profile = {
      name: `${firstName.trim()} ${lastName.trim()}`.trim(),
      district,
      requestedProfile: fare,
      verificationStatus: chosenFare.document ? 'pending' : 'not_required',
      cardPhotoUri: cardPhoto?.uri || null,
    };
    await accept(result, enrollment?.accountProfile || profile);
  }

  async function submitRegistration() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (stage === 'dni') {
        if (!/^\d{8}$/.test(document)) throw new Error('El DNI debe tener ocho dígitos.');
        setStage('verify');
      } else if (stage === 'contact') {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new Error('Ingresa un correo válido.');
        if (!/^\+?[\d\s-]{9,15}$/.test(phone.trim())) throw new Error('Ingresa un número de celular válido.');
        if (supabaseOtpReady) {
          await supabase.sendOtp(email.trim().toLowerCase(), {
            first_name: firstName.trim(),
            last_name: lastName.trim(),
          });
        } else if (!config.demoAccess) {
          throw new Error('Para enviar el código real, configura Supabase Auth. El código de prueba solo funciona en modo demo.');
        }
        setOtp('');
        setStage('otp');
      } else if (stage === 'otp') {
        if (!/^\d{6}$/.test(otp)) throw new Error('Ingresa un código de seis dígitos.');
        if (supabaseOtpReady) {
          const session = await supabase.verifyOtp(email.trim().toLowerCase(), otp);
          setSupabaseSession(session);
        } else if (!config.demoAccess) {
          throw new Error('La verificación de códigos de prueba está disponible únicamente en modo demo.');
        }
        setStage('fare');
      } else if (stage === 'fare') {
        if (chosenFare.document && !cardPhoto) throw new Error('Adjunta una foto del carné vigente para solicitar este beneficio.');
        setStage('pin');
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function registerAndCreatePin() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (password.length < 10) throw new Error('Crea una contraseña de respaldo de al menos 10 caracteres.');
      if (!/^\d{6}$/.test(pin)) throw new Error('El PIN debe tener seis dígitos.');
      if (!firstPin) {
        setFirstPin(pin);
        setPin('');
        return;
      }
      if (pin !== firstPin) {
        setFirstPin('');
        setPin('');
        throw new Error('Los PIN no coinciden. Vuelve a crearlo.');
      }
      const displayName = `${firstName.trim()} ${lastName.trim()}`.trim();
      const backendProfile = fare === 'universitario' || fare === 'escolar' ? fare : 'regular';
      if (supabaseOtpReady) {
        await supabase.saveProfile(supabaseSession, {
          document,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          phone: phone.trim(),
          district,
          fareType: fare,
          cardPhoto,
        });
      }
      const registered = await repository.registerPassenger({
        name: displayName,
        email: email.trim().toLowerCase(),
        password,
        phone: phone.trim(),
        document,
        requestedProfile: backendProfile,
      });
      const loginResult = await repository.signIn(email.trim().toLowerCase(), password);
      const result = await repository.createDevicePin(loginResult.enrollmentToken, pin);
      const accountProfile = {
        name: displayName,
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        document,
        district,
        requestedProfile: fare,
        verificationStatus: chosenFare.document ? 'pending' : 'not_required',
        cardPhotoUri: cardPhoto?.uri || null,
        benefitStatus: registered.benefitStatus,
      };
      await accept({ ...result, user: loginResult.user }, accountProfile);
    } catch (e) {
      setError(e.name === 'AbortError' ? 'El servidor no respondió. Revisa la conexión antes de volver a intentarlo.' : e.message);
      setPin('');
    } finally {
      setBusy(false);
    }
  }

  async function pickCardPhoto(source) {
    setError('');
    try {
      const permission = source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setError(`Permite el acceso a ${source === 'camera' ? 'la cámara' : 'tus fotos'} para adjuntar el carné.`);
        return;
      }
      const result = source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.75, allowsEditing: true })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.75, allowsEditing: true });
      const asset = result.assets?.[0];
      if (!result.canceled && asset) {
        if (asset.fileSize > 8 * 1024 * 1024) throw new Error('La imagen debe pesar menos de 8 MB.');
        if (asset.mimeType && !['image/jpeg', 'image/png'].includes(asset.mimeType)) throw new Error('Adjunta una imagen JPEG o PNG.');
        setCardPhoto(asset);
      }
    } catch (e) {
      setError(`No se pudo abrir ${source === 'camera' ? 'la cámara' : 'la galería'}: ${e.message}`);
    }
  }

  const field = (label, value, setValue, props = {}) => (
    <View style={s.fieldWrap}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        style={s.input}
        value={value}
        onChangeText={setValue}
        editable={!busy}
        placeholderTextColor="#8A9B8D"
        autoCapitalize="none"
        {...props}
      />
    </View>
  );

  const action = (label, fn, secondary = false, disabled = false) => (
    <Pressable
      style={[s.button, secondary && s.secondaryButton, disabled && s.disabled]}
      disabled={busy || disabled}
      onPress={fn}
      accessibilityRole="button"
    >
      <Text style={[s.buttonText, secondary && s.secondaryButtonText]}>{label}</Text>
    </Pressable>
  );

  const isOnboarding = ['dni', 'verify', 'personal', 'contact', 'otp', 'fare', 'pin'].includes(stage) && Boolean(enrollment?.isSignup);
  const step = ({ dni: 1, verify: 2, personal: 2, contact: 3, otp: 3, fare: 4, pin: 5 })[stage];

  function beginSignup() {
    setError('');
    setEnrollment({ isSignup: true });
    setDocument('');
    setPhone('');
    setFirstName('');
    setLastName('');
    setEmail('');
    setFare('regular');
    setCardPhoto(null);
    setStage('dni');
  }

  function backToLogin() {
    setError('');
    setEnrollment(null);
    setStage(remembered?.deviceToken ? 'unlock' : 'login');
  }

  async function demoLogin() {
    if (config.demoAccess) onReady({ demoAccess: true });
  }

  const keypadView = (value, setter) => (
    <View style={s.keypad}>
      {keypad.map((digit, index) => (
        <Pressable
          key={`${digit}-${index}`}
          style={s.key}
          onPress={() => setDigits(digit, setter)}
          accessibilityLabel={`Dígito ${digit}`}
        >
          <Text style={s.keyText}>{digit}</Text>
        </Pressable>
      ))}
      <Pressable style={[s.key, s.backspace]} onPress={() => clearDigits(setter)} accessibilityLabel="Borrar último dígito">
        <Text style={s.keyUtility}>⌫</Text>
      </Pressable>
    </View>
  );

  return (
    <SafeAreaView style={s.root}>
      <ScrollView {...formScroll} contentContainerStyle={s.body} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {lanStatus}
        <View style={s.brandRow}>
          <SireLogo width={104} height={38} />
          {isOnboarding && <Text style={s.stepLabel}>PASO {step} DE 5</Text>}
        </View>

        {stage === 'loading' ? (
          <View style={s.loading}><ActivityIndicator color="#009900" size="large" /><Text style={s.note}>Conectando con SiRE…</Text></View>
        ) : (
          <>
            <OnboardingIllustration kind={stage === 'verify' ? 'verified' : 'identity'} />
            {isOnboarding && (
              <View style={s.progressTrack}>
                <View style={[s.progressValue, { width: `${((step || 1) / 5) * 100}%` }]} />
              </View>
            )}

            <Text style={s.eyebrow}>TU CIUDAD, MÁS CERCA</Text>
            <Text style={s.title}>
              {stage === 'unlock' ? `Hola, ${remembered?.user?.name || 'Saulo'}` :
                stage === 'login' ? 'Bienvenido a SiRE' :
                  stage === 'dni' ? 'Tu DNI, por favor' :
                    stage === 'verify' ? 'Verificando identidad' :
                      stage === 'personal' ? 'Cuéntanos de ti' :
                        stage === 'contact' ? '¿Cómo te contactamos?' :
                          stage === 'otp' ? 'Confirma tu correo' :
                            stage === 'fare' ? 'Tu perfil de viaje' :
                              firstPin ? 'Confirma tu PIN' : 'Crea tu PIN secreto'}
            </Text>
            <Text style={s.note}>
              {stage === 'login' ? 'Inicia sesión con tu correo o DNI y contraseña.' :
                stage === 'unlock' ? 'Ingresa tu clave personal para continuar.' :
                  stage === 'dni' ? 'Usaremos tu documento para validar tu identidad.' :
                    stage === 'verify' ? 'Estamos revisando los datos de tu documento.' :
                      stage === 'personal' ? 'Así aparecerás en tu tarjeta de transporte.' :
                        stage === 'contact' ? 'Te enviaremos avisos importantes de tus viajes.' :
                          stage === 'otp' ? supabaseOtpReady ? `Ingresa el código enviado a ${email}.` : 'Demo: cualquier código de seis dígitos permite seguir.' :
                            stage === 'fare' ? 'El beneficio se activa al validar tu carné.' :
                              stage === 'pin' ? 'Este PIN protege tus pagos y desbloquea tu tarjeta.' : ''}
            </Text>

            {stage === 'verify' && (
              <View style={s.verifyBox}>
                <ActivityIndicator size="small" color="#009900" />
                <Text style={s.verifyText}>Verificando identidad…</Text>
              </View>
            )}

            {error ? <Text style={s.error} accessibilityRole="alert">{error}</Text> : null}

            {stage === 'login' && (
              <>
                {field('Correo o DNI', identifier, setIdentifier, { placeholder: 'correo@ejemplo.pe', autoCapitalize: 'none' })}
                {field('Contraseña', password, setPassword, { placeholder: 'Tu contraseña', secureTextEntry: true, autoCapitalize: 'none' })}
                {action(busy ? 'Ingresando…' : 'Iniciar sesión', login, false, !identifier || !password)}
                {config.demoAccess && action('Entrar al laboratorio demo', demoLogin, true)}
                {action('Crear una cuenta', beginSignup, true)}
              </>
            )}

            {stage === 'unlock' && (
              <>
                <View style={s.pinDots}>
                  {Array.from({ length: 6 }, (_, index) => <View key={index} style={[s.dot, index < pin.length && s.dotFilled]} />)}
                </View>
                {keypadView(pin, setPin)}
                {action(busy ? 'Validando…' : 'Desbloquear', login, false, pin.length !== 6)}
                {action('Usar otra cuenta / olvidé mi PIN', async () => {
                  await SecureStore.deleteItemAsync(signupKey);
                  setRemembered(null);
                  backToLogin();
                }, true)}
              </>
            )}

            {stage === 'dni' && (
              <>
                {field('Número de DNI', document, value => setDocument(value.replace(/\D/g, '').slice(0, 8)), {
                  placeholder: '00000000', keyboardType: 'number-pad', maxLength: 8,
                })}
                {action('Continuar', submitRegistration, false, document.length !== 8)}
                {action('Volver a iniciar sesión', backToLogin, true)}
              </>
            )}

            {stage === 'personal' && (
              <>
                {field('Nombres', firstName, setFirstName, { placeholder: 'Tus nombres', autoCapitalize: 'words' })}
                {field('Apellidos', lastName, setLastName, { placeholder: 'Tus apellidos', autoCapitalize: 'words' })}
                <Text style={s.label}>Distrito o ciudad</Text>
                <View style={s.choiceRow}>
                  {districts.map(item => (
                    <Pressable key={item} onPress={() => setDistrict(item)} style={[s.chip, district === item && s.chipSelected]}>
                      <Text style={[s.chipText, district === item && s.chipTextSelected]}>{item}</Text>
                    </Pressable>
                  ))}
                </View>
                {action('Continuar', () => {
                  if (!firstName.trim() || !lastName.trim()) setError('Completa tus nombres y apellidos.');
                  else { setError(''); setStage('contact'); }
                }, false, !firstName.trim() || !lastName.trim())}
                {action('Volver', () => setStage('dni'), true)}
              </>
            )}

            {stage === 'contact' && (
              <>
                {field('Correo electrónico', email, setEmail, { placeholder: 'tu@correo.pe', keyboardType: 'email-address' })}
                {field('Celular', phone, value => setPhone(value.replace(/[^\d+ -]/g, '').slice(0, 15)), {
                  placeholder: '+51 987 654 321', keyboardType: 'phone-pad',
                })}
                {action('Enviar código', submitRegistration, false, !email || !phone)}
                {action('Volver', () => setStage('personal'), true)}
              </>
            )}

            {stage === 'otp' && (
              <>
                <Text style={s.sentTo}>Código de seis dígitos para {email}</Text>
                <View style={s.pinDots}>
                  {Array.from({ length: 6 }, (_, index) => <View key={index} style={[s.dot, index < otp.length && s.dotFilled]} />)}
                </View>
                {keypadView(otp, setOtp)}
                <Text style={s.demoNote}>{supabaseOtpReady ? 'Te enviamos un código de un solo uso por correo.' : 'Modo demo: no se envía correo; cualquier código de seis dígitos permite seguir.'}</Text>
                {action('Verificar código', submitRegistration, false, otp.length !== 6)}
                {action('Volver', () => setStage('contact'), true)}
              </>
            )}

            {stage === 'fare' && (
              <>
                <View style={s.fareList}>
                  {fares.map(item => (
                    <Pressable key={item.id} onPress={() => setFare(item.id)} style={[s.fareCard, fare === item.id && s.fareSelected]}>
                      <View style={[s.fareIcon, { backgroundColor: item.color }]}><Text style={s.fareIconText}>{item.icon}</Text></View>
                      <View style={s.fareCopy}><Text style={s.fareTitle}>{item.title}</Text><Text style={s.fareDetail}>{item.detail}</Text></View>
                      <View style={[s.radio, fare === item.id && s.radioSelected]} />
                    </Pressable>
                  ))}
                </View>
                {chosenFare?.document && (
                  <View style={s.uploadCard}>
                    <Text style={s.uploadTitle}>Adjunta tu carné vigente</Text>
                    <Text style={s.uploadInfo}>La imagen quedará pendiente de validación. Aún no habilita una tarifa preferencial.</Text>
                    {cardPhoto ? (
                      <View style={s.previewWrap}>
                        <Image source={{ uri: cardPhoto.uri }} style={s.preview} />
                        <Pressable onPress={() => setCardPhoto(null)}><Text style={s.removePhoto}>Quitar imagen</Text></Pressable>
                      </View>
                    ) : (
                      <View style={s.photoActions}>
                        <Pressable style={s.photoButton} onPress={() => pickCardPhoto('camera')}><Text style={s.photoButtonText}>Tomar foto</Text></Pressable>
                        <Pressable style={s.photoButton} onPress={() => pickCardPhoto('library')}><Text style={s.photoButtonText}>Subir foto</Text></Pressable>
                      </View>
                    )}
                  </View>
                )}
                {action('Continuar', submitRegistration, false, Boolean(chosenFare?.document && !cardPhoto))}
                {action('Volver', () => setStage('otp'), true)}
              </>
            )}

            {stage === 'pin' && enrollment?.isSignup && (
              <>
                {!firstPin && field('Contraseña de respaldo', password, setPassword, {
                  placeholder: 'Al menos 10 caracteres', secureTextEntry: true, autoCapitalize: 'none',
                })}
                <Text style={s.pinHint}>{firstPin ? 'Repite tu PIN para confirmarlo.' : 'Elige seis dígitos. La posición cambia en cada intento.'}</Text>
                <View style={s.pinDots}>
                  {Array.from({ length: 6 }, (_, index) => <View key={index} style={[s.dot, index < pin.length && s.dotFilled]} />)}
                </View>
                {keypadView(pin, setPin)}
                {action(busy ? 'Creando cuenta…' : 'Crear cuenta segura', registerAndCreatePin, false, pin.length !== 6 || (!firstPin && password.length < 10))}
              </>
            )}

            {stage === 'pin' && !enrollment?.isSignup && (
              <>
                <Text style={s.pinHint}>{firstPin ? 'Repite tu PIN para confirmarlo.' : 'Elige seis dígitos. La posición cambia en cada intento.'}</Text>
                <View style={s.pinDots}>
                  {Array.from({ length: 6 }, (_, index) => <View key={index} style={[s.dot, index < pin.length && s.dotFilled]} />)}
                </View>
                {keypadView(pin, setPin)}
                {action(busy ? 'Guardando…' : 'Crear PIN de este dispositivo', async () => {
                  if (busy) return;
                  setBusy(true);
                  setError('');
                  try { await saveNewPin(); }
                  catch (e) { setError(e.name === 'AbortError' ? 'El servidor no respondió. Reintenta.' : e.message); setPin(''); }
                  finally { setBusy(false); }
                }, false, pin.length !== 6)}
              </>
            )}

            {settings && (
              <View style={s.settings}>
                <Text style={s.settingsTitle}>Conexión de laboratorio</Text>
                {field('URL del POS', draft, setDraft, { placeholder: defaultOrigin })}
                {action('Usar dirección de SiRE', () => setDraft(defaultOrigin), true)}
                {action('Guardar conexión', saveOrigin)}
                <Text style={s.endpoint}>Actual: {origin}</Text>
              </View>
            )}
            {!settings && stage === 'login' && action('Configurar conexión HTTP', () => setSettings(true), true)}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F6FAF6' },
  body: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 36 },
  brandRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  stepLabel: { color: '#66836C', fontWeight: '800', letterSpacing: 1, fontSize: 10 },
  loading: { flex: 1, minHeight: 420, alignItems: 'center', justifyContent: 'center' },
  progressTrack: { height: 5, borderRadius: 4, backgroundColor: '#DDEBDD', overflow: 'hidden', marginTop: 2 },
  progressValue: { height: '100%', backgroundColor: '#009900', borderRadius: 4 },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4, color: '#009900', marginTop: 8 },
  title: { fontSize: 29, fontWeight: '800', color: '#163B25', marginTop: 9, letterSpacing: -0.5 },
  note: { color: '#6E8273', fontSize: 13, lineHeight: 20, marginTop: 7, marginBottom: 12 },
  fieldWrap: { marginTop: 13 },
  label: { fontSize: 12, fontWeight: '700', color: '#3D5A44', marginBottom: 7 },
  input: { paddingHorizontal: 16, height: 54, borderWidth: 1, borderColor: '#DCE8DC', borderRadius: 16, backgroundColor: '#FFF', color: '#173A24', fontSize: 15 },
  button: { minHeight: 54, backgroundColor: '#009900', paddingHorizontal: 18, borderRadius: 17, marginTop: 13, alignItems: 'center', justifyContent: 'center', shadowColor: '#007A00', shadowOpacity: 0.12, shadowRadius: 9, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  buttonText: { color: '#FFF', fontWeight: '800', fontSize: 15 },
  secondaryButton: { backgroundColor: '#E8F5E9', shadowOpacity: 0, elevation: 0 },
  secondaryButtonText: { color: '#087B14' },
  disabled: { opacity: 0.48 },
  error: { padding: 14, borderRadius: 14, backgroundColor: '#FFF0EC', color: '#A64231', marginVertical: 11, lineHeight: 18 },
  verifyBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#EAF7EB', borderRadius: 16, padding: 16, marginTop: 12 },
  verifyText: { color: '#267B2D', fontWeight: '700' },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  chip: { backgroundColor: '#FFF', borderColor: '#DCE8DC', borderWidth: 1, paddingVertical: 10, paddingHorizontal: 13, borderRadius: 16 },
  chipSelected: { backgroundColor: '#DFF5E2', borderColor: '#009900' },
  chipText: { fontSize: 12, color: '#58705D', fontWeight: '600' },
  chipTextSelected: { color: '#087B14' },
  sentTo: { marginTop: 7, color: '#45614B', fontWeight: '700' },
  demoNote: { backgroundColor: '#FFF7D6', color: '#806500', padding: 12, borderRadius: 13, fontSize: 12, lineHeight: 18, marginTop: 12 },
  pinHint: { color: '#667C69', textAlign: 'center', marginVertical: 12 },
  pinDots: { flexDirection: 'row', justifyContent: 'center', gap: 13, marginVertical: 13 },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#D4E1D5' },
  dotFilled: { backgroundColor: '#009900', transform: [{ scale: 1.25 }] },
  keypad: { alignSelf: 'center', width: 252, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 },
  key: { width: 72, height: 54, alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#E4ECE4' },
  keyText: { fontSize: 22, fontWeight: '700', color: '#183D24' },
  backspace: { backgroundColor: '#EAF5EA' },
  keyUtility: { color: '#147A20', fontSize: 23, fontWeight: '700' },
  fareList: { gap: 9, marginTop: 10 },
  fareCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#E4ECE4' },
  fareSelected: { borderColor: '#009900', backgroundColor: '#F4FBF4' },
  fareIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  fareIconText: { fontSize: 19, color: '#21632D', fontWeight: '700' },
  fareCopy: { flex: 1 },
  fareTitle: { color: '#183D24', fontSize: 13, fontWeight: '800' },
  fareDetail: { color: '#758679', fontSize: 10, marginTop: 4 },
  radio: { width: 19, height: 19, borderWidth: 1.5, borderColor: '#C4D5C5', borderRadius: 10 },
  radioSelected: { borderWidth: 6, borderColor: '#009900' },
  uploadCard: { backgroundColor: '#FFF', borderWidth: 1, borderColor: '#E1EBE1', borderRadius: 18, padding: 15, marginTop: 13 },
  uploadTitle: { fontWeight: '800', color: '#1D4729', fontSize: 14 },
  uploadInfo: { color: '#738476', fontSize: 11, lineHeight: 17, marginTop: 6 },
  photoActions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  photoButton: { flex: 1, alignItems: 'center', padding: 12, borderRadius: 13, backgroundColor: '#EAF6EB' },
  photoButtonText: { color: '#0A7C16', fontWeight: '800', fontSize: 12 },
  previewWrap: { alignItems: 'center', marginTop: 12 },
  preview: { width: '100%', height: 150, borderRadius: 12, backgroundColor: '#EEF4EE' },
  removePhoto: { color: '#A64231', fontWeight: '700', marginTop: 8 },
  settings: { marginTop: 24, padding: 16, borderRadius: 18, backgroundColor: '#FFF', borderWidth: 1, borderColor: '#E2EBE2' },
  settingsTitle: { color: '#1D4729', fontWeight: '800', fontSize: 15 },
  endpoint: { color: '#738476', fontSize: 10, marginTop: 10 },
});
