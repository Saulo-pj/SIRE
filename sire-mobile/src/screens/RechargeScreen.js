import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getDashboard, rechargeBalance } from '../services/api';
import FadeIn from '../components/FadeIn';

const AMOUNTS = [10, 20, 50];

export default function RechargeScreen({ navigation }) {
  const [balance, setBalance] = useState(null), [amount, setAmount] = useState(10), [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState('');
  useEffect(() => { let active = true; getDashboard().then(data => { if (active) setBalance(data.balance); }).catch(e => { if (active) setError(e.message); }); return () => { active = false; }; }, []);
  async function simulateRecharge() {
    setBusy(true); setMessage(''); setError('');
    try {
      const result = await rechargeBalance(amount, `recharge-${Date.now()}-${Math.random()}`);
      setBalance(result.balance); setMessage(`Recarga simulada por S/ ${amount.toFixed(2)}. Tu nuevo saldo ya está disponible.`);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <SafeAreaView style={s.root}>
    <View style={s.header}><Pressable onPress={() => navigation.goBack()} accessibilityLabel="Volver"><Ionicons name="arrow-back" size={23} color="#2d6949" /></Pressable><Text style={s.heading}>Recargar saldo</Text><View style={{ width: 28 }} /></View>
    <FadeIn><View style={s.balance}><View><Text style={s.balanceLabel}>SALDO DISPONIBLE</Text><Text style={s.balanceValue}>{balance === null ? '—' : `S/ ${balance.toFixed(2)}`}</Text></View><Ionicons name="wallet-outline" size={26} color="#2b7952" /></View>
      <View style={s.content}><Text style={s.title}>Elige un monto</Text><Text style={s.subtitle}>Esta acción solo simula una recarga para la demostración.</Text>
        <View style={s.amounts}>{AMOUNTS.map(value => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: amount === value }} onPress={() => { setAmount(value); setMessage(''); }} style={[s.amountOption, amount === value && s.amountSelected]}><Text style={[s.amountText, amount === value && s.amountTextSelected]}>S/ {value}</Text></Pressable>)}</View>
        {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
        {message ? <View accessibilityRole="alert" style={s.success}><Ionicons name="checkmark-circle" size={21} color="#347750" /><Text style={s.successText}>{message}</Text></View> : null}
        <Pressable accessibilityRole="button" disabled={busy || balance === null} onPress={simulateRecharge} style={({ pressed }) => [s.button, pressed && s.buttonPressed, (busy || balance === null) && s.buttonDisabled]}>{busy ? <ActivityIndicator color="#fff" /> : <><Text style={s.buttonText}>Simular recarga de S/ {amount.toFixed(2)}</Text><Ionicons name="arrow-forward" size={20} color="#fff" /></>}</Pressable>
      </View>
    </FadeIn>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  root:{flex:1,backgroundColor:'#f5f8f3'},header:{height:62,flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:22},heading:{fontSize:19,fontWeight:'700',color:'#254d35'},balance:{marginHorizontal:20,marginTop:12,padding:20,borderRadius:16,backgroundColor:'#e7f2e9',flexDirection:'row',justifyContent:'space-between',alignItems:'center'},balanceLabel:{fontSize:10,fontWeight:'700',letterSpacing:1.2,color:'#65806b'},balanceValue:{fontSize:29,fontWeight:'700',color:'#254d35',marginTop:7},content:{padding:24,paddingTop:34},title:{fontSize:23,fontWeight:'700',color:'#294b35'},subtitle:{fontSize:14,lineHeight:21,color:'#77877a',marginTop:8,marginBottom:24},amounts:{flexDirection:'row',gap:12,marginBottom:24},amountOption:{flex:1,minHeight:58,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'#dce7dd',borderRadius:12,backgroundColor:'#fff'},amountSelected:{borderColor:'#29734c',backgroundColor:'#eaf4e9'},amountText:{fontSize:17,fontWeight:'600',color:'#5a6d5d'},amountTextSelected:{color:'#236241'},button:{minHeight:56,paddingHorizontal:17,borderRadius:13,backgroundColor:'#216548',flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:10},buttonPressed:{opacity:.86,transform:[{scale:.99}]},buttonDisabled:{opacity:.55},buttonText:{fontSize:15,fontWeight:'700',color:'#fff'},success:{flexDirection:'row',alignItems:'center',gap:10,backgroundColor:'#e9f4e9',borderRadius:11,padding:13,marginBottom:14},successText:{flex:1,fontSize:13,lineHeight:19,color:'#356947'},error:{fontSize:13,lineHeight:20,color:'#a34f45',backgroundColor:'#fff0ec',padding:13,borderRadius:10,marginBottom:14},
});