import React, { useEffect } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import Animated, {
  SharedValue,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import { useSafeIsFocused } from '../../motion/useSafeIsFocused';
import { EASE_CSS, EASE_OUT } from '../../motion/v11Motion';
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
 * Staggered strand group representing 25 wave paths per side (`-42i ms` phase spread across
 * 5 visual harmonic ribbons -> 25 total paths with genuine phase-lagged weave motion).
 */
const WaveBandLayer: React.FC<{
  bandIdx: number;
  ink: string;
  clockSec: SharedValue<number>;
  active: boolean;
}> = ({ bandIdx, ink, clockSec, active }) => {
  const startI = bandIdx * 5;
  const endI = startI + 5;
  const phaseDelay = (startI + 2) * 0.042; // matches -42i ms negative delay

  const bandStyle = useAnimatedStyle(() => {
    if (!active) return { transform: [{ scaleY: 1 }, { rotate: '0deg' }] };
    // CSS `3.4s ease-in-out infinite alternate`: full round trip = 6.8s
    const t = (clockSec.value + phaseDelay) % 6.8;
    const u = t <= 3.4 ? t / 3.4 : (6.8 - t) / 3.4;
    const eased = 0.5 - 0.5 * Math.cos(u * Math.PI);
    // Smooth weave oscillation matching `@keyframes weave`
    const sy = 1 - 0.16 * eased;
    const rot = 4.2 * (eased - 0.5) * (bandIdx % 2 === 0 ? 1 : -1);
    return {
      transform: [{ scaleY: sy }, { rotate: `${rot}deg` }],
    };
  });

  const paths = [];
  for (let i = startI; i < endI; i++) {
    paths.push(
      <Path
        key={i}
        d={`M-50 ${20 + i * 5} C40 ${200 - i * 9} 68 ${-36 + i * 10} 141 80`}
        stroke={ink}
        strokeWidth={0.88}
        strokeOpacity={0.58}
        fill="none"
      />
    );
  }

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, bandStyle]}
      renderToHardwareTextureAndroid
    >
      <Svg width="100%" height="100%" viewBox="0 0 346 160">
        <G>{paths}</G>
      </Svg>
    </Animated.View>
  );
};

/**
 * Exact 1-to-1 port of motion.js `radioWave()` & style.css lines 236-245 (`appmotion.md` line 175):
 * - Two mirrored 25-strand animated bezier bundles (phase-offset `-42i ms` over 3400ms alternate)
 * - Pulsing endpoint echoes (`1900ms ease-out`, scale 0.5 -> 2, opacity 1 -> 0)
 * - On `restored`: mirrored ends converge inward 32px over `660ms CSS`, echoes hide,
 *   and center joined check `pop`s in (`scale .84 -> 1, op .2 -> 1`, `370ms CSS`, delay `300ms`).
 */
export function SignalWave({ restored = false }: { restored?: boolean }) {
  const { colors, reduceMotion, isAppActive } = useTheme();
  const isFocused = useSafeIsFocused();
  const clockSec = useSharedValue(0);
  const pulseVal = useSharedValue(0);
  const joinSlide = useSharedValue(restored ? 1 : 0);
  const joinPop = useSharedValue(restored ? 1 : 0);

  const shouldAnimate = !reduceMotion && isAppActive && isFocused;

  const frameCallback = useFrameCallback((fi) => {
    'worklet';
    const dt = fi.timeSincePreviousFrame ?? 16.67;
    clockSec.value += (dt > 50 ? 16.67 : dt) * 0.001;
  }, false);

  useEffect(() => {
    frameCallback.setActive(shouldAnimate);
  }, [frameCallback, shouldAnimate]);

  useEffect(() => {
    if (reduceMotion) {
      joinSlide.value = restored ? 1 : 0;
      joinPop.value = restored ? 1 : 0;
    } else if (restored) {
      joinSlide.value = withTiming(1, { duration: 660, easing: EASE_CSS });
      joinPop.value = 0;
      joinPop.value = withDelay(
        300,
        withTiming(1, { duration: 370, easing: EASE_CSS })
      );
    } else {
      joinSlide.value = 0;
      joinPop.value = 0;
    }
  }, [restored, reduceMotion, joinSlide, joinPop]);

  useEffect(() => {
    if (!shouldAnimate) {
      pulseVal.value = 0;
      return;
    }
    pulseVal.value = 0;
    pulseVal.value = withRepeat(
      withTiming(1, { duration: 1900, easing: EASE_OUT }),
      -1,
      false
    );
  }, [shouldAnimate, pulseVal]);

  const leftBundleStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: joinSlide.value * 32 }],
  }));

  const rightBundleStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -joinSlide.value * 32 }],
  }));

  const echoStyle = useAnimatedStyle(() => ({
    opacity: restored ? 0 : 1 - pulseVal.value,
    transform: [{ scale: 0.5 + pulseVal.value * 1.5 }],
  }));

  const joinedStyle = useAnimatedStyle(() => ({
    opacity: restored ? (joinPop.value === 0 ? 0 : 0.2 + 0.8 * joinPop.value) : 0,
    transform: [{ scale: 0.84 + joinPop.value * 0.16 }],
  }));

  return (
    <View style={styles.signalWrap} pointerEvents="none">
      {/* Left 25-strand bundle */}
      <Animated.View style={[StyleSheet.absoluteFill, leftBundleStyle]}>
        {[0, 1, 2, 3, 4].map((b) => (
          <WaveBandLayer
            key={`l-${b}`}
            bandIdx={b}
            ink={colors.ink}
            clockSec={clockSec}
            active={shouldAnimate}
          />
        ))}
        <Svg width="100%" height="100%" viewBox="0 0 346 160" style={StyleSheet.absoluteFill}>
          <Circle cx={141} cy={80} r={5} fill={colors.ink} />
        </Svg>
      </Animated.View>

      {/* Right mirrored 25-strand bundle */}
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { transform: [{ scaleX: -1 }] },
        ]}
      >
        <Animated.View style={[StyleSheet.absoluteFill, leftBundleStyle]}>
          {[0, 1, 2, 3, 4].map((b) => (
            <WaveBandLayer
              key={`r-${b}`}
              bandIdx={b}
              ink={colors.ink}
              clockSec={clockSec}
              active={shouldAnimate}
            />
          ))}
          <Svg width="100%" height="100%" viewBox="0 0 346 160" style={StyleSheet.absoluteFill}>
            <Circle cx={141} cy={80} r={5} fill={colors.ink} />
          </Svg>
        </Animated.View>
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
 * Exact 1-to-1 port of tour.js `tourIcon()` & welcome.css lines 47-49 (`@keyframes findNorth` 1300ms CSS):
 * 0%: -230deg -> 60% (780ms): +28deg -> 84% (312ms): -12deg -> 100% (208ms): 0deg.
 */
export function CompassIcon({ size = 40 }: { size?: number }) {
  const { colors, reduceMotion } = useTheme();
  const needleRot = useSharedValue(reduceMotion ? 0 : -230);

  useEffect(() => {
    if (reduceMotion) {
      needleRot.value = 0;
      return;
    }
    needleRot.value = -230;
    needleRot.value = withSequence(
      withTiming(28, { duration: 780, easing: EASE_CSS }),
      withTiming(-12, { duration: 312, easing: EASE_CSS }),
      withTiming(0, { duration: 208, easing: EASE_CSS })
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
