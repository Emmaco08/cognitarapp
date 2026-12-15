import React, { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import {
  buildWeaveMesh,
  cap01,
  signatureSeed,
  smoothstep,
  WEAVE_LOOPS,
  WEAVE_SEGS,
  WEAVE_STRIDE,
} from './particleMath';
import type { SignatureWeaveProps } from './SignatureWeave';

const webMeshes: Float32Array[] = [];
function getWebMesh(shape: number): Float32Array {
  if (!webMeshes[shape]) {
    webMeshes[shape] = buildWeaveMesh(shape);
  }
  return webMeshes[shape];
}

export function SignatureWeave({
  seedKey,
  size = 136,
  fixed = false,
  paused = false,
  strokeColor = '#ffffff',
  style,
}: SignatureWeaveProps) {
  const { reduceMotion } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const seed = useMemo(() => signatureSeed(seedKey), [seedKey]);
  const pausedRef = useRef(paused);

  const isQa =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('qa') === '1';

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = 320;
    canvas.height = 320;

    const isStatic = fixed || reduceMotion || isQa;
    const start = performance.now();
    let last = -100;
    let rafId = 0;

    function draw(now: number) {
      if (!ctx) return;
      if (!isStatic) {
        rafId = requestAnimationFrame(draw);
      }
      if (pausedRef.current) return;
      if (!isStatic && now - last < 34) return;
      last = now;

      const sec = isStatic ? 0 : (now - start) / 1000;
      const cycle = sec / 3.3;
      const phase = (Math.floor(cycle) + seed) % 5;
      const a = getWebMesh(phase);
      const b = getWebMesh((phase + 1) % 5);

      const spin = 0.48 * Math.sin(sec * 0.61) + 0.37;
      const tilt = 0.54 + 0.24 * Math.cos(sec * 0.83);
      const cy = Math.cos(spin);
      const sy = Math.sin(spin);
      const cx = Math.cos(tilt);
      const sx = Math.sin(tilt);

      ctx.clearRect(0, 0, 320, 320);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = fixed ? 2.5 : 1.55;
      ctx.lineJoin = 'round';

      const frac = cycle % 1;
      for (let j = 0; j < WEAVE_LOOPS; j++) {
        const f = smoothstep((frac - 0.38 - j * 0.0025) / 0.52);
        ctx.beginPath();
        let depth = 0;
        const base = j * WEAVE_STRIDE;
        for (let i = 0; i <= WEAVE_SEGS; i++) {
          const p = base + i * 3;
          const x = a[p] + (b[p] - a[p]) * f;
          const y = a[p + 1] + (b[p + 1] - a[p + 1]) * f;
          const z = a[p + 2] + (b[p + 2] - a[p + 2]) * f;

          const x1 = cy * x - sy * z;
          const z1 = sy * x + cy * z;
          const y1 = y * cx + z1 * sx;
          const z2 = z1 * cx - y * sx;
          const sc = 149 * (1 + 0.12 * z2);
          depth += z2;
          if (i === 0) ctx.moveTo(160 + x1 * sc, 160 + y1 * sc);
          else ctx.lineTo(160 + x1 * sc, 160 + y1 * sc);
        }
        ctx.globalAlpha = cap01(0.72 + depth / 105);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    draw(start);
    return () => cancelAnimationFrame(rafId);
  }, [seed, fixed, reduceMotion, isQa, strokeColor]);

  return (
    <View pointerEvents="none" style={[{ width: size, height: size }, style]}>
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
