import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { useSittingStore } from '../../src/stores/sittingStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import { Icon, PrimaryButton, ScreenFrame } from '../../src/components/ui';

/** Exact V11 26-ray animated sunburst stampBox (campus.js line 128 & student.css lines 107-112) */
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
  const prog = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      prog.value = 1;
      return;
    }
    prog.value = 0;
    prog.value = withTiming(1, {
      duration: 860,
      easing: Easing.bezier(0.2, 0.85, 0.23, 1),
    });
  }, [reduceMotion, prog]);

  const sealStyle = useAnimatedStyle(() => {
    const p = prog.value;
    const scale = p < 0.65 ? 0.2 + (p / 0.65) * 0.89 : 1.09 - ((p - 0.65) / 0.35) * 0.09;
    return {
      opacity: Math.min(1, p * 2.5),
      transform: [{ scale }, { rotate: `${-48 * (1 - p)}deg` }],
    };
  });

  const rayStyle = useAnimatedStyle(() => ({
    opacity: prog.value * 0.28,
    transform: [{ scale: 0.72 + prog.value * 0.28 }],
  }));

  const rays = Array.from({ length: 26 }, (_, j) => j * (360 / 26));

  return (
    <View style={styles.stampBox}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.rayLayer, rayStyle]}>
        {rays.map((deg, j) => (
          <View
            key={j}
            style={[
              styles.rayPivot,
              { transform: [{ rotate: `${deg}deg` }] },
            ]}
          >
            <View style={[styles.rayBar, { backgroundColor: ink }]} />
          </View>
        ))}
      </Animated.View>

      <Animated.View style={[styles.stampCircle, { backgroundColor: ink }, sealStyle]}>
        {timedOut ? (
          <Icon name="hourglass" size={37} color={paper} />
        ) : (
          <Svg width={46} height={46} viewBox="0 0 48 48" fill="none">
            <Path
              d="m9 25 10 10 21-23"
              stroke={paper}
              strokeWidth={3.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        )}
      </Animated.View>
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
  const answeredCount = Object.keys(answers).length;
  const totalCount = receipt?.total_questions ?? questions.length;
  const correctCount = receipt?.score ?? 0;
  const wrongCount = Math.max(0, answeredCount - correctCount);
  const blankCount = Math.max(0, totalCount - answeredCount);

  const goResults = async () => {
    const attemptId = receipt?.attempt_id;
    await clearSitting();
    if (released && attemptId) {
      router.replace({
        pathname: '/(student)/score',
        params: { attemptId: String(attemptId) },
      } as any);
    } else {
      router.replace('/(student)/(tabs)/results');
    }
  };

  const goHome = async () => {
    await clearSitting();
    router.replace('/(student)/(tabs)/home');
  };

  const stripCount = Math.min(Math.max(totalCount, 0), 80);

  return (
    <ScreenFrame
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
        <ReceiptStamp
          timedOut={timedOut}
          ink={colors.ink}
          paper={colors.paper}
          reduceMotion={reduceMotion}
        />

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

        {/* Exact V11 .receiptCard with answerStrip & notched ticketLine */}
        <View style={[styles.card, { backgroundColor: colors.wash }]}>
          <View style={[styles.headRow, { borderBottomColor: colors.rule }]}>
            <Text style={[styles.paperName, { color: colors.ink }]}>
              {exam?.title || 'Submitted exam'}
            </Text>
            <Text style={[styles.stampTime, { color: colors.muted }]}>Today</Text>
          </View>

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
            {released && receipt?.grade ? (
              <View style={[styles.gradeStamp, { backgroundColor: colors.paper }]}>
                <Text style={[styles.gradeText, { color: colors.ink }]}>{receipt.grade}</Text>
              </View>
            ) : (
              <Icon name="clock" size={32} color={colors.muted} />
            )}
          </View>

          {released && stripCount > 0 ? (
            <>
              <View style={styles.answerStrip}>
                {Array.from({ length: stripCount }, (_, i) => {
                  const isCorrect = i < correctCount;
                  const isWrong = i >= correctCount && i < correctCount + wrongCount;
                  return (
                    <View
                      key={i}
                      style={[
                        styles.stripBar,
                        {
                          backgroundColor: isCorrect || isWrong ? colors.ink : colors.rule,
                          opacity: isWrong ? 0.37 : 1,
                        },
                      ]}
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
              Your school will release your score after review.
            </Text>
          )}

          {/* Dashed tear line with left/right semicircular notches */}
          <View style={styles.ticketRow}>
            <View style={[styles.notch, styles.notchLeft, { backgroundColor: colors.paper }]} />
            <View style={[styles.ticketLine, { borderColor: colors.muted }]} />
            <View style={[styles.notch, styles.notchRight, { backgroundColor: colors.paper }]} />
          </View>

          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: colors.muted }]}>Answered</Text>
            <Text style={[styles.metaVal, { color: colors.ink }]}>
              {answeredCount} of {totalCount}
            </Text>
          </View>
        </View>
      </View>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    paddingTop: 28,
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
