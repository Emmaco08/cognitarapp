import React, { useEffect, useRef } from 'react';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import {
  buildV12PointField,
  createShuffledV12Bag,
  normalizeV12ParticleKey,
  smoothstep,
  V12_ART_NAMES,
  type V12ArtName,
  type V12ParticleKey,
} from './particleMath';
import type { CopilotParticlesProps } from './CopilotParticles';

/**
 * Exact V12 Web HTML5 Canvas port of copilot/app/particles.js:
 * - 4,600 welcome points / 590 work points, seed 714
 * - 13 idle forms (robot-first on fresh mount, 4,800ms hold, 1,350ms morph)
 * - 15 work glyphs (450ms morph)
 * - DPR capped at 2, ~38 Hz cadence (26ms), gentle pointer tilt, deterministic QA mode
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
  onShapeChange,
  style,
}: CopilotParticlesProps) {
  const { isDark, reduceMotion } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const morphRef = useRef<((next: V12ParticleKey) => void) | null>(null);
  const advanceRef = useRef<(() => void) | null>(null);
  const tintRef = useRef(isDark ? '#f6f6f6' : '#111111');
  const pausedRef = useRef(paused);
  const onShapeChangeRef = useRef(onShapeChange);
  onShapeChangeRef.current = onShapeChange;

  const isQa =
    deterministic ||
    (typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('qa') === '1');

  const enterProgress = useSharedValue(small || reduceMotion || isQa ? 1 : 0);

  useEffect(() => {
    if (!small && !reduceMotion && !isQa) {
      enterProgress.value = 0;
      enterProgress.value = withTiming(1, {
        duration: 500,
        easing: Easing.bezier(0.18, 0.84, 0.22, 1),
      });
    } else {
      enterProgress.value = 1;
    }
  }, [small, reduceMotion, isQa, enterProgress]);

  const enterStyle = useAnimatedStyle(() => {
    const p = enterProgress.value;
    return {
      opacity: 0.2 + 0.8 * p,
      transform: [{ translateY: (1 - p) * 14 }],
    };
  });

  useEffect(() => {
    tintRef.current = isDark ? '#f6f6f6' : '#111111';
  }, [isDark]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    if (shape && morphRef.current) {
      morphRef.current(normalizeV12ParticleKey(shape));
    }
  }, [shape]);

  const lastNonceRef = useRef(morphNonce);
  useEffect(() => {
    if (morphNonce !== lastNonceRef.current) {
      lastNonceRef.current = morphNonce;
      advanceRef.current?.();
    }
  }, [morphNonce]);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;

    const n = small ? 590 : 4600;
    const staticMode = reduceMotion || isQa;
    const fields = new Map<V12ParticleKey, Float32Array>();
    const getField = (k: V12ParticleKey) => {
      let f = fields.get(k);
      if (!f) {
        f = buildV12PointField(k, n);
        fields.set(k, f);
      }
      return f;
    };

    const startKey: V12ParticleKey = shape
      ? normalizeV12ParticleKey(shape)
      : initialShape;
    const startArt: V12ArtName = (V12_ART_NAMES as readonly string[]).includes(startKey)
      ? (startKey as V12ArtName)
      : 'robot';

    let next: V12ParticleKey = startKey;
    el.dataset.shape = next;
    let pts = getField(next);
    let from = new Float32Array(pts);
    const out = new Float32Array(pts);
    const born = performance.now();
    let mark = born - 1800; // Start assembled on frame 1 (robot-first)
    let last = 0;
    let change = born;
    let dx = 0;
    let dy = 0;
    let focus = 0;
    let rafId = 0;
    let order: V12ArtName[] = createShuffledV12Bag(startArt, 714);

    const morph = (targetKey: V12ParticleKey) => {
      if (next === targetKey) return;
      next = targetKey;
      el.dataset.shape = next;
      from = new Float32Array(out);
      pts = getField(next);
      mark = performance.now();
      onShapeChangeRef.current?.(next);
      if (staticMode) paint(mark + 2000);
    };
    morphRef.current = morph;

    const advance = () => {
      if (small || shape) return;
      const prevArt = (V12_ART_NAMES as readonly string[]).includes(next)
        ? (next as V12ArtName)
        : 'robot';
      order.push(prevArt);
      const pick = order.shift() || 'lotus';
      change = performance.now();
      morph(pick);
    };
    advanceRef.current = advance;

    const handlePointerMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      dx = (e.clientX - rect.left) / rect.width - 0.5;
      dy = (e.clientY - rect.top) / rect.height - 0.5;
      focus = performance.now();
    };
    if (!small) {
      el.addEventListener('pointermove', handlePointerMove, { passive: true });
    }

    function paint(t: number) {
      if (!ctx || !el) return;
      if (!staticMode) {
        rafId = requestAnimationFrame(paint);
      }
      if (pausedRef.current) return;
      if (!staticMode && (document.hidden || t - last < 26)) return;
      last = t;

      if (!small && !shape && !staticMode && t - change > 4800) {
        const prevArt = (V12_ART_NAMES as readonly string[]).includes(next)
          ? (next as V12ArtName)
          : 'robot';
        order.push(prevArt);
        morph(order.shift() || 'lotus');
        change = t;
      }

      const a = Math.max(1, el.clientWidth || (small ? 64 : 340));
      const b = Math.max(1, el.clientHeight || (small ? 64 : 204));
      const d = Math.min(2, window.devicePixelRatio || 1);
      const pw = Math.round(a * d);
      const ph = Math.round(b * d);
      if (el.width !== pw || el.height !== ph) {
        el.width = pw;
        el.height = ph;
      }

      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.clearRect(0, 0, a, b);

      const time = staticMode ? 1 : (t - born) / 1000;
      const pulse = focus > 0 ? 1 - smoothstep((t - focus) / 1150) : 0;
      const front = small || next === 'robot';
      const yaw = front
        ? 0.13 * Math.sin(time * 3)
        : 0.44 * Math.sin(time * 0.76) + dx * pulse;
      const tilt = front
        ? 0.12 * Math.cos(time * 2)
        : 0.42 * Math.sin(0.64 * time + 0.4) + dy * pulse;
      const roll = front ? 0 : time * 0.24 - 0.48;
      const cs = Math.cos(yaw);
      const sn = Math.sin(yaw);
      const ct = Math.cos(tilt);
      const st = Math.sin(tilt);
      const cr = Math.cos(roll);
      const sr = Math.sin(roll);
      const radius = small ? b * 0.5 : Math.min(a * 0.32, b * 0.48);
      const phase = staticMode ? 1 : (t - mark) / (small ? 450 : 1350);

      ctx.fillStyle = tintRef.current;

      for (let j = 0; j < n; j++) {
        const o = j * 6;
        const q = pts[o + 3];
        const r = pts[o + 4];
        const u = smoothstep(phase * 1.38 - 0.38 * q);
        const m = 4 * u * (1 - u);

        const ox = from[o] * (1 - u) + pts[o] * u;
        const oy = from[o + 1] * (1 - u) + pts[o + 1] * u;
        const oz = from[o + 2] * (1 - u) + pts[o + 2] * u;
        out[o] = ox;
        out[o + 1] = oy;
        out[o + 2] = oz;

        const x = ox + m * 0.29 * Math.cos(j);
        const y = oy + m * 0.31 * Math.sin(j);
        const z = oz + m * 0.32 * Math.cos(j * 3);

        const ax = x * cs - z * sn;
        const az = x * sn + z * cs;
        const ay = y * ct - az * st;
        const depth = az * ct + y * st;

        const glint = Math.pow(
          Math.max(0, Math.cos(time * 1.9 + ax * 4 + ay * 3)),
          12
        );
        const R =
          radius *
          (1 + 0.12 * depth + (small ? 0 : 0.024 * Math.sin(time * 2.1 + ay * 5)));
        ctx.globalAlpha = Math.min(
          1,
          Math.max(0.09, (small ? 0.7 : 0.51) + 0.59 * depth + 0.25 * glint)
        );
        const size = small
          ? 1.45 + r * 0.5
          : 0.68 + 0.67 * r + depth * 0.37 + glint * 0.24;
        ctx.fillRect(
          a * 0.5 + R * (ax * cr - ay * sr),
          b * 0.5 + R * (ax * sr + ay * cr),
          size,
          size
        );
      }
      ctx.globalAlpha = 1;
    }

    paint(born);

    return () => {
      cancelAnimationFrame(rafId);
      if (!small) {
        el.removeEventListener('pointermove', handlePointerMove);
      }
      morphRef.current = null;
      advanceRef.current = null;
    };
  }, [small, initialShape, reduceMotion, isQa, isDark]);

  const defaultW = width ?? (small ? 64 : 340);
  const defaultH = height ?? (small ? 64 : 204);

  return (
    <Animated.View
      pointerEvents={small ? 'none' : 'box-none'}
      style={[
        {
          width: defaultW,
          height: defaultH,
          alignSelf: 'center',
          alignItems: 'center',
          justifyContent: 'center',
        },
        enterStyle,
        style,
      ]}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          touchAction: 'pan-y',
          pointerEvents: small ? 'none' : 'auto',
        }}
      />
    </Animated.View>
  );
}
