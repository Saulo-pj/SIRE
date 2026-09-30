import Constants from 'expo-constants';
// EXPO_PUBLIC_API_URL lets Expo Go target Railway without changing app.json.
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || Constants.expoConfig?.extra?.apiUrl || 'http://192.168.18.115:5000').replace(/\/$/, '');
// La tarjeta se determina por la cuenta autenticada en el servidor.
