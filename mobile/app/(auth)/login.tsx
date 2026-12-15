import React, { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import { ApiError } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import {
  BottomSheet,
  CircleButton,
  Gap,
  Icon,
  LinkButton,
  Note,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  TextField,
} from '../../src/components/ui';
import { GateArt } from '../../src/components/art/GateArt';

type ErrorKind = null | 'username' | 'password' | 'credentials';

export default function LoginScreen() {
  const router = useRouter();
  const { colors, isDark, toggleTheme, edge, isCompactWidth } = useTheme();
  const school = useAuthStore((s) => s.school);
  const signIn = useAuthStore((s) => s.signIn);
  const clearSchool = useAuthStore((s) => s.clearSchool);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errorKind, setErrorKind] = useState<ErrorKind>(null);
  const [shakeUserNonce, setShakeUserNonce] = useState(0);
  const [shakePassNonce, setShakePassNonce] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [pausedNotice, setPausedNotice] = useState<string | null>(null);

  const userRef = useRef<TextInput>(null);
  const passRef = useRef<TextInput>(null);

  const schoolName = school?.school_name || 'Your school';
  const allowSelfRegister = school?.allow_student_self_registration !== false;

  const clearError = () => {
    if (errorKind !== null) setErrorKind(null);
  };

  const handleChangeSchool = async () => {
    setHelpOpen(false);
    await clearSchool();
    router.replace('/(auth)/school');
  };

  const handleSignIn = async () => {
    if (submitting) return;
    if (!username.trim()) {
      setErrorKind('username');
      setShakeUserNonce((n) => n + 1);
      userRef.current?.focus();
      return;
    }
    if (!password) {
      setErrorKind('password');
      setShakePassNonce((n) => n + 1);
      passRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const user = await signIn(username.trim(), password);
      if (user.role === 'student') router.replace('/(student)/(tabs)/home');
      else if (user.role === 'teacher') router.replace('/(teacher)/(tabs)/home');
      else router.replace('/(admin)/(tabs)/home');
    } catch (err) {
      if (err instanceof ApiError && err.isPaused) {
        setPausedNotice(
          err.schoolNotice || `${schoolName} has paused online access. Contact your administrator to continue.`
        );
      } else {
        setPassword('');
        setErrorKind('credentials');
        setShakePassNonce((n) => n + 1);
        passRef.current?.focus();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const header = (
    <View style={[styles.top, { paddingHorizontal: edge }]}>
      <LinkButton
        title="Change school"
        icon="chevron-left"
        iconPosition="left"
        onPress={handleChangeSchool}
      />
      <CircleButton
        icon={isDark ? 'sun' : 'moon'}
        accessibilityLabel="Change appearance"
        onPress={toggleTheme}
      />
    </View>
  );

  const isDenied = errorKind !== null;

  return (
    <ScreenFrame header={header} keyboardAware contentStyle={{ paddingHorizontal: isCompactWidth ? 18 : 27 }}>
      <GateArt variant="login" denied={isDenied} />

      <View style={styles.gateTitle}>
        <Text style={[styles.h1, { color: colors.ink, fontSize: isCompactWidth ? 33 : 41 }]}>
          Welcome <Text style={[styles.accent, { fontSize: isCompactWidth ? 37 : 46 }]}>back.</Text>
        </Text>
        <Text style={[styles.schoolSub, { color: colors.muted }]}>{schoolName}</Text>
      </View>

      <TextField
        inputRef={userRef}
        label="Username"
        icon="user"
        gateStyle
        value={username}
        onChangeText={(t) => {
          setUsername(t);
          clearError();
        }}
        placeholder="Enter your username"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="next"
        onSubmitEditing={() => passRef.current?.focus()}
        invalid={errorKind === 'username' || errorKind === 'credentials'}
        shakeNonce={shakeUserNonce}
        testID="login-username-input"
      />

      <TextField
        inputRef={passRef}
        label="Password"
        labelRight={
          <LinkButton
            title="Forgot password?"
            size={12}
            onPress={() => setHelpOpen(true)}
            style={{ minHeight: 28 }}
          />
        }
        icon="lock"
        isPassword
        gateStyle
        value={password}
        onChangeText={(t) => {
          setPassword(t);
          clearError();
        }}
        placeholder="Enter your password"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="go"
        onSubmitEditing={handleSignIn}
        invalid={errorKind === 'password' || errorKind === 'credentials'}
        shakeNonce={shakePassNonce}
        testID="login-password-input"
      />

      {isDenied ? (
        <View
          accessibilityRole="alert"
          testID="login-error-box"
          style={[styles.errorBox, { backgroundColor: colors.wash }]}
        >
          <Icon name="alert" size={19} color={colors.ink} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.errorTitle, { color: colors.ink }]}>
              {errorKind === 'username'
                ? 'Enter your username'
                : errorKind === 'password'
                ? 'Enter your password'
                : "We couldn't sign you in"}
            </Text>
            {errorKind === 'credentials' ? (
              <Text style={[styles.errorSub, { color: colors.muted }]}>
                Check your username and password. Passwords are case-sensitive.
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}

      <PrimaryButton
        title={submitting ? 'Signing in...' : isDenied ? 'Try again' : 'Sign in'}
        variant="gate"
        loading={submitting}
        onPress={handleSignIn}
        style={{ marginTop: 22 }}
        testID="login-submit-btn"
      />

      {allowSelfRegister ? (
        <LinkButton
          title="Register as a student"
          icon="arrow-up-right"
          onPress={() => router.push('/(auth)/register')}
          style={{ marginTop: 12, alignSelf: 'center' }}
          testID="login-register-link"
        />
      ) : null}

      {/* Trouble signing in? Sheet */}
      <BottomSheet
        visible={helpOpen}
        title="Trouble signing in?"
        onClose={() => setHelpOpen(false)}
      >
        <Note
          text={`Check your username with ${schoolName}. Passwords are case-sensitive. If you need a reset, contact your school administrator.`}
        />
        <Gap size={8} />
        <PrimaryButton title="Try again" icon="" onPress={() => setHelpOpen(false)} />
        <Gap size={10} />
        <SecondaryButton title="Change school" icon="grad" onPress={handleChangeSchool} />
      </BottomSheet>

      {/* Access Paused Sheet */}
      <BottomSheet
        visible={Boolean(pausedNotice)}
        title="Access paused"
        medallionIcon="lock"
        onClose={() => setPausedNotice(null)}
      >
        <Note plain text={pausedNotice || ''} />
        <PrimaryButton title="Got it" icon="" onPress={() => setPausedNotice(null)} />
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  top: {
    minHeight: 63,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  gateTitle: {
    marginBottom: 4,
  },
  h1: {
    fontFamily: fonts.bold,
    letterSpacing: -2.2,
    lineHeight: 46,
  },
  accent: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontWeight: '400',
    letterSpacing: -1.8,
  },
  schoolSub: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 22,
    marginTop: 7,
    marginBottom: 10,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 14,
    marginBottom: -4,
    padding: 14,
    borderRadius: 16,
  },
  errorTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    letterSpacing: -0.2,
  },
  errorSub: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 3,
  },
});
