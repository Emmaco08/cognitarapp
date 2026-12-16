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

  const { data } = useQuery({
    queryKey: ['admin-ce-detail', examId],
    queryFn: () => fetchCommonEntrance({ exam_id: examId }),
    enabled: examId > 0,
  });

  const existing = questionId > 0 ? data?.questions?.find((q) => Number(q.id) === questionId) : undefined;

  const persistQuestion = async (payload: Record<string, unknown>) => {
    await mutateCommonEntrance({
      action: questionId > 0 ? 'update_question' : 'add_question',
      exam_id: examId,
      question_id: questionId > 0 ? questionId : undefined,
      ...payload,
    });
    await queryClient.invalidateQueries({ queryKey: ['admin-ce-detail', examId] });
  };

  return (
    <QuestionComposeView
      title={questionId > 0 ? 'Edit entrance question' : 'Entrance question'}
      initial={existing}
      sections={data?.sections}
      groups={data?.groups}
      defaultSectionId={defaultSectionId}
      onSave={async (payload) => {
        await persistQuestion(payload as Record<string, unknown>);
        showToast(questionId > 0 ? 'Entrance question updated' : 'Entrance question saved');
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
