import React, { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { fetchRegistrationMeta, registerStudentAccount } from '../../src/api';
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
import { RiseView, StaggerItem } from '../../src/motion/v11Motion';
import { setNextNavIntent } from '../../src/motion/navigationIntent';

export default function RegisterScreen() {
  const router = useRouter();
  const school = useAuthStore((s) => s.school);
  const showToast = useUiStore((s) => s.showToast);

  const [classes, setClasses] = useState<string[]>(school?.classes ?? []);
  const [specs, setSpecs] = useState<string[]>(school?.specialisations?.length ? school.specialisations : ['General']);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [studentClass, setStudentClass] = useState(school?.classes?.[0] ?? '');
  const [specialisation, setSpecialisation] = useState(school?.specialisations?.[0] ?? 'General');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!school?.school_code) return;
    fetchRegistrationMeta(school.school_code)
      .then((meta) => {
        if (meta.classes.length) {
          setClasses(meta.classes);
          setStudentClass((prev) => (prev && meta.classes.includes(prev) ? prev : meta.classes[0]));
        }
        if (meta.specialisations.length) {
          setSpecs(meta.specialisations);
          setSpecialisation((prev) =>
            prev && meta.specialisations.includes(prev) ? prev : meta.specialisations[0]
          );
        }
      })
      .catch(() => {});
  }, [school?.school_code]);

  const handleRegister = async () => {
    if (!fullName.trim() || !username.trim()) {
      showToast('Enter your full name and username.');
      return;
    }
    if (password.length < 8 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
      showToast('Use 8+ characters with an uppercase letter, lowercase letter, and a number.');
      return;
    }
    if (!school?.school_code) {
      setNextNavIntent('tab');
      router.replace('/(auth)/school');
      return;
    }

    setSubmitting(true);
    try {
      await registerStudentAccount({
        school_code: school.school_code,
        full_name: fullName,
        username,
        class_name: studentClass,
        specialisation,
        password,
      });
      setNextNavIntent('tab');
      router.replace('/(auth)/pending');
    } catch (err: any) {
      showToast(err?.message || 'Could not submit registration.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="Student registration" />}
      footer={
        <PrimaryButton
          title={submitting ? 'Submitting...' : 'Request approval'}
          loading={submitting}
          onPress={handleRegister}
        />
      }
      keyboardAware
    >
      <RiseView y={15} duration={450} curve="css">
        <TitleBlock title="Join your class" subtitle={school?.school_name || 'School portal'} />
      </RiseView>
      <TextField
        label="Full name"
        value={fullName}
        onChangeText={setFullName}
        placeholder="Your full name"
      />
      <TextField
        label="Username"
        value={username}
        onChangeText={setUsername}
        placeholder="Choose a username"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <SelectField label="Class" value={studentClass} options={classes} onChange={setStudentClass} />
      <SelectField
        label="Specialisation"
        value={specialisation}
        options={specs}
        onChange={setSpecialisation}
      />
      <TextField
        label="Password"
        isPassword
        value={password}
        onChangeText={setPassword}
        placeholder="8 or more characters"
        autoCapitalize="none"
      />
      <StaggerItem family="scroll" index={0}>
        <Note text="Your administrator needs to approve your account." />
      </StaggerItem>
    </ScreenFrame>
  );
}
