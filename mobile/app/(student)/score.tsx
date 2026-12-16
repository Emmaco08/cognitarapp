import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchStudentResult } from '../../src/api';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  BottomSheet,
  Cell,
  Deck,
  Gap,
  GlassDetailSkeleton,
  Icon,
  Note,
  Panel,
  PrimaryButton,
  ProgressBar,
  ScreenFrame,
  Subtitle,
  Tag,
  TitleBlock,
  TopBar,
} from '../../src/components/ui';
import { InlineMathText } from '../../src/components/exam/InlineMathText';
import { EASE_CSS, RiseView, StaggerItem } from '../../src/motion/v11Motion';

export default function StudentScoreSlipScreen() {
  const params = useLocalSearchParams<{ attemptId?: string }>();
  const attemptId = String(params.attemptId || '').trim();
  const { colors, reduceMotion } = useTheme();
  const [selectedReviewIdx, setSelectedReviewIdx] = useState<number | null>(null);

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

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['student-result', attemptId],
    queryFn: () => fetchStudentResult(attemptId),
    enabled: attemptId.length > 0,
  });

  const released = Boolean(data?.released);
  const isJamb = Boolean(data?.is_jamb || data?.jamb_score || data?.jamb_result);
  // JAMB corrections are strictly staff-only; regular exams honor school allow_review setting
  const reviewItems =
    released && !isJamb && data?.allow_review && Array.isArray(data?.review_items)
      ? data.review_items
      : [];
  const activeReview = selectedReviewIdx !== null ? reviewItems[selectedReviewIdx] : null;

  const jambResult = data?.jamb_result;
  const jambSubjects = Array.isArray(jambResult?.subjects)
    ? jambResult.subjects
    : isJamb && Array.isArray(data?.subject_breakdown)
    ? data.subject_breakdown.map((sb) => ({
        subject: sb.subject,
        raw_correct: sb.score,
        raw_total: sb.total,
        scaled_score: sb.jamb_scaled ?? (sb.total > 0 ? Math.round((sb.score / sb.total) * 100) : 0),
      }))
    : [];
  const jambTotalScore =
    jambResult?.total_score ??
    data?.jamb_score ??
    (jambSubjects.length > 0
      ? jambSubjects.reduce((acc, s) => acc + Number(s.scaled_score ?? 0), 0)
      : null);
  const jambMaxScore = jambResult?.max_score ?? (jambSubjects.length > 0 ? jambSubjects.length * 100 : 400);

  return (
    <ScreenFrame
      header={<TopBar title="Result slip" />}
      refreshing={isFetching && !isLoading}
      onRefresh={() => refetch()}
    >
      <RiseView y={15} duration={450} curve="css">
        <TitleBlock
          title={data?.exam_title || 'Exam result'}
          subtitle={data?.subject || 'Submitted paper'}
        />
      </RiseView>

      {isLoading && !data ? (
        <GlassDetailSkeleton />
      ) : (
        <>
          <Animated.View style={cardPrintStyle}>
            <Panel style={styles.card}>
              <View style={styles.summaryHead}>
                <View>
                  <Text style={[styles.small, { color: colors.muted }]}>
                    {released ? (isJamb && jambTotalScore != null ? 'UTME aggregate' : 'Your score') : 'Result status'}
                  </Text>
                  <Text style={[styles.bigScore, { color: colors.ink }]}>
                    {released
                      ? isJamb && jambTotalScore != null
                        ? `${Math.round(jambTotalScore)}/${jambMaxScore}`
                        : data?.percentage !== null && data?.percentage !== undefined
                        ? `${Math.round(data.percentage)}%`
                        : 'Pending'
                      : 'Pending'}
                  </Text>
                </View>
                {released && data?.grade ? (
                  <View style={[styles.gradeStamp, { backgroundColor: colors.ink }]}>
                    <Text style={[styles.gradeText, { color: colors.paper }]}>{data.grade}</Text>
                  </View>
                ) : (
                  <Icon name="clock" size={30} color={colors.muted} />
                )}
              </View>

              {released ? (
                <>
                  <View style={styles.breakdownRow}>
                    <Text style={[styles.metaItem, { color: colors.ink }]}>
                      {data?.score ?? 0} of {data?.total_questions ?? 0} correct
                    </Text>
                    {isJamb && data?.percentage != null ? (
                      <Tag label={`${Math.round(data.percentage)}%`} inverted />
                    ) : data?.jamb_score ? (
                      <Tag label={`UTME ${data.jamb_score}/${jambMaxScore}`} inverted />
                    ) : null}
                  </View>
                  {data?.remark ? <Text style={[styles.remark, { color: colors.muted }]}>{data.remark}</Text> : null}
                </>
              ) : (
                <Text style={[styles.remark, { color: colors.muted }]}>
                  Your school will release your score after review. Answer keys are never shown before release.
                </Text>
              )}
            </Panel>
          </Animated.View>

          {/* JAMB 400-pt Subject Breakdown Card */}
          {released && isJamb && jambSubjects.length > 0 ? (
            <>
              <Subtitle title="JAMB subject breakdown" />
              <Panel bordered style={styles.jambCard}>
                {jambSubjects.map((sb, idx) => {
                  const scaled = Number(sb.scaled_score ?? 0);
                  return (
                    <StaggerItem key={sb.subject || idx} family="scroll" index={idx}>
                      <View
                        style={[
                          styles.jambRow,
                          idx > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.rule } : null,
                        ]}
                      >
                        <View style={styles.jambRowTop}>
                          <Text style={[styles.jambSubName, { color: colors.ink }]}>{sb.subject}</Text>
                          <Text style={[styles.scoreVal, { color: colors.ink }]}>{scaled}/100</Text>
                        </View>
                        <Text style={[styles.jambRawMeta, { color: colors.muted }]}>
                          {sb.raw_correct ?? 0} of {sb.raw_total ?? 0} correct
                        </Text>
                        <ProgressBar percent={scaled} height={4} style={{ marginTop: 8 }} />
                      </View>
                    </StaggerItem>
                  );
                })}
              </Panel>
            </>
          ) : released && data?.subject_breakdown && data.subject_breakdown.length > 0 ? (
            <>
              <Subtitle title="Subject breakdown" />
              <Deck>
                {data.subject_breakdown.map((sb, idx) => (
                  <StaggerItem key={sb.subject} family="scroll" index={idx}>
                    <Cell
                      icon="book"
                      title={sb.subject}
                      subtitle={`${sb.score} of ${sb.total} correct`}
                      right={
                        <Text style={[styles.scoreVal, { color: colors.ink }]}>
                          {sb.total > 0 ? `${Math.round((sb.score / sb.total) * 100)}%` : '0%'}
                        </Text>
                      }
                      borderTop={idx > 0}
                    />
                  </StaggerItem>
                ))}
              </Deck>
            </>
          ) : null}

          {reviewItems.length > 0 ? (
            <>
              <Subtitle title="Answer review" />
              <Deck>
                {reviewItems.map((item, idx) => (
                  <StaggerItem key={item.question_id} family="scroll" index={Math.min(idx, 10)}>
                    <Cell
                      icon={item.is_correct ? 'check-circle' : item.selected_option ? 'x-circle' : 'minus'}
                      title={`Question ${idx + 1}`}
                      subtitle={item.question_text}
                      right={<Tag label={item.is_correct ? 'Correct' : 'Missed'} filled={!item.is_correct} />}
                      borderTop={idx > 0}
                      onPress={() => setSelectedReviewIdx(idx)}
                    />
                  </StaggerItem>
                ))}
              </Deck>
            </>
          ) : null}
        </>
      )}

      <BottomSheet
        visible={Boolean(activeReview)}
        title={selectedReviewIdx !== null ? `Question ${selectedReviewIdx + 1}` : 'Review'}
        onClose={() => setSelectedReviewIdx(null)}
      >
        {activeReview ? (
          <>
            <InlineMathText
              text={activeReview.question_text}
              style={[styles.reviewStem, { color: colors.ink }]}
            />
            <Panel style={styles.reviewBox}>
              <Text style={[styles.reviewLabel, { color: colors.muted }]}>YOUR ANSWER</Text>
              <InlineMathText
                text={
                  activeReview.selected_option
                    ? `${activeReview.selected_option}. ${activeReview.options[activeReview.selected_option] ?? ''}`
                    : 'No answer'
                }
                style={[styles.reviewVal, { color: colors.ink }]}
              />
            </Panel>
            {!activeReview.is_correct ? (
              <Panel style={styles.reviewBox}>
                <Text style={[styles.reviewLabel, { color: colors.muted }]}>CORRECT ANSWER</Text>
                <InlineMathText
                  text={`${activeReview.correct_option}. ${activeReview.options[activeReview.correct_option] ?? ''}`}
                  style={[styles.reviewVal, { color: colors.ink }]}
                />
              </Panel>
            ) : null}
            {activeReview.explanation ? (
              <Panel style={styles.reviewBox}>
                <Text style={[styles.reviewLabel, { color: colors.muted }]}>EXPLANATION</Text>
                <InlineMathText
                  text={activeReview.explanation}
                  style={[styles.reviewExplain, { color: colors.muted }]}
                />
              </Panel>
            ) : null}
            <Gap size={8} />
            <PrimaryButton title="Done" icon="check" onPress={() => setSelectedReviewIdx(null)} />
          </>
        ) : null}
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    padding: 20,
  },
  summaryHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  small: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
  },
  bigScore: {
    fontFamily: fonts.bold,
    fontSize: 38,
    letterSpacing: -1.6,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  gradeStamp: {
    width: 52,
    height: 52,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradeText: {
    fontFamily: fonts.bold,
    fontSize: 22,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
  },
  metaItem: {
    fontFamily: fonts.semibold,
    fontSize: 14,
  },
  remark: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    lineHeight: 21,
    marginTop: 10,
  },
  jambCard: {
    borderRadius: 22,
    paddingVertical: 4,
    paddingHorizontal: 16,
  },
  jambRow: {
    paddingVertical: 14,
  },
  jambRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  jambSubName: {
    fontFamily: fonts.bold,
    fontSize: 15,
    flex: 1,
  },
  jambRawMeta: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 3,
  },
  scoreVal: {
    fontFamily: fonts.bold,
    fontSize: 18,
    fontVariant: ['tabular-nums'],
  },
  reviewStem: {
    fontFamily: fonts.bold,
    fontSize: 17,
    lineHeight: 24,
    marginBottom: 10,
  },
  reviewBox: {
    marginBottom: 10,
    padding: 13,
    borderRadius: 16,
  },
  reviewLabel: {
    fontFamily: fonts.monoMedium,
    fontSize: 10,
    letterSpacing: 0.9,
    marginBottom: 4,
  },
  reviewVal: {
    fontFamily: fonts.semibold,
    fontSize: 14.5,
    lineHeight: 21,
  },
  reviewExplain: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    lineHeight: 20,
  },
});
