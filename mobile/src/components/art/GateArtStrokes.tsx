import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Canvas,
  PaintStyle,
  Picture,
  Skia,
  StrokeCap,
  createPicture,
} from '@shopify/react-native-skia';
import type { SkPath, SkPicture } from '@shopify/react-native-skia';
import {
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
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

    // Rotated ellipse around (170, 82)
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

/** Smooth cubic-bezier(.20, .85, .23, 1) fast evaluator for UI-thread Skia etch */
function easeCssApprox(t: number): number {
  'worklet';
  const c = cap01(t);
  // Accurate analytical fit to cubic-bezier(0.20, 0.85, 0.23, 1)
  return 1 - Math.pow(1 - c, 3.6);
}

/**
 * Native GPU Skia renderer for V11 `.gateArt` 29 strokes:
 * - `etch`: each stroke trims 0 -> 1 over 1550ms CSS delayed `18i` ms.
 * - `inkShift`: each stroke breathes opacity 0.14 <-> 0.96 over 4000ms ease-in-out alternate delayed `-140i` ms.
 * - `turnGate`: Login ellipses rotate 360deg over 27s linearly.
 */
export function GateArtStrokes({
  variant,
  denied = false,
}: GateArtStrokesProps) {
  const { colors, reduceMotion, isAppActive } = useTheme();
  const isLogin = variant === 'login';

  const sizeSV = useSharedValue({ width: 340, height: 164 });
  const isLoginSV = useSharedValue(isLogin);
  const deniedSV = useSharedValue(denied);
  const inkSV = useSharedValue(colors.ink);
  const reduceSV = useSharedValue(reduceMotion);
  const clockSec = useSharedValue(0);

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

  const shouldAnimate = !reduceMotion && isAppActive;

  useFrameCallback((fi) => {
    'worklet';
    const dt = fi.timeSincePreviousFrame ?? 16.67;
    clockSec.value += (dt > 64 ? 16.67 : dt) * 0.001;
  }, shouldAnimate);

  const picture = useDerivedValue<SkPicture>(() => {
    'worklet';
    const W = sizeSV.value.width;
    const H = sizeSV.value.height;
    if (W <= 0 || H <= 0) {
      return createPicture(() => {}, { width: 1, height: 1 });
    }
    const sec = reduceSV.value ? 10 : clockSec.value;
    const login = isLoginSV.value;
    const isDenied = deniedSV.value;
    const reduced = reduceSV.value;
    const inkColor = Skia.Color(inkSV.value);
    const cache = getGatePaths();
    const list = login ? cache.loginPaths : cache.schoolPaths;

    const scale = Math.min(W / 340, H / 164);
    const ox = (W - 340 * scale) * 0.5;
    const oy = (H - 164 * scale) * 0.5;

    return createPicture(
      (canvas) => {
        canvas.save();
        canvas.translate(ox, oy);
        canvas.scale(scale, scale);

        if (login && !reduced) {
          const deg = ((sec / 27) * 360) % 360;
          canvas.rotate(deg, 170, 82);
        }

        const paint = Skia.Paint();
        paint.setAntiAlias(true);
        paint.setStyle(PaintStyle.Stroke);
        paint.setStrokeWidth(0.88);
        paint.setStrokeCap(StrokeCap.Round);
        paint.setColor(inkColor);

        const globalMul = isDenied ? 0.65 : 1;

        for (let i = 0; i < 29; i++) {
          const etchRaw = reduced ? 1 : (sec - i * 0.018) / 1.55;
          if (etchRaw <= 0) continue;
          const trimEnd = etchRaw >= 1 ? 1 : easeCssApprox(etchRaw);

          // inkShift: 4s ease-in-out infinite alternate (8s round-trip), delay -0.14s * i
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
      },
      { width: W, height: H }
    );
  });

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Canvas style={StyleSheet.absoluteFill} onSize={sizeSV}>
        <Picture picture={picture} />
      </Canvas>
    </View>
  );
}
