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

  // A background refetch of the same counts must not relight a dismissed badge.
  useEffect(() => { setUnread(signal !== null); }, [setUnread, signal]);
  useEffect(() => () => {
    setOpen(false);
    setUnread(false);
  }, [setOpen, setUnread]);

  return (
    <BottomSheet visible={open} title="Notifications" onClose={() => setOpen(false)}>
      <Text style={{ color: colors.muted, fontFamily: fonts.medium, fontSize: 13, marginBottom: 6 }}>
        {updatedAt ? `Dashboard snapshot · ${new Date(updatedAt).toLocaleString()}` : 'Quick links'}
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
      <PrimaryButton title="Close" icon="" onPress={() => setOpen(false)} />
    </BottomSheet>
  );
};
