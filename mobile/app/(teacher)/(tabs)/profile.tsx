import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuthStore } from '../../../src/stores/authStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import {
  Avatar,
  BottomSheet,
  Cell,
  CircleButton,
  Gap,
  Note,
  PageHead,
  Panel,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  Subtitle,
  ToggleRow,
  TourTarget,
} from '../../../src/components/ui';
import { TourReplayCard } from '../../../src/components/tour/AppTourOverlay';

export default function TeacherProfileScreen() {
  const router = useRouter();
  const { colors, isDark, toggleTheme } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const signOut = useAuthStore((s) => s.signOut);
  const [logoutOpen, setLogoutOpen] = useState(false);

  const schoolName = school?.school_name || user?.school_name || 'School Portal';

  return (
    <ScreenFrame hasBottomNav header={<PageHead title="Profile" />}>
      <View style={[styles.teacherId, { backgroundColor: colors.wash, borderColor: colors.rule }]}>
        <Avatar name={user?.full_name || 'Teacher'} photoUrl={user?.photo_url} size={52} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.name, { color: colors.ink }]}>{user?.full_name || 'Teacher'}</Text>
          <Text style={[styles.sub, { color: colors.muted }]}>@{user?.username}</Text>
          <Text style={[styles.sub, { color: colors.muted }]}>
            {[user?.subject_specialty, user?.form_class].filter(Boolean).join(' · ') || 'Teacher'}
          </Text>
        </View>
        <CircleButton
          icon="edit"
          accessibilityLabel="Edit profile"
          onPress={() => router.push('/(teacher)/edit-me' as any)}
        />
      </View>

      <TourReplayCard role="teacher" originRoute="/(teacher)/(tabs)/profile" />

      <Subtitle title="Teaching" />
      <Panel bordered style={{ paddingHorizontal: 14 }}>
        <Cell icon="activity" title="Live support" onPress={() => router.push('/(teacher)/live' as any)} />
        <TourTarget id="teacher.profile.reports">
          <Cell
            icon="trophy"
            title="Results & grades"
            borderTop
            onPress={() => router.push('/(teacher)/reports' as any)}
          />
        </TourTarget>
        <Cell
          icon="chart"
          title="Class analytics"
          borderTop
          onPress={() => router.push('/(teacher)/analytics' as any)}
        />
        <Cell
          icon="trend"
          title="Student progression"
          borderTop
          onPress={() => router.push('/(teacher)/progression' as any)}
        />
      </Panel>

      <Subtitle title="Account" />
      <Panel bordered style={{ paddingHorizontal: 14 }}>
        <Cell
          icon="book"
          title="Copilot memory"
          onPress={() => router.push('/(teacher)/copilot-memory' as any)}
        />
        <Cell
          icon="lock"
          title="Password"
          borderTop
          onPress={() => router.push('/(teacher)/password' as any)}
        />
        <ToggleRow
          title="Dark appearance"
          subtitle="Monochrome theme"
          value={isDark}
          onChange={() => toggleTheme()}
          borderTop
        />
        <Cell
          icon="wifi"
          title="Connection & updates"
          borderTop
          onPress={() => router.push('/(teacher)/system' as any)}
        />
      </Panel>

      <Gap size={18} />
      <SecondaryButton title="Sign out" icon="logout" onPress={() => setLogoutOpen(true)} />

      <BottomSheet
        visible={logoutOpen}
        title="Sign out?"
        medallionIcon="logout"
        onClose={() => setLogoutOpen(false)}
      >
        <Note plain text={`You can sign back in to ${schoolName} with your school account.`} />
        <PrimaryButton
          title="Sign out"
          icon="logout"
          onPress={async () => {
            setLogoutOpen(false);
            await signOut();
            router.replace('/(auth)/login');
          }}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setLogoutOpen(false)} />
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  teacherId: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
  },
  name: {
    fontFamily: fonts.bold,
    fontSize: 17,
  },
  sub: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    marginTop: 1,
  },
});
