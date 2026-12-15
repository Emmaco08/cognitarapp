import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import { ParticleUniverse } from './ParticleUniverse';

export interface LaunchOverlayProps {
  /** 'intro' runs its own seamless #ct-mark -> Globe opening, so LaunchOverlay only runs for returning screens (school/login/home). */
  mode: 'none' | 'gate' | 'home';
  onComplete?: () => void;
}

/**
 * Full-screen CogniTara #ct-mark particle launch overlay matching motion.js `launch()`
 * and v5.css `.replay { animation: openHome 2s both }`.
 * Swirls particles from outer space into the Luminary C + Tara Star mark, then flies
 * them smoothly into the destination screen's GateArt badge or Home avatar.
 */
export function LaunchOverlay({ mode, onComplete }: LaunchOverlayProps) {
  const { colors, reduceMotion, width, height } = useTheme();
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
    // Matches v5.css @keyframes openHome { 0%,60%{opacity:1} 89%,100%{opacity:0} } over 2s
    opacity.value = withDelay(
      1200,
      withTiming(0, { duration: 580, easing: Easing.out(Easing.cubic) })
    );
    const timer = setTimeout(() => {
      setVisible(false);
      onComplete?.();
    }, 2050);
    return () => clearTimeout(timer);
  }, [mode, reduceMotion, isQa, opacity, onComplete]);

  const overlayStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  if (!visible || mode === 'none' || reduceMotion || isQa) return null;

  // Match experience.js / motion.js lines 81-89 anchor coordinates:
  // Home targets top-left .dash .avatar (~43, 94); School/Login targets centered .gateArt (~50%, 24%)
  const targetX = mode === 'home' ? 43 : width * 0.5;
  const targetY = mode === 'home' ? 88 : Math.max(150, height * 0.24);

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
