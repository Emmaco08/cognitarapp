import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { ExamQuestion } from '../../src/api';
import { useSittingStore } from '../../src/stores/sittingStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  BottomSheet,
  CircleButton,
  Gap,
  Icon,
  LinkButton,
  Note,
  PrimaryButton,
  SecondaryButton,
  SegmentedTabs,
  TourTarget,
} from '../../src/components/ui';
import { InlineMathText } from '../../src/components/exam/InlineMathText';
import { CalculatorSheet } from '../../src/components/exam/CalculatorSheet';

const SAMPLE_TOUR_QUESTIONS: ExamQuestion[] = [
  {
    id: -101,
    question_text: 'Which structure controls what enters and leaves a cell?',
    option_a: 'Cell wall',
    option_b: 'Cell membrane',
    option_c: 'Nucleus',
    option_d: 'Cytoplasm',
    subject_name: 'Biology',
  },
  {
    id: -102,
    question_text: 'Which factor did the class keep constant?',
    option_a: 'Light intensity',
    option_b: 'Plant height',
    option_c: 'Water supply',
    option_d: 'Leaf count',
    subject_name: 'Biology',
  },
  {
    id: -103,
    question_text: 'What is the shape of the DNA molecule?',
    option_a: 'Single strand',
    option_b: 'Double helix',
    option_c: 'Triple helix',
    option_d: 'Closed ring',
    subject_name: 'Biology',
  },
  {
    id: -104,
    question_text: 'Which organelle releases energy during aerobic respiration?',
    option_a: 'Ribosome',
    option_b: 'Chloroplast',
    option_c: 'Vacuole',
    option_d: 'Mitochondrion',
    subject_name: 'Biology',
  },
  {
    id: -105,
    question_text: 'Which tissue carries water from the roots of a plant?',
    option_a: 'Xylem',
    option_b: 'Phloem',
    option_c: 'Cambium',
    option_d: 'Epidermis',
    subject_name: 'Biology',
  },
];

export function formatExamClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/** Exact V11 stopwatch SVG with animated ticking needle (student.css lines 44-49) */
function TickingWatch({
  seconds,
  urgent,
  ink,
  paper,
  reduceMotion,
}: {
  seconds: number;
  urgent: boolean;
  ink: string;
  paper: string;
  reduceMotion: boolean;
}) {
  const angle = reduceMotion ? 0 : ((60 - (seconds % 60)) % 60) * 6;
  const fg = urgent ? paper : ink;
  return (
    <View
      style={[
        styles.watchWrap,
        urgent ? { backgroundColor: ink, borderRadius: 15, paddingVertical: 8, paddingHorizontal: 11 } : null,
      ]}
      accessibilityLabel="Time remaining"
    >
      <Svg width={20} height={22} viewBox="0 0 24 26" fill="none">
        <Circle cx={12} cy={15} r={9} stroke={fg} strokeWidth={1.8} />
        <Path
          d="M9 2h6M12 2v3M19 8l2-2"
          stroke={fg}
          strokeWidth={1.8}
          strokeLinecap="round"
        />
        <Path
          d="M12 15V9"
          stroke={fg}
          strokeWidth={1.8}
          strokeLinecap="round"
          rotation={angle}
          origin="12, 15"
        />
      </Svg>
      <Text style={[styles.watchText, { color: fg }]}>{formatExamClock(seconds)}</Text>
    </View>
  );
}

/** Exact V11 concentric breathing pause artwork (student.css lines 133-135) */
function BreathingPauseArt({
  ink,
  paper,
  reduceMotion,
}: {
  ink: string;
  paper: string;
  reduceMotion: boolean;
}) {
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      pulse.value = 0.5;
      return;
    }
    pulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 2800, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 2800, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );
  }, [reduceMotion, pulse]);

  const ringAnim = useAnimatedStyle(() => ({
    transform: [{ scale: 0.72 + pulse.value * 0.28 }],
    opacity: 0.16 + pulse.value * 0.36,
  }));

  return (
    <View style={styles.pauseArtBox}>
      {[0, 1, 2, 3, 4, 5].map((j) => (
        <Animated.View
          key={j}
          style={[
            styles.pauseRing,
            {
              borderColor: ink,
              transform: [{ rotate: `${j * 23}deg` }],
            },
            ringAnim,
          ]}
        />
      ))}
      <View style={[styles.pauseSeal, { backgroundColor: ink }]}>
        <Icon name="pause" size={34} color={paper} />
      </View>
    </View>
  );
}

export default function ExamSittingScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tourSample?: string }>();
  const isTourSample = params.tourSample === '1';
  const insets = useSafeAreaInsets();
  const { colors, edge, reduceMotion, isCompactWidth } = useTheme();
  const showToast = useUiStore((s) => s.showToast);

  const exam = useSittingStore((s) => s.exam);
  const storeQuestions = useSittingStore((s) => s.questions);
  const answers = useSittingStore((s) => s.answers);
  const flagged = useSittingStore((s) => s.flagged);
  const currentIndex = useSittingStore((s) => s.currentIndex);
  const remainingSeconds = useSittingStore((s) => s.remainingSeconds);
  const isPaused = useSittingStore((s) => s.isPaused);
  const pauseReason = useSittingStore((s) => s.pauseReason);
  const resumeRequested = useSittingStore((s) => s.resumeRequested);
  const syncPending = useSittingStore((s) => s.syncPending);
  const isSubmitting = useSittingStore((s) => s.isSubmitting);

  const selectAnswer = useSittingStore((s) => s.selectAnswer);
  const toggleFlag = useSittingStore((s) => s.toggleFlag);
  const setCurrentIndex = useSittingStore((s) => s.setCurrentIndex);
  const setSelectedSubject = useSittingStore((s) => s.setSelectedSubject);
  const tickSecond = useSittingStore((s) => s.tickSecond);
  const syncNow = useSittingStore((s) => s.syncNow);
  const submitExam = useSittingStore((s) => s.submitExam);
  const hydrateSitting = useSittingStore((s) => s.hydrateSitting);

  const [mapOpen, setMapOpen] = useState(false);
  const [mapFilter, setMapFilter] = useState(0);
  const [calcOpen, setCalcOpen] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [readerOpen, setReaderOpen] = useState(false);
  const [readerTab, setReaderTab] = useState(0);
  const [zoomScale, setZoomScale] = useState(1);
  const autoSubmittedRef = useRef(false);
  const warnedFinalMinRef = useRef(false);

  // Checkmark pop on answer save (room.js line 88)
  const saveIconScale = useSharedValue(1);

  useEffect(() => {
    if (!isTourSample && !exam) {
      hydrateSitting().catch(() => {});
    }
  }, [isTourSample, exam, hydrateSitting]);

  useEffect(() => {
    if (isTourSample || !exam) return;
    const id = setInterval(() => {
      const left = tickSecond();
      if (left <= 60 && left > 0 && !warnedFinalMinRef.current) {
        warnedFinalMinRef.current = true;
        showToast('Final minute: your answers will submit automatically.');
      }
      if (left <= 0 && !isPaused && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        submitExam(true)
          .then(() => router.replace('/(student)/finished' as any))
          .catch(() => {
            autoSubmittedRef.current = false;
          });
      }
    }, 1000);
    return () => clearInterval(id);
  }, [isTourSample, exam, isPaused, tickSecond, submitExam, router, showToast]);

  useEffect(() => {
    if (isTourSample || !exam) return;
    const id = setInterval(() => {
      syncNow().then(({ forceSubmitted }) => {
        if (forceSubmitted) {
          router.replace('/(student)/finished' as any);
        }
      });
    }, 12000);
    return () => clearInterval(id);
  }, [isTourSample, exam, syncNow, router]);

  useEffect(() => {
    if (isTourSample || !exam || !exam.anti_cheat_enabled) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' && !isPaused) {
        syncNow({ warning_event: 'app_backgrounded' }).catch(() => {});
      }
    });
    return () => sub.remove();
  }, [isTourSample, exam, isPaused, syncNow]);

  const questions = isTourSample ? SAMPLE_TOUR_QUESTIONS : storeQuestions;
  const activeExamName = isTourSample ? 'Biology' : exam?.title || 'Exam';
  const allowCalculator = isTourSample ? true : exam?.allow_calculator !== false;
  const clockSeconds = isTourSample ? 872 : remainingSeconds;
  const currentQ = questions[currentIndex] ?? questions[0];

  const subjectGroups = useMemo(() => {
    const map = new Map<string, { name: string; indices: number[]; answered: number }>();
    questions.forEach((q, idx) => {
      const name = q.subject_name || q.section_title || q.section_name || 'General';
      if (!map.has(name)) map.set(name, { name, indices: [], answered: 0 });
      const group = map.get(name)!;
      group.indices.push(idx);
      if (answers[String(q.id)]) group.answered += 1;
    });
    return [...map.values()];
  }, [questions, answers]);

  const showSubjectStrip = subjectGroups.length > 1 || Boolean(exam?.is_jamb);
  const answeredCount = useMemo(
    () =>
      isTourSample
        ? 1
        : questions.filter((q) => Boolean(answers[String(q.id)])).length,
    [isTourSample, questions, answers]
  );
  const blankCount = Math.max(0, questions.length - answeredCount);
  const flaggedCount = flagged.length;

  const saveIconAnim = useAnimatedStyle(() => ({
    transform: [{ scale: saveIconScale.value }],
  }));

  const handleChooseOption = (optionKey: string) => {
    if (isTourSample || !currentQ) return;
    selectAnswer(currentQ.id, optionKey);
    if (!reduceMotion) {
      saveIconScale.value = withSequence(
        withTiming(0.35, { duration: 90 }),
        withTiming(1.25, { duration: 150 }),
        withTiming(1, { duration: 150 })
      );
    }
    setTimeout(() => {
      syncNow().catch(() => {});
    }, 450);
  };

  const handleSubmit = async () => {
    if (isTourSample || isSubmitting) return;
    try {
      await submitExam(false);
      setSubmitOpen(false);
      router.replace('/(student)/finished' as any);
    } catch (err: any) {
      showToast(err?.message || 'Unable to submit right now. Retrying...');
    }
  };

  const handleRequestResume = async () => {
    await syncNow({ request_resume: true });
    showToast('Resume request sent to your invigilator');
  };

  // Paused View (exact V11 holdCenter screen with breathing pauseArt rings)
  if (!isTourSample && isPaused) {
    return (
      <View
        style={[
          styles.root,
          {
            backgroundColor: colors.paper,
            paddingTop: insets.top,
            paddingBottom: Math.max(22, insets.bottom),
          },
        ]}
      >
        <View style={[styles.pauseTop, { paddingHorizontal: edge }]}>
          <CircleButton
            icon="chevron-left"
            accessibilityLabel="Return home"
            onPress={() => router.replace('/(student)/(tabs)/home')}
          />
          <Text numberOfLines={1} style={[styles.pauseTopTitle, { color: colors.ink }]}>
            {activeExamName}
          </Text>
          <View style={{ width: 42 }} />
        </View>

        <View style={styles.pauseCenter}>
          <BreathingPauseArt
            ink={colors.ink}
            paper={colors.paper}
            reduceMotion={reduceMotion}
          />
          <Text style={[styles.pauseTitle, { color: colors.ink }]}>
            Exam <Text style={styles.serifAccent}>paused.</Text>
          </Text>
          <Text style={[styles.pauseDesc, { color: colors.muted }]}>
            {pauseReason ||
              'Your invigilator paused this exam. Your answers are saved and your timer has stopped.'}
          </Text>
          <View style={[styles.freezeCard, { backgroundColor: colors.wash }]}>
            <Text style={[styles.freezeClock, { color: colors.ink }]}>
              {formatExamClock(clockSeconds)}
            </Text>
            <Text style={[styles.freezeLabel, { color: colors.muted }]}>Time remaining</Text>
          </View>
          {resumeRequested ? (
            <View style={styles.waitingRow}>
              <View style={[styles.waitingDot, { backgroundColor: colors.ink }]} />
              <Text style={[styles.waitingText, { color: colors.muted }]}>
                Waiting for your invigilator
              </Text>
            </View>
          ) : (
            <SecondaryButton
              title="Request to resume"
              icon="play"
              onPress={handleRequestResume}
              style={{ marginTop: 22, maxWidth: 260 }}
            />
          )}
        </View>
      </View>
    );
  }

  if (!currentQ) {
    return (
      <View
        style={[
          styles.root,
          { backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center', padding: 24 },
        ]}
      >
        <Note text="No active exam session found." />
        <PrimaryButton
          title="Back to exams"
          onPress={() => router.replace('/(student)/(tabs)/exams')}
        />
      </View>
    );
  }

  const optionsList: Array<{ key: string; text: string }> = [
    { key: 'A', text: currentQ.option_a },
    { key: 'B', text: currentQ.option_b },
    { key: 'C', text: currentQ.option_c },
    { key: 'D', text: currentQ.option_d },
    ...(currentQ.option_e ? [{ key: 'E', text: currentQ.option_e }] : []),
  ].filter((o) => Boolean(o.text));

  const selectedOpt = isTourSample ? 'B' : answers[String(currentQ.id)];
  const isFlagged = flagged.includes(currentQ.id);
  const figureUrl = currentQ.diagram_url || currentQ.image_url;
  const hasPassage = Boolean(currentQ.passage_text?.trim());
  const hasFigure = Boolean(figureUrl);
  const isLast = currentIndex >= questions.length - 1;
  const isUrgent = clockSeconds <= 60;
  const dockSqSize = isCompactWidth ? 44 : 50;

  return (
    <View style={[styles.root, { backgroundColor: colors.paper, paddingTop: insets.top }]}>
      {/* Exam Header (student.css lines 42-49): bare ticking watch + solid black pill Submit */}
      <TourTarget id="student.sit.head">
        <View style={[styles.examHead, { paddingHorizontal: edge }]}>
          <View style={styles.headLeft}>
            <CircleButton
              icon="chevron-left"
              accessibilityLabel="Leave exam"
              onPress={() => (isTourSample ? null : setLeaveOpen(true))}
            />
          </View>

          <TickingWatch
            seconds={clockSeconds}
            urgent={isUrgent}
            ink={colors.ink}
            paper={colors.paper}
            reduceMotion={reduceMotion}
          />

          <View style={styles.headRight}>
            <Pressable
              onPress={() => (isTourSample ? null : setSubmitOpen(true))}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.doneBtn,
                {
                  backgroundColor: colors.ink,
                  transform: [{ scale: pressed ? 0.954 : 1 }],
                },
              ]}
            >
              <Text style={[styles.doneBtnText, { color: colors.paper }]}>Submit</Text>
            </Pressable>
          </View>
        </View>
      </TourTarget>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: edge, paddingBottom: 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Paper Bar (student.css line 51) */}
        <View style={styles.paperBar}>
          <Text numberOfLines={1} style={[styles.paperTitle, { color: colors.ink }]}>
            {activeExamName}
          </Text>
          <Text style={[styles.answeredLabel, { color: colors.muted }]}>
            {`${answeredCount}/${questions.length} answered`}
          </Text>
        </View>

        {/* JAMB / Multi-Section Subject Tabs (student.css lines 53-58) */}
        {showSubjectStrip ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.subjectStrip}
          >
            {subjectGroups.map((g) => {
              const active = g.indices.includes(currentIndex);
              return (
                <Pressable
                  key={g.name}
                  onPress={() => setSelectedSubject(g.name)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.subjectChip,
                    {
                      backgroundColor: active ? colors.ink : colors.wash,
                    },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[styles.subjectChipTitle, { color: active ? colors.paper : colors.ink }]}
                  >
                    {g.name}
                  </Text>
                  <Text
                    style={[styles.subjectChipCount, { color: active ? colors.paper : colors.muted }]}
                  >
                    {g.answered}/{g.indices.length}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {/* Question Counter + Outlined Pill Flag (student.css lines 59-62) */}
        <View
          style={[
            styles.questionLine,
            !showSubjectStrip ? { borderTopWidth: 1, borderTopColor: colors.rule } : { paddingTop: 4 },
          ]}
        >
          <Text style={[styles.qCounter, { color: colors.muted }]}>
            Question{' '}
            <Text style={{ color: colors.ink, fontFamily: fonts.bold }}>{currentIndex + 1}</Text>{' '}
            of {questions.length}
          </Text>
          <Pressable
            onPress={() => (!isTourSample ? toggleFlag(currentQ.id) : null)}
            accessibilityRole="button"
            accessibilityState={{ selected: isFlagged }}
            style={[
              styles.flagBtn,
              {
                backgroundColor: isFlagged ? colors.ink : 'transparent',
                borderColor: isFlagged ? colors.ink : colors.rule,
              },
            ]}
          >
            <Icon name="flag" size={15} color={isFlagged ? colors.paper : colors.ink} />
            <Text style={[styles.flagText, { color: isFlagged ? colors.paper : colors.ink }]}>
              {isFlagged ? 'Flagged' : 'Flag'}
            </Text>
          </Pressable>
        </View>

        {/* Passage / Figure Reference Box */}
        {hasPassage || hasFigure ? (
          <View style={[styles.refBox, { backgroundColor: colors.wash }]}>
            <View style={styles.refHead}>
              {hasPassage && hasFigure ? (
                <SegmentedTabs
                  options={['Passage', 'Figure']}
                  selectedIndex={readerTab}
                  onChange={setReaderTab}
                  style={{ width: 160 }}
                />
              ) : (
                <Text style={[styles.refLabel, { color: colors.ink }]}>
                  {hasPassage ? 'Passage' : 'Figure'}
                </Text>
              )}
              <LinkButton
                title="Expand"
                icon="external"
                size={12}
                onPress={() => {
                  setZoomScale(1);
                  setReaderOpen(true);
                }}
              />
            </View>

            {hasFigure && (!hasPassage || readerTab === 1) && figureUrl ? (
              <Image source={{ uri: figureUrl }} style={styles.figureThumb} resizeMode="contain" />
            ) : (
              <Text numberOfLines={5} style={[styles.passageText, { color: colors.ink }]}>
                {currentQ.passage_text}
              </Text>
            )}
          </View>
        ) : null}

        {/* Question Stem (student.css line 63) */}
        <InlineMathText
          text={currentQ.question_text}
          style={[styles.stem, { color: colors.ink }]}
        />

        {/* Answer Options (student.css lines 64-68: crisp inverted tile, NO trailing check) */}
        <View style={styles.choices}>
          {optionsList.map((opt) => {
            const selected = selectedOpt === opt.key;
            return (
              <Pressable
                key={opt.key}
                onPress={() => handleChooseOption(opt.key)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                testID={`option-${opt.key}`}
                style={({ pressed }) => [
                  styles.optionTile,
                  {
                    backgroundColor: selected ? colors.ink : colors.paper,
                    borderColor: selected ? colors.ink : colors.rule,
                    transform: [{ scale: pressed ? 0.985 : 1 }],
                  },
                ]}
              >
                <View
                  style={[
                    styles.optionBadge,
                    { backgroundColor: selected ? colors.paper : colors.wash },
                  ]}
                >
                  <Text style={[styles.optionLetter, { color: colors.ink }]}>{opt.key}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <InlineMathText
                    text={opt.text}
                    style={[
                      styles.optionText,
                      {
                        color: selected ? colors.paper : colors.ink,
                        fontFamily: selected ? fonts.semibold : fonts.medium,
                      },
                    ]}
                  />
                </View>
              </Pressable>
            );
          })}
        </View>

        {/* Save status (student.css line 69) */}
        <View style={styles.saveLine}>
          <Animated.View style={saveIconAnim}>
            <Icon name={syncPending ? 'clock' : 'check-circle'} size={14} color={colors.muted} />
          </Animated.View>
          <Text style={[styles.saveText, { color: colors.muted }]}>
            {syncPending
              ? 'Pending sync · saved on device'
              : answeredCount > 0
              ? 'Answers saved'
              : 'Answers save automatically'}
          </Text>
        </View>
      </ScrollView>

      {/* Bottom 4-Control Exam Dock (student.css lines 75-78: 50x50 rounded-17 squares + rounded-18 primary) */}
      <TourTarget id="student.sit.dock">
        <View
          style={[
            styles.examDock,
            {
              backgroundColor: colors.paper,
              borderTopColor: colors.rule,
              paddingHorizontal: edge,
              paddingBottom: Math.max(18, insets.bottom + 12),
            },
          ]}
        >
          <Pressable
            disabled={currentIndex === 0}
            onPress={() => setCurrentIndex(currentIndex - 1)}
            accessibilityRole="button"
            accessibilityLabel="Previous question"
            style={({ pressed }) => [
              styles.dockIconBtn,
              {
                width: dockSqSize,
                height: dockSqSize,
                backgroundColor: colors.wash,
                opacity: currentIndex === 0 ? 0.42 : pressed ? 0.72 : 1,
              },
            ]}
          >
            <Icon name="chevron-left" size={22} color={colors.ink} />
          </Pressable>

          <Pressable
            onPress={() => !isTourSample && setMapOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Question map"
            style={({ pressed }) => [
              styles.dockIconBtn,
              {
                width: dockSqSize,
                height: dockSqSize,
                backgroundColor: colors.wash,
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <Icon name="grid" size={22} color={colors.ink} />
          </Pressable>

          {allowCalculator ? (
            <Pressable
              onPress={() => !isTourSample && setCalcOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Calculator"
              style={({ pressed }) => [
                styles.dockIconBtn,
                {
                  width: dockSqSize,
                  height: dockSqSize,
                  backgroundColor: colors.wash,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <Icon name="calculator" size={22} color={colors.ink} />
            </Pressable>
          ) : null}

          <PrimaryButton
            title={isLast ? 'Review' : 'Next'}
            icon={isLast ? 'check' : 'arrow'}
            onPress={() => {
              if (isTourSample) return;
              if (isLast) setSubmitOpen(true);
              else setCurrentIndex(currentIndex + 1);
            }}
            style={{ flex: 1, marginLeft: 4 }}
          />
        </View>
      </TourTarget>

      {/* Question Map Sheet */}
      <BottomSheet visible={mapOpen} title="Question map" onClose={() => setMapOpen(false)}>
        <SegmentedTabs
          options={[`All ${questions.length}`, `Blank ${blankCount}`, `Flagged ${flaggedCount}`]}
          selectedIndex={mapFilter}
          onChange={setMapFilter}
        />
        <Gap size={12} />
        {subjectGroups.map((g) => {
          const visible = g.indices.filter((idx) => {
            const q = questions[idx];
            if (mapFilter === 1) return !answers[String(q.id)];
            if (mapFilter === 2) return flagged.includes(q.id);
            return true;
          });
          if (!visible.length) return null;
          return (
            <View key={g.name} style={{ marginBottom: 16 }}>
              <View style={styles.mapGroupHead}>
                <Text style={[styles.mapGroupTitle, { color: colors.ink }]}>
                  {subjectGroups.length === 1 ? activeExamName : g.name}
                </Text>
                <Text style={[styles.mapGroupCount, { color: colors.muted }]}>
                  {g.answered}/{g.indices.length} answered
                </Text>
              </View>
              <View style={styles.matrix}>
                {visible.map((idx) => {
                  const q = questions[idx];
                  const answered = Boolean(answers[String(q.id)]);
                  const marked = flagged.includes(q.id);
                  const isCurrent = idx === currentIndex;
                  return (
                    <Pressable
                      key={q.id}
                      onPress={() => {
                        setCurrentIndex(idx);
                        setMapOpen(false);
                      }}
                      style={[
                        styles.square,
                        {
                          backgroundColor: answered ? colors.ink : colors.wash,
                          borderColor: isCurrent ? colors.ink : 'transparent',
                          borderWidth: isCurrent ? 2 : 0,
                        },
                      ]}
                    >
                      <Text
                        style={[styles.squareNum, { color: answered ? colors.paper : colors.ink }]}
                      >
                        {idx + 1}
                      </Text>
                      {marked ? (
                        <View style={styles.squareFlag}>
                          <Icon name="flag" size={10} color={answered ? colors.paper : colors.ink} />
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          );
        })}
        <PrimaryButton
          pill
          title="Review submission"
          onPress={() => {
            setMapOpen(false);
            setSubmitOpen(true);
          }}
        />
      </BottomSheet>

      {/* Calculator Sheet */}
      <CalculatorSheet
        visible={calcOpen}
        scientific={Boolean(exam?.is_jamb === false)}
        onClose={() => setCalcOpen(false)}
      />

      {/* Submit Review Sheet (room.js lines 102-111 & student.css lines 84-98) */}
      <BottomSheet
        visible={submitOpen}
        title={blankCount > 0 ? 'Ready to submit?' : 'Submit this paper?'}
        onClose={() => setSubmitOpen(false)}
      >
        <View style={[styles.reviewBox, { backgroundColor: colors.wash }]}>
          <Text style={[styles.reviewMicro, { color: colors.muted }]}>
            {activeExamName.toUpperCase()}
          </Text>
          <Text style={[styles.reviewBig, { color: colors.ink }]}>
            {answeredCount} <Text style={styles.serifAccent}>of {questions.length}</Text>
          </Text>
          <Text style={[styles.reviewSub, { color: colors.muted }]}>
            {blankCount > 0
              ? `${blankCount} question${blankCount === 1 ? '' : 's'} unanswered`
              : 'All questions answered'}
          </Text>
          <View style={[styles.checkActions, { borderTopColor: colors.rule }]}>
            <Pressable
              onPress={() => {
                setSubmitOpen(false);
                setMapFilter(1);
                setMapOpen(true);
              }}
              style={styles.checkActBtn}
            >
              <Icon name="doc" size={16} color={colors.ink} />
              <Text style={[styles.checkActText, { color: colors.ink }]}>{blankCount} blank</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setSubmitOpen(false);
                setMapFilter(2);
                setMapOpen(true);
              }}
              style={[styles.checkActBtn, { borderLeftWidth: 1, borderLeftColor: colors.rule }]}
            >
              <Icon name="flag" size={16} color={colors.ink} />
              <Text style={[styles.checkActText, { color: colors.ink }]}>
                {flaggedCount} flagged
              </Text>
            </Pressable>
          </View>
        </View>

        {subjectGroups.length > 1 ? (
          <View style={{ marginBottom: 6 }}>
            {subjectGroups.map((g, i) => (
              <Pressable
                key={g.name}
                onPress={() => {
                  const firstBlank =
                    g.indices.find((idx) => !answers[String(questions[idx].id)]) ?? g.indices[0];
                  setCurrentIndex(firstBlank);
                  setSubmitOpen(false);
                }}
                style={[
                  styles.checkRow,
                  i > 0 ? { borderTopWidth: 1, borderTopColor: colors.rule } : null,
                ]}
              >
                <Icon
                  name={g.answered === g.indices.length ? 'check-circle' : 'doc'}
                  size={17}
                  color={colors.ink}
                />
                <Text style={[styles.checkRowName, { color: colors.ink }]}>{g.name}</Text>
                <Text style={[styles.checkRowNum, { color: colors.muted }]}>
                  {g.answered}/{g.indices.length}
                </Text>
                <Icon name="chevron-right" size={15} color={colors.muted} />
              </Pressable>
            ))}
          </View>
        ) : null}

        <Text style={[styles.irreversible, { color: colors.muted }]}>
          You can’t change your answers after submission.
        </Text>
        <PrimaryButton
          pill
          title={isSubmitting ? 'Submitting...' : 'Submit paper'}
          icon="check"
          loading={isSubmitting}
          onPress={handleSubmit}
          testID="confirm-submit-btn"
        />
        <Pressable
          onPress={() => {
            setSubmitOpen(false);
            setMapOpen(true);
          }}
          style={styles.flatAction}
        >
          <Icon name="grid" size={17} color={colors.ink} />
          <Text style={[styles.flatActionText, { color: colors.ink }]}>Review questions</Text>
        </Pressable>
      </BottomSheet>

      {/* Leave Exam Sheet */}
      <BottomSheet visible={leaveOpen} title="Leave exam?" onClose={() => setLeaveOpen(false)}>
        <View style={[styles.leaveClockCard, { backgroundColor: colors.wash }]}>
          <TickingWatch
            seconds={clockSeconds}
            urgent={false}
            ink={colors.ink}
            paper={colors.paper}
            reduceMotion={reduceMotion}
          />
        </View>
        <Text style={[styles.leaveCopy, { color: colors.muted }]}>
          Time will keep running. Your answers are saved. Resume from My exams before time runs out.
        </Text>
        <PrimaryButton pill title="Keep working" onPress={() => setLeaveOpen(false)} />
        <Pressable
          onPress={() => {
            setLeaveOpen(false);
            router.replace('/(student)/(tabs)/home');
          }}
          style={styles.flatAction}
        >
          <Text style={[styles.flatActionText, { color: colors.muted }]}>Return home</Text>
        </Pressable>
      </BottomSheet>

      {/* Expanded Passage / Figure Reader Sheet */}
      <BottomSheet
        visible={readerOpen}
        title={hasFigure && (!hasPassage || readerTab === 1) ? 'Figure' : 'Passage'}
        onClose={() => setReaderOpen(false)}
      >
        {hasFigure && (!hasPassage || readerTab === 1) && figureUrl ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Image
              source={{ uri: figureUrl }}
              style={{ width: 320 * zoomScale, height: 260 * zoomScale }}
              resizeMode="contain"
            />
          </ScrollView>
        ) : (
          <Text
            style={[
              styles.passageExpanded,
              {
                color: colors.ink,
                fontSize: Math.round(17 * zoomScale),
                lineHeight: Math.round(26 * zoomScale),
              },
            ]}
          >
            {currentQ.passage_text}
          </Text>
        )}
        <Gap size={16} />
        <View style={styles.zoomBar}>
          <CircleButton
            icon="minus"
            accessibilityLabel="Zoom out"
            onPress={() => setZoomScale((z) => Math.max(0.85, Number((z - 0.15).toFixed(2))))}
          />
          <LinkButton title={`${Math.round(zoomScale * 100)}%`} onPress={() => setZoomScale(1)} />
          <CircleButton
            icon="plus"
            accessibilityLabel="Zoom in"
            onPress={() => setZoomScale((z) => Math.min(1.6, Number((z + 0.15).toFixed(2))))}
          />
          <SecondaryButton
            title="Done"
            compact
            onPress={() => setReaderOpen(false)}
            style={{ marginLeft: 'auto' }}
          />
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  examHead: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
  },
  headLeft: {
    flex: 1,
    alignItems: 'flex-start',
  },
  headRight: {
    flex: 1,
    alignItems: 'flex-end',
  },
  watchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  watchText: {
    fontFamily: fonts.monoSemiBold,
    fontSize: 23,
    letterSpacing: -1.2,
    fontVariant: ['tabular-nums'],
  },
  doneBtn: {
    paddingVertical: 11,
    paddingHorizontal: 15,
    borderRadius: 32,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  paperBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 9,
    paddingTop: 11,
    paddingBottom: 15,
  },
  paperTitle: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 18,
    letterSpacing: -0.7,
  },
  answeredLabel: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  subjectStrip: {
    gap: 6,
    paddingBottom: 12,
  },
  subjectChip: {
    flexDirection: 'column',
    alignItems: 'center',
    gap: 3,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 15,
    minWidth: 68,
  },
  subjectChipTitle: {
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  subjectChipCount: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
  },
  questionLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  qCounter: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    letterSpacing: -0.35,
  },
  flagBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 37,
    paddingHorizontal: 12,
    borderRadius: 22,
    borderWidth: 1,
  },
  flagText: {
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  refBox: {
    borderRadius: 18,
    paddingTop: 10,
    paddingHorizontal: 15,
    paddingBottom: 14,
    marginTop: 2,
    marginBottom: 15,
  },
  refHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  refLabel: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  figureThumb: {
    width: '100%',
    height: 150,
    marginTop: 8,
  },
  passageText: {
    fontFamily: fonts.serif,
    fontSize: 17,
    lineHeight: 26,
    marginTop: 8,
  },
  stem: {
    fontFamily: fonts.bold,
    fontSize: 23,
    lineHeight: 32,
    letterSpacing: -0.9,
    marginTop: 6,
    marginBottom: 20,
  },
  choices: {
    gap: 10,
  },
  optionTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    minHeight: 61,
    padding: 12,
    borderRadius: 19,
    borderWidth: 1,
  },
  optionBadge: {
    width: 35,
    height: 35,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionLetter: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  optionText: {
    fontSize: 15,
    lineHeight: 22,
  },
  saveLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 18,
  },
  saveText: {
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  examDock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 13,
    borderTopWidth: 1,
  },
  dockIconBtn: {
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapGroupHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  mapGroupTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  mapGroupCount: {
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  matrix: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  square: {
    width: '17.6%',
    minHeight: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  squareNum: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  squareFlag: {
    position: 'absolute',
    top: 4,
    right: 4,
  },
  reviewBox: {
    borderRadius: 22,
    paddingTop: 17,
    paddingHorizontal: 18,
    paddingBottom: 10,
    marginVertical: 14,
  },
  reviewMicro: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
    letterSpacing: 1.0,
  },
  reviewBig: {
    fontFamily: fonts.bold,
    fontSize: 38,
    letterSpacing: -2.2,
    marginTop: 7,
  },
  serifAccent: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontWeight: '400',
  },
  reviewSub: {
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: 2,
    marginBottom: 12,
  },
  checkActions: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 7,
  },
  checkActBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 39,
  },
  checkActText: {
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    gap: 10,
  },
  checkRowName: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  checkRowNum: {
    marginLeft: 'auto',
    fontFamily: fonts.monoMedium,
    fontSize: 13,
  },
  irreversible: {
    fontFamily: fonts.medium,
    fontSize: 12,
    textAlign: 'center',
    marginVertical: 14,
  },
  flatAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 45,
    marginTop: 7,
  },
  flatActionText: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  leaveClockCard: {
    paddingVertical: 24,
    paddingHorizontal: 17,
    borderRadius: 18,
    alignItems: 'center',
    marginTop: 4,
  },
  leaveCopy: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 22,
    marginVertical: 16,
  },
  passageExpanded: {
    fontFamily: fonts.serif,
  },
  zoomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pauseTop: {
    minHeight: 63,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  pauseTopTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: fonts.bold,
    fontSize: 16,
  },
  pauseCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 26,
  },
  pauseArtBox: {
    width: 182,
    height: 182,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
    position: 'relative',
  },
  pauseRing: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 1,
    borderRadius: 84,
  },
  pauseSeal: {
    width: 83,
    height: 83,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pauseTitle: {
    fontFamily: fonts.bold,
    fontSize: 38,
    letterSpacing: -2.2,
  },
  pauseDesc: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 23,
    textAlign: 'center',
    maxWidth: 310,
    marginTop: 12,
    marginBottom: 22,
  },
  freezeCard: {
    paddingVertical: 17,
    paddingHorizontal: 38,
    borderRadius: 24,
    alignItems: 'center',
  },
  freezeClock: {
    fontFamily: fonts.monoSemiBold,
    fontSize: 34,
    letterSpacing: -1.8,
    fontVariant: ['tabular-nums'],
  },
  freezeLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 2,
  },
  waitingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 24,
  },
  waitingDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  waitingText: {
    fontFamily: fonts.medium,
    fontSize: 13,
  },
});
