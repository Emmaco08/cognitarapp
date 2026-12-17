import React, { useEffect, useRef } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import { Canvas, PaintStyle, Picture, Skia } from '@shopify/react-native-skia';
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
import { cap01, TAU } from './particleMath';

export interface AdminOrbitCanvasProps {
  size?: number;
  paused?: boolean;
  style?: StyleProp<ViewStyle>;
}

const ORBIT_SEGS = 52;

interface OrbitRuntime {
  paint: SkPaint;
  path: SkPath;
  recorder: SkPictureRecorder;
  boundsRect: SkHostRect;
  lastWidth: number;
}

let nextOrbitId = 1;

function getOrbitTrigLut(): { cosA: Float32Array; sinA: Float32Array } {
  'worklet';
  const g = globalThis as unknown as {
    __ctOrbitLut?: { cosA: Float32Array; sinA: Float32Array };
  };
  if (!g.__ctOrbitLut) {
    const cosA = new Float32Array(ORBIT_SEGS + 1);
    const sinA = new Float32Array(ORBIT_SEGS + 1);
    for (let k = 0; k <= ORBIT_SEGS; k++) {
      const a = (TAU * k) / ORBIT_SEGS;
      cosA[k] = 99 + 44 * Math.cos(a);
      sinA[k] = 68 * Math.sin(a);
    }
    g.__ctOrbitLut = { cosA, sinA };
  }
  return g.__ctOrbitLut;
}

function getOrbitRuntimeCache(): Record<number, OrbitRuntime> {
  'worklet';
  const g = globalThis as unknown as {
    __ctOrbitRuntime?: Record<number, OrbitRuntime>;
  };
  if (!g.__ctOrbitRuntime) {
    g.__ctOrbitRuntime = {};
  }
  return g.__ctOrbitRuntime;
}

/**
 * Exact 1-to-1 GPU Skia port of principal.js `drawOrbit()` 38-loop 3D torus
 * with precomputed trig LUT, zero per-frame allocations, locked 60 FPS, and focus-aware pause.
 */
export function AdminOrbitCanvas({
  size = 195,
  paused = false,
  style,
}: AdminOrbitCanvasProps) {
  const { reduceMotion, isAppActive } = useTheme();
  const isFocused = useSafeIsFocused();
  const bootComplete = useMotionNavStore((s) => s.bootComplete);
  const instanceId = useRef<number>(nextOrbitId++).current;

  const sizeSV = useSharedValue(size);
  const reduceSV = useSharedValue(reduceMotion);
  // The resting first frame must be visible even before focus/boot allows ticks.
  const clockSec = useSharedValue(0.9);
  const accMs = useSharedValue(0);

  useEffect(() => {
    sizeSV.value = size;
  }, [size, sizeSV]);

  useEffect(() => {
    reduceSV.value = reduceMotion;
  }, [reduceMotion, reduceSV]);

  useEffect(() => {
    return () => {
      runOnUI((id: number) => {
        'worklet';
        delete getOrbitRuntimeCache()[id];
      })(instanceId);
    };
  }, [instanceId]);

  const shouldAnimate = !reduceMotion && !paused && isAppActive && isFocused && bootComplete;

  const orbitFrame = useFrameCallback((fi) => {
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
    // Reanimated 3's autostart is mount-only; explicitly toggle on resume.
    orbitFrame.setActive(shouldAnimate);
    return () => orbitFrame.setActive(false);
  }, [orbitFrame, shouldAnimate]);

  const picture = useDerivedValue<SkPicture>(() => {
    'worklet';
    const sz = sizeSV.value;
    const reduced = reduceSV.value;
    const s = reduced ? 0.9 : clockSec.value;
    const unit = sz / 410;
    const tScale = 1 - cap01(s / 0.78);
    const scale = reduced ? 1 : 1 - tScale * tScale * tScale;

    const rtCache = getOrbitRuntimeCache();
    let rt = rtCache[instanceId];
    if (!rt) {
      const paint = Skia.Paint();
      paint.setAntiAlias(true);
      paint.setStyle(PaintStyle.Stroke);
      paint.setColor(Skia.Color('#ffffff'));
      const path = Skia.Path.Make();
      path.setIsVolatile(true);
      rt = {
        paint,
        path,
        recorder: Skia.PictureRecorder(),
        boundsRect: Skia.XYWHRect(0, 0, Math.max(1, sz), Math.max(1, sz)),
        lastWidth: -1,
      };
      rtCache[instanceId] = rt;
    }

    const strokeW = 1.9 * unit;
    if (rt.lastWidth !== strokeW) {
      rt.paint.setStrokeWidth(strokeW);
      rt.lastWidth = strokeW;
    }

    const { cosA, sinA } = getOrbitTrigLut();
    const path = rt.path;
    const paint = rt.paint;
    const sinS = 8 * Math.sin(s);

    rt.boundsRect.setXYWH(0, 0, sz, sz);
    const canvas = rt.recorder.beginRecording(rt.boundsRect);

    for (let j = 0; j < 38; j++) {
      const u = j / 37;
      const angle = u * TAU + s * 0.28;
      const h = Math.sin(s * 0.7 + u * TAU) * 0.23 + 0.53;
      const cosAng = Math.cos(angle);
      const sinAng = Math.sin(angle);
      const cos3 = Math.cos(3 * angle + s);
      const ripple = 1 + 0.11 * cos3;
      const zOff = 23 * cos3;

      path.rewind();
      for (let k = 0; k <= ORBIT_SEGS; k++) {
        const r = cosA[k] * ripple;
        const x = r * cosAng;
        const y = r * sinAng;
        const z = sinA[k] + zOff;

        const d = 0.56 * y - 0.83 * z;
        const depth = 0.83 * y + 0.56 * z;
        const factor = (1 + depth * 0.001) * scale;
        const px = (204 + factor * (0.89 * x + 0.46 * d)) * unit;
        const py = (200 + factor * (0.89 * d - 0.46 * x) + sinS) * unit;
        if (k === 0) path.moveTo(px, py);
        else path.lineTo(px, py);
      }

      paint.setAlphaf(cap01(h + 0.19 * sinAng));
      canvas.drawPath(path, paint);
    }

    return rt.recorder.finishRecordingAsPicture();
  });

  return (
    <View testID="admin-hero-orbit" accessible={false} pointerEvents="none" style={[{ width: size, height: size }, style]}>
      <Canvas style={{ width: size, height: size }}>
        <Picture picture={picture} />
      </Canvas>
    </View>
  );
}
