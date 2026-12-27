import Storage from '@react-native-async-storage/async-storage';
import { notify, onAlertTap } from './alerts';
import { identity } from './device';
import React, { useCallback, useEffect, useSyncExternalStore } from 'react';
import { Text } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import type { PortalUser } from '../../api/types';
import { useAuthStore } from '../../stores/authStore';
import { useUiStore } from '../../stores/uiStore';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { BottomSheet, Cell, Gap, PrimaryButton } from '../ui';
import { activityKeys, workspaceActivity } from './workspaceActivity';

export const NotificationSheet: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  return user && Object.prototype.hasOwnProperty.call(activityKeys, user.role) ? (
    <AccountNotifications key={JSON.stringify([user.school_code, user.role, user.username])} user={user} />
  ) : null;
};

const AccountNotifications: React.FC<{ user: PortalUser }> = ({ user }) => {
  const router = useRouter();
  const { colors } = useTheme();
  const open = useUiStore((s) => s.notificationsOpen);
  const setOpen = useUiStore((s) => s.setNotificationsOpen);
  const setUnread = useUiStore((s) => s.setUnreadAlerts);
  const client = useQueryClient();
  const key = activityKeys[user.role];
  const subscribe = useCallback((notify: () => void) =>
    client.getQueryCache().subscribe((event) => {
      if (event.query.queryKey[0] === key[0]) notify();
    }), [client, key]);
  // Query state is referentially stable until a cache update. No extra observer or polling.
  const snapshot = () => client.getQueryState(key);
  useSyncExternalStore(subscribe, snapshot, snapshot);
  const { rows, signal, updatedAt } = workspaceActivity(client, user);

  const storageKey = 'ct.inbox.' + identity(user);
  useEffect(()=>onAlertTap(()=>setOpen(true)),[setOpen]);
  useEffect(()=>{
    if(!updatedAt)return;
    let active=true;
    const current=signal??'clear';
    async function reconcile(){
      const seen=await Storage.getItem(storageKey).catch(()=>null);
      if(!active)return;
      const changed=signal!==null && seen!==current;
      setUnread(changed && !open);
      if(open || !signal)await Storage.setItem(storageKey,current).catch(()=>{});
      const last=await Storage.getItem(storageKey+'.last').catch(()=>null);
      if(!active || last===current)return;
      await Storage.setItem(storageKey+'.last',current).catch(()=>{});
      if(active && changed && !open && last!==null)await notify(user).catch(()=>{});
    }
    void reconcile();
    return ()=>{active=false;};
  },[signal,open,storageKey,updatedAt,setUnread]);
  useEffect(() => () => {
    setOpen(false);
    setUnread(false);
  }, [setOpen, setUnread]);

  return (
    <BottomSheet visible={open} title="Notifications" onClose={() => setOpen(false)}>
      <Text style={{ color: colors.muted, fontFamily: fonts.medium, fontSize: 13, marginBottom: 6 }}>
        {updatedAt ? `Updated ${new Date(updatedAt).toLocaleString()}` : 'Check your school activity'}
      </Text>
      {rows.map(({ path, ...cell }, index) => (
        <Cell
          key={path}
          {...cell}
          borderTop={index > 0}
          onPress={() => {
            setOpen(false);
            router.push(path);
          }}
        />
      ))}
      <Gap size={12} />
      <PrimaryButton title="Done" icon="" onPress={() => setOpen(false)} />
    </BottomSheet>
  );
};
