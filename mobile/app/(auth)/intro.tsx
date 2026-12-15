import React, { useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import { useAuthStore } from '../../src/stores/authStore';
import { CircleButton, Icon, LinkButton } from '../../src/components/ui';
import { ParticleUniverse } from '../../src/components/art/ParticleUniverse';

const CHAPTERS = [
  {
    tag: 'Online exams',
    line1: 'Your exams,',
    accent: 'anywhere.',
    body: 'Take school exams and JAMB practice papers on your phone.',
  },
  {
    tag: 'Exam tools',
    line1: 'Read at',
    accent: 'your pace.',
    body: 'Expand a passage, zoom in on a diagram or flag a question to revisit before time runs out.',
  },
  {
    tag: 'Results',
    line1: 'See your',
    accent: 'progress.',
    body: 'Track your term average and review your answers as soon as your school releases results.',
  },
  {
    tag: 'Copilot',
    line1: 'Plan with',
    accent: 'Copilot.',
    body: 'Teachers can draft questions and check answer keys. Admins can review school activity in one place.',
  },
  {
    tag: 'School cloud',
    line1: 'Keep work',
    accent: 'in sync.',
    body: 'Papers, scores and new registrations are ready to import when your school returns to its desktop.',
  },
  {
    tag: 'Your account',
    line1: 'One school.',
    accent: 'One login.',
    body: 'Enter your School ID, then sign in with the same username and password you use in class.',
  },
];

export default function IntroScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark, toggleTheme, isCompactWidth, isShortHeight } = useTheme();
  const markIntroSeen = useAuthStore((s) => s.markIntroSeen);
  const [slide, setSlide] = useState(0);

  const finishIntro = async () => {
    await markIntroSeen();
    router.replace('/(auth)/school');
  };

  const advance = () => {
    if (slide >= CHAPTERS.length - 1) {
      finishIntro();
    } else {
      setSlide((s) => Math.min(CHAPTERS.length - 1, s + 1));
    }
  };

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 22 && Math.abs(g.dy) < 40,
      onPanResponderRelease: (_, g) => {
        if (g.dx < -45) {
          setSlide((s) => {
            if (s >= CHAPTERS.length - 1) {
              finishIntro();
              return s;
            }
            return s + 1;
          });
        } else if (g.dx > 45) {
          setSlide((s) => Math.max(0, s - 1));
        }
      },
    })
  ).current;

  const chapter = CHAPTERS[slide];
  const padX = isCompactWidth ? 21 : 27;

  return (
    <View
      {...panResponder.panHandlers}
      style={[
        styles.root,
        {
          backgroundColor: colors.paper,
          paddingTop: insets.top,
          paddingBottom: Math.max(24, insets.bottom + 14),
          paddingHorizontal: padX,
        },
      ]}
    >
      {/* Top chapter progress + theme + Skip */}
      <View style={[styles.storyTop, { minHeight: isShortHeight ? 55 : 70 }]}>
        <View style={styles.steps}>
          {CHAPTERS.map((ch, idx) => {
            const active = idx === slide;
            return (
              <Pressable
                key={ch.tag}
                onPress={() => setSlide(idx)}
                accessibilityRole="button"
                accessibilityLabel={ch.tag}
                accessibilityState={{ selected: active }}
                style={[
                  styles.stepTouch,
                  { width: active ? (isCompactWidth ? 28 : 43) : isCompactWidth ? 14 : 18 },
                ]}
              >
                <View
                  style={[
                    styles.stepBar,
                    { backgroundColor: active ? colors.ink : colors.shade },
                  ]}
                />
              </Pressable>
            );
          })}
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
      </View>

      {/* 3D Particle Universe */}
      <View style={styles.universe}>
        <ParticleUniverse chapter={slide} height={isShortHeight ? 215 : 290} />
      </View>

      {/* Editorial Chapter Copy */}
      <View style={styles.storyText}>
        <Text
          style={[
            styles.headline,
            {
              color: colors.ink,
              fontSize: isCompactWidth ? 40 : isShortHeight ? 42 : 52,
              lineHeight: isCompactWidth ? 44 : isShortHeight ? 46 : 56,
            },
          ]}
        >
          {chapter.line1}
        </Text>
        <Text
          style={[
            styles.headlineAccent,
            {
              color: colors.ink,
              fontSize: isCompactWidth ? 44 : isShortHeight ? 46 : 57,
              lineHeight: isCompactWidth ? 46 : isShortHeight ? 48 : 59,
            },
          ]}
        >
          {chapter.accent}
        </Text>
        <Text
          style={[
            styles.body,
            {
              color: colors.muted,
              fontSize: isCompactWidth || isShortHeight ? 14 : 16,
            },
          ]}
        >
          {chapter.body}
        </Text>
      </View>

      {/* Bottom Chapter Index + Circular Forward CTA */}
      <View style={[styles.storyBottom, { marginTop: isShortHeight ? 20 : 38 }]}>
        <View style={styles.chapterMeta}>
          <Text style={[styles.chapterNum, { color: colors.muted, borderRightColor: colors.rule }]}>
            {`0${slide + 1}`}
          </Text>
          <Text style={[styles.chapterTag, { color: colors.ink }]}>{chapter.tag}</Text>
        </View>

        <Pressable
          onPress={advance}
          accessibilityRole="button"
          accessibilityLabel={slide === CHAPTERS.length - 1 ? 'Find my school' : 'Continue'}
          testID="intro-advance"
          style={({ pressed }) => [
            styles.forwardBtn,
            {
              width: isCompactWidth || isShortHeight ? 58 : 68,
              height: isCompactWidth || isShortHeight ? 58 : 68,
              borderRadius: 34,
              backgroundColor: colors.ink,
              borderColor: colors.wash,
              transform: [{ scale: pressed ? 0.94 : 1 }],
            },
          ]}
        >
          <Icon name="arrow" size={28} color={colors.paper} strokeWidth={1.6} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'space-between',
  },
  storyTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
    width: '100%',
    borderRadius: 6,
  },
  topRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  universe: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  storyText: {
    zIndex: 1,
  },
  headline: {
    fontFamily: fonts.bold,
    letterSpacing: -2.8,
  },
  headlineAccent: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontWeight: '400',
    letterSpacing: -2.4,
  },
  body: {
    fontFamily: fonts.medium,
    lineHeight: 24,
    marginTop: 14,
    minHeight: 48,
    maxWidth: 350,
  },
  storyBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
  forwardBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 5,
  },
});
