import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  fetchCommonEntrance,
  fetchExams,
  fetchLogs,
  fetchPortalControl,
  fetchRoster,
} from '../../../src/api';
import { useAuthStore } from '../../../src/stores/authStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import { getTimeGreeting } from '../../../src/utils/rbac';
import {
  Cell,
  DashHead,
  Icon,
  Note,
  Panel,
  ScreenFrame,
  StatRow,
  StatusBadge,
  Subtitle,
  Tag,
  TourTarget,
} from '../../../src/components/ui';
import { AdminOrbit } from '../../../src/components/art/SignatureMotif';
import { TourInviteCard } from '../../../src/components/tour/AppTourOverlay';

export default function AdminHomeScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);

  const controlQ = useQuery({ queryKey: ['admin-control'], queryFn: fetchPortalControl });
  const examsQ = useQuery({ queryKey: ['admin-exams'], queryFn: () => fetchExams() });
  const rosterQ = useQuery({ queryKey: ['admin-roster'], queryFn: () => fetchRoster() });
  const ceQ = useQuery({ queryKey: ['admin-ce'], queryFn: () => fetchCommonEntrance() });
  const logsQ = useQuery({ queryKey: ['admin-warnings'], queryFn: () => fetchLogs('warnings') });

  const control = controlQ.data;
  const serverOnline = control?.portal_enabled !== false;
  const liveExams = (examsQ.data?.exams ?? []).filter((e) => e.is_active);
  const liveSittings = control?.live_sittings_count ?? 0;
  const pendingCount = rosterQ.data?.pending?.length ?? control?.pending_students_count ?? 0;
  const pendingApplicants = (ceQ.data?.applicants ?? []).filter((a) => a.status === 'pending').length;
  const warningsCount = logsQ.data?.warning_logs?.length ?? 0;

  const firstName = (user?.full_name || 'Admin').trim().split(/\s+/)[0];
  const term = [school?.current_term, school?.academic_session].filter(Boolean).join(' · ') || 'Current term';

  const refreshAll = () => {
    controlQ.refetch();
    examsQ.refetch();
    rosterQ.refetch();
    ceQ.refetch();
    logsQ.refetch();
  };

  return (
    <ScreenFrame
      hasBottomNav
      refreshing={controlQ.isFetching || examsQ.isFetching}
      onRefresh={refreshAll}
      header={
        <DashHead
          userName={user?.full_name || 'Admin'}
          photoUrl={user?.photo_url}
          schoolName={school?.school_name || user?.school_name || 'School Portal'}
          subtitle={term}
          onProfilePress={() => router.push('/(admin)/(tabs)/profile')}
        />
      }
    >
      <Text style={[styles.greeting, { color: colors.ink }]}>
        {`Good ${getTimeGreeting()}, ${firstName}.`}
      </Text>

      <TourTarget id="admin.home.hero">
        <Pressable
          onPress={() => router.push('/(admin)/cloud' as any)}
          accessibilityRole="button"
          style={[
            styles.accessHero,
            {
              backgroundColor: colors.heroBg,
              borderColor: colors.heroBorder,
              borderWidth: isDark ? 1 : 0,
            },
          ]}
        >
          <View style={styles.orbitPos} pointerEvents="none">
            <AdminOrbit size={166} />
          </View>
          <StatusBadge onDark label={serverOnline ? 'Server online' : 'Server paused'} />
          <Text style={styles.heroDisplay}>
            {liveExams.length} live exam{liveExams.length === 1 ? '' : 's'}
          </Text>
          <Text style={styles.heroSmall}>
            {liveSittings} active sitting{liveSittings === 1 ? '' : 's'}
          </Text>
          <View style={styles.accessPill}>
            <Text style={styles.accessLinkText}>Manage access</Text>
            <Icon name="arrow-up-right" size={16} color="#141414" />
          </View>
        </Pressable>
      </TourTarget>

      <TourInviteCard role="admin" originRoute="/(admin)/(tabs)/home" />

      {/* 4 Action Shortcuts */}
      <View style={styles.actionGrid}>
        {[
          { path: '/(admin)/live', icon: 'activity', label: 'Live support' },
          { path: '/(admin)/entrance', icon: 'grad', label: 'Entrance' },
          { path: '/(admin)/reports', icon: 'trophy', label: 'Results' },
          { path: '/(admin)/analytics', icon: 'chart', label: 'Analytics' },
        ].map((item) => (
          <Pressable
            key={item.label}
            onPress={() => router.push(item.path as any)}
            accessibilityRole="button"
            style={styles.shortcutWrap}
          >
            <View style={[styles.shortcutTile, { backgroundColor: colors.wash }]}>
              <Icon name={item.icon} size={21} color={colors.ink} />
            </View>
            <Text numberOfLines={2} style={[styles.shortcutLabel, { color: colors.ink }]}>
              {item.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <Subtitle
        title="Needs review"
        actionLabel="Activity"
        onAction={() => router.push('/(admin)/logs' as any)}
      />
      <Panel bordered style={{ paddingHorizontal: 14 }}>
        <Cell
          icon="users"
          title="Student approvals"
          subtitle={pendingCount > 0 ? 'Waiting for admission' : 'All registrations reviewed'}
          right={
            <View style={[styles.countCircle, { backgroundColor: colors.wash }]}>
              <Text style={[styles.countCircleText, { color: colors.ink }]}>{pendingCount}</Text>
            </View>
          }
          onPress={() => router.push('/(admin)/pending-list' as any)}
        />
        <Cell
          icon="grad"
          title="Entrance decisions"
          subtitle="Common Entrance"
          right={
            <View style={[styles.countCircle, { backgroundColor: colors.wash }]}>
              <Text style={[styles.countCircleText, { color: colors.ink }]}>{pendingApplicants}</Text>
            </View>
          }
          borderTop
          onPress={() => router.push('/(admin)/decisions' as any)}
        />
        <Cell
          icon="shield"
          title="Exam warnings"
          subtitle="Review by student or paper"
          right={
            <View style={[styles.countCircle, { backgroundColor: colors.wash }]}>
              <Text style={[styles.countCircleText, { color: colors.ink }]}>{warningsCount}</Text>
            </View>
          }
          borderTop
          onPress={() => router.push('/(admin)/warnings' as any)}
        />
      </Panel>

      <Subtitle title="Live exams" onAction={() => router.push('/(admin)/(tabs)/papers')} />
      {liveExams.length === 0 ? (
        <Note title="No exams running" text="Start a prepared paper in Papers." />
      ) : (
        liveExams.slice(0, 3).map((e, idx) => (
          <Cell
            key={e.id}
            icon={e.is_jamb ? 'layers' : 'doc'}
            title={e.title}
            subtitle={`${e.target_class} · ${e.question_count} questions · ${e.duration_minutes} min`}
            right={<Tag label="Live" inverted />}
            borderTop={idx > 0}
            onPress={() =>
              router.push({ pathname: '/(admin)/paper', params: { examId: String(e.id) } } as any)
            }
          />
        ))
      )}

      <Subtitle title="School" />
      <StatRow
        items={[
          {
            value: rosterQ.data?.students?.length ?? 0,
            label: 'Students',
            onPress: () => router.push('/(admin)/(tabs)/people'),
          },
          {
            value: rosterQ.data?.teachers?.length ?? 0,
            label: 'Teachers',
            onPress: () => router.push('/(admin)/(tabs)/people'),
          },
          {
            value: rosterQ.data?.classes?.length ?? 0,
            label: 'Classes',
            onPress: () => router.push('/(admin)/settings' as any),
          },
        ]}
      />
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  greeting: {
    fontFamily: fonts.bold,
    fontSize: 29,
    lineHeight: 35,
    letterSpacing: -1.35,
    marginTop: 4,
  },
  accessHero: {
    marginTop: 16,
    borderRadius: 26,
    padding: 21,
    overflow: 'hidden',
    position: 'relative',
    minHeight: 178,
    justifyContent: 'center',
  },
  orbitPos: {
    position: 'absolute',
    right: -18,
    top: 4,
    opacity: 0.9,
  },
  heroDisplay: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 28,
    letterSpacing: -1.2,
    marginTop: 14,
  },
  heroSmall: {
    color: '#d1d1d1',
    fontFamily: fonts.medium,
    fontSize: 13.5,
    marginTop: 4,
  },
  accessPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#ffffff',
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 24,
    gap: 7,
    marginTop: 18,
  },
  accessLinkText: {
    color: '#141414',
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  actionGrid: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 16,
  },
  shortcutWrap: {
    flex: 1,
    alignItems: 'center',
    gap: 7,
  },
  shortcutTile: {
    width: 54,
    height: 54,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutLabel: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    letterSpacing: -0.25,
    textAlign: 'center',
  },
  countCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countCircleText: {
    fontFamily: fonts.monoSemiBold,
    fontSize: 12,
  },
});
