import { GuideButton } from '../../src/components/tour/GuideTargets';
import React, { useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../src/theme/ThemeContext';
import { EntryFeedback, GateHeading } from '../../src/components/entry/EntryFeedback';
import { EntryIssue, portalIssue } from '../../src/utils/entry';
import { ApiError } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import {
  BottomSheet,
  Gap,
  LinkButton,
  Note,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  TextField,
  ThemeSpinButton,
} from '../../src/components/ui';
import { GateArt } from '../../src/components/art/GateArt';
import { RiseView, StaggerItem, V11_DURATIONS } from '../../src/motion/v11Motion';
import {
  NavIntent,
  setNextNavIntent,
  useMotionNavStore,
} from '../../src/motion/navigationIntent';

type ErrorKind = null | 'username' | 'password' | 'credentials';

export default function LoginScreen() {
  const router = useRouter();
  const { isDark, reduceMotion, edge, isCompactWidth } = useTheme();
  const school = useAuthStore((s) => s.school);
  const signIn = useAuthStore((s) => s.signIn);
  const clearSchool = useAuthStore((s) => s.clearSchool);
  const bootComplete = useMotionNavStore((s) => s.bootComplete);
  const gateFamily = bootComplete ? 'gate' : 'gateBoot';

  const artRef = useRef<View>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errorKind, setErrorKind] = useState<ErrorKind>(null);
  const [shakeUserNonce, setShakeUserNonce] = useState(0);
  const [shakePassNonce, setShakePassNonce] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [issue, setIssue] = useState<EntryIssue | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [pausedNotice, setPausedNotice] = useState<string | null>(null);

  const userRef = useRef<TextInput>(null);
  const passRef = useRef<TextInput>(null);

  const schoolName = school?.school_name || 'Your school';
  const allowSelfRegister = school?.allow_student_self_registration !== false;

  const clearError = () => {
    if (errorKind !== null) setErrorKind(null);
    if (issue) setIssue(null);
  };

  const launchLoginBridge = (
    to: 'school' | 'home',
    intent: NavIntent,
    onReady: () => void
  ) => {
    if (reduceMotion) {
      setNextNavIntent(intent);
      onReady();
      return;
    }
    const fallbackRect = useMotionNavStore.getState().anchors.gateArt;
    const commit = (rect?: { x: number; y: number; width: number; height: number }) => {
      if (rect && rect.width > 0 && rect.height > 0) {
        useMotionNavStore.getState().startBridge({
          from: 'login',
          to,
          rect,
          isDark,
        });
      }
      setNextNavIntent(intent);
      onReady();
    };
    if (artRef.current) {
      artRef.current.measureInWindow((x, y, width, height) => {
        if (width > 0 && height > 0) commit({ x, y, width, height });
        else commit(fallbackRect);
      });
    } else {
      commit(fallbackRect);
    }
  };

  const handleChangeSchool = async () => {
    if (submitting) return;
    setHelpOpen(false);
    await clearSchool();
    // V11 shared.md: Change school uses bridge toward School with forward body motion (+32x)
    launchLoginBridge('school', 'push', () => router.replace('/(auth)/school'));
  };

  const handleSignIn = async () => {
    if (submitting) return;
    setIssue(null);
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

    setErrorKind(null);
    setSubmitting(true);
    try {
      const user = await signIn(username.trim(), password);
      const dest =
        user.role === 'student'
          ? '/(student)/(tabs)/home'
          : user.role === 'teacher'
          ? '/(teacher)/(tabs)/home'
          : user.role === 'admin'
          ? '/(admin)/(tabs)/home'
          : '/(auth)/login';
      launchLoginBridge('home', 'login', () => router.replace(dest));
    } catch (err) {
      if (err instanceof ApiError && err.code === 'pending_approval') {
        setNextNavIntent('tab');
        router.replace('/(auth)/pending');
      } else if (err instanceof ApiError && err.isPaused) {
        setPausedNotice(
          err.schoolNotice || err.message || `${schoolName} has paused online access. Contact your administrator to continue.`
        );
      } else if (
        err instanceof ApiError &&
        (err.status === 400 || err.status === 401) &&
        err.code !== 'invalid_session_payload'
      ) {
        setPassword('');
        setErrorKind('credentials');
        setShakePassNonce((n) => n + 1);
        passRef.current?.focus();
      } else {
        // A transport failure is not a rejected password. Allow an immediate retry.
        setIssue(portalIssue(err));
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
      <View style={{flexDirection:"row",alignItems:"center"}}><GuideButton /><ThemeSpinButton /></View>
    </View>
  );

  const isDenied = errorKind !== null;
  const feedback: EntryIssue | null =
    errorKind === 'credentials'
      ? { title: 'Details don’t match', detail: 'Check your username and password for this school. Capital letters matter.' }
      : errorKind === 'username'
      ? { title: 'Enter your username' }
      : errorKind === 'password'
      ? { title: 'Enter your password' }
      : issue;

  return (
    <ScreenFrame
      header={header}
      keyboardAware
      transitionKind="gate"
      contentStyle={{ paddingHorizontal: isCompactWidth ? 18 : 27 }}
    >
      <StaggerItem family={gateFamily} index={0}>
        <GateArt variant="login" denied={isDenied} containerRef={artRef} />
      </StaggerItem>

      <StaggerItem family={gateFamily} index={1}>
        <GateHeading title="Welcome" accent="back." detail={schoolName} />
      </StaggerItem>

      <StaggerItem family={gateFamily} index={2}>
        <TextField
          inputRef={userRef}
          autoComplete="username"
          editable={!submitting}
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

          testID="login-username-input"
        />
      </StaggerItem>

      <StaggerItem family={gateFamily} index={4}>
        <TextField
          inputRef={passRef}
          autoComplete="current-password"
          editable={!submitting}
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

          testID="login-password-input"
        />
      </StaggerItem>

      {feedback ? (
        <RiseView
          y={4}
          duration={230}
          curve="js"
          triggerKey={`${feedback.title}:${shakeUserNonce}:${shakePassNonce}`}
        >
          <EntryFeedback {...feedback} testID="login-error-box" />
        </RiseView>
      ) : null}

      <StaggerItem family={gateFamily} index={8}>
        <PrimaryButton
          title={submitting ? 'Signing in...' : feedback ? 'Try again' : 'Sign in'}
          variant="gate"
          loading={submitting}
          onPress={handleSignIn}
          style={{ marginTop: 22 }}
          testID="login-submit-btn"
        />
      </StaggerItem>

      {allowSelfRegister ? (
        <StaggerItem family={gateFamily} index={9}>
          <LinkButton
            title="Register as a student"
            icon="arrow-up-right"
            onPress={() => {
              if (submitting) return;
              setNextNavIntent('push');
              router.push('/(auth)/register');
            }}
            style={{ marginTop: 12, alignSelf: 'center' }}
            testID="login-register-link"
          />
        </StaggerItem>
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
});
