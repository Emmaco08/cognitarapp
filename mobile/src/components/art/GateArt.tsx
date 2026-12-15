import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Ellipse, Path } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import { Icon } from '../ui/Icon';

export interface GateArtProps {
  variant: 'school' | 'login';
  denied?: boolean;
  height?: number;
}

/**
 * Exact 1-to-1 port of experience.js `gateArt()`, v5.css lines 15-24, and welcome.css lines 16-19:
 * - School: 29 concentric arched portals with breathing opacity + 57x57 grad medallion at top 63%.
 * - Login: 29 rotating ellipses (27s linear infinite) + centered 57x57 user medallion
 *   that seals into a lock icon and smoothly shrinks container height on `denied`.
 */
export function GateArt({ variant, denied = false, height }: GateArtProps) {
  const { colors, reduceMotion, isAppActive, isShortHeight } = useTheme();
  const isLogin = variant === 'login';

  const targetHeight = useMemo(() => {
    if (height != null) return height;
    if (isLogin) {
      if (denied) return isShortHeight ? 72 : 108;
      return isShortHeight ? 96 : 154;
    }
    return isShortHeight ? 136 : 202;
  }, [height, isLogin, denied, isShortHeight]);

  const badgeSize = isShortHeight ? 44 : 57;

  const animHeight = useSharedValue(targetHeight);
  const spinDeg = useSharedValue(0);
  const breathe = useSharedValue(0.76);
  const sealProgress = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      animHeight.value = targetHeight;
    } else {
      animHeight.value = withTiming(targetHeight, {
        duration: 470,
        easing: Easing.bezier(0.2, 0.85, 0.23, 1),
      });
    }
  }, [targetHeight, reduceMotion, animHeight]);

  // Seal entrance bounce on mount or denied state swap (v5.css @keyframes seal)
  useEffect(() => {
    if (reduceMotion) {
      sealProgress.value = 1;
      return;
    }
    sealProgress.value = 0;
    sealProgress.value = withTiming(1, {
      duration: denied ? 420 : 880,
      easing: Easing.bezier(0.2, 0.85, 0.23, 1),
    });
  }, [denied, reduceMotion, sealProgress]);

  // Continuous 27s rotation for Login ellipses + subtle inkShift breathing
  useEffect(() => {
    if (reduceMotion || !isAppActive) {
      return;
    }
    if (isLogin) {
      spinDeg.value = 0;
      spinDeg.value = withRepeat(
        withTiming(360, { duration: 27000, easing: Easing.linear }),
        -1,
        false
      );
    }
    breathe.value = withRepeat(
      withSequence(
        withTiming(0.92, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
        withTiming(0.54, { duration: 2200, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
  }, [isLogin, reduceMotion, isAppActive, spinDeg, breathe]);

  const wrapperStyle = useAnimatedStyle(() => ({
    height: animHeight.value,
  }));

  const svgStyle = useAnimatedStyle(() => ({
    opacity: denied ? 0.65 : breathe.value,
    transform: isLogin ? [{ rotate: `${spinDeg.value}deg` }] : [],
  }));

  const badgeAnimStyle = useAnimatedStyle(() => {
    const p = sealProgress.value;
    // Keyframes: 0% scale(.2) rotate(-48deg) -> 65% scale(1.09) -> 100% scale(1)
    const scale = p < 0.65 ? 0.2 + (p / 0.65) * 0.89 : 1.09 - ((p - 0.65) / 0.35) * 0.09;
    const rot = -48 * (1 - p);
    return {
      opacity: Math.min(1, p * 2.2),
      transform: [{ scale }, { rotate: `${rot}deg` }],
    };
  });

  const paths = useMemo(() => {
    if (isLogin) return [];
    return Array.from({ length: 29 }, (_, i) => {
      const x = 8 + 4.8 * i;
      const y = 16 + 1.6 * i;
      const w = 170 - x;
      const cy = y + w * 0.46;
      const d = `M${x.toFixed(1)} 149 V${cy.toFixed(1)} Q${x.toFixed(1)} ${y.toFixed(1)} 170 ${y.toFixed(1)} T${(340 - x).toFixed(1)} ${cy.toFixed(1)} V149`;
      // Deterministic inkShift opacity wave across lines matching CSS calc(var(--n) * -.14s)
      const opacity = 0.28 + 0.64 * (0.5 + 0.5 * Math.sin(i * 0.27));
      return { key: i, d, opacity };
    });
  }, [isLogin]);

  const ellipses = useMemo(() => {
    if (!isLogin) return [];
    return Array.from({ length: 29 }, (_, i) => ({
      key: i,
      rx: 56 + i * 0.6,
      ry: 23 + i * 0.92,
      angle: i * 6.3,
      opacity: 0.24 + 0.62 * (0.5 + 0.5 * Math.cos(i * 0.28)),
    }));
  }, [isLogin]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.container,
        {
          marginTop: isLogin ? (denied ? 4 : 12) : isShortHeight ? 12 : 34,
          marginBottom: isLogin ? (denied ? 10 : 18) : 24,
        },
        wrapperStyle,
      ]}
    >
      <Animated.View style={[styles.svgWrap, svgStyle]}>
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 340 164"
          preserveAspectRatio="xMidYMid meet"
        >
          {isLogin
            ? ellipses.map((e) => (
                <Ellipse
                  key={e.key}
                  cx={170}
                  cy={82}
                  rx={e.rx}
                  ry={e.ry}
                  rotation={e.angle}
                  origin="170, 82"
                  fill="none"
                  stroke={colors.ink}
                  strokeWidth={0.88}
                  strokeOpacity={e.opacity}
                  strokeLinecap="round"
                />
              ))
            : paths.map((p) => (
                <Path
                  key={p.key}
                  d={p.d}
                  fill="none"
                  stroke={colors.ink}
                  strokeWidth={0.88}
                  strokeOpacity={p.opacity}
                  strokeLinecap="round"
                />
              ))}
        </Svg>
      </Animated.View>

      <Animated.View
        style={[
          styles.badge,
          {
            width: badgeSize + 10,
            height: badgeSize + 10,
            borderRadius: (badgeSize + 10) / 2,
            backgroundColor: colors.paper,
            top: isLogin ? undefined : '63%',
          },
          badgeAnimStyle,
        ]}
      >
        <View
          style={{
            width: badgeSize,
            height: badgeSize,
            borderRadius: badgeSize / 2,
            backgroundColor: colors.ink,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon
            name={isLogin ? (denied ? 'lock' : 'user') : 'grad'}
            size={isShortHeight ? 22 : denied ? 24 : 27}
            color={colors.paper}
          />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  svgWrap: {
    width: '100%',
    height: '100%',
    maxHeight: 208,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
