import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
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
  AdminStatePill,
  Cell,
  DashHead,
  Deck,
  Icon,
  ScreenFrame,
  StatusBadge,
  Subtitle,
  TourTarget,
} from '../../../src/components/ui';
import { AdminOrbitCanvas } from '../../../src/components/art/AdminOrbitCanvas';
import { TourInviteCard } from '../../../src/components/tour/AppTourOverlay';
import { setNextNavIntent } from '../../../src/motion/navigationIntent';
import { StaggerItem } from '../../../src/motion/v11Motion';

export default function AdminHomeScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const { colors, isDark, isCompactWidth } = useTheme();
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
  const term = [school?.current_term, school?.academic_session].filter(Boolean).join(' · ') || 'First term · 2026/27';

  const refreshAll = () => {
    controlQ.refetch();
    examsQ.refetch();
    rosterQ.refetch();
    ceQ.refetch();
    logsQ.refetch();
  };

  const pushRoute = (dest: any) => {
    setNextNavIntent('push');
    router.push(dest);
  };

  const tabRoute = (dest: any) => {
    setNextNavIntent('tab');
    router.push(dest);
  };

  const visibleLiveExams = liveExams.slice(0, 3);

  return (
    <ScreenFrame
      hasBottomNav
      transitionKind="home"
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
          onPress={() => pushRoute('/(admin)/cloud')}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.accessHero,
            {
              backgroundColor: isDark ? '#232323' : '#141414',
              borderColor: isDark ? 'rgba(255,255,255,0.07)' : 'transparent',
              borderWidth: isDark ? 1 : 0,
              opacity: pressed ? 0.94 : 1,
            },
          ]}
        >
          <View style={styles.orbitPos} pointerEvents="none">
            <AdminOrbitCanvas size={isCompactWidth ? 176 : 204} paused={!isFocused} />
          </View>
          <StatusBadge
            onDark
            pulse={serverOnline}
            label={serverOnline ? 'Server online' : 'Server paused'}
          />
          <Text style={styles.heroDisplay}>
            {`${liveExams.length} live exam${liveExams.length === 1 ? '' : 's'}`}
          </Text>
          <Text style={styles.heroSmall}>
            {`${liveSittings} active sitting${liveSittings === 1 ? '' : 's'}`}
          </Text>
          <View style={styles.accessPill}>
            <Text style={styles.accessLinkText}>Manage access</Text>
            <Icon name="arrow-up-right" size={16} color="#111111" />
          </View>
        </Pressable>
      </TourTarget>

      <TourInviteCard role="admin" originRoute="/(admin)/(tabs)/home" />

      {/* 4 Action Shortcuts (.adActions: M063 admin stagger indices 0..3) */}
      <View style={styles.actionGrid}>
        {[
          { path: '/(admin)/live', icon: 'activity', label: 'Live support' },
          { path: '/(admin)/entrance', icon: 'grad', label: 'Entrance' },
          { path: '/(admin)/reports', icon: 'trophy', label: 'Results' },
          { path: '/(admin)/analytics', icon: 'chart', label: 'Analytics' },
        ].map((item, idx) => (
          <StaggerItem key={item.label} family="admin" index={idx} style={{ flex: 1 }}>
            <Pressable
              onPress={() => pushRoute(item.path)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.shortcutWrap,
                { opacity: pressed ? 0.72 : 1 },
              ]}
            >
              <View
                style={[
                  styles.shortcutTile,
                  isCompactWidth ? { width: 43, height: 43 } : null,
                  { backgroundColor: colors.wash },
                ]}
              >
                <Icon name={item.icon} size={21} color={colors.ink} />
              </View>
              <Text
                numberOfLines={2}
                style={[
                  styles.shortcutLabel,
                  isCompactWidth ? { fontSize: 10 } : null,
                  { color: colors.ink },
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          </StaggerItem>
        ))}
      </View>

      <Subtitle
        title="Needs review"
        actionLabel="Activity"
        onAction={() => pushRoute('/(admin)/logs')}
        style={styles.sectionHead}
      />
      <StaggerItem family="admin" index={4}>
        <Deck style={styles.adList}>
          <Cell
            left={
              <View style={[styles.adTile, { backgroundColor: colors.wash }]}>
                <Icon name="users" size={17} color={colors.ink} />
              </View>
            }
            title="Student approvals"
            subtitle={pendingCount > 0 ? 'Waiting for admission' : 'All registrations reviewed'}
            compact
            right={
              <View style={[styles.adCount, { backgroundColor: colors.wash }]}>
                <Text style={[styles.adCountText, { color: colors.ink }]}>{pendingCount}</Text>
              </View>
            }
            onPress={() => pushRoute('/(admin)/pending-list')}
          />
          <Cell
            left={
              <View style={[styles.adTile, { backgroundColor: colors.wash }]}>
                <Icon name="grad" size={17} color={colors.ink} />
              </View>
            }
            title="Entrance decisions"
            subtitle="Common Entrance"
            compact
            right={
              <View style={[styles.adCount, { backgroundColor: colors.wash }]}>
                <Text style={[styles.adCountText, { color: colors.ink }]}>{pendingApplicants}</Text>
              </View>
            }
            borderTop
            onPress={() => pushRoute('/(admin)/decisions')}
          />
          <Cell
            left={
              <View style={[styles.adTile, { backgroundColor: colors.wash }]}>
                <Icon name="shield" size={17} color={colors.ink} />
              </View>
            }
            title="Exam warnings"
            subtitle="Review by student or paper"
            compact
            right={
              <View style={[styles.adCount, { backgroundColor: colors.wash }]}>
                <Text style={[styles.adCountText, { color: colors.ink }]}>{warningsCount}</Text>
              </View>
            }
            borderTop
            onPress={() => pushRoute('/(admin)/warnings')}
          />
        </Deck>
      </StaggerItem>

      <Subtitle
        title="Live exams"
        onAction={() => tabRoute('/(admin)/(tabs)/papers')}
        style={styles.sectionHead}
      />
      {visibleLiveExams.length === 0 ? (
        <View style={[styles.zeroBlock, { backgroundColor: colors.wash }]}>
          <Icon name="pause" size={25} color={colors.ink} />
          <Text style={[styles.zeroTitle, { color: colors.ink }]}>No exams running</Text>
          <Text style={[styles.zeroSub, { color: colors.muted }]}>
            Start a prepared paper in Papers.
          </Text>
        </View>
      ) : (
        visibleLiveExams.map((e, idx) => (
          <StaggerItem key={e.id} family="admin" index={5 + idx}>
            <Pressable
              onPress={() => pushRoute({ pathname: '/(admin)/paper', params: { examId: String(e.id) } })}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.adPaper,
                idx > 0 ? { borderTopWidth: 1, borderTopColor: colors.rule } : null,
                { opacity: pressed ? 0.72 : 1 },
              ]}
            >
              <View style={[styles.adSheetIcon, { backgroundColor: colors.wash }]}>
                <Icon name={e.is_jamb ? 'layers' : 'doc'} size={20} color={colors.ink} />
              </View>
              <View style={styles.grow}>
                <Text style={[styles.adPaperTitle, { color: colors.ink }]} numberOfLines={1}>
                  {e.title}
                </Text>
                <Text style={[styles.adPaperSub, { color: colors.muted }]} numberOfLines={1}>
                  {`${e.target_class} · ${e.created_by_name || 'Chidi Eze'}`}
                </Text>
                <Text style={[styles.adPaperMeta, { color: colors.muted }]} numberOfLines={1}>
                  {`${e.question_count} question${e.question_count === 1 ? '' : 's'} · ${e.duration_minutes} min`}
                </Text>
              </View>
              <AdminStatePill active label="Live" />
            </Pressable>
          </StaggerItem>
        ))
      )}

      <Subtitle title="School" style={styles.sectionHead} />
      <StaggerItem family="admin" index={5 + visibleLiveExams.length}>
        <View style={styles.adStats}>
          {[
            {
              val: rosterQ.data?.students?.length ?? 0,
              label: 'Students',
              onPress: () => tabRoute('/(admin)/(tabs)/people'),
            },
            {
              val: rosterQ.data?.teachers?.length ?? 0,
              label: 'Teachers',
              onPress: () => tabRoute('/(admin)/(tabs)/people'),
            },
            {
              val: rosterQ.data?.classes?.length ?? 0,
              label: 'Classes',
              onPress: () => pushRoute('/(admin)/settings'),
            },
          ].map((st) => (
            <Pressable
              key={st.label}
              onPress={st.onPress}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.adStatBox,
                { backgroundColor: colors.wash, opacity: pressed ? 0.72 : 1 },
              ]}
            >
              <Text style={[styles.adStatVal, { color: colors.ink }]}>{st.val}</Text>
              <Text style={[styles.adStatLbl, { color: colors.muted }]}>{st.label}</Text>
            </Pressable>
          ))}
        </View>
      </StaggerItem>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  greeting: {
    fontFamily: fonts.bold,
    fontSize: 30,
    lineHeight: 35,
    letterSpacing: -1.8,
    marginTop: 10,
    marginBottom: 18,
  },
  accessHero: {
    borderRadius: 25,
    paddingTop: 21,
    paddingHorizontal: 19,
    paddingBottom: 19,
    overflow: 'hidden',
    position: 'relative',
    minHeight: 174,
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 10 },
    elevation: 4,
  },
  orbitPos: {
    position: 'absolute',
    right: -12,
    top: -12,
  },
  heroDisplay: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -1.5,
    marginTop: 13,
  },
  heroSmall: {
    color: '#c5c5c5',
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: 1,
  },
  accessPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#ffffff',
    paddingHorizontal: 15,
    paddingVertical: 11,
    borderRadius: 50,
    gap: 10,
    marginTop: 20,
  },
  accessLinkText: {
    color: '#111111',
    fontFamily: fonts.bold,
    fontSize: 12,
    letterSpacing: -0.18,
  },
  actionGrid: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 21,
    marginBottom: 15,
    marginHorizontal: -4,
  },
  shortcutWrap: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
  },
  shortcutTile: {
    width: 47,
    height: 47,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutLabel: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: -0.22,
    textAlign: 'center',
  },
  sectionHead: {
    marginTop: 18,
    marginBottom: 4,
  },
  adList: {
    borderRadius: 21,
    paddingVertical: 1,
    marginTop: 6,
    marginBottom: 8,
  },
  adTile: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adCount: {
    minWidth: 27,
    borderRadius: 30,
    paddingVertical: 5,
    paddingHorizontal: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adCountText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  adPaper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 16,
  },
  adSheetIcon: {
    width: 43,
    height: 49,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  adPaperTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    letterSpacing: -0.4,
    lineHeight: 20,
  },
  adPaperSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 2,
  },
  adPaperMeta: {
    fontFamily: fonts.medium,
    fontSize: 11,
    marginTop: 1,
  },
  zeroBlock: {
    alignItems: 'center',
    paddingVertical: 30,
    paddingHorizontal: 15,
    borderRadius: 21,
    marginVertical: 8,
  },
  zeroTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    marginTop: 10,
  },
  zeroSub: {
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: 4,
  },
  adStats: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
    marginBottom: 16,
  },
  adStatBox: {
    flex: 1,
    borderRadius: 18,
    paddingVertical: 15,
    paddingHorizontal: 12,
    gap: 4,
  },
  adStatVal: {
    fontFamily: fonts.bold,
    fontSize: 24,
    lineHeight: 28,
    letterSpacing: -1.4,
    fontVariant: ['tabular-nums'],
  },
  adStatLbl: {
    fontFamily: fonts.medium,
    fontSize: 11,
  },
});
