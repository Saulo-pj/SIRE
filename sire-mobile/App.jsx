import {useEffect,useRef,useState} from 'react';
import {AppState,Alert,NativeModules,PermissionsAndroid,Platform} from 'react-native';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import * as SecureStore from './src/services/secureStorage';
import Constants from 'expo-constants';
import Wallet from './MobileWallet.jsx';
import MobileAuth from './MobileAuth.jsx';
import LanStatus from './LanStatus.jsx';
const money=cents=>`S/ ${(cents/100).toFixed(2)}`;
function validatePOS(value){const u=new URL(value),p=u.hostname.split('.').map(Number),ipv4=p.length===4&&p.every(n=>Number.isInteger(n)&&n>=0&&n<=255),lan=ipv4&&(p[0]===10||(p[0]===172&&p[1]>=16&&p[1]<=31)||(p[0]===192&&p[1]===168));if(u.username||u.password||!(u.protocol==='https:'||u.protocol==='http:'&&lan))throw new Error('Usa HTTPS para un servidor remoto o http://IP_LAN_DE_LA_PC:3001 en el laboratorio.');return u.origin;}
const LAN_POS='http://192.168.18.130:3001';
const DEFAULT_POS=(()=>{try{return validatePOS(process.env.EXPO_PUBLIC_POS_URL||Constants.expoConfig?.extra?.posUrl||LAN_POS);}catch{return LAN_POS;}})();
async function isSireServer(origin){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),2500);
 try{const r=await fetch(origin+'/api/health',{signal:controller.signal,redirect:'error'});return r.ok&&(await r.json()).mode==='LAN';}
 catch{return false;}finally{clearTimeout(timer);}
}
const newId=prefix=>`${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
function Screen(){
 const [auth,setAuth]=useState(null),[accountDetails,setAccountDetails]=useState(null);
 const [lanOnline,setLanOnline]=useState(null);
 const [history,setHistory]=useState([]),[synced,setSynced]=useState(null);
 const [nfcReceipt,setNfcReceipt]=useState(null);
 const [origin,setOrigin]=useState(DEFAULT_POS),[draft,setDraft]=useState(DEFAULT_POS),[ready,setReady]=useState(false),[state,setState]=useState(null),[passengers,setPassengers]=useState([]),[passengerId,setPassengerId]=useState('saulo-demo'),[error,setError]=useState(''),[busy,setBusy]=useState(false),[receipt,setReceipt]=useState(null),[pending,setPending]=useState(false),[rechargeMessage,setRechargeMessage]=useState('');
 const lock=useRef(false);
 const seenCardPayments=useRef(null),cardPaymentAlerts=useRef([]),showingCardAlert=useRef(false);
 const askedNotifications=useRef(false);
 useEffect(()=>{
  if(!auth||auth.demoAccess||askedNotifications.current||Platform.OS!=='android'||Number(Platform.Version)<33||!NativeModules.SireHce?.notifyPayment)return;
  askedNotifications.current=true;
  void PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(()=>{});
 },[auth]);
 const storageKey=`sire-v21-${origin}-${passengerId}`.replace(/[^a-zA-Z0-9_.-]/g,'_');
 const receiptScope=`${storageKey}-hce-receipt-v1`;
 useEffect(()=>{
  const hce=NativeModules.SireHce;
  if(!auth||auth.demoAccess||!hce?.latestReceipt)return;
  let active=true,timer;
  async function checkReceipt(){
   try{
    const value=await hce.latestReceipt(receiptScope);
    if(active&&value){
     const receipt=JSON.parse(value);
     setNfcReceipt(current=>current?.receiptScope===receiptScope&&current.id===receipt.id?current:{...receipt,receiptScope});
    }
   }catch(error){if(active)setError(error.message);}
   finally{if(active)timer=setTimeout(checkReceipt,400);}
  }
  void checkReceipt();
  return()=>{active=false;clearTimeout(timer);};
 },[auth,receiptScope]);
 useEffect(()=>{let active=true;SecureStore.getItemAsync('sire.pos.origin.v21').then(value=>{
  if(!value)return;
  const saved=validatePOS(value);
  if(active){setOrigin(saved);setDraft(saved);}
 }).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setReady(true);});return()=>{active=false;};},[]);
 useEffect(()=>{
  if(!ready)return;
  let active=true,timer;
  setLanOnline(null);
  async function check(){
   const online=await isSireServer(origin);
   if(active){setLanOnline(online);timer=setTimeout(check,7000);}
  }
  check();
  return()=>{active=false;clearTimeout(timer);};
 },[origin,ready]);
 useEffect(()=>{let active=true;setReceipt(null);SecureStore.getItemAsync(storageKey).then(value=>{if(active)setPending(Boolean(value));}).catch(()=>{if(active)setError('No se pudo leer la operacion pendiente.');});return()=>{active=false;};},[storageKey]);
 async function api(path,body,method){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6000);try{const response=await fetch(origin+path,{method:method||(body?'POST':'GET'),headers:{...(body?{'Content-Type':'application/json'}:{}),...(auth?.accessToken?{Authorization:`Bearer ${auth.accessToken}`}:{})},body:body?JSON.stringify(body):undefined,signal:controller.signal,redirect:'error'});const value=await response.json();if(!response.ok){if(response.status===401)setAuth(null);throw Object.assign(new Error(value.error||`HTTP ${response.status}`),{code:value.code,status:response.status});}return value;}finally{clearTimeout(timer);}}
 useEffect(()=>{
  if(!ready||!auth)return;
  let stopped=false,polling=false,timer;
  async function showNextCardPayment(){
   if(showingCardAlert.current||!cardPaymentAlerts.current.length)return;
   showingCardAlert.current=true;
   const payment=cardPaymentAlerts.current.shift();
   const title='Pago con tarjeta física';
   const body=`Se descontó ${money(payment.amountCents)}. Saldo restante: ${money(payment.balanceCents)}.`;
   if(await NativeModules.SireHce?.notifyPayment?.(payment.id,title,body)){
    showingCardAlert.current=false;
    void showNextCardPayment();
    return;
   }
   if(stopped){showingCardAlert.current=false;return;}
   Alert.alert(title,body,[{text:'Listo',onPress:()=>{showingCardAlert.current=false;void showNextCardPayment();}}],{cancelable:false});
  }
  async function poll(){
   if(stopped||polling||AppState.currentState!=='active')return;
   clearTimeout(timer);
   polling=true;
   try{
    const dashboard=auth.demoAccess?null:await api('/api/me/dashboard');
    const [next,people,movements]=dashboard?[dashboard.state,[dashboard.account],dashboard.history]:await Promise.all([api('/api/local-state'),api('/api/local-passengers'),api('/api/local-history?passengerId='+encodeURIComponent(passengerId))]);
    if(stopped)return;
    const physicalPayments=movements.filter(item=>item.kind==='payment'&&item.method==='MIFARE_UID_LAB');
    if(seenCardPayments.current!==null){
     cardPaymentAlerts.current.push(...physicalPayments.filter(item=>!seenCardPayments.current.has(item.id)));
    }
    seenCardPayments.current=new Set(physicalPayments.map(item=>item.id));
    setState(next);setPassengers(people);setHistory(movements);
    if(dashboard){setAccountDetails(dashboard.account);setPassengerId(dashboard.account.id);}
    setSynced(new Date());setError('');
    void showNextCardPayment();
   }catch(e){if(!stopped)setError('Sin conexión con el POS. Revisa Wi-Fi, IP y puerto 3001.');}
   finally{polling=false;if(!stopped&&AppState.currentState==='active')timer=setTimeout(poll,1500);}
  }
  const appState=AppState.addEventListener('change',status=>{
   if(status==='active')void poll();
   else clearTimeout(timer);
  });
  void poll();
  return()=>{stopped=true;clearTimeout(timer);appState.remove();};
 },[origin,ready,passengerId,auth]);
 async function saveOrigin(){if(lock.current)return;try{const value=validatePOS(draft);await SecureStore.setItemAsync('sire.pos.origin.v21',value);setOrigin(value);setAuth(null);setState(null);setPassengers([]);setError('');}catch(e){setError(e.message);}}
 async function pay(){
  if(lock.current)return;lock.current=true;setBusy(true);setError('');
  try{
   let intent=JSON.parse(await SecureStore.getItemAsync(storageKey)||'null');
   if(!intent){if(!state?.selected)throw new Error('El chofer debe seleccionar una tarifa.');intent={requestId:newId('pay'),passengerId,selectionId:state.selected.id};await SecureStore.setItemAsync(storageKey,JSON.stringify(intent));}
   setPending(true);
   const result=await api(auth.demoAccess?'/api/local-pay':'/api/me/pay',intent);setReceipt(result);
   await SecureStore.deleteItemAsync(storageKey);setPending(false);setState(current=>current?{...current,selected:null}:current);
   setPassengers(current=>current.map(p=>p.id===result.passengerId?{...p,balanceCents:result.balanceCents}:p));
  }catch(e){if(e.code==='FARE_CHANGED'||e.code==='INSUFFICIENT_BALANCE'){await SecureStore.deleteItemAsync(storageKey);setPending(false);}setError(e.name==='AbortError'?'No se recibio confirmacion. Reintenta el mismo pago.':e.message);}
  finally{lock.current=false;setBusy(false);}
 }
 async function recharge(amountCents,paymentMethod='yape'){if(lock.current)throw new Error('Hay otra operación en curso.');lock.current=true;setBusy(true);setError('');try{const key=storageKey+'-recharge';let intent=JSON.parse(await SecureStore.getItemAsync(key)||'null');if(!intent){intent={requestId:newId('recharge'),passengerId,amountCents,paymentMethod};await SecureStore.setItemAsync(key,JSON.stringify(intent));}const result=await api(auth.demoAccess?'/api/mock/yape/recharges':'/api/me/recharges',intent);await SecureStore.deleteItemAsync(key);const credited={...result,paymentMethod:intent.paymentMethod||paymentMethod,kind:'recharge'};setPassengers(current=>current.map(p=>p.id===intent.passengerId?{...p,balanceCents:result.balanceCents}:p));setHistory(current=>[credited,...current.filter(item=>item.id!==credited.id)]);setRechargeMessage(`${money(result.amountCents)} acreditados en modo laboratorio.`);return credited;}catch(e){setError(e.name==='AbortError'?'Recarga pendiente de confirmación. Reintenta sin cambiar el monto.':e.message);throw e;}finally{lock.current=false;setBusy(false);}}
 async function claimPhysicalCard(code,expectedUid){if(lock.current)throw new Error('Hay otra operación en curso.');lock.current=true;setBusy(true);setError('');try{const account=await api('/api/me/cards/claim',{code,expectedUid});setAccountDetails(account);setPassengers([account]);setPassengerId(account.id);return account;}catch(e){setError(e.message);throw e;}finally{lock.current=false;setBusy(false);}}
 async function armNfcPayment(){
  const hce=NativeModules.SireHce;
  if(Platform.OS!=='android'||!hce)throw new Error('Instala la versión de SiRE con pago NFC para Android.');
  const identity=await hce.identity();
  if(await SecureStore.getItemAsync(receiptScope)!==identity.credentialId){
   if(lanOnline===false)throw new Error('Conéctate a la red SiRE para activar el pago NFC de este teléfono por primera vez.');
   const config=await api('/api/client-config');
   if(!config.hcePaymentEnabled)throw new Error('El servidor SiRE todavía no tiene habilitado el pago NFC.');
   await api('/api/me/virtual-credentials',{credentialId:identity.credentialId});
   const registration=await api('/api/me/hce-key',identity);
   if(!registration.receiptPublicKey)throw new Error('Actualiza el servidor SiRE para habilitar el comprobante NFC sin Wi-Fi.');
   await hce.trustReceipts(receiptScope,registration.receiptPublicKey);
   await SecureStore.setItemAsync(receiptScope,identity.credentialId);
  }
  await hce.arm(receiptScope);
 }
 const disarmNfcPayment=()=>NativeModules.SireHce?.disarm();
 async function updateCredentialStatus(type,identifier,status){const account=await api('/api/me/credentials',{type,identifier,status},'PATCH');setAccountDetails(account);setPassengers([account]);return account;}
 async function unlinkPhysicalCard(identifier){const account=await api('/api/me/credentials',{type:'physical',identifier},'DELETE');setAccountDetails(account);setPassengers([account]);return account;}
 const changePin=(currentPin,newPin)=>api('/api/me/security/pin',{deviceToken:auth?.deviceToken,currentPin,newPin});
 const changePassword=(currentPassword,newPassword)=>api('/api/me/security/password',{currentPassword,newPassword});
 useEffect(()=>{if(!auth||auth.demoAccess)return;const timer=setTimeout(()=>setAuth(null),(auth.expiresIn||900)*1000);return()=>clearTimeout(timer);},[auth]);
 if(!ready)return null;
 const lanStatus=<LanStatus origin={origin} online={lanOnline}/>;
 if(!auth)return <MobileAuth {...{origin,draft,setDraft,saveOrigin,lanStatus}} defaultOrigin={DEFAULT_POS} onReady={value=>{setAuth(value);if(value.user?.passengerId)setPassengerId(value.user.passengerId);setHistory([]);setReceipt(null);}}/>;
 const logout=async()=>{try{await api('/api/auth/logout',{deviceToken:auth.deviceToken});}finally{setAuth(null);setPassengers([]);setHistory([]);setReceipt(null);}};
 const localReceipt=nfcReceipt?.receiptScope===receiptScope?nfcReceipt:null;
 return <Wallet demoAccess={auth.demoAccess} logout={logout} accountDetails={accountDetails} claimPhysicalCard={claimPhysicalCard} updateCredentialStatus={updateCredentialStatus} unlinkPhysicalCard={unlinkPhysicalCard} changePin={changePin} changePassword={changePassword} armNfcPayment={armNfcPayment} disarmNfcPayment={disarmNfcPayment} nfcReceipt={localReceipt} auth={auth} {...{state,passengers,passengerId,setPassengerId,history,origin,draft,setDraft,saveOrigin,busy,pending,pay,recharge,error,receipt,rechargeMessage,synced,lanStatus}}/>;

}
export default function App(){return <SafeAreaProvider><Screen /></SafeAreaProvider>;}
