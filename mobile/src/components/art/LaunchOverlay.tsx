import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeContext';
import { useMotionNavStore } from '../../motion/navigationIntent';
import { EASE_BROWSER } from '../../motion/v11Motion';
import { ParticleUniverse } from './ParticleUniverse';

export interface LaunchOverlayProps {
  /** 'intro' runs its own seamless #ct-mark -> Globe opening, so LaunchOverlay only runs for returning screens (school/login/home). */
  mode: 'none' | 'gate' | 'home';
  onComplete?: () => void;
}

/**
 * Full-screen CogniTara #ct-mark particle launch overlay:
 * - Aims at the actual measured center of Home avatar or Gate art (with deterministic Frame-0 fallback).
 * - Opaque 0..1680ms, fades 1680..2400ms (720ms ease), safety unmount at 2650ms.
 */
export function LaunchOverlay({ mode, onComplete }: LaunchOverlayProps) {
  const { colors, reduceMotion, width, height, edge } = useTheme();
  const insets = useSafeAreaInsets();
  const anchors = useMotionNavStore((s) => s.anchors);
  const [visible, setVisible] = useState(mode !== 'none' && !reduceMotion);
  const opacity = useSharedValue(1);

  const isQa =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('qa') === '1';

  useEffect(() => {
    if (mode === 'none' || reduceMotion || isQa) {
      setVisible(false);
      onComplete?.();
      return;
    }
    setVisible(true);
    opacity.value = 1;
    opacity.value = withDelay(
      2480,
      withTiming(0, { duration: 960, easing: EASE_BROWSER })
    );
    const timer = setTimeout(() => {
      setVisible(false);
      onComplete?.();
    }, 3700);
    return () => clearTimeout(timer);
  }, [mode, reduceMotion, isQa, opacity, onComplete]);

  const overlayStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  if (!visible || mode === 'none' || reduceMotion || isQa) return null;

  // Use measured anchor center if available, else exact deterministic V11 fallback
  const measured = mode === 'home' ? anchors['dashAvatar'] : anchors['gateArt'];
  const targetX = measured
    ? measured.x + measured.width * 0.5
    : mode === 'home'
    ? edge + 21
    : width * 0.5;
  const targetY = measured
    ? measured.y + measured.height * 0.5
    : mode === 'home'
    ? insets.top + 33
    : height * 0.25;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: colors.paper, zIndex: 120 },
        overlayStyle,
      ]}
    >
      <ParticleUniverse
        chapter={0}
        replay
        opening
        width={width}
        height={height}
        targetX={targetX}
        targetY={targetY}
        onReplayDone={() => {
          setVisible(false);
          onComplete?.();
        }}
      />
    </Animated.View>
  );
}
