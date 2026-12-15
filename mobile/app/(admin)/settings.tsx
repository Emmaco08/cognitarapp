import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchSchoolSettings, fetchSubjects, mutateSubject, updateSchoolSettings } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import {
  Cell,
  Gap,
  Note,
  Panel,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  SelectField,
  Subtitle,
  TextField,
  TitleBlock,
  ToggleRow,
  TopBar,
} from '../../src/components/ui';
import { RiseView, StaggerItem } from '../../src/motion/v11Motion';

export default function AdminSchoolSettingsScreen() {
  const school = useAuthStore((s) => s.school);
  const showToast = useUiStore((s) => s.showToast);

  const settingsQ = useQuery({ queryKey: ['admin-settings'], queryFn: fetchSchoolSettings });
  const subjectsQ = useQuery({ queryKey: ['admin-subjects'], queryFn: fetchSubjects });

  const [schoolName, setSchoolName] = useState(school?.school_name || '');
  const [motto, setMotto] = useState(school?.school_motto || '');
  const [sessionYear, setSessionYear] = useState(school?.academic_session || '2026/2027');
  const [term, setTerm] = useState(school?.current_term || 'First Term');
  const [selfReg, setSelfReg] = useState(school?.allow_student_self_registration !== false);
  const [teacherRegMode, setTeacherRegMode] = useState<string>(
    school?.teacher_student_registration_mode || 'approval'
  );
  const [teachersRelease, setTeachersRelease] = useState(Boolean(school?.teachers_can_release_results));
  const [newSubject, setNewSubject] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const s = settingsQ.data?.settings ?? settingsQ.data;
    if (!s) return;
    if (s.school_name) setSchoolName(s.school_name);
    if (s.school_motto !== undefined) setMotto(s.school_motto || '');
    if (s.academic_session) setSessionYear(s.academic_session);
    if (s.current_term) setTerm(s.current_term);
    if (s.allow_student_self_registration !== undefined) setSelfReg(Boolean(s.allow_student_self_registration));
    if (s.teacher_student_registration_mode) setTeacherRegMode(s.teacher_student_registration_mode);
    if (s.teachers_can_release_results !== undefined) setTeachersRelease(Boolean(s.teachers_can_release_results));
  }, [settingsQ.data]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateSchoolSettings({
        school_name: schoolName.trim(),
        school_motto: motto.trim(),
        academic_session: sessionYear.trim(),
        current_term: term,
        allow_student_self_registration: selfReg,
        teacher_student_registration_mode: teacherRegMode,
        teachers_can_release_results: teachersRelease,
      });
      showToast('School settings saved');
      settingsQ.refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddSubject = async () => {
    if (!newSubject.trim()) return;
    try {
      await mutateSubject('POST', { name: newSubject.trim() });
      setNewSubject('');
      subjectsQ.refetch();
      showToast('Subject added');
    } catch (err: any) {
      showToast(err?.message || 'Unable to add subject.');
    }
  };

  const subjects = subjectsQ.data?.subjects ?? [];

  return (
    <ScreenFrame
      header={<TopBar title="School settings" />}
      refreshing={settingsQ.isFetching}
      onRefresh={() => {
        settingsQ.refetch();
        subjectsQ.refetch();
      }}
      footer={
        <PrimaryButton
          title={saving ? 'Saving...' : 'Save settings'}
          icon="check"
          loading={saving}
          onPress={handleSave}
        />
      }
      keyboardAware
    >
      <RiseView>
        <TitleBlock
          title="School identity & policies"
          subtitle="Changes sync automatically with your school cloud and desktop portal."
        />
      </RiseView>

      <TextField label="School name" value={schoolName} onChangeText={setSchoolName} />
      <TextField label="School motto" value={motto} onChangeText={setMotto} placeholder="Optional motto" />
      <TextField label="Academic session" value={sessionYear} onChangeText={setSessionYear} />
      <SelectField
        label="Current term"
        value={term}
        options={['First Term', 'Second Term', 'Third Term']}
        onChange={setTerm}
      />

      <Subtitle title="Registration & grading policies" />
      <StaggerItem family="admin" index={0}>
        <Panel bordered style={{ paddingHorizontal: 14 }}>
          <ToggleRow
            title="Student self-registration"
            subtitle="Allow students to request accounts from the sign-in screen"
            value={selfReg}
            onChange={setSelfReg}
          />
          <ToggleRow
            title="Teachers can release results"
            subtitle="Allow teachers to release scores for their own papers"
            value={teachersRelease}
            onChange={setTeachersRelease}
            borderTop
          />
        </Panel>
      </StaggerItem>

      <SelectField
        label="Teacher student registration policy"
        value={teacherRegMode}
        options={['disabled', 'approval', 'direct']}
        onChange={setTeacherRegMode}
      />

      <Subtitle title={`Subjects (${subjects.length})`} />
      <TextField
        label="Add subject"
        value={newSubject}
        onChangeText={setNewSubject}
        placeholder="e.g. Further Mathematics"
      />
      <Gap size={8} />
      <SecondaryButton title="Add to subject catalogue" icon="plus" onPress={handleAddSubject} />
      <Gap size={10} />
      {subjects.length === 0 ? (
        <Note text="Seed or add subjects for your school curriculum." />
      ) : (
        subjects.slice(0, 12).map((sub, idx) => (
          <StaggerItem key={sub.id} family="scroll" index={idx}>
            <Cell icon="book" title={sub.name} borderTop={idx > 0} />
          </StaggerItem>
        ))
      )}
    </ScreenFrame>
  );
}
