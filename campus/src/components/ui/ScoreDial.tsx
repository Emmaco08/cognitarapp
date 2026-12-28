import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  SharedValue,
  useAnimatedProps,
  useAnimatedReaction,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { useTourStore } from '../../stores/tourStore';
import { useSafeIsFocused } from '../../motion/useSafeIsFocused';
import { useScreenFocusEpoch } from '../../motion/v11Motion';
import { Icon } from './Icon';

const AnimatedPath: React.ComponentType<any> =
  typeof Animated.createAnimatedComponent === 'function'
    ? Animated.createAnimatedComponent(Path)
    : Path;

const TOTAL_TICKS = 61;
const TICK_STAGGER_MS = 12;
const TICK_REVEAL_MS = 370;
const TOTAL_SWEEP_MS = (TOTAL_TICKS - 1) * TICK_STAGGER_MS + TICK_REVEAL_MS; // 1090ms

export interface ScoreDialProps {
  average: number | null;
  releasedCount: number;
  totalCount?: number;
  highestScore: number | null;
  onReleasedPress?: () => void;
  onSummaryPress?: () => void;
  onHighestPress?: () => void;
}

const DialTick: React.FC<{
  d: string;
  index: number;
  active: boolean;
  sweepMs: SharedValue<number>;
}> = React.memo(({ d, index, active, sweepMs }) => {
  const startMs = index * TICK_STAGGER_MS;
  const restOpacity = active ? 1 : 0.22;

  const animatedProps = useAnimatedProps(() => {
    const raw = (sweepMs.value - startMs) / TICK_REVEAL_MS;
    const p = raw <= 0 ? 0 : raw >= 1 ? 1 : raw * raw * (3 - 2 * raw);
    return {
      strokeOpacity: 0.05 + (restOpacity - 0.05) * p,
    };
  });

  return (
    <AnimatedPath
      d={d}
      stroke="#ffffff"
      strokeWidth={2.5}
      strokeLinecap="round"
      fill="none"
      animatedProps={animatedProps}
    />
  );
});

/**
 * Exact 1-to-1 UI-thread port of V11 `.performance`, `.dial`, `@keyframes meter`, and `work.js` score count:
 * - 61 alternating major/minor ticks (`i % 5 === 0` length 16 vs minor length 9) on `viewBox="0 0 180 164"`.
 * - UI-thread Reanimated 950ms cubic ease-out (`1 - (1 - t)^3`) with throttled integer text updates (~16 steps).
 * - Shows `'-'` and omits `"Highest score"` when `releasedCount === 0`.
 * - Supports `onReleasedPress` on `"Released"` (`X of Y`) to open Academic Summary.
 */
export const ScoreDial: React.FC<ScoreDialProps> = ({
  average,
  releasedCount,
  totalCount,
  highestScore,
  onReleasedPress,
  onSummaryPress,
  onHighestPress,
}) => {
  const { isDark, reduceMotion } = useTheme();
  const isFocused = useSafeIsFocused();
  const focusEpoch = useScreenFocusEpoch();
  const tourActive = useTourStore((s) => s.active);

  const hasReleased = releasedCount > 0 && average !== null;
  const targetPct = hasReleased ? Math.max(0, Math.min(100, Math.round(average!))) : 0;
  const filledTicks = hasReleased ? Math.round((targetPct / 100) * TOTAL_TICKS) : 0;
  const total = totalCount ?? releasedCount;
  const skipMotion = reduceMotion || tourActive || useTourStore.getState().active;

  const [displayPct, setDisplayPct] = useState<number>(skipMotion ? targetPct : 0);
  const countSV = useSharedValue(skipMotion ? targetPct : 0);
  const sweepMs = useSharedValue(skipMotion ? TOTAL_SWEEP_MS : 0);

  useEffect(() => {
    if (!isFocused) return;
    if (!hasReleased) {
      setDisplayPct(0);
      countSV.value = 0;
      sweepMs.value = skipMotion
        ? TOTAL_SWEEP_MS
        : withTiming(TOTAL_SWEEP_MS, {
            duration: TOTAL_SWEEP_MS,
            easing: Easing.linear,
          });
      return;
    }
    if (skipMotion || useTourStore.getState().active) {
      setDisplayPct(targetPct);
      countSV.value = targetPct;
      sweepMs.value = TOTAL_SWEEP_MS;
      return;
    }

    setDisplayPct(0);
    countSV.value = 0;
    sweepMs.value = 0;
    countSV.value = withTiming(targetPct, {
      duration: 950,
      easing: Easing.out(Easing.cubic),
    });
    sweepMs.value = withTiming(TOTAL_SWEEP_MS, {
      duration: TOTAL_SWEEP_MS,
      easing: Easing.linear,
    });
  }, [isFocused, focusEpoch, hasReleased, targetPct, skipMotion, countSV, sweepMs]);

  // Throttle JS text updates to at most ~16 discrete steps over 950ms (zero 60fps JS setState loop)
  useAnimatedReaction(
    () => {
      if (targetPct <= 0) return 0;
      const val = countSV.value;
      if (val >= targetPct - 0.35) return targetPct;
      if (val <= 0.35) return 0;
      const stepSize = Math.max(1, Math.ceil(targetPct / 16));
      return Math.min(targetPct, Math.round(val / stepSize) * stepSize);
    },
    (nextVal, prevVal) => {
      if (nextVal !== prevVal && nextVal !== null) {
        runOnJS(setDisplayPct)(nextVal);
      }
    },
    [targetPct]
  );

  // Exact V11 geometry from work.js:11 (`M90 13v${i%5===0?16:9}` rotated `i*4.5-135` around `(90, 90)` on `0 0 180 164`)
  const tickGeometry = useMemo(() => {
    const cx = 90;
    const cy = 90;
    const rOuter = 77; // 90 - 13
    return Array.from({ length: TOTAL_TICKS }, (_, i) => {
      const len = i % 5 === 0 ? 16 : 9;
      const rInner = rOuter - len;
      const angleDeg = 135 + i * 4.5;
      const rad = (angleDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const x1 = cx + rOuter * cos;
      const y1 = cy + rOuter * sin;
      const x2 = cx + rInner * cos;
      const y2 = cy + rInner * sin;
      return `M ${x1.toFixed(2)} ${y1.toFixed(2)} L ${x2.toFixed(2)} ${y2.toFixed(2)}`;
    });
  }, []);

  const handleReleased = onReleasedPress ?? onSummaryPress;
  const handleHighest = onHighestPress ?? onSummaryPress;
  const showHighest = releasedCount > 0 && highestScore !== null;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: isDark ? '#202020' : '#141414',
          borderColor: isDark ? '#393939' : 'transparent',
          borderWidth: isDark ? 1 : 0,
        },
      ]}
    >
      <View style={styles.dialBox}>
        <Svg width="100%" height={168} viewBox="0 0 180 164">
          {tickGeometry.map((d, i) => (
            <DialTick
              key={i}
              d={d}
              index={i}
              active={i < filledTicks}
              sweepMs={sweepMs}
            />
          ))}
        </Svg>
        <View style={styles.dialCenter} pointerEvents="none">
          <Text style={styles.dialNum}>{hasReleased ? `${displayPct}%` : '-'}</Text>
          <Text style={styles.dialLabel}>Term average</Text>
        </View>
      </View>

      <View style={styles.facts}>
        <Pressable
          onPress={handleReleased}
          disabled={!handleReleased}
          accessibilityRole={handleReleased ? 'button' : 'none'}
          accessibilityLabel={`Released ${releasedCount} of ${total}`}
          style={({ pressed }) => [
            styles.fact,
            pressed && handleReleased ? { opacity: 0.72 } : null,
          ]}
        >
          <Text style={styles.factSub}>Released</Text>
          <View style={styles.factLinkRow}>
            <Text style={styles.factVal}>
              {releasedCount} of {total}
            </Text>
            {handleReleased ? (
              <Icon name="arrow-up-right" size={15} color="rgba(255,255,255,0.75)" />
            ) : null}
          </View>
        </Pressable>

        {showHighest ? (
          <Pressable
            onPress={handleHighest}
            disabled={!handleHighest}
            accessibilityRole={handleHighest ? 'button' : 'none'}
            accessibilityLabel={`Highest score ${Math.round(highestScore!)}%`}
            style={({ pressed }) => [
              styles.fact,
              styles.factBorder,
              pressed && handleHighest ? { opacity: 0.72 } : null,
            ]}
          >
            <Text style={styles.factSub}>Highest score</Text>
            <View style={styles.factLinkRow}>
              <Text style={styles.factVal}>{`${Math.round(highestScore!)}%`}</Text>
              <Icon name="arrow-up-right" size={16} color="#ffffff" />
            </View>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 28,
    paddingTop: 15,
    paddingBottom: 10,
    paddingLeft: 6,
    paddingRight: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dialBox: {
    width: '59%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  dialCenter: {
    position: 'absolute',
    top: '18%',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialNum: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 38,
    lineHeight: 44,
    letterSpacing: -2.2,
    fontVariant: ['tabular-nums'],
  },
  dialLabel: {
    color: '#dddddd',
    fontFamily: fonts.medium,
    fontSize: 11,
    marginTop: 2,
  },
  facts: {
    flex: 1,
    marginRight: 2,
  },
  fact: {
    paddingVertical: 12,
  },
  factBorder: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.14)',
  },
  factSub: {
    color: '#cccccc',
    fontFamily: fonts.medium,
    fontSize: 12,
    marginBottom: 4,
  },
  factLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  factVal: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 18,
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
});
