import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';

const TAU = Math.PI * 2;
const SERIES: ParticleShape[] = ['robot', 'knot', 'atom', 'book', 'robot', 'chart', 'knot'];

export type ParticleShape = 'robot' | 'knot' | 'atom' | 'book' | 'chart' | 'page' | 'tick' | 'lens';

function sp(x: number, p: number): number {
  return Math.sign(x) * Math.pow(Math.abs(x), p);
}

function buildField(name: ParticleShape, count: number): Array<[number, number, number, number]> {
  const cloud: Array<[number, number, number, number]> = [];
  let seed = 62717;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  for (let j = 0; j < count; j++) {
    const u = rnd();
    const v = rnd();
    const w = rnd();
    const a = TAU * u;
    const d = j / count;
    const L = d < 0.5 ? -1 : 1;
    const box = (x: number, y: number, h: number, k: number, z = 0, r = 0.46): [number, number, number] => [
      x + h * sp(Math.cos(a), r),
      y + k * sp(Math.sin(a), r),
      z,
    ];

    let x = 0;
    let y = 0;
    let z = 0;
    let b = 1;

    if (name === 'robot') {
      const f = (d * 2) % 1;
      if (f < 0.64) {
        const h = 0.78 + 0.22 * v;
        [x, y, z] = box(0, 0.06, 0.8 * h, 0.6 * h, 0.32 * Math.cos(v * 2.8), 0.57);
        b = 1.15 - v * 0.26;
      } else if (f < 0.77) {
        [x, y, z] = box(L * 0.865, 0.07, 0.072 * Math.sqrt(v), 0.22 * Math.sqrt(v), 0.1 * w, 0.65);
      } else if (f < 0.86) {
        [x, y, z] = box(L * 0.252, -0.005, 0.057 * Math.sqrt(v), 0.124 * Math.sqrt(v), 0.375, 0.8);
      } else if (f < 0.92) {
        x = (u - 0.5) * 0.38;
        y = 0.255 - x * x * 1.55 + 0.04 * v;
        z = 0.387;
      } else if (f < 0.955) {
        x = 0.036 * (u - 0.5);
        y = -0.5 - v * 0.25;
        z = 0;
      } else {
        [x, y, z] = box(0, -0.78, Math.sqrt(v) * 0.085, Math.sqrt(v) * 0.085, 0.03 * w, 1);
      }
    } else if (name === 'atom') {
      const k = ((j % 3) * TAU) / 3;
      if (d < 0.15) {
        const r = 0.18 * Math.sqrt(v);
        x = r * Math.cos(a);
        y = r * Math.sin(a);
        z = w * 0.15;
      } else {
        const c = Math.cos(a) * 0.96;
        const s = 0.31 * Math.sin(a) + 0.061 * (v - 0.5);
        x = c * Math.cos(k) - s * Math.sin(k);
        y = c * Math.sin(k) + s * Math.cos(k);
        z = 0.4 * Math.sin(a);
      }
    } else if (name === 'book') {
      x = L * u * 0.86;
      y = ((j % 9) / 8) * 0.94 - 0.49 + 0.13 * Math.cos(u * 4.1) - v * 0.055;
      z = (0.5 - u) * 0.26;
      if ((d * 2) % 1 < 0.18) {
        x = j % 2 === 0 ? 0 : L * 0.86;
        y = w * 0.98 - 0.49 + (x === 0 ? 0.11 : -0.09);
        z = (0.5 - Math.abs(x)) * 0.26;
      }
    } else if (name === 'chart') {
      const k = j % 4;
      const h = [0.32, 0.61, 0.49, 0.85][k];
      x = (k - 1.5) * 0.44 + (u - 0.5) * 0.3;
      y = 0.7 - v * h * 1.7;
      z = 0.23 * w;
      if (d < 0.16) {
        x = (v - 0.5) * 1.8;
        y = 0.74 + w * 0.03;
      }
    } else if (name === 'page') {
      if (d < 0.52) [x, y, z] = box(0, 0, 0.61, 0.8, 0.08 * v, 0.26);
      else {
        x = -0.39 + u * (j % 5 === 0 ? 0.42 : 0.79);
        y = ((j % 5) - 2) * 0.24 + v * 0.062;
        z = 0.15;
      }
    } else if (name === 'tick') {
      x = -0.78 + u * 1.56;
      y = 0.56 - Math.abs(x + 0.24) * 1.14 + (v - 0.5) * 0.16;
      z = w * 0.12;
    } else if (name === 'lens') {
      if (d < 0.74) {
        const r = 0.55 + v * 0.1;
        x = -0.18 + Math.cos(a) * r;
        y = -0.18 + Math.sin(a) * r;
        z = w * 0.14;
      } else {
        x = 0.26 + u * 0.55;
        y = x + (v - 0.5) * 0.2;
        z = 0.15;
      }
    } else {
      const r = 0.62 + 0.25 * Math.cos(3 * a);
      const t = v * TAU;
      x = (r + 0.13 * Math.cos(t)) * Math.cos(a * 2);
      y = (r + 0.13 * Math.cos(t)) * Math.sin(a * 2);
      z = 0.45 * Math.sin(3 * a) + 0.135 * Math.sin(t);
    }

    cloud.push([x, y, z, b]);
  }
  return cloud;
}

export const CopilotParticles: React.FC<{
  shape?: ParticleShape;
  small?: boolean;
  cycle?: boolean;
  height?: number;
}> = ({ shape, small = false, cycle = true, height }) => {
  const { colors, reduceMotion, isAppActive } = useTheme();
  const count = small ? 140 : 280;
  const [tick, setTick] = useState(0);
  const birthRef = useRef(Date.now());

  useEffect(() => {
    if (reduceMotion || !isAppActive) return;
    const id = setInterval(() => setTick((t) => t + 1), 65);
    return () => clearInterval(id);
  }, [reduceMotion, isAppActive]);

  const secs = reduceMotion ? 0 : (Date.now() - birthRef.current) / 1000;
  const activeShape: ParticleShape = shape ?? (cycle && !small ? SERIES[Math.floor(secs / 3.45) % SERIES.length] : 'robot');

  const cloud = useMemo(() => buildField(activeShape, count), [activeShape, count]);

  const W = small ? 64 : 260;
  const H = small ? 64 : height ?? 168;
  const spin = activeShape === 'knot' ? secs * 0.68 : activeShape === 'atom' ? Math.sin(secs) * 0.72 : 0.33 * Math.sin(secs * 1.4);
  const tilt = 0.17 * Math.cos(secs * 1.8);
  const sy = Math.sin(spin);
  const cy = Math.cos(spin);
  const sx = Math.sin(tilt);
  const cx = Math.cos(tilt);

  return (
    <View style={[styles.wrap, { width: small ? W : '100%', height: H }]} accessible={false}>
      <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {cloud.map((pt, i) => {
          const [x, y, z, b] = pt;
          const X = x * cy - z * sy;
          const Z = x * sy + z * cy;
          const Y = y * cx + Z * sx;
          const scale = (small ? 0.42 : 0.41) * H * (1 + 0.16 * Z);
          const radius = (small ? 1.15 : 1.5) * (0.85 + 0.22 * Math.sin(i * 53.27) + Z * 0.22) * b;
          const alpha = Math.min(1, Math.max(0.18, 0.75 + Z * 0.4 + 0.12 * Math.sin(i * 16 + secs * 2)));
          return (
            <Circle
              key={i}
              cx={W / 2 + scale * X}
              cy={H * (0.51 + 0.02 * Math.sin(secs * 2.2)) + scale * Y}
              r={Math.max(0.65, radius)}
              fill={colors.ink}
              fillOpacity={alpha}
            />
          );
        })}
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
