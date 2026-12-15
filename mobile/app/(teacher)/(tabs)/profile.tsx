import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchLiveSupport } from '../../../src/api';
import { useAuthStore } from '../../../src/stores/authStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import {
  Avatar,
  BottomSheet,
  Cell,
  CircleButton,
  Deck,
  Gap,
  Note,
  PageHead,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  Subtitle,
  Tag,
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

  const liveQ = useQuery({
    queryKey: ['live-support', 'teacher'],
    queryFn: () => fetchLiveSupport(),
  });
  const liveCount = liveQ.data?.sessions?.length ?? 0;

  const schoolName = school?.school_name || user?.school_name || 'School Portal';

  return (
    <ScreenFrame hasBottomNav header={<PageHead title="Profile" />}>
      <View style={[styles.teacherId, { backgroundColor: colors.wash }]}>
        <Pressable
          onPress={() => router.push('/(teacher)/edit-me' as any)}
          accessibilityRole="button"
          accessibilityLabel="Edit profile"
        >
          <Avatar
            name={user?.full_name || 'Teacher'}
            photoUrl={user?.photo_url}
            size={62}
            invertedOnDark
          />
        </Pressable>
        <View style={styles.grow}>
          <Text style={[styles.name, { color: colors.ink }]} numberOfLines={1}>
            {user?.full_name || 'Teacher'}
          </Text>
          <Text style={[styles.sub, { color: colors.muted }]}>@{user?.username}</Text>
          <Text style={[styles.sub, { color: colors.muted }]} numberOfLines={1}>
            {[user?.subject_specialty, user?.form_class].filter(Boolean).join(' · ') || 'Teacher'}
          </Text>
        </View>
        <CircleButton
          icon="edit"
          size={39}
          iconSize={18}
          paperBg
          accessibilityLabel="Edit profile"
          onPress={() => router.push('/(teacher)/edit-me' as any)}
        />
      </View>

      <TourReplayCard role="teacher" originRoute="/(teacher)/(tabs)/profile" />

      <Subtitle title="Teaching" style={styles.sectionHead} />
      <Deck>
        <Cell
          icon="activity"
          title="Live support"
          compact
          right={<Tag label={String(liveCount)} />}
          onPress={() => router.push('/(teacher)/live' as any)}
        />
        <TourTarget id="teacher.profile.reports">
          <Cell
            icon="trophy"
            title="Results & grades"
            compact
            borderTop
            onPress={() => router.push('/(teacher)/reports' as any)}
          />
        </TourTarget>
        <Cell
          icon="chart"
          title="Class analytics"
          compact
          borderTop
          onPress={() => router.push('/(teacher)/analytics' as any)}
        />
        <Cell
          icon="trend"
          title="Student progression"
          compact
          borderTop
          onPress={() => router.push('/(teacher)/progression' as any)}
        />
        <Cell
          icon="layers"
          title="School tools"
          compact
          borderTop
          onPress={() => router.push('/(teacher)/workspace' as any)}
        />
      </Deck>

      <Subtitle title="Account" style={styles.sectionHead} />
      <Deck>
        <Cell
          icon="book"
          title="Copilot memory"
          compact
          onPress={() => router.push('/(teacher)/copilot-memory' as any)}
        />
        <Cell
          icon="lock"
          title="Password"
          compact
          borderTop
          onPress={() => router.push('/(teacher)/password' as any)}
        />
        <ToggleRow
          title="Dark appearance"
          value={isDark}
          onChange={() => toggleTheme()}
          borderTop
        />
        <Cell
          icon="wifi"
          title="Connection & updates"
          compact
          borderTop
          onPress={() => router.push('/(teacher)/system' as any)}
        />
      </Deck>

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
    borderRadius: 20,
    paddingVertical: 19,
    paddingHorizontal: 15,
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontFamily: fonts.bold,
    fontSize: 18,
    letterSpacing: -0.45,
  },
  sub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 2,
  },
  sectionHead: {
    marginTop: 22,
    marginBottom: 4,
  },
});
