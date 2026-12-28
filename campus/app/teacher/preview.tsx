import { PaperLoadState } from '../../src/components/staff/PaperLoadState';
import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchExamDetail } from '../../src/api';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  Icon,
  Note,
  Panel,
  ScreenFrame,
  SegmentedTabs,
  Tag,
  TitleBlock,
  TopBar,
} from '../../src/components/ui';
import { InlineMathText } from '../../src/components/exam/InlineMathText';
import { RiseView, SealView, StaggerItem } from '../../src/motion/v11Motion';

export default function TeacherPreviewScreen() {
  const params = useLocalSearchParams<{ examId?: string }>();
  const examId = Number(params.examId || 0);
  const { colors } = useTheme();
  const [showKey, setShowKey] = useState(1);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['exam-detail', examId],
    queryFn: () => fetchExamDetail(examId),
    enabled: examId > 0,
  });

  const questions = data?.questions ?? [];

  if (!data) {
    return <PaperLoadState title="Paper preview" loading={isLoading} retry={examId > 0 ? () => void refetch() : undefined} />;
  }

  return (
    <ScreenFrame
      header={<TopBar title="Paper preview" />}
      refreshing={isFetching && !isLoading}
      onRefresh={() => refetch()}
    >
      <RiseView y={15} duration={450} curve="css">
        <TitleBlock
          title={data?.exam?.title || 'Preview'}
          subtitle={`${questions.length} question${questions.length === 1 ? '' : 's'} · ${data?.exam?.duration_minutes ?? 30} min`}
        />
      </RiseView>

      <SegmentedTabs
        options={['Student view', 'Answer key']}
        selectedIndex={showKey}
        onChange={setShowKey}
        style={{ marginBottom: 16 }}
      />

      {questions.length === 0 ? (
        <Note text="Add questions to preview this paper." />
      ) : (
        questions.map((q, idx) => (
          <StaggerItem key={q.id} family="scroll" index={Math.min(idx, 10)} triggerKey={showKey}>
            <Panel bordered style={styles.qCard}>
              <View style={styles.qHead}>
                <Text style={[styles.qNum, { color: colors.muted }]}>QUESTION {idx + 1}</Text>
                {showKey === 1 && q.correct_option ? <Tag label={`Key ${q.correct_option}`} inverted /> : null}
              </View>

              {q.passage_text ? (
                <View style={[styles.passageBox, { backgroundColor: colors.wash, borderColor: colors.rule }]}>
                  <Text style={[styles.subLabel, { color: colors.muted }]}>PASSAGE</Text>
                  <InlineMathText text={q.passage_text} style={[styles.passageText, { color: colors.ink }]} />
                </View>
              ) : null}

              <InlineMathText text={q.question_text} style={[styles.stem, { color: colors.ink }]} />

              {q.image_url ? (
                <View style={[styles.imgWrap, { backgroundColor: colors.wash }]}>
                  <Image source={{ uri: q.image_url }} style={styles.img} resizeMode="contain" />
                </View>
              ) : null}

              {(['A', 'B', 'C', 'D'] as const).map((letter) => {
                const text = (q as any)[`option_${letter.toLowerCase()}`];
                if (!text) return null;
                const isCorrect = showKey === 1 && q.correct_option === letter;
                return (
                  <View
                    key={letter}
                    style={[
                      styles.optRow,
                      {
                        backgroundColor: isCorrect ? colors.ink : colors.wash,
                      },
                    ]}
                  >
                    <Text style={[styles.optLetter, { color: isCorrect ? colors.paper : colors.ink }]}>
                      {letter}
                    </Text>
                    <InlineMathText
                      text={text}
                      style={[styles.optText, { color: isCorrect ? colors.paper : colors.ink }]}
                    />
                    {isCorrect ? (
                      <SealView duration={380} triggerKey={`${q.id}:${showKey}`}>
                        <Icon name="check" size={16} color={colors.paper} />
                      </SealView>
                    ) : null}
                  </View>
                );
              })}

              {showKey === 1 && q.explanation ? (
                <View style={[styles.explainBox, { borderColor: colors.rule }]}>
                  <Text style={[styles.subLabel, { color: colors.muted }]}>EXPLANATION</Text>
                  <InlineMathText text={q.explanation} style={[styles.explainText, { color: colors.muted }]} />
                </View>
              ) : null}
            </Panel>
          </StaggerItem>
        ))
      )}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  qCard: {
    marginBottom: 14,
    gap: 8,
  },
  qHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  qNum: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
    letterSpacing: 1,
  },
  subLabel: {
    fontFamily: fonts.monoMedium,
    fontSize: 10,
    letterSpacing: 0.9,
    marginBottom: 4,
  },
  passageBox: {
    borderRadius: 13,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 11,
  },
  passageText: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    lineHeight: 20,
  },
  stem: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 23,
  },
  imgWrap: {
    borderRadius: 13,
    padding: 8,
  },
  img: {
    width: '100%',
    height: 160,
  },
  optRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 13,
  },
  optLetter: {
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  optText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  explainBox: {
    marginTop: 4,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  explainText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 19,
  },
});
