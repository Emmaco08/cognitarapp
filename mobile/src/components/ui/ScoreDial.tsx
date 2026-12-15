import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { Icon } from './Icon';

export interface ScoreDialProps {
  average: number | null;
  releasedCount: number;
  totalCount?: number;
  highestScore: number | null;
  onSummaryPress?: () => void;
  onHighestPress?: () => void;
}

/**
 * Exact 1-to-1 port of V11 `.performance`, `.dial`, `@keyframes meter`, and `work.js` score count:
 * - 61 ticks (`0..60`, `meter` 370ms delayed `12i` ms) on 270deg radial sweep.
 * - Released average counts up from 0 over 950ms cubic ease-out: `round(target * (1 - (1 - t)^3))`.
 * - Right 41%: Released (`X of Y`) and Highest score (`N% ↗`).
 */
export const ScoreDial: React.FC<ScoreDialProps> = ({
  average,
  releasedCount,
  totalCount,
  highestScore,
  onSummaryPress,
  onHighestPress,
}) => {
  const { isDark, reduceMotion } = useTheme();
  const targetPct = average !== null ? Math.max(0, Math.min(100, Math.round(average))) : 0;
  const ticks = 61;
  const filledTicks = Math.round((targetPct / 100) * ticks);
  const total = totalCount ?? releasedCount;

  const [displayPct, setDisplayPct] = useState(reduceMotion ? targetPct : 0);
  // Single sweep progress driving staggered 61-tick reveal (`0..1`, total span = 60*12 + 370 = 1090ms)
  const [revealTickCount, setRevealTickCount] = useState(reduceMotion ? ticks : 0);

  useEffect(() => {
    if (average === null) {
      setDisplayPct(0);
      setRevealTickCount(ticks);
      return;
    }
    if (reduceMotion) {
      setDisplayPct(targetPct);
      setRevealTickCount(ticks);
      return;
    }

    // Exact work.js `animateScores()` cubic ease-out over 950ms + 12ms-staggered 61-tick sweep
    const start = Date.now();
    let rafId = 0;
    let alive = true;
    const step = () => {
      if (!alive) return;
      const elapsed = Date.now() - start;
      const t = Math.min(1, elapsed / 950);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayPct(Math.round(targetPct * eased));

      // Each tick i starts at 12*i ms and completes at 12*i + 370 ms
      const lit = Math.min(ticks, Math.floor(elapsed / 12) + 1);
      setRevealTickCount(lit);

      if (elapsed < 1100) {
        rafId = requestAnimationFrame(step);
      } else {
        setDisplayPct(targetPct);
        setRevealTickCount(ticks);
      }
    };
    rafId = requestAnimationFrame(step);
    return () => {
      alive = false;
      cancelAnimationFrame(rafId);
    };
  }, [average, targetPct, reduceMotion, ticks]);

  // 61-tick radial arc from 135 deg to 405 deg (270 degree sweep)
  const segments = useMemo(() => {
    const cx = 100;
    const cy = 98;
    const rInner = 68;
    const rOuter = 84;
    return Array.from({ length: ticks }, (_, idx) => {
      const angleDeg = 135 + (idx / (ticks - 1)) * 270;
      const rad = (angleDeg * Math.PI) / 180;
      const x1 = cx + rInner * Math.cos(rad);
      const y1 = cy + rInner * Math.sin(rad);
      const x2 = cx + rOuter * Math.cos(rad);
      const y2 = cy + rOuter * Math.sin(rad);
      return {
        d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`,
        active: idx < filledTicks,
      };
    });
  }, [ticks, filledTicks]);

  const handleHighest = onHighestPress ?? onSummaryPress;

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
        <Svg width="100%" height={172} viewBox="0 0 200 180">
          {segments.map((seg, i) => {
            const revealed = i < revealTickCount;
            const strokeColor = seg.active
              ? revealed
                ? '#ffffff'
                : 'rgba(255,255,255,0.09)'
              : revealed
              ? 'rgba(255,255,255,0.22)'
              : 'rgba(255,255,255,0.06)';
            return (
              <Path
                key={i}
                d={seg.d}
                stroke={strokeColor}
                strokeWidth={2.2}
                strokeLinecap="round"
                strokeDasharray={revealed ? undefined : '2 18'}
              />
            );
          })}
        </Svg>
        <View style={styles.dialCenter}>
          <Text style={styles.dialNum}>{average !== null ? `${displayPct}%` : 'N/A'}</Text>
          <Text style={styles.dialLabel}>Term average</Text>
        </View>
      </View>

      <View style={styles.facts}>
        <View style={styles.fact}>
          <Text style={styles.factSub}>Released</Text>
          <Text style={styles.factVal}>
            {releasedCount} of {total}
          </Text>
        </View>

        <Pressable
          onPress={handleHighest}
          disabled={!handleHighest}
          accessibilityRole={handleHighest ? 'button' : 'none'}
          style={[styles.fact, styles.factBorder]}
        >
          <Text style={styles.factSub}>Highest score</Text>
          <View style={styles.factLinkRow}>
            <Text style={styles.factVal}>
              {highestScore !== null ? `${Math.round(highestScore)}%` : 'N/A'}
            </Text>
            {highestScore !== null ? (
              <Icon name="arrow-up-right" size={16} color="#ffffff" />
            ) : null}
          </View>
        </Pressable>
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
