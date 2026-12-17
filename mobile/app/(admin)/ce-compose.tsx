import { AdminRetry } from '../../src/components/admin/AdminRetry';
import { requestedExam } from '../../src/components/admin/entrance';
import { GlassFormSkeleton, Note, ScreenFrame, TopBar } from '../../src/components/ui';
import { setNextNavIntent } from '../../src/motion/navigationIntent';
import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchCommonEntrance, mutateCommonEntrance } from '../../src/api';
import { useUiStore } from '../../src/stores/uiStore';
import { QuestionComposeView } from '../../src/components/staff/StaffSharedViews';

export default function AdminCommonEntranceComposeScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ examId?: string; questionId?: string; sectionId?: string }>();
  const examId = Number(params.examId || 0);
  const questionId = Number(params.questionId || 0);
  const defaultSectionId = Number(params.sectionId || 0) || undefined;
  const showToast = useUiStore((s) => s.showToast);

  const { data, isLoading, isFetching, refetch, isError, isPaused } = useQuery({
    queryKey: ['admin-ce-detail', examId],
    queryFn: () => fetchCommonEntrance({ exam_id: examId }),
    enabled: examId > 0,
  });

  const existing = questionId > 0 ? data?.questions?.find((q) => Number(q.id) === questionId) : undefined;

  const exam = requestedExam(data, examId);
  const invalidQuestion = params.questionId !== undefined && !existing;
  const title = questionId > 0 ? 'Edit entrance question' : 'Entrance question';
  if (!exam || exam.is_active || invalidQuestion) {
    return (
      <ScreenFrame header={<TopBar title={title} />}>
        {isLoading ? (
          <GlassFormSkeleton label="Loading entrance question" />
        ) : isError || isPaused ? (
          <AdminRetry title="Entrance paper unavailable" retry={refetch} busy={isFetching} />
        ) : exam?.is_active ? (
          <Note title="Paper is live" text="Stop the exam before changing its questions." />
        ) : (
          <Note title="Item not found" text="Go back to Common Entrance and reopen the paper." />
        )}
      </ScreenFrame>
    );
  }

  const persistQuestion = async (payload: Record<string, unknown>) => {
    if (isError || isPaused) {
      const { data: latest, isSuccess } = await refetch();
      const refreshed = requestedExam(latest, examId);
      if (!isSuccess || !refreshed || refreshed.is_active) {
        throw new Error('Could not verify this draft. Reconnect before saving.');
      }
    }
    await mutateCommonEntrance({
      action: questionId > 0 ? 'edit_question' : 'add_question',
      exam_id: examId,
      question_id: questionId > 0 ? questionId : undefined,
      ...payload,
    });
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-ce-detail', examId] }),
      queryClient.invalidateQueries({ queryKey: ['admin-ce'] }),
    ]);
  };

  return (
    <QuestionComposeView
      title={title}
      initial={existing}
      sections={data?.sections}
      groups={data?.groups}
      defaultSectionId={defaultSectionId}
      onSave={async (payload) => {
        await persistQuestion(payload as Record<string, unknown>);
        showToast(questionId > 0 ? 'Entrance question updated' : 'Entrance question saved');
        setNextNavIntent('back');
        router.back();
      }}
      onSaveAndNext={
        !questionId
          ? async (payload) => {
              await persistQuestion(payload as Record<string, unknown>);
              showToast('Question saved. Ready for next.');
            }
          : undefined
      }
    />
  );
}
