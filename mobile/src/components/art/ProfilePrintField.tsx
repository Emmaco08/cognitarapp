import React, { useEffect, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Defs, Ellipse, LinearGradient, Mask, Rect, Stop } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';

/**
 * Exact 1-to-1 port of campus.js `.printField` & student.css lines 162-164:
 * 26 concentric floating horizontal ellipses masked smoothly at left/right edges
 * behind the Student Profile avatar.
 */
export function ProfilePrintField({ height = 105 }: { height?: number }) {
  const { colors, reduceMotion, isAppActive } = useTheme();
  const sway = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion || !isAppActive) {
      sway.value = 0;
      return;
    }
    sway.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 4800, easing: Easing.inOut(Easing.sin) }),
        withTiming(-1, { duration: 4800, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
  }, [reduceMotion, isAppActive, sway]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${sway.value * 4.5}deg` }],
  }));

  const rings = useMemo(() => {
    return Array.from({ length: 26 }, (_, i) => {
      const inset = 5 + i * 1.5;
      const ry = Math.max(4, (height - inset * 2) * 0.5);
      const rx = 175;
      const angle = -20 + i * 1.6;
      return { key: i, rx, ry, angle };
    });
  }, [height]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.wrap, { height }, animStyle]}
    >
      <Svg
        width="100%"
        height="100%"
        viewBox={`0 0 350 ${height}`}
        preserveAspectRatio="none"
      >
        <Defs>
          <LinearGradient id="pfFade" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#000000" stopOpacity="0" />
            <Stop offset="0.28" stopColor="#ffffff" stopOpacity="1" />
            <Stop offset="0.72" stopColor="#ffffff" stopOpacity="1" />
            <Stop offset="1" stopColor="#000000" stopOpacity="0" />
          </LinearGradient>
          <Mask id="pfMask">
            <Rect x={0} y={0} width={350} height={height} fill="url(#pfFade)" />
          </Mask>
        </Defs>
        {rings.map((r) => (
          <Ellipse
            key={r.key}
            cx={175}
            cy={height * 0.5}
            rx={r.rx}
            ry={r.ry}
            rotation={r.angle}
            origin={`175, ${height * 0.5}`}
            fill="none"
            stroke={colors.ink}
            strokeOpacity={0.16}
            strokeWidth={0.95}
            mask="url(#pfMask)"
          />
        ))}
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: 8,
    left: 0,
    right: 0,
  },
});
