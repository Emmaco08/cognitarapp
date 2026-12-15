import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchExamDetail, saveExamQuestion } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { QuestionComposeView } from '../../src/components/staff/StaffSharedViews';

export default function TeacherComposeQuestionScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ examId?: string; questionId?: string }>();
  const examId = Number(params.examId || 0);
  const questionId = Number(params.questionId || 0);
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);

  const { data } = useQuery({
    queryKey: ['exam-detail', examId],
    queryFn: () => fetchExamDetail(examId),
    enabled: examId > 0 && questionId > 0,
  });

  const existing = data?.questions?.find((q) => q.id === questionId);

  return (
    <QuestionComposeView
      title={questionId ? 'Edit question' : 'Add question'}
      initial={existing}
      onSave={async (payload) => {
        await saveExamQuestion(examId, payload, user?.role);
        await queryClient.invalidateQueries({ queryKey: ['exam-detail', examId] });
        showToast(questionId ? 'Question updated' : 'Question added');
        router.back();
      }}
    />
  );
}
