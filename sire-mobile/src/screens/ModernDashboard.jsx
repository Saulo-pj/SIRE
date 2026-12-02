import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { getDashboard } from '../services/api';
import { useAuth } from '../auth/AuthContext';
import NfcPaymentModal from '../components/NfcPaymentModal';

const money = value => `S/ ${Number(value || 0).toFixed(2)}`;
export default function ModernDashboard({ navigation }) {
  const auth = useAuth();
  const [data,setData] = useState(null), [error,setError] = useState(''), [paying,setPaying] = useState(false);
  useEffect(() => {
    let stopped = false, timer;
    async function load() {
      try { const result = await getDashboard(); if (!stopped) { setData(result); setError(''); } }
      catch(e) { if (!stopped) setError(e.message); }
      finally { if (!stopped) timer = setTimeout(load,5000); }
    }
    void load(); return () => { stopped=true; clearTimeout(timer); };
  },[]);
  return <SafeAreaView style={s.root}>
    <View style={s.header}>
      <Pressable accessibilityLabel="Abrir menu" onPress={()=>navigation.openDrawer()} style={s.icon}><Ionicons name="menu" size={28} color="#12392E" /></Pressable>
      <Text style={s.brand}>sire<Text style={{color:'#18A56D'}}>.</Text></Text>
      <Pressable accessibilityLabel="Bloquear sesion" onPress={auth.lock} style={s.icon}><Ionicons name="lock-closed-outline" size={24} color="#12392E" /></Pressable>
    </View>
    <ScrollView contentContainerStyle={s.content}>
      <Text style={s.eyebrow}>TU CIUDAD. TU CAMINO.</Text>
      <Text style={s.title}>Hola, {data?.user?.name || auth.user.name}</Text>
      <Text style={s.subtitle}>Todo listo para tu siguiente viaje.</Text>
      <LinearGradient colors={['#12392E','#1B694D']} style={s.card}>
        <View style={s.row}><Text style={s.cardLabel}>SALDO DISPONIBLE</Text><Ionicons name="wallet-outline" size={28} color="#C7F8AA" /></View>
        {data ? <Text style={s.balance}>{money(data.balance)}</Text> : <ActivityIndicator color="#FFF" />}
        <View style={s.row}><Text style={s.cardNumber}>{data?.card?.cardId || 'Cargando tarjeta...'}</Text><Text style={s.badge}>{data?.user?.profileLabel || 'SIRE'}</Text></View>
      </LinearGradient>
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      <View style={s.grid}>
        <Action icon="scan-outline" title="Pagar viaje" note="NFC simulado" onPress={()=>setPaying(true)} primary />
        <Action icon="add-circle-outline" title="Recargar" note="Yape de prueba" onPress={()=>navigation.navigate('Recargar')} />
        <Action icon="bus-outline" title="Ver buses" note="El Tigrillo en vivo" onPress={()=>navigation.navigate('Flota')} />
        <Action icon="receipt-outline" title="Mi ticket" note="Ultimo viaje" onPress={()=>navigation.navigate('Ticket')} />
      </View>
      <View style={s.info}><Ionicons name="shield-checkmark-outline" size={26} color="#176547" /><View style={{flex:1}}><Text style={s.infoTitle}>Tu beneficio, siempre contigo</Text><Text style={s.subtitle}>Consulta tu saldo y sigue tu bus desde la misma app.</Text></View></View>
      <Text style={s.section}>Tu actividad</Text>
      {(data?.movements || []).slice(0,5).map(v=><View key={v.id} style={s.movement}><Ionicons name="bus" size={24} color="#176547" /><View style={{flex:1}}><Text style={s.infoTitle}>{v.service}</Text><Text style={s.subtitle}>{v.when}</Text></View><Text style={s.infoTitle}>{money(v.amount)}</Text></View>)}
      {!data?.movements?.length && <Text style={s.subtitle}>Tus viajes apareceran aqui.</Text>}
    </ScrollView>
    {paying && <NfcPaymentModal onPaid={()=>{}} onClose={ticket=>{setPaying(false);if(ticket)navigation.navigate('Ticket',{ticket});}} />}
  </SafeAreaView>;
}
function Action({icon,title,note,onPress,primary}) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={({pressed})=>[s.action,primary&&s.primary,pressed&&{opacity:.8}]}>
    <Ionicons name={icon} size={30} color={primary?'#FFF':'#176547'} /><Text style={[s.actionTitle,primary&&{color:'#FFF'}]}>{title}</Text><Text style={[s.actionNote,primary&&{color:'#D7F8E7'}]}>{note}</Text>
  </Pressable>;
}
const s=StyleSheet.create({root:{flex:1,backgroundColor:'#F3F6F4'},header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:20,paddingVertical:10},icon:{width:52,height:52,justifyContent:'center',alignItems:'center',borderRadius:18,backgroundColor:'#FFF'},brand:{fontSize:37,fontWeight:'900',color:'#12392E',letterSpacing:-2},content:{padding:22,paddingBottom:40},eyebrow:{fontSize:11,fontWeight:'800',letterSpacing:1.4,color:'#436558'},title:{fontSize:30,fontWeight:'800',color:'#12392E',marginTop:9},subtitle:{fontSize:14,color:'#496156',lineHeight:22,marginTop:5},card:{padding:24,borderRadius:28,marginVertical:24,elevation:8,shadowColor:'#12392E',shadowOpacity:.2,shadowRadius:16,shadowOffset:{width:0,height:8}},row:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:10},cardLabel:{color:'#DBF3E8',fontSize:12,fontWeight:'700',letterSpacing:1},balance:{fontSize:46,color:'#FFF',fontWeight:'800',marginVertical:20},cardNumber:{color:'#E9FFF1',fontSize:12,flex:1},badge:{color:'#12392E',backgroundColor:'#C7F8AA',paddingHorizontal:10,paddingVertical:7,borderRadius:10,fontSize:11,fontWeight:'800'},grid:{flexDirection:'row',flexWrap:'wrap',gap:14},action:{width:'47%',minHeight:150,padding:20,backgroundColor:'#FFF',borderRadius:22,elevation:3,shadowColor:'#12392E',shadowOpacity:.06,shadowRadius:12,shadowOffset:{width:0,height:4}},primary:{backgroundColor:'#176547'},actionTitle:{fontSize:18,fontWeight:'800',color:'#12392E',marginTop:17},actionNote:{fontSize:12,color:'#496156',marginTop:5},info:{flexDirection:'row',gap:14,alignItems:'center',padding:20,borderRadius:20,backgroundColor:'#E4F1E7',marginVertical:24},infoTitle:{fontSize:15,fontWeight:'800',color:'#12392E'},section:{fontSize:22,fontWeight:'800',color:'#12392E',marginBottom:14},movement:{flexDirection:'row',gap:14,alignItems:'center',backgroundColor:'#FFF',padding:18,borderRadius:18,marginBottom:10},error:{padding:16,backgroundColor:'#FFE8E5',color:'#8F2419',borderRadius:16,marginBottom:16}});
