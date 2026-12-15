import React, { useEffect, useRef } from 'react';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import { EASE_CSS, V11_DURATIONS } from '../../motion/v11Motion';
import {
  buildCopilotPointField,
  cap01,
  COPILOT_SERIES,
  smoothstep,
  TAU,
  type CopilotShape,
} from './particleMath';
import type { CopilotParticlesProps } from './CopilotParticles';

export function CopilotParticles({
  shape,
  small = false,
  width,
  height,
  paused = false,
  style,
}: CopilotParticlesProps) {
  const { isDark, reduceMotion } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const morphRef = useRef<((next: CopilotShape) => void) | null>(null);
  const tintRef = useRef(isDark ? '#f8f8f8' : '#121212');
  const pausedRef = useRef(paused);

  const isQa =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('qa') === '1';

  const enterProgress = useSharedValue(small || reduceMotion || isQa ? 1 : 0);

  useEffect(() => {
    if (!small && !reduceMotion && !isQa) {
      enterProgress.value = 0;
      enterProgress.value = withTiming(1, {
        duration: V11_DURATIONS.copilotCloudIn,
        easing: EASE_CSS,
      });
    } else {
      enterProgress.value = 1;
    }
  }, [small, reduceMotion, isQa, enterProgress]);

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

  useEffect(() => {
    tintRef.current = isDark ? '#f8f8f8' : '#121212';
  }, [isDark]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    if (shape && morphRef.current) {
      morphRef.current(shape);
    }
  }, [shape]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const N = small ? 510 : 3200;
    const W = small ? 180 : 620;
    const H = small ? 180 : 480;
    c.width = W;
    c.height = H;

    const staticMode = reduceMotion || isQa;
    const birth = performance.now();
    const fields = new Map<CopilotShape, Float32Array>();
    const getField = (n: CopilotShape) => {
      let f = fields.get(n);
      if (!f) {
        f = buildCopilotPointField(n, N);
        fields.set(n, f);
      }
      return f;
    };

    let name: CopilotShape = shape || COPILOT_SERIES[0];
    let points = getField(name);
    let from = new Float32Array(points);
    const out = new Float32Array(points);
    let stamp = birth;
    let last = 0;
    let rafId = 0;

    const morph = (next: CopilotShape) => {
      if (name === next) return;
      from = new Float32Array(out);
      name = next;
      points = getField(next);
      stamp = performance.now();
      if (staticMode) draw(stamp);
    };
    morphRef.current = morph;

    function draw(now: number) {
      if (!ctx) return;
      if (!staticMode) {
        rafId = requestAnimationFrame(draw);
      }
      if (pausedRef.current) return;
      if (!staticMode && (now - last < 28 || document.hidden)) return;
      last = now;

      const s = staticMode ? 0 : (now - birth) * 0.001;
      if (!small && !shape && !staticMode) {
        morph(COPILOT_SERIES[Math.floor(s / 3.45) % COPILOT_SERIES.length]);
      }

      const phase = staticMode ? 1 : (now - stamp) / (small ? 435 : 1180);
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

      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = tintRef.current;

      for (let i = 0; i < N; i++) {
        const idx = i * 4;
        const u = smoothstep(phase * 1.29 - (0.29 * (i % 71)) / 71);
        const m = 4 * u * (1 - u);

        const px = from[idx] + (points[idx] - from[idx]) * u;
        const py = from[idx + 1] + (points[idx + 1] - from[idx + 1]) * u;
        const pz = from[idx + 2] + (points[idx + 2] - from[idx + 2]) * u;
        const b = points[idx + 3];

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

        const scale = (small ? 0.43 : 0.412) * H * (1 + 0.16 * Z);
        const radius =
          (small ? 2.48 : 1.93) *
          (0.85 + 0.28 * Math.sin(i * 53.27) + Z * 0.24) *
          b;

        const fEye = ((i / N) * 2) % 1;
        const blink =
          name === 'robot' &&
          fEye >= 0.77 &&
          fEye < 0.86 &&
          u === 1 &&
          s % 3.45 > 1.8 &&
          s % 3.45 < 1.96;

        ctx.globalAlpha = cap01(0.75 + Z * 0.41 + 0.14 * Math.sin(i * 16 + s * 2));
        ctx.beginPath();
        ctx.arc(
          W / 2 + scale * X,
          H * (0.51 + 0.024 * Math.sin(s * 2.2)) + scale * (blink ? Y - y * 0.87 : Y),
          radius,
          0,
          TAU
        );
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    draw(birth);

    return () => {
      cancelAnimationFrame(rafId);
      morphRef.current = null;
    };
  }, [small, reduceMotion, isQa, isDark]);

  const defaultW = width ?? (small ? 77 : 310);
  const defaultH = height ?? (small ? 77 : 196);

  return (
    <Animated.View
      pointerEvents="none"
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
          objectFit: 'contain',
          display: 'block',
          pointerEvents: 'none',
        }}
      />
    </Animated.View>
  );
}
