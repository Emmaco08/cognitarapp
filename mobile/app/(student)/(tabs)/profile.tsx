import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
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
  MiniGroup,
  Note,
  PageHead,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  Tag,
  TourTarget,
} from '../../../src/components/ui';
import { ProfilePrintField } from '../../../src/components/art/ProfilePrintField';
import { TourReplayCard } from '../../../src/components/tour/AppTourOverlay';
import { EASE_CSS, SealView, StaggerItem } from '../../../src/motion/v11Motion';
import { setNextNavIntent } from '../../../src/motion/navigationIntent';

export default function StudentProfileScreen() {
  const router = useRouter();
  const { colors, isDark, toggleTheme, reduceMotion, isShortHeight } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const signOut = useAuthStore((s) => s.signOut);

  const [schoolSheetOpen, setSchoolSheetOpen] = useState(false);
  const [logoutSheetOpen, setLogoutSheetOpen] = useState(false);

  const thumbX = useSharedValue(isDark ? 20 : 0);
  useEffect(() => {
    thumbX.value = reduceMotion
      ? isDark
        ? 20
        : 0
      : withTiming(isDark ? 20 : 0, { duration: 300, easing: EASE_CSS });
  }, [isDark, reduceMotion, thumbX]);

  const thumbAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: thumbX.value }],
  }));

  const { data } = useQuery({
    queryKey: ['student-dashboard'],
    queryFn: fetchStudentDashboard,
  });

  const avg = data?.stats?.term_average;
  const schoolName = school?.school_name || user?.school_name || 'School Portal';
  const classDesc =
    [user?.class_name || user?.student_class, user?.specialisation]
      .filter(Boolean)
      .join(' · ') || 'Student';
  const term =
    [school?.current_term, school?.academic_session].filter(Boolean).join(' · ') ||
    'Current term';

  const confirmLogout = async () => {
    setLogoutSheetOpen(false);
    setNextNavIntent('tab');
    await signOut();
    router.replace('/(auth)/login');
  };

  const pushTo = (path: string) => {
    setNextNavIntent('push');
    router.push(path as any);
  };

  const avatarSize = isShortHeight ? 75 : 90;

  return (
    <ScreenFrame
      hasBottomNav
      header={
        <PageHead title="Profile" />
      }
    >
      <TourTarget id="student.profile.top">
        <View style={styles.profileTop}>
          <ProfilePrintField height={isShortHeight ? 92 : 105} />
          <SealView variant="seal" duration={710}>
            <Pressable
              onPress={() => pushTo('/(student)/edit-me')}
              accessibilityRole="button"
              accessibilityLabel="Edit profile"
              style={[
                styles.profilePhotoRing,
                {
                  borderColor: colors.rule,
                  backgroundColor: colors.paper,
                },
              ]}
            >
              <Avatar
                name={user?.full_name || 'Student'}
                photoUrl={user?.photo_url}
                size={avatarSize}
              />
              <View
                style={[
                  styles.pencilBadge,
                  { backgroundColor: colors.ink, borderColor: colors.paper },
                ]}
              >
                <Icon name="edit" size={14} color={colors.paper} />
              </View>
            </Pressable>
          </SealView>
          <Text style={[styles.userName, { color: colors.ink }]}>
            {user?.full_name || 'Student'}
          </Text>
          <Text style={[styles.username, { color: colors.muted }]}>
            @{user?.username || 'student'}
          </Text>
          <Pressable
            onPress={() => pushTo('/(student)/edit-me')}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.editBtn,
              {
                borderColor: colors.rule,
                backgroundColor: colors.paper,
                opacity: pressed ? 0.65 : 1,
              },
            ]}
          >
            <Text style={[styles.editBtnText, { color: colors.ink }]}>Edit profile</Text>
          </Pressable>
        </View>
      </TourTarget>

      <TourReplayCard role="student" originRoute="/(student)/(tabs)/profile" />

      <StaggerItem family="student" index={0}>
        <MiniGroup>
          <Cell
            compact
            paperIcon
            icon="grad"
            title={schoolName}
            subtitle={`${classDesc} · ${school?.current_term || 'First term'}`}
            onPress={() => setSchoolSheetOpen(true)}
          />
          <Cell
            compact
            paperIcon
            icon="trend"
            title="Academic standing"
            right={
              <Tag
                paperBg
                label={avg !== null && avg !== undefined ? `${Math.round(avg)}%` : 'Pending'}
              />
            }
            borderTop
            onPress={() => pushTo('/(student)/summary')}
          />
        </MiniGroup>
      </StaggerItem>

      <StaggerItem family="student" index={1}>
        <MiniGroup>
          <Cell
            compact
            paperIcon
            icon="lock"
            title="Password"
            onPress={() => pushTo('/(student)/password')}
          />
          <Pressable
            onPress={toggleTheme}
            accessibilityRole="switch"
            accessibilityState={{ checked: isDark }}
            style={[styles.darkRow, { borderColor: colors.rule }]}
          >
            <View style={[styles.moonTile, { backgroundColor: colors.paper }]}>
              <Text style={[styles.moonGlyph, { color: colors.ink }]}>◐</Text>
            </View>
            <Text style={[styles.darkTitle, { color: colors.ink }]}>Dark appearance</Text>
            <View
              style={[
                styles.switchTrack,
                {
                  backgroundColor: isDark ? colors.ink : colors.shade,
                  borderColor: colors.shade,
                },
              ]}
            >
              <Animated.View
                style={[
                  styles.switchThumb,
                  { backgroundColor: colors.paper },
                  thumbAnimStyle,
                ]}
              />
            </View>
          </Pressable>
          <Cell
            compact
            paperIcon
            icon="wifi"
            title="Connection & updates"
            right={<Tag paperBg label="Update" />}
            onPress={() => pushTo('/(student)/system')}
          />
        </MiniGroup>
      </StaggerItem>

      <Pressable
        onPress={() => setLogoutSheetOpen(true)}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.signOutBtn,
          { backgroundColor: colors.wash, opacity: pressed ? 0.72 : 1 },
        ]}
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
        <MiniGroup>
          <Cell
            compact
            paperIcon
            icon="grad"
            title={schoolName}
            subtitle={`School ID · ${school?.school_code || user?.school_code}`}
          />
          <Cell compact paperIcon icon="book" title={classDesc} subtitle={term} borderTop />
        </MiniGroup>
        <Gap size={12} />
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
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 12,
    position: 'relative',
    overflow: 'hidden',
  },
  profilePhotoRing: {
    padding: 5,
    borderWidth: 1,
    borderRadius: 999,
    position: 'relative',
  },
  pencilBadge: {
    position: 'absolute',
    right: 0,
    bottom: 1,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userName: {
    fontFamily: fonts.bold,
    fontSize: 25,
    letterSpacing: -1.1,
    marginTop: 13,
  },
  username: {
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: 3,
  },
  editBtn: {
    paddingVertical: 10,
    paddingHorizontal: 21,
    borderRadius: 28,
    borderWidth: 1,
    marginTop: 12,
  },
  editBtnText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    letterSpacing: -0.2,
  },
  darkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 60,
    borderTopWidth: 1,
    borderBottomWidth: 1,
  },
  moonTile: {
    width: 36,
    height: 36,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moonGlyph: {
    fontSize: 19,
  },
  darkTitle: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 14,
    letterSpacing: -0.3,
  },
  switchTrack: {
    width: 48,
    height: 28,
    borderRadius: 25,
    padding: 3,
    borderWidth: 1,
  },
  switchThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 54,
    borderRadius: 20,
    marginTop: 2,
  },
  signOutText: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
});
