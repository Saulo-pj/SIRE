import { Platform } from 'react-native';
import * as ExpoSecureStore from 'expo-secure-store';

const browserStorage = () => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  return window.sessionStorage;
};

export async function getItemAsync(key) {
  const storage = browserStorage();
  return storage ? storage.getItem(key) : ExpoSecureStore.getItemAsync(key);
}

export async function setItemAsync(key, value) {
  const storage = browserStorage();
  if (storage) storage.setItem(key, value);
  else await ExpoSecureStore.setItemAsync(key, value);
}

export async function deleteItemAsync(key) {
  const storage = browserStorage();
  if (storage) storage.removeItem(key);
  else await ExpoSecureStore.deleteItemAsync(key);
}
