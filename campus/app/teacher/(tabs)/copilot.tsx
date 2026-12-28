import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { CopilotWorkspace } from '../../../src/components/copilot/CopilotWorkspace';

export default function TeacherCopilotScreen() {
  const { examId } = useLocalSearchParams<{ examId?: string }>();
  const id = Number(examId);
  return <CopilotWorkspace roleScope="teacher" examId={Number.isSafeInteger(id) && id > 0 ? id : null} />;
}
