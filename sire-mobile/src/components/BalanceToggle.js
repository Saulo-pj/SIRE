import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
export default function BalanceToggle({ balance }) {
  const [visible,setVisible]=useState(false);
  return <Pressable style={s.box} onPress={()=>setVisible(!visible)} accessibilityRole="button" accessibilityLabel={visible?'Ocultar saldo':'Mostrar saldo'}><View><Text style={s.label}>Saldo disponible</Text><Text style={s.value}><Text style={s.currency}>S/ </Text>{visible?balance.toFixed(2):'••••'}</Text></View><View style={s.icon}><Ionicons name={visible?'eye-off-outline':'eye-outline'} size={20} color="#93a381" /></View></Pressable>;
}
const s=StyleSheet.create({box:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',paddingHorizontal:4,paddingTop:23},label:{fontSize:11,color:'#a0ae93',marginBottom:6},value:{fontSize:32,fontWeight:'500',letterSpacing:-1,color:'#3b5d32'},currency:{fontSize:17,fontWeight:'400',color:'#8ea47e'},icon:{width:35,height:35,backgroundColor:'#eaf0e1',borderRadius:12,alignItems:'center',justifyContent:'center'}});
