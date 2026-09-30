import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
export default function SireCard({ cardId, profileShort = 'Regular' }) {
  return <LinearGradient colors={['#174c36','#2b6747']} start={{x:0,y:0}} end={{x:1,y:1}} style={s.card}>
    <View style={s.ring} /><View style={[s.ring,{right:-40,bottom:-155,width:330,height:330}]} />
    <View style={s.row}><Text style={s.brand}>sire<Text style={{color:'#c6df9f'}}>.</Text></Text><Text style={s.pass}>CITY PASS</Text></View>
    <View style={s.middle}><View style={s.chip}><View style={s.chipLine} /><View style={[s.chipLine,{transform:[{rotate:'90deg'}]}]} /></View><Ionicons name="radio-outline" size={27} color="#a7c28e" /></View>
    <View style={s.row}><View><Text style={s.numberLabel}>MI TARJETA SIRE</Text><Text style={s.number}>••••   ••••   {cardId.slice(-4)}</Text></View><View style={s.profile}><Text style={s.profileText}>{profileShort}</Text></View></View>
    <View style={s.touch}><Text style={s.touchText}>Toca tu tarjeta para viajar</Text><Ionicons name="arrow-forward" size={14} color="#a6c58e" /></View>
  </LinearGradient>;
}
const s=StyleSheet.create({card:{borderRadius:23,padding:24,minHeight:221,overflow:'hidden'},ring:{position:'absolute',width:210,height:210,borderRadius:180,borderWidth:1,borderColor:'#ffffff12',right:-85,bottom:10},row:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},brand:{fontSize:30,fontWeight:'800',letterSpacing:-1.5,color:'#fff'},pass:{fontSize:8,fontWeight:'500',letterSpacing:2,color:'#b4cf9a'},middle:{flexDirection:'row',alignItems:'center',gap:12,marginVertical:19},chip:{width:32,height:25,borderRadius:6,borderWidth:1,borderColor:'#c5d8a74a',backgroundColor:'#c1d6a722',alignItems:'center',justifyContent:'center'},chipLine:{position:'absolute',height:1,width:22,backgroundColor:'#c9deb15a'},numberLabel:{color:'#9bb987',fontSize:7,letterSpacing:1.5,marginBottom:7},number:{color:'#e5eddc',fontSize:14,letterSpacing:1.1,fontWeight:'500'},profile:{backgroundColor:'#d9eeb116',borderWidth:1,borderColor:'#d1e8b21f',paddingHorizontal:10,paddingVertical:7,borderRadius:15},profileText:{color:'#c2dbab',fontSize:9},touch:{flexDirection:'row',justifyContent:'space-between',borderTopWidth:1,borderTopColor:'#ffffff10',paddingTop:12,marginTop:19},touchText:{color:'#a7c291',fontSize:9}});
