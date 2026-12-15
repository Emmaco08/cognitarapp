import React, { useEffect } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import {
  Canvas,
  PaintStyle,
  Picture,
  Skia,
  createPicture,
} from '@shopify/react-native-skia';
import type { SkPicture } from '@shopify/react-native-skia';
import {
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import { cap01, TAU } from './particleMath';

export interface AdminOrbitCanvasProps {
  size?: number;
  paused?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Exact 1-to-1 GPU Skia port of principal.js `drawOrbit()` 38-loop 3D torus
 * rendered on the Admin Home dark hero card.
 */
export function AdminOrbitCanvas({
  size = 195,
  paused = false,
  style,
}: AdminOrbitCanvasProps) {
  const { reduceMotion, isAppActive } = useTheme();
  const sizeSV = useSharedValue(size);
  const reduceSV = useSharedValue(reduceMotion);
  const clockSec = useSharedValue(0);
  const accMs = useSharedValue(0);

  useEffect(() => {
    sizeSV.value = size;
  }, [size, sizeSV]);

  useEffect(() => {
    reduceSV.value = reduceMotion;
  }, [reduceMotion, reduceSV]);

  const shouldAnimate = !reduceMotion && !paused && isAppActive;

  useFrameCallback((fi) => {
    'worklet';
    const dt = fi.timeSincePreviousFrame ?? 16.67;
    const clamped = dt > 64 ? 16.67 : dt;
    accMs.value += clamped;
    if (accMs.value >= 32) {
      clockSec.value += accMs.value * 0.001;
      accMs.value = 0;
    }
  }, shouldAnimate);

  const picture = useDerivedValue<SkPicture>(() => {
    'worklet';
    const sz = sizeSV.value;
    const reduced = reduceSV.value;
    const s = reduced ? 0.9 : clockSec.value;
    const unit = sz / 410;
    const scale = reduced ? 1 : 1 - Math.pow(1 - cap01(s / 0.78), 3);

    return createPicture(
      (canvas) => {
        const paint = Skia.Paint();
        paint.setAntiAlias(true);
        paint.setStyle(PaintStyle.Stroke);
        paint.setStrokeWidth(1.9 * unit);
        paint.setColor(Skia.Color('#ffffff'));

        const path = Skia.Path.Make();
        const sinS = 8 * Math.sin(s);

        for (let j = 0; j < 38; j++) {
          const u = j / 37;
          const angle = u * TAU + s * 0.28;
          const h = Math.sin(s * 0.7 + u * TAU) * 0.23 + 0.53;
          const cosAng = Math.cos(angle);
          const sinAng = Math.sin(angle);
          const ripple = 1 + 0.11 * Math.cos(3 * angle + s);
          const zOff = 23 * Math.cos(3 * angle + s);

          path.rewind();
          for (let k = 0; k <= 94; k++) {
            const a = (TAU * k) / 94;
            const r = (99 + 44 * Math.cos(a)) * ripple;
            const x = r * cosAng;
            const y = r * sinAng;
            const z = 68 * Math.sin(a) + zOff;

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
      },
      { width: sz, height: sz }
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
