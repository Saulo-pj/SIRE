import {StyleSheet, Text, View} from 'react-native';

export default function LanStatus({online, origin}) {
  const color = online === true ? '#087847' : online === false ? '#9c392b' : '#86631d';
  const message = online === true ? 'Conectado a SiRE' : online === false ? 'Sin conexión con SiRE' : 'Comprobando conexión…';
  return <View style={styles.row} accessibilityLiveRegion="polite">
    <View style={[styles.dot, {backgroundColor:color}]} />
    <Text style={[styles.label, {color}]}>{message} · {new URL(origin).host}</Text>
  </View>;
}

const styles = StyleSheet.create({
  row:{flexDirection:'row', alignItems:'center', gap:7, paddingVertical:8},
  dot:{width:8, height:8, borderRadius:4},
  label:{fontSize:12, fontWeight:'600', flexShrink:1},
});
