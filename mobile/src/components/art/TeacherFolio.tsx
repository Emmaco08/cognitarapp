import React, { useEffect } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';

export interface TeacherFolioProps {
  width?: number;
  paused?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Exact 1-to-1 port of faculty.js `folio()` & faculty.css lines 23-29:
 * Three layered monochrome exam sheets fanning open and drifting gently in 3D perspective.
 */
function FolioLeaf({
  index,
  spread,
  width,
  height,
}: {
  index: number;
  spread: Animated.SharedValue<number>;
  width: number;
  height: number;
}) {
  const targetDeg = -16 + index * 17; // -16deg, +1deg, +18deg
  const bg = index === 2 ? '#ffffff' : index === 1 ? '#efefef' : '#e0e0e0';

  const animStyle = useAnimatedStyle(() => {
    const p = spread.value; // 0 = stacked, 1 = fanned
    const deg = 1 + (targetDeg - 1) * p;
    const pivotY = height * 0.41; // transform-origin: 50% 91%
    return {
      transform: [
        { translateY: pivotY },
        { rotate: `${deg}deg` },
        { translateY: -pivotY },
      ],
    };
  });

  const padV = Math.round(height * 0.17);
  const padH = Math.round(width * 0.12);
  const barH = Math.max(4, Math.round(height * 0.06));
  const lineH = Math.max(3, Math.round(height * 0.04));
  const lineGap = Math.max(7, Math.round(height * 0.11));

  return (
    <Animated.View
      style={[
        styles.leaf,
        {
          width,
          height,
          borderRadius: Math.round(width * 0.085),
          backgroundColor: bg,
          paddingVertical: padV,
          paddingHorizontal: padH,
        },
        animStyle,
      ]}
    >
      {/* Paper header bar (.leaf > div) */}
      <View
        style={{
          height: barH,
          width: '52%',
          backgroundColor: '#1c1c1c',
          borderRadius: 15,
          marginBottom: Math.round(height * 0.15),
        }}
      />
      {/* Four lined question rows (.leaf i) */}
      {[0, 1, 2, 3].map((row) => (
        <View
          key={row}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            width: row === 3 ? '75%' : '100%',
            marginTop: row === 0 ? 0 : lineGap,
          }}
        >
          <View
            style={{
              width: Math.max(4, Math.round(width * 0.07)),
              height: lineH,
              borderRadius: 10,
              backgroundColor: '#333333',
              marginRight: Math.max(4, Math.round(width * 0.08)),
            }}
          />
          <View
            style={{
              flex: 1,
              height: lineH,
              borderRadius: 10,
              backgroundColor: '#999999',
            }}
          />
        </View>
      ))}
    </Animated.View>
  );
}

export function TeacherFolio({
  width = 104,
  paused = false,
  style,
}: TeacherFolioProps) {
  const { reduceMotion, isAppActive } = useTheme();
  const height = Math.round(width / 0.78);
  const spread = useSharedValue(1);
  const drift = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion || paused || !isAppActive) {
      spread.value = 1;
      drift.value = 0;
      return;
    }
    const ease = Easing.bezier(0.2, 0.85, 0.23, 1);
    spread.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1320, easing: ease }),
        withTiming(1, { duration: 2280 }),
        withTiming(0, { duration: 1500, easing: ease }),
        withTiming(0, { duration: 900 })
      ),
      -1,
      false
    );
    drift.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 3000, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 3000, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
  }, [reduceMotion, paused, isAppActive, spread, drift]);

  const containerAnim = useAnimatedStyle(() => ({
    transform: [
      { translateY: -5 * drift.value },
      { rotate: `${-7 - 3 * drift.value}deg` },
    ],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[{ width, height, position: 'relative' }, containerAnim, style]}
    >
      {[0, 1, 2].map((k) => (
        <FolioLeaf
          key={k}
          index={k}
          spread={spread}
          width={width}
          height={height}
        />
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  leaf: {
    position: 'absolute',
    top: 0,
    left: 0,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
});
