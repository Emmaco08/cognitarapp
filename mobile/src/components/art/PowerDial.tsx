import React, { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../theme/ThemeContext';

export interface PowerDialProps {
  powered: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
}

/**
 * Exact 1-to-1 port of principal.js `adminAccess()` `.powerFace` & admin.css lines 68-74:
 * 218dp wide 59-tick radial gauge with centered 107dp circular power switch,
 * 7px paper halo + 1px rule outer ring, and spring scale bounce on state change.
 */
export function PowerDial({
  powered,
  onPress,
  accessibilityLabel = 'Toggle online exam server',
}: PowerDialProps) {
  const { colors, reduceMotion } = useTheme();
  const btnScale = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) return;
    btnScale.value = withSequence(
      withTiming(0.84, { duration: 120, easing: Easing.out(Easing.quad) }),
      withTiming(1.08, { duration: 200, easing: Easing.bezier(0.2, 0.85, 0.23, 1) }),
      withTiming(1, { duration: 160, easing: Easing.out(Easing.cubic) })
    );
  }, [powered, reduceMotion, btnScale]);

  const btnAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: btnScale.value }],
  }));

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

      <Animated.View style={[styles.buttonRing, { borderColor: colors.rule, backgroundColor: colors.paper }, btnAnimStyle]}>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: powered }}
          accessibilityLabel={accessibilityLabel}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            onPress();
          }}
          style={({ pressed }) => [
            styles.powerBtn,
            {
              backgroundColor: powered ? colors.ink : colors.wash,
              transform: [{ scale: pressed ? 0.94 : 1 }],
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
