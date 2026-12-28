import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { cap01, TAU } from './particleMath';
import type { AdminOrbitCanvasProps } from './AdminOrbitCanvas';

export function AdminOrbitCanvas({
  size = 195,
  paused = false,
  style,
}: AdminOrbitCanvasProps) {
  const { reduceMotion } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pausedRef = useRef(paused);

  const isQa =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('qa') === '1';

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    c.width = 410;
    c.height = 410;

    const isStatic = reduceMotion || isQa;
    const start = performance.now();
    let last = 0;
    let rafId = 0;

    function frameNow(t: number) {
      if (!ctx) return;
      if (!isStatic) {
        rafId = requestAnimationFrame(frameNow);
      }
      if (pausedRef.current && last !== 0) return;
      if (!isStatic && last !== 0 && t - last < 32) return;
      last = t;

      const s = 0.9 + (isStatic ? 0 : (t - start) * 0.001);
      ctx.clearRect(0, 0, 410, 410);
      const scale = isStatic ? 1 : 1 - Math.pow(1 - cap01(s / 0.78), 3);

      for (let j = 0; j < 38; j++) {
        const u = j / 37;
        const angle = u * TAU + s * 0.28;
        const h = Math.sin(s * 0.7 + u * TAU) * 0.23 + 0.53;
        ctx.beginPath();
        for (let k = 0; k <= 94; k++) {
          const a = (TAU * k) / 94;
          const r = (99 + 44 * Math.cos(a)) * (1 + 0.11 * Math.cos(3 * angle + s));
          const x = r * Math.cos(angle);
          const y = r * Math.sin(angle);
          const z = 68 * Math.sin(a) + 23 * Math.cos(3 * angle + s);
          const d = 0.56 * y - 0.83 * z;
          const depth = 0.83 * y + 0.56 * z;
          const factor = (1 + depth * 0.001) * scale;
          const px = 204 + factor * (0.89 * x + 0.46 * d);
          const py = 200 + factor * (0.89 * d - 0.46 * x) + 8 * Math.sin(s);
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = `rgba(255,255,255,${cap01(h + 0.19 * Math.sin(angle))})`;
        ctx.lineWidth = 1.9;
        ctx.stroke();
      }
    }

    frameNow(start);
    return () => cancelAnimationFrame(rafId);
  }, [reduceMotion, isQa]);

  return (
    <View testID="admin-hero-orbit" accessible={false} pointerEvents="none" style={[{ width: size, height: size }, style]}>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          pointerEvents: 'none',
        }}
      />
    </View>
  );
}
