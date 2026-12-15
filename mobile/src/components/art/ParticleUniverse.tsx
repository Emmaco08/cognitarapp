import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';

const TAU = Math.PI * 2;
const COUNT = 960;

interface Point3D {
  x: number;
  y: number;
  z: number;
  a: number;
  r: number;
}

function generateChapterPoints(chapter: number, secs: number): Point3D[] {
  let seed = 115;
  const rnd = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  const pts: Point3D[] = [];
  const spin = secs * 0.24;
  const c = Math.cos(spin);
  const s = Math.sin(spin);
  const rx = Math.sin(secs * 0.73) * 0.14;
  const ry = Math.sin(secs * 0.65) * 0.26;

  for (let j = 0; j < COUNT; j++) {
    const u = rnd();
    const v = rnd();
    const w = rnd();
    const rr = rnd();
    let x = 0;
    let y = 0;
    let z = 0;
    let alpha = 0.85;
    let size = 1.15;

    if (chapter === 0) {
      // Globe with crisp curved parallels + 3 orbital rings
      if (j < 780) {
        const ringCount = 26;
        const perRing = 30;
        const ringIdx = Math.floor(j / perRing);
        const colIdx = j % perRing;
        const lat = ((ringIdx + 0.5) / ringCount - 0.5) * Math.PI;
        const theta = (colIdx / perRing) * TAU + Math.sin(lat * 3) * 0.26;
        const gx = Math.cos(lat) * Math.cos(theta);
        const gy = Math.sin(lat);
        const gz = Math.cos(lat) * Math.sin(theta);
        x = gx * c - gz * s;
        z = gz * c + gx * s;
        y = gy;
        alpha = z < 0 ? 0.18 : 0.62 + 0.34 * w;
        size = z < 0 ? 0.85 : 1.2 + v * 0.35;
      } else {
        const h = Math.floor((j - 780) / 60);
        const q = (((j - 780) % 60) / 60) * TAU + secs * (0.28 + h * 0.12);
        x = (1.24 + h * 0.055) * Math.cos(q);
        y = Math.sin(q) * (0.22 + h * 0.11);
        z = Math.sin(q) * 1.24;
        const rot = h * 0.22 - 0.28 + rx;
        const xx = x * Math.cos(rot) - y * Math.sin(rot);
        y = y * Math.cos(rot) + x * Math.sin(rot);
        x = xx;
        alpha = z < 0 && x * x + y * y < 1 ? 0.08 : 0.72;
        size = (j - 780) % 60 === 0 ? 2.6 : 1.0 + 0.35 * rr;
      }
      const tilt = -0.32 + rx;
      const xx = x * Math.cos(tilt) - y * Math.sin(tilt);
      y = x * Math.sin(tilt) + y * Math.cos(tilt);
      x = xx;
    } else if (chapter === 1) {
      // Open book with central binding and flexing pages
      const leaf = j % 2 ? 1 : -1;
      const level = j < 220 ? 0 : 1 + Math.floor((j - 220) / 60);
      const f = j < 220 ? (Math.floor(j / 2) % 11) / 10 : u;
      const g = j < 220 ? Math.floor(j / 22) / 9 - 0.5 : v - 0.5;
      const xx = leaf * (0.04 + f * 0.96);
      const af = Math.abs(xx);
      x = xx * 1.12;
      y = 0.06 + g * 0.96 - 0.34 * Math.sin(af * 2.8) - 0.1 * af + level * 0.07 * af;
      z = g * 1.1;
      if (level >= 1) {
        const theta = (0.5 + 0.5 * Math.sin(secs * 1.32 + level * 0.74)) * 0.9;
        x *= Math.cos(theta);
        y -= Math.sin(theta) * af * 0.78;
      }
      y += x * 0.11;
      alpha = level ? 0.65 : 0.92;
      size = level ? 1.55 : 1.85;
    } else if (chapter === 2) {
      // 5 rising progress bars
      const bar = j % 5;
      const row = Math.floor(j / 5);
      const heights = [0.64, 1.13, 0.89, 1.55, 1.94];
      const h = heights[bar] * (0.93 + 0.07 * Math.sin(secs * 2.4 - bar));
      x = (bar - 2) * 0.45 + (((row % 6) / 5) - 0.5) * 0.28;
      y = 0.86 - h * (Math.floor(row / 6) / 11);
      z = 0.24 * (rr - 0.5);
      alpha = 0.42 + bar * 0.14;
      size = 2.05;
    } else if (chapter === 3) {
      // Copilot knotted torus
      const t = ((j % 34) / 34) * TAU + secs * 0.32;
      const b = Math.floor(j / 34) * (TAU / 10);
      const d = 0.8 + 0.28 * Math.cos(b + 3 * t + secs);
      x = d * Math.cos(t);
      y = d * Math.sin(t) + 0.12 * Math.cos(3 * t - secs);
      z = 0.5 * Math.sin(b + 3 * t + secs);
      alpha = Math.min(1, Math.max(0.25, 0.58 + z * 0.65));
      size = 1.8 + z * 0.5;
    } else if (chapter === 4) {
      // School cloud infinity figure-8 wave
      const dir = j % 2 ? 1 : -1;
      const t = ((j % 68) / 68) * TAU + secs * 0.82 * dir;
      const a = Math.floor(j / 68) * 0.26;
      x = Math.cos(t) * 1.12;
      y = 0.56 * Math.sin(2 * t + a * 0.31);
      z = 0.48 * Math.sin(t) + 0.18 * Math.cos(a * 2);
      alpha = 0.55 + 0.4 * Math.sin(t * 2 + secs);
      size = 1.85 + 0.55 * Math.cos(t + secs);
    } else {
      // Padlock body + shackle
      if (j < 105) {
        const h = (j / 105) * 2.35 - 0.39;
        const d = 0.49 + 0.08 * Math.cos(v * TAU);
        const a = Math.min(1.57, Math.max(0, h));
        x = h < 0 ? -d : h > 1.57 ? d : -d * Math.cos(2 * a);
        y = -0.58 - d * Math.sin(2 * a) + Math.max(-h, h - 1.57, 0);
        y -= 0.1 * (0.5 + 0.5 * Math.sin(secs * 1.9));
        z = 0.08 * Math.sin(v * TAU);
      } else {
        const col = ((j - 105) % 16) / 15;
        const row = Math.floor((j - 105) / 16) / 14;
        x = (col - 0.5) * 1.48;
        y = -0.18 + row * 1.06;
        // Clear keyhole center
        const distHole = Math.hypot(x, y - 0.24);
        if (distHole < 0.18 || (Math.abs(x) < 0.08 && y > 0.24 && y < 0.62)) {
          x += x >= 0 ? 0.28 : -0.28;
        }
        z = (j % 5 === 0 ? -1 : 1) * 0.16;
      }
      y += 0.09;
      alpha = z < -0.1 ? 0.28 : 0.88;
      size = 1.8;
    }

    if (chapter !== 0) {
      const turn = ry + 0.17;
      const xx = x * Math.cos(turn) + z * Math.sin(turn);
      z = z * Math.cos(turn) - x * Math.sin(turn);
      x = xx;
      y -= z * (rx + 0.13);
    }

    pts.push({ x, y, z, a: Math.min(1, Math.max(0.08, alpha)), r: Math.max(0.9, size) });
  }
  return pts;
}

export const ParticleUniverse: React.FC<{ chapter: number; height?: number }> = ({
  chapter,
  height = 290,
}) => {
  const { colors, reduceMotion, isAppActive } = useTheme();
  const [tick, setTick] = useState(0);
  const startRef = useRef(Date.now());

  useEffect(() => {
    if (reduceMotion || !isAppActive) return;
    const id = setInterval(() => {
      setTick((t) => t + 1);
    }, 55);
    return () => clearInterval(id);
  }, [reduceMotion, isAppActive]);

  const secs = reduceMotion ? 0.45 : (Date.now() - startRef.current) / 1000;
  const points = useMemo(() => generateChapterPoints(chapter, secs), [chapter, tick, reduceMotion]);

  const vw = 340;
  const vh = 280;
  const cx = vw / 2;
  const cy = vh / 2;
  const unit = 96;

  return (
    <View style={[styles.wrap, { height }]} accessible={false}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${vw} ${vh}`}>
        {points.map((pt, idx) => {
          const depth = 1 + pt.z * 0.085;
          return (
            <Circle
              key={idx}
              cx={cx + pt.x * unit * depth}
              cy={cy + pt.y * unit * depth}
              r={pt.r * depth * 0.72}
              fill={colors.ink}
              fillOpacity={pt.a}
            />
          );
        })}
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
