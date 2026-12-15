import React, { useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../theme/ThemeContext';
import { EASE_JS, sampleOffsets, useV11PressScale } from '../../motion/v11Motion';

export interface PowerDialProps {
  powered: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
}

/**
 * Exact 1-to-1 port of principal.js `adminAccess()` `.powerFace` & M064 `adDial`:
 * - 59 radial ticks animate in on mount (`580ms CSS`, staggered `10i ms`, dash `1 18` op `.06` -> full).
 * - Power button bounces `.78 -> 1.09 @ .62 -> 1` over `480ms JS` ONLY when `powered` toggles.
 */
export function PowerDial({
  powered,
  onPress,
  accessibilityLabel = 'Toggle online exam server',
}: PowerDialProps) {
  const { colors, reduceMotion } = useTheme();
  const prevPoweredRef = useRef<boolean>(powered);
  const toggleProg = useSharedValue(1);
  const dialReveal = useSharedValue(reduceMotion ? 1 : 0);
  const { animStyle: pressAnim, onPressIn, onPressOut } = useV11PressScale(false);

  // Smooth UI-thread dial reveal (zero JS setState re-renders of 59 SVG paths)
  useEffect(() => {
    if (reduceMotion) {
      dialReveal.value = 1;
      return;
    }
    dialReveal.value = 0;
    dialReveal.value = withTiming(1, { duration: 780, easing: EASE_JS });
  }, [reduceMotion, dialReveal]);

  // Power button bounce ONLY on state change (`0.78 -> 1.09 @ 0.62 -> 1`, 480ms JS)
  useEffect(() => {
    if (prevPoweredRef.current === powered) return;
    prevPoweredRef.current = powered;
    if (reduceMotion) {
      toggleProg.value = 1;
      return;
    }
    toggleProg.value = 0;
    toggleProg.value = withTiming(1, { duration: 480, easing: EASE_JS });
  }, [powered, reduceMotion, toggleProg]);

  const dialAnimStyle = useAnimatedStyle(() => ({
    opacity: 0.18 + 0.82 * dialReveal.value,
    transform: [
      { scale: 0.92 + 0.08 * dialReveal.value },
      { rotate: `${(1 - dialReveal.value) * -14}deg` },
    ],
  }));

  const btnAnimStyle = useAnimatedStyle(() => {
    const p = toggleProg.value;
    const sc = p >= 1 ? 1 : sampleOffsets(p, [0, 0.62, 1], [0.78, 1.09, 1]);
    return {
      transform: [{ scale: sc }],
    };
  });

  const ticks = useMemo(() => {
    return Array.from({ length: 59 }, (_, j) => ({
      key: j,
      len: j % 5 === 0 ? 12 : 7,
      rot: j * 4.7 - 136,
    }));
  }, []);

  const tickColor = powered ? colors.ink : colors.shade;

  return (
    <View style={styles.face}>
      <Animated.View style={dialAnimStyle} renderToHardwareTextureAndroid>
        <Svg width={218} height={186} viewBox="0 0 180 154">
          {ticks.map((t) => (
            <Path
              key={t.key}
              d={`M90 12v${t.len}`}
              rotation={t.rot}
              origin="90, 90"
              fill="none"
              stroke={tickColor}
              strokeWidth={2.4}
              strokeLinecap="round"
            />
          ))}
        </Svg>
      </Animated.View>

      <Animated.View
        style={[
          styles.buttonRing,
          { borderColor: colors.rule, backgroundColor: colors.paper },
          btnAnimStyle,
        ]}
      >
        <Animated.View style={pressAnim}>
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: powered }}
            accessibilityLabel={accessibilityLabel}
            onPressIn={onPressIn}
            onPressOut={onPressOut}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
              onPress();
            }}
            style={[
              styles.powerBtn,
              {
                backgroundColor: powered ? colors.ink : colors.wash,
              },
            ]}
          >
            <Svg width={36} height={36} viewBox="0 0 40 40" fill="none">
              <Path
                d="M20 4v15M12 9a14 14 0 1 0 16 0"
                stroke={powered ? colors.paper : colors.muted}
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </Pressable>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  face: {
    width: 218,
    height: 186,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  buttonRing: {
    position: 'absolute',
    top: 46,
    width: 123,
    height: 123,
    borderRadius: 62,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 7,
  },
  powerBtn: {
    width: 107,
    height: 107,
    borderRadius: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
