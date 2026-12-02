import { useEffect, useState } from 'react';
import { AppState, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { sessionRequest } from '../services/session';
export default function TrackingScreen({navigation}) {
  const [vehicles,setVehicles]=useState([]),[error,setError]=useState(''),[at,setAt]=useState(null),[direction,setDirection]=useState('A');
  useEffect(()=>{
    let stopped=false,timer;
    async function poll(){
      try{if(AppState.currentState==='active'){const result=await sessionRequest(`/fleet/tigrillo?direction=${direction}`);if(!stopped){setVehicles(result.vehicles);setAt(result.fetchedAt);setError('');}}}
      catch(e){if(!stopped)setError(e.message);}
      finally{if(!stopped)timer=setTimeout(poll,5000);}
    }
    setVehicles([]);setAt(null);void poll();return()=>{stopped=true;clearTimeout(timer);};
  },[direction]);
  return <SafeAreaView style={s.root}><View style={s.header}><Pressable style={s.back} onPress={()=>navigation.goBack()} accessibilityLabel="Volver"><Ionicons name="arrow-back" size={26} color="#12392E" /></Pressable><Text style={s.title}>Tu bus, en vivo</Text></View>
    <ScrollView contentContainerStyle={s.body}>
      <View style={s.hero}><Text style={s.kicker}>RUTA 1287</Text><Text style={s.heroTitle}>El Tigrillo</Text><Text style={s.heroText}>{vehicles.length} buses con ubicacion disponible</Text></View>
      <View style={s.row}>{['A','B'].map(d=><Pressable accessibilityRole="button" accessibilityState={{selected:direction===d}} key={d} onPress={()=>setDirection(d)} style={[s.tab,direction===d&&s.selected]}><Text style={[s.tabText,direction===d&&{color:'#FFF'}]}>Sentido {d}</Text></Pressable>)}</View>
      <Text style={s.meta}>Ultima consulta: {at?new Date(at).toLocaleTimeString():'pendiente'}</Text>
      {error?<Text accessibilityRole="alert" style={s.error}>{error}</Text>:null}
      {vehicles.map(bus=><View key={bus.id} style={s.card}><View style={s.row}><View style={s.busIcon}><Ionicons name="bus" size={28} color="#176547" /></View><View style={{flex:1}}><Text style={s.busId}>{bus.id}</Text><Text style={s.meta}>{bus.status} / {bus.speedKmh ?? 0} km/h</Text></View></View>
        <Text style={s.label}>PROXIMO PARADERO</Text><Text style={s.stop}>{bus.nextStop?.name || 'Sin informacion'}</Text>
        <View style={s.row}><Text style={s.eta}>{bus.etaSeconds==null?'ETA no disponible':`${Math.ceil(bus.etaSeconds/60)} min`}</Text><Text style={s.meta}>Trafico: {bus.traffic?.level || 'sin datos'}</Text></View>
        <Text style={s.meta}>{bus.latitude.toFixed(5)}, {bus.longitude.toFixed(5)}</Text>
        <Pressable style={s.button} accessibilityRole="button" onPress={()=>Linking.openURL(`geo:${bus.latitude},${bus.longitude}?q=${bus.latitude},${bus.longitude}`).catch(()=>setError('No hay una aplicacion de mapas instalada.'))}><Ionicons name="location" size={22} color="#FFF" /><Text style={s.buttonText}>Abrir ubicacion en mapas</Text></Pressable>
      </View>)}
      {!vehicles.length&&!error&&<Text style={s.meta}>Consultando buses del simulador...</Text>}
    </ScrollView></SafeAreaView>;
}
const s=StyleSheet.create({root:{flex:1,backgroundColor:'#F3F6F4'},header:{flexDirection:'row',gap:14,alignItems:'center',padding:18},back:{height:52,width:52,borderRadius:18,backgroundColor:'#FFF',alignItems:'center',justifyContent:'center'},title:{fontSize:25,fontWeight:'800',color:'#12392E'},body:{padding:22,paddingBottom:50},hero:{backgroundColor:'#12392E',padding:26,borderRadius:26,marginBottom:20},kicker:{color:'#C7F8AA',fontSize:12,fontWeight:'800',letterSpacing:2},heroTitle:{fontSize:34,color:'#FFF',fontWeight:'800',marginTop:10},heroText:{color:'#E2F1E9',fontSize:15,marginTop:10},row:{flexDirection:'row',gap:12,alignItems:'center',justifyContent:'space-between'},tab:{flex:1,padding:18,backgroundColor:'#FFF',borderRadius:16,alignItems:'center'},selected:{backgroundColor:'#176547'},tabText:{fontSize:16,fontWeight:'800',color:'#12392E'},meta:{fontSize:13,color:'#496156',marginVertical:8},card:{backgroundColor:'#FFF',padding:22,borderRadius:24,marginTop:18,elevation:4,shadowColor:'#12392E',shadowOpacity:.08,shadowRadius:12,shadowOffset:{width:0,height:5}},busIcon:{width:56,height:56,backgroundColor:'#E4F1E7',borderRadius:18,alignItems:'center',justifyContent:'center'},busId:{fontSize:17,fontWeight:'800',color:'#12392E'},label:{fontSize:11,fontWeight:'800',color:'#496156',letterSpacing:1,marginTop:22},stop:{fontSize:23,fontWeight:'800',color:'#12392E',marginTop:8},eta:{fontSize:24,fontWeight:'800',color:'#176547'},button:{minHeight:56,borderRadius:16,backgroundColor:'#176547',flexDirection:'row',gap:8,alignItems:'center',justifyContent:'center',marginTop:14},buttonText:{color:'#FFF',fontSize:15,fontWeight:'800'},error:{backgroundColor:'#FFE8E5',color:'#8F2419',padding:16,borderRadius:16}});
