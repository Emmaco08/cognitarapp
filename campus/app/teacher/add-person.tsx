import { requireUsername, UsernameStatus } from '../../src/components/system/UsernameStatus';
import { StaffLoadIssue } from '../../src/components/staff/StaffLoadIssue';
import React, { useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchExams, fetchTeacherStudents, registerTeacherStudent } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import {
  GlassFormSkeleton,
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
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ className?: string }>();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const showToast = useUiStore((s) => s.showToast);

  const studentsQ = useQuery({ queryKey: ['teacher-students'], queryFn: () => fetchTeacherStudents() });
  const examsQ = useQuery({ queryKey: ['teacher-exams'], queryFn: () => fetchExams() });

  const classes = useMemo(() => {
    const set = new Set<string>();
    (studentsQ.data?.classes ?? []).forEach((c) => c && set.add(c));
    (examsQ.data?.classes ?? []).forEach((c) => c && set.add(c));
    (user?.assigned_classes ?? []).forEach((c) => c && set.add(c));
    (school?.classes ?? []).forEach((c) => c && set.add(c));
    if (params.className) set.add(params.className);
    return Array.from(set);
  }, [studentsQ.data?.classes, examsQ.data?.classes, user?.assigned_classes, school?.classes, params.className]);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [studentClass, setStudentClass] = useState(params.className || '');
  const [track, setTrack] = useState('General');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (classes.length > 0 && (!studentClass || !classes.includes(studentClass))) {
      setStudentClass(classes[0]);
    }
  }, [classes, studentClass]);

  const trackOptions = useMemo(() => {
    const map = examsQ.data?.specialisations_by_class ?? school?.specialisations_by_class ?? {};
    const list = studentClass && Array.isArray(map[studentClass]) ? map[studentClass].map(String) : [];
    const cleaned = list.filter((t) => t && t.toLowerCase() !== 'all' && t.toLowerCase() !== 'general');
    return ['General', ...Array.from(new Set(cleaned))];
  }, [examsQ.data?.specialisations_by_class, school?.specialisations_by_class, studentClass]);

  useEffect(() => {
    if (!trackOptions.includes(track)) setTrack('General');
  }, [track, trackOptions]);

  const mode = studentsQ.data?.registration_mode;
  const canRegister = studentsQ.isSuccess && !studentsQ.isPaused && mode !== 'disabled' && classes.length > 0;

  const handleSave = async () => {
    if (!canRegister || saving) return;
    if (!fullName.trim() || !username.trim() || password.length < 4) {
      showToast('Enter student name, username, and a temporary password (4+ chars).');
      return;
    }
    if (!studentClass) {
      showToast('Select a class for this student.');
      return;
    }
    setSaving(true);
    try {
      await requireUsername({username,kind:"student"});
      await registerTeacherStudent({
        full_name: fullName.trim(),
        username: username.trim(),
        email: email.trim() || undefined,
        class_name: studentClass,
        specialisation: track,
        password,
      });
      await queryClient.invalidateQueries({ queryKey: ['teacher-students'] });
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
          disabled={!canRegister}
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
      <UsernameStatus {...{username,kind:"student"}} />
      <TextField
        label="Email · Optional"
        value={email}
        onChangeText={setEmail}
        placeholder="student@school.edu"
        keyboardType="email-address"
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
      {studentsQ.isLoading ? (
        <GlassFormSkeleton sections={1} label="Loading assigned classes" />
      ) : studentsQ.isError || studentsQ.isPaused ? (
        <StaffLoadIssue title="Registration settings unavailable" retry={studentsQ.refetch} busy={studentsQ.isFetching} />
      ) : classes.length > 0 ? (
        <SelectField label="Class" value={studentClass || classes[0]} options={classes} onChange={setStudentClass} />
      ) : (
        <Note text="No classes are configured for your account yet." />
      )}
      <SelectField label="Track" value={track} options={trackOptions} onChange={setTrack} />
      {studentsQ.isSuccess && !studentsQ.isPaused ? (
        <Note
          text={mode === 'disabled'
            ? 'Your school has turned off teacher registration of students.'
            : mode === 'direct'
            ? 'This student will be added immediately to the class roster.'
            : 'Your school administrator must approve this registration before the student can sign in.'}
        />
      ) : null}
    </ScreenFrame>
  );
}
