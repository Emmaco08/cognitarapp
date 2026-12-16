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
  buildV12PointField,
  createShuffledV12Bag,
  normalizeV12ParticleKey,
  smoothstep,
  V12_ART_NAMES,
  V12_WORK_GLYPHS,
  type V12ArtName,
  type V12ParticleKey,
} from './particleMath';

export interface CopilotParticlesProps {
  shape?: string;
  initialShape?: V12ArtName;
  morphNonce?: number;
  small?: boolean;
  width?: number;
  height?: number;
  paused?: boolean;
  deterministic?: boolean;
  onShapeChange?: (shape: V12ParticleKey) => void;
  style?: StyleProp<ViewStyle>;
}

const HERO_COUNT = 1600;
const MINI_COUNT = 380;
const SPRITE_SIZE = 12;
const SPRITE_STRIDE = 14;
const INV_SPRITE = 1 / SPRITE_SIZE;

const ALL_KEYS: readonly V12ParticleKey[] = [
  ...V12_ART_NAMES,
  ...V12_WORK_GLYPHS.filter((g) => !(V12_ART_NAMES as readonly string[]).includes(g)),
];

interface SharedV12Assets {
  darkAtlas?: SkImage | null;
  lightAtlas?: SkImage | null;
  cellRects?: SkHostRect[];
  fieldsByN?: Record<number, Record<string, Float32Array>>;
  lutByN?: Record<
    number,
    {
      cosJ: Float32Array;
      sinJ: Float32Array;
      cos3J: Float32Array;
    }
  >;
}

interface NativeV12State {
  N: number;
  from: Float32Array;
  target: Float32Array;
  out: Float32Array;
  currentKey: V12ParticleKey;
  bag: V12ArtName[];
  lastChangeMs: number;
  markMs: number;
  lastMorphNonce: number;
  xforms: SkRSXform[];
  srcs: SkRect[];
  paint: SkPaint;
  recorder: SkPictureRecorder;
  boundsRect: SkHostRect;
}

let nextCopilotId = 1;

function getSharedV12Assets(): SharedV12Assets {
  'worklet';
  const g = globalThis as unknown as {
    __ctV12CopilotAssets?: SharedV12Assets;
  };
  if (!g.__ctV12CopilotAssets) {
    g.__ctV12CopilotAssets = {};
  }
  return g.__ctV12CopilotAssets;
}

function getV12Cache(): Record<number, NativeV12State> {
  'worklet';
  const g = globalThis as unknown as {
    __ctV12CopilotCache?: Record<number, NativeV12State>;
  };
  if (!g.__ctV12CopilotCache) {
    g.__ctV12CopilotCache = {};
  }
  return g.__ctV12CopilotCache;
}

function getCellRects(): SkHostRect[] {
  'worklet';
  const assets = getSharedV12Assets();
  if (!assets.cellRects) {
    const rects: SkHostRect[] = new Array(12);
    for (let b = 0; b < 12; b++) {
      rects[b] = Skia.XYWHRect(
        b * SPRITE_STRIDE + 1,
        1,
        SPRITE_SIZE,
        SPRITE_SIZE
      );
    }
    assets.cellRects = rects;
  }
  return assets.cellRects;
}

function getAtlasSprite(isDark: boolean): SkImage | null {
  'worklet';
  const assets = getSharedV12Assets();
  if (isDark && assets.darkAtlas !== undefined) return assets.darkAtlas;
  if (!isDark && assets.lightAtlas !== undefined) return assets.lightAtlas;

  const w = SPRITE_STRIDE * 12;
  const h = SPRITE_STRIDE;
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
  paint.setColor(Skia.Color(isDark ? '#f6f6f6' : '#111111'));
  for (let b = 0; b < 12; b++) {
    paint.setAlphaf(0.09 + (0.91 * b) / 11);
    const x = b * SPRITE_STRIDE + 1;
    canvas.drawRect(Skia.XYWHRect(x, 1, SPRITE_SIZE, SPRITE_SIZE), paint);
  }

  const img = surface.makeImageSnapshot();
  if (isDark) assets.darkAtlas = img;
  else assets.lightAtlas = img;
  return img;
}

function getSharedField(N: number, key: V12ParticleKey): Float32Array {
  'worklet';
  const assets = getSharedV12Assets();
  if (!assets.fieldsByN) assets.fieldsByN = {};
  let map = assets.fieldsByN[N];
  if (!map) {
    map = {};
    assets.fieldsByN[N] = map;
  }
  let f = map[key];
  if (!f) {
    f = buildV12PointField(key, N);
    map[key] = f;
  }
  return f;
}

function getSharedLut(N: number) {
  'worklet';
  const assets = getSharedV12Assets();
  if (!assets.lutByN) assets.lutByN = {};
  let lut = assets.lutByN[N];
  if (!lut) {
    const cosJ = new Float32Array(N);
    const sinJ = new Float32Array(N);
    const cos3J = new Float32Array(N);
    for (let j = 0; j < N; j++) {
      cosJ[j] = 0.29 * Math.cos(j);
      sinJ[j] = 0.31 * Math.sin(j);
      cos3J[j] = 0.32 * Math.cos(j * 3);
    }
    lut = { cosJ, sinJ, cos3J };
    assets.lutByN[N] = lut;
  }
  return lut;
}

/**
 * V12 13-form + 15-glyph Skia particle sculpture (exact port of copilot/app/particles.js).
 * Single GPU-instanced `drawAtlas` call, ~38 Hz throttle, pauses cleanly when unfocused/backgrounded.
 */
export function CopilotParticles({
  shape,
  initialShape = 'robot',
  morphNonce = 0,
  small = false,
  width,
  height,
  paused = false,
  deterministic = false,
  style,
}: CopilotParticlesProps) {
  const { isDark, reduceMotion, isAppActive } = useTheme();
  const isFocused = useSafeIsFocused();
  const instanceId = useRef<number>(nextCopilotId++).current;

  const defaultW = width ?? (small ? 64 : 340);
  const defaultH = height ?? (small ? 64 : 204);

  const normalizedForced = shape ? normalizeV12ParticleKey(shape) : null;
  const forcedKeyIdx = normalizedForced ? ALL_KEYS.indexOf(normalizedForced) : -1;
  const initialIdx = Math.max(0, V12_ART_NAMES.indexOf(initialShape));

  const sizeSV = useSharedValue({ width: defaultW, height: defaultH });
  const darkSV = useSharedValue(isDark);
  const staticSV = useSharedValue(reduceMotion || deterministic);
  const smallSV = useSharedValue(small);
  const forcedIdxSV = useSharedValue(forcedKeyIdx);
  const initialIdxSV = useSharedValue(initialIdx);
  const morphNonceSV = useSharedValue(morphNonce);
  const clockMs = useSharedValue(0);

  const enterProgress = useSharedValue(small || reduceMotion || deterministic ? 1 : 0);

  useEffect(() => {
    sizeSV.value = { width: defaultW, height: defaultH };
  }, [defaultW, defaultH, sizeSV]);

  useEffect(() => {
    darkSV.value = isDark;
  }, [isDark, darkSV]);

  useEffect(() => {
    staticSV.value = reduceMotion || deterministic;
  }, [reduceMotion, deterministic, staticSV]);

  useEffect(() => {
    smallSV.value = small;
    forcedIdxSV.value = forcedKeyIdx;
    initialIdxSV.value = initialIdx;
  }, [small, forcedKeyIdx, initialIdx, smallSV, forcedIdxSV, initialIdxSV]);

  useEffect(() => {
    morphNonceSV.value = morphNonce;
  }, [morphNonce, morphNonceSV]);

  useEffect(() => {
    if (!small && !reduceMotion && !deterministic) {
      enterProgress.value = 0;
      enterProgress.value = withTiming(1, {
        duration: 500,
        easing: Easing.bezier(0.18, 0.84, 0.22, 1),
      });
    } else {
      enterProgress.value = 1;
    }
  }, [small, reduceMotion, deterministic, enterProgress]);

  useEffect(() => {
    return () => {
      runOnUI((id: number) => {
        'worklet';
        delete getV12Cache()[id];
      })(instanceId);
    };
  }, [instanceId]);

  const shouldAnimate = isAppActive && !paused && !reduceMotion && !deterministic && isFocused;
  const frameAccumMs = useSharedValue(0);

  const touchX = useSharedValue(0);
  const touchY = useSharedValue(0);
  const release = () => {
    touchX.value = withTiming(0, {duration:460});
    touchY.value = withTiming(0, {duration:460});
  };
  const frames = useFrameCallback((fi) => {
    'worklet';
    const rawDt = fi.timeSincePreviousFrame ?? 16.67;
    const dt = rawDt > 50 ? 16.67 : rawDt;
    const nextAccum = frameAccumMs.value + dt;
    // Match particles.js ~38 Hz cadence (26ms) to preserve display-rate scrolling
    if (nextAccum >= 26) {
      clockMs.value += nextAccum;
      frameAccumMs.value = 0;
    } else {
      frameAccumMs.value = nextAccum;
    }
  }, false);
  useEffect(() => { frames.setActive(shouldAnimate); }, [frames,shouldAnimate]);

  const picture = useDerivedValue<SkPicture>(() => {
    'worklet';
    const now = clockMs.value;
    const W = sizeSV.value.width;
    const H = sizeSV.value.height;
    const isDarkMode = darkSV.value;
    const staticMode = staticSV.value;
    const mini = smallSV.value;
    const fIdx = forcedIdxSV.value;
    const iIdx = initialIdxSV.value;
    const mNonce = morphNonceSV.value;
    const N = mini ? MINI_COUNT : HERO_COUNT;

    const cache = getV12Cache();
    let st = cache[instanceId];
    const startKey: V12ParticleKey =
      fIdx >= 0 ? ALL_KEYS[fIdx] : V12_ART_NAMES[iIdx % V12_ART_NAMES.length];

    if (!st || st.N !== N) {
      const first = getSharedField(N, startKey);
      const cellRects = getCellRects();
      const xforms: SkRSXform[] = new Array(N);
      const srcs: SkRect[] = new Array(N);
      for (let j = 0; j < N; j++) {
        xforms[j] = Skia.RSXform(0, 0, -9999, -9999);
        srcs[j] = cellRects[0];
      }
      const paint = Skia.Paint();
      paint.setAntiAlias(false);

      const startArt: V12ArtName = (V12_ART_NAMES as readonly string[]).includes(startKey)
        ? (startKey as V12ArtName)
        : 'robot';

      st = {
        N,
        from: new Float32Array(first),
        target: first,
        out: new Float32Array(first),
        currentKey: startKey,
        bag: createShuffledV12Bag(startArt, 714 + instanceId),
        lastChangeMs: now,
        markMs: now - 1800, // Start assembled on frame 1 (robot-first!)
        lastMorphNonce: mNonce,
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

    const sprite = getAtlasSprite(isDarkMode);
    if (!sprite) {
      st.boundsRect.setXYWH(0, 0, W, H);
      st.recorder.beginRecording(st.boundsRect);
      return st.recorder.finishRecordingAsPicture();
    }

    const triggerMorph = (nextKey: V12ParticleKey) => {
      if (st.currentKey === nextKey) return;
      st.from.set(st.out);
      st.currentKey = nextKey;
      st.target = getSharedField(N, nextKey);
      st.markMs = now;
    };

    if (fIdx >= 0) {
      triggerMorph(ALL_KEYS[fIdx]);
    } else if (!mini) {
      // Direct tap / center-nav re-tap advances +1 immediately
      if (mNonce !== st.lastMorphNonce) {
        st.lastMorphNonce = mNonce;
        const prevArt = (V12_ART_NAMES as readonly string[]).includes(st.currentKey)
          ? (st.currentKey as V12ArtName)
          : 'robot';
        st.bag.push(prevArt);
        const nextForm = st.bag.shift() || 'lotus';
        triggerMorph(nextForm);
        st.lastChangeMs = now;
      } else if (!staticMode && now - st.lastChangeMs > (st.currentKey === 'robot' ? 3200 : 3850)) {
        const prevArt = (V12_ART_NAMES as readonly string[]).includes(st.currentKey)
          ? (st.currentKey as V12ArtName)
          : 'robot';
        st.bag.push(prevArt);
        const nextForm = st.bag.shift() || 'lotus';
        triggerMorph(nextForm);
        st.lastChangeMs = now;
      }
    }

    const time = staticMode ? 1 : now * 0.001;
    const isFrontFacing = mini || st.currentKey === 'robot';
    const yaw = isFrontFacing ? 0.13 * Math.sin(time * 3) : 0.44 * Math.sin(time * 0.76);
    const tilt = isFrontFacing ? 0.12 * Math.cos(time * 2) : 0.42 * Math.sin(0.64 * time + 0.4);
    const roll = isFrontFacing ? 0 : time * 0.24 - 0.48;
    const dx = staticMode ? 0 : touchX.value;
    const dy = staticMode ? 0 : touchY.value;
    const robot = st.currentKey === 'robot';
    const blink = staticMode ? 1 : Math.min(1, .09 + Math.abs((time % 2.85) - 1.9)*10);
    const cs = Math.cos(yaw + dx*.42);
    const sn = Math.sin(yaw + dx*.42);
    const ct = Math.cos(tilt - dy*.28);
    const stilt = Math.sin(tilt - dy*.28);
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);

    const radius = mini ? H * 0.5 : Math.min(W * 0.32, H * 0.48);
    const phase = staticMode ? 1 : (now - st.markMs) / (mini ? 450 : 1080);
    const settled = phase * 1.38 >= 1.38;

    const from = st.from;
    const target = st.target;
    const out = st.out;
    const xforms = st.xforms;
    const srcs = st.srcs;
    const cellRects = getCellRects();
    const { cosJ, sinJ, cos3J } = getSharedLut(N);
    const halfW = W * 0.5;
    const halfH = H * 0.5;
    const sizeBoost = mini ? 1.15 : 1.38;

    for (let j = 0; j < N; j++) {
      const o = j * 6;
      const q = target[o + 3];
      const r = target[o + 4];
      let px: number;
      let py: number;
      let pz: number;
      let m = 0;

      if (settled) {
        px = target[o];
        py = target[o + 1];
        pz = target[o + 2];
        out[o] = px;
        out[o + 1] = py;
        out[o + 2] = pz;
      } else {
        const u = smoothstep(phase * 1.38 - 0.38 * q);
        m = 4 * u * (1 - u);
        px = from[o] + (target[o] - from[o]) * u;
        py = from[o + 1] + (target[o + 1] - from[o + 1]) * u;
        pz = from[o + 2] + (target[o + 2] - from[o + 2]) * u;
        out[o] = px;
        out[o + 1] = py;
        out[o + 2] = pz;
      }

      if (robot && settled && j >= .53*N && j < .675*N) {
        px += dx*.10;
        py = .018 + (py-.018)*blink + dy*.07;
      }
      const x = m === 0 ? px : px + m * cosJ[j];
      const y = m === 0 ? py : py + m * sinJ[j];
      const z = m === 0 ? pz : pz + m * cos3J[j];

      const ax = x * cs - z * sn;
      const az = x * sn + z * cs;
      const ay = y * ct - az * stilt;
      const depth = az * ct + y * stilt;

      const glintCos = Math.cos(time * 1.9 + ax * 4 + ay * 3);
      let glint = 0;
      if (glintCos > 0) {
        const g2 = glintCos * glintCos;
        const g4 = g2 * g2;
        glint = g4 * g4 * g4;
      }

      const R =
        radius *
        (1 + 0.12 * depth + (mini ? 0 : 0.024 * Math.sin(time * 2.1 + ay * 5)));
      const alphaRaw = (mini ? 0.7 : 0.51) + 0.59 * depth + 0.25 * glint;
      const alpha = alphaRaw < 0.09 ? 0.09 : alphaRaw > 1 ? 1 : alphaRaw;
      const size =
        (mini
          ? 1.45 + r * 0.5
          : 0.68 + 0.67 * r + depth * 0.37 + glint * 0.24) * sizeBoost;
      const clampedSize = size < 0.85 ? 0.85 : size;

      const drawX = halfW + R * (ax * cr - ay * sr);
      const drawY = halfH + (mini || staticMode ? 0 : 3*Math.sin(time*2.5)) + R * (ax * sr + ay * cr);
      const bucket = Math.min(11, Math.max(0, Math.floor(((alpha - 0.09) / 0.91) * 11.99)));

      srcs[j] = cellRects[bucket];
      xforms[j].set(clampedSize * INV_SPRITE, 0, drawX, drawY);
    }

    st.boundsRect.setXYWH(0, 0, W, H);
    const canvas = st.recorder.beginRecording(st.boundsRect);
    canvas.drawAtlas(sprite, srcs, xforms, st.paint);
    return st.recorder.finishRecordingAsPicture();
  });

  const enterStyle = useAnimatedStyle(() => {
    const p = enterProgress.value;
    return {
      opacity: 0.2 + 0.8 * p,
      transform: [{ translateY: (1 - p) * 14 }],
    };
  });

  return (
    <Animated.View
      pointerEvents={small ? 'none' : 'auto'}
      onTouchMove={({nativeEvent:e}) => {
        touchX.value = Math.max(-1,Math.min(1,2*e.locationX/defaultW-1));
        touchY.value = Math.max(-1,Math.min(1,2*e.locationY/defaultH-1));
      }}
      onTouchEnd={release}
      onTouchCancel={release}
      style={[
        { width: defaultW, height: defaultH, alignSelf: 'center' },
        enterStyle,
        style,
      ]}
    >
      <Canvas pointerEvents="none" style={{ width: '100%', height: '100%' }} onSize={sizeSV}>
        <Picture picture={picture} />
      </Canvas>
    </Animated.View>
  );
}
