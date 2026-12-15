import React, { useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { registerTeacherStudent } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import {
  Note,
  PrimaryButton,
  ScreenFrame,
  SelectField,
  TextField,
  TitleBlock,
  TopBar,
} from '../../src/components/ui';

export default function TeacherAddPersonScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ className?: string }>();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const showToast = useUiStore((s) => s.showToast);

  const classes = school?.classes?.length ? school.classes : ['SS 3', 'SS 2', 'SS 1', 'JSS 3'];
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [studentClass, setStudentClass] = useState(params.className || classes[0]);
  const [track, setTrack] = useState('General');
  const [saving, setSaving] = useState(false);

  const mode = user?.teacher_student_registration_mode ?? school?.teacher_student_registration_mode ?? 'approval';

  const handleSave = async () => {
    if (!fullName.trim() || !username.trim() || password.length < 4) {
      showToast('Enter student name, username, and a temporary password (4+ chars).');
      return;
    }
    setSaving(true);
    try {
      await registerTeacherStudent({
        full_name: fullName.trim(),
        username: username.trim(),
        class_name: studentClass,
        specialisation: track,
        password,
      });
      showToast(mode === 'direct' ? 'Student added to roster' : 'Student submitted for admin approval');
      router.back();
    } catch (err: any) {
      showToast(err?.message || 'Unable to register student.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="Add student" />}
      footer={
        <PrimaryButton
          title={saving ? 'Registering...' : 'Register student'}
          icon="plus"
          loading={saving}
          onPress={handleSave}
        />
      }
      keyboardAware
    >
      <TitleBlock title="New student" subtitle={school?.school_name || 'Class roster'} />
      <TextField label="Full name" value={fullName} onChangeText={setFullName} placeholder="Student name" />
      <TextField
        label="Username"
        value={username}
        onChangeText={setUsername}
        placeholder="e.g. ade.ola"
        autoCapitalize="none"
      />
      <TextField
        label="Temporary password"
        isPassword
        value={password}
        onChangeText={setPassword}
        placeholder="At least 4 characters"
        autoCapitalize="none"
      />
      <SelectField label="Class" value={studentClass} options={classes} onChange={setStudentClass} />
      <SelectField label="Track" value={track} options={['General', 'Science', 'Arts', 'Commercial']} onChange={setTrack} />
      <Note
        text={
          mode === 'direct'
            ? 'This student will be added immediately to the class roster.'
            : 'Your school administrator must approve this registration before the student can sign in.'
        }
      />
    </ScreenFrame>
  );
}
