import { PaperLoadState } from '../../src/components/staff/PaperLoadState';
import React from 'react';
import { ScreenFrame, TopBar, Note } from '../../src/components/ui';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchExamDetail, saveExamQuestion } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { QuestionComposeView } from '../../src/components/staff/StaffSharedViews';

export default function TeacherComposeQuestionScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ examId?: string; questionId?: string; sectionId?: string }>();
  const examId = Number(params.examId || 0);
  const questionId = Number(params.questionId || 0);
  const defaultSectionId = Number(params.sectionId || 0) || undefined;
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['exam-detail', examId],
    queryFn: () => fetchExamDetail(examId),
    enabled: examId > 0,
  });

  const existing = questionId > 0 ? data?.questions?.find((q) => q.id === questionId) : undefined;

  if (!data) {
    return <PaperLoadState form title="Question" loading={isLoading} retry={examId > 0 ? () => void refetch() : undefined} />;
  }

  if (questionId > 0 && !existing) {
    return (
      <ScreenFrame header={<TopBar title="Edit question" />}>
        <Note text="This question is no longer on the paper. Go back and select a question to edit." />
      </ScreenFrame>
    );
  }

  return (
    <QuestionComposeView
      title={questionId ? 'Edit question' : 'Add question'}
      initial={existing}
      sections={data?.sections}
      groups={data?.groups}
      defaultSectionId={defaultSectionId}
      onSave={async (payload) => {
        await saveExamQuestion(examId, payload, user?.role);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['exam-detail', examId] }),
          queryClient.invalidateQueries({ queryKey: ['teacher-exams'] }),
        ]);
        showToast(questionId ? 'Question updated' : 'Question added');
        router.back();
      }}
      onSaveAndNext={
        !questionId
          ? async (payload) => {
              await saveExamQuestion(examId, payload, user?.role);
              await Promise.all([
                queryClient.invalidateQueries({ queryKey: ['exam-detail', examId] }),
                queryClient.invalidateQueries({ queryKey: ['teacher-exams'] }),
              ]);
              showToast('Question saved. Ready for next.');
            }
          : undefined
      }
    />
  );
}
