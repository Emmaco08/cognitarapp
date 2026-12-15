import React, { useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { createRosterMember } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import {
  PrimaryButton,
  ScreenFrame,
  SelectField,
  TextField,
  TitleBlock,
  TopBar,
} from '../../src/components/ui';

export default function AdminMemberFormScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ role?: string }>();
  const role = params.role || 'student';
  const school = useAuthStore((s) => s.school);
  const showToast = useUiStore((s) => s.showToast);

  const classes = school?.classes?.length ? school.classes : ['SS 3', 'SS 2', 'SS 1', 'JSS 3'];
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [className, setClassName] = useState(classes[0]);
  const [saving, setSaving] = useState(false);

  const handleCreate = async () => {
    if (!fullName.trim() || !username.trim() || password.length < 6) {
      showToast('Enter full name, username, and a password (6+ chars).');
      return;
    }
    setSaving(true);
    try {
      await createRosterMember({
        role,
        full_name: fullName.trim(),
        username: username.trim(),
        password,
        class_name: role === 'student' ? className : undefined,
      });
      await queryClient.invalidateQueries({ queryKey: ['admin-roster'] });
      showToast(`${role.charAt(0).toUpperCase() + role.slice(1)} account created`);
      router.back();
    } catch (err: any) {
      showToast(err?.message || 'Unable to create account.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title={`Add ${role}`} />}
      footer={
        <PrimaryButton
          title={saving ? 'Creating...' : `Create ${role}`}
          icon="plus"
          loading={saving}
          onPress={handleCreate}
        />
      }
      keyboardAware
    >
      <TitleBlock
        title={`New ${role}`}
        subtitle={school?.school_name || 'School directory'}
      />
      <TextField label="Full name" value={fullName} onChangeText={setFullName} placeholder="Full name" />
      <TextField
        label="Username"
        value={username}
        onChangeText={setUsername}
        placeholder="e.g. chidi.eze"
        autoCapitalize="none"
      />
      <TextField
        label="Initial password"
        isPassword
        value={password}
        onChangeText={setPassword}
        placeholder="6 or more characters"
        autoCapitalize="none"
      />
      {role === 'student' ? (
        <SelectField label="Class" value={className} options={classes} onChange={setClassName} />
      ) : null}
    </ScreenFrame>
  );
}
