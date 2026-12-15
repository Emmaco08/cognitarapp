import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSittingStore } from '../../src/stores/sittingStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import { Gap, Icon, Panel, PrimaryButton, ScreenFrame, SecondaryButton } from '../../src/components/ui';

export default function ExamFinishedScreen() {
  const router = useRouter();
  const { colors } = useTheme();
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

  const goResults = async () => {
    const attemptId = receipt?.attempt_id;
    await clearSitting();
    if (released && attemptId) {
      router.replace({ pathname: '/(student)/score', params: { attemptId: String(attemptId) } } as any);
    } else {
      router.replace('/(student)/(tabs)/results');
    }
  };

  const goHome = async () => {
    await clearSitting();
    router.replace('/(student)/(tabs)/home');
  };

  return (
    <ScreenFrame
      footer={
        <View style={{ flex: 1, gap: 8 }}>
          <PrimaryButton
            title={released ? 'View result' : 'My results'}
            onPress={goResults}
          />
          <SecondaryButton title="Back home" onPress={goHome} />
        </View>
      }
    >
      <View style={styles.center}>
        <View style={[styles.stamp, { backgroundColor: colors.ink }]}>
          <Icon name={timedOut ? 'hourglass' : 'check'} size={36} color={colors.paper} strokeWidth={2.4} />
        </View>

        <Text style={[styles.title, { color: colors.ink }]}>
          {forced ? 'Exam ' : timedOut ? "Time's " : 'Paper '}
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

        <Panel style={styles.card}>
          <View style={styles.row}>
            <Text style={[styles.paperName, { color: colors.ink }]}>
              {exam?.title || 'Submitted exam'}
            </Text>
            <Text style={[styles.stampTime, { color: colors.muted }]}>Today</Text>
          </View>

          <View style={[styles.summaryMark, { borderBottomColor: colors.rule }]}>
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
              <View style={[styles.gradeStamp, { backgroundColor: colors.ink }]}>
                <Text style={[styles.gradeText, { color: colors.paper }]}>{receipt.grade}</Text>
              </View>
            ) : (
              <Icon name="clock" size={28} color={colors.muted} />
            )}
          </View>

          {!released ? (
            <Text style={[styles.pendingNote, { color: colors.muted }]}>
              Your school will release your score after review.
            </Text>
          ) : null}

          <Gap size={10} />
          <View style={styles.row}>
            <Text style={[styles.small, { color: colors.muted }]}>Answered</Text>
            <Text style={[styles.metaVal, { color: colors.ink }]}>
              {answeredCount} of {totalCount}
            </Text>
          </View>
        </Panel>
      </View>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    paddingTop: 36,
  },
  stamp: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 34,
    letterSpacing: -1.5,
  },
  accent: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontWeight: '400',
  },
  sub: {
    fontFamily: fonts.medium,
    fontSize: 14.5,
    marginTop: 8,
    marginBottom: 24,
    textAlign: 'center',
  },
  card: {
    width: '100%',
    borderRadius: 24,
    padding: 20,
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
    paddingVertical: 16,
    borderBottomWidth: 1,
    marginTop: 6,
  },
  small: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
  },
  bigScore: {
    fontFamily: fonts.bold,
    fontSize: 34,
    letterSpacing: -1.4,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  gradeStamp: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradeText: {
    fontFamily: fonts.bold,
    fontSize: 20,
  },
  pendingNote: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 10,
  },
  metaVal: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
});
