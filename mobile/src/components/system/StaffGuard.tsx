import React, { useEffect, useRef, useState } from 'react';
import {
  AppState,
  Modal,
  Platform,
  ScrollView,
  Text,
  View,
  Pressable,
  TextInput,
  StyleSheet,
  Animated,
  KeyboardAvoidingView,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Path } from 'react-native-svg';
import * as Capture from 'expo-screen-capture';
import { useRouter } from 'expo-router';
import { useAuthStore } from '../../stores/authStore';
import type { PortalUser } from '../../api/types';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import {
  staff,
  authenticate,
  enabled,
  identity,
  hasBiometrics,
  setBiometrics,
  biometricLabel,
} from './device';
import { EXTERNAL_INTENT_MAX_MS, isExternalIntentSuppressed } from './externalIntent';
import { ScreenTour } from '../tour/ScreenTour';
import { Icon } from '../ui/Icon';

const canOpen = () =>
  AppState.currentState === 'active' ||
  (Platform.OS === 'web' && AppState.currentState !== 'background');
function Mark({ finger = true }: { finger?: boolean }) {
  const { colors: c, reduceMotion } = useTheme();
  const progress = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduceMotion) return;
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 380,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [reduceMotion, finger, progress]);
  return (
    <View style={styles.mark}>
      <Animated.View
        style={[
          styles.ring,
          {
            borderColor: c.rule,
            opacity: progress,
            transform: [
              {
                scale: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.78, 1],
                }),
              },
            ],
          },
        ]}
      />
      <View style={[styles.seal, { backgroundColor: c.ink }]}>
        {finger ? (
          <Svg width={40} height={40} viewBox="0 0 48 48">
            <Path
              d="M9 14 Q23 -2 39 14 M5 25 C6 2 41 1 43 25 M6 33 C11 28 5 16 23 15 Q36 15 37 28 L40 37 M10 39 Q16 34 15 26 C15 15 31 16 31 26 Q31 36 36 41 M16 42 Q22 36 21 26 C21 22 26 22 26 26 Q26 38 30 44 M23 41 L22 44"
              fill="none"
              stroke={c.paper}
              strokeWidth={2.3}
              strokeLinecap="round"
            />
          </Svg>
        ) : (
          <Icon name="lock" color={c.paper} size={30} />
        )}
      </View>
    </View>
  );
}
function Action({
  label,
  press,
  disabled,
  subtle,
}: {
  label: string;
  press: () => void;
  disabled?: boolean;
  subtle?: boolean;
}) {
  const { colors: c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={press}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: subtle ? 'transparent' : c.ink,
          opacity: disabled ? 0.48 : pressed ? 0.7 : 1,
        },
      ]}
    >
      <Text
        style={{
          fontFamily: fonts.bold,
          color: subtle ? c.muted : c.paper,
          fontSize: 15,
          textAlign: 'center',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function EntryOffer({ user, ready }: { user: PortalUser; ready: boolean }) {
  const { colors: c, reduceMotion } = useTheme();
  const [state, set] = useState<
    'check' | 'offer' | 'saving' | 'error' | 'done'
  >('check');
  const [label, setLabel] = useState('biometrics');
  const live = useRef(true);
  const dismissKey = `ct.bio-offer-dismissed.${identity(user)}`;
  useEffect(() => {
    live.current = true;
    let cancelled = false;
    async function load() {
      const dismissed = await AsyncStorage.getItem(dismissKey).catch(() => null);
      if (dismissed === '1') {
        if (!cancelled) set('done');
        return;
      }
      if (!(await hasBiometrics()) || (await enabled(user))) {
        if (!cancelled) set('done');
        return;
      }
      const method = await biometricLabel();
      if (!cancelled) {
        setLabel(method);
        set('offer');
      }
    }
    void load().catch(() => {
      if (!cancelled) set('done');
    });
    return () => {
      live.current = false;
      cancelled = true;
    };
  }, [dismissKey]);
  const saving = state === 'saving';
  const dismissOffer = () => {
    if (saving) return;
    void AsyncStorage.setItem(dismissKey, '1').catch(() => {});
    set('done');
  };
  async function turnOn() {
    if (saving) return;
    set('saving');
    const ok = await setBiometrics(user, true).catch(() => false);
    if (live.current) set(ok ? 'done' : 'error');
  }
  if (!ready || state === 'check') return null;
  if (state === 'done') return <ScreenTour ready />;
  return (
    <Modal
      transparent
      statusBarTranslucent
      animationType={reduceMotion ? 'none' : 'fade'}
      onRequestClose={dismissOffer}
    >
      <View style={styles.scrim}>
        <View style={[styles.sheet, { backgroundColor: c.paper }]}>
          <ScrollView
            contentContainerStyle={styles.sheetContent}
            showsVerticalScrollIndicator={false}
          >
            <Mark />
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: c.ink }]}
            >
              Use {label} next time?
            </Text>
            <Text style={[styles.copy, { color: c.muted }]}>
              Unlock CogniTara when you return without typing your password.
            </Text>
            <View style={[styles.notice, { backgroundColor: c.wash }]}>
              <Icon name="lock" size={19} color={c.ink} />
              <Text
                style={{
                  flex: 1,
                  color: c.ink,
                  fontFamily: fonts.medium,
                  lineHeight: 19,
                  fontSize: 13,
                }}
              >
                Anyone with an enrolled biometric on this phone could open your
                account. Only enable this on a phone you trust.
              </Text>
            </View>
            {state === 'error' && (
              <Text
                accessibilityRole="alert"
                style={[styles.copy, { color: c.ink, marginBottom: 12 }]}
              >
                Setup didn’t finish. Try again or continue with your password.
              </Text>
            )}
            <Action
              label={
                saving
                  ? 'Verifying…'
                  : state === 'error'
                    ? 'Try again'
                    : 'Enable ' + label
              }
              disabled={saving}
              press={turnOn}
            />
            <Action
              label="Not now"
              subtle
              disabled={saving}
              press={dismissOffer}
            />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

type Phase = 'checking' | 'scanning' | 'failed' | 'password';
function Unlock({ user, active }: { user: PortalUser; active: boolean }) {
  const { colors: c } = useTheme();
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [phase, set] = useState<Phase>('checking');
  const [label, setLabel] = useState('biometrics');
  const [password, type] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [issue, setIssue] = useState('');
  const [reveal, show] = useState(false);
  const attempt = useRef(0);
  const mounted = useRef(true);
  const started = useRef(false);
  const valid = (id: number) => {
    const current = useAuthStore.getState();
    return (
      mounted.current &&
      attempt.current === id &&
      current.locked &&
      current.user &&
      identity(current.user) === identity(user)
    );
  };
  async function scan() {
    const id = ++attempt.current;
    set('checking');
    type('');
    show(false);
    setIssue('');
    const available = await enabled(user).catch(() => false);
    if (!valid(id)) return;
    if (!available) {
      set('password');
      return;
    }
    const method = await biometricLabel();
    if (!valid(id)) return;
    if (!canOpen()) {
      started.current = false;
      return;
    }
    setLabel(method);
    set('scanning');
    const verified = await authenticate(user);
    if (!valid(id)) return;
    if (verified && AppState.currentState !== 'background')
      useAuthStore.getState().setLocked(false);
    else set('failed');
  }
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!visible || !active || started.current) return;
    const frame = requestAnimationFrame(() => {
      if (!canOpen() || started.current) return;
      started.current = true;
      void scan();
    });
    return () => cancelAnimationFrame(frame);
  }, [visible, active]);
  async function signIn() {
    if (submitting || !password) return;
    setSubmitting(true);
    setIssue('');
    show(false);
    try {
      await useAuthStore.getState().signIn(user.username, password);
    } catch (e: any) {
      if (mounted.current) {
        setIssue(
          e?.status === 401 || e?.status === 403
            ? 'That password didn’t match. Try again.'
            : 'Couldn’t verify your account. Check your connection and retry.',
        );
        type('');
        setSubmitting(false);
      }
    }
  }
  const passwordMode = phase === 'failed' || phase === 'password';
  const name = user.full_name?.trim() || user.username;
  return (
    <Modal
      visible
      statusBarTranslucent
      animationType="none"
      onShow={() => setVisible(true)}
      onRequestClose={() => {}}
    >
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: c.paper }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
        >
          <View style={{ width: '100%', maxWidth: 410, alignItems: 'center' }}>
            <Mark finger={phase !== 'password'} />
            <Text style={[styles.brand, { color: c.muted }]}>COGNITARA</Text>
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: c.ink }]}
            >
              {phase === 'failed'
                ? 'Try another way'
                : passwordMode
                  ? 'Welcome back'
                  : 'Unlock your account'}
            </Text>
            <Text style={[styles.copy, { color: c.muted }]} numberOfLines={2}>
              {name} · {user.school_name || user.school_code}
            </Text>
            {passwordMode ? (
              <>
                {phase === 'failed' && (
                  <Text
                    accessibilityLiveRegion="polite"
                    style={[styles.copy, { color: c.muted, marginTop: 16 }]}
                  >
                    Verification didn’t finish. Enter your password or retry{' '}
                    {label}.
                  </Text>
                )}
                <View
                  style={[
                    styles.input,
                    {
                      backgroundColor: c.wash,
                      borderColor: issue ? c.ink : c.rule,
                    },
                  ]}
                >
                  <TextInput
                    accessibilityLabel="Password"
                    placeholder="Password"
                    autoComplete="current-password"
                    autoCapitalize="none"
                    autoCorrect={false}
                    secureTextEntry={!reveal}
                    editable={!submitting}
                    onChangeText={(v) => {
                      type(v);
                      setIssue('');
                    }}
                    value={password}
                    returnKeyType="go"
                    onSubmitEditing={signIn}
                    placeholderTextColor={c.muted}
                    style={{
                      flex: 1,
                      color: c.ink,
                      fontSize: 16,
                      fontFamily: fonts.medium,
                      paddingVertical: 15,
                    }}
                  />
                  <Pressable
                    accessibilityLabel={
                      reveal ? 'Hide password' : 'Show password'
                    }
                    accessibilityRole="button"
                    onPress={() => show(!reveal)}
                    style={{ padding: 12 }}
                  >
                    <Icon
                      name={reveal ? 'eye-off' : 'eye'}
                      color={c.muted}
                      size={20}
                    />
                  </Pressable>
                </View>
                {issue && (
                  <Text
                    accessibilityRole="alert"
                    style={[styles.copy, { marginBottom: 16, color: c.ink }]}
                  >
                    {issue}
                  </Text>
                )}
                <Action
                  label={submitting ? 'Checking…' : 'Sign in with password'}
                  disabled={submitting || !password}
                  press={signIn}
                />
                {phase === 'failed' && (
                  <Action
                    label={'Retry ' + label}
                    subtle
                    disabled={submitting}
                    press={scan}
                  />
                )}
                <Action
                  label="Switch account or reset password"
                  subtle
                  disabled={submitting}
                  press={() => {
                    void useAuthStore.getState().signOut();
                    router.replace('/(auth)/login');
                  }}
                />
              </>
            ) : (
              <Text
                accessibilityLiveRegion="polite"
                style={[styles.copy, { marginTop: 26, color: c.ink }]}
              >
                {phase === 'scanning'
                  ? 'Verify with ' + label
                  : 'Checking device security…'}
              </Text>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
export function StaffGuard({ ready }: { ready: boolean }) {
  const user = useAuthStore((s) => s.user);
  const locked = useAuthStore((s) => s.locked);
  const protect = staff(user);
  const [active, setActive] = useState(canOpen);
  const [cycle, bump] = useState(0);
  useEffect(() => {
    if (!protect) return;
    if (Platform.OS !== 'web')
      void Capture.preventScreenCaptureAsync('staff').catch(() => {});
    let bgDuringIntentAt = 0;
    function change(next: string) {
      setActive(next === 'active');
      if (next === 'background') {
        if (isExternalIntentSuppressed()) {
          bgDuringIntentAt = Date.now();
          return;
        }
        bgDuringIntentAt = 0;
        const s = useAuthStore.getState();
        if (staff(s.user)) s.setLocked(true);
        bump((x) => x + 1);
      } else if (next === 'active' && bgDuringIntentAt > 0) {
        const elapsed = Date.now() - bgDuringIntentAt;
        bgDuringIntentAt = 0;
        if (elapsed > EXTERNAL_INTENT_MAX_MS) {
          const s = useAuthStore.getState();
          if (staff(s.user)) s.setLocked(true);
          bump((x) => x + 1);
        }
      }
    }
    const listener = AppState.addEventListener('change', change);
    change(AppState.currentState);
    return () => {
      listener.remove();
      if (Platform.OS !== 'web')
        void Capture.allowScreenCaptureAsync('staff').catch(() => {});
    };
  }, [protect]);
  if (!protect || !user) return null;
  return locked ? (
    <Unlock key={identity(user) + ':' + cycle} user={user} active={active} />
  ) : (
    <EntryOffer key={identity(user)} user={user} ready={ready} />
  );
}
const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,.52)',
    justifyContent: 'flex-end',
    alignItems: 'center',
    padding: 12,
    paddingBottom: 22,
  },
  sheet: {
    borderRadius: 30,
    width: '100%',
    maxWidth: 440,
    maxHeight: '90%',
    overflow: 'hidden',
  },
  sheetContent: { padding: 24, paddingBottom: 12, alignItems: 'center' },
  content: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 26,
    paddingVertical: 54,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 28,
    lineHeight: 35,
    letterSpacing: -1,
    textAlign: 'center',
    marginTop: 10,
  },
  brand: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 2.5,
    marginTop: 12,
  },
  copy: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: 9,
  },
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    minHeight: 53,
    paddingVertical: 12,
    paddingHorizontal: 14,
    width: '100%',
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 17,
    padding: 15,
    marginVertical: 22,
  },
  input: {
    marginTop: 27,
    marginBottom: 14,
    width: '100%',
    borderRadius: 17,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 16,
    minHeight: 56,
  },
  mark: {
    width: 98,
    height: 98,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    width: 94,
    height: 94,
    borderRadius: 48,
    borderWidth: 1.5,
    position: 'absolute',
  },
  seal: {
    width: 74,
    height: 74,
    borderRadius: 37,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
