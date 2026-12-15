import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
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

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['exam-detail', examId],
    queryFn: () => fetchExamDetail(examId),
    enabled: examId > 0,
  });

  const questions = data?.questions ?? [];

  return (
    <ScreenFrame
      header={<TopBar title="Paper preview" />}
      refreshing={isFetching}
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
          <StaggerItem key={q.id} family="scroll" index={idx} triggerKey={showKey}>
            <Panel bordered style={styles.qCard}>
              <View style={styles.qHead}>
                <Text style={[styles.qNum, { color: colors.muted }]}>QUESTION {idx + 1}</Text>
                {showKey === 1 && q.correct_option ? <Tag label={`Key ${q.correct_option}`} inverted /> : null}
              </View>
              <InlineMathText text={q.question_text} style={[styles.stem, { color: colors.ink }]} />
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
  stem: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 23,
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
});
