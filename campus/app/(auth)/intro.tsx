import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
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
import { Icon, LinkButton, ThemeSpinButton } from '../../src/components/ui';
import { ParticleUniverse } from '../../src/components/art/ParticleUniverse';
import { ONBOARDING_CHAPTERS } from '../../src/components/art/particleMath';
import {
  EASE_BROWSER,
  EASE_CSS,
  EASE_JS,
  useV11PressScale,
} from '../../src/motion/v11Motion';
import {
  setNextNavIntent,
  useMotionNavStore,
} from '../../src/motion/navigationIntent';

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
    pillW.value = withTiming(targetW, { duration: 550, easing: EASE_CSS });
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
    reduceMotion,
    width,
    height,
    isCompactWidth,
    isShortHeight,
  } = useTheme();
  const markIntroSeen = useAuthStore((s) => s.markIntroSeen);
  const { animStyle: ctaPressAnim, onPressIn: ctaPressIn, onPressOut: ctaPressOut } =
    useV11PressScale(false);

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

  const webCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const handleCanvasReady = useCallback((c: unknown) => {
    webCanvasRef.current = (c as HTMLCanvasElement | null) ?? null;
  }, []);

  // Split chrome reveal (style.css line 209: opacity 500ms ease, transform 680ms CSS)
  const chromeOp = useSharedValue(reduceMotion || isQa ? 1 : 0);
  const chromeY = useSharedValue(reduceMotion || isQa ? 0 : 17);
  // Headline masked set-type reveal (M001 830ms CSS, M002 740ms CSS @ 240ms)
  const line1Progress = useSharedValue(reduceMotion || isQa ? 1 : 0);
  const line2Progress = useSharedValue(reduceMotion || isQa ? 1 : 0);
  const bodyProgress = useSharedValue(reduceMotion || isQa ? 1 : 0);
  // Forward arrow slide-in (M003: -15x op 0 -> rest, 360ms JS)
  const arrowX = useSharedValue(0);
  const arrowOp = useSharedValue(1);

  useEffect(() => {
    if (revealed) {
      if (reduceMotion || isQa) {
        chromeOp.value = 1;
        chromeY.value = 0;
        line1Progress.value = 1;
        line2Progress.value = 1;
        bodyProgress.value = 1;
      } else {
        chromeOp.value = withTiming(1, { duration: 500, easing: EASE_BROWSER });
        chromeY.value = withTiming(0, { duration: 680, easing: EASE_CSS });
        line1Progress.value = 0;
        line2Progress.value = 0;
        bodyProgress.value = 0;
        line1Progress.value = withTiming(1, { duration: 830, easing: EASE_CSS });
        line2Progress.value = withDelay(
          105,
          withTiming(1, { duration: 830, easing: EASE_CSS })
        );
        bodyProgress.value = withDelay(
          240,
          withTiming(1, { duration: 740, easing: EASE_CSS })
        );
      }
    }
  }, [revealed, reduceMotion, isQa, chromeOp, chromeY, line1Progress, line2Progress, bodyProgress]);

  const finishIntro = useCallback(async () => {
    if (!reduceMotion && !isQa) {
      let dataUrl: string | undefined;
      if (Platform.OS === 'web' && webCanvasRef.current) {
        try {
          dataUrl = webCanvasRef.current.toDataURL('image/png');
        } catch {
          dataUrl = undefined;
        }
      }
      useMotionNavStore.getState().startBridge({
        from: 'intro',
        to: 'school',
        rect: { x: 0, y: 0, width, height },
        pivotY: fieldLayout.top + fieldLayout.height * 0.5,
        chapter: slide,
        dataUrl,
        isDark,
      });
    }
    setNextNavIntent('tab');
    await markIntroSeen();
    router.replace('/(auth)/school');
  }, [reduceMotion, isQa, width, height, fieldLayout, slide, isDark, markIntroSeen, router]);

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
        line1Progress.value = withTiming(1, { duration: 830, easing: EASE_CSS });
        line2Progress.value = withDelay(
          105,
          withTiming(1, { duration: 830, easing: EASE_CSS })
        );
        bodyProgress.value = withDelay(
          240,
          withTiming(1, { duration: 740, easing: EASE_CSS })
        );
        arrowX.value = -15;
        arrowOp.value = 0;
        arrowX.value = withTiming(0, { duration: 360, easing: EASE_JS });
        arrowOp.value = withTiming(1, { duration: 360, easing: EASE_JS });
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
    opacity: chromeOp.value,
    transform: [{ translateY: chromeY.value }],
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
        onCanvasReady={handleCanvasReady}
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
          <ThemeSpinButton size={38} iconSize={19} />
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

        <Animated.View
          style={[
            styles.forwardHalo,
            {
              width: btnSize + 10,
              height: btnSize + 10,
              borderRadius: (btnSize + 10) / 2,
              backgroundColor: colors.wash,
            },
            ctaPressAnim,
          ]}
        >
          <Pressable
            onPress={() => moveChapter(slide + 1)}
            onPressIn={ctaPressIn}
            onPressOut={ctaPressOut}
            accessibilityRole="button"
            accessibilityLabel={
              slide === ONBOARDING_CHAPTERS.length - 1 ? 'Find my school' : 'Continue'
            }
            testID="intro-advance"
            style={[
              styles.forwardBtn,
              {
                width: btnSize,
                height: btnSize,
                borderRadius: btnSize / 2,
                backgroundColor: colors.ink,
              },
            ]}
          >
            <Animated.View style={arrowStyle}>
              <Icon name="arrow" size={30} color={colors.paper} strokeWidth={1.6} />
            </Animated.View>
          </Pressable>
        </Animated.View>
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
