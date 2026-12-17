import React, { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ApiError, fetchRegistrationMeta, registerStudentAccount } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { EntryFeedback } from '../../src/components/entry/EntryFeedback';
import { RegistrationChoice } from '../../src/components/entry/RegistrationChoice';
import {
  GlassBox, Icon, PrimaryButton, ScreenFrame, TextField, TitleBlock, TopBar,
} from '../../src/components/ui';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import { RiseView } from '../../src/motion/v11Motion';
import { setNextNavIntent } from '../../src/motion/navigationIntent';
import { EntryIssue, passwordChecks, portalIssue, registrationOptions } from '../../src/utils/entry';

export default function RegisterScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const school = useAuthStore((s) => s.school);
  const code = school?.school_code ?? '';
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['registration-options', code],
    queryFn: () => fetchRegistrationMeta(code),
    enabled: !!code,
    staleTime: 0,
    retry: false,
  });
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedSpec, setSelectedSpec] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [issue, setIssue] = useState<EntryIssue | null>(null);
  const nameRef = useRef<TextInput>(null);
  const userRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);

  const classes = registrationOptions(data?.classes);
  const studentClass = classes.includes(selectedClass) ? selectedClass : classes[0] ?? '';
  const byClass = school?.specialisations_by_class?.[studentClass];
  const specs = registrationOptions(Array.isArray(byClass) && byClass.length ? byClass : data?.specialisations);
  const specialisation = specs.includes(selectedSpec) ? selectedSpec : specs[0] ?? 'General';
  const blocked = school?.allow_student_self_registration === false || data?.allow_self_registration === false;
  const checks = passwordChecks(password);
  const invalidName = fullName.trim().length < 2;
  const invalidUser = username.trim().length < 3;
  const invalidPassword = checks.some((check) => !check.met);
  const ready = !blocked && !error && !isFetching && !!studentClass;

  const handleRegister = async () => {
    if (submitting || !ready) return;
    setAttempted(true);
    setIssue(null);
    if (invalidName || invalidUser || invalidPassword) {
      const field = invalidName ? nameRef : invalidUser ? userRef : passwordRef;
      field.current?.focus();
      return;
    }
    setSubmitting(true);
    try {
      const reply = await registerStudentAccount({
        school_code: code,
        full_name: fullName,
        username,
        class_name: studentClass,
        specialisation,
        password,
      });
      if (!reply?.ok || reply.status !== 'pending') {
        setIssue({ title: 'Registration not confirmed', detail: 'Check with your school before submitting again.' });
        return;
      }
      setNextNavIntent('tab');
      router.replace('/(auth)/pending');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setIssue({ title: 'That username is taken', detail: 'Choose another or sign in to your existing account.' });
        userRef.current?.focus();
      } else {
        setIssue(portalIssue(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="Student registration" />}
      footer={
        blocked || !code ? (
          <PrimaryButton title="Back to sign in" onPress={() => router.replace(code ? '/(auth)/login' : '/(auth)/school')} />
        ) : (
          <PrimaryButton
            title={submitting ? 'Submitting…' : 'Request approval'}
            loading={submitting}
            disabled={!ready}
            onPress={handleRegister}
            testID="register-submit"
          />
        )
      }
      keyboardAware
    >
      <RiseView y={15} duration={450} curve="css">
        <TitleBlock title="Join your class" subtitle={school?.school_name || 'School portal'} />
      </RiseView>
      {!code || blocked ? (
        <EntryFeedback
          title={blocked ? 'Registration is closed' : 'Choose your school first'}
          detail={blocked ? 'Contact your school administrator for an account.' : undefined}
          icon="lock"
        />
      ) : (
        <>
          <TextField
            inputRef={nameRef}
            label="Full name"
            value={fullName}
            onChangeText={(v) => { setFullName(v); setIssue(null); }}
            placeholder="Your full name"
            maxLength={140}
            editable={!submitting}
            autoComplete="name"
            autoCapitalize="words"
            invalid={attempted && invalidName}
            returnKeyType="next"
            onSubmitEditing={() => userRef.current?.focus()}
          />
          {attempted && invalidName ? <EntryFeedback title="Enter your full name" /> : null}
          <TextField
            inputRef={userRef}
            label="Username"
            value={username}
            onChangeText={(v) => { setUsername(v); setIssue(null); }}
            placeholder="Choose a username"
            maxLength={80}
            editable={!submitting}
            autoCapitalize="none"
            autoComplete="username"
            autoCorrect={false}
            invalid={attempted && invalidUser}
          />
          {attempted && invalidUser ? <EntryFeedback title="Use at least 3 characters" /> : null}
          {isFetching && !data ? (
            <View style={styles.loading}>
              <GlassBox width="100%" height={54} radius={15} />
              <GlassBox width="100%" height={54} radius={15} />
            </View>
          ) : error || !studentClass ? (
            <EntryFeedback
              {...(error ? portalIssue(error) : { title: 'No classes found', detail: 'Ask your school to check its class list.' })}
              busy={isFetching}
              onRetry={() => refetch()}
            />
          ) : (
            <>
              <RegistrationChoice
                label="Class"
                value={studentClass}
                options={classes}
                onChange={(v) => { setSelectedClass(v); setSelectedSpec(''); setIssue(null); }}
                disabled={submitting}
              />
              <RegistrationChoice
                label="Specialisation"
                value={specialisation}
                options={specs}
                onChange={(v) => { setSelectedSpec(v); setIssue(null); }}
                disabled={submitting}
              />
            </>
          )}
          <TextField
            inputRef={passwordRef}
            label="Password"
            isPassword
            value={password}
            onChangeText={(v) => { setPassword(v); setIssue(null); }}
            placeholder="8 or more characters"
            autoCapitalize="none"
            autoComplete="new-password"
            autoCorrect={false}
            editable={!submitting}
            invalid={attempted && invalidPassword}
            returnKeyType="go"
            onSubmitEditing={handleRegister}
          />
          {password || attempted ? (
            <View style={styles.checks}>
              {checks.map(({ label, met }) => (
                <View
                  key={label}
                  style={styles.check}
                  accessible
                  accessibilityLabel={`${label}: ${met ? 'met' : 'required'}`}
                >
                  <Icon name={met ? 'check-circle' : 'minus'} size={15} color={met ? colors.ink : colors.muted} />
                  <Text style={[styles.copy, { color: met ? colors.ink : colors.muted }]}>{label}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {issue ? (
            <EntryFeedback {...issue} />
          ) : (
            <View style={[styles.hint, { backgroundColor: colors.wash }]}>
              <Icon name="clock" size={16} color={colors.muted} />
              <Text style={[styles.copy, { color: colors.muted, flex: 1 }]}>Your school must approve your account.</Text>
            </View>
          )}
        </>
      )}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  hint: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, padding: 14, gap: 9, marginTop: 14 },
  copy: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 19, letterSpacing: -0.25 },
  loading: { gap: 16, marginTop: 22 },
  checks: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  check: { flexDirection: 'row', gap: 5, alignItems: 'center', minWidth: '45%', flexShrink: 1 },
});
