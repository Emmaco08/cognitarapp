import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Canvas, Picture, Skia, createPicture } from '@shopify/react-native-skia';
import type { SkPaint, SkPicture } from '@shopify/react-native-skia';
import {
  runOnJS,
  runOnUI,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useTheme } from '../../theme/ThemeContext';
import { CT_MARK_COUNT, CT_MARK_POINTS } from './logoPoints';
import {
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
  onReplayDone?: () => void;
  onSwipeChapter?: (delta: -1 | 1) => void;
  onCanvasReady?: (canvas: unknown) => void;
}

interface NativeSceneState {
  tables: SceneTables;
  pos: Float32Array;
  from: Float32Array;
  paints: SkPaint[];
  paintDark: boolean;
  lastPhase: number;
  lastRestart: number;
  px: number;
  py: number;
  lastFrameMs: number;
  revealed: boolean;
  replayEnded: boolean;
}

const NATIVE_PARTICLE_COUNT = 4200;
let nextInstanceId = 1;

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

function buildPaints(isDark: boolean): SkPaint[] {
  'worklet';
  const paints: SkPaint[] = [];
  const baseColor = Skia.Color(isDark ? '#ffffff' : '#0b0b0b');
  for (let b = 0; b < 10; b++) {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setColor(baseColor);
    p.setAlphaf((b + 1) / 10);
    paints.push(p);
  }
  return paints;
}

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
  onReplayDone,
  onSwipeChapter,
}: ParticleUniverseProps) {
  const { isDark, reduceMotion, isAppActive } = useTheme();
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

  // If reduced motion is active, fire reveal/done immediately so UI is never hidden
  useEffect(() => {
    if (reduceMotion) {
      if (opening && onOpeningReveal) onOpeningReveal();
      if (replay && onReplayDone) onReplayDone();
    }
  }, [reduceMotion, opening, replay, onOpeningReveal, onReplayDone]);

  // Cleanup UI-thread cache on unmount
  useEffect(() => {
    return () => {
      runOnUI((id: number) => {
        'worklet';
        const cache = getCache();
        delete cache[id];
      })(instanceId);
    };
  }, [instanceId]);

  const revealRef = useRef(onOpeningReveal);
  const replayDoneRef = useRef(onReplayDone);
  const swipeRef = useRef(onSwipeChapter);
  revealRef.current = onOpeningReveal;
  replayDoneRef.current = onReplayDone;
  swipeRef.current = onSwipeChapter;

  const notifyReveal = React.useCallback(() => {
    revealRef.current?.();
  }, []);

  const notifyReplayDone = React.useCallback(() => {
    replayDoneRef.current?.();
  }, []);

  const notifySwipe = React.useCallback((delta: -1 | 1) => {
    swipeRef.current?.(delta);
  }, []);

  const shouldAnimate = isAppActive && !paused && !reduceMotion;
  const frameAccumMs = useSharedValue(0);

  useFrameCallback((frameInfo) => {
    'worklet';
    const rawDt = frameInfo.timeSincePreviousFrame ?? 16.67;
    const dt = rawDt > 64 ? 16.67 : rawDt;
    const nextAccum = frameAccumMs.value + dt;
    const idleInterval =
      modeSV.value === 0 && clockMs.value - tappedMs.value > 1600 ? 30 : 15;
    if (nextAccum >= idleInterval) {
      clockMs.value += nextAccum;
      frameAccumMs.value = 0;
    } else {
      frameAccumMs.value = nextAccum;
    }
  }, shouldAnimate);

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
    if (!st) {
      const tables = buildSceneTables(NATIVE_PARTICLE_COUNT);
      st = {
        tables,
        pos: new Float32Array(NATIVE_PARTICLE_COUNT * 3),
        from: new Float32Array(NATIVE_PARTICLE_COUNT * 3),
        paints: buildPaints(isDarkMode),
        paintDark: isDarkMode,
        lastPhase: phase,
        lastRestart: restartVal,
        px: 0,
        py: 0,
        lastFrameMs: -100,
        revealed: false,
        replayEnded: false,
      };
      cache[instanceId] = st;
    }

    if (st.paintDark !== isDarkMode) {
      st.paints = buildPaints(isDarkMode);
      st.paintDark = isDarkMode;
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
      return createPicture(() => {}, { width: 1, height: 1 });
    }

    const mode = modeSV.value;
    const isOpening = mode === 1 && !reduced;
    const age = (now - beginMs.value) / 1000;
    const secs = reduced ? 0.001 : now / 1000;

    if (isReplay && isOpening && age > 2.02) {
      if (!st.replayEnded) {
        st.replayEnded = true;
        runOnJS(notifyReplayDone)();
      }
      return createPicture(() => {}, { width, height });
    }

    if (isOpening && !isReplay && age > 1.19 && !st.revealed) {
      st.revealed = true;
      runOnJS(notifyReveal)();
    }
    if (isOpening && !isReplay && age > 2.43) {
      modeSV.value = 0;
    }
    if (mode === 2 && (now - changeMs.value > 1260 || reduced)) {
      modeSV.value = 0;
    }

    const activeMode = modeSV.value;
    const a = activeMode === 1 ? smoothstep((age - 1.15) / 1.06) : 1;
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
    const dir = dirSV.value;
    const tilt = -0.32 + rx;
    const cosTilt = Math.cos(tilt);
    const sinTilt = Math.sin(tilt);
    const turn = ry + 0.17;
    const cosTurn = Math.cos(turn);
    const sinTurn = Math.sin(turn);
    const rxShift = rx + 0.13;

    const { N, noise, globe, book, lock } = st.tables;
    const pos = st.pos;
    const from = st.from;
    const paints = st.paints;

    const globeBody = Math.round((4200 / 5100) * N);
    const ringPerOrbit = Math.max(1, Math.floor((N - globeBody) / 3));
    const lockShackle = Math.round((1550 / 5100) * N);
    const rowsPerBar = Math.floor(N / 5);
    const barCols = 20;
    const barMaxRow = Math.max(1, Math.floor(rowsPerBar / barCols) - 1);
    const torusSegs = 170;
    const torusRings = Math.max(1, Math.floor(N / torusSegs));
    const infSegs = 255;
    const infBands = Math.max(1, Math.floor(N / infSegs));

    // Precompute bar heights once per frame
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

    const replayFactor = isReplay ? smoothstep((age - 0.9) / 0.88) : 0;
    const sizeBoost = 1.16;

    return createPicture(
      (canvas) => {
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

          if (isReplay) {
            x = Math.cos(u * TAU) * 0.5;
            y = Math.sin(u * TAU) * 0.5;
            alpha = 0;
          } else if (phase === 0) {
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
              const waveGlow = Math.max(0, Math.sin(gy * 3 + secs * 2.1));
              sz = z < 0 ? 0.74 : 1.1 + v * 0.53 + Math.pow(waveGlow, 22) * 0.62;
            } else {
              const idx = j - globeBody;
              const h = Math.min(2, Math.floor(idx / ringPerOrbit));
              const local = idx % ringPerOrbit;
              const q = (local / ringPerOrbit) * TAU + secs * (0.28 + h * 0.12);
              x = (1.25 + h * 0.052) * Math.cos(q);
              y = Math.sin(q) * (0.22 + h * 0.11);
              z = Math.sin(q) * 1.26;
              const rot = h * 0.21 - 0.28 + rx;
              const cr = Math.cos(rot);
              const sr = Math.sin(rot);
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
            const f = Math.abs(bxx);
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
            const row = Math.floor(j / 5);
            const h = bar === 0 ? bH0 : bar === 1 ? bH1 : bar === 2 ? bH2 : bar === 3 ? bH3 : bH4;
            x = (bar - 2) * 0.45 + ((row % barCols) / (barCols - 1) - 0.5) * 0.31;
            y = 0.88 - h * (Math.floor(row / barCols) / barMaxRow);
            z = 0.26 * (r - 0.5);
            alpha = 0.4 + bar * 0.14;
            sz = 1.75;
          } else if (phase === 3) {
            const t = ((j % torusSegs) * TAU) / torusSegs + secs * 0.32;
            const b = (Math.floor(j / torusSegs) * TAU) / torusRings;
            const arg = b + 3 * t + secs;
            const d = 0.805 + 0.286 * Math.cos(arg);
            x = d * Math.cos(t);
            y = d * Math.sin(t) + 0.12 * Math.cos(3 * t - secs);
            z = 0.52 * Math.sin(arg);
            alpha = 0.58 + z * 0.72;
            sz = 1.57 + z * 0.58;
          } else if (phase === 4) {
            const streamDir = j % 2 ? 1 : -1;
            const t = (j % infSegs) * (TAU / infSegs) + secs * 0.87 * streamDir;
            const aBand = Math.floor(j / infSegs) * (2.6 / infBands);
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

          if (phase !== 0 && !isReplay) {
            const xx = x * cosTurn + z * sinTurn;
            z = z * cosTurn - x * sinTurn;
            x = xx;
            y -= z * rxShift;
          }

          if (wave > 0 && wave < 1.42 && !reduced && !isReplay) {
            const dx = x - px * 3;
            const dy = y - py * 3;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const dw = dist - wave * 2;
            const force = 0.17 * Math.exp(-36 * dw * dw) * (1 - wave / 1.42);
            x += force * dx;
            y += force * dy;
            sz += force * 5;
          }

          if (!reduced && !isReplay && j % 11 === 0) {
            const sp = Math.max(0, Math.cos(secs * 2 + u * TAU));
            const sparkle = Math.pow(sp, 38);
            sz += sparkle * 1.55;
            alpha += sparkle * 0.36;
          }

          if (activeMode === 2 || activeMode === 1) {
            const b =
              activeMode === 1
                ? isReplay
                  ? smoothstep((age - 0.91 - u * 0.18) / 0.82)
                  : smoothstep((age - 1.12 - u * 0.27) / 0.93)
                : smoothstep(((now - changeMs.value) / 1000 - u * 0.32) / 0.86);
            let ax = from[m];
            let ay = from[m + 1];
            let az = from[m + 2];
            if (activeMode === 1) {
              const ptIdx = Math.floor(r * CT_MARK_COUNT) * 2;
              const ptX = CT_MARK_POINTS[ptIdx];
              const ptY = CT_MARK_POINTS[ptIdx + 1];
              const t = smoothstep((age - 0.19 * u) / 0.72);
              const th = w * TAU + (1 - t) * 1.6;
              const dist = (1 - t) * (2.9 * v + 0.75);
              ax = ptX * 1.04 + dist * Math.cos(th);
              ay = ptY * 1.04 + dist * Math.sin(th);
              az = 0;
              alpha = (0.26 + 0.72 * t) * (1 - b) + alpha * b;
              sz = 1.35 * (1 - b) + sz * b;
            }
            const spread = Math.sin(b * Math.PI);
            x = ax * (1 - b) + x * b + dir * (w - 0.5) * 1.36 * spread;
            y = ay * (1 - b) + y * b + (v - 0.5) * 1.95 * spread;
            z = az * (1 - b) + z * b;
          }

          pos[m] = x;
          pos[m + 1] = y;
          pos[m + 2] = z;

          const clampedAlpha = cap01(alpha);
          if (clampedAlpha <= 0.02) continue;

          const depth = 1 + z * 0.085;
          const size = sz * depth * (isNode ? 1 : sizeBoost);
          const bucket = Math.min(9, Math.max(0, Math.floor(clampedAlpha * 9.99)));

          let drawX: number;
          let drawY: number;
          if (isReplay) {
            const scaleShrink = 1 - replayFactor * 0.84;
            drawX = cx + (tgtX - cx) * replayFactor + x * unit * depth * scaleShrink;
            drawY = center + (tgtY - center) * replayFactor + y * unit * depth * scaleShrink;
          } else {
            drawX = cx + x * unit * depth;
            drawY = center + y * unit * depth;
          }

          canvas.drawRect(
            Skia.XYWHRect(drawX - size * 0.5, drawY - size * 0.5, size, size),
            paints[bucket]
          );
        }
      },
      { width, height }
    );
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
