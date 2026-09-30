import 'react-native-gesture-handler';
import { NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import AppNavigator from './src/navigation/AppNavigator';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import ErrorBoundary from './src/components/ErrorBoundary';
import { AuthProvider, useAuth } from './src/auth/AuthContext';
import AuthScreen from './src/screens/AuthScreen';
import { SafeAreaProvider } from 'react-native-safe-area-context';

function Content() {
  const auth = useAuth();
  if (!auth.unlocked) return <AuthScreen />;
  return (
    <NavigationContainer>
      <StatusBar style="dark" />
      <AppNavigator />
    </NavigationContainer>
  );
}
export default function App() { return <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><ErrorBoundary><AuthProvider><StatusBar style="dark" /><Content /></AuthProvider></ErrorBoundary></SafeAreaProvider></GestureHandlerRootView>; }
