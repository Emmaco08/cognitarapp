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
  Gap,
  Icon,
  Note,
  Panel,
  PrimaryButton,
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

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['student-result', attemptId],
    queryFn: () => fetchStudentResult(attemptId),
    enabled: attemptId.length > 0,
  });

  const released = Boolean(data?.released);
  const reviewItems = released && data?.allow_review && Array.isArray(data?.review_items) ? data.review_items : [];
  const activeReview = selectedReviewIdx !== null ? reviewItems[selectedReviewIdx] : null;

  return (
    <ScreenFrame
      header={<TopBar title="Result slip" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
    >
      <RiseView y={15} duration={450} curve="css">
        <TitleBlock
          title={data?.exam_title || 'Exam result'}
          subtitle={data?.subject || 'Submitted paper'}
        />
      </RiseView>

      <Animated.View style={cardPrintStyle}>
        <Panel style={styles.card}>
          <View style={styles.summaryHead}>
            <View>
              <Text style={[styles.small, { color: colors.muted }]}>
                {released ? 'Your score' : 'Result status'}
              </Text>
              <Text style={[styles.bigScore, { color: colors.ink }]}>
                {released && data?.percentage !== null && data?.percentage !== undefined
                  ? `${Math.round(data.percentage)}%`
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
                {data?.jamb_score ? (
                  <Tag label={`UTME ${data.jamb_score}/400`} inverted />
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

      {released && data?.subject_breakdown && data.subject_breakdown.length > 0 ? (
        <>
          <Subtitle title="Subject breakdown" />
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
        </>
      ) : null}

      {reviewItems.length > 0 ? (
        <>
          <Subtitle title="Answer review" />
          {reviewItems.map((item, idx) => (
            <StaggerItem key={item.question_id} family="scroll" index={idx}>
              <Cell
                icon={item.is_correct ? 'check-circle' : item.selected_option ? 'x-circle' : 'minus'}
                title={`Question ${idx + 1}`}
                subtitle={item.question_text}
                borderTop={idx > 0}
                onPress={() => setSelectedReviewIdx(idx)}
              />
            </StaggerItem>
          ))}
        </>
      ) : null}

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
            <Note
              title="Your answer"
              text={
                activeReview.selected_option
                  ? `${activeReview.selected_option}. ${activeReview.options[activeReview.selected_option] ?? ''}`
                  : 'No answer'
              }
            />
            {!activeReview.is_correct ? (
              <Note
                title="Correct answer"
                text={`${activeReview.correct_option}. ${activeReview.options[activeReview.correct_option] ?? ''}`}
              />
            ) : null}
            {activeReview.explanation ? (
              <Note title="Explanation" text={activeReview.explanation} />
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
  scoreVal: {
    fontFamily: fonts.bold,
    fontSize: 18,
    fontVariant: ['tabular-nums'],
  },
  reviewStem: {
    fontFamily: fonts.bold,
    fontSize: 17,
    lineHeight: 24,
    marginBottom: 8,
  },
});
