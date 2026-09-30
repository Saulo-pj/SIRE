import { Component } from 'react';
import { Pressable, Text, View } from 'react-native';
export default class ErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { console.error('[SIRE móvil]', error); }
  render() {
    if (!this.state.error) return this.props.children;
    return <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16 }}>
      <Text style={{ fontSize: 22, fontWeight: '700' }}>No se pudo mostrar esta pantalla</Text>
      <Text>{this.state.error.message}</Text>
      <Pressable onPress={() => this.setState({ error: null })}><Text style={{ color: '#16843a' }}>Volver a intentar</Text></Pressable>
    </View>;
  }
}
