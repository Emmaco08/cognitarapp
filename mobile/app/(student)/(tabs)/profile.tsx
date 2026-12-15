import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchStudentDashboard } from '../../../src/api';
import { useAuthStore } from '../../../src/stores/authStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import {
  Avatar,
  BottomSheet,
  Cell,
  Gap,
  Icon,
  Note,
  PageHead,
  Panel,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  Tag,
  ToggleRow,
  TourTarget,
} from '../../../src/components/ui';
import { TourReplayCard } from '../../../src/components/tour/AppTourOverlay';

export default function StudentProfileScreen() {
  const router = useRouter();
  const { colors, isDark, toggleTheme } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const signOut = useAuthStore((s) => s.signOut);

  const [schoolSheetOpen, setSchoolSheetOpen] = useState(false);
  const [logoutSheetOpen, setLogoutSheetOpen] = useState(false);

  const { data } = useQuery({
    queryKey: ['student-dashboard'],
    queryFn: fetchStudentDashboard,
  });

  const avg = data?.stats?.term_average;
  const schoolName = school?.school_name || user?.school_name || 'School Portal';
  const classDesc = [user?.class_name || user?.student_class, user?.specialisation]
    .filter(Boolean)
    .join(' · ') || 'Student';
  const term = [school?.current_term, school?.academic_session].filter(Boolean).join(' · ') || 'Current term';

  const confirmLogout = async () => {
    setLogoutSheetOpen(false);
    await signOut();
    router.replace('/(auth)/login');
  };

  return (
    <ScreenFrame hasBottomNav header={<PageHead title="Profile" />}>
      <TourTarget id="student.profile.top">
        <View style={[styles.profileTop, { backgroundColor: colors.wash, borderColor: colors.rule }]}>
          <Pressable
            onPress={() => router.push('/(student)/edit-me' as any)}
            accessibilityRole="button"
            accessibilityLabel="Edit profile"
            style={styles.avatarWrap}
          >
            <Avatar name={user?.full_name || 'Student'} photoUrl={user?.photo_url} size={82} />
            <View style={[styles.pencilBadge, { backgroundColor: colors.ink, borderColor: colors.wash }]}>
              <Icon name="edit" size={14} color={colors.paper} />
            </View>
          </Pressable>
          <Text style={[styles.userName, { color: colors.ink }]}>{user?.full_name || 'Student'}</Text>
          <Text style={[styles.username, { color: colors.muted }]}>@{user?.username || 'student'}</Text>
          <SecondaryButton
            title="Edit profile"
            compact
            onPress={() => router.push('/(student)/edit-me' as any)}
            style={{ marginTop: 14, alignSelf: 'center' }}
          />
        </View>
      </TourTarget>

      <TourReplayCard role="student" originRoute="/(student)/(tabs)/profile" />

      <Panel bordered style={styles.group}>
        <Cell
          icon="grad"
          title={schoolName}
          subtitle={`${classDesc} · ${school?.current_term || 'Term'}`}
          onPress={() => setSchoolSheetOpen(true)}
        />
        <Cell
          icon="trend"
          title="Academic standing"
          right={<Tag label={avg !== null && avg !== undefined ? `${Math.round(avg)}%` : 'Pending'} />}
          borderTop
          onPress={() => router.push('/(student)/summary' as any)}
        />
      </Panel>

      <Gap size={12} />

      <Panel bordered style={styles.group}>
        <Cell
          icon="lock"
          title="Password"
          onPress={() => router.push('/(student)/password' as any)}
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
          onPress={() => router.push('/(student)/system' as any)}
        />
      </Panel>

      <Gap size={16} />

      <Pressable
        onPress={() => setLogoutSheetOpen(true)}
        accessibilityRole="button"
        style={styles.signOutBtn}
      >
        <Icon name="logout" size={18} color={colors.ink} />
        <Text style={[styles.signOutText, { color: colors.ink }]}>Sign out</Text>
      </Pressable>

      {/* My School Sheet */}
      <BottomSheet
        visible={schoolSheetOpen}
        title="My school"
        onClose={() => setSchoolSheetOpen(false)}
      >
        <Panel bordered style={styles.group}>
          <Cell icon="grad" title={schoolName} subtitle={`School ID · ${school?.school_code || user?.school_code}`} />
          <Cell icon="book" title={classDesc} subtitle={term} borderTop />
        </Panel>
        <Gap size={16} />
        <PrimaryButton title="Done" icon="check" onPress={() => setSchoolSheetOpen(false)} />
      </BottomSheet>

      {/* Sign Out Confirmation Sheet */}
      <BottomSheet
        visible={logoutSheetOpen}
        title="Sign out?"
        medallionIcon="logout"
        onClose={() => setLogoutSheetOpen(false)}
      >
        <Note plain text={`You can sign back in to ${schoolName} with your school account.`} />
        <PrimaryButton title="Sign out" icon="logout" onPress={confirmLogout} />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setLogoutSheetOpen(false)} />
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  profileTop: {
    borderRadius: 24,
    borderWidth: 1,
    paddingVertical: 24,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  avatarWrap: {
    position: 'relative',
    marginBottom: 12,
  },
  pencilBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userName: {
    fontFamily: fonts.bold,
    fontSize: 22,
    letterSpacing: -0.8,
  },
  username: {
    fontFamily: fonts.monoRegular,
    fontSize: 13,
    marginTop: 4,
  },
  group: {
    paddingVertical: 2,
    paddingHorizontal: 14,
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 50,
  },
  signOutText: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
});
