import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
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
import {
  runOnJS,
  runOnUI,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useTheme } from '../../theme/ThemeContext';
import { V11_DURATIONS } from '../../motion/v11Motion';
import { replayTravel, replayDissolve, replayFormation } from './particleMath';
import { useSafeIsFocused } from '../../motion/useSafeIsFocused';
import { CT_MARK_COUNT, CT_MARK_POINTS } from './logoPoints';
import {
  buildReplayNoise,
  buildSceneTables,
  cap01,
  smoothstep,
  TAU,
  type SceneTables,
} from './particleMath';

export interface ParticleUniverseProps {
  chapter: number;
  opening?: boolean;
  replay?: boolean;
  targetX?: number;
  targetY?: number;
  fieldTop?: number;
  fieldHeight?: number;
  width?: number;
  height?: number;
  paused?: boolean;
  restartNonce?: number;
  onOpeningReveal?: () => void;
  onOpeningUnlock?: () => void;
  onReplayDone?: () => void;
  onSwipeChapter?: (delta: -1 | 1) => void;
  onCanvasReady?: (canvas: unknown) => void;
}

const NATIVE_PARTICLE_COUNT = 2000;
const REPLAY_PARTICLE_COUNT = 1200;
const SPRITE_SIZE = 16;
const SPRITE_STRIDE = 18;
const INV_SPRITE = 1 / SPRITE_SIZE;

interface SharedUniverseAssets {
  sceneTables?: SceneTables;
  replayNoise?: Float32Array;
  replayCos?: Float32Array;
  replaySin?: Float32Array;
  darkAtlas?: SkImage | null;
  lightAtlas?: SkImage | null;
  cellRects?: SkHostRect[];
}

interface NativeSceneState {
  N: number;
  isReplay: boolean;
  noise: Float32Array;
  tables: SceneTables | null;
  replayCos: Float32Array | null;
  replaySin: Float32Array | null;
  pos: Float32Array;
  from: Float32Array;
  // Precomputed logo point coordinates per particle (eliminates per-frame floor+lookup)
  markX: Float32Array;
  markY: Float32Array;
  // Reusable zero-allocation GPU atlas buffers
  xforms: SkRSXform[];
  srcs: SkRect[];
  paint: SkPaint;
  recorder: SkPictureRecorder;
  boundsRect: SkHostRect;
  lastPhase: number;
  lastRestart: number;
  px: number;
  py: number;
  revealed: boolean;
  replayEnded: boolean;
}

let nextInstanceId = 1;

function getSharedAssets(): SharedUniverseAssets {
  'worklet';
  const g = globalThis as unknown as {
    __ctUniverseAssets?: SharedUniverseAssets;
  };
  if (!g.__ctUniverseAssets) {
    g.__ctUniverseAssets = {};
  }
  return g.__ctUniverseAssets;
}

function getCache(): Record<number, NativeSceneState> {
  'worklet';
  const g = globalThis as unknown as {
    __ctUniverseCache?: Record<number, NativeSceneState>;
  };
  if (!g.__ctUniverseCache) {
    g.__ctUniverseCache = {};
  }
  return g.__ctUniverseCache;
}

function getCellRects(): SkHostRect[] {
  'worklet';
  const assets = getSharedAssets();
  if (!assets.cellRects) {
    const rects: SkHostRect[] = new Array(10);
    for (let b = 0; b < 10; b++) {
      rects[b] = Skia.XYWHRect(b * SPRITE_STRIDE + 1, 1, SPRITE_SIZE, SPRITE_SIZE);
    }
    assets.cellRects = rects;
  }
  return assets.cellRects;
}

function getAtlasSprite(isDark: boolean): SkImage | null {
  'worklet';
  const assets = getSharedAssets();
  if (isDark && assets.darkAtlas !== undefined) return assets.darkAtlas;
  if (!isDark && assets.lightAtlas !== undefined) return assets.lightAtlas;

  const w = SPRITE_STRIDE * 10;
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
  paint.setColor(Skia.Color(isDark ? '#ffffff' : '#0b0b0b'));
  for (let b = 0; b < 10; b++) {
    paint.setAlphaf((b + 1) / 10);
    canvas.drawRect(
      Skia.XYWHRect(b * SPRITE_STRIDE + 1, 1, SPRITE_SIZE, SPRITE_SIZE),
      paint
    );
  }
  const img = surface.makeImageSnapshot();
  if (isDark) assets.darkAtlas = img;
  else assets.lightAtlas = img;
  return img;
}

function createState(isReplay: boolean, phase: number, restartVal: number): NativeSceneState {
  'worklet';
  const assets = getSharedAssets();
  const N = isReplay ? REPLAY_PARTICLE_COUNT : NATIVE_PARTICLE_COUNT;

  let noise: Float32Array;
  let tables: SceneTables | null = null;
  let replayCos: Float32Array | null = null;
  let replaySin: Float32Array | null = null;

  if (isReplay) {
    if (!assets.replayNoise) {
      const rn = buildReplayNoise(N);
      const rc = new Float32Array(N);
      const rs = new Float32Array(N);
      for (let j = 0; j < N; j++) {
        const ang = rn[j * 4] * TAU;
        rc[j] = Math.cos(ang) * 0.5;
        rs[j] = Math.sin(ang) * 0.5;
      }
      assets.replayNoise = rn;
      assets.replayCos = rc;
      assets.replaySin = rs;
    }
    noise = assets.replayNoise;
    replayCos = assets.replayCos!;
    replaySin = assets.replaySin!;
  } else {
    if (!assets.sceneTables) {
      assets.sceneTables = buildSceneTables(N);
    }
    tables = assets.sceneTables;
    noise = tables.noise;
  }

  const markX = new Float32Array(N);
  const markY = new Float32Array(N);
  for (let j = 0; j < N; j++) {
    const r = noise[j * 4 + 3];
    const ptIdx = Math.floor(r * CT_MARK_COUNT) * 2;
    markX[j] = CT_MARK_POINTS[ptIdx] * 1.04;
    markY[j] = CT_MARK_POINTS[ptIdx + 1] * 1.04;
  }

  const cellRects = getCellRects();
  const xforms: SkRSXform[] = new Array(N);
  const srcs: SkRect[] = new Array(N);
  for (let j = 0; j < N; j++) {
    xforms[j] = Skia.RSXform(0, 0, -9999, -9999);
    srcs[j] = cellRects[0];
  }

  const paint = Skia.Paint();
  paint.setAntiAlias(false);

  return {
    N,
    isReplay,
    noise,
    tables,
    replayCos,
    replaySin,
    pos: new Float32Array(N * 3),
    from: new Float32Array(N * 3),
    markX,
    markY,
    xforms,
    srcs,
    paint,
    recorder: Skia.PictureRecorder(),
    boundsRect: Skia.XYWHRect(0, 0, 1, 1),
    lastPhase: phase,
    lastRestart: restartVal,
    px: 0,
    py: 0,
    revealed: false,
    replayEnded: false,
  };
}

/**
 * Ultra-smooth 60 FPS GPU-instanced Skia Particle Universe:
 * - Renders ALL particles in ONE single `canvas.drawAtlas` hardware draw call
 *   with ZERO per-frame JS/C++ heap allocations.
 * - Shares precomputed scene tables across instances (zero stutter on bridge/replay).
 * - Replaces expensive `Math.pow(x, 22)` / `Math.pow(x, 38)` with fast multiplication chains.
 * - Uses dedicated lightweight 1,200-dot replay path for LaunchOverlay cold boot.
 */
export function ParticleUniverse({
  chapter,
  opening = false,
  replay = false,
  targetX,
  targetY,
  fieldTop,
  fieldHeight,
  width: propWidth,
  height: propHeight,
  paused = false,
  restartNonce = 0,
  onOpeningReveal,
  onOpeningUnlock,
  onReplayDone,
  onSwipeChapter,
}: ParticleUniverseProps) {
  const { isDark, reduceMotion, isAppActive } = useTheme();
  const isFocused = useSafeIsFocused();
  const instanceId = useRef<number>(nextInstanceId++).current;

  const sizeSV = useSharedValue({
    width: propWidth ?? 390,
    height: propHeight ?? 844,
  });
  const chapterSV = useSharedValue(chapter);
  const darkSV = useSharedValue(isDark);
  const reduceSV = useSharedValue(reduceMotion);
  const openingSV = useSharedValue(opening || replay);
  const replaySV = useSharedValue(replay);
  const fieldTopSV = useSharedValue(fieldTop ?? -1);
  const fieldHeightSV = useSharedValue(fieldHeight ?? -1);
  const targetXSV = useSharedValue(targetX ?? -1);
  const targetYSV = useSharedValue(targetY ?? -1);
  const restartSV = useSharedValue(restartNonce);

  const clockMs = useSharedValue(0);
  const beginMs = useSharedValue(0);
  const changeMs = useSharedValue(-5000);
  // 0 = idle, 1 = start/opening, 2 = morph
  const modeSV = useSharedValue(opening || replay ? 1 : 0);
  const dirSV = useSharedValue(1);
  const txSV = useSharedValue(0);
  const tySV = useSharedValue(0);
  const tappedMs = useSharedValue(-10000);

  useEffect(() => {
    if (propWidth && propHeight) {
      sizeSV.value = { width: propWidth, height: propHeight };
    }
  }, [propWidth, propHeight, sizeSV]);

  useEffect(() => {
    chapterSV.value = chapter;
  }, [chapter, chapterSV]);

  useEffect(() => {
    darkSV.value = isDark;
  }, [isDark, darkSV]);

  useEffect(() => {
    reduceSV.value = reduceMotion;
  }, [reduceMotion, reduceSV]);

  useEffect(() => {
    openingSV.value = opening || replay;
    replaySV.value = replay;
  }, [opening, replay, openingSV, replaySV]);

  useEffect(() => {
    fieldTopSV.value = fieldTop ?? -1;
    fieldHeightSV.value = fieldHeight ?? -1;
  }, [fieldTop, fieldHeight, fieldTopSV, fieldHeightSV]);

  useEffect(() => {
    targetXSV.value = targetX ?? -1;
    targetYSV.value = targetY ?? -1;
  }, [targetX, targetY, targetXSV, targetYSV]);

  useEffect(() => {
    restartSV.value = restartNonce;
  }, [restartNonce, restartSV]);

  useEffect(() => {
    if (reduceMotion) {
      if (opening) {
        onOpeningReveal?.();
        onOpeningUnlock?.();
      }
      if (replay && onReplayDone) onReplayDone();
    }
  }, [reduceMotion, opening, replay, onOpeningReveal, onOpeningUnlock, onReplayDone]);

  useEffect(() => {
    return () => {
      runOnUI((id: number) => {
        'worklet';
        delete getCache()[id];
      })(instanceId);
    };
  }, [instanceId]);

  const revealRef = useRef(onOpeningReveal);
  const unlockRef = useRef(onOpeningUnlock);
  const replayDoneRef = useRef(onReplayDone);
  const swipeRef = useRef(onSwipeChapter);
  revealRef.current = onOpeningReveal;
  unlockRef.current = onOpeningUnlock;
  replayDoneRef.current = onReplayDone;
  swipeRef.current = onSwipeChapter;

  const notifyReveal = React.useCallback(() => {
    revealRef.current?.();
    unlockRef.current?.();
  }, []);

  const notifyReplayDone = React.useCallback(() => {
    replayDoneRef.current?.();
  }, []);

  const notifySwipe = React.useCallback((delta: -1 | 1) => {
    swipeRef.current?.(delta);
  }, []);

  const shouldAnimate = isAppActive && !paused && !reduceMotion && (replay || isFocused);
  const frameAccumMs = useSharedValue(0);

  // Smooth locked 60 FPS VSync clock (caps 120Hz phones cleanly at 60 FPS without choppy 30 FPS drops)
  const runtimeFrame = useFrameCallback((frameInfo) => {
    'worklet';
    const rawDt = frameInfo.timeSincePreviousFrame ?? 16.67;
    const dt = rawDt > 50 ? 16.67 : rawDt;
    const nextAccum = frameAccumMs.value + dt;
    if (nextAccum >= 15.5) {
      clockMs.value += nextAccum;
      frameAccumMs.value = 0;
    } else {
      frameAccumMs.value = nextAccum;
    }
  }, false);
  useEffect(() => {
    runtimeFrame.setActive(shouldAnimate);
    return () => runtimeFrame.setActive(false);
  }, [runtimeFrame, shouldAnimate]);

  const picture = useDerivedValue<SkPicture>(() => {
    'worklet';
    const now = clockMs.value;
    const width = sizeSV.value.width;
    const height = sizeSV.value.height;
    const isDarkMode = darkSV.value;
    const reduced = reduceSV.value;
    const isReplay = replaySV.value;
    const phase = chapterSV.value;
    const restartVal = restartSV.value;

    const cache = getCache();
    let st = cache[instanceId];
    if (!st || st.isReplay !== isReplay) {
      st = createState(isReplay, phase, restartVal);
      cache[instanceId] = st;
    }

    if (restartVal !== st.lastRestart) {
      st.lastRestart = restartVal;
      beginMs.value = now;
      modeSV.value = 1;
      st.revealed = false;
      st.replayEnded = false;
    }

    if (phase !== st.lastPhase) {
      if (modeSV.value === 1 && !st.revealed) {
        st.revealed = true;
        runOnJS(notifyReveal)();
      }
      dirSV.value = phase > st.lastPhase ? 1 : -1;
      st.lastPhase = phase;
      changeMs.value = now;
      st.from.set(st.pos);
      modeSV.value = 2;
    }

    if (width <= 0 || height <= 0) {
      st.boundsRect.setXYWH(0, 0, 1, 1);
      st.recorder.beginRecording(st.boundsRect);
      return st.recorder.finishRecordingAsPicture();
    }

    const mode = modeSV.value;
    const isOpening = mode === 1 && !reduced;
    const age = (now - beginMs.value) / 1000;
    const secs = reduced ? 0.001 : now / 1000;

    if (isReplay && isOpening && age * 1000 >= V11_DURATIONS.launchEnd) {
      if (!st.replayEnded) {
        st.replayEnded = true;
        runOnJS(notifyReplayDone)();
      }
      st.boundsRect.setXYWH(0, 0, width, height);
      st.recorder.beginRecording(st.boundsRect);
      return st.recorder.finishRecordingAsPicture();
    }

    if (isOpening && !isReplay && age >= 2.22 && !st.revealed) {
      st.revealed = true;
      runOnJS(notifyReveal)();
    }
    if (isOpening && !isReplay && age >= 3.98) {
      modeSV.value = 0;
    }
    if (mode === 2 && (now - changeMs.value > 1260 || reduced)) {
      modeSV.value = 0;
    }

    const sprite = getAtlasSprite(isDarkMode);
    if (!sprite) {
      st.boundsRect.setXYWH(0, 0, width, height);
      st.recorder.beginRecording(st.boundsRect);
      return st.recorder.finishRecordingAsPicture();
    }

    const activeMode = modeSV.value;
    const a = activeMode === 1 ? smoothstep((age - 2.18) / 1.56) : 1;
    const fTop = fieldTopSV.value >= 0 ? fieldTopSV.value : 70;
    const fHeight =
      fieldHeightSV.value > 0 ? fieldHeightSV.value : Math.max(200, height * 0.44);
    const cx = width * 0.5;
    const cy = isReplay ? height * 0.5 : fTop + fHeight * 0.5;
    const unit = Math.min(width * 0.332, fHeight * 0.405);
    const center = cy + (activeMode === 1 && !isReplay ? (height * 0.5 - cy) * (1 - a) : 0);

    const tgtX = targetXSV.value >= 0 ? targetXSV.value : width * 0.5;
    const tgtY = targetYSV.value >= 0 ? targetYSV.value : height * 0.25;

    st.px += (txSV.value - st.px) * 0.085;
    st.py += (tySV.value - st.py) * 0.085;

    const px = st.px;
    const py = st.py;
    const rx = Math.sin(secs * 0.73) * 0.14 + py * 0.76;
    const ry = Math.sin(secs * 0.65) * 0.26 + px * 1.18;
    const spin = secs * 0.24 + px * 1.55;
    const c = Math.cos(spin);
    const s = Math.sin(spin);
    const wave = (now - tappedMs.value) / 1000;
    const hasWave = wave > 0 && wave < 1.42 && !reduced && !isReplay;
    const waveAtten = hasWave ? 0.17 * (1 - wave / 1.42) : 0;
    const waveFront = wave * 2;
    const waveCx = px * 3;
    const waveCy = py * 3;
    const dir = dirSV.value;
    const tilt = -0.32 + rx;
    const cosTilt = Math.cos(tilt);
    const sinTilt = Math.sin(tilt);
    const turn = ry + 0.17;
    const cosTurn = Math.cos(turn);
    const sinTurn = Math.sin(turn);
    const rxShift = rx + 0.13;

    const N = st.N;
    const noise = st.noise;
    const pos = st.pos;
    const from = st.from;
    const markX = st.markX;
    const markY = st.markY;
    const xforms = st.xforms;
    const srcs = st.srcs;
    const cellRects = getCellRects();

    const replayFactor = isReplay ? replayTravel(age) : 0;
    const replayScaleShrink = 1 - replayFactor * 0.84;
    const replayBaseX = cx + (tgtX - cx) * replayFactor;
    const replayBaseY = center + (tgtY - center) * replayFactor;
    const replayUnit = unit * replayScaleShrink;

    // Fast path for LaunchOverlay replay (only renders #ct-mark -> avatar dissolve)
    if (isReplay) {
      const replayCos = st.replayCos!;
      const replaySin = st.replaySin!;
      const sizeBoost = 1.52;
      for (let j = 0; j < N; j++) {
        const n4 = j * 4;
        const u = noise[n4];
        const v = noise[n4 + 1];
        const w = noise[n4 + 2];

        const b = replayDissolve(age, u);
        const t = replayFormation(age, u);
        const holdShimmer = t * (1 - b) * (0.07 * Math.sin(age * 5.2 + u * TAU));
        const alpha = cap01((0.26 + 0.7 * t + holdShimmer) * (1 - b));
        if (alpha <= 0.02) {
          xforms[j].set(0, 0, -9999, -9999);
          continue;
        }

        const th = w * TAU + (1 - t) * 1.6;
        const dist = (1 - t) * (2.9 * v + 0.75);
        const ax = markX[j] + dist * Math.cos(th);
        const ay = markY[j] + dist * Math.sin(th);
        const spread = Math.sin(b * Math.PI);
        const x = ax * (1 - b) + replayCos[j] * b + dir * (w - 0.5) * 1.36 * spread;
        const y = ay * (1 - b) + replaySin[j] * b + (v - 0.5) * 1.95 * spread;

        const glint =
          j % 11 === 0
            ? 1 + 0.18 * Math.max(0, Math.cos(age * 4.4 + u * TAU)) * t * (1 - b)
            : 1;
        const size = (1.35 * glint * (1 - b) + 0.92 * b) * sizeBoost;
        const half = size * 0.5;
        const bucket = alpha >= 0.99 ? 9 : Math.max(0, Math.floor(alpha * 9.99));
        srcs[j] = cellRects[bucket];
        xforms[j].set(
          size * INV_SPRITE,
          0,
          replayBaseX + x * replayUnit - half,
          replayBaseY + y * replayUnit - half
        );
      }

      st.boundsRect.setXYWH(0, 0, width, height);
      const canvas = st.recorder.beginRecording(st.boundsRect);
      canvas.drawAtlas(sprite, srcs, xforms, st.paint);
      return st.recorder.finishRecordingAsPicture();
    }

    const tables = st.tables!;
    const globe = tables.globe;
    const book = tables.book;
    const lock = tables.lock;

    const densityScale = Math.sqrt(N / 5100);
    const globeBody = Math.round((4200 / 5100) * N);
    const ringPerOrbit = Math.max(1, Math.floor((N - globeBody) / 3));
    const lockShackle = Math.round((1550 / 5100) * N);
    const rowsPerBar = Math.floor(N / 5);
    const barCols = Math.max(10, Math.round(20 * densityScale));
    const barMaxRow = Math.max(1, Math.floor(rowsPerBar / barCols) - 1);
    const torusSegs = Math.max(70, Math.round(170 * densityScale));
    const torusRings = Math.max(1, Math.floor(N / torusSegs));
    const infSegs = Math.max(110, Math.round(255 * densityScale));
    const infBands = Math.max(1, Math.floor(N / infSegs));

    // Precompute frame-constant orbit rotations (3 orbits instead of 350 cos/sin calls)
    const r0 = -0.28 + rx;
    const cr0 = Math.cos(r0);
    const sr0 = Math.sin(r0);
    const r1 = 0.21 - 0.28 + rx;
    const cr1 = Math.cos(r1);
    const sr1 = Math.sin(r1);
    const r2 = 0.42 - 0.28 + rx;
    const cr2 = Math.cos(r2);
    const sr2 = Math.sin(r2);

    const bH0 = 0.64 * (0.93 + 0.07 * Math.sin(secs * 2.4));
    const bH1 = 1.13 * (0.93 + 0.07 * Math.sin(secs * 2.4 - 1));
    const bH2 = 0.89 * (0.93 + 0.07 * Math.sin(secs * 2.4 - 2));
    const bH3 = 1.55 * (0.93 + 0.07 * Math.sin(secs * 2.4 - 3));
    const bH4 = 1.94 * (0.93 + 0.07 * Math.sin(secs * 2.4 - 4));
    const lockBob = 0.12 * (0.5 + 0.5 * Math.sin(secs * 1.9));
    const bookTheta1 = (0.5 + 0.5 * Math.sin(secs * 1.32 + 0.74)) * 0.96;
    const bookCos1 = Math.cos(bookTheta1);
    const bookSin1 = Math.sin(bookTheta1);
    const bookTheta2 = (0.5 + 0.5 * Math.sin(secs * 1.32 + 1.48)) * 0.96;
    const bookCos2 = Math.cos(bookTheta2);
    const bookSin2 = Math.sin(bookTheta2);

    const morphElapsedSec = (now - changeMs.value) / 1000;
    const invRingPerOrbit = TAU / ringPerOrbit;
    const invTorusSegs = TAU / torusSegs;
    const invTorusRings = TAU / torusRings;
    const invInfSegs = TAU / infSegs;
    const invInfBands = 2.6 / infBands;
    const sizeBoost = 1.4;

    for (let j = 0; j < N; j++) {
      const n4 = j * 4;
      const u = noise[n4];
      const v = noise[n4 + 1];
      const w = noise[n4 + 2];
      const r = noise[n4 + 3];
      const m = j * 3;

      let x = 0;
      let y = 0;
      let z = 0;
      let alpha = 0.9;
      let sz = 0.92;
      let isNode = false;

      if (phase === 0) {
        if (j < globeBody) {
          const gx = globe[m];
          const gy = globe[m + 1];
          const gz = globe[m + 2];
          x = gx * c - gz * s;
          z = gz * c + gx * s;
          y = gy;
          const lift = 0.034 * Math.sin(gy * 8 + secs * 2.5 + 3 * x);
          y += lift;
          x *= 1 + lift;
          alpha = z < 0 ? 0.16 : 0.56 + 0.4 * w;
          if (z < 0) {
            sz = 0.74;
          } else {
            const wg = Math.sin(gy * 3 + secs * 2.1);
            let glow = 0;
            if (wg > 0.65) {
              // Fast x^22 via 5 multiplications (exact match for wg > 0.65, 0 below)
              const w2 = wg * wg;
              const w4 = w2 * w2;
              const w8 = w4 * w4;
              const w16 = w8 * w8;
              glow = w16 * w4 * w2;
            }
            sz = 1.1 + v * 0.53 + glow * 0.62;
          }
        } else {
          const idx = j - globeBody;
          const h = idx < ringPerOrbit ? 0 : idx < ringPerOrbit * 2 ? 1 : 2;
          const local = idx - h * ringPerOrbit;
          const q = local * invRingPerOrbit + secs * (0.28 + h * 0.12);
          const cq = Math.cos(q);
          const sq = Math.sin(q);
          x = (1.25 + h * 0.052) * cq;
          y = sq * (0.22 + h * 0.11);
          z = sq * 1.26;
          const cr = h === 0 ? cr0 : h === 1 ? cr1 : cr2;
          const sr = h === 0 ? sr0 : h === 1 ? sr1 : sr2;
          const xx = x * cr - y * sr;
          y = y * cr + x * sr;
          x = xx;
          alpha = z < 0 && x * x + y * y < 1 ? 0.05 : 0.68;
          if (local === 0) {
            sz = 5;
            isNode = true;
          } else {
            sz = 1 + 0.6 * r;
          }
        }
        const xx = x * cosTilt - y * sinTilt;
        y = x * sinTilt + y * cosTilt;
        x = xx;
      } else if (phase === 1) {
        const bxx = book[m];
        const g = book[m + 1];
        const l = book[m + 2];
        const f = bxx < 0 ? -bxx : bxx;
        const h = Math.sin(f * 2.85);
        x = bxx * 1.12;
        y =
          0.07 +
          g * 0.99 -
          0.38 * h -
          0.11 * f +
          l * 0.067 * f +
          0.04 * Math.cos(secs * 2 + f * 4 + g) * f;
        z = g * 1.32;
        if (l === 1) {
          x *= bookCos1;
          y -= bookSin1 * f * 0.82;
        } else if (l === 2) {
          x *= bookCos2;
          y -= bookSin2 * f * 0.82;
        }
        y += x * 0.115;
        alpha = l ? 0.68 : 0.98;
        sz = l ? 1.22 : 1.52;
      } else if (phase === 2) {
        const bar = j % 5;
        const row = (j - bar) / 5;
        const h = bar === 0 ? bH0 : bar === 1 ? bH1 : bar === 2 ? bH2 : bar === 3 ? bH3 : bH4;
        x = (bar - 2) * 0.45 + ((row % barCols) / (barCols - 1) - 0.5) * 0.31;
        y = 0.88 - h * (Math.floor(row / barCols) / barMaxRow);
        z = 0.26 * (r - 0.5);
        alpha = 0.4 + bar * 0.14;
        sz = 1.75;
      } else if (phase === 3) {
        const seg = j % torusSegs;
        const t = seg * invTorusSegs + secs * 0.32;
        const b = Math.floor(j / torusSegs) * invTorusRings;
        const arg = b + 3 * t + secs;
        const d = 0.805 + 0.286 * Math.cos(arg);
        x = d * Math.cos(t);
        y = d * Math.sin(t) + 0.12 * Math.cos(3 * t - secs);
        z = 0.52 * Math.sin(arg);
        alpha = 0.58 + z * 0.72;
        sz = 1.57 + z * 0.58;
      } else if (phase === 4) {
        const streamDir = j % 2 ? 1 : -1;
        const t = (j % infSegs) * invInfSegs + secs * 0.87 * streamDir;
        const aBand = Math.floor(j / infSegs) * invInfBands;
        x = Math.cos(t) * 1.13;
        y = 0.56 * Math.sin(2 * t + aBand * 0.31);
        z = 0.5 * Math.sin(t) + 0.2 * Math.cos(aBand * 2);
        alpha = 0.6 + 0.4 * Math.sin(t * 2 + secs);
        sz = 1.5 + 0.75 * Math.cos(t + secs);
      } else {
        x = lock[m];
        y = lock[m + 1];
        z = lock[m + 2];
        if (j < lockShackle) {
          y -= lockBob;
        }
        y += 0.09;
        alpha = z < -0.1 ? 0.22 : 0.88;
        sz = 1.35;
      }

      if (phase !== 0) {
        const xx = x * cosTurn + z * sinTurn;
        z = z * cosTurn - x * sinTurn;
        x = xx;
        y -= z * rxShift;
      }

      if (hasWave) {
        const dx = x - waveCx;
        const dy = y - waveCy;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const dw = dist - waveFront;
        const dw2 = dw * dw;
        if (dw2 < 0.18) {
          const force = waveAtten * Math.exp(-36 * dw2);
          x += force * dx;
          y += force * dy;
          sz += force * 5;
        }
      }

      if (!reduced && j % 11 === 0) {
        const sp = Math.cos(secs * 2 + u * TAU);
        if (sp > 0.78) {
          // Fast x^38 via 6 multiplications (zero for sp <= 0.78)
          const s2 = sp * sp;
          const s4 = s2 * s2;
          const s8 = s4 * s4;
          const s16 = s8 * s8;
          const s32 = s16 * s16;
          const sparkle = s32 * s4 * s2;
          sz += sparkle * 1.55;
          alpha += sparkle * 0.36;
        }
      }

      if (activeMode === 2 || activeMode === 1) {
        const b =
          activeMode === 1
            ? smoothstep((age - 2.16 - u * 0.36) / 1.42)
            : smoothstep((morphElapsedSec - u * 0.32) / 0.86);
        let ax = from[m];
        let ay = from[m + 1];
        let az = from[m + 2];
        if (activeMode === 1) {
          const t = smoothstep((age - 0.34 * u) / 1.42);
          const th = w * TAU + (1 - t) * 1.6;
          const dist = (1 - t) * (2.9 * v + 0.75);
          ax = markX[j] + dist * Math.cos(th);
          ay = markY[j] + dist * Math.sin(th);
          az = 0;
          const holdShimmer = t * (1 - b) * (0.07 * Math.sin(age * 5.2 + u * TAU));
          const glint =
            j % 11 === 0
              ? 1 + 0.18 * Math.max(0, Math.cos(age * 4.4 + u * TAU)) * t * (1 - b)
              : 1;
          alpha = (0.26 + 0.7 * t + holdShimmer) * (1 - b) + alpha * b;
          sz = 1.35 * glint * (1 - b) + sz * b;
        }
        const spread = Math.sin(b * Math.PI);
        const invB = 1 - b;
        x = ax * invB + x * b + dir * (w - 0.5) * 1.36 * spread;
        y = ay * invB + y * b + (v - 0.5) * 1.95 * spread;
        z = az * invB + z * b;
      }

      pos[m] = x;
      pos[m + 1] = y;
      pos[m + 2] = z;

      const clampedAlpha = cap01(alpha);
      if (clampedAlpha <= 0.02) {
        xforms[j].set(0, 0, -9999, -9999);
        continue;
      }

      const depth = 1 + z * 0.085;
      const size = sz * depth * (isNode ? 1 : sizeBoost);
      const half = size * 0.5;
      const bucket = clampedAlpha >= 0.99 ? 9 : Math.max(0, Math.floor(clampedAlpha * 9.99));
      const scaleDepth = unit * depth;

      srcs[j] = cellRects[bucket];
      xforms[j].set(
        size * INV_SPRITE,
        0,
        cx + x * scaleDepth - half,
        center + y * scaleDepth - half
      );
    }

    st.boundsRect.setXYWH(0, 0, width, height);
    const canvas = st.recorder.beginRecording(st.boundsRect);
    canvas.drawAtlas(sprite, srcs, xforms, st.paint);
    return st.recorder.finishRecordingAsPicture();
  });

  const gesture = useMemo(() => {
    const tap = Gesture.Tap().onEnd((e) => {
      'worklet';
      const w = sizeSV.value.width || 390;
      const h = sizeSV.value.height || 844;
      txSV.value = e.x / w - 0.5;
      tySV.value = e.y / h - 0.5;
      tappedMs.value = clockMs.value;
    });

    const pan = Gesture.Pan()
      .minDistance(4)
      .onBegin((e) => {
        'worklet';
        const w = sizeSV.value.width || 390;
        const h = sizeSV.value.height || 844;
        txSV.value = e.x / w - 0.5;
        tySV.value = e.y / h - 0.5;
        tappedMs.value = clockMs.value;
      })
      .onUpdate((e) => {
        'worklet';
        const w = sizeSV.value.width || 390;
        const h = sizeSV.value.height || 844;
        txSV.value = e.x / w - 0.5;
        tySV.value = e.y / h - 0.5;
      })
      .onEnd((e) => {
        'worklet';
        txSV.value = 0;
        tySV.value = 0;
        if (Math.abs(e.translationX) > 44 && Math.abs(e.translationY) < 70) {
          runOnJS(notifySwipe)(e.translationX < 0 ? 1 : -1);
        }
      })
      .onFinalize(() => {
        'worklet';
        txSV.value = 0;
        tySV.value = 0;
      });

    return Gesture.Simultaneous(tap, pan);
  }, [clockMs, notifySwipe, sizeSV, tappedMs, txSV, tySV]);

  const canvasNode = (
    <Canvas style={StyleSheet.absoluteFill} onSize={sizeSV}>
      <Picture picture={picture} />
    </Canvas>
  );

  if (replay) {
    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {canvasNode}
      </View>
    );
  }

  return (
    <GestureDetector gesture={gesture}>
      <View style={StyleSheet.absoluteFill}>{canvasNode}</View>
    </GestureDetector>
  );
}
