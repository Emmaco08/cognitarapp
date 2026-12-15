import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Ellipse, Path } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { Icon } from '../ui/Icon';

export interface GateArtProps {
  variant: 'school' | 'login';
  denied?: boolean;
}

export const GateArt: React.FC<GateArtProps> = ({ variant, denied = false }) => {
  const { colors, reduceMotion, isAppActive, isShortHeight } = useTheme();
  const spin = useRef(new Animated.Value(0)).current;
  const sealScale = useRef(new Animated.Value(reduceMotion ? 1 : 0.4)).current;

  useEffect(() => {
    if (reduceMotion) {
      sealScale.setValue(1);
      return;
    }
    sealScale.setValue(0.35);
    Animated.spring(sealScale, {
      toValue: 1,
      damping: 14,
      stiffness: 180,
      useNativeDriver: true,
    }).start();
  }, [variant, denied, reduceMotion, sealScale]);

  useEffect(() => {
    if (variant !== 'login' || reduceMotion || !isAppActive) {
      spin.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 27000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [variant, reduceMotion, isAppActive, spin]);

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const height =
    variant === 'login'
      ? denied
        ? isShortHeight
          ? 74
          : 108
        : isShortHeight
        ? 92
        : 144
      : isShortHeight
      ? 132
      : 188;

  const badgeSize = isShortHeight ? 44 : 57;

  return (
    <View style={[styles.container, { height, marginVertical: denied ? 8 : isShortHeight ? 10 : 18 }]} accessible={false}>
      <Animated.View
        style={[
          styles.svgBox,
          variant === 'login' ? { transform: [{ rotate }] } : null,
          { opacity: denied ? 0.65 : 1 },
        ]}
      >
        <Svg width="100%" height="100%" viewBox="0 0 340 164" fill="none">
          {Array.from({ length: 29 }, (_, i) => {
            const opacity = 0.18 + ((i % 9) / 9) * 0.62;
            if (variant === 'login') {
              return (
                <Ellipse
                  key={i}
                  cx={170}
                  cy={82}
                  rx={56 + i * 0.6}
                  ry={23 + i * 0.92}
                  transform={`rotate(${i * 6.3} 170 82)`}
                  stroke={colors.ink}
                  strokeWidth={0.84}
                  strokeOpacity={opacity}
                />
              );
            }
            const x = 8 + 4.8 * i;
            const y = 16 + 1.6 * i;
            const w = 170 - x;
            const d = `M${x.toFixed(1)} 149 V${(y + w * 0.46).toFixed(1)} Q${x.toFixed(1)} ${y.toFixed(
              1
            )} 170 ${y.toFixed(1)} T${(340 - x).toFixed(1)} ${(y + w * 0.46).toFixed(1)} V149`;
            return (
              <Path
                key={i}
                d={d}
                stroke={colors.ink}
                strokeWidth={0.84}
                strokeLinecap="round"
                strokeOpacity={opacity}
              />
            );
          })}
        </Svg>
      </Animated.View>

      <Animated.View
        style={[
          styles.badge,
          {
            width: badgeSize,
            height: badgeSize,
            borderRadius: badgeSize / 2,
            backgroundColor: colors.ink,
            borderColor: colors.paper,
            top: variant === 'school' ? '61%' : undefined,
            transform: [{ scale: sealScale }],
          },
        ]}
      >
        <Icon
          name={variant === 'school' ? 'grad' : denied ? 'lock' : 'user'}
          size={denied ? 24 : 27}
          color={colors.paper}
        />
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  svgBox: {
    width: '100%',
    height: '100%',
    maxHeight: 208,
  },
  badge: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 5,
  },
});
