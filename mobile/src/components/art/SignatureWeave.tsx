import React, { useEffect, useMemo } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import {
  Canvas,
  PaintStyle,
  Picture,
  Skia,
  StrokeJoin,
  createPicture,
} from '@shopify/react-native-skia';
import type { SkPicture } from '@shopify/react-native-skia';
import {
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
} from 'react-native-reanimated';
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

export interface SignatureWeaveProps {
  seedKey: string;
  size?: number;
  fixed?: boolean;
  paused?: boolean;
  strokeColor?: string;
  style?: StyleProp<ViewStyle>;
}

function getMeshCache(): Float32Array[] {
  'worklet';
  const g = globalThis as unknown as { __ctWeaveMeshes?: Float32Array[] };
  if (!g.__ctWeaveMeshes) {
    g.__ctWeaveMeshes = [
      buildWeaveMesh(0),
      buildWeaveMesh(1),
      buildWeaveMesh(2),
      buildWeaveMesh(3),
      buildWeaveMesh(4),
    ];
  }
  return g.__ctWeaveMeshes;
}

function drawWeavePicture(
  sec: number,
  seed: number,
  size: number,
  fixed: boolean,
  strokeColor: string
): SkPicture {
  'worklet';
  const meshes = getMeshCache();
  const cycle = sec / 3.3;
  const phase = (Math.floor(cycle) + seed) % 5;
  const a = meshes[phase];
  const b = meshes[(phase + 1) % 5];

  const spin = 0.48 * Math.sin(sec * 0.61) + 0.37;
  const tilt = 0.54 + 0.24 * Math.cos(sec * 0.83);
  const cy = Math.cos(spin);
  const sy = Math.sin(spin);
  const cx = Math.cos(tilt);
  const sx = Math.sin(tilt);

  const unitScale = size / 320;
  const half = size * 0.5;
  const baseRadius = 149 * unitScale;

  return createPicture(
    (canvas) => {
      const paint = Skia.Paint();
      paint.setAntiAlias(true);
      paint.setStyle(PaintStyle.Stroke);
      paint.setStrokeJoin(StrokeJoin.Round);
      paint.setStrokeWidth((fixed ? 2.5 : 1.55) * unitScale);
      paint.setColor(Skia.Color(strokeColor));

      const path = Skia.Path.Make();
      const frac = cycle % 1;

      for (let j = 0; j < WEAVE_LOOPS; j++) {
        const f = smoothstep((frac - 0.38 - j * 0.0025) / 0.52);
        path.rewind();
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
          const sc = baseRadius * (1 + 0.12 * z2);
          depth += z2;

          const drawX = half + x1 * sc;
          const drawY = half + y1 * sc;
          if (i === 0) {
            path.moveTo(drawX, drawY);
          } else {
            path.lineTo(drawX, drawY);
          }
        }

        paint.setAlphaf(cap01(0.72 + depth / 105));
        canvas.drawPath(path, paint);
      }
    },
    { width: size, height: size }
  );
}

/**
 * Exact 1-to-1 GPU Skia port of campus.js `weave()` 36-loop 3D lattice sculpture.
 * When `fixed={true}` (e.g. `.examCover` thumbnails), renders ONE static GPU Picture with zero animation loop!
 */
export function SignatureWeave({
  seedKey,
  size = 136,
  fixed = false,
  paused = false,
  strokeColor = '#ffffff',
  style,
}: SignatureWeaveProps) {
  const { reduceMotion, isAppActive } = useTheme();
  const seed = useMemo(() => signatureSeed(seedKey), [seedKey]);
  const isStatic = fixed || reduceMotion;

  const seedSV = useSharedValue(seed);
  const sizeSV = useSharedValue(size);
  const fixedSV = useSharedValue(isStatic);
  const colorSV = useSharedValue(strokeColor);
  const clockSec = useSharedValue(0);
  const accMs = useSharedValue(0);

  useEffect(() => {
    seedSV.value = seed;
  }, [seed, seedSV]);

  useEffect(() => {
    sizeSV.value = size;
  }, [size, sizeSV]);

  useEffect(() => {
    fixedSV.value = isStatic;
  }, [isStatic, fixedSV]);

  useEffect(() => {
    colorSV.value = strokeColor;
  }, [strokeColor, colorSV]);

  const shouldAnimate = !isStatic && !paused && isAppActive;

  useFrameCallback((fi) => {
    'worklet';
    const dt = fi.timeSincePreviousFrame ?? 16.67;
    const clamped = dt > 64 ? 16.67 : dt;
    accMs.value += clamped;
    // Matches campus.js 34ms (~30 FPS) throttle for buttery smooth zero-overhead motion
    if (accMs.value >= 33) {
      clockSec.value += accMs.value * 0.001;
      accMs.value = 0;
    }
  }, shouldAnimate);

  const picture = useDerivedValue<SkPicture>(() => {
    'worklet';
    const sec = fixedSV.value ? 0 : clockSec.value;
    return drawWeavePicture(
      sec,
      seedSV.value,
      sizeSV.value,
      fixedSV.value,
      colorSV.value
    );
  });

  return (
    <View pointerEvents="none" style={[{ width: size, height: size }, style]}>
      <Canvas style={{ width: size, height: size }}>
        <Picture picture={picture} />
      </Canvas>
    </View>
  );
}
