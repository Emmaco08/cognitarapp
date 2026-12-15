import React, { useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchExamDetail, updateExam } from '../../src/api';
import { useUiStore } from '../../src/stores/uiStore';
import {
  Cell,
  Gap,
  Note,
  PrimaryButton,
  ScreenFrame,
  Subtitle,
  TextField,
  TitleBlock,
  TopBar,
} from '../../src/components/ui';

export default function TeacherOrganiseScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ examId?: string }>();
  const examId = Number(params.examId || 0);
  const showToast = useUiStore((s) => s.showToast);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['exam-detail', examId],
    queryFn: () => fetchExamDetail(examId),
    enabled: examId > 0,
  });

  const [sectionTitle, setSectionTitle] = useState('');
  const [sectionInstructions, setSectionInstructions] = useState('');
  const [saving, setSaving] = useState(false);

  const sections = data?.exam?.sections ?? [];

  const handleAddSection = async () => {
    if (!sectionTitle.trim()) {
      showToast('Enter a section title.');
      return;
    }
    setSaving(true);
    try {
      await updateExam(examId, {
        action: 'add_section',
        section_title: sectionTitle.trim(),
        instructions: sectionInstructions.trim(),
      });
      setSectionTitle('');
      setSectionInstructions('');
      await queryClient.invalidateQueries({ queryKey: ['exam-detail', examId] });
      showToast('Section added');
    } catch (err: any) {
      showToast(err?.message || 'Unable to add section.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="Structure" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
      footer={<PrimaryButton title="Done" icon="check" onPress={() => router.back()} />}
    >
      <TitleBlock
        title="Sections & groups"
        subtitle="Organise questions into timed sections or shared passage groups."
      />
      <TextField
        label="New section title"
        value={sectionTitle}
        onChangeText={setSectionTitle}
        placeholder="e.g. Section A: Comprehension"
      />
      <TextField
        label="Instructions · Optional"
        multiline
        value={sectionInstructions}
        onChangeText={setSectionInstructions}
        placeholder="Read the passage carefully before answering."
      />
      <Gap size={12} />
      <PrimaryButton
        title={saving ? 'Adding...' : 'Add section'}
        icon="plus"
        loading={saving}
        onPress={handleAddSection}
      />

      <Subtitle title="Current sections" />
      {sections.length === 0 ? (
        <Note text="This paper currently uses a single default section." />
      ) : (
        sections.map((s, idx) => (
          <Cell
            key={s.id}
            icon="layers"
            title={s.title}
            subtitle={s.instructions || `${s.question_count ?? 0} questions`}
            borderTop={idx > 0}
          />
        ))
      )}
    </ScreenFrame>
  );
}
