import {
  staff,
  identity,
  setBiometrics,
  authenticate,
  enabled,
} from '../src/components/system/device';
import type { PortalUser } from '../src/api/types';
import * as biometrics from 'expo-local-authentication';
import * as secure from 'expo-secure-store';

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
  getItemAsync: jest.fn(async () => null),
}));
jest.mock('expo-local-authentication', () => ({
  SecurityLevel: { BIOMETRIC_STRONG: 3 },
  hasHardwareAsync: jest.fn(async () => true),
  isEnrolledAsync: jest.fn(async () => true),
  getEnrolledLevelAsync: jest.fn(async () => 3),
  authenticateAsync: jest.fn(),
}));
const user = {
  role: 'teacher',
  id: 1,
  username: 'test',
  school_code: 'CT-100',
} as PortalUser;
it('namespaces unlock preferences by school, user and role', () => {
  for (const patch of [
    { school_code: 'CT-200' },
    { username: 'other' },
    { role: 'admin' as const },
    { id: 2 },
  ]) {
    expect(identity({ ...user, ...patch })).not.toEqual(identity(user));
  }
  expect(staff({ ...user, role: 'student' })).toBe(false);
});
it('requires verification before storing opt-in and refuses a device PIN', async () => {
  expect(await enabled(user)).toBe(false);
  (biometrics.authenticateAsync as jest.Mock)
    .mockResolvedValueOnce({ success: false })
    .mockResolvedValueOnce({ success: true });
  expect(await setBiometrics(user, true)).toBe(false);
  expect(secure.setItemAsync).not.toHaveBeenCalled();
  expect(await setBiometrics(user, true)).toBe(true);
  expect(biometrics.authenticateAsync).toHaveBeenCalledWith(
    expect.objectContaining({
      disableDeviceFallback: true,
      biometricsSecurityLevel: 'strong',
    }),
  );
  expect(secure.setItemAsync).toHaveBeenCalledTimes(1);
  (biometrics.authenticateAsync as jest.Mock).mockRejectedValueOnce(
    new Error('cancelled'),
  );
  expect(await authenticate(user)).toBe(false);
});

it('requires an enrolled strong scanner for returning staff and excludes students', async () => {
  const read = secure.getItemAsync as jest.Mock;
  read.mockResolvedValue('yes');
  (biometrics.getEnrolledLevelAsync as jest.Mock).mockResolvedValueOnce(2);
  expect(await enabled(user)).toBe(false);
  expect(await enabled({ ...user, role: 'student' })).toBe(false);
  expect(await enabled({ ...user, role: 'admin' })).toBe(true);
  (biometrics.isEnrolledAsync as jest.Mock).mockResolvedValueOnce(false);
  expect(await enabled(user)).toBe(false);
});
it('prevents overlapping automatic prompts and releases the scanner after cancellation', async () => {
  let finish!: (result: { success: boolean }) => void;
  (biometrics.authenticateAsync as jest.Mock).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = authenticate(user);
  expect(await authenticate(user)).toBe(false);
  finish({ success: false });
  expect(await pending).toBe(false);
  (biometrics.authenticateAsync as jest.Mock).mockResolvedValueOnce({
    success: true,
  });
  expect(await authenticate(user)).toBe(true);
});
