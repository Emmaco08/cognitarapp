import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { useUiStore } from '../../stores/uiStore';
import { useSittingStore } from '../../stores/sittingStore';
import { PrimaryButton, StatusBadge } from '../ui';
import { SignalWave } from '../art/SignatureMotif';

export const OfflineGate: React.FC = () => {
  const { colors, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const isOffline = useUiStore((s) => s.isOffline);
  const isRestored = useUiStore((s) => s.isRestored);
  const setOffline = useUiStore((s) => s.setOffline);
  const finishConnectionRestore = useUiStore((s) => s.finishConnectionRestore);
  const activeAttemptId = useSittingStore((s) => s.attemptId);
  const syncNow = useSittingStore((s) => s.syncNow);
  const [statusLine, setStatusLine] = useState('Checking for a connection...');

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const offline = state.isConnected === false;
      setOffline(offline);
    });
    return () => unsubscribe();
  }, [setOffline]);

  useEffect(() => {
    if (!isRestored) return;
    if (activeAttemptId) {
      syncNow().catch(() => {});
    }
    const timer = setTimeout(() => {
      finishConnectionRestore();
    }, reduceMotion ? 450 : 1550);
    return () => clearTimeout(timer);
  }, [isRestored, activeAttemptId, syncNow, finishConnectionRestore, reduceMotion]);

  const handleRetry = async () => {
    const state = await NetInfo.fetch();
    if (state.isConnected === false) {
      setStatusLine('Still offline. Check Wi-Fi or mobile data.');
    } else {
      setOffline(false);
    }
  };

  if (!isOffline && !isRestored) return null;

  return (
    <Modal visible transparent={false} animationType="fade" statusBarTranslucent>
      <View
        style={[
          styles.root,
          {
            backgroundColor: colors.paper,
            paddingTop: Math.max(48, insets.top + 24),
            paddingBottom: Math.max(28, insets.bottom + 18),
          },
        ]}
      >
        <View style={styles.head}>
          <StatusBadge label={isRestored ? 'Online' : 'Offline'} />
          {!isRestored ? <Text style={[styles.micro, { color: colors.muted }]}>NETWORK</Text> : null}
        </View>

        <View style={styles.body}>
          <SignalWave restored={isRestored} />
          <Text style={[styles.title, { color: colors.ink }]}>
            {isRestored ? 'Back\n' : 'Connection\n'}
            <Text style={styles.accent}>{isRestored ? 'online.' : 'lost.'}</Text>
          </Text>
          <Text style={[styles.desc, { color: colors.muted }]}>
            {isRestored
              ? 'Connection restored. Returning to your screen...'
              : activeAttemptId
              ? 'Keep this screen open. Your exam timer is still running and pending answers are saved locally.'
              : "Your place is saved. We'll reconnect when your network returns."}
          </Text>
        </View>

        {!isRestored ? (
          <View style={styles.foot}>
            <PrimaryButton title="Try again" icon="refresh" onPress={handleRetry} />
            <Text style={[styles.statusNote, { color: colors.muted }]}>{statusLine}</Text>
          </View>
        ) : (
          <View style={{ height: 84 }} />
        )}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingHorizontal: 25,
    justifyContent: 'space-between',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  micro: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
    letterSpacing: 1.1,
  },
  body: {
    marginVertical: 'auto',
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 48,
    lineHeight: 50,
    letterSpacing: -2.8,
  },
  accent: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontWeight: '400',
    fontSize: 52,
    letterSpacing: -2.2,
  },
  desc: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 24,
    marginTop: 18,
    maxWidth: 320,
  },
  foot: {
    gap: 14,
  },
  statusNote: {
    fontFamily: fonts.medium,
    fontSize: 12,
    textAlign: 'center',
  },
});
