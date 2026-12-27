import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, Platform, Switch } from 'react-native';
import { useAuthStore } from '../../stores/authStore';
import { useUiStore } from '../../stores/uiStore';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { enabled, hasBiometrics, setBiometrics, staff } from './device';
import { configureAlerts, wantsAlerts } from './alerts';

export function Preferences() {
  const { colors: c, preference, setMode } = useTheme();
  const user = useAuthStore((s) => s.user);
  const [bio, setBio] = useState(false);
  const [supported, setSupported] = useState(false);
  const [alerts, setAlerts] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useUiStore((s) => s.showToast);
  useEffect(() => {
    if (!user) return;
    let active = true;
    if (staff(user)) {
      hasBiometrics().then((v) => active && setSupported(v));
      enabled(user)
        .then((v) => active && setBio(v))
        .catch(() => {});
    }
    wantsAlerts(user)
      .then((v) => active && setAlerts(v))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);
  if (!user) return null;
  const row = (
    title: string,
    note: string,
    checked: boolean,
    action: (v: boolean) => Promise<void>,
    available = true,
  ) => (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 16,
        borderTopColor: c.rule,
        borderTopWidth: 1,
        paddingVertical: 16,
      }}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: c.ink }}>
          {title}
        </Text>
        <Text
          style={{
            fontFamily: fonts.medium,
            fontSize: 13,
            color: c.muted,
            lineHeight: 19,
          }}
        >
          {note}
        </Text>
      </View>
      {available && (
        <Switch
          accessibilityLabel={title}
          disabled={busy}
          value={checked}
          thumbColor={checked ? c.paper : c.ink}
          trackColor={{ true: c.ink, false: c.shade }}
          onValueChange={(v) => {
            setBusy(true);
            action(v)
              .catch(() =>
                toast('Could not save this setting. Please try again.'),
              )
              .finally(() => setBusy(false));
          }}
        />
      )}
    </View>
  );
  return (
    <View
      style={{
        paddingHorizontal: 14,
        paddingTop: 17,
        borderTopColor: c.rule,
        borderTopWidth: 1,
      }}
    >
      <Text style={{ fontFamily: fonts.bold, fontSize: 15, color: c.ink }}>
        Appearance
      </Text>
      <View
        style={{
          flexDirection: 'row',
          backgroundColor: c.shade,
          padding: 4,
          borderRadius: 16,
          marginTop: 12,
          marginBottom: 17,
        }}
      >
        {(['system', 'light', 'dark'] as const).map((v) => (
          <Pressable
            key={v}
            accessibilityRole="radio"
            accessibilityState={{ checked: preference === v }}
            onPress={() => setMode(v)}
            style={{
              flex: 1,
              backgroundColor: preference === v ? c.paper : 'transparent',
              borderRadius: 12,
              paddingVertical: 12,
              alignItems: 'center',
            }}
          >
            <Text
              style={{
                fontFamily: fonts.bold,
                fontSize: 13,
                color: preference === v ? c.ink : c.muted,
                textTransform: 'capitalize',
              }}
            >
              {v}
            </Text>
          </Pressable>
        ))}
      </View>
      {staff(user) &&
        row(
          'Biometric unlock',
          supported
            ? 'Use a fingerprint or secure face scan when you return. Anyone enrolled on this phone can unlock your account.'
            : 'Use your password when you return. Set up strong biometrics in device settings to enable quick unlock.',
          bio,
          async (on) => {
            if (await setBiometrics(user, on)) setBio(on);
            else toast('Verification incomplete. Your setting is unchanged.');
          },
          supported,
        )}
      {Platform.OS !== 'web' &&
        row(
          'School notifications',
          'Get an alert when the app finds a new update.',
          alerts,
          async (on) => {
            if (await configureAlerts(user, on)) setAlerts(on);
            else toast('Allow notifications in your phone settings.');
          },
        )}
    </View>
  );
}
