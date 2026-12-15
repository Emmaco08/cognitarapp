import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { PrimaryButton } from '../ui/Button';

export const ClearSkyCard: React.FC<{
  hasResults: boolean;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ hasResults, actionLabel = 'View results', onAction }) => {
  const { isDark } = useTheme();
  const gliders: Array<[number, number, number]> = [
    [27, 51, 4],
    [48, 25, 2.5],
    [140, 108, 4],
    [55, 170, 3],
    [12, 94, 2.5],
    [158, 68, 2.4],
    [154, 159, 2],
  ];

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: isDark ? '#212121' : '#141414',
          borderColor: isDark ? '#393939' : 'transparent',
          borderWidth: isDark ? 1 : 0,
        },
      ]}
    >
      <View style={styles.artWrap} pointerEvents="none">
        <Svg width={155} height={175} viewBox="0 0 178 202" fill="none">
          <Defs>
            <LinearGradient id="paperLight" x1="0" y1="0" x2="0.86" y2="1">
              <Stop offset="0" stopColor="#ffffff" />
              <Stop offset="0.63" stopColor="#f4f4f4" />
              <Stop offset="1" stopColor="#b4b4b4" />
            </LinearGradient>
            <LinearGradient id="foldShade" x1="0" y1="0" x2="0.9" y2="0.65">
              <Stop offset="0" stopColor="#aaaaaa" />
              <Stop offset="1" stopColor="#393939" />
            </LinearGradient>
          </Defs>
          <Path
            d="M-28 207C23 220 149 182 123 147C100 117 64 165 105 167C174 170 139 84 67 107C36 117 25 147 20 135C14 124 45 101 74 84"
            stroke="#ffffff"
            strokeWidth={1.3}
            strokeLinecap="round"
            strokeDasharray="3 6"
            opacity={0.62}
          />
          <G>
            {gliders.map(([x, y, r], i) => (
              <Path
                key={i}
                d={`M${x - r} ${y}q${r} 0 ${r} ${-r}q0 ${r} ${r} ${r}q${-r} 0 ${-r} ${r}q0 ${-r} ${-r} ${-r}Z`}
                fill="#ffffff"
              />
            ))}
          </G>
          <G>
            <Path d="M19 63L152 14L74 81Z" fill="url(#paperLight)" />
            <Path d="M74 81L152 14L68 111Z" fill="url(#foldShade)" />
            <Path d="M68 111L83 77L102 85Z" fill="#909090" />
            <Path d="M83 77L152 14L119 104Z" fill="url(#paperLight)" />
            <Path d="M19 63L152 14L119 104" stroke="#ffffff" strokeWidth={0.85} />
          </G>
        </Svg>
      </View>

      <View style={styles.copy}>
        <Text style={styles.title}>
          All caught{'\n'}
          <Text style={styles.accent}>up.</Text>
        </Text>
        <Text style={styles.sub}>
          {hasResults ? 'No exams left to take.' : 'No exams available yet.'}
        </Text>
        {hasResults && onAction ? (
          <PrimaryButton
            title={actionLabel}
            variant="inverted"
            onPress={onAction}
            style={{ marginTop: 18 }}
          />
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 26,
    padding: 22,
    marginTop: 16,
    overflow: 'hidden',
    position: 'relative',
    minHeight: 196,
    justifyContent: 'center',
  },
  artWrap: {
    position: 'absolute',
    right: -8,
    bottom: -10,
    opacity: 0.95,
  },
  copy: {
    maxWidth: '64%',
    zIndex: 1,
  },
  title: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 30,
    lineHeight: 33,
    letterSpacing: -1.4,
  },
  accent: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontWeight: '400',
    fontSize: 33,
  },
  sub: {
    color: '#d1d1d1',
    fontFamily: fonts.medium,
    fontSize: 13.5,
    marginTop: 10,
    lineHeight: 20,
  },
});
