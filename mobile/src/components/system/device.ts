import { Platform } from 'react-native';
import * as Local from 'expo-local-authentication';
import * as Secure from 'expo-secure-store';
import type { PortalUser } from '../../api/types';

export const staff = (u: PortalUser | null) =>
  u?.role === 'teacher' || u?.role === 'admin';
export const identity = (u: PortalUser) =>
  [u.school_code.toLowerCase(), u.role, String(u.id), u.username.toLowerCase()]
    .map((v) => Array.from(v, (c) => c.codePointAt(0)!.toString(16)).join('-'))
    .join('.');
const key = (u: PortalUser) => 'unlock.v1.' + identity(u);
export async function hasBiometrics() {
  if (Platform.OS === 'web') return false;
  try {
    return (
      (await Local.hasHardwareAsync()) &&
      (await Local.isEnrolledAsync()) &&
      (Platform.OS !== 'android' ||
        (await Local.getEnrolledLevelAsync()) >=
          Local.SecurityLevel.BIOMETRIC_STRONG)
    );
  } catch {
    return false;
  }
}
export async function enabled(u: PortalUser) {
  return (
    staff(u) &&
    (await hasBiometrics()) &&
    (await Secure.getItemAsync(key(u)).catch(() => null)) === 'yes'
  );
}
let authenticating = false;
export async function authenticate(u: PortalUser) {
  if (authenticating || !staff(u)) return false;
  authenticating = true;
  try {
    const result = await Local.authenticateAsync({
      promptMessage: 'Unlock CogniTara',
      cancelLabel: 'Cancel',
      disableDeviceFallback: true,
      biometricsSecurityLevel: 'strong',
      fallbackLabel: '',
    });
    return result.success;
  } catch {
    return false;
  } finally {
    authenticating = false;
  }
}
export async function setBiometrics(u: PortalUser, on: boolean) {
  if (!staff(u)) return false;
  if (!on) await Secure.deleteItemAsync(key(u));
  else {
    if (!(await hasBiometrics()) || !(await authenticate(u))) return false;
    await Secure.setItemAsync(key(u), 'yes', {
      keychainAccessible: Secure.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  }
  return true;
}

export async function biometricLabel() {
  try {
    const methods = await Local.supportedAuthenticationTypesAsync();
    if (methods.includes(Local.AuthenticationType.FINGERPRINT))
      return 'fingerprint unlock';
    if (methods.includes(Local.AuthenticationType.FACIAL_RECOGNITION))
      return Platform.OS === 'ios' ? 'Face ID' : 'face unlock';
  } catch {}
  return 'biometrics';
}
