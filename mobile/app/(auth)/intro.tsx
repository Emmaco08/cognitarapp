import React, { useCallback, useEffect, useState } from 'react';
import { LayoutChangeEvent, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import { useAuthStore } from '../../src/stores/authStore';
import { CircleButton, Icon, LinkButton } from '../../src/components/ui';
import { ParticleUniverse } from '../../src/components/art/ParticleUniverse';
import { ONBOARDING_CHAPTERS } from '../../src/components/art/particleMath';

const EASE_V11 = Easing.bezier(0.2, 0.85, 0.23, 1);

function StepPill({
  active,
  compact,
  ink,
  shade,
  label,
  onPress,
}: {
  active: boolean;
  compact: boolean;
  ink: string;
  shade: string;
  label: string;
  onPress: () => void;
}) {
  const targetW = active ? (compact ? 28 : 43) : compact ? 14 : 18;
  const pillW = useSharedValue(targetW);

  useEffect(() => {
    pillW.value = withTiming(targetW, { duration: 550, easing: EASE_V11 });
  }, [targetW, pillW]);

  const animStyle = useAnimatedStyle(() => ({
    width: pillW.value,
  }));

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      style={styles.stepTouch}
    >
      <Animated.View
        style={[
          styles.stepBar,
          { backgroundColor: active ? ink : shade },
          animStyle,
        ]}
      />
    </Pressable>
  );
}

export default function IntroScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const {
    colors,
    isDark,
    toggleTheme,
    reduceMotion,
    width,
    height,
    isCompactWidth,
    isShortHeight,
  } = useTheme();
  const markIntroSeen = useAuthStore((s) => s.markIntroSeen);

  const isQa =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('qa') === '1';

  const [slide, setSlide] = useState(0);
  const [revealed, setRevealed] = useState(reduceMotion || isQa);
  const [fieldLayout, setFieldLayout] = useState<{ top: number; height: number }>({
    top: insets.top + 70,
    height: Math.max(220, height * 0.44),
  });

  // Chrome reveal animation (style.css lines 209-210: .story.opening -> revealed at age 1.19s)
  const chromeProgress = useSharedValue(reduceMotion || isQa ? 1 : 0);
  // Headline masked set-type reveal (style.css lines 202-213)
  const line1Progress = useSharedValue(reduceMotion || isQa ? 1 : 0);
  const line2Progress = useSharedValue(reduceMotion || isQa ? 1 : 0);
  const bodyProgress = useSharedValue(reduceMotion || isQa ? 1 : 0);
  // Forward arrow slide-in (motion.js line 32)
  const arrowX = useSharedValue(0);
  const arrowOp = useSharedValue(1);

  useEffect(() => {
    if (revealed) {
      if (reduceMotion || isQa) {
        chromeProgress.value = 1;
        line1Progress.value = 1;
        line2Progress.value = 1;
        bodyProgress.value = 1;
      } else {
        chromeProgress.value = withTiming(1, { duration: 680, easing: EASE_V11 });
        line1Progress.value = 0;
        line2Progress.value = 0;
        bodyProgress.value = 0;
        line1Progress.value = withTiming(1, { duration: 830, easing: EASE_V11 });
        line2Progress.value = withDelay(
          105,
          withTiming(1, { duration: 830, easing: EASE_V11 })
        );
        bodyProgress.value = withDelay(
          240,
          withTiming(1, { duration: 740, easing: EASE_V11 })
        );
      }
    }
  }, [revealed, reduceMotion, isQa, chromeProgress, line1Progress, line2Progress, bodyProgress]);

  const finishIntro = useCallback(async () => {
    await markIntroSeen();
    router.replace('/(auth)/school');
  }, [markIntroSeen, router]);

  const moveChapter = useCallback(
    (next: number) => {
      if (next >= ONBOARDING_CHAPTERS.length) {
        finishIntro();
        return;
      }
      if (next < 0 || next === slide) return;
      if (!revealed) setRevealed(true);
      setSlide(next);
      if (!reduceMotion && !isQa) {
        line1Progress.value = 0;
        line2Progress.value = 0;
        bodyProgress.value = 0;
        line1Progress.value = withTiming(1, { duration: 830, easing: EASE_V11 });
        line2Progress.value = withDelay(
          105,
          withTiming(1, { duration: 830, easing: EASE_V11 })
        );
        bodyProgress.value = withDelay(
          240,
          withTiming(1, { duration: 740, easing: EASE_V11 })
        );
        arrowX.value = -15;
        arrowOp.value = 0;
        arrowX.value = withTiming(0, { duration: 360, easing: EASE_V11 });
        arrowOp.value = withTiming(1, { duration: 360, easing: EASE_V11 });
      }
    },
    [
      slide,
      revealed,
      reduceMotion,
      isQa,
      finishIntro,
      line1Progress,
      line2Progress,
      bodyProgress,
      arrowX,
      arrowOp,
    ]
  );

  const handleSwipe = useCallback(
    (delta: -1 | 1) => {
      moveChapter(slide + delta);
    },
    [slide, moveChapter]
  );

  const handleFieldLayout = (e: LayoutChangeEvent) => {
    const { y, height: h } = e.nativeEvent.layout;
    if (h > 40) {
      setFieldLayout({ top: y, height: h });
    }
  };

  const chromeStyle = useAnimatedStyle(() => ({
    opacity: chromeProgress.value,
    transform: [{ translateY: (1 - chromeProgress.value) * 17 }],
  }));

  const line1Style = useAnimatedStyle(() => ({
    opacity: 0.3 + 0.7 * line1Progress.value,
    transform: [
      { translateY: (1 - line1Progress.value) * 62 },
      { rotate: `${(1 - line1Progress.value) * 4}deg` },
    ],
  }));

  const line2Style = useAnimatedStyle(() => ({
    opacity: 0.3 + 0.7 * line2Progress.value,
    transform: [
      { translateY: (1 - line2Progress.value) * 66 },
      { rotate: `${(1 - line2Progress.value) * 4}deg` },
    ],
  }));

  const bodyStyle = useAnimatedStyle(() => ({
    opacity: bodyProgress.value,
    transform: [{ translateY: (1 - bodyProgress.value) * 15 }],
  }));

  const arrowStyle = useAnimatedStyle(() => ({
    opacity: arrowOp.value,
    transform: [{ translateX: arrowX.value }],
  }));

  const chapter = ONBOARDING_CHAPTERS[slide];
  const padX = isCompactWidth ? 21 : 27;
  // Exact clamp(45px, min(13.8cqw, 7.25vh), 68px) from style.css line 200
  const headlineSize = isCompactWidth
    ? 40
    : Math.max(45, Math.min(68, Math.round(Math.min(width * 0.138, height * 0.0725))));
  const accentSize = Math.round(headlineSize * 1.13);
  const btnSize = isCompactWidth || isShortHeight ? 57 : 68;

  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: colors.paper,
          paddingTop: insets.top,
          paddingBottom: Math.max(28, insets.bottom + 18),
          paddingHorizontal: padX,
        },
      ]}
    >
      {/* Full-bleed 60 FPS GPU Particle Universe (opening #ct-mark -> 6 interactive 3D chapters) */}
      <ParticleUniverse
        chapter={slide}
        opening={!isQa && !reduceMotion}
        width={width}
        height={height}
        fieldTop={fieldLayout.top}
        fieldHeight={fieldLayout.height}
        paused={!isFocused}
        onOpeningReveal={() => setRevealed(true)}
        onSwipeChapter={handleSwipe}
      />

      {/* Top chapter progress pills + theme + Skip */}
      <Animated.View
        pointerEvents={revealed ? 'auto' : 'none'}
        style={[
          styles.storyTop,
          { minHeight: isShortHeight ? 55 : 70 },
          chromeStyle,
        ]}
      >
        <View style={styles.steps}>
          {ONBOARDING_CHAPTERS.map((ch, idx) => (
            <StepPill
              key={ch.tag}
              active={idx === slide}
              compact={isCompactWidth}
              ink={colors.ink}
              shade={colors.shade}
              label={ch.tag}
              onPress={() => moveChapter(idx)}
            />
          ))}
        </View>

        <View style={styles.topRight}>
          <CircleButton
            icon={isDark ? 'sun' : 'moon'}
            size={38}
            iconSize={19}
            accessibilityLabel="Change appearance"
            onPress={toggleTheme}
          />
          <LinkButton title="Skip" onPress={finishIntro} size={14} />
        </View>
      </Animated.View>

      {/* Flexible spacer defining exact `.universe` center for the resting 3D sculpture */}
      <View
        style={styles.universeSpacer}
        pointerEvents="none"
        onLayout={handleFieldLayout}
      />

      {/* Editorial Chapter Copy with masked set-type reveal */}
      <Animated.View
        pointerEvents="none"
        style={[styles.storyText, chromeStyle]}
      >
        <View style={styles.lineClip}>
          <Animated.Text
            style={[
              styles.headline,
              {
                color: colors.ink,
                fontSize: headlineSize,
                lineHeight: Math.round(headlineSize * 1.08),
              },
              line1Style,
            ]}
          >
            {chapter.line1}
          </Animated.Text>
        </View>

        <View style={styles.lineClip}>
          <Animated.Text
            style={[
              styles.headlineAccent,
              {
                color: colors.ink,
                fontSize: accentSize,
                lineHeight: Math.round(accentSize * 1.06),
              },
              line2Style,
            ]}
          >
            {chapter.line2}
          </Animated.Text>
        </View>

        <Animated.Text
          style={[
            styles.body,
            {
              color: colors.muted,
              fontSize: isCompactWidth || isShortHeight ? 14 : 16,
            },
            bodyStyle,
          ]}
        >
          {chapter.body}
        </Animated.Text>
      </Animated.View>

      {/* Bottom Chapter Index + 68dp Circular Forward CTA with 5px wash halo */}
      <Animated.View
        pointerEvents={revealed ? 'auto' : 'none'}
        style={[
          styles.storyBottom,
          { marginTop: isShortHeight ? 22 : Math.min(62, Math.max(24, height * 0.052)) },
          chromeStyle,
        ]}
      >
        <View style={styles.chapterMeta}>
          <Text
            style={[
              styles.chapterNum,
              { color: colors.muted, borderRightColor: colors.rule },
            ]}
          >
            {chapter.num}
          </Text>
          <Text style={[styles.chapterTag, { color: colors.ink }]}>{chapter.tag}</Text>
        </View>

        <View
          style={[
            styles.forwardHalo,
            {
              width: btnSize + 10,
              height: btnSize + 10,
              borderRadius: (btnSize + 10) / 2,
              backgroundColor: colors.wash,
            },
          ]}
        >
          <Pressable
            onPress={() => moveChapter(slide + 1)}
            accessibilityRole="button"
            accessibilityLabel={
              slide === ONBOARDING_CHAPTERS.length - 1 ? 'Find my school' : 'Continue'
            }
            testID="intro-advance"
            style={({ pressed }) => [
              styles.forwardBtn,
              {
                width: btnSize,
                height: btnSize,
                borderRadius: btnSize / 2,
                backgroundColor: colors.ink,
                transform: [{ scale: pressed ? 0.94 : 1 }],
              },
            ]}
          >
            <Animated.View style={arrowStyle}>
              <Icon name="arrow" size={30} color={colors.paper} strokeWidth={1.6} />
            </Animated.View>
          </Pressable>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'space-between',
    position: 'relative',
    overflow: 'hidden',
  },
  storyTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 2,
  },
  steps: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  stepTouch: {
    height: 40,
    justifyContent: 'center',
  },
  stepBar: {
    height: 3,
    borderRadius: 6,
  },
  topRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  universeSpacer: {
    flex: 1,
    minHeight: 160,
  },
  storyText: {
    zIndex: 2,
  },
  lineClip: {
    overflow: 'hidden',
    paddingBottom: 6,
    marginBottom: -6,
  },
  headline: {
    fontFamily: fonts.bold,
    letterSpacing: -3.2,
  },
  headlineAccent: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontWeight: '400',
    letterSpacing: -2.8,
  },
  body: {
    fontFamily: fonts.medium,
    lineHeight: 24.5,
    marginTop: 16,
    minHeight: 49,
    maxWidth: 365,
  },
  storyBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 2,
  },
  chapterMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  chapterNum: {
    fontFamily: fonts.monoMedium,
    fontSize: 13,
    paddingRight: 12,
    borderRightWidth: 1,
  },
  chapterTag: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    letterSpacing: -0.25,
  },
  forwardHalo: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  forwardBtn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
