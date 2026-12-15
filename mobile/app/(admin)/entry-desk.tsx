import React, { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchCommonEntrance, mutateCommonEntrance } from '../../src/api';
import { useUiStore } from '../../src/stores/uiStore';
import {
  Cell,
  CircleButton,
  Note,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  Subtitle,
  Tag,
  TitleBlock,
  TopBar,
} from '../../src/components/ui';
import { RiseView, StaggerItem } from '../../src/motion/v11Motion';
import { setNextNavIntent } from '../../src/motion/navigationIntent';

export default function AdminEntryDeskScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ examId?: string; title?: string }>();
  const examId = Number(params.examId || 0);
  const showToast = useUiStore((s) => s.showToast);
  const [busy, setBusy] = useState(false);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['admin-ce-detail', examId],
    queryFn: () => fetchCommonEntrance({ exam_id: examId }),
    enabled: examId > 0,
  });

  const exam = data?.exams?.find((e) => e.id === examId) ?? data?.exams?.[0];
  const questions: any[] = Array.isArray((data as any)?.questions) ? (data as any).questions : [];
  const isLive = Boolean(exam?.is_active);

  const toggleLive = async () => {
    if (!exam) return;
    setBusy(true);
    try {
      await mutateCommonEntrance({
        action: 'toggle_exam',
        exam_id: exam.id,
        is_active: !isLive,
      });
      showToast(isLive ? 'Entrance exam stopped' : 'Entrance exam is now live');
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to toggle entrance exam.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title={exam?.title || params.title || 'Entrance desk'} />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
      footer={
        <View style={{ flex: 1, flexDirection: 'row', gap: 10 }}>
          {!isLive ? (
            <SecondaryButton
              title="Add question"
              icon="plus"
              onPress={() => {
                setNextNavIntent('push');
                router.push({ pathname: '/(admin)/ce-compose', params: { examId: String(examId) } } as any);
              }}
              style={{ flex: 1 }}
            />
          ) : null}
          <PrimaryButton
            title={isLive ? 'Stop exam' : 'Start exam'}
            icon={isLive ? 'stop' : 'play'}
            loading={busy}
            onPress={toggleLive}
            style={{ flex: 1 }}
          />
        </View>
      }
    >
      <RiseView>
        <TitleBlock
          title={exam?.title || 'Common Entrance'}
          subtitle={`${exam?.duration_minutes ?? 60} min · Cutoff ${exam?.cutoff_score ?? 50}%`}
        />
      </RiseView>
      <Tag label={isLive ? 'Live' : 'Draft'} inverted={isLive} />

      <Subtitle title={`Entrance questions (${questions.length})`} />
      {questions.length === 0 ? (
        <Note text="Add Common Entrance questions directly from here." />
      ) : (
        questions.map((q, idx) => (
          <StaggerItem key={q.id} family="scroll" index={idx}>
            <Cell
              icon="doc"
              title={`Q${idx + 1}. ${q.question_text}`}
              subtitle={`Key: ${q.correct_option || 'A'}`}
              borderTop={idx > 0}
              right={
                !isLive ? (
                  <CircleButton
                    icon="trash"
                    size={34}
                    iconSize={16}
                    transparent
                    accessibilityLabel="Delete entrance question"
                    onPress={async () => {
                      await mutateCommonEntrance({ action: 'delete_question', question_id: q.id }).catch(() => {});
                      refetch();
                      showToast('Question removed');
                    }}
                  />
                ) : undefined
              }
            />
          </StaggerItem>
        ))
      )}
    </ScreenFrame>
  );
}
