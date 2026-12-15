import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { createRegularExam } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import {
  Gap,
  Panel,
  PrimaryButton,
  ScreenFrame,
  SelectField,
  TextField,
  TitleBlock,
  ToggleRow,
  TopBar,
} from '../../src/components/ui';

export default function TeacherCreateExamScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const showToast = useUiStore((s) => s.showToast);

  const classes = school?.classes?.length ? school.classes : ['SS 3', 'SS 2', 'SS 1', 'JSS 3', 'JSS 2', 'JSS 1'];
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState(user?.subject_specialty || 'Biology');
  const [targetClass, setTargetClass] = useState(classes[0]);
  const [duration, setDuration] = useState('30');
  const [allowCalc, setAllowCalc] = useState(true);
  const [shuffleQs, setShuffleQs] = useState(true);
  const [showImmediately, setShowImmediately] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleCreate = async () => {
    if (!title.trim() || !subject.trim()) {
      showToast('Enter a paper title and subject.');
      return;
    }
    setSaving(true);
    try {
      const res = await createRegularExam(
        {
          title: title.trim(),
          subject: subject.trim(),
          target_class: targetClass,
          duration_minutes: Math.max(5, Number(duration) || 30),
          allow_calculator: allowCalc,
          shuffle_questions: shuffleQs,
          show_result_immediately: showImmediately,
        },
        user?.role
      );
      showToast('Draft paper created');
      router.replace({ pathname: '/(teacher)/paper', params: { examId: String(res.exam.id) } } as any);
    } catch (err: any) {
      showToast(err?.message || 'Could not create paper.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="Blank paper" />}
      footer={
        <PrimaryButton
          title={saving ? 'Creating...' : 'Create draft'}
          icon="plus"
          loading={saving}
          onPress={handleCreate}
        />
      }
      keyboardAware
    >
      <TitleBlock
        title="New exam paper"
        subtitle="New papers stay in drafts until you start them for students."
      />
      <TextField
        label="Paper title"
        value={title}
        onChangeText={setTitle}
        placeholder="e.g. First Term Biology CA"
      />
      <TextField
        label="Subject"
        value={subject}
        onChangeText={setSubject}
        placeholder="e.g. Biology"
      />
      <SelectField label="Target class" value={targetClass} options={classes} onChange={setTargetClass} />
      <TextField
        label="Duration (minutes)"
        keyboardType="numeric"
        value={duration}
        onChangeText={setDuration}
      />

      <Gap size={16} />
      <Panel bordered style={{ paddingHorizontal: 14 }}>
        <ToggleRow
          title="Allow calculator"
          subtitle="Show the no-history calculator in the exam toolbar"
          value={allowCalc}
          onChange={setAllowCalc}
        />
        <ToggleRow
          title="Shuffle questions"
          subtitle="Randomise question order per student"
          value={shuffleQs}
          onChange={setShuffleQs}
          borderTop
        />
        <ToggleRow
          title="Show score after submission"
          subtitle="Release grade immediately when submitted"
          value={showImmediately}
          onChange={setShowImmediately}
          borderTop
        />
      </Panel>
    </ScreenFrame>
  );
}
