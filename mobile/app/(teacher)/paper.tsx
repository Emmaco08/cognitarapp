import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { deleteExamQuestion, fetchExamDetail, updateExam } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  BottomSheet,
  Cell,
  CircleButton,
  Gap,
  Note,
  Panel,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  Subtitle,
  Tag,
  TopBar,
  TourTarget,
} from '../../src/components/ui';

export default function TeacherPaperDeskScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ examId?: string; tourSample?: string }>();
  const isTourSample = params.tourSample === '1';
  const examId = Number(params.examId || 0);
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);

  const [toggling, setToggling] = useState(false);
  const [confirmStartOpen, setConfirmStartOpen] = useState(false);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['exam-detail', examId],
    queryFn: () => fetchExamDetail(examId),
    enabled: !isTourSample && examId > 0,
  });

  const exam = isTourSample
    ? {
        id: -1,
        title: 'Cell biology',
        subject: 'Biology',
        target_class: 'SS 3',
        duration_minutes: 15,
        question_count: 3,
        is_active: false,
      }
    : data?.exam;

  const questions = isTourSample
    ? [
        {
          id: -1,
          question_text: 'Which structure controls what enters and leaves a cell?',
          option_a: 'Cell wall',
          option_b: 'Cell membrane',
          option_c: 'Nucleus',
          option_d: 'Cytoplasm',
          correct_option: 'B',
        },
      ]
    : data?.questions ?? [];

  const isLive = Boolean(exam?.is_active);

  const handleToggleActive = async () => {
    if (isTourSample || !exam) return;
    setToggling(true);
    try {
      await updateExam(exam.id, { is_active: !isLive });
      setConfirmStartOpen(false);
      showToast(isLive ? 'Exam stopped' : 'Exam is now live for students');
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to update exam status.');
    } finally {
      setToggling(false);
    }
  };

  const handleDeleteQuestion = async (questionId: number) => {
    if (isTourSample || !exam || isLive) return;
    try {
      await deleteExamQuestion(exam.id, questionId, user?.role);
      showToast('Question removed');
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to remove question.');
    }
  };

  return (
    <ScreenFrame
      header={
        <TopBar
          title={exam?.title || 'Paper'}
          right={
            <CircleButton
              icon="eye"
              accessibilityLabel="Preview paper"
              onPress={() =>
                !isTourSample &&
                router.push({ pathname: '/(teacher)/preview', params: { examId: String(examId) } } as any)
              }
            />
          }
        />
      }
      refreshing={isFetching}
      onRefresh={() => !isTourSample && refetch()}
      footer={
        <TourTarget id="teacher.paper.foot" style={{ flex: 1 }}>
          <View style={styles.footRow}>
            {!isLive ? (
              <SecondaryButton
                title="Add question"
                icon="plus"
                onPress={() =>
                  !isTourSample &&
                  router.push({ pathname: '/(teacher)/compose', params: { examId: String(examId) } } as any)
                }
                style={{ flex: 1 }}
              />
            ) : null}
            <PrimaryButton
              title={isLive ? 'Stop exam' : 'Start exam'}
              icon={isLive ? 'stop' : 'play'}
              loading={toggling}
              onPress={() => (isLive ? handleToggleActive() : setConfirmStartOpen(true))}
              style={{ flex: 1 }}
            />
          </View>
        </TourTarget>
      }
    >
      <Panel bordered style={styles.headerCard}>
        <View style={styles.topMeta}>
          <Tag label={isLive ? 'Live' : 'Draft'} inverted={isLive} />
          <Text style={[styles.metaMono, { color: colors.muted }]}>
            {exam?.target_class} · {exam?.duration_minutes ?? 30} MIN
          </Text>
        </View>
        <Text style={[styles.title, { color: colors.ink }]}>{exam?.title || 'Exam paper'}</Text>
        <Text style={[styles.sub, { color: colors.muted }]}>
          {questions.length} question{questions.length === 1 ? '' : 's'}
          {isLive ? ' · Stop exam before editing questions.' : ' · Ready to edit or publish.'}
        </Text>
      </Panel>

      <Gap size={12} />
      <TourTarget id="teacher.paper.tools">
        <View style={styles.quickTools}>
          <SecondaryButton
            title="Import"
            icon="upload"
            compact
            disabled={isLive}
            onPress={() =>
              !isTourSample &&
              router.push({ pathname: '/(teacher)/import', params: { examId: String(examId) } } as any)
            }
            style={{ flex: 1 }}
          />
          <SecondaryButton
            title="Structure"
            icon="layers"
            compact
            disabled={isLive}
            onPress={() =>
              !isTourSample &&
              router.push({ pathname: '/(teacher)/organise', params: { examId: String(examId) } } as any)
            }
            style={{ flex: 1 }}
          />
          <SecondaryButton
            title="Preview"
            icon="eye"
            compact
            onPress={() =>
              !isTourSample &&
              router.push({ pathname: '/(teacher)/preview', params: { examId: String(examId) } } as any)
            }
            style={{ flex: 1 }}
          />
        </View>
      </TourTarget>

      <Subtitle title={`Questions (${questions.length})`} />
      {questions.length === 0 ? (
        <Note text="Tap Add question or Import to build this question set." />
      ) : (
        questions.map((q, idx) => (
          <Cell
            key={q.id}
            icon="doc"
            title={`Q${idx + 1}. ${q.question_text}`}
            subtitle={`Key: ${q.correct_option || 'A'}`}
            borderTop={idx > 0}
            onPress={() =>
              !isLive &&
              !isTourSample &&
              router.push({
                pathname: '/(teacher)/compose',
                params: { examId: String(examId), questionId: String(q.id) },
              } as any)
            }
            right={
              !isLive && !isTourSample ? (
                <CircleButton
                  icon="trash"
                  size={34}
                  iconSize={16}
                  transparent
                  accessibilityLabel="Delete question"
                  onPress={() => handleDeleteQuestion(q.id)}
                />
              ) : undefined
            }
          />
        ))
      )}

      <BottomSheet
        visible={confirmStartOpen}
        title="Start this exam?"
        medallionIcon="play"
        onClose={() => setConfirmStartOpen(false)}
      >
        <Note
          plain
          text={`Eligible students in ${exam?.target_class || 'this class'} will immediately see ${exam?.title || 'this paper'} in Available exams.`}
        />
        <PrimaryButton
          title={toggling ? 'Starting...' : 'Start exam'}
          icon="play"
          loading={toggling}
          onPress={handleToggleActive}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setConfirmStartOpen(false)} />
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  headerCard: {
    borderRadius: 22,
    padding: 18,
  },
  topMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  metaMono: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
    letterSpacing: 0.9,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 22,
    letterSpacing: -0.7,
  },
  sub: {
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: 5,
  },
  quickTools: {
    flexDirection: 'row',
    gap: 8,
  },
  footRow: {
    flexDirection: 'row',
    gap: 10,
    flex: 1,
  },
});
