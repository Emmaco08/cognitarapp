import React, { useEffect } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text } from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { useUiStore } from '../../stores/uiStore';
import { EASE_CSS, V11_DURATIONS } from '../../motion/v11Motion';

/**
 * Exact V11 `#notice` toast (appmotion.md line 83, motion/styles.md line 10):
 * Rises from y +20 while fading in over 320ms CSS; hides after 2450ms (3400ms for exam notices).
 */
export const ToastNotice: React.FC = () => {
  const { colors, reduceMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const message = useUiStore((s) => s.toastMessage);
  const nonce = useUiStore((s) => s.toastNonce);
  const durationMs = useUiStore((s) => s.toastDurationMs);
  const clearToast = useUiStore((s) => s.clearToast);

  const progress = useSharedValue(0);

  // Android and web have a polite live region; VoiceOver needs an explicit announcement.
  useEffect(() => {
    if (message && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });
    }
  }, [message, nonce]);

  useEffect(() => {
    if (!message) return;
    if (reduceMotion) {
      progress.value = 1;
    } else {
      progress.value = 0;
      progress.value = withTiming(1, {
        duration: V11_DURATIONS.toastIn,
        easing: EASE_CSS,
      });
    }

    const activeNonce = nonce;
    const finishHide = () => {
      if (useUiStore.getState().toastNonce === activeNonce) {
        clearToast();
      }
    };

    const timer = setTimeout(() => {
      if (reduceMotion) {
        finishHide();
      } else {
        progress.value = withTiming(
          0,
          { duration: V11_DURATIONS.toastIn, easing: EASE_CSS },
          (done) => {
            if (done) runOnJS(finishHide)();
          }
        );
      }
    }, durationMs || V11_DURATIONS.toastDuration);

    return () => clearTimeout(timer);
  }, [message, nonce, durationMs, reduceMotion, progress, clearToast]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 20 }],
  }));

  if (!message) return null;

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={[
        styles.wrap,
        { bottom: 92 + insets.bottom },
        animStyle,
      ]}
    >
      <Animated.View style={[styles.pill, { backgroundColor: colors.ink }]}>
        <Text style={[styles.text, { color: colors.paper }]}>{message}</Text>
      </Animated.View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 20,
    right: 20,
    alignItems: 'center',
    zIndex: 60,
  },
  pill: {
    paddingHorizontal: 19,
    paddingVertical: 13,
    borderRadius: 18,
    maxWidth: '94%',
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  text: {
    fontFamily: fonts.bold,
    fontSize: 13,
    letterSpacing: -0.2,
    textAlign: 'center',
  },
});
