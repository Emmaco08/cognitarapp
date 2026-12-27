import { GuideButton } from '../../src/components/tour/GuideTargets';
import { TourTarget } from '../../src/components/ui/Surface';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { useSittingStore } from '../../src/stores/sittingStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import { Icon, PrimaryButton, ScreenFrame } from '../../src/components/ui';
import {
  EASE_CSS,
  SealView,
  StaggerItem,
} from '../../src/motion/v11Motion';
import { setNextNavIntent } from '../../src/motion/navigationIntent';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Exact V11 M040 `sendSpark` ray (`960ms CSS`, `150 + 15i ms`, y:7->0, h:1->19@46%->8, op:0->.93@46%->.27) */
function SparkRay({
  deg,
  index,
  ink,
  reduced,
}: {
  deg: number;
  index: number;
  ink: string;
  reduced: boolean;
}) {
  const ty = useSharedValue(reduced ? 0 : 7);
  const h = useSharedValue(reduced ? 8 : 1);
  const op = useSharedValue(reduced ? 0.27 : 0);

  useEffect(() => {
    if (reduced) {
      ty.value = 0;
      h.value = 8;
      op.value = 0.27;
      return;
    }
    const delay = 150 + index * 15;
    ty.value = 7;
    h.value = 1;
    op.value = 0;

    ty.value = withDelay(delay, withTiming(0, { duration: 960, easing: EASE_CSS }));
    h.value = withDelay(
      delay,
      withSequence(
        withTiming(19, { duration: 442, easing: EASE_CSS }),
        withTiming(8, { duration: 518, easing: EASE_CSS })
      )
    );
    op.value = withDelay(
      delay,
      withSequence(
        withTiming(0.93, { duration: 442, easing: EASE_CSS }),
        withTiming(0.27, { duration: 518, easing: EASE_CSS })
      )
    );
  }, [reduced, index, ty, h, op]);

  const barStyle = useAnimatedStyle(() => ({
    height: h.value,
    opacity: op.value,
    transform: [{ translateY: ty.value }],
  }));

  return (
    <View style={[styles.rayPivot, { transform: [{ rotate: `${deg}deg` }] }]}>
      <Animated.View style={[styles.rayBar, { backgroundColor: ink }, barStyle]} />
    </View>
  );
}

/** Exact V11 M043 `grow` strip bar (`scaleX: 0 -> 1`, `500ms CSS`, `160 + 17i ms`) */
function StripGrowBar({
  index,
  color,
  targetOpacity,
  reduced,
}: {
  index: number;
  color: string;
  targetOpacity: number;
  reduced: boolean;
}) {
  const scX = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    if (reduced) {
      scX.value = 1;
      return;
    }
    scX.value = 0;
    scX.value = withDelay(
      160 + Math.min(index, 24) * 17,
      withTiming(1, { duration: 500, easing: EASE_CSS })
    );
  }, [reduced, index, scX]);

  const barAnim = useAnimatedStyle(() => ({
    transform: [{ scaleX: scX.value }],
  }));

  return (
    <Animated.View
      style={[
        styles.stripBar,
        { backgroundColor: color, opacity: targetOpacity },
        barAnim,
      ]}
    />
  );
}

/** Exact V11 26-ray sunburst stampBox + M038 860ms SealView + M041 580ms @ 370ms checkIn stroke */
function ReceiptStamp({
  timedOut,
  ink,
  paper,
  reduceMotion,
}: {
  timedOut: boolean;
  ink: string;
  paper: string;
  reduceMotion: boolean;
}) {
  const checkOffset = useSharedValue(reduceMotion ? 0 : 54);

  useEffect(() => {
    if (reduceMotion) {
      checkOffset.value = 0;
      return;
    }
    checkOffset.value = 54;
    checkOffset.value = withDelay(
      370,
      withTiming(0, { duration: 580, easing: EASE_CSS })
    );
  }, [reduceMotion, checkOffset]);

  const checkProps = useAnimatedProps(() => ({
    strokeDashoffset: checkOffset.value,
  }));

  const rays = Array.from({ length: 26 }, (_, j) => j * (360 / 26));

  return (
    <View style={styles.stampBox}>
      <View style={[StyleSheet.absoluteFill, styles.rayLayer]}>
        {rays.map((deg, j) => (
          <SparkRay key={j} deg={deg} index={j} ink={ink} reduced={reduceMotion} />
        ))}
      </View>

      <SealView variant="seal" duration={860}>
        <View style={[styles.stampCircle, { backgroundColor: ink }]}>
          {timedOut ? (
            <Icon name="hourglass" size={37} color={paper} />
          ) : (
            <Svg width={46} height={46} viewBox="0 0 48 48" fill="none">
              <AnimatedPath
                d="m9 25 10 10 21-23"
                stroke={paper}
                strokeWidth={3.6}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="54"
                animatedProps={checkProps}
              />
            </Svg>
          )}
        </View>
      </SealView>
    </View>
  );
}

export default function ExamFinishedScreen() {
  const router = useRouter();
  const { colors, reduceMotion } = useTheme();
  const receipt = useSittingStore((s) => s.receipt);
  const exam = useSittingStore((s) => s.exam);
  const answers = useSittingStore((s) => s.answers);
  const questions = useSittingStore((s) => s.questions);
  const clearSitting = useSittingStore((s) => s.clearSitting);

  const timedOut = Boolean(receipt?.timed_out);
  const forced = receipt?.status === 'force_submitted';
  const released = Boolean(receipt?.released);
  // A JAMB score is scaled (usually /400), not the number of correct answers.
  const scaled = Boolean(exam?.is_jamb || exam?.is_standardized);
  const answeredCount = questions.filter((q) => Boolean(answers[String(q.id)])).length;
  const totalCount = questions.length;
  const correctCount = receipt?.score ?? 0;
  const wrongCount = Math.max(0, answeredCount - correctCount);
  const blankCount = Math.max(0, totalCount - answeredCount);

  // M042 `printReceipt`: perspective(600) rotateX(-14deg) y:28 op:0 -> rest, 770ms CSS @ 110ms
  const printProg = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (reduceMotion) {
      printProg.value = 1;
      return;
    }
    printProg.value = 0;
    printProg.value = withDelay(
      110,
      withTiming(1, { duration: 770, easing: EASE_CSS })
    );
  }, [reduceMotion, printProg]);

  const cardPrintStyle = useAnimatedStyle(() => {
    const p = printProg.value;
    return {
      opacity: p,
      transform: [
        { perspective: 600 },
        { rotateX: `${(1 - p) * -14}deg` },
        { translateY: (1 - p) * 28 },
      ],
    };
  });

  const goResults = async () => {
    const attemptId = receipt?.attempt_id;
    await clearSitting();
    if (released && attemptId) {
      setNextNavIntent('push');
      router.replace({
        pathname: '/(student)/score',
        params: { attemptId: String(attemptId) },
      } as any);
    } else {
      setNextNavIntent('tab');
      router.replace('/(student)/(tabs)/results');
    }
  };

  const goHome = async () => {
    await clearSitting();
    setNextNavIntent('tab');
    router.replace('/(student)/(tabs)/home');
  };

  if (!receipt?.ok) {
    return (
      <ScreenFrame>
        <View style={styles.center}>
          <Text style={[styles.sub, { color: colors.muted }]}>
            No submission receipt is available. Check My results for a confirmed paper.
          </Text>
          <PrimaryButton
            title={exam ? 'Return to paper' : 'My results'}
            onPress={() => router.replace(exam ? '/(student)/sit' : '/(student)/(tabs)/results')}
          />
        </View>
      </ScreenFrame>
    );
  }
  const stripCount = Math.min(totalCount, 80);

  return (
    <ScreenFrame
      header={<View style={{alignItems:"flex-end",paddingHorizontal:15}}><GuideButton /></View>}
      footer={
        <View style={{ flex: 1 }}>
          <PrimaryButton
            pill
            title={released ? 'View result' : 'My results'}
            onPress={goResults}
          />
          <Pressable onPress={goHome} style={styles.flatHomeBtn}>
            <Text style={[styles.flatHomeText, { color: colors.muted }]}>Back home</Text>
          </Pressable>
        </View>
      }
    >
      <View style={styles.center}>
        <StaggerItem family="student" index={0}>
          <ReceiptStamp
            timedOut={timedOut}
            ink={colors.ink}
            paper={colors.paper}
            reduceMotion={reduceMotion}
          />
        </StaggerItem>

        <TourTarget id="student.finished.status" style={{alignItems:"center",width:"100%"}}>
        <Text style={[styles.title, { color: colors.ink }]}>
          {forced ? 'Exam ' : timedOut ? 'Time’s ' : 'Paper '}
          <Text style={styles.accent}>
            {forced ? 'ended.' : timedOut ? 'up.' : 'submitted.'}
          </Text>
        </Text>
        <Text style={[styles.sub, { color: colors.muted }]}>
          {forced
            ? 'Your invigilator submitted this paper.'
            : timedOut
            ? 'Your answers were submitted automatically.'
            : 'Your answers have been saved.'}
        </Text>

        </TourTarget>
        {/* Exact V11 .receiptCard with M042 printReceipt, M043 answerStrip grow & notched ticketLine */}
        <Animated.View style={[styles.card, { backgroundColor: colors.wash }, cardPrintStyle]}>
          <StaggerItem family="student" index={1}>
            <View style={[styles.headRow, { borderBottomColor: colors.rule }]}>
              <Text style={[styles.paperName, { color: colors.ink }]}>
                {exam?.title || 'Submitted exam'}
              </Text>
              <Text style={[styles.stampTime, { color: colors.muted }]}>Received</Text>
            </View>
          </StaggerItem>

          <StaggerItem family="student" index={2}>
            <View style={styles.summaryMark}>
              <View>
                <Text style={[styles.small, { color: colors.muted }]}>
                  {released ? 'Your score' : 'Result status'}
                </Text>
                <Text style={[styles.bigScore, { color: colors.ink }]}>
                  {released && receipt?.percentage !== null && receipt?.percentage !== undefined
                    ? `${Math.round(receipt.percentage)}%`
                    : 'Pending'}
                </Text>
              </View>
              {released && !scaled && receipt?.grade ? (
                <View style={[styles.gradeStamp, { backgroundColor: colors.paper }]}>
                  <Text style={[styles.gradeText, { color: colors.ink }]}>{receipt.grade}</Text>
                </View>
              ) : (
                <Icon name={released ? 'check-circle' : 'clock'} size={32} color={colors.muted} />
              )}
            </View>
          </StaggerItem>

          {released && !scaled && receipt.score != null && stripCount > 0 ? (
            <>
              <View style={styles.answerStrip}>
                {Array.from({ length: stripCount }, (_, i) => {
                  const position = i * totalCount / stripCount;
                  const isCorrect = position < correctCount;
                  const isWrong = position >= correctCount && position < correctCount + wrongCount;
                  return (
                    <StripGrowBar
                      key={i}
                      index={i}
                      color={isCorrect || isWrong ? colors.ink : colors.rule}
                      targetOpacity={isWrong ? 0.37 : 1}
                      reduced={reduceMotion}
                    />
                  );
                })}
              </View>
              <View style={styles.breakdown}>
                <Text style={[styles.breakText, { color: colors.muted }]}>
                  {correctCount} correct
                </Text>
                <Text style={[styles.breakText, { color: colors.muted }]}>
                  {wrongCount} wrong
                </Text>
                <Text style={[styles.breakText, { color: colors.muted }]}>
                  {blankCount} blank
                </Text>
              </View>
            </>
          ) : (
            <Text style={[styles.pendingNote, { color: colors.muted }]}>
              {released ? 'Open your result for details.' : 'Your school hasn’t released this score yet.'}
            </Text>
          )}

          {/* Dashed tear line with left/right semicircular notches */}
          <View style={styles.ticketRow}>
            <View style={[styles.notch, styles.notchLeft, { backgroundColor: colors.paper }]} />
            <View style={[styles.ticketLine, { borderColor: colors.muted }]} />
            <View style={[styles.notch, styles.notchRight, { backgroundColor: colors.paper }]} />
          </View>

          <StaggerItem family="student" index={3}>
            <View style={styles.row}>
              <Text style={[styles.rowLabel, { color: colors.muted }]}>
                {totalCount > 0 ? 'Answered' : 'Status'}
              </Text>
              <Text style={[styles.metaVal, { color: colors.ink }]}>
                {totalCount > 0 ? `${answeredCount} of ${totalCount}` : 'Submitted'}
              </Text>
            </View>
          </StaggerItem>
        </Animated.View>
      </View>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    paddingTop: 6,
  },
  stampBox: {
    width: 130,
    height: 130,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 21,
    position: 'relative',
  },
  rayLayer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  rayPivot: {
    position: 'absolute',
    width: 2,
    height: 122,
    alignItems: 'center',
  },
  rayBar: {
    width: 2,
    height: 10,
    borderRadius: 3,
  },
  stampCircle: {
    width: 83,
    height: 83,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 38,
    letterSpacing: -2.2,
  },
  accent: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontWeight: '400',
    fontSize: 42,
  },
  sub: {
    fontFamily: fonts.medium,
    fontSize: 14,
    marginTop: 8,
    textAlign: 'center',
  },
  card: {
    width: '100%',
    borderRadius: 25,
    padding: 21,
    marginTop: 28,
    overflow: 'hidden',
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 15,
    marginBottom: 17,
    borderBottomWidth: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  paperName: {
    fontFamily: fonts.bold,
    fontSize: 17,
    flex: 1,
  },
  stampTime: {
    fontFamily: fonts.monoRegular,
    fontSize: 12,
  },
  summaryMark: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  small: {
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  bigScore: {
    fontFamily: fonts.bold,
    fontSize: 37,
    lineHeight: 45,
    letterSpacing: -2.0,
    marginTop: 3,
    fontVariant: ['tabular-nums'],
  },
  gradeStamp: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradeText: {
    fontFamily: fonts.bold,
    fontSize: 21,
    letterSpacing: -0.9,
  },
  answerStrip: {
    flexDirection: 'row',
    gap: 3,
    marginTop: 15,
    marginBottom: 9,
  },
  stripBar: {
    flex: 1,
    height: 7,
    borderRadius: 15,
  },
  breakdown: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  breakText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  pendingNote: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 7,
  },
  ticketRow: {
    position: 'relative',
    marginHorizontal: -21,
    marginVertical: 19,
    justifyContent: 'center',
  },
  ticketLine: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    opacity: 0.45,
  },
  notch: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    top: -10,
  },
  notchLeft: {
    left: -10,
  },
  notchRight: {
    right: -10,
  },
  rowLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  metaVal: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  flatHomeBtn: {
    minHeight: 45,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 7,
  },
  flatHomeText: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
});
