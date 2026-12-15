import React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { mutateCommonEntrance } from '../../src/api';
import { useUiStore } from '../../src/stores/uiStore';
import { QuestionComposeView } from '../../src/components/staff/StaffSharedViews';

export default function AdminCommonEntranceComposeScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ examId?: string }>();
  const examId = Number(params.examId || 0);
  const showToast = useUiStore((s) => s.showToast);

  return (
    <QuestionComposeView
      title="Entrance question"
      onSave={async (payload) => {
        await mutateCommonEntrance({
          action: 'add_question',
          exam_id: examId,
          ...payload,
        });
        await queryClient.invalidateQueries({ queryKey: ['admin-ce-detail', examId] });
        showToast('Common Entrance question saved');
        router.back();
      }}
    />
  );
}
