import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  findNodeHandle,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { UserRole } from '../../api/types';
import { EASE_JS } from '../../motion/v11Motion';
import { TOUR_STEPS_BY_ROLE, useTourStore } from '../../stores/tourStore';
import { useTheme } from '../../theme/ThemeContext';
import { fonts, motionMs } from '../../theme/tokens';
import { CompassIcon } from '../art/SignatureMotif';
import { CircleButton, Icon, PrimaryButton } from '../ui';
import { PracticeCard } from './PracticeCard';

const roleName = { student: 'Student', teacher: 'Teacher', admin: 'Admin' };
const twoDigits = (n: number) => String(n).padStart(2, '0');

type EntryProps = { role: UserRole; originRoute: string };

function TourEntry({ role, originRoute, replay }: EntryProps & { replay: boolean }) {
  const { colors } = useTheme();
  const accountRole = useTourStore((s) => s.role);
  const status = useTourStore((s) => s.tourStatus);
  const position = useTourStore((s) => !s.active && s.tourStatus === 'started' ? s.stepIndex : 0);
  const start = useTourStore((s) => s.startTour);
  const dismiss = useTourStore((s) => s.dismissInvite);
  const total = TOUR_STEPS_BY_ROLE[role].length;
  if (accountRole !== role || status === 'loading') return null;
  if (!replay && status !== 'unseen' && status !== 'started') return null;
  const resume = !replay && position > 0;
  const title = replay ? 'App tour' : resume ? 'Continue tour' : 'Take a quick tour';
  const detail = resume ? 'Step ' + (position + 1) + ' of ' + total :
    roleName[role] + ' practice · ' + total + ' steps';

  return (
    <View style={[styles.entry, { backgroundColor: colors.paper, borderColor: colors.rule }]}>
      <Pressable
        onPress={() => start(role, originRoute, replay)}
        accessibilityRole="button"
        accessibilityLabel={title + ', ' + detail}
        testID={replay ? 'tour-replay' : 'tour-start'}
        style={({ pressed }) => [styles.entryBody, { opacity: pressed ? 0.65 : 1 }]}
      >
        <CompassIcon />
        <View style={styles.flex}>
          <Text style={[styles.entryTitle, { color: colors.ink }]}>{title}</Text>
          <Text style={[styles.entryNote, { color: colors.muted }]}>{detail}</Text>
        </View>
        <Icon name={replay ? 'chevron-right' : 'arrow'} size={18} color={colors.ink} />
      </Pressable>
      {!replay ? (
        <CircleButton
          icon="x" size={44} iconSize={16} transparent
          accessibilityLabel="Dismiss tour invitation"
          onPress={() => void dismiss()}
        />
      ) : null}
    </View>
  );
}

export const TourInviteCard = (props: EntryProps) => <TourEntry {...props} replay={false} />;
export const TourReplayCard = (props: EntryProps) => <TourEntry {...props} replay />;

/**
 * A practice space, not a tour through production screens. Keep the launch route
 * mounted: no live exam initialisation, remote tools, school mutations or races
 * between a route replacement, loading skeletons and spotlight measurement.
 */
export function AppTourOverlay() {
  const role = useTourStore((s) => s.active ? s.role : null);
  return role ? <TourGuide key={role} role={role} /> : null;
}

function TourGuide({ role }: { role: UserRole }) {
  const { colors, edge, reduceMotion, isCompactWidth, isShortHeight, isAppActive } = useTheme();
  const insets = useSafeAreaInsets();
  const index = useTourStore((s) => s.stepIndex);
  const next = useTourStore((s) => s.nextStep);
  const previous = useTourStore((s) => s.prevStep);
  const goTo = useTourStore((s) => s.goToStep);
  const end = useTourStore((s) => s.endTour);
  const steps = TOUR_STEPS_BY_ROLE[role];
  const current = steps[index];
  const last = index === steps.length - 1;
  const [contents, setContents] = useState(false);
  const [trials, setTrials] = useState<Record<number, number>>({});
  const heading = useRef<Text>(null);
  const scroll = useRef<ScrollView>(null);
  const small = isCompactWidth || isShortHeight;
  const previousIndex = useRef(index);
  const progress = useSharedValue(1);
  const direction = useSharedValue(1);
  const back = useCallback(() => {
    if (contents) setContents(false);
    else if (index > 0) previous();
    else void end(false);
  }, [contents, index, previous, end]);

  // Only deliberate horizontal gestures win over vertical reading/large type.
  const swipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) =>
      Math.abs(g.dx) > 24 && Math.abs(g.dx) > 2 * Math.abs(g.dy),
    onPanResponderRelease: (_, g) => {
      if (Math.abs(g.dx) > 65 && Math.abs(g.dy) < 48) {
        if (g.dx < 0) next();
        else previous();
      }
    },
  }), [next, previous]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || contents) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      if (e.key === 'ArrowRight') next();
      else previous();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [contents, next, previous]);

  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
    if (Platform.OS === 'web') return;
    const frame = requestAnimationFrame(() => {
      const tag = findNodeHandle(heading.current);
      if (tag !== null) AccessibilityInfo.setAccessibilityFocus(tag);
    });
    return () => cancelAnimationFrame(frame);
  }, [index, contents]);

  React.useLayoutEffect(() => {
    direction.value = previousIndex.current > index ? -1 : 1;
    previousIndex.current = index;
    if (reduceMotion || !isAppActive) {
      progress.value = 1;
      return;
    }
    progress.value = 0;
    progress.value = withTiming(1, { duration: motionMs.tourText, easing: EASE_JS });
  }, [index, contents, reduceMotion, isAppActive, direction, progress]);

  const chapterStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: (1 - progress.value) * direction.value * 16 }],
    opacity: 0.3 + progress.value * 0.7,
  }));
  const progressText = 'Step ' + (index + 1) + ' of ' + steps.length;
  const title = contents ? 'All topics' : current.title + ' ' + current.accent;
  return (
    <Modal visible animationType="none" statusBarTranslucent onRequestClose={back}>
      <View
        testID="tour-guide"
        accessibilityViewIsModal
        onAccessibilityEscape={() => void end(false)}
        style={[styles.page, { backgroundColor: colors.paper, paddingTop: insets.top,
          paddingLeft: insets.left, paddingRight: insets.right }]}
      >
        <View style={[styles.shell, { paddingHorizontal: edge }]}>
          <View style={styles.header}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={contents ? 'Return to current step' : 'All tour topics'}
              accessibilityState={{ expanded: contents }}
              onPress={() => setContents(!contents)}
              style={({ pressed }) => [styles.indexButton, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Icon name="menu" size={19} color={colors.ink} />
              <Text style={[styles.guideName, { color: colors.ink }]}>{roleName[role]} tour</Text>
              <Icon name={contents ? 'chevron-up' : 'chevron-down'} size={15} color={colors.muted} />
            </Pressable>
            <Pressable
              onPress={() => void end(false)}
              accessibilityRole="button"
              accessibilityLabel="Skip tour"
              testID="tour-skip"
              style={({ pressed }) => [styles.skip, { opacity: pressed ? 0.6 : 1 }]}
            >
              <Text style={[styles.skipText, { color: colors.muted }]}>Skip</Text>
            </Pressable>
          </View>
          <View style={styles.progress} accessibilityRole="progressbar" accessible
            accessibilityLabel="Tour progress"
            accessibilityValue={{ min: 1, max: steps.length, now: index + 1, text: progressText }}>
            {steps.map((_, i) => (
              <View key={i} style={[styles.bar, { backgroundColor: i <= index ? colors.ink : colors.shade }]} />
            ))}
          </View>
          <ScrollView
            ref={scroll}
            style={styles.flex}
            contentContainerStyle={[styles.content, { paddingVertical: small ? 16 : 28 }]}
            {...(contents ? {} : swipe.panHandlers)}
          >
            <Animated.View style={chapterStyle}>
              <View style={styles.kicker}>
                <Text style={[styles.micro, { color: colors.muted }]}>
                  {twoDigits(index + 1)} / {twoDigits(steps.length)}
                </Text>
                <View style={[styles.rule, { backgroundColor: colors.rule }]} />
                <Text style={[styles.location, { color: colors.muted }]}>
                  {contents ? 'Choose a step' : current.location}
                </Text>
              </View>
              <Text
                ref={heading}
                accessible
                accessibilityRole="header"
                accessibilityLabel={contents ? title : progressText + '. ' + title}
                accessibilityLiveRegion="polite"
                testID="tour-heading"
                style={[styles.title, { color: colors.ink, fontSize: small ? 32 : 40, lineHeight: small ? 37 : 46 }]}
              >
                {contents ? title : current.title}
                {!contents ? (
                  <Text style={[styles.accent, { fontSize: small ? 36 : 45, lineHeight: small ? 39 : 49 }]}>
                    {'\n'}{current.accent}
                  </Text>
                ) : null}
              </Text>

              {contents ? (
                <View style={styles.topics}>
                  {steps.map((item, i) => (
                    <Pressable
                      key={i}
                      accessibilityRole="button"
                      accessibilityState={{ selected: index === i }}
                      testID={'tour-topic-' + i}
                      onPress={() => { goTo(i); setContents(false); }}
                      style={({ pressed }) => [styles.topic, { backgroundColor: pressed || index === i ? colors.wash : colors.paper }]}
                    >
                      <Icon name={item.icon} size={19} color={colors.ink} />
                      <Text style={[styles.topicTitle, { color: colors.ink }]}>{item.title} {item.accent}</Text>
                      <Icon name={index === i ? 'check' : 'chevron-right'} size={16} color={colors.muted} />
                    </Pressable>
                  ))}
                </View>
              ) : (
                <>
                  <Text style={[styles.body, { color: colors.muted, fontSize: small ? 14 : 16, lineHeight: small ? 21 : 25,
                    marginTop: small ? 10 : 16, marginBottom: small ? 20 : 30 }]}>
                    {current.body}
                  </Text>
                  <PracticeCard
                    key={index}
                    step={current}
                    choice={trials[index]}
                    onChoose={(value) => setTrials((seen) => ({ ...seen, [index]: value }))}
                  />
                </>
              )}
            </Animated.View>
          </ScrollView>
          <View style={[styles.footer, { borderColor: colors.rule, paddingBottom: Math.max(14, insets.bottom + 8) }]}>
            {!contents ? (
              <CircleButton icon={index ? 'arrow-left' : 'grid'} size={54} iconSize={20}
                accessibilityLabel={index ? 'Previous step' : 'Browse all steps'}
                onPress={index ? previous : () => setContents(true)} />
            ) : null}
            <View style={styles.flex}>
              <PrimaryButton
                pill
                title={contents ? 'Back to guide' : last ? 'Finish tour' : 'Next'}
                testID="tour-next"
                icon={contents ? 'arrow-left' : last ? 'check' : 'arrow'}
                onPress={() => {
                  if (contents) setContents(false);
                  else if (last) void end(true);
                  else next();
                }}
              />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  entry: {
    flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 19,
    marginVertical: 14, paddingLeft: 12, paddingRight: 6,
  },
  entryBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 69, paddingVertical: 10, paddingRight: 6 },
  entryTitle: { fontFamily: fonts.bold, fontSize: 14, letterSpacing: -0.3 },
  entryNote: { fontFamily: fonts.medium, fontSize: 11.5, marginTop: 3 },
  page: { flex: 1 },
  shell: { width: '100%', flex: 1, alignSelf: 'center', maxWidth: 560 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 58, gap: 14 },
  indexButton: { minHeight: 48, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 9 },
  guideName: { fontFamily: fonts.bold, fontSize: 16, letterSpacing: -0.5, flexShrink: 1 },
  skip: { minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'flex-end' },
  skipText: { fontFamily: fonts.semibold, fontSize: 14 },
  progress: { flexDirection: 'row', gap: 5, paddingBottom: 6 },
  bar: { flex: 1, height: 3.5, borderRadius: 2 },
  content: { flexGrow: 1, justifyContent: 'center' },
  kicker: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 13 },
  micro: { fontFamily: fonts.monoMedium, fontSize: 11, letterSpacing: 0.7 },
  rule: { width: 1, height: 14 },
  location: { fontFamily: fonts.semibold, fontSize: 13, flexShrink: 1, letterSpacing: -0.15 },
  title: { fontFamily: fonts.bold, letterSpacing: -1.9 },
  accent: { fontFamily: fonts.serif, fontStyle: 'italic', fontWeight: '400', letterSpacing: -1.6 },
  body: { fontFamily: fonts.medium, letterSpacing: -0.24 },
  topics: { marginTop: 14 },
  topic: { flexDirection: 'row', minHeight: 56, alignItems: 'center', gap: 12, padding: 12, borderRadius: 16 },
  topicTitle: { flex: 1, fontSize: 14, letterSpacing: -0.25, fontFamily: fonts.semibold },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: 1, paddingTop: 14 },
});
