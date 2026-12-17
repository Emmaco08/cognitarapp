import { AdminRetry } from '../../../src/components/admin/AdminRetry';
import React, { useEffect, useState } from 'react';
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
import { formatGreetingName, getTimeGreeting } from '../../../src/utils/rbac';
import {
  AdminStatePill,
  Cell,
  DashHead,
  Deck,
  GlassBox,
  GlassHeroCardSkeleton,
  GlassListSkeleton,
  Icon,
  ScreenFrame,
  StatusBadge,
  Subtitle,
  TourTarget,
} from '../../../src/components/ui';
import { AdminOrbitCanvas } from '../../../src/components/art/AdminOrbitCanvas';
import { TourInviteCard } from '../../../src/components/tour/AppTourOverlay';
import { setNextNavIntent } from '../../../src/motion/navigationIntent';
import { HeroTiltView, StaggerItem } from '../../../src/motion/v11Motion';

import { isGradedAttempt } from '../../../src/components/admin/entrance';

export default function AdminHomeScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const { colors, isDark, isCompactWidth } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);

  // Defer Skia torus canvas by 1 animation frame so Login -> Home transition stays 60 FPS
  const [orbitReady, setOrbitReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setOrbitReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const controlQ = useQuery({
    queryKey: ['admin-control'],
    queryFn: fetchPortalControl,
    refetchInterval: isFocused ? 45_000 : false,
  });
  const examsQ = useQuery({
    queryKey: ['admin-exams'],
    queryFn: () => fetchExams(),
    refetchInterval: isFocused ? 45_000 : false,
  });
  const rosterQ = useQuery({ queryKey: ['admin-roster'], queryFn: () => fetchRoster() });
  const ceQ = useQuery({ queryKey: ['admin-ce'], queryFn: () => fetchCommonEntrance() });
  const logsQ = useQuery({ queryKey: ['admin-warnings'], queryFn: () => fetchLogs('warnings') });

  const heroLoading = (controlQ.isLoading && !controlQ.data) || (examsQ.isLoading && !examsQ.data);
  const examsLoading = examsQ.isLoading && !examsQ.data;
  const control = controlQ.data;
  const serverOnline = control?.portal_enabled === true;
  const unavailable = [controlQ, examsQ, rosterQ, ceQ, logsQ].filter((q) => q.isError || q.isPaused);
  const noControl = !control || controlQ.isError || controlQ.isPaused;
  const noExams = !examsQ.data || examsQ.isError || examsQ.isPaused;
  const noRoster = !rosterQ.data || rosterQ.isError || rosterQ.isPaused;
  const liveExams = (examsQ.data?.exams ?? []).filter((e) => e.is_active && !e.deactivated);
  const liveSittings = control?.live_sittings_count ?? 0;
  const pendingCount = rosterQ.data?.pending?.length ?? control?.pending_students_count ?? 0;
  const pendingApplicants = (ceQ.data?.applicants ?? []).filter((a) => isGradedAttempt(a) && a.status === 'pending').length;
  const warningsCount = logsQ.data?.warning_logs?.length ?? 0;

  const isSuperAdmin = Boolean(user?.is_super_admin);
  const schoolLabel = school?.school_name || user?.school_name || 'School Portal';
  const displayName = isSuperAdmin ? schoolLabel : user?.full_name || user?.username || 'Admin';
  const greetingName = isSuperAdmin
    ? 'Admin'
    : formatGreetingName(user?.full_name || user?.username, 'admin');
  const term =
    [school?.current_term, school?.academic_session].filter(Boolean).join(' · ') || 'First term · 2026/27';

  const refreshAll = async () => {
    await Promise.all([
      controlQ.refetch(),
      examsQ.refetch(),
      rosterQ.refetch(),
      ceQ.refetch(),
      logsQ.refetch(),
    ]);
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
      onRefresh={refreshAll}
      header={
        <DashHead
          userName={displayName}
          photoUrl={user?.photo_url}
          schoolName={isSuperAdmin ? schoolLabel : `${displayName} · ${schoolLabel}`}
          subtitle={term}
          onProfilePress={() => tabRoute('/(admin)/(tabs)/profile')}
        />
      }
    >
      <Text style={[styles.greeting, { color: colors.ink }]}>
        {`Good ${getTimeGreeting()}, ${greetingName}.`}
      </Text>

      <TourTarget id="admin.home.hero">
        {heroLoading ? (
          <GlassHeroCardSkeleton height={188} label="Loading school status" />
        ) : (
          <HeroTiltView>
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
              {orbitReady ? (
                <View style={[styles.orbitPos, isCompactWidth && { right: -24, top: 2 }]} pointerEvents="none">
                  <AdminOrbitCanvas size={isCompactWidth ? 144 : 204} paused={!isFocused} />
                </View>
              ) : null}
              <StatusBadge
                onDark
                pulse={!noControl && serverOnline}
                label={noControl ? 'Server status unknown' : serverOnline ? 'Server online' : 'Server paused'}
              />
              <Text style={[styles.heroDisplay, isCompactWidth && { fontSize: 26, lineHeight: 30 }]}>
                {noExams ? 'Exams unavailable' : `${liveExams.length} live exam${liveExams.length === 1 ? '' : 's'}`}
              </Text>
              <Text style={styles.heroSmall}>
                {noControl ? 'Sittings unavailable' : `${liveSittings} active sitting${liveSittings === 1 ? '' : 's'}`}
              </Text>
              <View style={styles.accessPill}>
                <Text style={styles.accessLinkText}>Manage access</Text>
                <Icon name="arrow-up-right" size={16} color="#111111" />
              </View>
            </Pressable>
          </HeroTiltView>
        )}
      </TourTarget>

      {unavailable.length > 0 ? (
        <AdminRetry
          title="Some updates are unavailable"
          message="Reconnect to check the latest school activity."
          busy={unavailable.some((q) => q.isFetching)}
          retry={() => Promise.all(unavailable.map((q) => q.refetch()))}
        />
      ) : null}
      <TourInviteCard role="admin" originRoute="/(admin)/(tabs)/home" />

      {/* Constant 4-tile navigation grid renders immediately without waiting for network */}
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
            subtitle={
              rosterQ.isLoading && !rosterQ.data
                ? 'Checking registrations...'
                : noRoster
                ? 'Registration status unavailable'
                : pendingCount > 0
                ? 'Waiting for admission'
                : 'All registrations reviewed'
            }
            compact
            right={
              rosterQ.isLoading && !rosterQ.data ? (
                <GlassBox width={30} height={24} radius={12} />
              ) : (
                <View style={[styles.adCount, { backgroundColor: colors.wash }]}>
                  <Text style={[styles.adCountText, { color: colors.ink }]}>{noRoster ? '?' : pendingCount}</Text>
                </View>
              )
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
              ceQ.isLoading && !ceQ.data ? (
                <GlassBox width={30} height={24} radius={12} />
              ) : (
                <View style={[styles.adCount, { backgroundColor: colors.wash }]}>
                  <Text style={[styles.adCountText, { color: colors.ink }]}>{ceQ.isError || ceQ.isPaused ? '?' : pendingApplicants}</Text>
                </View>
              )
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
              logsQ.isLoading && !logsQ.data ? (
                <GlassBox width={30} height={24} radius={12} />
              ) : (
                <View style={[styles.adCount, { backgroundColor: colors.wash }]}>
                  <Text style={[styles.adCountText, { color: colors.ink }]}>{logsQ.isError || logsQ.isPaused ? '?' : warningsCount}</Text>
                </View>
              )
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
      {examsLoading ? (
        <GlassListSkeleton rows={2} framed={false} leading="paper" threeLines label="Loading live exams" />
      ) : noExams ? (
        <AdminRetry title="Live exams unavailable" retry={examsQ.refetch} busy={examsQ.isFetching} />
      ) : visibleLiveExams.length === 0 ? (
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
                  {[e.target_class, e.created_by_name].filter(Boolean).join(' · ') || 'School paper'}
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
              {rosterQ.isLoading && !rosterQ.data ? (
                <GlassBox width={40} height={24} radius={7} tone="elevated" style={{ marginBottom: 4 }} />
              ) : (
                <Text style={[styles.adStatVal, { color: colors.ink }]}>{noRoster ? '?' : st.val}</Text>
              )}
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
    fontSize: 30,
    lineHeight: 33,
    letterSpacing: -1.6,
    marginTop: 12,
    maxWidth: '72%',
  },
  heroSmall: {
    color: 'rgba(255,255,255,0.68)',
    fontFamily: fonts.medium,
    fontSize: 13.5,
    marginTop: 4,
  },
  accessPill: {
    marginTop: 18,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#ffffff',
    borderRadius: 30,
    paddingHorizontal: 15,
    paddingVertical: 9,
  },
  accessLinkText: {
    color: '#111111',
    fontFamily: fonts.bold,
    fontSize: 13.5,
  },
  actionGrid: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 20,
    marginBottom: 6,
  },
  shortcutWrap: {
    alignItems: 'center',
    gap: 7,
  },
  shortcutTile: {
    width: 54,
    height: 54,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutLabel: {
    fontFamily: fonts.semibold,
    fontSize: 11.5,
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  sectionHead: {
    marginTop: 18,
    marginBottom: 6,
  },
  adList: {
    borderRadius: 21,
  },
  adTile: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adCount: {
    minWidth: 28,
    height: 26,
    borderRadius: 13,
    paddingHorizontal: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adCountText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    fontVariant: ['tabular-nums'],
  },
  adPaper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 15,
  },
  adSheetIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  adPaperTitle: {
    fontFamily: fonts.bold,
    fontSize: 15.5,
    letterSpacing: -0.35,
  },
  adPaperSub: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    marginTop: 3,
  },
  adPaperMeta: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    marginTop: 2,
  },
  zeroBlock: {
    alignItems: 'center',
    paddingVertical: 28,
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
    textAlign: 'center',
  },
  adStats: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
    marginBottom: 14,
  },
  adStatBox: {
    flex: 1,
    borderRadius: 19,
    paddingVertical: 16,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  adStatVal: {
    fontFamily: fonts.bold,
    fontSize: 22,
    letterSpacing: -0.9,
    fontVariant: ['tabular-nums'],
  },
  adStatLbl: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 4,
  },
});
