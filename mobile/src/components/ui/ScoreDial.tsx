import React from 'react';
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
 * Exact 1-to-1 port of V11 `.performance` & `.dial` (v5.css lines 69-83):
 * Left 59%: 48-tick monochrome radial arc with centered large percentage + `Term average`.
 * Right 41%: Two stacked facts separated by `#ffffff24` border:
 *   1. `Released` / `3 of 4`
 *   2. `Highest score` / `95% ↗`
 */
export const ScoreDial: React.FC<ScoreDialProps> = ({
  average,
  releasedCount,
  totalCount,
  highestScore,
  onSummaryPress,
  onHighestPress,
}) => {
  const { isDark } = useTheme();
  const pct = average !== null ? Math.max(0, Math.min(100, Math.round(average))) : 0;
  const ticks = 48;
  const filledTicks = Math.round((pct / 100) * ticks);
  const total = totalCount ?? releasedCount;

  // Segmented arc from 135 deg to 405 deg (270 degree sweep)
  const cx = 100;
  const cy = 98;
  const rInner = 68;
  const rOuter = 84;

  const segments = Array.from({ length: ticks }, (_, idx) => {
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
          {segments.map((seg, i) => (
            <Path
              key={i}
              d={seg.d}
              stroke={seg.active ? '#ffffff' : 'rgba(255,255,255,0.22)'}
              strokeWidth={2.5}
              strokeLinecap="round"
            />
          ))}
        </Svg>
        <View style={styles.dialCenter}>
          <Text style={styles.dialNum}>{average !== null ? `${pct}%` : 'N/A'}</Text>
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
