import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Canvas,
  PaintStyle,
  Picture,
  Skia,
  StrokeCap,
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
import { cap01 } from './particleMath';

export interface GateArtStrokesProps {
  variant: 'school' | 'login';
  denied?: boolean;
  width?: number;
  height?: number;
}

interface GateStrokeCache {
  schoolPaths: SkPath[];
  loginPaths: SkPath[];
}

interface GateRuntime {
  paint: SkPaint;
  recorder: SkPictureRecorder;
  boundsRect: SkHostRect;
  lastInk: string;
}

let nextGateId = 1;

function getGatePaths(): GateStrokeCache {
  'worklet';
  const g = globalThis as unknown as { __ctGateStrokeCache?: GateStrokeCache };
  if (g.__ctGateStrokeCache) return g.__ctGateStrokeCache;

  const schoolPaths: SkPath[] = [];
  const loginPaths: SkPath[] = [];

  for (let i = 0; i < 29; i++) {
    const x = 8 + 4.8 * i;
    const y = 16 + 1.6 * i;
    const w = 170 - x;
    const cy = y + w * 0.46;
    const sp = Skia.Path.Make();
    sp.moveTo(x, 149);
    sp.lineTo(x, cy);
    sp.quadTo(x, y, 170, y);
    sp.quadTo(340 - x, y, 340 - x, cy);
    sp.lineTo(340 - x, 149);
    schoolPaths.push(sp);

    const rx = 56 + i * 0.6;
    const ry = 23 + i * 0.92;
    const lp = Skia.Path.Make();
    lp.addOval(Skia.XYWHRect(170 - rx, 82 - ry, rx * 2, ry * 2));
    const m = Skia.Matrix();
    m.translate(170, 82);
    m.rotate(((i * 6.3) * Math.PI) / 180);
    m.translate(-170, -82);
    lp.transform(m);
    loginPaths.push(lp);
  }

  g.__ctGateStrokeCache = { schoolPaths, loginPaths };
  return g.__ctGateStrokeCache;
}

function getGateRuntimeCache(): Record<number, GateRuntime> {
  'worklet';
  const g = globalThis as unknown as {
    __ctGateRuntime?: Record<number, GateRuntime>;
  };
  if (!g.__ctGateRuntime) {
    g.__ctGateRuntime = {};
  }
  return g.__ctGateRuntime;
}

function easeCssApprox(t: number): number {
  'worklet';
  const c = cap01(t);
  const inv = 1 - c;
  // Fast cubic-quartic blend accurate to cubic-bezier(0.20, 0.85, 0.23, 1) without Math.pow
  const inv2 = inv * inv;
  return 1 - inv2 * inv * (0.4 + 0.6 * inv);
}

/**
 * Native GPU Skia renderer for V11 `.gateArt` 29 strokes with reused Paint/Recorder,
 * locked 60 FPS, and automatic pause when screen loses focus or LaunchOverlay covers it.
 */
export function GateArtStrokes({
  variant,
  denied = false,
}: GateArtStrokesProps) {
  const { colors, reduceMotion, isAppActive } = useTheme();
  const isFocused = useSafeIsFocused();
  const bootComplete = useMotionNavStore((s) => s.bootComplete);
  const instanceId = useRef<number>(nextGateId++).current;
  const isLogin = variant === 'login';

  const sizeSV = useSharedValue({ width: 340, height: 164 });
  const isLoginSV = useSharedValue(isLogin);
  const deniedSV = useSharedValue(denied);
  const inkSV = useSharedValue(colors.ink);
  const reduceSV = useSharedValue(reduceMotion);
  const clockSec = useSharedValue(0);
  const accMs = useSharedValue(0);

  useEffect(() => {
    isLoginSV.value = isLogin;
  }, [isLogin, isLoginSV]);

  useEffect(() => {
    deniedSV.value = denied;
  }, [denied, deniedSV]);

  useEffect(() => {
    inkSV.value = colors.ink;
  }, [colors.ink, inkSV]);

  useEffect(() => {
    reduceSV.value = reduceMotion;
  }, [reduceMotion, reduceSV]);

  useEffect(() => {
    return () => {
      runOnUI((id: number) => {
        'worklet';
        delete getGateRuntimeCache()[id];
      })(instanceId);
    };
  }, [instanceId]);

  const shouldAnimate = !reduceMotion && isAppActive && isFocused && bootComplete;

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
    const W = sizeSV.value.width;
    const H = sizeSV.value.height;

    const rtCache = getGateRuntimeCache();
    let rt = rtCache[instanceId];
    if (!rt) {
      const paint = Skia.Paint();
      paint.setAntiAlias(true);
      paint.setStyle(PaintStyle.Stroke);
      paint.setStrokeWidth(0.88);
      paint.setStrokeCap(StrokeCap.Round);
      rt = {
        paint,
        recorder: Skia.PictureRecorder(),
        boundsRect: Skia.XYWHRect(0, 0, Math.max(1, W), Math.max(1, H)),
        lastInk: '',
      };
      rtCache[instanceId] = rt;
    }

    if (W <= 0 || H <= 0) {
      rt.boundsRect.setXYWH(0, 0, 1, 1);
      rt.recorder.beginRecording(rt.boundsRect);
      return rt.recorder.finishRecordingAsPicture();
    }

    const sec = reduceSV.value ? 10 : clockSec.value;
    const login = isLoginSV.value;
    const isDenied = deniedSV.value;
    const reduced = reduceSV.value;
    const inkHex = inkSV.value;
    if (rt.lastInk !== inkHex) {
      rt.paint.setColor(Skia.Color(inkHex));
      rt.lastInk = inkHex;
    }

    const cache = getGatePaths();
    const list = login ? cache.loginPaths : cache.schoolPaths;

    const scale = Math.min(W / 340, H / 164);
    const ox = (W - 340 * scale) * 0.5;
    const oy = (H - 164 * scale) * 0.5;
    const globalMul = isDenied ? 0.65 : 1;
    const paint = rt.paint;

    rt.boundsRect.setXYWH(0, 0, W, H);
    const canvas = rt.recorder.beginRecording(rt.boundsRect);
    canvas.save();
    canvas.translate(ox, oy);
    canvas.scale(scale, scale);

    if (login && !reduced) {
      const deg = ((sec / 27) * 360) % 360;
      canvas.rotate(deg, 170, 82);
    }

    for (let i = 0; i < 29; i++) {
      const etchRaw = reduced ? 1 : (sec - i * 0.018) / 1.55;
      if (etchRaw <= 0) continue;
      const trimEnd = etchRaw >= 1 ? 1 : easeCssApprox(etchRaw);

      let op = 0.28 + 0.64 * (0.5 + 0.5 * Math.sin(i * 0.27));
      if (!reduced) {
        const phaseT = (sec + i * 0.14) % 8;
        const u = phaseT <= 4 ? phaseT / 4 : (8 - phaseT) / 4;
        const eased = 0.5 - 0.5 * Math.cos(u * Math.PI);
        op = 0.14 + (0.96 - 0.14) * eased;
      }
      paint.setAlphaf(cap01(op * globalMul));

      if (trimEnd >= 0.999) {
        canvas.drawPath(list[i], paint);
      } else {
        const trimmed = list[i].copy();
        trimmed.trim(0, trimEnd, false);
        canvas.drawPath(trimmed, paint);
      }
    }

    canvas.restore();
    return rt.recorder.finishRecordingAsPicture();
  });

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Canvas style={StyleSheet.absoluteFill} onSize={sizeSV}>
        <Picture picture={picture} />
      </Canvas>
    </View>
  );
}
