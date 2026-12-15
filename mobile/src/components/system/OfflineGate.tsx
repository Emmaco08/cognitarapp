import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import NetInfo from '@react-native-community/netinfo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { useUiStore } from '../../stores/uiStore';
import { useSittingStore } from '../../stores/sittingStore';
import { useTourStore } from '../../stores/tourStore';
import { EASE_CSS } from '../../motion/v11Motion';
import { PrimaryButton, StatusBadge } from '../ui';
import { SignalWave } from '../art/SignatureMotif';

/**
 * Exact V11 `#connection` offline/reconnect gate (`appmotion.md` line 175, `motion/styles.md` lines 62-69):
 * - Ends open tour on foreground connection loss while preserving underlying screen & modal state.
 * - Enters with `resume-net` (y +20 -> 0, opacity 0 -> 1 over 490ms CSS).
 * - On recovery: mirrored ends slide inward 32px (660ms), joined check pops after 300ms (370ms),
 *   headline & body enter with `resume-net` (y +20 -> 0, opacity 0 -> 1 over 550ms CSS),
 *   overlay exits at 1340ms (y 0 -> -25, opacity 1 -> 0 over 420ms CSS), unmounts at 1750ms (450ms reduced).
 */
export const OfflineGate: React.FC = () => {
  const { colors, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const isOffline = useUiStore((s) => s.isOffline);
  const isRestored = useUiStore((s) => s.isRestored);
  const setOffline = useUiStore((s) => s.setOffline);
  const finishConnectionRestore = useUiStore((s) => s.finishConnectionRestore);
  const activeAttemptId = useSittingStore((s) => s.attemptId);
  const syncNow = useSittingStore((s) => s.syncNow);
  const tourActive = useTourStore((s) => s.active);
  const endTour = useTourStore((s) => s.endTour);
  const [statusLine, setStatusLine] = useState('Checking for a connection...');

  const gateY = useSharedValue(20);
  const gateOp = useSharedValue(0);
  const textY = useSharedValue(20);
  const textOp = useSharedValue(0);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state) => {
      const offline = state.isConnected === false;
      setOffline(offline);
    });
    return () => unsubscribe();
  }, [setOffline]);

  // End an open tour on lost connection per appmotion.md line 175
  useEffect(() => {
    if (isOffline && tourActive) {
      endTour(false).catch(() => {});
    }
  }, [isOffline, tourActive, endTour]);

  // Entry animation (`resume-net` 490ms CSS)
  useEffect(() => {
    if (!isOffline && !isRestored) return;
    if (reduceMotion) {
      gateY.value = 0;
      gateOp.value = 1;
      textY.value = 0;
      textOp.value = 1;
      return;
    }
    if (isOffline && !isRestored) {
      gateY.value = 20;
      gateOp.value = 0;
      gateY.value = withTiming(0, { duration: 490, easing: EASE_CSS });
      gateOp.value = withTiming(1, { duration: 490, easing: EASE_CSS });

      textY.value = 15;
      textOp.value = 0;
      textY.value = withTiming(0, { duration: 600, easing: EASE_CSS });
      textOp.value = withTiming(1, { duration: 600, easing: EASE_CSS });
    }
  }, [isOffline, isRestored, reduceMotion, gateY, gateOp, textY, textOp]);

  // Recovery text `resume-net` (550ms) + `exit-net` at 1340ms (420ms) + unmount at 1750ms
  useEffect(() => {
    if (!isRestored) return;
    if (activeAttemptId) {
      syncNow().catch(() => {});
    }
    if (!reduceMotion) {
      textY.value = 20;
      textOp.value = 0;
      textY.value = withTiming(0, { duration: 550, easing: EASE_CSS });
      textOp.value = withTiming(1, { duration: 550, easing: EASE_CSS });

      gateY.value = withDelay(
        1340,
        withTiming(-25, { duration: 420, easing: EASE_CSS })
      );
      gateOp.value = withDelay(
        1340,
        withTiming(0, { duration: 420, easing: EASE_CSS })
      );
    }
    const timer = setTimeout(() => {
      finishConnectionRestore();
    }, reduceMotion ? 450 : 1750);
    return () => clearTimeout(timer);
  }, [
    isRestored,
    activeAttemptId,
    syncNow,
    finishConnectionRestore,
    reduceMotion,
    gateY,
    gateOp,
    textY,
    textOp,
  ]);

  const handleRetry = async () => {
    const state = await NetInfo.fetch();
    if (state.isConnected === false) {
      setStatusLine('Still offline. Check Wi-Fi or mobile data.');
    } else {
      setOffline(false);
    }
  };

  const gateAnimStyle = useAnimatedStyle(() => ({
    opacity: gateOp.value,
    transform: [{ translateY: gateY.value }],
  }));

  const textAnimStyle = useAnimatedStyle(() => ({
    opacity: textOp.value,
    transform: [{ translateY: textY.value }],
  }));

  if (!isOffline && !isRestored) return null;

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent>
      <Animated.View
        style={[
          styles.root,
          {
            backgroundColor: colors.paper,
            paddingTop: Math.max(48, insets.top + 24),
            paddingBottom: Math.max(28, insets.bottom + 18),
          },
          gateAnimStyle,
        ]}
      >
        <View style={styles.head}>
          <StatusBadge label={isRestored ? 'Online' : 'Offline'} />
          {!isRestored ? <Text style={[styles.micro, { color: colors.muted }]}>NETWORK</Text> : null}
        </View>

        <View style={styles.body}>
          <SignalWave restored={isRestored} />
          <Animated.View style={textAnimStyle}>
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
          </Animated.View>
        </View>

        {!isRestored ? (
          <View style={styles.foot}>
            <PrimaryButton title="Try again" icon="refresh" onPress={handleRetry} />
            <Text style={[styles.statusNote, { color: colors.muted }]}>{statusLine}</Text>
          </View>
        ) : (
          <View style={{ height: 84 }} />
        )}
      </Animated.View>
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
