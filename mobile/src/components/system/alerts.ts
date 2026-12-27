import { Platform } from 'react-native';
import Storage from '@react-native-async-storage/async-storage';
import type { PortalUser } from '../../api/types';
import { identity } from './device';

const key = (u: PortalUser) => 'ct.alerts.' + identity(u);
const channel = 'school-updates';
const native = () =>
  require('expo-notifications') as typeof import('expo-notifications');
export async function wantsAlerts(user: PortalUser) {
  if (Platform.OS === 'web') return false;
  return (
    (await Storage.getItem(key(user))) === 'yes' &&
    (await native().getPermissionsAsync()).granted
  );
}
export async function configureAlerts(user: PortalUser, on: boolean) {
  if (Platform.OS === 'web') return false;
  const api = native();
  if (on) {
    if (Platform.OS === 'android')
      await api.setNotificationChannelAsync(channel, {
        name: 'School updates',
        importance: api.AndroidImportance.DEFAULT,
        lockscreenVisibility: api.AndroidNotificationVisibility.PRIVATE,
      });
    if (!(await api.requestPermissionsAsync()).granted) return false;
  }
  await Storage.setItem(key(user), on ? 'yes' : 'no');
  return true;
}
export async function notify(user: PortalUser) {
  if (!(await wantsAlerts(user))) return;
  const api = native();
  api.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
  await api.scheduleNotificationAsync({
    content: {
      title: 'CogniTara',
      body: 'You have a new school update. Open your notifications to review it.',
      data: { type: 'school-update' },
    },
    trigger: Platform.OS === 'android' ? { channelId: channel } : null,
  });
}
export function onAlertTap(open: () => void) {
  if (Platform.OS === 'web') return;
  const sub = native().addNotificationResponseReceivedListener((e) => {
    if (e.notification.request.content.data.type === 'school-update') open();
  });
  return () => sub.remove();
}
