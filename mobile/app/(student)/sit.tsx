import { GuideButton } from '../../src/components/tour/GuideTargets';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  withDelay,
  withRepeat,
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
import {
  EASE_BROWSER,
  EASE_CSS,
  EASE_JS,
  RiseView,
  sampleOffsets,
  SealView,
  StaggerItem,
  V11_DURATIONS,
} from '../../src/motion/v11Motion';
import { setNextNavIntent } from '../../src/motion/navigationIntent';

const FINAL_MINUTE_NOTICE = 'Final minute: your answers will submit automatically.';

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

/**
 * Exact V11 stopwatch SVG with M034 sweepTime (`60s steps(60)` normal, `6s` urgent sweep)
 * and extra-time scale bump (`1.14 -> 1`, `540ms JS`).
 */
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
  const prevSecondsRef = useRef(seconds);
  const bumpScale = useSharedValue(1);
  const fastSweep = useSharedValue(0);

  useEffect(() => {
    if (seconds > prevSecondsRef.current + 2 && !reduceMotion) {
      bumpScale.value = 1.14;
      bumpScale.value = withTiming(1, { duration: 540, easing: EASE_JS });
    }
    prevSecondsRef.current = seconds;
  }, [seconds, reduceMotion, bumpScale]);

  useEffect(() => {
    if (reduceMotion || !urgent) {
      fastSweep.value = 0;
      return;
    }
    fastSweep.value = 0;
    fastSweep.value = withRepeat(
      withTiming(360, { duration: 6000, easing: Easing.linear }),
      -1,
      false
    );
  }, [urgent, reduceMotion, fastSweep]);

  const bumpAnim = useAnimatedStyle(() => ({
    transform: [{ scale: bumpScale.value }],
  }));

  const urgentNeedleStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${fastSweep.value}deg` }],
  }));

  const stepAngle = reduceMotion ? 0 : ((60 - (seconds % 60)) % 60) * 6;
  const fg = urgent ? paper : ink;

  return (
    <Animated.View
      style={[
        styles.watchWrap,
        urgent
          ? { backgroundColor: ink, borderRadius: 15, paddingVertical: 8, paddingHorizontal: 11 }
          : null,
        bumpAnim,
      ]}
      accessibilityLabel="Time remaining"
    >
      <View style={{ width: 20, height: 22, position: 'relative' }}>
        <Svg width={20} height={22} viewBox="0 0 24 26" fill="none">
          <Circle cx={12} cy={15} r={9} stroke={fg} strokeWidth={1.8} />
          <Path
            d="M9 2h6M12 2v3M19 8l2-2"
            stroke={fg}
            strokeWidth={1.8}
            strokeLinecap="round"
          />
          {!urgent ? (
            <Path
              d="M12 15V9"
              stroke={fg}
              strokeWidth={1.8}
              strokeLinecap="round"
              rotation={stepAngle}
              origin="12, 15"
            />
          ) : null}
        </Svg>
        {urgent ? (
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: 'absolute',
                left: 0,
                top: 0,
                width: 20,
                height: 22,
                alignItems: 'center',
                justifyContent: 'center',
              },
              urgentNeedleStyle,
            ]}
          >
            <Svg width={20} height={22} viewBox="0 0 24 26" fill="none">
              <Path d="M12 15V9" stroke={fg} strokeWidth={1.8} strokeLinecap="round" />
            </Svg>
          </Animated.View>
        ) : null}
      </View>
      <Text style={[styles.watchText, { color: fg }]}>{formatExamClock(seconds)}</Text>
    </Animated.View>
  );
}

/** Single ring for exact V11 M037 14-ring `breatheHold` (`3000ms` alternate, `-150i ms`, op `.11->.6`, sc `.64->1`) */
function PauseRing({
  index,
  ink,
  clock,
  reduced,
}: {
  index: number;
  ink: string;
  clock: Animated.SharedValue<number>;
  reduced: boolean;
}) {
  // 14 rings, 3000ms alternate (6000ms full cycle), negative delay -150i ms
  const offsetCycles = (index * 150) / 6000;
  const rotDeg = index * 12.8;
  const ringAnim = useAnimatedStyle(() => {
    if (reduced) {
      return {
        opacity: 0.35,
        transform: [{ rotate: `${rotDeg}deg` }, { scale: 0.82 }],
      };
    }
    const phase = (clock.value + offsetCycles) % 1;
    const wave = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
    return {
      opacity: 0.11 + 0.49 * wave,
      transform: [{ rotate: `${rotDeg}deg` }, { scale: 0.64 + 0.36 * wave }],
    };
  });

  const inset = index * 4.2;
  return (
    <Animated.View
      style={[
        styles.pauseRing,
        {
          top: inset,
          left: inset,
          right: inset,
          bottom: inset,
          borderColor: ink,
        },
        ringAnim,
      ]}
    />
  );
}

/** Exact V11 14-ring concentric breathing pause artwork + M038 860ms CSS SealView */
function BreathingPauseArt({
  ink,
  paper,
  reduceMotion,
}: {
  ink: string;
  paper: string;
  reduceMotion: boolean;
}) {
  const clock = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      clock.value = 0;
      return;
    }
    clock.value = 0;
    clock.value = withRepeat(
      withTiming(1, { duration: 6000, easing: Easing.linear }),
      -1,
      false
    );
  }, [reduceMotion, clock]);

  return (
    <View style={styles.pauseArtBox}>
      {Array.from({ length: 14 }, (_, j) => (
        <PauseRing key={j} index={j} ink={ink} clock={clock} reduced={reduceMotion} />
      ))}
      <SealView variant="seal" duration={860}>
        <View style={[styles.pauseSeal, { backgroundColor: ink }]}>
          <Icon name="pause" size={34} color={paper} />
        </View>
      </SealView>
    </View>
  );
}

/** Waiting dot pulse (`beat` 1500ms ease) */
function WaitingPulseDot({ ink, reduced }: { ink: string; reduced: boolean }) {
  const prog = useSharedValue(0);

  useEffect(() => {
    if (reduced) {
      prog.value = 0;
      return;
    }
    prog.value = 0;
    prog.value = withRepeat(
      withTiming(1, { duration: 1500, easing: EASE_BROWSER }),
      -1,
      false
    );
  }, [reduced, prog]);

  const haloStyle = useAnimatedStyle(() => ({
    opacity: reduced ? 0 : 1 - prog.value,
    transform: [{ scale: reduced ? 1 : 0.82 + 1.18 * prog.value }],
  }));

  return (
    <View style={{ width: 14, height: 14, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: 'absolute',
            width: 14,
            height: 14,
            borderRadius: 7,
            borderWidth: 1.5,
            borderColor: ink,
          },
          haloStyle,
        ]}
      />
      <View style={[styles.waitingDot, { backgroundColor: ink }]} />
    </View>
  );
}

/**
 * Directional horizontal question shift (`±20px, op 0 -> rest`, `340ms EASE_JS`, staggered `35i ms`).
 * Inactive on initial mount (`shiftNonce === 0`).
 */
function ShiftItem({
  index,
  shiftNonce,
  dir,
  children,
}: {
  index: number;
  shiftNonce: number;
  dir: 1 | -1;
  children: React.ReactNode;
}) {
  const { reduceMotion } = useTheme();
  const prog = useSharedValue(1);
  const startX = useSharedValue(0);

  useEffect(() => {
    if (shiftNonce === 0 || reduceMotion) {
      prog.value = 1;
      startX.value = 0;
      return;
    }
    startX.value = dir * 20;
    prog.value = 0;
    const delay = index * V11_DURATIONS.questionShiftStep;
    const anim = withTiming(1, {
      duration: V11_DURATIONS.questionShift,
      easing: EASE_JS,
    });
    prog.value = delay > 0 ? withDelay(delay, anim) : anim;
  }, [shiftNonce, dir, index, reduceMotion, prog, startX]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: prog.value,
    transform: [{ translateX: (1 - prog.value) * startX.value }],
  }));

  return <Animated.View style={animStyle}>{children}</Animated.View>;
}

/** Answer option tile with V11 tile bump (`0.97 -> 1`, 240ms JS) & M035 badge pop (`0.84 -> 1, op 0.2 -> 1`, 290ms CSS) */
function SitOptionTile({
  optKey,
  text,
  selected,
  onPress,
}: {
  optKey: string;
  text: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors, reduceMotion } = useTheme();
  const tileScale = useSharedValue(1);
  const badgeProg = useSharedValue(1);
  const prevSelectedRef = useRef(selected);

  useEffect(() => {
    if (selected && !prevSelectedRef.current && !reduceMotion) {
      tileScale.value = 0.97;
      tileScale.value = withTiming(1, { duration: 240, easing: EASE_JS });
      badgeProg.value = 0;
      badgeProg.value = withTiming(1, { duration: 290, easing: EASE_CSS });
    }
    prevSelectedRef.current = selected;
  }, [selected, reduceMotion, tileScale, badgeProg]);

  const tileAnim = useAnimatedStyle(() => ({
    transform: [{ scale: tileScale.value }],
  }));

  const badgeAnim = useAnimatedStyle(() => ({
    opacity: 0.2 + 0.8 * badgeProg.value,
    transform: [{ scale: 0.84 + 0.16 * badgeProg.value }],
  }));

  return (
    <Animated.View style={tileAnim}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        testID={`option-${optKey}`}
        style={[
          styles.optionTile,
          {
            backgroundColor: selected ? colors.ink : colors.paper,
            borderColor: selected ? colors.ink : colors.rule,
          },
        ]}
      >
        <Animated.View
          style={[
            styles.optionBadge,
            { backgroundColor: selected ? colors.paper : colors.wash },
            badgeAnim,
          ]}
        >
          <Text style={[styles.optionLetter, { color: colors.ink }]}>{optKey}</Text>
        </Animated.View>
        <View style={{ flex: 1 }}>
          <InlineMathText
            text={text}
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
    </Animated.View>
  );
}

/** JAMB subject chip with horizontal FLIP shift (`340ms JS`) and count tick (`y:4, op:.1 -> 1`, 300ms JS) */
function SubjectChip({
  name,
  answered,
  total,
  active,
  flipDeltaX,
  flipNonce,
  onLayout,
  onPress,
}: {
  name: string;
  answered: number;
  total: number;
  active: boolean;
  flipDeltaX: number;
  flipNonce: number;
  onLayout: (x: number, width: number) => void;
  onPress: () => void;
}) {
  const { colors, reduceMotion } = useTheme();
  const pillX = useSharedValue(0);
  const countY = useSharedValue(0);
  const countOp = useSharedValue(1);
  const prevAnsweredRef = useRef(answered);

  useEffect(() => {
    if (active && flipNonce > 0 && flipDeltaX !== 0 && !reduceMotion) {
      pillX.value = flipDeltaX;
      pillX.value = withTiming(0, { duration: 340, easing: EASE_JS });
    }
  }, [active, flipNonce, flipDeltaX, reduceMotion, pillX]);

  useEffect(() => {
    if (prevAnsweredRef.current !== answered && !reduceMotion) {
      countY.value = 4;
      countOp.value = 0.1;
      countY.value = withTiming(0, { duration: 300, easing: EASE_JS });
      countOp.value = withTiming(1, { duration: 300, easing: EASE_JS });
    }
    prevAnsweredRef.current = answered;
  }, [answered, reduceMotion, countY, countOp]);

  const pillAnim = useAnimatedStyle(() => ({
    transform: [{ translateX: pillX.value }],
  }));

  const countAnim = useAnimatedStyle(() => ({
    opacity: countOp.value,
    transform: [{ translateY: countY.value }],
  }));

  return (
    <Animated.View
      onLayout={(e) => onLayout(e.nativeEvent.layout.x, e.nativeEvent.layout.width)}
      style={pillAnim}
    >
      <Pressable
        onPress={onPress}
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
          {name}
        </Text>
        <Animated.Text
          style={[
            styles.subjectChipCount,
            { color: active ? colors.paper : colors.muted },
            countAnim,
          ]}
        >
          {answered}/{total}
        </Animated.Text>
      </Pressable>
    </Animated.View>
  );
}

export default function ExamSittingScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tourSample?: string }>();
  const isTourSample = params.tourSample === '1';
  const insets = useSafeAreaInsets();
  const { colors, edge, width, reduceMotion, isCompactWidth } = useTheme();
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
  const receipt = useSittingStore((s) => s.receipt);
  const isSyncing = useSittingStore((s) => s.isSyncing);
  const localSaveError = useSittingStore((s) => s.localSaveError);
  const syncError = useSittingStore((s) => s.syncError);
  const pendingCount = useSittingStore((s) => Object.keys(s.pendingAnswers).length);
  const warningsCount = useSittingStore((s) => s.warningsCount);
  const maxWarnings = useSittingStore((s) => s.maxWarnings);

  const selectAnswer = useSittingStore((s) => s.selectAnswer);
  const toggleFlag = useSittingStore((s) => s.toggleFlag);
  const setCurrentIndex = useSittingStore((s) => s.setCurrentIndex);
  const setSelectedSubject = useSittingStore((s) => s.setSelectedSubject);
  const tickSecond = useSittingStore((s) => s.tickSecond);
  const syncNow = useSittingStore((s) => s.syncNow);
  const submitExam = useSittingStore((s) => s.submitExam);
  const offline = useUiStore((s) => s.isOffline);
  const accessBlocked = useSittingStore((s) => s.accessBlocked);
  const locked = accessBlocked || warningsCount >= maxWarnings;

  const [mapOpen, setMapOpen] = useState(false);
  const [mapFilter, setMapFilter] = useState(0);
  const [calcOpen, setCalcOpen] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [readerOpen, setReaderOpen] = useState(false);
  const [readerTab, setReaderTab] = useState(0);
  const [zoomScale, setZoomScale] = useState(1);
  const [submitError, setSubmitError] = useState('');
  const nextRetry = useRef(0);
  const routed = useRef(false);
  const warnedFinalMinRef = useRef(false);
  const prevWarningsRef = useRef(warningsCount);

  const bodyScrollRef = useRef<ScrollView>(null);
  const subjectScrollRef = useRef<ScrollView>(null);
  const chipLayoutsRef = useRef<Record<string, { x: number; width: number }>>({});
  const prevSubjectRef = useRef<string>('');
  const [flipInfo, setFlipInfo] = useState<{ deltaX: number; nonce: number }>({
    deltaX: 0,
    nonce: 0,
  });

  // Track question shifts (direction + nonce) without re-running initial sitOption stagger
  const prevIndexRef = useRef(currentIndex);
  const [shiftState, setShiftState] = useState<{ dir: 1 | -1; nonce: number }>({
    dir: 1,
    nonce: 0,
  });

  // Initial M007 scroll body entrance (`+12y, op 0.12 -> rest`, 375ms JS)
  const enterY = useSharedValue(reduceMotion ? 0 : 12);
  const enterOp = useSharedValue(reduceMotion ? 1 : 0.12);
  useEffect(() => {
    if (reduceMotion) {
      enterY.value = 0;
      enterOp.value = 1;
      return;
    }
    enterY.value = 12;
    enterOp.value = 0.12;
    enterY.value = withTiming(0, { duration: V11_DURATIONS.page, easing: EASE_JS });
    enterOp.value = withTiming(1, { duration: V11_DURATIONS.page, easing: EASE_JS });
  }, [reduceMotion, enterY, enterOp]);

  const bodyEnterStyle = useAnimatedStyle(() => ({
    opacity: enterOp.value,
    transform: [{ translateY: enterY.value }],
  }));

  // Save check pop (`0.3 -> 1.25 -> 1`, 400ms JS) & flag button bump (`0.82 -> 1`, 260ms JS)
  const saveProg = useSharedValue(1);
  const flagScale = useSharedValue(1);

  useEffect(() => {
    if (prevIndexRef.current !== currentIndex) {
      const dir: 1 | -1 = currentIndex > prevIndexRef.current ? 1 : -1;
      prevIndexRef.current = currentIndex;
      setShiftState((s) => ({ dir, nonce: s.nonce + 1 }));
      bodyScrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [currentIndex]);

  // One route change for all receipts: timer, manual submit, invigilator,
  // answer sync, or a reconnect while another screen has focus.
  useEffect(() => {
    if (isTourSample || !receipt || routed.current) return;
    routed.current = true;
    // A late resume can otherwise leave the timer warning covering the receipt.
    const ui = useUiStore.getState();
    if (ui.toastMessage === FINAL_MINUTE_NOTICE) ui.clearToast();
    setNextNavIntent('tab');
    router.replace('/(student)/finished' as any);
  }, [isTourSample, receipt, router]);

  const submitExpired = useCallback(() => {
    nextRetry.current = Date.now() + 12000;
    submitExam(true).catch(() => {
      nextRetry.current = Date.now() + 12000;
    });
  }, [submitExam]);

  useEffect(() => {
    if (isTourSample || !exam || receipt || isPaused) return;
    const tick = () => {
      const left = tickSecond();
      if (left <= 60 && left > 0 && !warnedFinalMinRef.current) {
        warnedFinalMinRef.current = true;
        showToast(FINAL_MINUTE_NOTICE, V11_DURATIONS.examToastDuration);
      }
      if (left > 0) nextRetry.current = 0;
      else if (!offline && !locked && Date.now() >= nextRetry.current && !useSittingStore.getState().isSubmitting) {
        submitExpired();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [isTourSample, exam, receipt, isPaused, tickSecond, submitExpired, showToast, offline, locked]);

  useEffect(() => {
    if (isTourSample || !exam || receipt) return;
    const heartbeat = () => {
      const state = useSittingStore.getState();
      if (state.isPaused || state.accessBlocked || state.warningsCount >= state.maxWarnings || state.remainingSeconds > 0) void syncNow();
    };
    if (useSittingStore.getState().syncPending) heartbeat();
    const id = setInterval(heartbeat, 12000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') heartbeat();
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [isTourSample, exam, receipt, syncNow]);

  // Coalesce rapid edits, including changes made during an earlier save.
  useEffect(() => {
    if (isTourSample || !exam || !syncPending || receipt) return;
    const id = setTimeout(() => { void syncNow(); }, 450);
    return () => clearTimeout(id);
  }, [answers, isTourSample, exam, syncPending, receipt, syncNow]);

  useEffect(() => {
    if (isTourSample || !exam || !exam.anti_cheat_enabled) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' && !isPaused) {
        syncNow({ warning_event: 'app_backgrounded' }).catch(() => {});
      }
    });
    const onWebVis = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && !isPaused) {
        syncNow({ warning_event: 'tab_switch' }).catch(() => {});
      }
    };
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onWebVis);
    }
    return () => {
      sub.remove();
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onWebVis);
      }
    };
  }, [isTourSample, exam, isPaused, syncNow]);

  useEffect(() => {
    if (isTourSample) return;
    if (warningsCount > prevWarningsRef.current) {
      showToast(
        `Focus warning ${warningsCount} of ${maxWarnings} recorded. Stay on this exam screen.`,
        V11_DURATIONS.examToastDuration
      );
    }
    prevWarningsRef.current = warningsCount;
  }, [warningsCount, maxWarnings, isTourSample, showToast]);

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
  const activeSubjectName =
    subjectGroups.find((g) => g.indices.includes(currentIndex))?.name ?? '';

  // Center active JAMB subject pill & compute horizontal FLIP delta on subject change
  useEffect(() => {
    if (!showSubjectStrip || !activeSubjectName) return;
    const prevName = prevSubjectRef.current;
    if (prevName && prevName !== activeSubjectName) {
      const prevRect = chipLayoutsRef.current[prevName];
      const nextRect = chipLayoutsRef.current[activeSubjectName];
      if (prevRect && nextRect) {
        setFlipInfo((cur) => ({
          deltaX: prevRect.x - nextRect.x,
          nonce: cur.nonce + 1,
        }));
      }
      if (nextRect) {
        const scrollX = Math.max(0, nextRect.x - width * 0.5 + nextRect.width * 0.5);
        subjectScrollRef.current?.scrollTo({ x: scrollX, animated: !reduceMotion });
      }
    }
    prevSubjectRef.current = activeSubjectName;
  }, [showSubjectStrip, activeSubjectName, width, reduceMotion]);

  const answeredCount = useMemo(
    () =>
      isTourSample
        ? 1
        : questions.filter((q) => Boolean(answers[String(q.id)])).length,
    [isTourSample, questions, answers]
  );
  const blankCount = Math.max(0, questions.length - answeredCount);
  const flaggedCount = flagged.length;

  const saveIconAnim = useAnimatedStyle(() => {
    const p = saveProg.value;
    const sc = p >= 1 ? 1 : sampleOffsets(p, [0, 0.6, 1], [0.3, 1.25, 1]);
    return { transform: [{ scale: sc }] };
  });

  const flagAnim = useAnimatedStyle(() => ({
    transform: [{ scale: flagScale.value }],
  }));

  const handleChooseOption = (optionKey: string, optionText: string) => {
    if (isTourSample || !currentQ) return;
    // Regular exams grade by canonical option text; JAMB standardized exams grade by option letter ('A'..'E').
    const answerValue =
      currentQ.option_values?.[optionKey] ?? (exam?.is_jamb ? optionKey : optionText);
    selectAnswer(currentQ.id, answerValue);
    if (!reduceMotion) {
      saveProg.value = 0;
      saveProg.value = withTiming(1, { duration: 400, easing: EASE_JS });
    }
  };

  const handleToggleFlag = () => {
    if (isTourSample || !currentQ) return;
    toggleFlag(currentQ.id);
    if (!reduceMotion) {
      flagScale.value = 0.82;
      flagScale.value = withTiming(1, { duration: 260, easing: EASE_JS });
    }
  };

  const handleSubmit = async () => {
    if (isTourSample || isSubmitting) return;
    setSubmitError('');
    try {
      await submitExam(tickSecond() === 0);
    } catch {
      setSubmitError('Submission not confirmed. Check your connection and try again.');
    }
  };

  const handleRequestResume = async () => {
    const { synced, forceSubmitted } = await syncNow({ request_resume: true });
    if (forceSubmitted) return;
    const state = useSittingStore.getState();
    if (state.isPaused) {
      showToast(synced && state.resumeRequested
        ? 'Resume request sent to your invigilator.'
        : 'Request not confirmed. Check your connection and try again.');
    }
  };

  if (!isTourSample && exam && locked && !receipt) {
    return (
      <View style={[styles.pauseCenter, { backgroundColor: colors.paper }]}>
        <Icon name="shield" size={38} color={colors.ink} />
        <Gap size={18} />
        <Text accessibilityRole="header" style={[styles.pauseTitle, { color: colors.ink }]}>
          {accessBlocked ? 'Access restricted' : 'Warning limit reached'}
        </Text>
        <Text accessibilityLiveRegion="polite" style={[styles.pauseDesc, { color: colors.muted }]}>
          Editing is locked. Reconnect and check with your invigilator. Your school must confirm the exam status.
        </Text>
        <Gap size={18} />
        <PrimaryButton title="Check status" icon="refresh" loading={isSyncing} disabled={offline}
          onPress={() => void syncNow()} />
        <Gap size={12} />
        <SecondaryButton title="Return home" onPress={() => router.replace('/(student)/(tabs)/home')} />
      </View>
    );
  }

  // Paused View (exact V11 holdCenter screen with 14-ring M037 breatheHold + M038 860ms seal)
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
            onPress={() => {
              setNextNavIntent('tab');
              router.replace('/(student)/(tabs)/home');
            }}
          />
          <RiseView y={15} duration={460} curve="css" style={{ flex: 1 }}>
            <Text numberOfLines={1} style={[styles.pauseTopTitle, { color: colors.ink }]}>
              {activeExamName}
            </Text>
          </RiseView>
          <View style={{ width: 42 }} />
        </View>

        <Animated.View style={[styles.pauseCenter, bodyEnterStyle]}>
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
              'Your invigilator paused this exam. Your timer has stopped.'}
          </Text>
          <View style={[styles.freezeCard, { backgroundColor: colors.wash }]}>
            <Text style={[styles.freezeClock, { color: colors.ink }]}>
              {formatExamClock(clockSeconds)}
            </Text>
            <Text style={[styles.freezeLabel, { color: colors.muted }]}>Time remaining</Text>
          </View>
          {resumeRequested ? (
            <View style={styles.waitingRow}>
              <WaitingPulseDot ink={colors.ink} reduced={reduceMotion} />
              <Text style={[styles.waitingText, { color: colors.muted }]}>
                Waiting for your invigilator
              </Text>
            </View>
          ) : (
            <SecondaryButton
              disabled={offline}
              title={offline ? 'Reconnect to request' : 'Request to resume'}
              icon="play"
              onPress={handleRequestResume}
              style={{ marginTop: 22, maxWidth: 260 }}
            />
          )}
        </Animated.View>
      </View>
    );
  }

  if (!isTourSample && exam && remainingSeconds <= 0 && !receipt) {
    return (
      <View style={[styles.pauseCenter, { backgroundColor: colors.paper }]}>
        <TickingWatch seconds={0} urgent ink={colors.ink} paper={colors.paper} reduceMotion={reduceMotion} />
        <Gap size={24} />
        <Text accessibilityRole="header" style={[styles.pauseTitle, { color: colors.ink }]}>
          Time’s <Text style={styles.serifAccent}>up.</Text>
        </Text>
        <Text accessibilityLiveRegion="polite" style={[styles.pauseDesc, { color: colors.muted }]}>
          {isSubmitting
            ? 'Sending your paper. Keep this screen open until your school confirms submission.'
            : 'Submission not confirmed yet. Reconnect and keep this screen open. We’ll retry automatically.'}
        </Text>
        <View style={[styles.freezeCard, { backgroundColor: colors.wash }]}>
          <Text style={[styles.answeredLabel, { color: colors.ink }]}>
            {answeredCount} of {questions.length} answered
          </Text>
        </View>
        <Gap size={22} />
        <PrimaryButton
          pill
          loading={isSubmitting}
          disabled={offline}
          title={isSubmitting ? 'Submitting…' : offline ? 'Waiting for connection' : 'Retry submission'}
          onPress={submitExpired}
          testID="retry-timeout-btn"
          style={{ maxWidth: 280 }}
        />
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
        <Note title="Reopen from Home" text="Reconnect to verify your school account and resume an interrupted exam." />
        <Gap size={18} />
        <PrimaryButton
          title="Return home"
          onPress={() => {
            setNextNavIntent('tab');
            router.replace('/(student)/(tabs)/home');
          }}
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

  const selectedRaw = isTourSample ? 'B' : answers[String(currentQ.id)];
  const isOptionSelected = (opt: { key: string; text: string }) => {
    if (!selectedRaw) return false;
    if (isTourSample) return opt.key === 'B';
    const expectedVal = currentQ.option_values?.[opt.key] ?? (exam?.is_jamb ? opt.key : opt.text);
    return selectedRaw === expectedVal;
  };
  const isFlagged = flagged.some((id) => String(id) === String(currentQ.id));
  const figureUrl = currentQ.diagram_url || currentQ.image_url;
  const hasPassage = Boolean(currentQ.passage_text?.trim());
  const hasFigure = Boolean(figureUrl);
  const hasRef = hasPassage || hasFigure;
  const isLast = currentIndex >= questions.length - 1;
  const isUrgent = clockSeconds <= 60;
  const dockSqSize = isCompactWidth ? 44 : 50;
  const stemShiftIdx = hasRef ? 1 : 0;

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
            <GuideButton />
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

      {!isTourSample && (offline || syncError || (localSaveError && syncPending)) ? (
        <View style={[styles.connection, { backgroundColor: colors.wash, marginHorizontal: edge }]}>
          <Icon name={localSaveError ? 'alert' : 'wifi'} size={16} color={colors.ink} />
          <Text accessibilityLiveRegion="polite" testID="exam-connection"
            style={[styles.connectionText, { color: colors.ink }]}>
            {localSaveError && syncPending
              ? 'Device save failed. Keep this screen open and reconnect now.'
              : offline
              ? 'Offline. Keep answering. Time is running. Reconnect to submit.'
              : 'Waiting for your school. Keep this paper open.'}
          </Text>
        </View>
      ) : null}

      <Animated.View style={[{ flex: 1 }, bodyEnterStyle]}>
        <ScrollView
          ref={bodyScrollRef}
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

          {/* JAMB / Multi-Section Subject Tabs (student.css lines 53-58 + horizontal FLIP) */}
          {showSubjectStrip ? (
            <ScrollView
              ref={subjectScrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.subjectStrip}
            >
              {subjectGroups.map((g) => {
                const active = g.indices.includes(currentIndex);
                return (
                  <SubjectChip
                    key={g.name}
                    name={g.name}
                    answered={g.answered}
                    total={g.indices.length}
                    active={active}
                    flipDeltaX={flipInfo.deltaX}
                    flipNonce={flipInfo.nonce}
                    onLayout={(x, w) => {
                      chipLayoutsRef.current[g.name] = { x, width: w };
                    }}
                    onPress={() => {
                      if (!active) setSelectedSubject(g.name);
                    }}
                  />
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
            <Animated.View style={flagAnim}>
              <Pressable
                onPress={handleToggleFlag}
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
            </Animated.View>
          </View>

          {/* Passage / Figure Reference Box */}
          {hasRef ? (
            <ShiftItem index={0} shiftNonce={shiftState.nonce} dir={shiftState.dir}>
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

                <RiseView y={10} duration={400} curve="js" triggerKey={`${currentQ.id}:${readerTab}`}>
                  {hasFigure && (!hasPassage || readerTab === 1) && figureUrl ? (
                    <Image source={{ uri: figureUrl }} style={styles.figureThumb} resizeMode="contain" />
                  ) : (
                    <InlineMathText
                      text={currentQ.passage_text || ''}
                      style={[styles.passageText, { color: colors.ink }]}
                    />
                  )}
                </RiseView>
              </View>
            </ShiftItem>
          ) : null}

          {/* Question Stem (student.css line 63) */}
          <ShiftItem index={stemShiftIdx} shiftNonce={shiftState.nonce} dir={shiftState.dir}>
            <InlineMathText
              text={currentQ.question_text}
              style={[styles.stem, { color: colors.ink }]}
            />
          </ShiftItem>

          {/* Answer Options (initial M036 sitOption stagger, then directional ShiftItem) */}
          <View style={styles.choices}>
            {optionsList.map((opt, optIdx) => (
              <StaggerItem
                key={opt.key}
                family="sitOption"
                index={optIdx}
                disabled={shiftState.nonce > 0}
              >
                <ShiftItem
                  index={stemShiftIdx + 1 + optIdx}
                  shiftNonce={shiftState.nonce}
                  dir={shiftState.dir}
                >
                  <SitOptionTile
                    optKey={opt.key}
                    text={opt.text}
                    selected={isOptionSelected(opt)}
                    onPress={() => handleChooseOption(opt.key, opt.text)}
                  />
                </ShiftItem>
              </StaggerItem>
            ))}
          </View>

          {/* Save status (student.css line 69) */}
          <ShiftItem
            index={stemShiftIdx + 1 + optionsList.length}
            shiftNonce={shiftState.nonce}
            dir={shiftState.dir}
          >
            <View style={styles.saveLine}>
              <Animated.View style={saveIconAnim}>
                <Icon name={syncPending || syncError ? 'clock' : 'check-circle'} size={14} color={colors.muted} />
              </Animated.View>
              <Text accessibilityLiveRegion="polite" style={[styles.saveText, { color: colors.muted }]}>
                {syncPending && localSaveError
                  ? 'Not saved on device. Keep this paper open.'
                  : syncPending
                  ? `${pendingCount} answer${pendingCount === 1 ? '' : 's'} ${isSyncing ? 'syncing…' : 'waiting to sync'}`
                  : syncError ? 'Waiting for your school portal'
                  : answeredCount > 0 ? 'Answers saved' : 'Answers save automatically'}
              </Text>
            </View>
            {!isTourSample && !offline && !isSyncing && (syncError || (localSaveError && syncPending)) ? (
              <SecondaryButton compact title="Retry sync" onPress={() => void syncNow()} style={{ alignSelf: 'center', marginTop: 10 }} />
            ) : null}
          </ShiftItem>
        </ScrollView>
      </Animated.View>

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
            if (mapFilter === 2) return flagged.some((fid) => String(fid) === String(q.id));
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
                  const marked = flagged.some((fid) => String(fid) === String(q.id));
                  const isCurrent = idx === currentIndex;
                  return (
                    <Pressable
                      key={String(q.id)}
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
        scientific={
          exam?.calculator_type === 'scientific' ||
          exam?.calculator_type === 'advanced' ||
          (!exam?.is_jamb && exam?.calculator_type !== 'basic' && exam?.calculator_type !== 'simple')
        }
        onClose={() => setCalcOpen(false)}
      />

      {/* Submit Review Sheet (room.js lines 102-111 & student.css lines 84-98) */}
      <BottomSheet
        visible={submitOpen}
        title={blankCount > 0 ? 'Ready to submit?' : 'Submit this paper?'}
        onClose={() => { if (!isSubmitting) setSubmitOpen(false); }}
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
          {offline ? 'You’re offline. Keep this paper open and reconnect to submit.' : submitError || (syncPending
            ? 'Your unsynced answers will be sent with this paper. You can’t change them after submission.'
            : 'You can’t change your answers after submission.')}
        </Text>
        <PrimaryButton
          pill
          disabled={offline}
          title={isSubmitting ? 'Submitting…' : offline ? 'Waiting for connection' : submitError ? 'Retry submission' : 'Submit paper'}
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
          {syncPending
            ? 'Some answers haven’t reached your school. Stay here and sync them before leaving. Time will keep running.'
            : 'Time will keep running. Resume from My exams before time runs out.'}
        </Text>
        <PrimaryButton pill title="Keep working" onPress={() => setLeaveOpen(false)} />
        {syncPending ? (
          <SecondaryButton disabled={offline} title={offline ? 'Reconnect to sync' : isSyncing ? 'Syncing…' : 'Sync answers now'} onPress={() => void syncNow()} />
        ) : null}
        <Pressable
          onPress={() => {
            setLeaveOpen(false);
            router.replace('/(student)/(tabs)/home');
          }}
          style={styles.flatAction}
        >
          <Text style={[styles.flatActionText, { color: colors.muted }]}>
            {syncPending ? 'Leave without syncing' : 'Return home'}
          </Text>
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
          <InlineMathText
            text={currentQ.passage_text || ''}
            style={[
              styles.passageExpanded,
              {
                color: colors.ink,
                fontSize: Math.round(17 * zoomScale),
                lineHeight: Math.round(26 * zoomScale),
              },
            ]}
          />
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
    flexDirection:"row",flex: 1,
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
  connection: {
    flexDirection: 'row', alignItems: 'center', gap: 9,
    paddingVertical: 9, paddingHorizontal: 12, borderRadius: 14,
  },
  connectionText: { flex: 1, fontFamily: fonts.semibold, fontSize: 12, lineHeight: 18 },
  saveLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 18,
  },
  saveText: {
    flexShrink: 1,
    textAlign: 'center',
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
