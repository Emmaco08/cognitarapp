import { InboxEntry, newActivity } from './inbox';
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
  return user &&
    Object.prototype.hasOwnProperty.call(activityKeys, user.role) ? (
    <AccountNotifications
      key={JSON.stringify([user.school_code, user.role, user.username])}
      user={user}
    />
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
  const subscribe = useCallback(
    (notify: () => void) =>
      client.getQueryCache().subscribe((event) => {
        if (event.query.queryKey[0] === key[0]) notify();
      }),
    [client, key],
  );
  // Query state is referentially stable until a cache update. No extra observer or polling.
  const snapshot = () => client.getQueryState(key);
  useSyncExternalStore(subscribe, snapshot, snapshot);
  const { rows, signal, updatedAt } = workspaceActivity(client, user);

  const storageKey = 'ct.inbox.' + identity(user);
  const [history, setHistory] = React.useState<InboxEntry[]>([]);
  useEffect(() => onAlertTap(() => setOpen(true)), [setOpen]);
  useEffect(() => {
    if (!updatedAt) return;
    let active = true;
    const current = signal ?? 'clear';
    async function reconcile() {
      const seen = await Storage.getItem(storageKey).catch(() => null);
      if (!active) return;
      const changed = signal !== null && seen !== current;
      setUnread(changed && !open);
      if (open || !signal)
        await Storage.setItem(storageKey, current).catch(() => {});
      const last = await Storage.getItem(storageKey + '.last').catch(
        () => null,
      );
      const encoded = await Storage.getItem(storageKey + '.events').catch(
        () => null,
      );
      let previous: InboxEntry[] = [];
      try {
        const parsed = JSON.parse(encoded || '[]');
        if (Array.isArray(parsed))
          previous = parsed.filter(
            (e) =>
              e &&
              typeof e.title === 'string' &&
              Number.isFinite(e.time) &&
              rows.some((row) => row.path === e.path),
          );
      } catch {}
      if (!active) return;
      const incoming = newActivity(last, signal, updatedAt || Date.now());
      const next = [...incoming, ...previous].slice(0, 8);
      setHistory(next);
      if (!active || last === current) return;
      await Storage.multiSet([
        [storageKey + '.last', current],
        [storageKey + '.events', JSON.stringify(next)],
      ]).catch(() => {});
      if (active && incoming.length && !open)
        await notify(user).catch(() => {});
    }
    void reconcile();
    return () => {
      active = false;
    };
  }, [signal, open, storageKey, updatedAt, setUnread]);
  useEffect(
    () => () => {
      setOpen(false);
      setUnread(false);
    },
    [setOpen, setUnread],
  );

  return (
    <BottomSheet
      visible={open}
      title="Notifications"
      onClose={() => setOpen(false)}
    >
      <Text
        style={{
          color: colors.muted,
          fontFamily: fonts.medium,
          fontSize: 13,
          marginBottom: 6,
        }}
      >
        {updatedAt
          ? `Updated ${new Date(updatedAt).toLocaleString()}`
          : 'Check your school activity'}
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
      {!!history.length && (
        <>
          <Gap size={20} />
          <Text
            style={{ fontFamily: fonts.bold, fontSize: 17, color: colors.ink }}
          >
            Recent updates
          </Text>
          {history.map(({ title, path, time }, i) => (
            <Cell
              key={time + path}
              compact
              title={title}
              borderTop={i > 0}
              subtitle={new Date(time).toLocaleString()}
              onPress={() => {
                setOpen(false);
                router.push(path as any);
              }}
            />
          ))}
        </>
      )}
      <Gap size={12} />
      <PrimaryButton title="Done" icon="" onPress={() => setOpen(false)} />
    </BottomSheet>
  );
};
