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

export default function ExamSittingScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tourSample?: string }>();
  const isTourSample = params.tourSample === '1';
  const insets = useSafeAreaInsets();
  const { colors, edge } = useTheme();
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

  useEffect(() => {
    if (!isTourSample && !exam) {
      hydrateSitting().catch(() => {});
    }
  }, [isTourSample, exam, hydrateSitting]);

  // 1-second timer tick & automatic zero submission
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

  // Periodic server heartbeat & answer sync every 12s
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

  // Anti-cheat background warning event when app leaves foreground during active exam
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
  const activeExamName = isTourSample ? 'Biology Term Assessment' : exam?.title || 'Exam';
  const allowCalculator = isTourSample ? true : exam?.allow_calculator !== false;
  const clockSeconds = isTourSample ? 892 : remainingSeconds;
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
    () => questions.filter((q) => Boolean(answers[String(q.id)])).length,
    [questions, answers]
  );
  const blankCount = Math.max(0, questions.length - answeredCount);
  const flaggedCount = flagged.length;

  const handleChooseOption = (optionKey: string) => {
    if (isTourSample || !currentQ) return;
    selectAnswer(currentQ.id, optionKey);
    // Opportunistic immediate sync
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

  // Paused View (exact V11 holdCenter screen)
  if (!isTourSample && isPaused) {
    return (
      <View style={[styles.root, { backgroundColor: colors.paper, paddingTop: insets.top, paddingBottom: Math.max(22, insets.bottom) }]}>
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
          <View style={[styles.pauseBadge, { backgroundColor: colors.ink }]}>
            <Icon name="pause" size={34} color={colors.paper} />
          </View>
          <Text style={[styles.pauseTitle, { color: colors.ink }]}>
            Exam <Text style={styles.serifAccent}>paused.</Text>
          </Text>
          <Text style={[styles.pauseDesc, { color: colors.muted }]}>
            {pauseReason || 'Your invigilator paused this exam. Your answers are saved and your timer has stopped.'}
          </Text>
          <View style={[styles.freezeCard, { backgroundColor: colors.wash, borderColor: colors.rule }]}>
            <Text style={[styles.freezeClock, { color: colors.ink }]}>
              {formatExamClock(clockSeconds)}
            </Text>
            <Text style={[styles.freezeLabel, { color: colors.muted }]}>Time remaining</Text>
          </View>
          {resumeRequested ? (
            <View style={[styles.waitingPill, { backgroundColor: colors.wash }]}>
              <View style={[styles.waitingDot, { backgroundColor: colors.ink }]} />
              <Text style={[styles.waitingText, { color: colors.ink }]}>
                Waiting for your invigilator
              </Text>
            </View>
          ) : (
            <SecondaryButton
              title="Request to resume"
              icon="play"
              onPress={handleRequestResume}
              style={{ marginTop: 18, maxWidth: 260 }}
            />
          )}
        </View>
      </View>
    );
  }

  if (!currentQ) {
    return (
      <View style={[styles.root, { backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center', padding: 24 }]}>
        <Note text="No active exam session found." />
        <PrimaryButton title="Back to exams" onPress={() => router.replace('/(student)/(tabs)/exams')} />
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

  return (
    <View style={[styles.root, { backgroundColor: colors.paper, paddingTop: insets.top }]}>
      {/* Exam Header */}
      <TourTarget id="student.sit.head">
        <View style={[styles.examHead, { paddingHorizontal: edge, borderBottomColor: colors.rule }]}>
          <CircleButton
            icon="chevron-left"
            accessibilityLabel="Leave exam"
            onPress={() => (isTourSample ? null : setLeaveOpen(true))}
          />
          <View
            style={[
              styles.watchPill,
              {
                backgroundColor: isUrgent ? colors.ink : colors.wash,
              },
            ]}
          >
            <Svg width={18} height={20} viewBox="0 0 24 26" fill="none">
              <Circle cx={12} cy={15} r={9} stroke={isUrgent ? colors.paper : colors.ink} strokeWidth={1.8} />
              <Path d="M9 2h6M12 2v3M19 8l2-2M12 15V9" stroke={isUrgent ? colors.paper : colors.ink} strokeWidth={1.8} strokeLinecap="round" />
            </Svg>
            <Text style={[styles.watchText, { color: isUrgent ? colors.paper : colors.ink }]}>
              {formatExamClock(clockSeconds)}
            </Text>
          </View>
          <Pressable
            onPress={() => (isTourSample ? null : setSubmitOpen(true))}
            accessibilityRole="button"
            style={[styles.submitHeadBtn, { borderColor: colors.rule }]}
          >
            <Text style={[styles.submitHeadText, { color: colors.ink }]}>Submit</Text>
          </Pressable>
        </View>
      </TourTarget>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: edge, paddingBottom: 24, paddingTop: 12 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Paper Bar */}
        <View style={styles.paperBar}>
          <Text numberOfLines={1} style={[styles.paperTitle, { color: colors.ink }]}>
            {activeExamName}
          </Text>
          <Text style={[styles.answeredLabel, { color: colors.muted }]}>
            {isTourSample ? '1/1' : `${answeredCount}/${questions.length}`} answered
          </Text>
        </View>

        {/* JAMB / Multi-Section Subject Tabs */}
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
                  <Text style={[styles.subjectChipTitle, { color: active ? colors.paper : colors.ink }]}>
                    {g.name}
                  </Text>
                  <Text style={[styles.subjectChipCount, { color: active ? colors.paper : colors.muted }]}>
                    {g.answered}/{g.indices.length}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {/* Question Counter + Flag */}
        <View style={styles.questionLine}>
          <Text style={[styles.qCounter, { color: colors.muted }]}>
            Question <Text style={{ color: colors.ink, fontFamily: fonts.bold }}>{currentIndex + 1}</Text> of{' '}
            {questions.length}
          </Text>
          <Pressable
            onPress={() => (!isTourSample ? toggleFlag(currentQ.id) : null)}
            accessibilityRole="button"
            accessibilityState={{ selected: isFlagged }}
            style={[
              styles.flagBtn,
              {
                backgroundColor: isFlagged ? colors.ink : colors.wash,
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
          <View style={[styles.refBox, { backgroundColor: colors.wash, borderColor: colors.rule }]}>
            <View style={styles.refHead}>
              {hasPassage && hasFigure ? (
                <SegmentedTabs
                  options={['Passage', 'Figure']}
                  selectedIndex={readerTab}
                  onChange={setReaderTab}
                  style={{ width: 170 }}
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

            {(hasFigure && (!hasPassage || readerTab === 1)) && figureUrl ? (
              <Image source={{ uri: figureUrl }} style={styles.figureThumb} resizeMode="contain" />
            ) : (
              <Text numberOfLines={5} style={[styles.passageText, { color: colors.ink }]}>
                {currentQ.passage_text}
              </Text>
            )}
          </View>
        ) : null}

        {/* Question Stem */}
        <InlineMathText
          text={currentQ.question_text}
          style={[styles.stem, { color: colors.ink }]}
        />

        {/* Answer Options */}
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
                style={[
                  styles.optionTile,
                  {
                    backgroundColor: selected ? colors.ink : colors.paper,
                    borderColor: selected ? colors.ink : colors.rule,
                  },
                ]}
              >
                <View
                  style={[
                    styles.optionBadge,
                    { backgroundColor: selected ? colors.paper : colors.wash },
                  ]}
                >
                  <Text
                    style={[
                      styles.optionLetter,
                      { color: colors.ink },
                    ]}
                  >
                    {opt.key}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <InlineMathText
                    text={opt.text}
                    style={[
                      styles.optionText,
                      { color: selected ? colors.paper : colors.ink },
                    ]}
                  />
                </View>
                {selected ? <Icon name="check" size={18} color={colors.paper} /> : null}
              </Pressable>
            );
          })}
        </View>

        {/* Save status */}
        <View style={styles.saveLine}>
          <Icon name={syncPending ? 'clock' : 'check-circle'} size={14} color={colors.muted} />
          <Text style={[styles.saveText, { color: colors.muted }]}>
            {syncPending
              ? 'Pending sync · saved on device'
              : answeredCount > 0
              ? 'Answers saved'
              : 'Answers save automatically'}
          </Text>
        </View>
      </ScrollView>

      {/* Bottom 4-Control Exam Dock */}
      <TourTarget id="student.sit.dock">
        <View
          style={[
            styles.examDock,
            {
              backgroundColor: colors.paper,
              borderTopColor: colors.rule,
              paddingHorizontal: edge,
              paddingBottom: Math.max(18, insets.bottom + 10),
            },
          ]}
        >
          <CircleButton
            icon="chevron-left"
            size={50}
            accessibilityLabel="Previous question"
            disabled={currentIndex === 0}
            onPress={() => setCurrentIndex(currentIndex - 1)}
          />
          <CircleButton
            icon="grid"
            size={50}
            accessibilityLabel="Question map"
            onPress={() => !isTourSample && setMapOpen(true)}
          />
          {allowCalculator ? (
            <CircleButton
              icon="calculator"
              size={50}
              accessibilityLabel="Calculator"
              onPress={() => !isTourSample && setCalcOpen(true)}
            />
          ) : null}
          <PrimaryButton
            title={isLast ? 'Review' : 'Next'}
            icon={isLast ? 'check' : 'arrow'}
            onPress={() => {
              if (isTourSample) return;
              if (isLast) setSubmitOpen(true);
              else setCurrentIndex(currentIndex + 1);
            }}
            style={{ flex: 1 }}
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
        <Gap size={14} />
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
                      <Text style={[styles.squareNum, { color: answered ? colors.paper : colors.ink }]}>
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

      {/* Submit Review Sheet */}
      <BottomSheet
        visible={submitOpen}
        title={blankCount > 0 ? 'Ready to submit?' : 'Submit this paper?'}
        onClose={() => setSubmitOpen(false)}
      >
        <View style={[styles.reviewBox, { backgroundColor: colors.wash }]}>
          <Text style={[styles.reviewMicro, { color: colors.muted }]}>{activeExamName.toUpperCase()}</Text>
          <Text style={[styles.reviewBig, { color: colors.ink }]}>
            {answeredCount} <Text style={styles.serifAccent}>of {questions.length}</Text>
          </Text>
          <Text style={[styles.reviewSub, { color: colors.muted }]}>
            {blankCount > 0
              ? `${blankCount} question${blankCount === 1 ? '' : 's'} unanswered`
              : 'All questions answered'}
          </Text>
        </View>
        <Text style={[styles.irreversible, { color: colors.muted }]}>
          You cannot change your answers after submission.
        </Text>
        <PrimaryButton
          title={isSubmitting ? 'Submitting...' : 'Submit paper'}
          icon="check"
          loading={isSubmitting}
          onPress={handleSubmit}
          testID="confirm-submit-btn"
        />
        <Gap size={10} />
        <SecondaryButton
          title="Review questions"
          icon="grid"
          onPress={() => {
            setSubmitOpen(false);
            setMapOpen(true);
          }}
        />
      </BottomSheet>

      {/* Leave Exam Sheet */}
      <BottomSheet visible={leaveOpen} title="Leave exam?" onClose={() => setLeaveOpen(false)}>
        <Note text="Time will keep running. Your answers are saved. Resume from My exams before time runs out." />
        <PrimaryButton title="Keep working" onPress={() => setLeaveOpen(false)} />
        <Gap size={10} />
        <SecondaryButton
          title="Return home"
          onPress={() => {
            setLeaveOpen(false);
            router.replace('/(student)/(tabs)/home');
          }}
        />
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
              { color: colors.ink, fontSize: Math.round(17 * zoomScale), lineHeight: Math.round(26 * zoomScale) },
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
          <SecondaryButton title="Done" compact onPress={() => setReaderOpen(false)} style={{ marginLeft: 'auto' }} />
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
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  watchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 50,
  },
  watchText: {
    fontFamily: fonts.monoBold,
    fontSize: 15,
    fontVariant: ['tabular-nums'],
  },
  submitHeadBtn: {
    borderWidth: 1,
    borderRadius: 24,
    paddingHorizontal: 14,
    minHeight: 38,
    justifyContent: 'center',
  },
  submitHeadText: {
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  paperBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 10,
  },
  paperTitle: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  answeredLabel: {
    fontFamily: fonts.monoMedium,
    fontSize: 12,
  },
  subjectStrip: {
    gap: 8,
    paddingBottom: 12,
  },
  subjectChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 13,
  },
  subjectChipTitle: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
  },
  subjectChipCount: {
    fontFamily: fonts.monoMedium,
    fontSize: 11.5,
  },
  questionLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  qCounter: {
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  flagBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 20,
  },
  flagText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
  },
  refBox: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
  },
  refHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  refLabel: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
  },
  passageText: {
    fontFamily: fonts.serif,
    fontSize: 16,
    lineHeight: 24,
  },
  passageExpanded: {
    fontFamily: fonts.serif,
  },
  figureThumb: {
    width: '100%',
    height: 150,
  },
  stem: {
    fontFamily: fonts.bold,
    fontSize: 21,
    lineHeight: 30,
    letterSpacing: -0.65,
    marginBottom: 14,
  },
  choices: {
    gap: 10,
  },
  optionTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    minHeight: 60,
    borderRadius: 19,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  optionBadge: {
    width: 33,
    height: 33,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionLetter: {
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  optionText: {
    fontFamily: fonts.semibold,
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
    paddingTop: 12,
    borderTopWidth: 1,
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
    fontFamily: fonts.monoRegular,
    fontSize: 12,
  },
  matrix: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  square: {
    width: '18%',
    minHeight: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  squareNum: {
    fontFamily: fonts.monoBold,
    fontSize: 13.5,
  },
  squareFlag: {
    position: 'absolute',
    top: 4,
    right: 5,
  },
  reviewBox: {
    borderRadius: 20,
    padding: 18,
    marginBottom: 12,
  },
  reviewMicro: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
    letterSpacing: 1,
  },
  reviewBig: {
    fontFamily: fonts.bold,
    fontSize: 32,
    letterSpacing: -1.4,
    marginTop: 6,
  },
  serifAccent: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontWeight: '400',
  },
  reviewSub: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    marginTop: 4,
  },
  irreversible: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    textAlign: 'center',
    marginVertical: 12,
  },
  zoomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pauseTop: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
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
    paddingHorizontal: 28,
  },
  pauseBadge: {
    width: 78,
    height: 78,
    borderRadius: 39,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  pauseTitle: {
    fontFamily: fonts.bold,
    fontSize: 36,
    letterSpacing: -1.6,
  },
  pauseDesc: {
    fontFamily: fonts.medium,
    fontSize: 14.5,
    textAlign: 'center',
    lineHeight: 22,
    marginTop: 10,
  },
  freezeCard: {
    marginTop: 24,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 32,
    paddingVertical: 18,
    alignItems: 'center',
  },
  freezeClock: {
    fontFamily: fonts.monoBold,
    fontSize: 36,
    letterSpacing: -1.2,
    fontVariant: ['tabular-nums'],
  },
  freezeLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 4,
  },
  waitingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 22,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
  },
  waitingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  waitingText: {
    fontFamily: fonts.semibold,
    fontSize: 13.5,
  },
});
