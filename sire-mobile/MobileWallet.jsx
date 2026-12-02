import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Animated, Image, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView,
  Share, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Location from 'expo-location';
import SireLogo from './src/components/SireLogo';
import useKeyboardScroll from './src/components/useKeyboardScroll';
import LimaTransitMap from './src/components/LimaTransitMap';
import { LIMA_STATIONS, recommendLimaRoute, searchLimaStations } from './src/data/limaRoutes';
import { scanNfcUid } from './src/services/nfcReader';

const money = cents => `S/ ${((cents || 0) / 100).toFixed(2)}`;
const serviceNames = ['Corredor Morado', 'Metropolitano', 'Línea 1 Metro de Lima', 'Línea 2 Metro de Lima', 'Alimentador', 'Empresa Tigrillo'];
const CARD_NUMBER = '868413-59511-6542';
const rechargeMethods = [
  { id: 'card', title: 'Tarjeta', detail: 'Débito o crédito', icon: '▰' },
  { id: 'yape', title: 'Yape / Plin', detail: 'Código de aprobación', icon: '↗' },
];
const profileNames = {
  regular: 'Pasajero Regular',
  universitario: 'Escolar / Universitario',
  escolar: 'Escolar',
  conadis: 'CONADIS',
  conadis_azul: 'CONADIS Azul',
  conadis_amarillo: 'CONADIS Amarillo',
};

function serviceName(item) {
  const explicit = item.companyName || item.company || item.routeName || item.lineName || item.operator;
  if (explicit) return explicit;
  if (String(item.routeId || '').includes('1287')) return 'Empresa Tigrillo';
  return item.kind === 'recharge' ? 'Recarga SiRE' : 'Pago de transporte';
}

function movementTime(item) {
  if (!item.occurredAt) return 'Hora no disponible';
  return new Date(item.occurredAt).toLocaleTimeString('es-PE', { hour: 'numeric', minute: '2-digit' });
}

function validCardNumber(value) {
  const digits = value.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let double = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index]);
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }
  return sum % 10 === 0;
}

function validExpiry(value) {
  const match = value.match(/^(\d{2})\/(\d{2})$/);
  if (!match) return false;
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  if (month < 1 || month > 12) return false;
  const now = new Date();
  return year > now.getFullYear() || (year === now.getFullYear() && month >= now.getMonth() + 1);
}

function formatCurrencyInput(value) {
  return value.replace(/[^\d.,]/g, '').replace(',', '.').replace(/(\..*)\./g, '$1');
}

function parseCustomAmount(value) {
  if (!/^\d{1,3}([.,]\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.replace(',', '.').split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents >= 100 && cents <= 50000 ? cents : null;
}

export default function Wallet({
  demoAccess = true, logout, accountDetails, claimPhysicalCard, updateCredentialStatus, unlinkPhysicalCard, armNfcPayment, disarmNfcPayment, nfcReceipt,
  changePin, changePassword, auth, state, passengers, passengerId, setPassengerId,
  history, origin, draft, setDraft, saveOrigin, busy, pending, pay, recharge,
  error, receipt, rechargeMessage, synced, lanStatus,
}) {
  const [tab, setTab] = useState('Inicio');
  const [hide, setHide] = useState(false);
  const [filter, setFilter] = useState('Todas');
  const [custom, setCustom] = useState('');
  const [cardCode, setCardCode] = useState('');
  const [modal, setModal] = useState(null);
  const formScroll = useKeyboardScroll(!modal);
  const cardScroll = useKeyboardScroll(modal === 'card-settings');
  const [paymentArmed, setPaymentArmed] = useState(false);
  const armingPayment = useRef(false);
  const [pinForm, setPinForm] = useState({ current: '', next: '' });
  const [passwordForm, setPasswordForm] = useState({ current: '', next: '' });
  const [securityMode, setSecurityMode] = useState('');
  const [routeFrom, setRouteFrom] = useState('');
  const [routeTo, setRouteTo] = useState('');
  const [routeFromQuery, setRouteFromQuery] = useState('');
  const [routeToQuery, setRouteToQuery] = useState('');
  const [routeTarget, setRouteTarget] = useState('origin');
  const [routeFeedback, setRouteFeedback] = useState('');
  const [plannedTrip, setPlannedTrip] = useState(null);
  const [tripStarted, setTripStarted] = useState(false);
  const [tripStep, setTripStep] = useState(0);
  const [tripProgress, setTripProgress] = useState(0);
  const [rechargeAmount, setRechargeAmount] = useState(500);
  const [paymentMethod, setPaymentMethod] = useState('card');
  const [rechargeStage, setRechargeStage] = useState('pay');
  const [cardForm, setCardForm] = useState({ holder: '', number: '', expiry: '', cvv: '' });
  const [yapeForm, setYapeForm] = useState({ phone: '', code: '' });
  const [processingRecharge, setProcessingRecharge] = useState(false);
  const [rechargeError, setRechargeError] = useState('');
  const [voucher, setVoucher] = useState(null);
  const [nfcBusy, setNfcBusy] = useState(false);
  const [nfcError, setNfcError] = useState('');
  const [scannedUid, setScannedUid] = useState('');
  const [credentialBusy, setCredentialBusy] = useState('');
  const scale = useRef(new Animated.Value(1)).current;
  const wave = useRef(new Animated.Value(0)).current;
  const cardFlip = useRef(new Animated.Value(0)).current;
  const unlockTimer = useRef(null);
  const person = passengers.find(item => item.id === passengerId);
  const accountProfile = auth?.accountProfile || null;
  const fullName = accountProfile?.name || accountDetails?.name || person?.name || 'Saulo';
  const fareType = accountProfile?.requestedProfile || person?.profile || 'regular';
  const fareName = profileNames[fareType] || profileNames[person?.profile] || 'Pasajero Regular';
  const fareVerification = Boolean(accountProfile?.verificationStatus === 'pending' || (accountDetails?.requestedProfile && accountDetails?.requestedProfile !== accountDetails?.profile));
  const nfcBalance = nfcReceipt && nfcReceipt.receivedAt > (synced?.getTime() || 0) ? nfcReceipt.balanceCents : null;
  const balance = nfcBalance ?? person?.balanceCents ?? accountDetails?.balanceCents ?? 0;
  const activeFareProfile = fareVerification ? 'regular' : (person?.profile || accountDetails?.profile || 'regular');
  const farePolicy = state?.farePolicy || { profiles: [], laboratory: false };
  const routePlan = routeFrom && routeTo
    ? recommendLimaRoute(routeFrom, routeTo, { profile: activeFareProfile, farePolicy })
    : null;
  const fromSuggestions = routeFromQuery.trim() ? searchLimaStations(routeFromQuery).slice(0, 5) : [];
  const toSuggestions = routeToQuery.trim() ? searchLimaStations(routeToQuery).slice(0, 5) : [];
  const activeTripSegment = plannedTrip?.segments?.find(segment => !segment.walk);
  const filteredHistory = useMemo(() => history.filter(item => {
    if (filter === 'Todas') return true;
    return serviceName(item).toLowerCase().includes(filter.toLowerCase());
  }), [filter, history]);
  const monthlySpend = useMemo(() => history.reduce((total, item) => {
    if (item.kind !== 'payment') return total;
    const occurred = new Date(item.occurredAt || 0);
    const now = new Date();
    return occurred.getMonth() === now.getMonth() && occurred.getFullYear() === now.getFullYear()
      ? total + (item.amountCents || 0) : total;
  }, 0), [history]);

  useEffect(() => () => {clearTimeout(unlockTimer.current);disarmNfcPayment?.();}, []);
  useEffect(() => {
    Animated.spring(cardFlip, { toValue: cardForm.cvv.length ? 1 : 0, useNativeDriver: true, speed: 15, bounciness: 3 }).start();
  }, [cardForm.cvv, cardFlip]);
  useEffect(() => {
    if (!paymentArmed) {
      wave.stopAnimation();
      wave.setValue(0);
      return undefined;
    }
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(wave, { toValue: 1, duration: 950, useNativeDriver: true }),
      Animated.timing(wave, { toValue: 0, duration: 0, useNativeDriver: true }),
    ]));
    pulse.start();
    return () => pulse.stop();
  }, [paymentArmed, wave]);

  function lockPayment() {
    clearTimeout(unlockTimer.current);
    disarmNfcPayment?.();
    setPaymentArmed(false);
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 15, bounciness: 4 }).start();
  }

  async function togglePayment() {
    if (paymentArmed) {
      lockPayment();
      return;
    }
    if(armingPayment.current)return;
    armingPayment.current=true;
    try{if(!demoAccess)await armNfcPayment();}
    catch(error){Alert.alert('Pago NFC',error.message);return;}
    finally{armingPayment.current=false;}
    setPaymentArmed(true);
    Animated.spring(scale, { toValue: 1.035, useNativeDriver: true, speed: 12, bounciness: 7 }).start();
    unlockTimer.current = setTimeout(lockPayment, 30000);
  }

  function amountToRecharge() {
    if (!custom.trim()) return rechargeAmount;
    const cents = parseCustomAmount(custom);
    if (cents === null) {
      setRechargeError('Escribe un monto entre S/ 1 y S/ 500, con máximo dos decimales.');
      return null;
    }
    return cents;
  }

  async function submitRecharge() {
    const amount = amountToRecharge();
    if (amount === null) return;
    if (!person) {
      setRechargeError('No se encontró una cuenta para acreditar la recarga.');
      return;
    }
    if (paymentMethod === 'card') {
      if (!cardForm.holder.trim() || !validCardNumber(cardForm.number) || !validExpiry(cardForm.expiry) || !/^\d{3,4}$/.test(cardForm.cvv)) {
        setRechargeError('Revisa el titular, número, vencimiento y CVV de la tarjeta.');
        return;
      }
    } else if (!/^9\d{8}$/.test(yapeForm.phone) || !/^\d{6}$/.test(yapeForm.code)) {
      setRechargeError('Ingresa un celular peruano de 9 dígitos y un código de aprobación de 6 dígitos.');
      return;
    }

    setProcessingRecharge(true);
    setRechargeError('');
    try {
      await new Promise(resolve => setTimeout(resolve, 900));
      const result = await recharge(amount, paymentMethod);
      setVoucher({ ...result, amountCents: result?.amountCents ?? amount, paymentMethod, createdAt: result?.occurredAt || new Date().toISOString() });
      setRechargeStage('voucher');
      setCustom('');
      setCardForm(current => ({ ...current, cvv: '' }));
    } catch (error) {
      setRechargeError(error.message);
    } finally {
      setProcessingRecharge(false);
    }
  }

  async function shareVoucher(download = false) {
    if (!voucher) return;
    const methodName = voucher.paymentMethod === 'card' ? 'Tarjeta de débito/crédito' : voucher.paymentMethod === 'plin' ? 'Plin' : 'Yape';
    const text = [
      'SiRE · Comprobante de recarga',
      `Monto: ${money(voucher.amountCents)}`,
      `Método: ${methodName}`,
      `Fecha: ${new Date(voucher.createdAt).toLocaleString('es-PE')}`,
      `Operación: ${voucher.id || 'DEMO'}`,
      `Saldo: ${money(voucher.balanceCents)}`,
      'Operación de demostración; no representa un pago real.',
    ].join('\n');
    if (Platform.OS === 'web' && download) {
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `sire-recarga-${voucher.id || 'comprobante'}.txt`;
      link.click();
      URL.revokeObjectURL(url);
      return;
    }
    await Share.share({ title: 'Comprobante SiRE', message: text });
  }

  function detail(item, index) {
    Alert.alert(
      item.kind === 'recharge' ? 'Recarga SiRE' : serviceName(item),
      `${item.kind === 'recharge' ? 'Recarga' : 'Pasaje'} ${money(item.amountCents)}\nSaldo posterior: ${money(item.balanceCents)}\n${item.occurredAt ? new Date(item.occurredAt).toLocaleString('es-PE') : 'Sin fecha registrada'}\n${item.id || ''}\nRegistro de laboratorio.`,
    );
  }

  async function scanPhysicalCard() {
    setNfcBusy(true);
    setNfcError('');
    setScannedUid('');
    try {
      const uid = await scanNfcUid();
      setScannedUid(uid);
    } catch (error) {
      setNfcError(error.message);
    } finally {
      setNfcBusy(false);
    }
  }

  async function linkPhysicalCard() {
    try {
      await claimPhysicalCard(cardCode.trim().toUpperCase(), scannedUid || undefined);
      setCardCode('');
      setScannedUid('');
      setNfcError('');
      Alert.alert('Tarjeta vinculada', 'La tarjeta física quedó vinculada al perfil.');
    } catch (error) {
      setNfcError(error.message);
    }
  }

  function selectStation(station, target = routeTarget) {
    if (target === 'origin') {
      setRouteFrom(station.id);
      setRouteFromQuery(station.name);
      setRouteTarget('destination');
    } else {
      setRouteTo(station.id);
      setRouteToQuery(station.name);
      setRouteTarget('origin');
    }
    setRouteFeedback('');
  }

  async function useCurrentLocation() {
    setRouteFeedback('');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') throw new Error('Permite el acceso a la ubicación para sugerir el origen.');
      const location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude } = location.coords;
      const nearest = LIMA_STATIONS.reduce((best, station) => {
        const distance = Math.hypot((station.latitude - latitude) * 111, (station.longitude - longitude) * 103);
        return !best || distance < best.distance ? { station, distance } : best;
      }, null);
      if (!nearest || nearest.distance > 12) throw new Error('No encontramos una parada cercana en el catálogo de Lima.');
      selectStation(nearest.station, 'origin');
      setRouteFeedback(`Origen aproximado: cerca de ${nearest.station.name}.`);
    } catch (error) {
      setRouteFeedback(error.message);
    }
  }

  function startTrip() {
    if (!plannedTrip) return;
    setTripStarted(true);
    setTripStep(0);
    setTripProgress(0);
  }

  function advanceTrip() {
    if (tripStep < 2) {
      setTripStep(current => current + 1);
      return;
    }
    setTripProgress(current => Math.min(current + 1, (plannedTrip?.stops?.length || 2) - 1));
  }

  async function changePhysicalCardStatus(identifier, status) {
    setCredentialBusy(identifier);
    try {
      await updateCredentialStatus('physical', identifier, status);
    } catch (error) {
      Alert.alert('No se pudo actualizar la tarjeta', error.message);
    } finally {
      setCredentialBusy('');
    }
  }

  async function removePhysicalCard(identifier) {
    Alert.alert('Desvincular tarjeta', 'La tarjeta dejará de funcionar con esta cuenta. ¿Deseas continuar?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Desvincular', style: 'destructive', onPress: async () => {
        setCredentialBusy(identifier);
        try {
          await unlinkPhysicalCard(identifier);
        } catch (error) {
          Alert.alert('No se pudo desvincular', error.message);
        } finally {
          setCredentialBusy('');
        }
      } },
    ]);
  }

  async function openContact(scheme) {
    const url = scheme === 'phone' ? 'tel:+51987654321' : 'https://wa.me/51987654321';
    try {
      if (await Linking.canOpenURL(url)) await Linking.openURL(url);
      else Alert.alert('No disponible', 'No se encontró una aplicación compatible en este dispositivo.');
    } catch (e) {
      Alert.alert('No se pudo abrir el contacto', e.message);
    }
  }

  async function savePin() {
    if (!/^\d{6}$/.test(pinForm.current) || !/^\d{6}$/.test(pinForm.next)) {
      Alert.alert('PIN inválido', 'Ambos campos deben tener exactamente seis dígitos.');
      return;
    }
    try {
      await changePin(pinForm.current, pinForm.next);
      setPinForm({ current: '', next: '' });
      setSecurityMode('');
      Alert.alert('PIN actualizado', 'Tu PIN de este dispositivo fue actualizado.');
    } catch (e) {
      Alert.alert('No se pudo cambiar el PIN', e.message);
    }
  }

  async function savePassword() {
    if (!passwordForm.current || passwordForm.next.length < 10) {
      Alert.alert('Contraseña inválida', 'Ingresa la contraseña actual y una nueva de al menos 10 caracteres.');
      return;
    }
    try {
      await changePassword(passwordForm.current, passwordForm.next);
      setPasswordForm({ current: '', next: '' });
      setSecurityMode('');
      Alert.alert('Contraseña actualizada', 'Tu contraseña fue actualizada.');
    } catch (e) {
      Alert.alert('No se pudo cambiar la contraseña', e.message);
    }
  }

  const card = (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable onPress={togglePayment} accessibilityRole="button" accessibilityLabel={paymentArmed ? 'Bloquear pago NFC' : 'Activar pago NFC'}>
        <View style={[s.card, paymentArmed && s.cardArmed]}>
          <View style={s.cardDecorOne} /><View style={s.cardDecorTwo} />
          {paymentArmed && <Animated.View style={[s.nfcWave, {
            opacity: wave.interpolate({ inputRange: [0, 1], outputRange: [0.65, 0] }),
            transform: [{ scale: wave.interpolate({ inputRange: [0, 1], outputRange: [0.65, 2.2] }) }],
          }]} />}
          <View style={s.cardTop}>
            <SireLogo width={76} height={30} color="#FFFFFF" />
            <Text style={s.contactless}>)))</Text>
          </View>
          <View style={s.cardBottom}>
            <View>
              <Text style={s.cardNumber}>868413-59511-6542</Text>
              <Text style={s.cardCaption}>{fareVerification ? `${fareName} · En revisión` : fareName}</Text>
            </View>
            <View style={[s.lockBadge, paymentArmed && s.lockBadgeActive]}>
              <Text style={[s.lockBadgeText, paymentArmed && s.lockBadgeTextActive]}>{paymentArmed ? (demoAccess ? 'PRUEBA ACTIVA' : 'NFC ACTIVO') : 'TARJETA SiRE'}</Text>
            </View>
          </View>
        </View>
      </Pressable>
      <View style={[s.tapHint, paymentArmed && s.tapHintActive]}>
        <View style={[s.statusDot, paymentArmed && s.statusDotActive]} />
        <Text style={[s.tapText, paymentArmed && s.tapTextActive]}>
          {paymentArmed ? (demoAccess ? 'Prueba por LAN activa durante 30 segundos' : 'Acerca el teléfono al lector SiRE') : 'Toca para activar el pago NFC'}
        </Text>
      </View>
    </Animated.View>
  );

  const quickActions = [
    { icon: '+', label: 'Recargar', action: () => setTab('Recargar') },
    { icon: '▣', label: 'Configurar', action: () => { setTab('Perfil'); setModal('card-settings'); } },
    { icon: '⌖', label: 'Puntos SiRE', action: () => setTab('Rutas') },
  ];

  const paymentAction = () => {
    if (!paymentArmed) {
      Alert.alert('Tarjeta bloqueada', 'Toca tu tarjeta SiRE para activar el pago antes de continuar.');
      return;
    }
    lockPayment();
    pay();
  };

  function movementRow(item, index) {
    const isRecharge = item.kind === 'recharge';
    const name = isRecharge ? 'Recarga SiRE' : serviceName(item);
    const icon = isRecharge ? '↗' : name.includes('Línea') ? '▤' : '▰';
    return (
      <Pressable key={item.id || `${name}-${index}`} style={s.movement} onPress={() => detail(item, index)}>
        <View style={s.movementIcon}><Text style={s.movementIconText}>{icon}</Text></View>
        <View style={s.movementCopy}>
          <Text style={s.movementName} numberOfLines={1}>{name}</Text>
          <Text style={s.movementTime}>{movementTime(item)}</Text>
        </View>
        <Text style={[s.movementAmount, isRecharge && s.positiveAmount]}>{isRecharge ? '+' : '−'}{money(item.amountCents)}</Text>
      </Pressable>
    );
  }

  const modalContent = modal === 'support' ? (
    <View style={s.modalCard}>
      <View style={s.advisorCircle}><Text style={s.advisorIcon}>☺</Text></View>
      <Text style={s.modalTitle}>Canal de Atención</Text>
      <Text style={s.modalNote}>Estamos para ayudarte con tu tarjeta, recargas y viajes.</Text>
      <Text style={s.phoneNumber}>+51 987 654 321</Text>
      <Pressable style={s.modalAction} onPress={() => openContact('phone')}><Text style={s.modalActionText}>Llamar a soporte</Text></Pressable>
      <Pressable style={s.modalActionAlt} onPress={() => openContact('whatsapp')}><Text style={s.modalActionAltText}>Escribir por WhatsApp</Text></Pressable>
      <Pressable style={s.closeButton} onPress={() => setModal(null)}><Text style={s.closeText}>Cerrar</Text></Pressable>
    </View>
  ) : modal === 'notifications' ? (
    <View style={s.modalCard}>
      <Text style={s.modalTitle}>Notificaciones</Text>
      <Text style={s.modalNote}>Alertas y actividad reciente de tu cuenta.</Text>
      <ScrollView style={s.alertList}>
        {history.slice(0, 8).map((item, index) => (
          <View key={item.id || index} style={s.alertItem}>
            <View style={s.alertDot} />
            <View style={s.alertCopy}>
              <Text style={s.alertTitle}>{item.kind === 'recharge' ? 'Recarga exitosa' : `Viaje · ${serviceName(item)}`}</Text>
              <Text style={s.alertNote}>{money(item.amountCents)} · {movementTime(item)}</Text>
            </View>
          </View>
        ))}
        {!history.length && <Text style={s.emptyText}>Aquí aparecerán alertas de recargas y viajes.</Text>}
      </ScrollView>
      <Pressable style={s.closeButton} onPress={() => setModal(null)}><Text style={s.closeText}>Cerrar</Text></Pressable>
    </View>
  ) : modal === 'card-settings' ? (
    <View style={s.modalCard}>
      <Text style={s.modalTitle}>Tarjetas físicas</Text>
      <ScrollView {...cardScroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
        <Text style={s.modalNote}>Vincula y administra tu tarjeta blanca o llavero SiRE.</Text>
        <View style={s.physicalPreview}>
          <Text style={s.physicalBrand}>SiRE · TRANSPORTE</Text>
          <Text style={s.physicalChip}>▦</Text>
          <Text style={s.physicalNumber}>{CARD_NUMBER}</Text>
          <Text style={s.physicalCaption}>Número impreso de referencia</Text>
        </View>
        {accountDetails?.physicalCards?.length ? (
          <View style={s.whitePanel}>
            <Text style={s.sectionTitle}>Tarjeta activa y sincronizada</Text>
            {accountDetails.physicalCards.map(item => (
              <View key={item.uid} style={s.cardCredential}>
                <View style={s.alertDot} />
                <View style={s.alertCopy}>
                  <Text style={s.settingsRowText}>RFID · •••• {item.uid.slice(-4)}</Text>
                  <Text style={s.syncText}>{item.status === 'active' ? 'Activa y sincronizada' : 'Bloqueada'}</Text>
                </View>
                {credentialBusy === item.uid ? <ActivityIndicator color="#009900" /> : (
                  <View style={s.cardCredentialActions}>
                    <Pressable onPress={() => changePhysicalCardStatus(item.uid, item.status === 'active' ? 'blocked' : 'active')}>
                      <Text style={s.link}>{item.status === 'active' ? 'Bloquear' : 'Activar'}</Text>
                    </Pressable>
                    <Pressable onPress={() => removePhysicalCard(item.uid)}><Text style={s.dangerLink}>Desvincular</Text></Pressable>
                  </View>
                )}
              </View>
            ))}
          </View>
        ) : <Text style={s.emptyText}>Aún no tienes una tarjeta física vinculada.</Text>}
        <View style={s.whitePanel}>
          <Text style={s.sectionTitle}>1 · Leer tarjeta por NFC</Text>
          <Text style={s.note}>Acerca la tarjeta a la parte trasera del teléfono. El UID se compara con el código emitido por el lector SiRE.</Text>
          <Pressable style={s.outlineButton} disabled={nfcBusy} onPress={scanPhysicalCard}>
            {nfcBusy ? <ActivityIndicator color="#009900" /> : <Text style={s.outlineButtonText}>⌁  Escanear tarjeta</Text>}
          </Pressable>
          {scannedUid ? <Text style={s.successMessage}>UID leído: {scannedUid}</Text> : null}
          {nfcError ? <Text style={s.error} accessibilityRole="alert">{nfcError}</Text> : null}
        </View>
        <View style={s.whitePanel}>
          <Text style={s.sectionTitle}>2 · Código del lector RC522</Text>
          <Text style={s.note}>En el POS, lee la tarjeta y solicita un código de un solo uso. Vence en 2 minutos. El número impreso no basta para vincularla.</Text>
          {demoAccess ? <Text style={s.emptyText}>Inicia sesión con una cuenta pasajera para continuar.</Text> : <>
            <TextInput
              accessibilityLabel="Código temporal del lector RC522"
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={12}
              style={s.input}
              placeholder="12 caracteres hexadecimales"
              placeholderTextColor="#8A9B8D"
              value={cardCode}
              onFocus={cardScroll.onFocus}
              onChangeText={value => setCardCode(value.replace(/[^a-fA-F0-9]/g, '').toUpperCase())}
            />
            <Pressable style={[s.modalAction, (cardCode.length !== 12 || busy) && s.disabled]} disabled={busy || cardCode.length !== 12} onPress={linkPhysicalCard}>
              <Text style={s.modalActionText}>{busy ? 'Vinculando…' : 'Vincular tarjeta'}</Text>
            </Pressable>
          </>}
        </View>
        <Pressable style={s.closeButton} onPress={() => setModal(null)}><Text style={s.closeText}>Cerrar</Text></Pressable>
      </ScrollView>
    </View>
  ) : null;

  return (
    <SafeAreaView style={s.root}>
      <StatusBar style="dark" />
      <View style={s.header}>
        <Pressable style={s.greeting} onPress={() => setTab('Perfil')}>
          <View style={s.avatar}><Text style={s.avatarText}>{fullName.slice(0, 1).toUpperCase()}</Text></View>
          <View style={s.greetingCopy}>
            <Text style={s.greetingTitle}>Hola, {fullName.split(' ')[0]}</Text>
            <Text style={s.greetingSub}>{fareName}</Text>
          </View>
        </Pressable>
        <View style={s.headerActions}>
          <Pressable style={s.headerButton} onPress={() => setModal('support')} accessibilityLabel="Canal de Atención"><Text style={s.headerGlyph}>☏</Text></Pressable>
          <Pressable style={s.headerButton} onPress={() => setModal('notifications')} accessibilityLabel="Notificaciones"><Text style={s.headerGlyph}>♧</Text>
            {history.length > 0 && <View style={s.notificationDot} />}
          </Pressable>
        </View>
      </View>

      <ScrollView {...formScroll} contentContainerStyle={s.body} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {lanStatus}
        {error ? <Text style={s.error} accessibilityRole="alert">{error}</Text> : null}
        {tab === 'Inicio' && (
          <>
            {card}
            <View style={s.quickRow}>
              {quickActions.map(item => (
                <Pressable key={item.label} style={s.quick} onPress={item.action}>
                  <View style={s.quickIcon}><Text style={s.quickIconText}>{item.icon}</Text></View>
                  <Text style={s.quickLabel}>{item.label}</Text>
                </Pressable>
              ))}
            </View>
            <View style={s.balancePanel}>
              <View style={s.row}>
                <Text style={s.balanceLabel}>Saldo disponible</Text>
                <Pressable onPress={() => setHide(!hide)} accessibilityLabel={hide ? 'Mostrar saldo' : 'Ocultar saldo'}>
                  <Text style={s.eye}>{hide ? '◉' : '◉'}</Text>
                </Pressable>
              </View>
              <Text style={s.balanceValue}>{hide ? 'S/ ****' : money(balance)}</Text>
              <Text style={s.syncText}>{nfcBalance!==null ? 'Confirmado por NFC' : synced ? `Actualizado ${synced.toLocaleTimeString('es-PE', { hour: 'numeric', minute: '2-digit' })}` : 'Saldo de laboratorio'}</Text>
            </View>

            {paymentArmed && (
              <View style={s.paymentPanel}>
                <View style={s.row}><Text style={s.sectionTitle}>{demoAccess ? 'Prueba de pago' : 'Estado del lector'}</Text><Text style={s.demoPill}>30 s</Text></View>
                {state?.selected ? (
                  <>
                    <Text style={s.fareAmount}>{money(state.quote?.amountCents ?? state.selected.amountCents)}</Text>
                    <Text style={s.note}>Tarifa elegida en el POS · {state.selected.routeId || 'Ruta local'}</Text>
                    {demoAccess && (busy ? <ActivityIndicator color="#009900" /> : <Pressable style={s.primaryButton} onPress={paymentAction}><Text style={s.primaryButtonText}>{pending ? 'Reintentar prueba pendiente' : 'Simular pago por LAN'}</Text></Pressable>)}
                  </>
                ) : <Text style={s.note}>Esperando la tarifa del validador.</Text>}
                <Text style={s.labNotice}>{demoAccess ? 'Prueba por red local.' : 'Mantén el teléfono desbloqueado y cerca del lector hasta que el POS confirme el cobro.'}</Text>
              </View>
            )}

            {(receipt || nfcReceipt) && (
              <View style={s.successPanel}>
                <Text style={s.successTitle}>✓ Pago aprobado</Text>
                <Text style={s.successAmount}>{money((receipt || nfcReceipt).amountCents)}</Text>
                <Text style={s.note}>Saldo restante: {money((receipt || nfcReceipt).balanceCents)}</Text>
              </View>
            )}

            <View style={s.sectionHeader}>
              <Text style={s.sectionTitle}>Movimientos</Text>
              <Pressable onPress={() => setTab('Historial')}><Text style={s.link}>Ver más</Text></Pressable>
            </View>
            <View style={s.movementsPanel}>
              {history.slice(0, 5).map((item, index) => movementRow(item, index))}
              {!history.length && <Text style={s.emptyText}>Tus viajes y recargas aparecerán aquí.</Text>}
            </View>
          </>
        )}

        {tab === 'Recargar' && (
          <>
            <Text style={s.screenTitle}>Recarga tu SiRE</Text>
            <Text style={s.note}>Acreditación de demostración: no se procesa ni almacena información de pago.</Text>
            <View style={s.whitePanel}>
              <View style={s.rechargeTabs}>
                <Pressable style={[s.rechargeTab, rechargeStage === 'pay' && s.rechargeTabActive]} onPress={() => setRechargeStage('pay')}>
                  <Text style={[s.rechargeTabText, rechargeStage === 'pay' && s.rechargeTabTextActive]}>Recargar</Text>
                </Pressable>
                <Pressable style={[s.rechargeTab, rechargeStage === 'guide' && s.rechargeTabActive]} onPress={() => setRechargeStage('guide')}>
                  <Text style={[s.rechargeTabText, rechargeStage === 'guide' && s.rechargeTabTextActive]}>Guía Yape</Text>
                </Pressable>
              </View>
              {rechargeStage === 'voucher' && voucher ? (
                <View style={s.voucherCard}>
                  <View style={s.voucherCheck}><Text style={s.voucherCheckText}>✓</Text></View>
                  <Text style={s.voucherTitle}>¡Recarga acreditada!</Text>
                  <Text style={s.voucherAmount}>{money(voucher.amountCents)}</Text>
                  <ProfileRow label="Método" value={voucher.paymentMethod === 'card' ? 'Tarjeta · simulación' : voucher.paymentMethod === 'plin' ? 'Plin · simulación' : 'Yape · simulación'} />
                  <ProfileRow label="Fecha" value={new Date(voucher.createdAt).toLocaleString('es-PE')} />
                  <ProfileRow label="Operación" value={String(voucher.id || 'DEMO').slice(0, 28)} />
                  <ProfileRow label="Saldo posterior" value={money(voucher.balanceCents)} />
                  <Text style={s.note}>Comprobante de laboratorio. No representa una transacción bancaria.</Text>
                  <Pressable style={s.primaryButton} onPress={() => shareVoucher(true)}><Text style={s.primaryButtonText}>Descargar comprobante</Text></Pressable>
                  <Pressable style={s.outlineButton} onPress={() => shareVoucher(false)}><Text style={s.outlineButtonText}>Compartir comprobante</Text></Pressable>
                  <Pressable style={s.closeButton} onPress={() => { setVoucher(null); setRechargeStage('pay'); }}><Text style={s.closeText}>Hacer otra recarga</Text></Pressable>
                </View>
              ) : rechargeStage === 'guide' ? (
                <View>
                  <Text style={s.sectionTitle}>¿Cómo recargar desde tu app Yape?</Text>
                  <Text style={s.note}>Sigue estos pasos en Yape. Esta guía es informativa; SiRE no recibe confirmación de Yape desde esta pantalla.</Text>
                  {[
                    ['01', 'Abre Yape', 'Entra a “Yapear Servicios”.', '◉'],
                    ['02', 'Busca SiRE', 'Selecciona “Transporte / Tarjeta SiRE”.', '⌕'],
                    ['03', 'Identifica tu tarjeta', `Ingresa el código ${CARD_NUMBER}.`, '▤'],
                    ['04', 'Confirma el monto', 'Revisa la operación en Yape y luego verifica tu saldo SiRE.', '✓'],
                  ].map(([step, title, detailText, icon], index) => (
                    <View key={step} style={s.guideStep}>
                      <View style={s.guideIcon}><Text style={s.guideIconText}>{icon}</Text></View>
                      <View style={s.guideCopy}>
                        <Text style={s.guideTitle}>{step} · {title}</Text>
                        <Text style={s.note}>{detailText}</Text>
                      </View>
                      {index < 3 && <View style={s.guideConnector} />}
                    </View>
                  ))}
                  <View style={s.noticePanel}><Text style={s.noticeTitle}>Código de aprobación</Text><Text style={s.note}>Si el flujo de pago por internet te solicita un código de 6 dígitos, ingrésalo únicamente en Yape. Nunca compartas tu clave de acceso ni tu PIN SiRE.</Text></View>
                </View>
              ) : (
                <>
                  <Text style={s.sectionTitle}>Elige el monto</Text>
                  <View style={s.amountChoices}>
                    {[500, 1000, 2000, 5000].map(amount => (
                      <Pressable
                        disabled={processingRecharge || !person}
                        key={amount}
                        style={[s.amountChoice, rechargeAmount === amount && !custom && s.amountChoiceActive]}
                        onPress={() => { setRechargeAmount(amount); setCustom(''); setRechargeError(''); }}
                      >
                        <Text style={[s.amountChoiceText, rechargeAmount === amount && !custom && s.amountChoiceTextActive]}>{money(amount)}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={s.label}>Otro monto en soles (S/ 1–500)</Text>
                  <TextInput
                    accessibilityLabel="Monto personalizado en soles"
                    keyboardType="decimal-pad"
                    style={s.input}
                    placeholder="Ej. 12.50"
                    placeholderTextColor="#8A9B8D"
                    value={custom}
                    onChangeText={value => { setCustom(formatCurrencyInput(value)); setRechargeError(''); }}
                  />
                  <Text style={[s.sectionTitle, s.methodHeading]}>Método de pago</Text>
                  <View style={s.methodChoices}>
                    {rechargeMethods.map(method => {
                      const selected = method.id === 'card' ? paymentMethod === 'card' : paymentMethod !== 'card';
                      return (
                        <Pressable key={method.id} style={[s.methodChoice, selected && s.methodChoiceActive]} onPress={() => { setPaymentMethod(method.id); setRechargeError(''); }}>
                          <Text style={s.methodIcon}>{method.icon}</Text>
                          <View style={s.methodCopy}>
                            <Text style={s.methodTitle}>{method.title}</Text>
                            <Text style={s.methodDetail}>{method.detail}</Text>
                          </View>
                          <Text style={s.methodRadio}>{selected ? '●' : '○'}</Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  {paymentMethod === 'card' ? (
                    <View style={s.paymentForm}>
                      <Animated.View style={[s.paymentCardPreview, { transform: [{ perspective: 700 }, { rotateY: cardFlip.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }]}>
                        {cardForm.cvv.length ? (
                          <View style={s.paymentCardBack}>
                            <View style={s.cardStripe} />
                            <Text style={s.cvvLabel}>CVV</Text>
                            <Text style={s.cvvValue}>{cardForm.cvv.replace(/\d/g, '•')}</Text>
                          </View>
                        ) : (
                          <View style={s.paymentCardFront}>
                            <View style={s.row}><Text style={s.paymentCardBrand}>SiRE PAY</Text><Text style={s.paymentCardNetwork}>VISA · MASTERCARD</Text></View>
                            <Text style={s.paymentCardNumber}>{cardForm.number ? cardForm.number.replace(/\D/g, '').replace(/(.{4})/g, '$1 ').trim().padEnd(19, '•') : '•••• •••• •••• ••••'}</Text>
                            <View style={s.row}><Text style={s.paymentCardHolder}>{cardForm.holder.toUpperCase() || 'NOMBRE DEL TITULAR'}</Text><Text style={s.paymentCardExpiry}>{cardForm.expiry || 'MM/AA'}</Text></View>
                          </View>
                        )}
                      </Animated.View>
                      <Text style={s.label}>Titular de la tarjeta</Text>
                      <TextInput style={s.input} placeholder="Como aparece en la tarjeta" placeholderTextColor="#8A9B8D" autoCapitalize="characters" value={cardForm.holder} onChangeText={holder => setCardForm(current => ({ ...current, holder }))} />
                      <Text style={s.label}>Número de tarjeta</Text>
                      <TextInput style={s.input} placeholder="16 dígitos" placeholderTextColor="#8A9B8D" keyboardType="number-pad" autoComplete="off" importantForAutofill="no" maxLength={23} value={cardForm.number} onChangeText={number => setCardForm(current => ({ ...current, number: number.replace(/\D/g, '').slice(0, 19) }))} />
                      <View style={s.cardInputRow}>
                        <View style={s.cardInputColumn}>
                          <Text style={s.label}>Vencimiento</Text>
                          <TextInput style={s.input} placeholder="MM/AA" placeholderTextColor="#8A9B8D" keyboardType="number-pad" maxLength={5} value={cardForm.expiry} onChangeText={expiry => {
                            const digits = expiry.replace(/\D/g, '').slice(0, 4);
                            setCardForm(current => ({ ...current, expiry: digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits }));
                          }} />
                        </View>
                        <View style={s.cardInputColumn}>
                          <Text style={s.label}>CVV</Text>
                          <TextInput style={s.input} placeholder="•••" placeholderTextColor="#8A9B8D" keyboardType="number-pad" secureTextEntry maxLength={4} value={cardForm.cvv} onChangeText={cvv => setCardForm(current => ({ ...current, cvv: cvv.replace(/\D/g, '') }))} />
                        </View>
                      </View>
                      <Text style={s.syncText}>Datos de prueba: se validan localmente y nunca se envían ni guardan.</Text>
                    </View>
                  ) : (
                    <View style={s.paymentForm}>
                      <View style={s.providerChoices}>
                        {['yape', 'plin'].map(provider => (
                          <Pressable key={provider} onPress={() => setPaymentMethod(provider)} style={[s.providerChoice, paymentMethod === provider && s.providerChoiceActive]}>
                            <Text style={[s.providerText, paymentMethod === provider && s.providerTextActive]}>{provider === 'yape' ? 'Yape' : 'Plin'}</Text>
                          </Pressable>
                        ))}
                      </View>
                      <Text style={s.label}>Celular registrado en {paymentMethod === 'plin' ? 'Plin' : 'Yape'}</Text>
                      <TextInput style={s.input} placeholder="9 dígitos · Ej. 987654321" placeholderTextColor="#8A9B8D" keyboardType="phone-pad" maxLength={9} value={yapeForm.phone} onChangeText={phone => setYapeForm(current => ({ ...current, phone: phone.replace(/\D/g, '') }))} />
                      <Text style={s.label}>Código de aprobación</Text>
                      <TextInput style={s.input} accessibilityLabel="Código de aprobación de seis dígitos" placeholder="••••••" placeholderTextColor="#8A9B8D" keyboardType="number-pad" secureTextEntry maxLength={6} value={yapeForm.code} onChangeText={code => setYapeForm(current => ({ ...current, code: code.replace(/\D/g, '') }))} />
                      <Text style={s.syncText}>Modo laboratorio: cualquier código de 6 dígitos pasa la validación de formato. No se conecta a Yape ni a Plin.</Text>
                    </View>
                  )}
                  {rechargeError ? <Text style={s.error} accessibilityRole="alert">{rechargeError}</Text> : null}
                  {rechargeMessage ? <Text style={s.successMessage}>{rechargeMessage}</Text> : null}
                  <Pressable style={[s.primaryButton, (!person || busy || processingRecharge) && s.disabled]} disabled={!person || busy || processingRecharge} onPress={submitRecharge}>
                    {processingRecharge ? <ActivityIndicator color="#FFF" /> : <Text style={s.primaryButtonText}>Recargar {money(custom.trim() ? parseCustomAmount(custom) ?? 0 : rechargeAmount)}</Text>}
                  </Pressable>
                  <Text style={s.syncText}>Los datos de tarjeta/código son solo de demostración y no representan una transacción bancaria.</Text>
                </>
              )}
            </View>
            <View style={s.noticePanel}><Text style={s.noticeTitle}>Pagos protegidos</Text><Text style={s.note}>Tu tarjeta virtual permanece bloqueada hasta que la actives desde Inicio.</Text></View>
          </>
        )}

        {tab === 'Rutas' && (
          <>
            <Text style={s.screenTitle}>Puntos SiRE</Text>
            <Text style={s.note}>Explora los servicios de Lima y calcula un itinerario con paraderos y tarifa de referencia.</Text>
            <View style={s.whitePanel}>
              <View style={s.row}>
                <Text style={s.sectionTitle}>¿A dónde vamos?</Text>
                <Text style={s.mapBadge}>LIMA</Text>
              </View>
              <View style={s.routeTargetRow}>
                <Pressable style={[s.routeTarget, routeTarget === 'origin' && s.routeTargetActive]} onPress={() => setRouteTarget('origin')}><Text style={s.routeTargetIcon}>●</Text><Text style={s.routeTargetText}>Elegir origen</Text></Pressable>
                <Pressable style={[s.routeTarget, routeTarget === 'destination' && s.routeTargetActive]} onPress={() => setRouteTarget('destination')}><Text style={[s.routeTargetIcon, s.destinationIcon]}>●</Text><Text style={s.routeTargetText}>Elegir destino</Text></Pressable>
              </View>
              <View style={s.routeInputRow}>
                <View style={s.routeInputMarker}><Text style={s.routeTargetIcon}>●</Text></View>
                <View style={s.routeInputCopy}>
                  <Text style={s.label}>Origen</Text>
                  <TextInput style={s.routeInput} placeholder="Busca un paradero o distrito" placeholderTextColor="#8A9B8D" value={routeFromQuery} onFocus={() => setRouteTarget('origin')} onChangeText={value => { setRouteFromQuery(value); setRouteFrom(''); setRouteTarget('origin'); }} />
                </View>
                <Pressable style={s.gpsButton} onPress={useCurrentLocation} accessibilityLabel="Usar mi ubicación actual"><Text style={s.gpsGlyph}>⌖</Text></Pressable>
              </View>
              {fromSuggestions.length > 0 && routeFromQuery !== LIMA_STATIONS.find(item => item.id === routeFrom)?.name && (
                <View style={s.suggestionList}>{fromSuggestions.map(station => <Pressable key={station.id} style={s.suggestionRow} onPress={() => selectStation(station, 'origin')}><Text style={s.suggestionGlyph}>⌖</Text><Text style={s.suggestionText}>{station.name}</Text></Pressable>)}</View>
              )}
              <View style={s.routeInputRow}>
                <View style={[s.routeInputMarker, s.destinationMarker]}><Text style={[s.routeTargetIcon, s.destinationIcon]}>●</Text></View>
                <View style={s.routeInputCopy}>
                  <Text style={s.label}>Destino</Text>
                  <TextInput style={s.routeInput} placeholder="Estación, avenida o distrito" placeholderTextColor="#8A9B8D" value={routeToQuery} onFocus={() => setRouteTarget('destination')} onChangeText={value => { setRouteToQuery(value); setRouteTo(''); setRouteTarget('destination'); }} />
                </View>
              </View>
              {toSuggestions.length > 0 && routeToQuery !== LIMA_STATIONS.find(item => item.id === routeTo)?.name && (
                <View style={s.suggestionList}>{toSuggestions.map(station => <Pressable key={station.id} style={s.suggestionRow} onPress={() => selectStation(station, 'destination')}><Text style={s.suggestionGlyph}>⌖</Text><Text style={s.suggestionText}>{station.name}</Text></Pressable>)}</View>
              )}
              {routeFeedback ? <Text style={s.routeFeedback}>{routeFeedback}</Text> : null}
              <LimaTransitMap originId={routeFrom} destinationId={routeTo} onSelectStation={station => selectStation(station)} />
              <Text style={s.mapInstruction}>Toca un punto del mapa para completar el campo seleccionado.</Text>
              <View style={s.lineLegend}>
                {[
                  ['#008D36', 'Línea 1'], ['#D83A3A', 'Metropolitano'], ['#7856A8', 'Corredores'],
                  ['#2D9CA6', 'Línea 2'], ['#D79524', 'Tigrillo'],
                ].map(([color, label]) => <View style={s.legendItem} key={label}><View style={[s.legendDot, { backgroundColor: color }]} /><Text style={s.legendText}>{label}</Text></View>)}
              </View>
              <Pressable
                style={[s.primaryButton, (!routePlan || !person) && s.disabled]}
                disabled={!routePlan || !person}
                onPress={() => {
                  if (!routePlan) { setRouteFeedback('Elige dos paraderos conectados para calcular una ruta.'); return; }
                  setPlannedTrip(routePlan);
                  setTripStarted(false);
                  setTripStep(0);
                }}
              >
                <Text style={s.primaryButtonText}>Calcular mejor ruta</Text>
              </Pressable>
            </View>
            {plannedTrip && (
              <View style={s.routeHero}>
                <Text style={s.routeTag}>MEJOR OPCIÓN · {plannedTrip.minutes} MIN APROX.</Text>
                <Text style={s.routeName}>{plannedTrip.from.name} → {plannedTrip.to.name}</Text>
                <Text style={s.routeFare}>{money(plannedTrip.fareCents)} · {profileNames[activeFareProfile] || 'Pasajero Regular'}</Text>
                <Text style={s.syncText}>{plannedTrip.fareStatus}. Tarifa de abordaje confirmada por el validador.</Text>
                {plannedTrip.segments.map((segment, index) => (
                  <View key={`${segment.lineId}-${index}`} style={s.routeSegment}>
                    <View style={[s.segmentBadge, { backgroundColor: segment.color }]}><Text style={s.segmentBadgeText}>{segment.walk ? '↗' : `${index + 1}`}</Text></View>
                    <View style={s.segmentCopy}>
                      <Text style={s.segmentName}>{segment.lineName}</Text>
                      <Text style={s.note}>{LIMA_STATIONS.find(item => item.id === segment.from)?.name} → {LIMA_STATIONS.find(item => item.id === segment.to)?.name}</Text>
                      <Text style={s.syncText}>{Math.ceil(segment.minutes)} min · {segment.walk ? 'sin costo' : money(segment.fareCents)}</Text>
                    </View>
                  </View>
                ))}
                {tripStarted ? (
                  <View style={s.tripAssistant}>
                    <Text style={s.sectionTitle}>Asistente de abordaje</Text>
                    {[
                      `Dirígete al paradero ${plannedTrip.from.name}`,
                      `${activeTripSegment?.lineName || 'Tu transporte'} · llegada ${activeTripSegment?.lineId === 'tigrillo' && state?.tracking?.etaSeconds != null ? `en ${Math.ceil(state.tracking.etaSeconds / 60)} min (en vivo)` : 'estimada en 4 min'}`,
                      `Aborda y baja en ${plannedTrip.to.name}`,
                    ].map((text, index) => (
                      <View key={text} style={s.tripStep}>
                        <View style={[s.tripStepDot, tripStep >= index && s.tripStepDotDone]} />
                        <Text style={[s.tripStepText, tripStep >= index && s.tripStepTextDone]}>{text}</Text>
                      </View>
                    ))}
                    <Text style={s.syncText}>Avance de estaciones: {Math.min(tripProgress + 1, plannedTrip.stops.length)} / {plannedTrip.stops.length}</Text>
                    {tripStep < 2 ? (
                      <Pressable style={s.outlineButton} onPress={advanceTrip}><Text style={s.outlineButtonText}>{tripStep === 0 ? 'Ya estoy en el paradero' : 'Ya abordé'}</Text></Pressable>
                    ) : (
                      <>
                        {demoAccess && <Pressable style={s.primaryButton} onPress={() => {
                          if (!paymentArmed) togglePayment();
                          else if (state?.selected) paymentAction();
                        }}>
                          <Text style={s.primaryButtonText}>{paymentArmed && state?.selected ? `Simular pago · ${money(state.quote?.amountCents ?? state.selected.amountCents)}` : paymentArmed ? 'Esperando tarifa del POS' : 'Probar pago por LAN'}</Text>
                        </Pressable>}
                        {tripProgress < plannedTrip.stops.length - 1 && <Pressable style={s.closeButton} onPress={advanceTrip}><Text style={s.link}>Avancé una estación ›</Text></Pressable>}
                      </>
                    )}
                  </View>
                ) : <Pressable style={s.primaryButton} onPress={startTrip}><Text style={s.primaryButtonText}>Iniciar ruta</Text></Pressable>}
              </View>
            )}
            <View style={s.whitePanel}>
              <Text style={s.sectionTitle}>Líneas incluidas</Text>
              <Text style={s.note}>{serviceNames.join(' · ')} · Corredor Azul · Corredor Rojo</Text>
              <Text style={s.syncText}>Mapa esquemático y tiempos referenciales. Solo la ETA del servicio conectado aparece como dato en vivo.</Text>
            </View>
          </>
        )}

        {tab === 'Historial' && (
          <>
            <Text style={s.screenTitle}>Historial de movimientos</Text>
            <View style={s.monthSummary}>
              <Text style={s.summaryLabel}>Gasto en transporte este mes</Text>
              <Text style={s.summaryValue}>{money(monthlySpend)}</Text>
              <Text style={s.syncText}>Los montos se calculan con los registros de esta cuenta.</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filterRow}>
              {['Todas', ...serviceNames].map(item => (
                <Pressable key={item} onPress={() => setFilter(item)} style={[s.filterChip, filter === item && s.filterChipActive]}>
                  <Text style={[s.filterText, filter === item && s.filterTextActive]}>{item}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <View style={s.movementsPanel}>
              {filteredHistory.map((item, index) => movementRow(item, index))}
              {!filteredHistory.length && <Text style={s.emptyText}>{history.length ? 'No hay movimientos para este filtro.' : 'Todavía no tienes viajes o recargas registrados.'}</Text>}
            </View>
          </>
        )}

        {tab === 'Perfil' && (
          <>
            <Text style={s.screenTitle}>Mi perfil</Text>
            <View style={s.profilePanel}>
              <View style={s.profileAvatar}><Text style={s.profileAvatarText}>{fullName.slice(0, 1).toUpperCase()}</Text></View>
              <Text style={s.profileName}>{fullName}</Text>
              <Text style={s.profileEmail}>{accountProfile?.email || accountDetails?.email || auth?.user?.email || 'Cuenta de laboratorio'}</Text>
              <Text style={s.profileType}>{fareName}</Text>
            </View>
            <View style={s.whitePanel}>
              <Text style={s.sectionTitle}>Datos personales</Text>
              <ProfileRow label="Documento" value={accountProfile?.document || 'Registrado'} />
              <ProfileRow label="Celular" value={accountProfile?.phone || 'No disponible'} />
              <ProfileRow label="Distrito" value={accountProfile?.district || 'Lima Metropolitana'} />
              <ProfileRow label="Verificación de carné" value={fareVerification ? 'Pendiente de revisión' : accountProfile?.verificationStatus === 'not_required' ? 'No requiere' : 'Sin carné pendiente'} />
              {accountProfile?.cardPhotoUri ? <Image source={{ uri: accountProfile.cardPhotoUri }} style={s.documentPreview} /> : null}
            </View>
            <View style={s.whitePanel}>
              <Text style={s.sectionTitle}>Seguridad</Text>
              <Pressable style={s.settingsRow} onPress={() => setSecurityMode(securityMode === 'pin' ? '' : 'pin')}><Text style={s.settingsRowText}>Cambiar PIN</Text><Text style={s.chevron}>›</Text></Pressable>
              <Pressable style={s.settingsRow} onPress={() => setSecurityMode(securityMode === 'password' ? '' : 'password')}><Text style={s.settingsRowText}>Cambiar contraseña</Text><Text style={s.chevron}>›</Text></Pressable>
              <Pressable style={s.settingsRow} onPress={() => setModal('card-settings')}><Text style={s.settingsRowText}>Vincular tarjeta física</Text><Text style={s.chevron}>›</Text></Pressable>
              {securityMode === 'pin' && (
                <View style={s.securityForm}>
                  <TextInput style={s.input} placeholder="PIN actual (6 dígitos)" placeholderTextColor="#8A9B8D" keyboardType="number-pad" secureTextEntry maxLength={6} value={pinForm.current} onChangeText={value => setPinForm(current => ({ ...current, current: value.replace(/\D/g, '') }))} />
                  <TextInput style={s.input} placeholder="Nuevo PIN (6 dígitos)" placeholderTextColor="#8A9B8D" keyboardType="number-pad" secureTextEntry maxLength={6} value={pinForm.next} onChangeText={value => setPinForm(current => ({ ...current, next: value.replace(/\D/g, '') }))} />
                  <Pressable style={s.primaryButton} onPress={savePin}><Text style={s.primaryButtonText}>Actualizar PIN</Text></Pressable>
                </View>
              )}
              {securityMode === 'password' && (
                <View style={s.securityForm}>
                  <TextInput style={s.input} placeholder="Contraseña actual" placeholderTextColor="#8A9B8D" secureTextEntry autoCapitalize="none" value={passwordForm.current} onChangeText={value => setPasswordForm(current => ({ ...current, current: value }))} />
                  <TextInput style={s.input} placeholder="Nueva contraseña (10+ caracteres)" placeholderTextColor="#8A9B8D" secureTextEntry autoCapitalize="none" value={passwordForm.next} onChangeText={value => setPasswordForm(current => ({ ...current, next: value }))} />
                  <Pressable style={s.primaryButton} onPress={savePassword}><Text style={s.primaryButtonText}>Actualizar contraseña</Text></Pressable>
                </View>
              )}
            </View>
            {demoAccess && (
              <View style={s.whitePanel}>
                <Text style={s.sectionTitle}>Perfiles de laboratorio</Text>
                <Text style={s.note}>Cada perfil mantiene su propio saldo de demostración.</Text>
                {passengers.map(item => (
                  <Pressable key={item.id} style={s.settingsRow} onPress={() => setPassengerId(item.id)}>
                    <Text style={s.settingsRowText}>{item.name} · {profileNames[item.profile] || item.profile}</Text>
                    <Text style={s.chevron}>{item.id === passengerId ? '✓' : '›'}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            <View style={s.whitePanel}>
              <Text style={s.sectionTitle}>Conexión de laboratorio</Text>
              <Text style={s.note}>Teléfono y POS deben usar la misma red Wi-Fi.</Text>
              <TextInput accessibilityLabel="URL del POS" autoCapitalize="none" autoCorrect={false} style={s.input} value={draft} onChangeText={setDraft} />
              <Pressable style={s.outlineButton} onPress={saveOrigin}><Text style={s.outlineButtonText}>Guardar conexión</Text></Pressable>
              <Text style={s.endpoint}>{origin}</Text>
            </View>
            {!demoAccess && <Pressable style={s.logoutButton} onPress={() => logout().catch(e => Alert.alert('No se pudo cerrar sesión', e.message))}><Text style={s.logoutText}>Cerrar sesión</Text></Pressable>}
          </>
        )}
        <Text style={s.footer}>SiRE · Prototipo de movilidad. Las operaciones de laboratorio no representan dinero real.</Text>
      </ScrollView>

      <View style={s.nav}>
        {[
          ['⌂', 'Inicio'], ['+', 'Recargar'], ['⌖', 'Rutas'], ['≡', 'Historial'], ['○', 'Perfil'],
        ].map(([icon, label]) => (
          <Pressable key={label} style={s.navItem} accessibilityRole="tab" accessibilityState={{ selected: tab === label }} onPress={() => setTab(label)}>
            <Text style={[s.navIcon, tab === label && s.navActive]}>{icon}</Text>
            <Text style={[s.navLabel, tab === label && s.navActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <Modal visible={Boolean(modal)} transparent animationType="fade" onRequestClose={() => setModal(null)}>
        <KeyboardAvoidingView style={s.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={s.modalBackdrop} onPress={() => setModal(null)} />
          {modalContent}
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

function ProfileRow({ label, value }) {
  return <View style={s.profileRow}><Text style={s.profileRowLabel}>{label}</Text><Text style={s.profileRowValue}>{value}</Text></View>;
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F1FFF4' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 17, paddingTop: 8, paddingBottom: 10, backgroundColor: '#F1FFF4' },
  greeting: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#25C34B', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFF', fontSize: 17, fontWeight: '800' },
  greetingCopy: { marginLeft: 9 },
  greetingTitle: { color: '#173B20', fontWeight: '800', fontSize: 14 },
  greetingSub: { color: '#728778', fontSize: 10, marginTop: 2 },
  headerActions: { flexDirection: 'row', gap: 7 },
  headerButton: { width: 34, height: 34, borderRadius: 12, backgroundColor: '#23C54A', justifyContent: 'center', alignItems: 'center', position: 'relative' },
  headerGlyph: { color: '#FFF', fontSize: 19, fontWeight: '700' },
  notificationDot: { position: 'absolute', top: 5, right: 5, width: 7, height: 7, borderRadius: 4, backgroundColor: '#FFD600', borderWidth: 1, borderColor: '#23C54A' },
  body: { paddingHorizontal: 14, paddingTop: 3, paddingBottom: 24 },
  card: { minHeight: 150, borderRadius: 20, backgroundColor: '#009900', paddingHorizontal: 20, paddingTop: 15, paddingBottom: 17, overflow: 'hidden', justifyContent: 'space-between', shadowColor: '#005C00', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 5 },
  cardArmed: { backgroundColor: '#04A91A', shadowColor: '#009900', shadowOpacity: 0.46, shadowRadius: 20, elevation: 10 },
  cardDecorOne: { position: 'absolute', width: 160, height: 160, borderRadius: 80, borderWidth: 1, borderColor: '#FFFFFF1C', right: -63, bottom: -96 },
  cardDecorTwo: { position: 'absolute', width: 114, height: 114, borderRadius: 57, borderWidth: 1, borderColor: '#FFFFFF12', right: -40, bottom: -75 },
  nfcWave: { position: 'absolute', width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderColor: '#D8FF69', top: 11, right: 18 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  contactless: { color: '#FFF', fontSize: 21, fontWeight: '700', letterSpacing: -8, transform: [{ rotate: '90deg' }], marginRight: 4 },
  cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  cardNumber: { color: '#FFF', fontWeight: '700', fontSize: 13, letterSpacing: 0.4 },
  cardCaption: { color: '#E4FFE5', fontSize: 10, marginTop: 9 },
  lockBadge: { backgroundColor: '#FFFFFF24', borderRadius: 12, paddingVertical: 6, paddingHorizontal: 9, borderWidth: 1, borderColor: '#FFFFFF35' },
  lockBadgeActive: { backgroundColor: '#D8FF69', borderColor: '#D8FF69' },
  lockBadgeText: { fontSize: 8, color: '#FFF', fontWeight: '900', letterSpacing: 0.7 },
  lockBadgeTextActive: { color: '#18521D' },
  tapHint: { height: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  tapHintActive: { backgroundColor: '#DBF9DE', borderRadius: 12, marginTop: 2 },
  statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#D19D00' },
  statusDotActive: { backgroundColor: '#009900' },
  tapText: { fontSize: 10, color: '#5D755F', fontWeight: '600' },
  tapTextActive: { color: '#087B14' },
  quickRow: { flexDirection: 'row', justifyContent: 'space-around', paddingTop: 5, paddingBottom: 13 },
  quick: { alignItems: 'center', width: '31%' },
  quickIcon: { width: 46, height: 46, borderRadius: 17, backgroundColor: '#FFF', alignItems: 'center', justifyContent: 'center', shadowColor: '#173C22', shadowOpacity: 0.08, shadowRadius: 7, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  quickIconText: { color: '#1C8C32', fontSize: 23, fontWeight: '600' },
  quickLabel: { color: '#617464', fontWeight: '700', fontSize: 10, marginTop: 5 },
  balancePanel: { paddingHorizontal: 15, paddingTop: 12, paddingBottom: 13, backgroundColor: '#FFF', borderRadius: 18, shadowColor: '#1A4B29', shadowOpacity: 0.07, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  balanceLabel: { color: '#49624D', fontWeight: '700', fontSize: 12 },
  eye: { fontSize: 18, color: '#718475' },
  balanceValue: { fontSize: 24, fontWeight: '800', color: '#24432A', marginTop: 4 },
  syncText: { color: '#8A9B8D', fontSize: 9, marginTop: 3 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, marginBottom: 7 },
  sectionTitle: { color: '#22452A', fontSize: 14, fontWeight: '800' },
  link: { color: '#076F18', textDecorationLine: 'underline', fontSize: 10, fontWeight: '700' },
  movementsPanel: { backgroundColor: '#FFF', borderRadius: 17, paddingHorizontal: 10, paddingVertical: 1, shadowColor: '#1A4B29', shadowOpacity: 0.07, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  movement: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E8EEE8', gap: 10 },
  movementIcon: { width: 30, height: 30, borderRadius: 10, backgroundColor: '#EDF6EE', alignItems: 'center', justifyContent: 'center' },
  movementIconText: { fontSize: 14, color: '#5D7461', fontWeight: '700' },
  movementCopy: { flex: 1 },
  movementName: { color: '#2C4230', fontSize: 11, fontWeight: '700' },
  movementTime: { color: '#879588', fontSize: 9, marginTop: 4 },
  movementAmount: { color: '#2D4432', fontSize: 11, fontWeight: '800' },
  positiveAmount: { color: '#0A8E22' },
  emptyText: { color: '#829185', textAlign: 'center', padding: 18, fontSize: 12, lineHeight: 18 },
  paymentPanel: { backgroundColor: '#FFF', borderRadius: 18, padding: 16, marginTop: 10, borderWidth: 1, borderColor: '#CDEECD' },
  fareAmount: { fontSize: 26, fontWeight: '800', color: '#194526', marginTop: 8 },
  note: { color: '#758679', fontSize: 11, lineHeight: 17, marginTop: 5 },
  demoPill: { backgroundColor: '#EAF8EA', color: '#138221', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, fontSize: 9, fontWeight: '800' },
  labNotice: { color: '#8A9B8D', fontSize: 9, lineHeight: 14, marginTop: 12 },
  primaryButton: { minHeight: 49, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: '#009900', marginTop: 12, paddingHorizontal: 14 },
  primaryButtonText: { color: '#FFF', fontWeight: '800', fontSize: 13 },
  disabled: { opacity: 0.45 },
  successPanel: { backgroundColor: '#E6F8E8', borderRadius: 17, padding: 15, marginTop: 10 },
  successTitle: { color: '#0E7A20', fontWeight: '800', fontSize: 14 },
  successAmount: { color: '#174424', fontSize: 23, fontWeight: '800', marginTop: 5 },
  screenTitle: { color: '#1D4428', fontSize: 27, fontWeight: '800', letterSpacing: -0.5, marginTop: 11, marginBottom: 3 },
  whitePanel: { backgroundColor: '#FFF', borderRadius: 20, padding: 17, marginTop: 13, shadowColor: '#1A4B29', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
  amountChoices: { flexDirection: 'row', gap: 8, marginTop: 12 },
  amountChoice: { flex: 1, paddingVertical: 15, alignItems: 'center', backgroundColor: '#EAF7EB', borderRadius: 13 },
  amountChoiceText: { color: '#0B7D18', fontWeight: '800', fontSize: 12 },
  label: { color: '#49624D', fontWeight: '700', fontSize: 11, marginTop: 13, marginBottom: 5 },
  input: { height: 49, borderRadius: 13, backgroundColor: '#FBFDFB', borderWidth: 1, borderColor: '#DFE9DF', paddingHorizontal: 14, color: '#1F4329', marginTop: 10 },
  successMessage: { color: '#0B7D18', fontWeight: '700', fontSize: 11, marginTop: 12 },
  noticePanel: { backgroundColor: '#E5F8E8', borderRadius: 18, padding: 16, marginTop: 13 },
  noticeTitle: { color: '#1C6129', fontWeight: '800', fontSize: 13 },
  routeHero: { backgroundColor: '#FFF', borderRadius: 22, padding: 18, marginTop: 13, shadowColor: '#1A4B29', shadowOpacity: 0.07, shadowRadius: 8, elevation: 2 },
  routeTag: { color: '#087F1B', fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  routeName: { color: '#21462A', fontSize: 17, fontWeight: '800', marginTop: 10 },
  routeBus: { color: '#48644D', fontWeight: '700', fontSize: 11, marginTop: 10 },
  routeTimeline: { marginTop: 14 },
  stop: { flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 48, borderLeftWidth: 1, borderColor: '#CFE5D1', marginLeft: 6, paddingLeft: 12 },
  stopDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#C3DCC6', marginLeft: -18 },
  stopDotActive: { backgroundColor: '#009900', width: 13, height: 13, borderRadius: 7, marginLeft: -19.5 },
  stopCopy: { flex: 1 },
  stopLabel: { color: '#829185', fontSize: 9 },
  stopName: { color: '#314C36', fontSize: 11, fontWeight: '700', marginTop: 2 },
  arrival: { color: '#0B7D18', fontWeight: '700', fontSize: 11, marginTop: 10 },
  stopChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 5 },
  stopChoice: { backgroundColor: '#F3F8F3', borderRadius: 13, paddingVertical: 8, paddingHorizontal: 10, borderWidth: 1, borderColor: '#E1EBE1' },
  stopChoiceActive: { backgroundColor: '#E3F7E5', borderColor: '#009900' },
  stopChoiceText: { color: '#687B6A', fontSize: 10, fontWeight: '600' },
  stopChoiceTextActive: { color: '#087B18' },
  plannedTrip: { marginTop: 12, padding: 12, borderRadius: 13, backgroundColor: '#F0F9F0' },
  plannedTripTitle: { color: '#1C6129', fontSize: 12, fontWeight: '800' },
  monthSummary: { backgroundColor: '#009900', borderRadius: 19, padding: 18, marginTop: 13 },
  summaryLabel: { color: '#E0F7E2', fontWeight: '700', fontSize: 11 },
  summaryValue: { color: '#FFF', fontSize: 28, fontWeight: '800', marginTop: 5 },
  filterRow: { gap: 7, paddingVertical: 12 },
  filterChip: { paddingVertical: 8, paddingHorizontal: 12, backgroundColor: '#FFF', borderRadius: 16, borderWidth: 1, borderColor: '#DFE9DF' },
  filterChipActive: { backgroundColor: '#009900', borderColor: '#009900' },
  filterText: { color: '#617464', fontSize: 10, fontWeight: '700' },
  filterTextActive: { color: '#FFF' },
  profilePanel: { alignItems: 'center', backgroundColor: '#FFF', borderRadius: 20, padding: 20, marginTop: 13 },
  profileAvatar: { width: 68, height: 68, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: '#DDF5E0' },
  profileAvatarText: { color: '#0B871C', fontWeight: '900', fontSize: 28 },
  profileName: { color: '#1D4428', fontWeight: '800', fontSize: 17, marginTop: 9 },
  profileEmail: { color: '#7A8D7D', fontSize: 11, marginTop: 4 },
  profileType: { color: '#087B18', backgroundColor: '#EAF7EB', fontWeight: '800', fontSize: 10, borderRadius: 12, paddingVertical: 6, paddingHorizontal: 10, marginTop: 10 },
  profileRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E6EEE6' },
  profileRowLabel: { color: '#829185', fontSize: 11 },
  profileRowValue: { color: '#354F39', fontWeight: '700', fontSize: 11, textAlign: 'right', flexShrink: 1 },
  documentPreview: { width: '100%', height: 130, borderRadius: 12, marginTop: 12 },
  settingsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E6EEE6' },
  settingsRowText: { color: '#36533B', fontWeight: '700', fontSize: 12 },
  chevron: { color: '#66816A', fontSize: 23 },
  securityForm: { marginTop: 8 },
  outlineButton: { borderWidth: 1, borderColor: '#009900', borderRadius: 13, padding: 13, alignItems: 'center', marginTop: 9 },
  outlineButtonText: { color: '#078019', fontWeight: '800', fontSize: 12 },
  endpoint: { color: '#829185', fontSize: 10, marginTop: 8 },
  logoutButton: { backgroundColor: '#FFF0EC', borderRadius: 14, padding: 15, alignItems: 'center', marginTop: 13 },
  logoutText: { color: '#A64231', fontSize: 13, fontWeight: '800' },
  footer: { color: '#9BA99C', fontSize: 9, lineHeight: 14, textAlign: 'center', marginTop: 17, marginBottom: 5 },
  nav: { minHeight: 58, flexDirection: 'row', backgroundColor: '#FFF', borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#D9E7DA', paddingTop: 6, paddingBottom: 5 },
  navItem: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  navIcon: { color: '#8B9B8D', fontSize: 18, fontWeight: '700' },
  navLabel: { color: '#8B9B8D', fontSize: 8, fontWeight: '700', marginTop: 2 },
  navActive: { color: '#078018' },
  error: { padding: 13, borderRadius: 13, backgroundColor: '#FFF0EC', color: '#A64231', fontSize: 11, lineHeight: 17, marginBottom: 10 },
  modalOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 22 },
  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: '#09221088' },
  modalCard: { width: '100%', maxHeight: '85%', padding: 21, borderRadius: 24, backgroundColor: '#FFF', alignItems: 'stretch', shadowColor: '#14291A', shadowOpacity: 0.18, shadowRadius: 18, elevation: 9 },
  advisorCircle: { width: 70, height: 70, borderRadius: 25, backgroundColor: '#E2F7E5', alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  advisorIcon: { color: '#09811B', fontSize: 36, fontWeight: '800' },
  modalTitle: { color: '#1D4428', fontWeight: '800', fontSize: 20, textAlign: 'center', marginTop: 12 },
  modalNote: { color: '#778A7A', fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 6 },
  phoneNumber: { color: '#174222', textAlign: 'center', fontWeight: '800', fontSize: 20, marginTop: 15 },
  modalAction: { backgroundColor: '#009900', borderRadius: 15, minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 13 },
  modalActionText: { color: '#FFF', fontWeight: '800', fontSize: 13 },
  modalActionAlt: { backgroundColor: '#E7F7E9', borderRadius: 15, minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 9 },
  modalActionAltText: { color: '#087B18', fontWeight: '800', fontSize: 13 },
  closeButton: { alignSelf: 'center', padding: 12, marginTop: 5 },
  closeText: { color: '#708271', fontWeight: '700', fontSize: 12 },
  alertList: { maxHeight: 340, marginTop: 12 },
  alertItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E5ECE5' },
  alertDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#20B33A' },
  alertCopy: { flex: 1 },
  alertTitle: { color: '#2A4830', fontWeight: '700', fontSize: 12 },
  alertNote: { color: '#839184', fontSize: 10, marginTop: 4 },
  rechargeTabs: { flexDirection: 'row', backgroundColor: '#F0F6F0', borderRadius: 14, padding: 4, marginBottom: 17 },
  rechargeTab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 38, borderRadius: 11 },
  rechargeTabActive: { backgroundColor: '#FFF', shadowColor: '#164A21', shadowOpacity: 0.08, shadowRadius: 5, elevation: 1 },
  rechargeTabText: { color: '#778A7A', fontSize: 11, fontWeight: '700' },
  rechargeTabTextActive: { color: '#087B18' },
  amountChoiceActive: { backgroundColor: '#009900' },
  amountChoiceTextActive: { color: '#FFF' },
  methodHeading: { marginTop: 20 },
  methodChoices: { flexDirection: 'row', gap: 8, marginTop: 9 },
  methodChoice: { flex: 1, minHeight: 65, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, backgroundColor: '#F8FBF8', borderWidth: 1, borderColor: '#E6EEE6', borderRadius: 14 },
  methodChoiceActive: { borderColor: '#009900', backgroundColor: '#F0FAF1' },
  methodIcon: { color: '#0A8E22', fontSize: 19, marginRight: 8 },
  methodCopy: { flex: 1 },
  methodTitle: { color: '#294A30', fontWeight: '800', fontSize: 11 },
  methodDetail: { color: '#829185', fontSize: 8, marginTop: 4 },
  methodRadio: { color: '#078019', fontSize: 14 },
  paymentForm: { marginTop: 9 },
  paymentCardPreview: { height: 155, borderRadius: 19, backgroundColor: '#087F1B', overflow: 'hidden', marginTop: 12, marginBottom: 7, shadowColor: '#12501D', shadowOpacity: 0.16, shadowRadius: 9, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  paymentCardFront: { flex: 1, padding: 17, justifyContent: 'space-between', backfaceVisibility: 'hidden' },
  paymentCardBack: { ...StyleSheet.absoluteFillObject, backgroundColor: '#087F1B', backfaceVisibility: 'hidden', justifyContent: 'center', padding: 17 },
  paymentCardBrand: { color: '#FFF', fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  paymentCardNetwork: { color: '#D5F3D9', fontSize: 8, fontWeight: '700' },
  paymentCardNumber: { color: '#FFF', fontSize: 15, letterSpacing: 1.1, fontWeight: '700' },
  paymentCardHolder: { color: '#E2F8E4', fontSize: 9, fontWeight: '700', maxWidth: '75%' },
  paymentCardExpiry: { color: '#E2F8E4', fontSize: 9, fontWeight: '700' },
  cardStripe: { height: 34, backgroundColor: '#193D22', marginHorizontal: -17, marginTop: 4 },
  cvvLabel: { color: '#E2F8E4', fontSize: 9, textAlign: 'right', marginTop: 10 },
  cvvValue: { color: '#FFF', fontSize: 14, letterSpacing: 3, textAlign: 'right', marginTop: 3 },
  cardInputRow: { flexDirection: 'row', gap: 10 },
  cardInputColumn: { flex: 1 },
  providerChoices: { flexDirection: 'row', gap: 8, marginTop: 6 },
  providerChoice: { minWidth: 76, alignItems: 'center', paddingVertical: 9, borderRadius: 12, backgroundColor: '#F2F7F2', borderWidth: 1, borderColor: '#E1EBE1' },
  providerChoiceActive: { backgroundColor: '#E7F7E9', borderColor: '#009900' },
  providerText: { color: '#708271', fontSize: 11, fontWeight: '700' },
  providerTextActive: { color: '#087B18' },
  voucherCard: { alignItems: 'stretch' },
  voucherCheck: { width: 52, height: 52, borderRadius: 18, backgroundColor: '#E4F8E7', alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  voucherCheckText: { color: '#009900', fontSize: 26, fontWeight: '900' },
  voucherTitle: { color: '#174424', fontSize: 18, fontWeight: '800', textAlign: 'center', marginTop: 11 },
  voucherAmount: { color: '#009900', fontSize: 30, fontWeight: '900', textAlign: 'center', marginVertical: 10 },
  guideStep: { flexDirection: 'row', alignItems: 'flex-start', minHeight: 69, gap: 11, marginTop: 10, position: 'relative' },
  guideIcon: { width: 35, height: 35, borderRadius: 13, backgroundColor: '#E6F7E8', alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  guideIconText: { color: '#078019', fontSize: 15, fontWeight: '800' },
  guideCopy: { flex: 1 },
  guideTitle: { color: '#294A30', fontSize: 11, fontWeight: '800' },
  guideConnector: { position: 'absolute', top: 34, left: 17, bottom: 0, width: 1, backgroundColor: '#CDE6D0' },
  physicalPreview: { backgroundColor: '#FFF', borderRadius: 17, borderWidth: 1, borderColor: '#DCE6DC', padding: 16, marginTop: 14, minHeight: 116, shadowColor: '#123C1B', shadowOpacity: 0.08, shadowRadius: 6, elevation: 2 },
  physicalBrand: { color: '#278335', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  physicalChip: { color: '#99A79A', fontSize: 20, marginTop: 5 },
  physicalNumber: { color: '#344E38', fontSize: 13, fontWeight: '800', letterSpacing: 0.7, marginTop: 5 },
  physicalCaption: { color: '#9AA69B', fontSize: 8, marginTop: 3 },
  cardCredential: { flexDirection: 'row', gap: 9, alignItems: 'center', paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#E4ECE4' },
  cardCredentialActions: { gap: 9, alignItems: 'flex-end' },
  dangerLink: { color: '#B54E3D', fontSize: 10, fontWeight: '700' },
  routeTargetRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  routeTarget: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, padding: 10, borderRadius: 12, backgroundColor: '#F5F8F5', borderWidth: 1, borderColor: '#E7EEE7' },
  routeTargetActive: { backgroundColor: '#E9F8EB', borderColor: '#009900' },
  routeTargetIcon: { color: '#009900', fontSize: 11 },
  destinationIcon: { color: '#D78321' },
  routeTargetText: { color: '#5D755F', fontSize: 10, fontWeight: '700' },
  routeInputRow: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 10, paddingHorizontal: 10, minHeight: 55, borderRadius: 14, backgroundColor: '#F8FBF8', borderWidth: 1, borderColor: '#E5EEE5' },
  routeInputMarker: { width: 20, alignItems: 'center' },
  destinationMarker: { borderBottomWidth: 1, borderColor: '#D4E5D5' },
  routeInputCopy: { flex: 1 },
  routeInput: { height: 30, padding: 0, color: '#294A30', fontSize: 12 },
  gpsButton: { width: 35, height: 35, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E8F7EA' },
  gpsGlyph: { color: '#087B18', fontSize: 20, fontWeight: '800' },
  suggestionList: { backgroundColor: '#FFF', borderColor: '#E4ECE4', borderWidth: 1, borderRadius: 12, marginTop: 3, paddingHorizontal: 8 },
  suggestionRow: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#E8EFE8' },
  suggestionGlyph: { color: '#078019', fontSize: 15 },
  suggestionText: { color: '#405A44', fontSize: 11, fontWeight: '600' },
  routeFeedback: { color: '#A64231', fontSize: 10, marginTop: 8 },
  mapBadge: { color: '#087B18', backgroundColor: '#E5F7E7', fontSize: 8, fontWeight: '900', paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8 },
  mapInstruction: { color: '#829185', fontSize: 9, textAlign: 'center', marginTop: 7 },
  lineLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 7, height: 7, borderRadius: 4 },
  legendText: { color: '#708271', fontSize: 8, fontWeight: '600' },
  routeFare: { color: '#0A8E22', fontSize: 17, fontWeight: '900', marginTop: 6 },
  routeSegment: { flexDirection: 'row', gap: 10, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#E5ECE5' },
  segmentBadge: { width: 27, height: 27, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  segmentBadgeText: { color: '#FFF', fontSize: 10, fontWeight: '900' },
  segmentCopy: { flex: 1 },
  segmentName: { color: '#294A30', fontSize: 11, fontWeight: '800' },
  tripAssistant: { marginTop: 14, padding: 13, backgroundColor: '#F4FAF4', borderRadius: 15 },
  tripStep: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  tripStepDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#CDD9CE' },
  tripStepDotDone: { backgroundColor: '#009900' },
  tripStepText: { color: '#879588', fontSize: 10, flex: 1 },
  tripStepTextDone: { color: '#31563A', fontWeight: '700' },
});
