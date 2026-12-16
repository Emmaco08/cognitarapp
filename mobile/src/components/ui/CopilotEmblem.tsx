import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Ellipse, G } from 'react-native-svg';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';

const AnimatedEllipse =
  typeof Animated.createAnimatedComponent === 'function'
    ? Animated.createAnimatedComponent(Ellipse)
    : Ellipse;

const EASE_V12 = Easing.bezier(0.18, 0.84, 0.22, 1);
const PETAL_INDICES = [0, 1, 2, 3, 4, 5] as const;

interface PetalProps {
  index: number;
  color: string;
  strokeWidth: number;
  animateEntry: boolean;
}

const FlowerPetal: React.FC<PetalProps> = ({
  index,
  color,
  strokeWidth,
  animateEntry,
}) => {
  const progress = useSharedValue(animateEntry ? 0 : 1);

  useEffect(() => {
    if (!animateEntry) {
      progress.value = 1;
      return;
    }
    progress.value = 0;
    progress.value = withDelay(
      index * 39,
      withTiming(1, {
        duration: 800,
        easing: EASE_V12,
      })
    );
  }, [animateEntry, index, progress]);

  const animatedProps = useAnimatedProps(() => {
    const dash = 1 + 59 * progress.value;
    return {
      strokeDasharray: `${dash} 80`,
      opacity: 0.1 + 0.9 * progress.value,
    };
  });

  return (
    <AnimatedEllipse
      cx={16}
      cy={9.5}
      rx={4.65}
      ry={7.3}
      transform={`rotate(${60 * index} 16 16)`}
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      animatedProps={animatedProps}
    />
  );
};

export interface CopilotFlowerMarkProps {
  size?: number;
  color: string;
  strokeWidth?: number;
  animateEntry?: boolean;
  busy?: boolean;
}

/**
 * Exact V12 six-petal Copilot flower emblem.
 * Six ellipses at (16, 9.5), rx 4.65, ry 7.3 rotated 60 deg increments about (16, 16) once.
 */
export const CopilotFlowerMark: React.FC<CopilotFlowerMarkProps> = ({
  size = 29,
  color,
  strokeWidth = 1.65,
  animateEntry = false,
  busy = false,
}) => {
  const { reduceMotion, isAppActive } = useTheme();
  const shouldAnimateEntry = animateEntry && !reduceMotion;
  const shouldSpin = busy && !reduceMotion && isAppActive;

  const bloom = useSharedValue(shouldAnimateEntry ? 0 : 1);
  const spinDeg = useSharedValue(0);

  useEffect(() => {
    if (!shouldAnimateEntry) {
      bloom.value = 1;
      return;
    }
    bloom.value = 0;
    bloom.value = withTiming(1, {
      duration: 800,
      easing: EASE_V12,
    });
  }, [shouldAnimateEntry, bloom]);

  useEffect(() => {
    if (shouldSpin) {
      const startDeg = spinDeg.value % 360;
      spinDeg.value = startDeg;
      spinDeg.value = withRepeat(
        withTiming(startDeg + 360, {
          duration: 5800,
          easing: Easing.linear,
        }),
        -1,
        false
      );
    } else {
      cancelAnimation(spinDeg);
      const rem = spinDeg.value % 360;
      if (Math.abs(rem) > 1 && !reduceMotion) {
        const nextStop = rem > 180 ? 360 : 0;
        spinDeg.value = withTiming(nextStop, {
          duration: 320,
          easing: EASE_V12,
        });
      } else {
        spinDeg.value = 0;
      }
    }
  }, [shouldSpin, reduceMotion, spinDeg]);

  const groupStyle = useAnimatedStyle(() => {
    const p = bloom.value;
    const entryDeg = -95 * (1 - p);
    const scale = 0.65 + 0.35 * p;
    return {
      transform: [
        { rotate: `${entryDeg + spinDeg.value}deg` },
        { scale },
      ],
    };
  });

  return (
    <Animated.View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[{ width: size, height: size }, groupStyle]}
    >
      <Svg width={size} height={size} viewBox="0 0 32 32">
        <G>
          {PETAL_INDICES.map((j) => (
            <FlowerPetal
              key={j}
              index={j}
              color={color}
              strokeWidth={strokeWidth}
              animateEntry={shouldAnimateEntry}
            />
          ))}
        </G>
      </Svg>
    </Animated.View>
  );
};

export interface CopilotNavEmblemProps {
  busy?: boolean;
  compact?: boolean;
}

/**
 * Raised ink disk emblem for the center staff navigation tab (44dp disk, 5dp paper clearance).
 */
export const CopilotNavEmblem: React.FC<CopilotNavEmblemProps> = ({
  busy = false,
  compact = false,
}) => {
  const { colors, reduceMotion } = useTheme();
  const diskScale = useSharedValue(reduceMotion ? 1 : 0.75);

  useEffect(() => {
    if (reduceMotion) {
      diskScale.value = 1;
      return;
    }
    diskScale.value = 0.75;
    diskScale.value = withSequence(
      withTiming(1.055, { duration: 385, easing: EASE_V12 }),
      withTiming(1, { duration: 165, easing: EASE_V12 })
    );
  }, [reduceMotion, diskScale]);

  const diskStyle = useAnimatedStyle(() => ({
    transform: [{ scale: diskScale.value }],
  }));

  const diskSize = compact ? 38 : 44;
  const flowerSize = compact ? 24 : 29;

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.clearanceRing,
        {
          backgroundColor: colors.paper,
          borderRadius: (diskSize + 10) / 2,
        },
      ]}
    >
      <Animated.View
        style={[
          styles.disk,
          {
            width: diskSize,
            height: diskSize,
            borderRadius: diskSize / 2,
            backgroundColor: colors.ink,
          },
          diskStyle,
        ]}
      >
        <CopilotFlowerMark
          size={flowerSize}
          color={colors.paper}
          strokeWidth={1.65}
          animateEntry
          busy={busy}
        />
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  clearanceRing: {
    padding: 5,
    marginTop: -21,
    marginBottom: -3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disk: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
