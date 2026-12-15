import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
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
 * Full-screen CogniTara #ct-mark particle launch overlay matching motion.js `launch()`
 * and v5.css `.replay { animation: openHome 2s both }` (appmotion.md lines 101-106):
 * - Aims at the actual measured center of Home avatar or Gate art (fallback 50% width, 25% height).
 * - Opaque 0..1200ms, fades 1200..1780ms (580ms ease), removes at 2020ms.
 */
export function LaunchOverlay({ mode, onComplete }: LaunchOverlayProps) {
  const { colors, reduceMotion, width, height } = useTheme();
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
    // Matches v5.css @keyframes openHome { 0%,60%{opacity:1} 89%,100%{opacity:0} } over 2000ms
    opacity.value = withDelay(
      1200,
      withTiming(0, { duration: 580, easing: EASE_BROWSER })
    );
    const timer = setTimeout(() => {
      setVisible(false);
      onComplete?.();
    }, 2020);
    return () => clearTimeout(timer);
  }, [mode, reduceMotion, isQa, opacity, onComplete]);

  const overlayStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  if (!visible || mode === 'none' || reduceMotion || isQa) return null;

  // Use measured anchor center if available, else exact V11 fallback (50% width, 25% height)
  const measured = mode === 'home' ? anchors['dashAvatar'] : anchors['gateArt'];
  const targetX = measured ? measured.x + measured.width * 0.5 : width * 0.5;
  const targetY = measured ? measured.y + measured.height * 0.5 : height * 0.25;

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
