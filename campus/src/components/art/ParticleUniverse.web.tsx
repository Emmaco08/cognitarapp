import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { V11_DURATIONS } from '../../motion/v11Motion';
import { replayTravel, replayDissolve, replayFormation } from './particleMath';
import { CT_MARK_COUNT, CT_MARK_POINTS } from './logoPoints';
import { buildSceneTables, cap01, smoothstep, TAU } from './particleMath';
import type { ParticleUniverseProps } from './ParticleUniverse';

const WEB_PARTICLE_COUNT = 5100;

export function ParticleUniverse({
  chapter,
  opening = false,
  replay = false,
  targetX,
  targetY,
  fieldTop,
  fieldHeight,
  paused = false,
  restartNonce = 0,
  onOpeningReveal,
  onOpeningUnlock,
  onReplayDone,
  onSwipeChapter,
  onCanvasReady,
}: ParticleUniverseProps) {
  const { isDark, reduceMotion } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<{
    move: (next: number, prev: number) => void;
    restart: () => void;
    chapter: number;
    isDark: boolean;
    fieldTop?: number;
    fieldHeight?: number;
    targetX?: number;
    targetY?: number;
    paused: boolean;
    onOpeningReveal?: () => void;
    onOpeningUnlock?: () => void;
    onReplayDone?: () => void;
    onSwipeChapter?: (delta: -1 | 1) => void;
  } | null>(null);

  // Check QA deterministic snapshot flag on web (?qa=1)
  const isQa =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('qa') === '1';

  useEffect(() => {
    if (stateRef.current) {
      const prev = stateRef.current.chapter;
      stateRef.current.isDark = isDark;
      stateRef.current.fieldTop = fieldTop;
      stateRef.current.fieldHeight = fieldHeight;
      stateRef.current.targetX = targetX;
      stateRef.current.targetY = targetY;
      stateRef.current.paused = paused;
      stateRef.current.onOpeningReveal = onOpeningReveal;
      stateRef.current.onOpeningUnlock = onOpeningUnlock;
      stateRef.current.onReplayDone = onReplayDone;
      stateRef.current.onSwipeChapter = onSwipeChapter;
      if (chapter !== prev) {
        stateRef.current.chapter = chapter;
        stateRef.current.move(chapter, prev);
      }
    }
  }, [
    chapter,
    isDark,
    fieldTop,
    fieldHeight,
    targetX,
    targetY,
    paused,
    onOpeningReveal,
    onOpeningUnlock,
    onReplayDone,
    onSwipeChapter,
  ]);

  useEffect(() => {
    if (restartNonce > 0 && stateRef.current) {
      stateRef.current.restart();
    }
  }, [restartNonce]);

  useEffect(() => {
    onCanvasReady?.(canvasRef.current);
    return () => {
      onCanvasReady?.(null);
    };
  }, [onCanvasReady]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const N = WEB_PARTICLE_COUNT;
    const tables = buildSceneTables(N);
    const pos = new Float32Array(N * 3);
    const from = new Float32Array(N * 3);
    const { noise, globe, book, lock } = tables;

    let time = performance.now();
    let begin = time;
    let change = time;
    let phase = chapter;
    const staticMode = reduceMotion || isQa;
    let mode: 'idle' | 'start' | 'morph' =
      (opening || replay) && !staticMode ? 'start' : 'idle';
    let last = 0;
    let px = 0;
    let py = 0;
    let tx = 0;
    let ty = 0;
    let tapped = -10000;
    let dir = 1;
    let revealed = !opening || staticMode;
    let replayDone = false;
    let rafId = 0;
    let width = 0;
    let height = 0;
    let swipeStart: { x: number; y: number } | null = null;

    if (staticMode) {
      if (opening) {
        onOpeningReveal?.();
        onOpeningUnlock?.();
      }
      if (replay && onReplayDone) onReplayDone();
    }

    const resize = () => {
      width = canvas.clientWidth || 390;
      height = canvas.clientHeight || 844;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    resize();

    const api = {
      chapter,
      isDark,
      fieldTop,
      fieldHeight,
      targetX,
      targetY,
      paused,
      onOpeningReveal,
      onOpeningUnlock,
      onReplayDone,
      onSwipeChapter,
      move(n: number, prev: number) {
        if (mode === 'start' && !revealed) {
          revealed = true;
          api.onOpeningReveal?.();
          api.onOpeningUnlock?.();
        }
        phase = n;
        dir = n > prev ? 1 : -1;
        change = performance.now();
        from.set(pos);
        mode = 'morph';
        if (staticMode) paint(change + 1300);
      },
      restart() {
        mode = 'start';
        begin = performance.now();
        revealed = false;
        replayDone = false;
      },
    };
    stateRef.current = api;

    const aim = (e: PointerEvent) => {
      const b = canvas.getBoundingClientRect();
      if (!b.width || !b.height) return;
      tx = (e.clientX - b.left) / b.width - 0.5;
      ty = (e.clientY - b.top) / b.height - 0.5;
    };

    const onPointerDown = (e: PointerEvent) => {
      aim(e);
      tapped = performance.now();
      swipeStart = { x: e.clientX, y: e.clientY };
    };
    const onPointerMove = (e: PointerEvent) => aim(e);
    const onPointerUp = (e: PointerEvent) => {
      tx = 0;
      ty = 0;
      if (swipeStart && api.onSwipeChapter) {
        const dx = e.clientX - swipeStart.x;
        const dy = e.clientY - swipeStart.y;
        if (Math.abs(dx) > 44 && Math.abs(dy) < 70) {
          api.onSwipeChapter(dx < 0 ? 1 : -1);
        }
      }
      swipeStart = null;
    };
    const onPointerReset = () => {
      tx = 0;
      ty = 0;
      swipeStart = null;
    };

    if (!replay) {
      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerup', onPointerUp);
      canvas.addEventListener('pointerleave', onPointerReset);
      canvas.addEventListener('pointercancel', onPointerReset);
    }

    function paint(now: number) {
      if (!canvas || !ctx) return;
      if (!staticMode) {
        rafId = requestAnimationFrame(paint);
      }
      if (api.paused) return;
      if (
        !staticMode &&
        now - last < (mode === 'idle' && now - tapped > 1600 ? 30 : 15)
      ) {
        return;
      }
      last = now;
      if (width !== canvas.clientWidth || height !== canvas.clientHeight) {
        resize();
      }
      if (!width || !height) return;

      const isOpening = mode === 'start';
      const age = (now - begin) / 1000;
      const secs = staticMode ? 0.001 : (now - time) / 1000;

      if (replay && age * 1000 >= V11_DURATIONS.launchEnd) {
        if (!replayDone) {
          replayDone = true;
          api.onReplayDone?.();
        }
        cancelAnimationFrame(rafId);
        return;
      }
      if (isOpening && !replay && age >= 2.22 && !revealed) {
        revealed = true;
        api.onOpeningReveal?.();
        api.onOpeningUnlock?.();
      }
      if (isOpening && !replay && age >= 3.98) mode = 'idle';
      if (mode === 'morph' && now - change > 1260) mode = 'idle';

      const a = isOpening ? smoothstep((age - 2.18) / 1.56) : 1;
      const fTop = api.fieldTop ?? 70;
      const fHeight = api.fieldHeight ?? Math.max(200, height * 0.44);
      const cx = width * 0.5;
      const cy = replay ? height * 0.5 : fTop + fHeight * 0.5;
      const unit = Math.min(width * 0.332, fHeight * 0.405);
      const center = cy + (isOpening && !replay ? (height * 0.5 - cy) * (1 - a) : 0);

      const tgtX = api.targetX ?? width * 0.5;
      const tgtY = api.targetY ?? height * 0.25;

      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = api.isDark ? '#ffffff' : '#0b0b0b';

      px += (tx - px) * 0.085;
      py += (ty - py) * 0.085;
      const rx = Math.sin(secs * 0.73) * 0.14 + py * 0.76;
      const ry = Math.sin(secs * 0.65) * 0.26 + px * 1.18;
      const spin = secs * 0.24 + px * 1.55;
      const c = Math.cos(spin);
      const s = Math.sin(spin);
      const wave = (now - tapped) / 1000;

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

        if (replay) {
          x = Math.cos(u * TAU) * 0.5;
          y = Math.sin(u * TAU) * 0.5;
          alpha = 0;
        } else if (phase === 0) {
          if (j < 4200) {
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
            sz =
              z < 0
                ? 0.74
                : 1.1 + v * 0.53 + Math.pow(Math.max(0, Math.sin(gy * 3 + secs * 2.1)), 22) * 0.62;
          } else {
            const h = Math.floor((j - 4200) / 300);
            const q = ((j % 300) / 300) * TAU + secs * (0.28 + h * 0.12);
            x = (1.25 + h * 0.052) * Math.cos(q);
            y = Math.sin(q) * (0.22 + h * 0.11);
            z = Math.sin(q) * 1.26;
            const rot = h * 0.21 - 0.28 + rx;
            const xx = x * Math.cos(rot) - y * Math.sin(rot);
            y = y * Math.cos(rot) + x * Math.sin(rot);
            x = xx;
            alpha = z < 0 && x * x + y * y < 1 ? 0.05 : 0.68;
            sz = j % 300 === 0 ? 5 : 1 + 0.6 * r;
          }
          const tilt = -0.32 + rx;
          const xx = x * Math.cos(tilt) - y * Math.sin(tilt);
          y = x * Math.sin(tilt) + y * Math.cos(tilt);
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
          if (l === 1 || l === 2) {
            const theta = (0.5 + 0.5 * Math.sin(secs * 1.32 + l * 0.74)) * 0.96;
            x *= Math.cos(theta);
            y -= Math.sin(theta) * f * 0.82;
          }
          y += x * 0.115;
          alpha = l ? 0.68 : 0.98;
          sz = l ? 1.22 : 1.52;
        } else if (phase === 2) {
          const bar = j % 5;
          const row = Math.floor(j / 5);
          const h = [0.64, 1.13, 0.89, 1.55, 1.94][bar] * (0.93 + 0.07 * Math.sin(secs * 2.4 - bar));
          x = (bar - 2) * 0.45 + ((row % 20) / 19 - 0.5) * 0.31;
          y = 0.88 - h * (Math.floor(row / 20) / 50);
          z = 0.26 * (r - 0.5);
          alpha = 0.4 + bar * 0.14;
          sz = 1.75;
        } else if (phase === 3) {
          const t = ((j % 170) * TAU) / 170 + secs * 0.32;
          const b = (Math.floor(j / 170) * TAU) / 30;
          const d = 0.805 + 0.286 * Math.cos(b + 3 * t + secs);
          x = d * Math.cos(t);
          y = d * Math.sin(t) + 0.12 * Math.cos(3 * t - secs);
          z = 0.52 * Math.sin(b + 3 * t + secs);
          alpha = 0.58 + z * 0.72;
          sz = 1.57 + z * 0.58;
        } else if (phase === 4) {
          const sdir = j % 2 ? 1 : -1;
          const t = (j % 255) * 0.02464 + secs * 0.87 * sdir;
          const aBand = Math.floor(j / 255) * 0.13;
          x = Math.cos(t) * 1.13;
          y = 0.56 * Math.sin(2 * t + aBand * 0.31);
          z = 0.5 * Math.sin(t) + 0.2 * Math.cos(aBand * 2);
          alpha = 0.6 + 0.4 * Math.sin(t * 2 + secs);
          sz = 1.5 + 0.75 * Math.cos(t + secs);
        } else {
          x = lock[m];
          y = lock[m + 1];
          z = lock[m + 2];
          if (j < 1550) y -= 0.12 * (0.5 + 0.5 * Math.sin(secs * 1.9));
          y += 0.09;
          alpha = z < -0.1 ? 0.22 : 0.88;
          sz = 1.35;
        }

        if (phase !== 0 && !replay) {
          const turn = ry + 0.17;
          const xx = x * Math.cos(turn) + z * Math.sin(turn);
          z = z * Math.cos(turn) - x * Math.sin(turn);
          x = xx;
          y -= z * (rx + 0.13);
        }

        if (wave < 1.42 && !staticMode && !replay) {
          const dist = Math.hypot(x - px * 3, y - py * 3);
          const force = 0.17 * Math.exp(-36 * (dist - wave * 2) ** 2) * (1 - wave / 1.42);
          x += force * (x - px * 3);
          y += force * (y - py * 3);
          sz += force * 5;
        }

        if (!staticMode && !replay && j % 11 === 0) {
          const sparkle = Math.pow(Math.max(0, Math.cos(secs * 2 + u * TAU)), 38);
          sz += sparkle * 1.55;
          alpha += sparkle * 0.36;
        }

        if (mode === 'morph' || isOpening) {
          const b = isOpening
            ? replay
              ? replayDissolve(age, u)
              : smoothstep((age - 2.16 - u * 0.36) / 1.42)
            : smoothstep(((now - change) / 1000 - u * 0.32) / 0.86);
          let ax = from[m];
          let ay = from[m + 1];
          let az = from[m + 2];
          if (isOpening) {
            const ptIdx = Math.floor(r * CT_MARK_COUNT) * 2;
            const ptX = CT_MARK_POINTS[ptIdx];
            const ptY = CT_MARK_POINTS[ptIdx + 1];
            const t = replay ? replayFormation(age, u) : smoothstep((age - 0.34 * u) / 1.42);
            const theta = w * TAU + (1 - t) * 1.6;
            const dist = (1 - t) * (2.9 * v + 0.75);
            ax = ptX * 1.04 + dist * Math.cos(theta);
            ay = ptY * 1.04 + dist * Math.sin(theta);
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
          x = ax * (1 - b) + x * b + dir * (w - 0.5) * 1.36 * spread;
          y = ay * (1 - b) + y * b + (v - 0.5) * 1.95 * spread;
          z = az * (1 - b) + z * b;
        }

        pos[m] = x;
        pos[m + 1] = y;
        pos[m + 2] = z;

        const depth = 1 + z * 0.085;
        const size = sz * depth;
        ctx.globalAlpha = cap01(alpha);
        if (replay) {
          const f = replayTravel(age);
          ctx.fillRect(
            cx + (tgtX - cx) * f + x * unit * depth * (1 - f * 0.84),
            center + (tgtY - center) * f + y * unit * depth * (1 - f * 0.84),
            size,
            size
          );
        } else {
          ctx.fillRect(cx + x * unit * depth, center + y * unit * depth, size, size);
        }
      }
      ctx.globalAlpha = 1;
    }

    if (staticMode) {
      paint(time + 1);
    } else {
      rafId = requestAnimationFrame(paint);
    }

    return () => {
      cancelAnimationFrame(rafId);
      if (!replay) {
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', onPointerUp);
        canvas.removeEventListener('pointerleave', onPointerReset);
        canvas.removeEventListener('pointercancel', onPointerReset);
      }
    };
  }, [replay, opening, reduceMotion, isQa]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={replay ? 'none' : 'auto'}>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          display: 'block',
          touchAction: 'pan-y',
        }}
      />
    </View>
  );
}
