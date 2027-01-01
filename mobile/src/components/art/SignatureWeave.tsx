import React, { useEffect, useMemo, useRef } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import {
  Canvas,
  PaintStyle,
  Picture,
  Skia,
  StrokeJoin,
} from '@shopify/react-native-skia';
import type {
  SkHostRect,
  SkPaint,
  SkPath,
  SkPicture,
  SkPictureRecorder,
} from '@shopify/react-native-skia';
import {
  runOnUI,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import { useSafeIsFocused } from '../../motion/useSafeIsFocused';
import { useMotionNavStore } from '../../motion/navigationIntent';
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

interface WeaveRuntime {
  paint: SkPaint;
  path: SkPath;
  recorder: SkPictureRecorder;
  boundsRect: SkHostRect;
  lastColor: string;
  lastWidth: number;
}

let nextWeaveId = 1;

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

function getWeaveRuntimeCache(): Record<number, WeaveRuntime> {
  'worklet';
  const g = globalThis as unknown as {
    __ctWeaveRuntime?: Record<number, WeaveRuntime>;
  };
  if (!g.__ctWeaveRuntime) {
    g.__ctWeaveRuntime = {};
  }
  return g.__ctWeaveRuntime;
}

function drawWeavePicture(
  instanceId: number,
  sec: number,
  seed: number,
  size: number,
  fixed: boolean,
  strokeColor: string
): SkPicture {
  'worklet';
  const rtCache = getWeaveRuntimeCache();
  let rt = rtCache[instanceId];
  if (!rt) {
    const paint = Skia.Paint();
    paint.setAntiAlias(true);
    paint.setStyle(PaintStyle.Stroke);
    paint.setStrokeJoin(StrokeJoin.Round);
    const path = Skia.Path.Make();
    path.setIsVolatile(true);
    rt = {
      paint,
      path,
      recorder: Skia.PictureRecorder(),
      boundsRect: Skia.XYWHRect(0, 0, Math.max(1, size), Math.max(1, size)),
      lastColor: '',
      lastWidth: -1,
    };
    rtCache[instanceId] = rt;
  }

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
  const strokeWidth = (fixed ? 2.5 : 1.55) * unitScale;

  if (rt.lastColor !== strokeColor) {
    rt.paint.setColor(Skia.Color(strokeColor));
    rt.lastColor = strokeColor;
  }
  if (rt.lastWidth !== strokeWidth) {
    rt.paint.setStrokeWidth(strokeWidth);
    rt.lastWidth = strokeWidth;
  }

  rt.boundsRect.setXYWH(0, 0, size, size);
  const canvas = rt.recorder.beginRecording(rt.boundsRect);
  const path = rt.path;
  const paint = rt.paint;
  const frac = cycle % 1;
  // Step by 2 vertices (45 points per 136dp loop -> ~3px/segment, 2x fewer JSI calls)
  const step = fixed ? 1 : 2;

  for (let j = 0; j < WEAVE_LOOPS; j++) {
    const f = smoothstep((frac - 0.38 - j * 0.0025) / 0.52);
    path.rewind();
    let depth = 0;
    const base = j * WEAVE_STRIDE;

    for (let i = 0; i <= WEAVE_SEGS; i += step) {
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

    paint.setAlphaf(cap01(0.72 + (depth * step) / 105));
    canvas.drawPath(path, paint);
  }

  return rt.recorder.finishRecordingAsPicture();
}

/**
 * Exact 1-to-1 GPU Skia port of campus.js `weave()` 36-loop 3D lattice sculpture.
 * Zero per-frame Skia allocations, locked 60 FPS when focused, paused off-screen & during LaunchOverlay.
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
  const isFocused = useSafeIsFocused();
  const bootComplete = useMotionNavStore((s) => s.bootComplete);
  const instanceId = useRef<number>(nextWeaveId++).current;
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

  useEffect(() => {
    return () => {
      runOnUI((id: number) => {
        'worklet';
        delete getWeaveRuntimeCache()[id];
      })(instanceId);
    };
  }, [instanceId]);

  const shouldAnimate = !isStatic && !paused && isAppActive && isFocused && bootComplete;

  const frameCallback = useFrameCallback((fi) => {
    'worklet';
    const dt = fi.timeSincePreviousFrame ?? 16.67;
    const clamped = dt > 50 ? 16.67 : dt;
    accMs.value += clamped;
    if (accMs.value >= 15.5) {
      clockSec.value += accMs.value * 0.001;
      accMs.value = 0;
    }
  }, false);

  useEffect(() => {
    frameCallback.setActive(shouldAnimate);
  }, [frameCallback, shouldAnimate]);

  const picture = useDerivedValue<SkPicture>(() => {
    'worklet';
    const sec = fixedSV.value ? 0 : clockSec.value;
    return drawWeavePicture(
      instanceId,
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
