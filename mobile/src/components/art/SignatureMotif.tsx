import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';

const TAU = Math.PI * 2;

export const SignatureMotif: React.FC<{
  seedName: string;
  size?: number;
  color?: string;
}> = ({ seedName, size = 148, color = '#ffffff' }) => {
  const { reduceMotion, isAppActive } = useTheme();
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion || !isAppActive) {
      spin.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 32000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, isAppActive, spin]);

  const shape = useMemo(() => {
    let key = 0;
    for (const ch of seedName || 'CogniTara') {
      key = (key * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
    }
    return (key + (seedName?.length ?? 0) + 2) % 5;
  }, [seedName]);

  const paths = useMemo(() => {
    const out: Array<{ d: string; opacity: number }> = [];
    const lines = 22;
    const steps = 40;
    for (let j = 0; j < lines; j++) {
      const u = j / lines;
      const b = TAU * u;
      const c = Math.cos(b);
      const s = Math.sin(b);
      const q = u * 2 - 1;
      let d = '';
      for (let i = 0; i <= steps; i++) {
        const t = (TAU * i) / steps;
        const X = Math.cos(t);
        const Y = Math.sin(t);
        let x = 0;
        let y = 0;
        let z = 0;
        if (shape === 0) {
          const a = 1.45 * q;
          const v = 0.52 + 0.34 * Math.cos(q * 3.1);
          x = 0.84 * X * Math.cos(a) - v * 0.45 * Y * Math.sin(a);
          y = 0.84 * X * Math.sin(a) + v * 0.45 * Math.cos(a);
          z = q * 0.38 + Y * 0.45;
        } else if (shape === 1) {
          const r = 0.64 + 0.255 * Math.cos(t);
          x = r * c;
          y = r * s;
          z = 0.26 * Y + 0.32 * Math.sin(3 * b);
        } else if (shape === 2) {
          const v = 0.5 + 0.27 * Math.cos(q * 3.7);
          x = v * X;
          y = q * 0.78;
          z = v * Y;
        } else if (shape === 3) {
          const r = 0.58 + 0.28 * Math.cos(t * 2 + b);
          x = r * Math.cos(t);
          y = r * Math.sin(t) * 0.82;
          z = 0.38 * Math.sin(t * 2 - b);
        } else {
          const r = 0.68 + 0.22 * Math.sin(3 * b);
          x = r * Math.cos(t) * Math.cos(b * 0.5);
          y = r * Math.sin(t);
          z = 0.4 * Math.sin(b);
        }
        const px = 80 + (x * 58 + z * 16);
        const py = 80 + (y * 58 - z * 12);
        d += `${i === 0 ? 'M' : 'L'}${px.toFixed(1)} ${py.toFixed(1)} `;
      }
      out.push({ d, opacity: 0.22 + (j / lines) * 0.55 });
    }
    return out;
  }, [shape]);

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <Animated.View style={{ width: size, height: size, transform: [{ rotate }] }} accessible={false}>
      <Svg width={size} height={size} viewBox="0 0 160 160" fill="none">
        {paths.map((p, idx) => (
          <Path key={idx} d={p.d} stroke={color} strokeWidth={0.95} strokeOpacity={p.opacity} />
        ))}
      </Svg>
    </Animated.View>
  );
};

export const AdminOrbit: React.FC<{ size?: number }> = ({ size = 160 }) => {
  const { reduceMotion, isAppActive } = useTheme();
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion || !isAppActive) {
      spin.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 24000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, isAppActive, spin]);

  const rings = useMemo(() => {
    const out: Array<{ d: string; opacity: number }> = [];
    const s = 0.9;
    for (let j = 0; j < 22; j++) {
      const u = j / 21;
      const angle = u * TAU + s * 0.28;
      const h = Math.sin(s * 0.7 + u * TAU) * 0.23 + 0.53;
      let d = '';
      for (let k = 0; k <= 44; k++) {
        const a = (TAU * k) / 44;
        const r = (99 + 44 * Math.cos(a)) * (1 + 0.11 * Math.cos(3 * angle + s));
        const x = r * Math.cos(angle);
        const y = r * Math.sin(angle);
        const z = 68 * Math.sin(a) + 23 * Math.cos(3 * angle + s);
        const dd = 0.56 * y - 0.83 * z;
        const depth = 0.83 * y + 0.56 * z;
        const factor = 1 + depth * 0.001;
        const px = 204 + factor * (0.89 * x + 0.46 * dd);
        const py = 200 + factor * (0.89 * dd - 0.46 * x);
        d += `${k === 0 ? 'M' : 'L'}${px.toFixed(1)} ${py.toFixed(1)} `;
      }
      out.push({ d, opacity: Math.min(0.88, Math.max(0.18, h + 0.19 * Math.sin(angle))) });
    }
    return out;
  }, []);

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <Animated.View style={{ width: size, height: size, transform: [{ rotate }] }} accessible={false}>
      <Svg width={size} height={size} viewBox="0 0 410 410" fill="none">
        {rings.map((ring, idx) => (
          <Path key={idx} d={ring.d} stroke="#ffffff" strokeWidth={1.9} strokeOpacity={ring.opacity} />
        ))}
      </Svg>
    </Animated.View>
  );
};

export const CompassIcon: React.FC<{ size?: number }> = ({ size = 40 }) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.compass, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.wash }]}>
      <Svg width={25} height={25} viewBox="0 0 32 32" fill="none">
        <Circle cx={16} cy={16} r={13} stroke={colors.ink} strokeWidth={1.8} />
        <Path d="M22 10 18.4 18.4 10 22 13.6 13.6Z" stroke={colors.ink} strokeWidth={1.8} />
        <Path d="M22 10 18.4 18.4 13.6 13.6Z" fill={colors.ink} />
      </Svg>
    </View>
  );
};

export const SignalWave: React.FC<{ restored?: boolean }> = ({ restored = false }) => {
  const { colors } = useTheme();
  const shift = restored ? 32 : 0;

  return (
    <View style={styles.signalWrap} accessible={false}>
      <Svg width="100%" height={160} viewBox="0 0 346 160" fill="none">
        {[0, 1].map((side) => (
          <G key={side} transform={side ? `translate(${346 - shift}, 0) scale(-1, 1)` : `translate(${shift}, 0)`}>
            {Array.from({ length: 18 }, (_, i) => (
              <Path
                key={i}
                d={`M-50 ${20 + i * 7} C40 ${200 - i * 11} 68 ${-36 + i * 12} 141 80`}
                stroke={colors.ink}
                strokeWidth={0.88}
                strokeOpacity={0.55}
              />
            ))}
            <Circle cx={141} cy={80} r={5} fill={colors.ink} />
            {!restored ? <Circle cx={141} cy={80} r={13} stroke={colors.ink} strokeWidth={0.9} strokeOpacity={0.5} /> : null}
          </G>
        ))}
        {restored ? (
          <G>
            <Circle cx={173} cy={80} r={19} fill={colors.ink} stroke={colors.paper} strokeWidth={4} />
            <Path d="M166 80l5 5 9-10" stroke={colors.paper} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
          </G>
        ) : null}
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  compass: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  signalWrap: {
    width: '100%',
    height: 168,
    marginVertical: 12,
  },
});
