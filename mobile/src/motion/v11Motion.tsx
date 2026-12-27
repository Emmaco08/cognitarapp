import React, { createContext, useContext, useEffect, useRef } from 'react';
import { StyleProp, ViewStyle, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../theme/ThemeContext';
import { useTourStore } from '../stores/tourStore';
import { useMotionNavStore } from './navigationIntent';
import { useSafeIsFocused } from './useSafeIsFocused';

/**
 * Incremented by ScreenFrame whenever a screen transitions unfocused -> focused
 * outside of an active app tour. Bottom tabs deliberately retain their children.
 */
export const ScreenFocusEpochContext = createContext<number>(0);

export function useScreenFocusEpoch(): number {
  return useContext(ScreenFocusEpochContext);
}

/**
 * Exact V11 motion curves from appmotion.md ("The animation contract").
 * Do NOT substitute default springs for monotonic bezier tracks.
 */
export const EASE_JS = Easing.bezier(0.18, 0.84, 0.22, 1);
export const EASE_CSS = Easing.bezier(0.2, 0.85, 0.23, 1);
export const EASE_BRIDGE = Easing.bezier(0.36, 0.02, 0.15, 1);
export const EASE_SHEET_EXIT = Easing.bezier(0.45, 0, 0.8, 0.4);
export const EASE_BROWSER = Easing.bezier(0.25, 0.1, 0.25, 1);
export const EASE_IN_OUT = Easing.bezier(0.42, 0, 0.58, 1);
export const EASE_OUT = Easing.bezier(0, 0, 0.58, 1);
export const EASE_IN = Easing.bezier(0.42, 0, 1, 1);
export const EASE_PLANE_LAUNCH = Easing.bezier(0.17, 0.79, 0.25, 1);

export const V11_DURATIONS = {
  page: 375,
  topTitle: 460,
  navIndicator: 420,
  navIconPop: 320,
  press: 210,
  pressScale: 0.954,
  segFilter: 340,
  questionShift: 340,
  questionShiftStep: 35,
  sheetDimmerIn: 200,
  sheetDimmerOut: 215,
  sheetPresent: 550,
  sheetChild: 450,
  sheetDismiss: 210,
  sheetSnapBack: 220,
  sheetDragThreshold: 75,
  toastIn: 320,
  toastDuration: 2450,
  examToastDuration: 3400,
  bridge: 730,
  themeSpin: 400,
  gateChild: 610,
  gateSeal: 900,
  gateSealDelay: 220,
  gateSealDenied: 420,
  gateCompress: 470,
  fieldShake: 340,
  loginAlert: 310,
  loginAvatar: 580,
  loginAvatarDelay: 310,
  loginHero: 800,
  loginHeroDelay: 120,
  launchHold: 1200,
  launchFade: 580,
  launchEnd: 2020,
  bootAvatar: 490,
  bootAvatarDelay: 1380,
  bootBody: 710,
  bootBodyDelay: 1460,
  copilotMenu: 390,
  copilotWelcome: 660,
  copilotCloudIn: 1000,
  copilotBubbleFly: 490,
  copilotCanvasFly: 590,
  copilotReplyChild: 415,
  copilotHoldMs: 450,
  copilotContextMenu: 310,
} as const;

/**
 * Interpolate a single-eased-clock JS animation against explicit offset stops.
 * Matches Web Animations API `el.animate(frames, { duration, easing })`:
 * the easing curve applies ONCE to the entire duration, and intermediate
 * offsets (e.g. 0.70, 0.75, 0.62, 0.53) are evaluated linearly on that eased fraction.
 */
export function sampleOffsets(
  p: number,
  offsets: readonly number[],
  values: readonly number[]
): number {
  'worklet';
  if (p <= offsets[0]) return values[0];
  const last = offsets.length - 1;
  if (p >= offsets[last]) return values[last];
  for (let i = 0; i < last; i++) {
    const a = offsets[i];
    const b = offsets[i + 1];
    if (p >= a && p <= b) {
      const span = b - a;
      const t = span > 0 ? (p - a) / span : 1;
      return values[i] + (values[i + 1] - values[i]) * t;
    }
  }
  return values[last];
}

export type StaggerFamily =
  | 'scroll'
  | 'stat'
  | 'student'
  | 'teacher'
  | 'admin'
  | 'gate'
  | 'gateBoot'
  | 'sheet'
  | 'copilotRow'
  | 'copilotReply'
  | 'sitOption'
  | 'starter';

export interface StaggerConfig {
  y: number;
  scale?: number;
  duration: number;
  baseDelay: number;
  stepDelay: number;
  cap: number; // <= 0 means All
  curve: 'js' | 'css';
}

/**
 * Exact Stagger Families table from appmotion.md lines 67-76 & role specs.
 */
export const STAGGER_PRESETS: Record<StaggerFamily, StaggerConfig> = {
  scroll: { y: 12, duration: 405, baseDelay: 0, stepDelay: 32, cap: 10, curve: 'js' },
  stat: { y: 12, duration: 440, baseDelay: 100, stepDelay: 45, cap: 0, curve: 'js' },
  student: { y: 18, duration: 500, baseDelay: 65, stepDelay: 55, cap: 12, curve: 'js' },
  teacher: { y: 17, scale: 0.98, duration: 430, baseDelay: 40, stepDelay: 36, cap: 11, curve: 'js' },
  admin: { y: 17, scale: 0.975, duration: 475, baseDelay: 0, stepDelay: 38, cap: 13, curve: 'js' },
  gate: { y: 24, duration: 610, baseDelay: 175, stepDelay: 44, cap: 0, curve: 'js' },
  gateBoot: { y: 24, duration: 610, baseDelay: 1210, stepDelay: 44, cap: 0, curve: 'js' },
  sheet: { y: 18, duration: 450, baseDelay: 75, stepDelay: 36, cap: 12, curve: 'js' },
  copilotRow: { y: 12, duration: 360, baseDelay: 0, stepDelay: 38, cap: 11, curve: 'js' },
  copilotReply: { y: 13, duration: 415, baseDelay: 0, stepDelay: 120, cap: 0, curve: 'js' },
  sitOption: { y: 11, duration: 330, baseDelay: 60, stepDelay: 33, cap: 0, curve: 'js' },
  starter: { y: 15, duration: 600, baseDelay: 0, stepDelay: 60, cap: 4, curve: 'css' },
};

export function computeStaggerDelay(family: StaggerFamily, index: number): number | null {
  const preset = STAGGER_PRESETS[family];
  if (preset.cap > 0 && index >= preset.cap) {
    if (family === 'copilotRow') {
      return preset.baseDelay + Math.min(index, 10) * preset.stepDelay;
    }
    return null;
  }
  return preset.baseDelay + index * preset.stepDelay;
}

/**
 * Staggered entrance wrapper keeping the first frame at progress 0 before paint
 * (backwards fill) so delayed children never flash at their final layout.
 */
type StaggerProps = {
  family: StaggerFamily;
  index: number;
  triggerKey?: string | number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
};
export const StaggerItem: React.FC<StaggerProps> = (props) =>
  props.disabled || ['stat', 'student', 'teacher', 'admin'].includes(props.family)
    ? <View style={props.style}>{props.children}</View>
    : <AnimatedStaggerItem {...props} />;

const AnimatedStaggerItem: React.FC<StaggerProps> = ({ family, index, triggerKey = 0, disabled = false, style, children }) => {
  const { reduceMotion } = useTheme();
  const focusEpoch = useScreenFocusEpoch();
  const tourActive = useTourStore((s) => s.active);
  // Boot completion changes gateBoot to gate while this same content is
  // already visible. Do not blank every login field for a second entrance.
  const initialFamily = useRef(family).current;
  const entryFamily = initialFamily === 'gateBoot' && family === 'gate' ? initialFamily : family;
  const preset = STAGGER_PRESETS[entryFamily];
  const delay = computeStaggerDelay(entryFamily, index);
  const skip = disabled || reduceMotion || tourActive || useTourStore.getState().active || delay === null;

  const progress = useSharedValue(skip ? 1 : 0);

  useEffect(() => {
    if (skip || useTourStore.getState().active) {
      progress.value = 1;
      return;
    }
    progress.value = 0;
    const easing = preset.curve === 'css' ? EASE_CSS : EASE_JS;
    const anim = withTiming(1, { duration: preset.duration, easing });
    progress.value = delay > 0 ? withDelay(delay, anim) : anim;
  }, [skip, delay, preset.duration, preset.curve, triggerKey, focusEpoch, progress]);

  const animStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const ty = (1 - p) * preset.y;
    if (preset.scale !== undefined) {
      const sc = preset.scale + (1 - preset.scale) * p;
      return {
        opacity: p,
        transform: [{ translateY: ty }, { scale: sc }],
      };
    }
    return {
      opacity: p,
      transform: [{ translateY: ty }],
    };
  });

  return <Animated.View style={[animStyle, style]}>{children}</Animated.View>;
};

/**
 * Exact CSS `@keyframes seal` (`0%: scale(.2) rotate(-48deg) op 0 -> 65%: scale(1.09) -> 100%: identity`)
 * or Admin `@keyframes adPop` (`0%: scale(.5) rotate(-22deg) op 0 -> 70%: scale(1.08) -> 100%: identity`).
 * Uses CSS segment easing (`EASE_CSS` per interval) matching browser CSS keyframes.
 */
export const SealView: React.FC<{
  variant?: 'seal' | 'adPop';
  duration?: number;
  delay?: number;
  triggerKey?: string | number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}> = ({
  variant = 'seal',
  duration = variant === 'adPop' ? 560 : 900,
  delay = 0,
  triggerKey = 0,
  style,
  children,
}) => {
  const { reduceMotion } = useTheme();
  const focusEpoch = useScreenFocusEpoch();
  const tourActive = useTourStore((s) => s.active);
  const skip = reduceMotion || tourActive || useTourStore.getState().active;

  const isAd = variant === 'adPop';
  const startScale = isAd ? 0.5 : 0.2;
  const peakScale = isAd ? 1.08 : 1.09;
  const startRot = isAd ? -22 : -48;
  const peakFrac = isAd ? 0.7 : 0.65;

  const scale = useSharedValue(skip ? 1 : startScale);
  const rot = useSharedValue(skip ? 0 : startRot);
  const opacity = useSharedValue(skip ? 1 : 0);

  useEffect(() => {
    if (skip || useTourStore.getState().active) {
      scale.value = 1;
      rot.value = 0;
      opacity.value = 1;
      return;
    }
    const d1 = Math.round(duration * peakFrac);
    const d2 = Math.max(1, duration - d1);

    scale.value = startScale;
    rot.value = startRot;
    opacity.value = 0;

    const scSeq = withSequence(
      withTiming(peakScale, { duration: d1, easing: EASE_CSS }),
      withTiming(1, { duration: d2, easing: EASE_CSS })
    );
    const rotAnim = withTiming(0, { duration: d1, easing: EASE_CSS });
    const opAnim = withTiming(1, { duration: d1, easing: EASE_CSS });

    scale.value = delay > 0 ? withDelay(delay, scSeq) : scSeq;
    rot.value = delay > 0 ? withDelay(delay, rotAnim) : rotAnim;
    opacity.value = delay > 0 ? withDelay(delay, opAnim) : opAnim;
  }, [
    skip,
    duration,
    delay,
    peakFrac,
    startScale,
    peakScale,
    startRot,
    triggerKey,
    focusEpoch,
    scale,
    rot,
    opacity,
  ]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }, { rotate: `${rot.value}deg` }],
  }));

  return <Animated.View style={[animStyle, style]}>{children}</Animated.View>;
};

/**
 * Exact V11 CSS `@keyframes rise` (`0%: translateY(15px), opacity: 0 -> 100%: rest`).
 */
export const RiseView: React.FC<{
  y?: number;
  duration?: number;
  delay?: number;
  curve?: 'css' | 'js';
  triggerKey?: string | number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}> = ({
  y = 15,
  duration = 460,
  delay = 0,
  curve = 'css',
  triggerKey = 0,
  style,
  children,
}) => {
  const { reduceMotion } = useTheme();
  const focusEpoch = useScreenFocusEpoch();
  const tourActive = useTourStore((s) => s.active);
  const skip = reduceMotion || tourActive || useTourStore.getState().active;
  const progress = useSharedValue(skip ? 1 : 0);

  useEffect(() => {
    if (skip || useTourStore.getState().active) {
      progress.value = 1;
      return;
    }
    progress.value = 0;
    const anim = withTiming(1, {
      duration,
      easing: curve === 'css' ? EASE_CSS : EASE_JS,
    });
    progress.value = delay > 0 ? withDelay(delay, anim) : anim;
  }, [skip, duration, delay, curve, triggerKey, focusEpoch, progress]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * y }],
  }));

  return <Animated.View style={[animStyle, style]}>{children}</Animated.View>;
};

/**
 * Shared V11 `arrive()` hero choreography for Student, Teacher, and Admin Home cards:
 * - Login arrival (`intent === 'login'`): `perspective: 850, rotateX: 24deg -> 0deg, translateY: 70 -> 0, opacity: 0 -> 1`
 *   over `800ms EASE_JS` after `120ms` delay.
 * - Normal focus / tab revisit: `translateY: 15 -> 0, opacity: 0 -> 1` over `450ms EASE_CSS` after `45ms` delay.
 */
export interface HeroTiltViewProps {
  triggerKey?: string | number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export const HeroTiltView: React.FC<HeroTiltViewProps> = ({
  triggerKey = 0,
  disabled = false,
  style,
  children,
}) => {
  const { reduceMotion } = useTheme();
  const isFocused = useSafeIsFocused();
  const focusEpoch = useScreenFocusEpoch();
  const tourActive = useTourStore((s) => s.active);
  const intent = useMotionNavStore((s) => s.intent);
  const intentNonce = useMotionNavStore((s) => s.intentNonce);

  const skip = disabled || reduceMotion || tourActive || useTourStore.getState().active;
  const heroProg = useSharedValue(skip ? 1 : 0);
  const heroIsLogin = useSharedValue(0);
  const lastLoginNonceRef = useRef<number>(-1);
  const hasEnteredRef = useRef<boolean>(false);

  useEffect(() => {
    if (!isFocused) return;
    if (skip || useTourStore.getState().active) {
      heroIsLogin.value = 0;
      heroProg.value = 1;
      hasEnteredRef.current = true;
      return;
    }

    const playLoginTilt = intent === 'login' && lastLoginNonceRef.current !== intentNonce;
    if (playLoginTilt) {
      lastLoginNonceRef.current = intentNonce;
      hasEnteredRef.current = true;
      heroIsLogin.value = 1;
      heroProg.value = 0;
      heroProg.value = withDelay(
        V11_DURATIONS.loginHeroDelay,
        withTiming(1, { duration: V11_DURATIONS.loginHero, easing: EASE_JS })
      );
    } else if (!hasEnteredRef.current) {
      hasEnteredRef.current = true;
      heroIsLogin.value = 0;
      heroProg.value = 0;
      heroProg.value = withDelay(
        30,
        withTiming(1, { duration: 360, easing: EASE_CSS })
      );
    } else {
      // Already entered: keep hero card rock-steady with zero opacity flash on bottom tab switches
      heroIsLogin.value = 0;
      heroProg.value = 1;
    }
  }, [
    isFocused,
    skip,
    intent,
    intentNonce,
    focusEpoch,
    triggerKey,
    heroProg,
    heroIsLogin,
  ]);

  const heroEnterStyle = useAnimatedStyle(() => {
    const p = heroProg.value;
    if (heroIsLogin.value === 1) {
      return {
        opacity: p,
        transform: [
          { perspective: 850 },
          { rotateX: `${(1 - p) * 24}deg` },
          { translateY: (1 - p) * 70 },
        ],
      };
    }
    return {
      opacity: p,
      transform: [{ translateY: (1 - p) * 15 }],
    };
  });

  return <Animated.View style={[heroEnterStyle, style]}>{children}</Animated.View>;
};

/**
 * V11 press-scale interaction hook (`0.954` over `210ms CSS`).
 */
export function useV11PressScale(disabled?: boolean, targetScale = V11_DURATIONS.pressScale) {
  const { reduceMotion, isAppActive } = useTheme();
  const scale = useSharedValue(1);
  const blocked = disabled || reduceMotion || !isAppActive;

  // A request can disable the button before Pressable sends onPressOut.
  useEffect(() => {
    if (blocked) scale.value = 1;
  }, [blocked, scale]);

  const onPressIn = () => {
    if (blocked) return;
    scale.value = withTiming(targetScale, {
      duration: V11_DURATIONS.press,
      easing: EASE_CSS,
    });
  };

  const onPressOut = () => {
    if (blocked) return;
    scale.value = withTiming(1, {
      duration: V11_DURATIONS.press,
      easing: EASE_CSS,
    });
  };

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return { animStyle, onPressIn, onPressOut };
}
