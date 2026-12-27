import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import { useMotionNavStore } from '../../motion/navigationIntent';
import { markLaunchPresentation } from '../../motion/coldLaunch';
import { EASE_BROWSER, V11_DURATIONS } from '../../motion/v11Motion';
import { ParticleUniverse } from './ParticleUniverse';

export interface LaunchOverlayProps {
  /** 'intro' runs its own seamless #ct-mark -> Globe opening, so LaunchOverlay only runs for returning screens (school/login/home). */
  mode: 'none' | 'gate' | 'home';
  ready?: boolean;
  onComplete?: () => void;
}

/**
 * Full-screen CogniTara #ct-mark particle launch overlay:
 * - Aims at the actual measured center of Home avatar or Gate art (with deterministic Frame-0 fallback).
 * - Returning launch: fade from 1200 to 1780 ms, remove at 2020 ms.
 */
export function LaunchOverlay({ mode, ready = true, onComplete }: LaunchOverlayProps) {
  const { colors, reduceMotion, width, height } = useTheme();
  const anchors = useMotionNavStore((s) => s.anchors);
  const [visible, setVisible] = useState(mode !== 'none' && !reduceMotion);
  const opacity = useSharedValue(1);

  const isQa =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('qa') === '1';

  // AppShell can rerender as account data arrives. A new callback identity
  // must not restart the launch clock or double-fire its completion.
  const callback = useRef(onComplete);
  callback.current = onComplete;
  const started = useRef(0);
  const pending = useRef(false);
  const finish = useCallback(() => {
    if (!pending.current) return;
    pending.current = false;
    setVisible(false);
    callback.current?.();
  }, []);

  useEffect(() => {
    if (mode === 'none') return;
    pending.current = true;
    if (reduceMotion || isQa) {
      finish();
      return;
    }
    if (!started.current) {
      started.current = Date.now();
      markLaunchPresentation();
    }
    setVisible(true);
    opacity.value = 1;
    if (!ready) return;
    const hold = Math.max(100, V11_DURATIONS.launchHold - (Date.now() - started.current));
    opacity.value = withDelay(
      hold,
      withTiming(0, { duration: V11_DURATIONS.launchFade, easing: EASE_BROWSER })
    );
    const timer = setTimeout(finish, hold + V11_DURATIONS.launchFade + 45);
    return () => {
      pending.current = false;
      clearTimeout(timer);
      cancelAnimation(opacity);
    };
  }, [mode, ready, reduceMotion, isQa, opacity, finish]);

  const overlayStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  if (!visible || mode === 'none' || reduceMotion || isQa) return null;

  // Use measured anchor center if available, else exact deterministic V11 fallback
  const measured = mode === 'home' ? anchors['dashAvatar'] : anchors['gateArt'];
  const targetX = measured
    ? measured.x + measured.width * 0.5
    : width * 0.5;
  const targetY = measured
    ? measured.y + measured.height * 0.5
    : height * 0.25;

  return (
    <Animated.View
      testID="boot-particle-overlay"
      pointerEvents="box-only"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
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
        onReplayDone={finish}
      />
    </Animated.View>
  );
}
