import React, { useEffect } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import { SignatureWeave } from './SignatureWeave';
import { AdminOrbitCanvas } from './AdminOrbitCanvas';

export interface SignatureMotifProps {
  seedKey?: string;
  seedName?: string;
  size?: number;
  variant?: 'weave' | 'admin-orbit' | 'radar';
  fixed?: boolean;
  paused?: boolean;
  strokeColor?: string;
  color?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Unified GPU-accelerated geometric signature component:
 * - `weave` -> exact 36-loop 3D campus.js `weave()` sculpture (GPU Skia / Web Canvas)
 * - `admin-orbit` -> exact 38-loop 3D principal.js `drawOrbit()` torus (GPU Skia / Web Canvas)
 */
export function SignatureMotif({
  seedKey,
  seedName,
  size = 136,
  variant = 'weave',
  fixed = false,
  paused = false,
  strokeColor,
  color,
  style,
}: SignatureMotifProps) {
  if (variant === 'admin-orbit') {
    return <AdminOrbitCanvas size={size} paused={paused} style={style} />;
  }
  return (
    <SignatureWeave
      seedKey={seedKey ?? seedName ?? 'CogniTara'}
      size={size}
      fixed={fixed}
      paused={paused}
      strokeColor={strokeColor ?? color ?? '#ffffff'}
      style={style}
    />
  );
}

/**
 * Exact 1-to-1 port of motion.js `radioWave()` & style.css lines 236-245:
 * Two mirrored 25-strand animated bezier bundles with pulsing endpoint echoes
 * that converge into the center solid checkmark seal when `restored={true}`.
 */
export function SignalWave({ restored = false }: { restored?: boolean }) {
  const { colors, reduceMotion, isAppActive } = useTheme();
  const weaveVal = useSharedValue(0);
  const pulseVal = useSharedValue(0);
  const joinProgress = useSharedValue(restored ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      joinProgress.value = restored ? 1 : 0;
    } else {
      joinProgress.value = withTiming(restored ? 1 : 0, {
        duration: 660,
        easing: Easing.bezier(0.2, 0.85, 0.23, 1),
      });
    }
  }, [restored, reduceMotion, joinProgress]);

  useEffect(() => {
    if (reduceMotion || !isAppActive) {
      weaveVal.value = 0;
      pulseVal.value = 0;
      return;
    }
    weaveVal.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 3400, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 3400, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
    pulseVal.value = withRepeat(
      withTiming(1, { duration: 1900, easing: Easing.out(Easing.cubic) }),
      -1,
      false
    );
  }, [reduceMotion, isAppActive, weaveVal, pulseVal]);

  const leftBundleStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: joinProgress.value * 32 },
      { scaleY: 1 - 0.14 * weaveVal.value },
    ],
  }));

  const rightBundleStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: -joinProgress.value * 32 },
      { scaleY: 1 - 0.14 * weaveVal.value },
    ],
  }));

  const echoStyle = useAnimatedStyle(() => ({
    opacity: restored ? 0 : (1 - pulseVal.value) * 0.8,
    transform: [{ scale: 0.5 + pulseVal.value * 1.5 }],
  }));

  const joinedStyle = useAnimatedStyle(() => ({
    opacity: joinProgress.value,
    transform: [{ scale: 0.72 + joinProgress.value * 0.28 }],
  }));

  const strands = Array.from({ length: 25 }, (_, i) => (
    <Path
      key={i}
      d={`M-50 ${20 + i * 5} C40 ${200 - i * 9} 68 ${-36 + i * 10} 141 80`}
      stroke={colors.ink}
      strokeWidth={0.88}
      strokeOpacity={0.58}
      fill="none"
    />
  ));

  return (
    <View style={styles.signalWrap} pointerEvents="none">
      <Animated.View style={[StyleSheet.absoluteFill, leftBundleStyle]}>
        <Svg width="100%" height="100%" viewBox="0 0 346 160">
          <G>
            {strands}
            <Circle cx={141} cy={80} r={5} fill={colors.ink} />
          </G>
        </Svg>
      </Animated.View>

      <Animated.View style={[StyleSheet.absoluteFill, rightBundleStyle]}>
        <Svg width="100%" height="100%" viewBox="0 0 346 160">
          <G transform="translate(346, 0) scale(-1, 1)">
            {strands}
            <Circle cx={141} cy={80} r={5} fill={colors.ink} />
          </G>
        </Svg>
      </Animated.View>

      {!restored ? (
        <>
          <Animated.View
            style={[
              styles.echoRing,
              { left: '38%', borderColor: colors.ink },
              echoStyle,
            ]}
          />
          <Animated.View
            style={[
              styles.echoRing,
              { right: '38%', borderColor: colors.ink },
              echoStyle,
            ]}
          />
        </>
      ) : null}

      <Animated.View
        style={[
          styles.joinedSeal,
          {
            backgroundColor: colors.ink,
            borderColor: colors.paper,
          },
          joinedStyle,
        ]}
      >
        <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
          <Path
            d="M5 12l5 5 9-10"
            stroke={colors.paper}
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

/**
 * Exact 1-to-1 port of tour.js `tourIcon()` & welcome.css lines 47-49 (`@keyframes findNorth`).
 */
export function CompassIcon({ size = 40 }: { size?: number }) {
  const { colors, reduceMotion } = useTheme();
  const needleRot = useSharedValue(reduceMotion ? 0 : -230);

  useEffect(() => {
    if (reduceMotion) {
      needleRot.value = 0;
      return;
    }
    const ease = Easing.bezier(0.2, 0.85, 0.23, 1);
    needleRot.value = withSequence(
      withTiming(28, { duration: 760, easing: ease }),
      withTiming(-12, { duration: 310, easing: ease }),
      withTiming(0, { duration: 230, easing: ease })
    );
  }, [reduceMotion, needleRot]);

  const needleStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${needleRot.value}deg` }],
  }));

  const iconSz = Math.round(size * 0.625);

  return (
    <View
      style={[
        styles.compassBox,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.wash,
        },
      ]}
    >
      <Svg width={iconSz} height={iconSz} viewBox="0 0 32 32" fill="none">
        <Circle cx={16} cy={16} r={13} stroke={colors.ink} strokeWidth={1.8} />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, styles.compassNeedle, needleStyle]}>
        <Svg width={iconSz} height={iconSz} viewBox="0 0 32 32" fill="none">
          <Path
            d="M22 10 18.4 18.4 10 22 13.6 13.6Z"
            stroke={colors.ink}
            strokeWidth={1.8}
            strokeLinejoin="round"
          />
          <Path d="M22 10 18.4 18.4 13.6 13.6Z" fill={colors.ink} />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  signalWrap: {
    width: '112%',
    marginLeft: '-6%',
    height: 175,
    marginBottom: 24,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  echoRing: {
    position: 'absolute',
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.1,
  },
  joinedSeal: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compassBox: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  compassNeedle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
