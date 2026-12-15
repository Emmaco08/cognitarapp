import React, { useEffect, useRef } from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import { Canvas, Picture, Skia, createPicture } from '@shopify/react-native-skia';
import type { SkPaint, SkPicture } from '@shopify/react-native-skia';
import Animated, {
  Easing,
  runOnUI,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import {
  buildCopilotPointField,
  cap01,
  COPILOT_SERIES,
  smoothstep,
  type CopilotShape,
} from './particleMath';

export interface CopilotParticlesProps {
  shape?: CopilotShape;
  small?: boolean;
  width?: number;
  height?: number;
  paused?: boolean;
  style?: StyleProp<ViewStyle>;
}

interface NativeCopilotState {
  N: number;
  fields: Record<string, Float32Array>;
  from: Float32Array;
  target: Float32Array;
  out: Float32Array;
  currentName: CopilotShape;
  stampMs: number;
  paints: SkPaint[];
  paintDark: boolean;
}

const SHAPE_NAMES: readonly CopilotShape[] = [
  'robot',
  'knot',
  'atom',
  'book',
  'chart',
  'page',
  'tick',
  'lens',
];

let nextCopilotId = 1;

function getCopilotCache(): Record<number, NativeCopilotState> {
  'worklet';
  const g = globalThis as unknown as {
    __ctCopilotCache?: Record<number, NativeCopilotState>;
  };
  if (!g.__ctCopilotCache) {
    g.__ctCopilotCache = {};
  }
  return g.__ctCopilotCache;
}

function buildCopilotPaints(isDark: boolean): SkPaint[] {
  'worklet';
  const paints: SkPaint[] = [];
  const c = Skia.Color(isDark ? '#f8f8f8' : '#121212');
  for (let i = 0; i < 10; i++) {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setColor(c);
    p.setAlphaf((i + 1) / 10);
    paints.push(p);
  }
  return paints;
}

function getField(st: NativeCopilotState, name: CopilotShape): Float32Array {
  'worklet';
  let f = st.fields[name];
  if (!f) {
    f = buildCopilotPointField(name, st.N);
    st.fields[name] = f;
  }
  return f;
}

export function CopilotParticles({
  shape,
  small = false,
  width,
  height,
  paused = false,
  style,
}: CopilotParticlesProps) {
  const { isDark, reduceMotion, isAppActive } = useTheme();
  const instanceId = useRef<number>(nextCopilotId++).current;

  const defaultW = width ?? (small ? 77 : 310);
  const defaultH = height ?? (small ? 77 : 196);

  const sizeSV = useSharedValue({ width: defaultW, height: defaultH });
  const darkSV = useSharedValue(isDark);
  const reduceSV = useSharedValue(reduceMotion);
  const smallSV = useSharedValue(small);
  const shapeIdxSV = useSharedValue(
    shape ? Math.max(0, SHAPE_NAMES.indexOf(shape)) : -1
  );
  const clockMs = useSharedValue(0);

  // cloudIn entrance (v9.css line 11-12)
  const enterProgress = useSharedValue(small || reduceMotion ? 1 : 0);

  useEffect(() => {
    sizeSV.value = { width: defaultW, height: defaultH };
  }, [defaultW, defaultH, sizeSV]);

  useEffect(() => {
    darkSV.value = isDark;
  }, [isDark, darkSV]);

  useEffect(() => {
    reduceSV.value = reduceMotion;
  }, [reduceMotion, reduceSV]);

  useEffect(() => {
    smallSV.value = small;
    shapeIdxSV.value = shape ? Math.max(0, SHAPE_NAMES.indexOf(shape)) : -1;
  }, [shape, small, smallSV, shapeIdxSV]);

  useEffect(() => {
    if (!small && !reduceMotion) {
      enterProgress.value = 0;
      enterProgress.value = withTiming(1, {
        duration: 1000,
        easing: Easing.bezier(0.2, 0.85, 0.23, 1),
      });
    } else {
      enterProgress.value = 1;
    }
  }, [small, reduceMotion, enterProgress]);

  useEffect(() => {
    return () => {
      runOnUI((id: number) => {
        'worklet';
        delete getCopilotCache()[id];
      })(instanceId);
    };
  }, [instanceId]);

  const shouldAnimate = isAppActive && !paused && !reduceMotion;
  const frameAccumMs = useSharedValue(0);

  useFrameCallback((fi) => {
    'worklet';
    const rawDt = fi.timeSincePreviousFrame ?? 16.67;
    const dt = rawDt > 64 ? 16.67 : rawDt;
    const nextAccum = frameAccumMs.value + dt;
    if (nextAccum >= 28) {
      clockMs.value += nextAccum;
      frameAccumMs.value = 0;
    } else {
      frameAccumMs.value = nextAccum;
    }
  }, shouldAnimate);

  const picture = useDerivedValue<SkPicture>(() => {
    'worklet';
    const now = clockMs.value;
    const W = sizeSV.value.width;
    const H = sizeSV.value.height;
    const isDarkMode = darkSV.value;
    const reduced = reduceSV.value;
    const mini = smallSV.value;
    const forcedIdx = shapeIdxSV.value;
    const N = mini ? 420 : 2000;

    const cache = getCopilotCache();
    let st = cache[instanceId];
    const initialShape: CopilotShape =
      forcedIdx >= 0 ? SHAPE_NAMES[forcedIdx] : 'robot';

    if (!st || st.N !== N) {
      const first = buildCopilotPointField(initialShape, N);
      const from = new Float32Array(first);
      const out = new Float32Array(first);
      st = {
        N,
        fields: { [initialShape]: first },
        from,
        target: first,
        out,
        currentName: initialShape,
        stampMs: now,
        paints: buildCopilotPaints(isDarkMode),
        paintDark: isDarkMode,
      };
      cache[instanceId] = st;
    }

    if (st.paintDark !== isDarkMode) {
      st.paints = buildCopilotPaints(isDarkMode);
      st.paintDark = isDarkMode;
    }

    if (W <= 0 || H <= 0) {
      return createPicture(() => {}, { width: 1, height: 1 });
    }

    const s = reduced ? 0 : now * 0.001;
    const desiredName: CopilotShape =
      forcedIdx >= 0
        ? SHAPE_NAMES[forcedIdx]
        : mini
        ? 'knot'
        : COPILOT_SERIES[Math.floor(s / 3.45) % COPILOT_SERIES.length];

    if (desiredName !== st.currentName) {
      st.from.set(st.out);
      st.currentName = desiredName;
      st.target = getField(st, desiredName);
      st.stampMs = now;
    }

    const phase = reduced ? 1 : (now - st.stampMs) / (mini ? 435 : 1180);
    const name = st.currentName;
    const spin =
      name === 'knot'
        ? s * 0.68
        : name === 'atom'
        ? Math.sin(s) * 0.72
        : 0.33 * Math.sin(s * 1.4);
    const tilt = 0.17 * Math.cos(s * 1.8);
    const sy = Math.sin(spin);
    const cy = Math.cos(spin);
    const sx = Math.sin(tilt);
    const cx = Math.cos(tilt);

    const from = st.from;
    const target = st.target;
    const out = st.out;
    const paints = st.paints;
    // Match particles.js logical canvas aspect (620x480 hero, 180x180 mini)
    const logicalH = mini ? 180 : 480;
    const logicalW = mini ? 180 : 620;
    const fitScale = Math.min(W / logicalW, H / logicalH);
    const drawH = logicalH * fitScale;
    const radiusBoost = (mini ? 2.48 : 2.15) * fitScale;
    const centerX = W * 0.5;
    const centerY = H * (0.51 + 0.024 * Math.sin(s * 2.2));
    const isRobotBlinkWindow =
      name === 'robot' && s % 3.45 > 1.8 && s % 3.45 < 1.96;

    return createPicture(
      (canvas) => {
        for (let i = 0; i < N; i++) {
          const idx = i * 4;
          const u = smoothstep(phase * 1.29 - (0.29 * (i % 71)) / 71);
          const m = 4 * u * (1 - u);

          const px = from[idx] + (target[idx] - from[idx]) * u;
          const py = from[idx + 1] + (target[idx + 1] - from[idx + 1]) * u;
          const pz = from[idx + 2] + (target[idx + 2] - from[idx + 2]) * u;
          const b = target[idx + 3];

          out[idx] = px;
          out[idx + 1] = py;
          out[idx + 2] = pz;
          out[idx + 3] = b;

          const x = px + 0.21 * m * Math.cos(i);
          const y = py + 0.21 * m * Math.sin(i);
          const z = pz + 0.5 * m * Math.sin(i * 3);

          const X = x * cy - z * sy;
          const Z = x * sy + z * cy;
          const Y = y * cx + Z * sx;

          const scale = (mini ? 0.43 : 0.412) * drawH * (1 + 0.16 * Z);
          const radius =
            radiusBoost * (0.85 + 0.28 * Math.sin(i * 53.27) + Z * 0.24) * b;

          const fEye = ((i / N) * 2) % 1;
          const blink =
            isRobotBlinkWindow && u === 1 && fEye >= 0.77 && fEye < 0.86;
          const alpha = cap01(0.75 + Z * 0.41 + 0.14 * Math.sin(i * 16 + s * 2));
          if (alpha <= 0.03) continue;
          const bucket = Math.min(9, Math.max(0, Math.floor(alpha * 9.99)));

          canvas.drawCircle(
            centerX + scale * X,
            centerY + scale * (blink ? Y - y * 0.87 : Y),
            Math.max(0.5, radius),
            paints[bucket]
          );
        }
      },
      { width: W, height: H }
    );
  });

  const enterStyle = useAnimatedStyle(() => {
    const p = enterProgress.value;
    return {
      opacity: p,
      transform: [
        { translateY: (1 - p) * 15 },
        { scale: 0.72 + 0.28 * p },
        { rotate: `${(1 - p) * -14}deg` },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { width: defaultW, height: defaultH, alignSelf: 'center' },
        enterStyle,
        style,
      ]}
    >
      <Canvas style={{ width: '100%', height: '100%' }} onSize={sizeSV}>
        <Picture picture={picture} />
      </Canvas>
    </Animated.View>
  );
}
