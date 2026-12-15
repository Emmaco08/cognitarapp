import React, { useEffect, useRef } from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import { Canvas, Picture, Skia } from '@shopify/react-native-skia';
import type {
  SkHostRect,
  SkImage,
  SkPaint,
  SkPicture,
  SkPictureRecorder,
  SkRect,
  SkRSXform,
} from '@shopify/react-native-skia';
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
import { useSafeIsFocused } from '../../motion/useSafeIsFocused';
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

const HERO_COUNT = 1100;
const MINI_COUNT = 260;
const CIRCLE_SPRITE_SIZE = 16;
const CIRCLE_SPRITE_STRIDE = 18;
const INV_CIRCLE_SPRITE = 1 / CIRCLE_SPRITE_SIZE;

interface SharedCopilotAssets {
  darkAtlas?: SkImage | null;
  lightAtlas?: SkImage | null;
  cellRects?: SkHostRect[];
  fieldsByN?: Record<number, Record<string, Float32Array>>;
  lutByN?: Record<
    number,
    {
      cosI: Float32Array;
      sinI: Float32Array;
      sin3I: Float32Array;
      sizeNoise: Float32Array;
      phaseShift: Float32Array;
      isEye: Uint8Array;
    }
  >;
}

interface NativeCopilotState {
  N: number;
  from: Float32Array;
  target: Float32Array;
  out: Float32Array;
  currentName: CopilotShape;
  stampMs: number;
  xforms: SkRSXform[];
  srcs: SkRect[];
  paint: SkPaint;
  recorder: SkPictureRecorder;
  boundsRect: SkHostRect;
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

function getSharedCopilotAssets(): SharedCopilotAssets {
  'worklet';
  const g = globalThis as unknown as {
    __ctCopilotAssets?: SharedCopilotAssets;
  };
  if (!g.__ctCopilotAssets) {
    g.__ctCopilotAssets = {};
  }
  return g.__ctCopilotAssets;
}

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

function getCircleCellRects(): SkHostRect[] {
  'worklet';
  const assets = getSharedCopilotAssets();
  if (!assets.cellRects) {
    const rects: SkHostRect[] = new Array(10);
    for (let b = 0; b < 10; b++) {
      rects[b] = Skia.XYWHRect(
        b * CIRCLE_SPRITE_STRIDE + 1,
        1,
        CIRCLE_SPRITE_SIZE,
        CIRCLE_SPRITE_SIZE
      );
    }
    assets.cellRects = rects;
  }
  return assets.cellRects;
}

function getCircleAtlasSprite(isDark: boolean): SkImage | null {
  'worklet';
  const assets = getSharedCopilotAssets();
  if (isDark && assets.darkAtlas !== undefined) return assets.darkAtlas;
  if (!isDark && assets.lightAtlas !== undefined) return assets.lightAtlas;

  const w = CIRCLE_SPRITE_STRIDE * 10;
  const h = CIRCLE_SPRITE_STRIDE;
  const surface = Skia.Surface.Make(w, h) ?? Skia.Surface.MakeOffscreen(w, h);
  if (!surface) {
    if (isDark) assets.darkAtlas = null;
    else assets.lightAtlas = null;
    return null;
  }

  const canvas = surface.getCanvas();
  canvas.clear(Skia.Color('transparent'));
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  paint.setColor(Skia.Color(isDark ? '#f8f8f8' : '#121212'));
  const centerOffset = CIRCLE_SPRITE_STRIDE * 0.5;
  const radius = CIRCLE_SPRITE_SIZE * 0.47;
  for (let b = 0; b < 10; b++) {
    paint.setAlphaf((b + 1) / 10);
    canvas.drawCircle(b * CIRCLE_SPRITE_STRIDE + centerOffset, centerOffset, radius, paint);
  }

  const img = surface.makeImageSnapshot();
  if (isDark) assets.darkAtlas = img;
  else assets.lightAtlas = img;
  return img;
}

function getSharedField(N: number, name: CopilotShape): Float32Array {
  'worklet';
  const assets = getSharedCopilotAssets();
  if (!assets.fieldsByN) assets.fieldsByN = {};
  let map = assets.fieldsByN[N];
  if (!map) {
    map = {};
    assets.fieldsByN[N] = map;
  }
  let f = map[name];
  if (!f) {
    f = buildCopilotPointField(name, N);
    map[name] = f;
  }
  return f;
}

function getSharedLut(N: number) {
  'worklet';
  const assets = getSharedCopilotAssets();
  if (!assets.lutByN) assets.lutByN = {};
  let lut = assets.lutByN[N];
  if (!lut) {
    const cosI = new Float32Array(N);
    const sinI = new Float32Array(N);
    const sin3I = new Float32Array(N);
    const sizeNoise = new Float32Array(N);
    const phaseShift = new Float32Array(N);
    const isEye = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      cosI[i] = 0.21 * Math.cos(i);
      sinI[i] = 0.21 * Math.sin(i);
      sin3I[i] = 0.5 * Math.sin(i * 3);
      sizeNoise[i] = 0.85 + 0.28 * Math.sin(i * 53.27);
      phaseShift[i] = (0.29 * (i % 71)) / 71;
      const fEye = ((i / N) * 2) % 1;
      isEye[i] = fEye >= 0.77 && fEye < 0.86 ? 1 : 0;
    }
    lut = { cosI, sinI, sin3I, sizeNoise, phaseShift, isEye };
    assets.lutByN[N] = lut;
  }
  return lut;
}

/**
 * Ultra-smooth 60 FPS GPU-instanced Skia Copilot particle sculpture:
 * - Single `canvas.drawAtlas` call with pre-rendered 10-shade AA circle sprite strip.
 * - Precomputed per-particle trig/noise lookup tables (0 trig calls inside hot loop).
 * - Automatically pauses when tab/screen is unfocused.
 */
export function CopilotParticles({
  shape,
  small = false,
  width,
  height,
  paused = false,
  style,
}: CopilotParticlesProps) {
  const { isDark, reduceMotion, isAppActive } = useTheme();
  const isFocused = useSafeIsFocused();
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

  const shouldAnimate = isAppActive && !paused && !reduceMotion && isFocused;
  const frameAccumMs = useSharedValue(0);

  useFrameCallback((fi) => {
    'worklet';
    const rawDt = fi.timeSincePreviousFrame ?? 16.67;
    const dt = rawDt > 50 ? 16.67 : rawDt;
    const nextAccum = frameAccumMs.value + dt;
    if (nextAccum >= 15.5) {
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
    const N = mini ? MINI_COUNT : HERO_COUNT;

    const cache = getCopilotCache();
    let st = cache[instanceId];
    const initialShape: CopilotShape =
      forcedIdx >= 0 ? SHAPE_NAMES[forcedIdx] : 'robot';

    if (!st || st.N !== N) {
      const first = getSharedField(N, initialShape);
      const cellRects = getCircleCellRects();
      const xforms: SkRSXform[] = new Array(N);
      const srcs: SkRect[] = new Array(N);
      for (let i = 0; i < N; i++) {
        xforms[i] = Skia.RSXform(0, 0, -9999, -9999);
        srcs[i] = cellRects[0];
      }
      const paint = Skia.Paint();
      paint.setAntiAlias(false);

      st = {
        N,
        from: new Float32Array(first),
        target: first,
        out: new Float32Array(first),
        currentName: initialShape,
        stampMs: now,
        xforms,
        srcs,
        paint,
        recorder: Skia.PictureRecorder(),
        boundsRect: Skia.XYWHRect(0, 0, 1, 1),
      };
      cache[instanceId] = st;
    }

    if (W <= 0 || H <= 0) {
      st.boundsRect.setXYWH(0, 0, 1, 1);
      st.recorder.beginRecording(st.boundsRect);
      return st.recorder.finishRecordingAsPicture();
    }

    const sprite = getCircleAtlasSprite(isDarkMode);
    if (!sprite) {
      st.boundsRect.setXYWH(0, 0, W, H);
      st.recorder.beginRecording(st.boundsRect);
      return st.recorder.finishRecordingAsPicture();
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
      st.target = getSharedField(N, desiredName);
      st.stampMs = now;
    }

    const phase = reduced ? 1 : (now - st.stampMs) / (mini ? 435 : 1180);
    const phaseScaled = phase * 1.29;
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
    const xforms = st.xforms;
    const srcs = st.srcs;
    const cellRects = getCircleCellRects();
    const { cosI, sinI, sin3I, sizeNoise, phaseShift, isEye } = getSharedLut(N);

    const logicalH = mini ? 180 : 480;
    const logicalW = mini ? 180 : 620;
    const fitScale = Math.min(W / logicalW, H / logicalH);
    const drawH = logicalH * fitScale;
    // Slight diameter compensation preserves exact lush dot density with 1,100 GPU-instanced circles
    const diameterBase = 2 * (mini ? 2.95 : 2.68) * fitScale;
    const baseScale = (mini ? 0.43 : 0.412) * drawH;
    const centerX = W * 0.5;
    const centerY = H * (0.51 + 0.024 * Math.sin(s * 2.2));
    const modCycle = s % 3.45;
    const isRobotBlinkWindow = name === 'robot' && modCycle > 1.8 && modCycle < 1.96;
    const shimmerPhase = s * 2;
    const settled = phaseScaled >= 1.29;

    for (let i = 0; i < N; i++) {
      const idx = i * 4;
      let px: number;
      let py: number;
      let pz: number;
      let u = 1;
      const b = target[idx + 3];

      if (settled) {
        px = target[idx];
        py = target[idx + 1];
        pz = target[idx + 2];
        out[idx] = px;
        out[idx + 1] = py;
        out[idx + 2] = pz;
        out[idx + 3] = b;
      } else {
        u = smoothstep(phaseScaled - phaseShift[i]);
        px = from[idx] + (target[idx] - from[idx]) * u;
        py = from[idx + 1] + (target[idx + 1] - from[idx + 1]) * u;
        pz = from[idx + 2] + (target[idx + 2] - from[idx + 2]) * u;
        out[idx] = px;
        out[idx + 1] = py;
        out[idx + 2] = pz;
        out[idx + 3] = b;
      }

      const m = settled ? 0 : 4 * u * (1 - u);
      const x = m === 0 ? px : px + m * cosI[i];
      const y = m === 0 ? py : py + m * sinI[i];
      const z = m === 0 ? pz : pz + m * sin3I[i];

      const X = x * cy - z * sy;
      const Z = x * sy + z * cy;
      const Y = y * cx + Z * sx;

      const alpha = cap01(0.75 + Z * 0.41 + 0.14 * Math.sin(i * 16 + shimmerPhase));
      if (alpha <= 0.03) {
        xforms[i].set(0, 0, -9999, -9999);
        continue;
      }

      const scale = baseScale * (1 + 0.16 * Z);
      const diam = Math.max(1.0, diameterBase * (sizeNoise[i] + Z * 0.24) * b);
      const half = diam * 0.5;
      const drawY =
        isRobotBlinkWindow && u === 1 && isEye[i] === 1
          ? centerY + scale * (Y - y * 0.87)
          : centerY + scale * Y;
      const bucket = alpha >= 0.99 ? 9 : Math.max(0, Math.floor(alpha * 9.99));

      srcs[i] = cellRects[bucket];
      xforms[i].set(
        diam * INV_CIRCLE_SPRITE,
        0,
        centerX + scale * X - half,
        drawY - half
      );
    }

    st.boundsRect.setXYWH(0, 0, W, H);
    const canvas = st.recorder.beginRecording(st.boundsRect);
    canvas.drawAtlas(sprite, srcs, xforms, st.paint);
    return st.recorder.finishRecordingAsPicture();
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
