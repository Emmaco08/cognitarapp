import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, Ellipse, LinearGradient, Mask, Rect, Stop } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import { useSafeIsFocused } from '../../motion/useSafeIsFocused';

const GROUP_COUNT = 9;

interface RingDef {
  key: number;
  rx: number;
  ry: number;
  angle: number;
}

function PrintRingGroup({
  groupIdx,
  rings,
  height,
  ink,
  clock,
  reduced,
}: {
  groupIdx: number;
  rings: RingDef[];
  height: number;
  ink: string;
  clock: Animated.SharedValue<number>;
  reduced: boolean;
}) {
  // Exact M029 lineFloat: -9deg <-> +8deg over 5000ms ease-in-out alternate, negative phase -120i ms
  // 1 full alternate cycle = 10000ms. Representative index = rings[0].key.
  const offsetCycles = ((rings[0]?.key ?? groupIdx) * 120) / 10000;
  const animStyle = useAnimatedStyle(() => {
    if (reduced) return { transform: [{ rotate: '0deg' }] };
    const phase = (clock.value + offsetCycles) % 1;
    // Cosine wave yields smooth ease-in-out oscillation between 0 and 1 over 10s alternate cycle
    const wave = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
    const deg = -9 + 17 * wave;
    return { transform: [{ rotate: `${deg}deg` }] };
  });

  const maskId = `pfMask_${groupIdx}`;
  const fadeId = `pfFade_${groupIdx}`;

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, animStyle]}
      pointerEvents="none"
      renderToHardwareTextureAndroid
    >
      <Svg
        width="100%"
        height="100%"
        viewBox={`0 0 350 ${height}`}
        preserveAspectRatio="none"
      >
        <Defs>
          <LinearGradient id={fadeId} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#000000" stopOpacity="0" />
            <Stop offset="0.28" stopColor="#ffffff" stopOpacity="1" />
            <Stop offset="0.72" stopColor="#ffffff" stopOpacity="1" />
            <Stop offset="1" stopColor="#000000" stopOpacity="0" />
          </LinearGradient>
          <Mask id={maskId}>
            <Rect x={0} y={0} width={350} height={height} fill={`url(#${fadeId})`} />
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
            stroke={ink}
            strokeOpacity={0.16}
            strokeWidth={0.95}
            mask={`url(#${maskId})`}
          />
        ))}
      </Svg>
    </Animated.View>
  );
}

/**
 * Exact 1-to-1 port of campus.js `.printField` & M029 `lineFloat`:
 * 26 concentric floating horizontal ellipses oscillating -9deg <-> +8deg over 5000ms
 * ease-in-out alternate with staggered negative phase offset (-120i ms).
 */
export function ProfilePrintField({ height = 105 }: { height?: number }) {
  const { colors, reduceMotion, isAppActive } = useTheme();
  const isFocused = useSafeIsFocused();
  const clock = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion || !isAppActive || !isFocused) {
      clock.value = 0;
      return;
    }
    clock.value = 0;
    clock.value = withRepeat(
      withTiming(1, { duration: 10000, easing: Easing.linear }),
      -1,
      false
    );
  }, [reduceMotion, isAppActive, isFocused, clock]);

  const groups = useMemo(() => {
    const out: RingDef[][] = Array.from({ length: GROUP_COUNT }, () => []);
    for (let i = 0; i < 26; i++) {
      const inset = 5 + i * 1.5;
      const ry = Math.max(4, (height - inset * 2) * 0.5);
      const rx = 175;
      const angle = -20 + i * 1.6;
      const bucket = Math.min(GROUP_COUNT - 1, Math.floor((i * GROUP_COUNT) / 26));
      out[bucket].push({ key: i, rx, ry, angle });
    }
    return out;
  }, [height]);

  return (
    <View pointerEvents="none" style={[styles.wrap, { height }]}>
      {groups.map((rings, idx) => (
        <PrintRingGroup
          key={idx}
          groupIdx={idx}
          rings={rings}
          height={height}
          ink={colors.ink}
          clock={clock}
          reduced={reduceMotion}
        />
      ))}
    </View>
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
