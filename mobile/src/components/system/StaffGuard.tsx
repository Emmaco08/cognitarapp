import React, { useEffect, useRef, useState } from 'react';
import {
  AppState,
  Modal,
  Platform,
  View,
  Text,
  Pressable,
  Animated,
  ScrollView,
  TextInput,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useAuthStore } from '../../stores/authStore';
import { fonts } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeContext';
import { authenticate, enabled, staff, identity } from './device';
import * as Capture from 'expo-screen-capture';
import type { PortalUser } from '../../api/types';
import { useRouter } from 'expo-router';

function Unlock({ user }: { user: PortalUser }) {
  const { colors: c, reduceMotion } = useTheme();
  const [bio, setBio] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const [passwordValue, typePassword] = useState('');
  const [issue, setIssue] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const opacity = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    enabled(user)
      .then((ok) => {
        if (mounted.current) setBio(ok);
      })
      .catch(() => setBio(false));
    if (!reduceMotion)
      Animated.timing(opacity, {
        toValue: 1,
        duration: 340,
        useNativeDriver: true,
      }).start();
    return () => {
      mounted.current = false;
    };
  }, []);
  async function unlock() {
    if (busy) return;
    setBusy(true);
    const ok = (await enabled(user)) && (await authenticate(user));
    const session = useAuthStore.getState();
    if (
      !mounted.current ||
      !session.user ||
      identity(session.user) !== identity(user)
    )
      return;
    if (ok && AppState.currentState !== 'background') session.setLocked(false);
    else {
      setFailed(true);
      setBusy(false);
    }
  }
  async function signIn() {
    if (busy || !passwordValue) return;
    setBusy(true);
    setIssue('');
    setFailed(false);
    try {
      await useAuthStore.getState().signIn(user.username, passwordValue);
    } catch (err: any) {
      if (mounted.current) {
        setIssue(
          err?.status === 401 || err?.status === 403
            ? 'Check your password and try again.'
            : 'Could not verify this account. Check the connection or sign in again.',
        );
        setBusy(false);
        typePassword('');
      }
    }
  }
  function password() {
    void useAuthStore.getState().signOut();
    router.replace('/(auth)/login');
  }
  return (
    <Modal
      visible
      animationType="none"
      statusBarTranslucent
      onRequestClose={() => {}}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={{ backgroundColor: c.paper }}
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: 30,
          paddingVertical: 56,
          justifyContent: 'center',
        }}
      >
        <Animated.View
          style={{
            opacity,
            alignItems: 'center',
            width: '100%',
            maxWidth: 410,
            alignSelf: 'center',
            transform: [
              {
                translateY: opacity.interpolate({
                  inputRange: [0, 1],
                  outputRange: [10, 0],
                }),
              },
            ],
          }}
        >
          <View
            style={{
              borderRadius: 31,
              width: 92,
              height: 92,
              backgroundColor: c.ink,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Svg viewBox="0 0 48 48" width={54} height={54}>
              <Path
                d="M9 14 Q23 -2 39 14 M5 25 C6 2 41 1 43 25 M6 33 C11 28 5 16 23 15 Q36 15 37 28 L40 37 M10 39 Q16 34 15 26 C15 15 31 16 31 26 Q31 36 36 41 M16 42 Q22 36 21 26 C21 22 26 22 26 26 Q26 38 30 44 M23 41 L22 44"
                fill="none"
                stroke={c.paper}
                strokeWidth={2.2}
                strokeLinecap="round"
              />
            </Svg>
          </View>
          <Text
            style={{
              color: c.ink,
              fontFamily: fonts.bold,
              fontSize: 30,
              letterSpacing: -1.2,
              marginTop: 28,
            }}
          >
            CogniTara locked
          </Text>
          <Text
            accessibilityLiveRegion="polite"
            style={{
              color: c.muted,
              fontFamily: fonts.medium,
              fontSize: 15,
              lineHeight: 23,
              textAlign: 'center',
              marginVertical: 16,
            }}
          >
            {failed
              ? 'Verification cancelled or unsuccessful. Try again or sign in with your password.'
              : bio
                ? 'Verify your identity to continue.'
                : 'Enter your password to return to your work.'}
          </Text>
          {bio && (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={unlock}
              style={{
                width: '100%',
                backgroundColor: c.ink,
                borderRadius: 19,
                padding: 18,
                marginTop: 14,
              }}
            >
              <Text
                style={{
                  fontFamily: fonts.bold,
                  textAlign: 'center',
                  color: c.paper,
                  fontSize: 16,
                }}
              >
                {busy ? 'Verifying…' : 'Unlock with biometrics'}
              </Text>
            </Pressable>
          )}
          <TextInput
            secureTextEntry
            value={passwordValue}
            editable={!busy}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            onChangeText={(v) => {
              typePassword(v);
              setIssue('');
            }}
            accessibilityLabel="Password"
            placeholder="Password"
            placeholderTextColor={c.muted}
            returnKeyType="go"
            onSubmitEditing={signIn}
            style={{
              color: c.ink,
              borderWidth: 1,
              borderColor: c.rule,
              borderRadius: 18,
              fontFamily: fonts.medium,
              fontSize: 16,
              width: '100%',
              marginTop: 14,
              padding: 16,
            }}
          />
          {issue && (
            <Text
              accessibilityRole="alert"
              style={{
                color: c.ink,
                fontFamily: fonts.medium,
                fontSize: 14,
                marginVertical: 12,
              }}
            >
              {issue}
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            disabled={busy || !passwordValue}
            onPress={signIn}
            style={{
              width: '100%',
              backgroundColor: bio ? c.wash : c.ink,
              borderRadius: 19,
              padding: 18,
              marginTop: 10,
              opacity: passwordValue ? 1 : 0.6,
            }}
          >
            <Text
              style={{
                fontFamily: fonts.bold,
                textAlign: 'center',
                color: bio ? c.ink : c.paper,
                fontSize: 16,
              }}
            >
              Sign in with password
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={password}
            style={{ padding: 18 }}
          >
            <Text
              style={{
                fontFamily: fonts.semibold,
                color: c.muted,
                fontSize: 15,
              }}
            >
              Switch account or reset password
            </Text>
          </Pressable>
        </Animated.View>
      </ScrollView>
    </Modal>
  );
}
export function StaffGuard({ ready }: { ready: boolean }) {
  const user = useAuthStore((s) => s.user);
  const locked = useAuthStore((s) => s.locked);
  const protect = staff(user);
  useEffect(() => {
    if (!protect) return;
    if (Platform.OS !== 'web')
      void Capture.preventScreenCaptureAsync('staff').catch(() => {});
    function lock() {
      const s = useAuthStore.getState();
      if (staff(s.user)) s.setLocked(true);
    }
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') lock();
    });
    if (AppState.currentState === 'background') lock();
    return () => {
      sub.remove();
      if (Platform.OS !== 'web')
        void Capture.allowScreenCaptureAsync('staff').catch(() => {});
    };
  }, [protect]);
  return protect && locked && user ? (
    <Unlock key={identity(user)} user={user} />
  ) : null;
}
