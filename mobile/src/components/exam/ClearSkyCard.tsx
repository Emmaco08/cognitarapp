import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { PrimaryButton } from '../ui/Button';

export const ClearSkyCard: React.FC<{
  hasResults: boolean;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ hasResults, actionLabel = 'View results', onAction }) => {
  const { isDark, reduceMotion, isAppActive } = useTheme();
  const launch = useSharedValue(reduceMotion ? 1 : 0);
  const glide = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      launch.value = 1;
      glide.value = 0;
      return;
    }
    launch.value = 0;
    launch.value = withTiming(1, {
      duration: 1050,
      easing: Easing.bezier(0.17, 0.79, 0.25, 1),
    });
    if (isAppActive) {
      glide.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 2700, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: 2700, easing: Easing.inOut(Easing.sin) })
        ),
        -1,
        false
      );
    }
  }, [reduceMotion, isAppActive, launch, glide]);

  const planeAnimStyle = useAnimatedStyle(() => {
    const l = launch.value;
    const g = glide.value;
    return {
      opacity: l,
      transform: [
        { translateX: (1 - l) * -48 + (-3 + 6 * g) },
        { translateY: (1 - l) * 69 + (4 - 11 * g) },
        { rotate: `${(1 - l) * -14 + (-3 + 6 * g)}deg` },
      ],
    };
  });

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
          backgroundColor: isDark ? '#202020' : '#131313',
          borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'transparent',
          borderWidth: isDark ? 1 : 0,
        },
      ]}
    >
      {/* Radial ambient glow matching student.css line 258 */}
      <Svg
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        preserveAspectRatio="none"
        viewBox="0 0 100 100"
      >
        <Defs>
          <RadialGradient id="csGlow" cx="87%" cy="33%" rx="68%" ry="120%">
            <Stop offset="0" stopColor={isDark ? '#393939' : '#353535'} />
            <Stop offset="1" stopColor={isDark ? '#202020' : '#131313'} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={100} height={100} fill="url(#csGlow)" />
      </Svg>

      {/* Dashed air trail & stars */}
      <View style={styles.artWrap} pointerEvents="none">
        <Svg width={166} height={188} viewBox="0 0 178 202" fill="none">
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
                opacity={0.78}
              />
            ))}
          </G>
        </Svg>

        {/* Animated gliding paper airplane */}
        <Animated.View style={[StyleSheet.absoluteFill, planeAnimStyle]}>
          <Svg width={166} height={188} viewBox="0 0 178 202" fill="none">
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
            <G>
              <Path d="M19 63L152 14L74 81Z" fill="url(#paperLight)" />
              <Path d="M74 81L152 14L68 111Z" fill="url(#foldShade)" />
              <Path d="M68 111L83 77L102 85Z" fill="#909090" />
              <Path d="M83 77L152 14L119 104Z" fill="url(#paperLight)" />
              <Path d="M19 63L152 14L119 104" stroke="#ffffff" strokeWidth={0.85} />
            </G>
          </Svg>
        </Animated.View>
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
            pill
            onPress={onAction}
            style={{ marginTop: 19 }}
          />
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 27,
    paddingTop: 23,
    paddingHorizontal: 21,
    paddingBottom: 21,
    marginTop: 18,
    overflow: 'hidden',
    position: 'relative',
    minHeight: 198,
    justifyContent: 'center',
  },
  artWrap: {
    position: 'absolute',
    right: -4,
    top: 8,
    width: 166,
    height: 188,
  },
  copy: {
    maxWidth: '64%',
    zIndex: 1,
  },
  title: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 34,
    lineHeight: 36,
    letterSpacing: -2.0,
  },
  accent: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontWeight: '400',
    fontSize: 40,
    letterSpacing: -2.0,
  },
  sub: {
    color: '#e0e0e0',
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: 10,
    lineHeight: 19,
  },
});
