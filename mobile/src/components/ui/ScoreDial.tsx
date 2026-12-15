import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { Icon } from './Icon';

export interface ScoreDialProps {
  average: number | null;
  releasedCount: number;
  highestScore: number | null;
  onSummaryPress?: () => void;
}

export const ScoreDial: React.FC<ScoreDialProps> = ({
  average,
  releasedCount,
  highestScore,
  onSummaryPress,
}) => {
  const { isDark } = useTheme();
  const pct = average !== null ? Math.max(0, Math.min(100, Math.round(average))) : 0;
  const ticks = 36;
  const filledTicks = Math.round((pct / 100) * ticks);

  // Segmented arc from 135 deg to 405 deg (270 degree sweep)
  const cx = 100;
  const cy = 100;
  const rInner = 68;
  const rOuter = 82;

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
        <Svg width="100%" height={164} viewBox="0 0 200 180">
          {segments.map((seg, i) => (
            <Path
              key={i}
              d={seg.d}
              stroke={seg.active ? '#ffffff' : 'rgba(255,255,255,0.22)'}
              strokeWidth={3.2}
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
          <Text style={styles.factVal}>{releasedCount}</Text>
          <Text style={styles.factSub}>Released</Text>
        </View>
        <View style={[styles.fact, styles.factBorder]}>
          <Text style={styles.factVal}>{highestScore !== null ? `${Math.round(highestScore)}%` : 'N/A'}</Text>
          <Text style={styles.factSub}>Best score</Text>
        </View>
        {onSummaryPress ? (
          <Pressable
            onPress={onSummaryPress}
            accessibilityRole="button"
            style={[styles.fact, styles.factBorder]}
          >
            <View style={styles.factLinkRow}>
              <Text style={[styles.factVal, { fontSize: 15 }]}>Standing</Text>
              <Icon name="chevron-right" size={16} color="#ffffff" />
            </View>
            <Text style={styles.factSub}>View summary</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 28,
    paddingVertical: 14,
    paddingLeft: 8,
    paddingRight: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dialBox: {
    width: '58%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  dialCenter: {
    position: 'absolute',
    top: '22%',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialNum: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 36,
    letterSpacing: -2.0,
    fontVariant: ['tabular-nums'],
  },
  dialLabel: {
    color: '#cccccc',
    fontFamily: fonts.medium,
    fontSize: 11,
    marginTop: 2,
  },
  facts: {
    flex: 1,
  },
  fact: {
    paddingVertical: 10,
  },
  factBorder: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.14)',
  },
  factLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  factVal: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 18,
    fontVariant: ['tabular-nums'],
  },
  factSub: {
    color: '#cccccc',
    fontFamily: fonts.medium,
    fontSize: 11,
    marginTop: 2,
  },
});
