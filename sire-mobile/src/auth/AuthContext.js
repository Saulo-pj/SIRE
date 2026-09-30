import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { sessionRequest, setAccessToken, onSessionExpired } from '../services/session';
const AuthContext = createContext(null), KEY = 'sire.trusted-device.v1';
export const useAuth = () => useContext(AuthContext);
export function AuthProvider({ children }) {
  const [ready, setReady] = useState(false), [record, setRecord] = useState(null), [unlocked, setUnlocked] = useState(false), [storageError, setStorageError] = useState('');
  const expiry = useRef(null);
  const lock = useCallback(() => { sessionRequest('/auth/lock', {}).catch(() => {}); setAccessToken(null); setUnlocked(false); clearTimeout(expiry.current); }, []);
  useEffect(() => {
    let active = true;
    SecureStore.getItemAsync(KEY).then(raw => { if (active && raw) { const parsed = JSON.parse(raw); if (parsed?.deviceToken && parsed?.user) setRecord(parsed); } }).catch(() => { if (active) setStorageError('No se pudo recuperar el dispositivo guardado. Inicia sesión nuevamente.'); }).finally(() => { if (active) setReady(true); });
    onSessionExpired(lock);
    const subscription = AppState.addEventListener('change', state => { if (state !== 'active') lock(); });
    return () => { active = false; subscription.remove(); clearTimeout(expiry.current); onSessionExpired(() => {}); };
  }, [lock]);
  async function accept(result, deviceToken) {
    const next = { deviceToken, user: result.user };
    await SecureStore.setItemAsync(KEY, JSON.stringify(next), { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
    setRecord(next); setAccessToken(result.accessToken); setStorageError('');
    if (AppState.currentState !== 'active') { lock(); return; }
    setUnlocked(true); clearTimeout(expiry.current); expiry.current = setTimeout(lock, result.expiresIn * 1000);
  }
  const login = (email, password) => sessionRequest('/auth/login', { email, password, client: 'mobile' });
  const register = (name, email, password) => sessionRequest('/auth/register', { name, email, password, client: 'mobile' });
  async function setup(enrollmentToken, pin) { const result = await sessionRequest('/auth/setup-pin', { enrollmentToken, pin }); await accept(result, result.deviceToken); }
  async function unlock(pin) { const result = await sessionRequest('/auth/unlock', { deviceToken: record.deviceToken, pin, client: 'mobile' }); await accept(result, record.deviceToken); }
  async function logout() {
    lock();
    await SecureStore.deleteItemAsync(KEY); setRecord(null); setStorageError('');
    if (record) sessionRequest('/auth/logout', { deviceToken: record.deviceToken }).catch(() => {});
  }
  return <AuthContext.Provider value={{ ready, record, user: record?.user, unlocked, storageError, login, register, setup, unlock, lock, logout }}>{children}</AuthContext.Provider>;
}
