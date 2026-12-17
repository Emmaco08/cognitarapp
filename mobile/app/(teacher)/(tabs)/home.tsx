import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { fetchExams, fetchLiveSupport, fetchResults, fetchTeacherStudents } from '../../../src/api';
import { useAuthStore } from '../../../src/stores/authStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import { formatGreetingName, formatReadableDate, getTimeGreeting, hasTeacherCommonEntranceAccess } from '../../../src/utils/rbac';
import {
  BottomSheet,
  Cell,
  DashHead,
  GlassBox,
  GlassListSkeleton,
  Icon,
  Note,
  PaperStatePill,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  StatRow,
  Subtitle,
  TourTarget,
} from '../../../src/components/ui';
import { TeacherFolio } from '../../../src/components/art/TeacherFolio';
import { TourInviteCard } from '../../../src/components/tour/AppTourOverlay';
import { setNextNavIntent } from '../../../src/motion/navigationIntent';
import { EASE_IN_OUT, HeroTiltView, RiseView, StaggerItem } from '../../../src/motion/v11Motion';

const CREATE_METHODS = [
  { path: '/(teacher)/create', icon: 'edit', title: 'Blank paper', sub: 'Set your own questions' },
  { path: '/(teacher)/(tabs)/copilot', icon: 'activity', title: 'Copilot', sub: 'Plan a paper together' },
  { path: '/(teacher)/import', icon: 'upload', title: 'Import', sub: 'File or pasted text' },
  { path: '/(teacher)/jamb', icon: 'layers', title: 'JAMB CBT', sub: 'Mock or practice' },
];

export default function TeacherHomeScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const { colors, reduceMotion, isAppActive, isCompactWidth } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const [createOpen, setCreateOpen] = useState(false);

  const examsQ = useQuery({
    queryKey: ['teacher-exams'],
    queryFn: () => fetchExams(),
    refetchInterval: isFocused ? 45_000 : false,
  });
  const liveQ = useQuery({
    queryKey: ['live-support', 'teacher'],
    queryFn: () => fetchLiveSupport(),
    refetchInterval: isFocused ? 30_000 : false,
  });
  const studentsQ = useQuery({ queryKey: ['teacher-students'], queryFn: () => fetchTeacherStudents() });
  const resultsQ = useQuery({ queryKey: ['portal-results', 'teacher'], queryFn: () => fetchResults() });

  const exams = examsQ.data?.exams ?? [];
  const activeCount = exams.filter((e) => e.is_active).length;
  const liveSessions = liveQ.data?.sessions ?? [];
  const allPaused = liveSessions.length > 0 && liveSessions.every((s) => s.is_paused);
  const studentCount = studentsQ.data?.students?.length ?? 0;
  const resultsCount = resultsQ.data?.results?.length ?? 0;

  const firstName = formatGreetingName(user?.full_name, 'teacher');
  const subtitle = [user?.subject_specialty, user?.form_class].filter(Boolean).join(' · ') || 'Teacher';
  const term =
    [school?.current_term, school?.academic_session].filter(Boolean).join(' · ') ||
    school?.school_name ||
    'Current term';
  const hasCe = hasTeacherCommonEntranceAccess(user);

  const dotOp = useSharedValue(1);
  useEffect(() => {
    if (reduceMotion || !isFocused || !isAppActive) {
      dotOp.value = 1;
      return;
    }
    dotOp.value = withRepeat(
      withSequence(
        withTiming(0.24, { duration: 1000, easing: EASE_IN_OUT }),
        withTiming(1, { duration: 1000, easing: EASE_IN_OUT })
      ),
      -1,
      false
    );
  }, [reduceMotion, isFocused, isAppActive, dotOp]);

  const pulseDotStyle = useAnimatedStyle(() => ({ opacity: dotOp.value }));

  const refreshAll = async () => {
    await Promise.all([
      examsQ.refetch(),
      liveQ.refetch(),
      studentsQ.refetch(),
      resultsQ.refetch(),
    ]);
  };

  const openMethod = (path: string) => {
    setCreateOpen(false);
    setNextNavIntent(path.includes('/(tabs)/') ? 'tab' : 'push');
    router.push(path as any);
  };

  const recentExams = exams.slice(0, 3);
  const initialLoading = examsQ.isLoading && !examsQ.data;
  const failedStats = examsQ.isError || studentsQ.isError || resultsQ.isError || liveQ.isError;

  return (
    <ScreenFrame
      hasBottomNav
      transitionKind="home"
      onRefresh={refreshAll}
      header={
        <DashHead
          userName={user?.full_name || 'Teacher'}
          photoUrl={user?.photo_url}
          schoolName={school?.school_name || user?.school_name || 'School Portal'}
          subtitle={subtitle}
          onProfilePress={() => router.push('/(teacher)/(tabs)/profile')}
        />
      }
    >
      <RiseView y={15} duration={450} curve="css">
        <Text style={[styles.microDate, { color: colors.muted }]}>
          {formatReadableDate().toUpperCase()}
        </Text>
        <Text style={[styles.greeting, { color: colors.ink }]}>
          {`Good ${getTimeGreeting()}, ${firstName}.`}
        </Text>
      </RiseView>

      <HeroTiltView>
        <TourTarget id="teacher.home.hero">
          <View
            style={[
              styles.teachHero,
              isCompactWidth ? styles.teachHeroCompact : null,
            ]}
          >
            <View style={[styles.folioWrap, isCompactWidth && styles.folioCompact]} pointerEvents="none">
              <TeacherFolio width={isCompactWidth ? 65 : 88} paused={!isFocused} />
            </View>
            <View style={styles.heroBody}>
              <Text numberOfLines={2} style={styles.heroMicro}>{term.toUpperCase()}</Text>
              <Text style={[styles.heroTitle, isCompactWidth && styles.heroTitleCompact]}>
                Set an <Text style={[styles.accent, isCompactWidth && styles.accentCompact]}>exam.</Text>
              </Text>
              <PrimaryButton
                variant="inverted"
                pill
                compact
                title="Create exam"
                icon="plus"
                onPress={() => setCreateOpen(true)}
                style={styles.heroCta}
              />
            </View>
          </View>
        </TourTarget>
      </HeroTiltView>

      <TourInviteCard role="teacher" originRoute="/(teacher)/(tabs)/home" />

      {failedStats ? (
        <Note text="Some school data couldn't refresh. Figures may be out of date.">
          <SecondaryButton title="Try again" onPress={refreshAll} />
        </Note>
      ) : null}
      {initialLoading ? (
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, marginBottom: 4 }}>
          {['Live exams', 'Students', 'Results'].map((lbl) => (
            <View
              key={lbl}
              style={{
                flex: 1,
                borderRadius: 18,
                paddingVertical: 14,
                paddingHorizontal: 12,
                backgroundColor: colors.wash,
                gap: 6,
              }}
            >
              <GlassBox width={40} height={22} radius={7} tone="elevated" />
              <Text style={{ fontFamily: fonts.medium, fontSize: 11.5, color: colors.muted }}>
                {lbl}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <StatRow
          items={[
            {
              value: examsQ.data ? activeCount : '-',
              label: 'Live exams',
              onPress: () => {
                setNextNavIntent('tab');
                router.push('/(teacher)/(tabs)/papers');
              },
            },
            {
              value: studentsQ.data ? studentCount : '-',
              label: 'Students',
              onPress: () => {
                setNextNavIntent('tab');
                router.push('/(teacher)/(tabs)/classes');
              },
            },
            {
              value: resultsQ.data ? resultsCount : '-',
              label: 'Results',
              onPress: () => {
                setNextNavIntent('push');
                router.push('/(teacher)/reports' as any);
              },
            },
          ]}
        />
      )}

      <StaggerItem family="teacher" index={0}>
        <Pressable
          onPress={() => {
            setNextNavIntent('push');
            router.push('/(teacher)/live' as any);
          }}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.monitorLink,
            {
              backgroundColor: colors.paper,
              borderColor: colors.rule,
              opacity: pressed ? 0.78 : 1,
            },
          ]}
        >
          <View style={[styles.pulseBox, { backgroundColor: colors.wash }]}>
            <Icon name="activity" size={22} color={colors.ink} />
            <Animated.View
              style={[
                styles.pulseDotIndicator,
                { backgroundColor: colors.ink },
                pulseDotStyle,
              ]}
            />
          </View>
          <View style={styles.grow}>
            <Text style={[styles.monitorTitle, { color: colors.ink }]}>Live support</Text>
            {liveQ.isLoading && !liveQ.data ? (
              <GlassBox width={116} height={13} radius={5} style={{ marginTop: 4 }} />
            ) : (
              <Text style={[styles.monitorSub, { color: colors.muted }]}>
                {!liveQ.data ? 'Session count unavailable' : allPaused
                  ? 'All sessions paused'
                  : `${liveSessions.length} active session${liveSessions.length === 1 ? '' : 's'}`}
              </Text>
            )}
          </View>
          <Icon name="arrow-up-right" size={18} color={colors.ink} />
        </Pressable>
      </StaggerItem>

      <Subtitle
        title="Recent papers"
        onAction={() => {
          setNextNavIntent('tab');
          router.push('/(teacher)/(tabs)/papers');
        }}
        style={styles.sectionHead}
      />
      {initialLoading ? (
        <GlassListSkeleton rows={3} showAvatar={false} />
      ) : examsQ.isError && !examsQ.data ? (
        <Note text="Recent papers couldn't load." />
      ) : recentExams.length === 0 ? (
        <Note text="Create a blank paper, import questions, or build a JAMB mock to get started." />
      ) : (
        recentExams.map((p, idx) => (
          <StaggerItem key={p.id} family="teacher" index={idx + 1}>
            <Pressable
              onPress={() => {
                setNextNavIntent('push');
                router.push({ pathname: '/(teacher)/paper', params: { examId: String(p.id) } } as any);
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.paperTile,
                { borderBottomColor: colors.rule, opacity: pressed ? 0.72 : 1 },
              ]}
            >
              <View style={[styles.slab, { backgroundColor: colors.wash }]}>
                <Icon name={p.is_jamb ? 'layers' : 'doc'} size={20} color={colors.ink} />
              </View>
              <View style={styles.grow}>
                <Text style={[styles.paperTitle, { color: colors.ink }]} numberOfLines={1}>
                  {p.title}
                </Text>
                <Text style={[styles.paperSub, { color: colors.muted }]} numberOfLines={1}>
                  {`${p.target_class} · ${p.question_count} question${p.question_count === 1 ? '' : 's'} · ${p.duration_minutes} min`}
                </Text>
              </View>
              <PaperStatePill live={Boolean(p.is_active)} />
            </Pressable>
          </StaggerItem>
        ))
      )}

      <Subtitle title="Shortcuts" style={styles.sectionHead} />
      <View style={styles.duo}>
        <SecondaryButton
          title="Import"
          icon="upload"
          onPress={() => {
            setNextNavIntent('push');
            router.push('/(teacher)/import' as any);
          }}
          style={styles.shortcutBtn}
        />
        <SecondaryButton
          title="Analytics"
          icon="chart"
          onPress={() => {
            setNextNavIntent('push');
            router.push('/(teacher)/analytics' as any);
          }}
          style={styles.shortcutBtn}
        />
      </View>

      {/* Creation Methods Sheet (.methodGrid: first tile inverted ink) */}
      <BottomSheet
        visible={createOpen}
        title="Create an exam"
        onClose={() => setCreateOpen(false)}
      >
        <View style={styles.methodGrid}>
          {CREATE_METHODS.map((m, idx) => {
            const first = idx === 0;
            return (
              <Pressable
                key={m.title}
                onPress={() => openMethod(m.path)}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.methodTile,
                  {
                    backgroundColor: first ? colors.ink : colors.wash,
                    opacity: pressed ? 0.82 : 1,
                  },
                ]}
              >
                <Icon name={m.icon} size={23} color={first ? colors.paper : colors.ink} />
                <Text style={[styles.methodTitle, { color: first ? colors.paper : colors.ink }]}>
                  {m.title}
                </Text>
                <Text
                  style={[
                    styles.methodSub,
                    { color: first ? colors.paper : colors.muted, opacity: first ? 0.8 : 1 },
                  ]}
                >
                  {m.sub}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {hasCe ? (
          <Cell
            icon="grad"
            title="Common Entrance"
            onPress={() => openMethod('/(teacher)/entrance')}
          />
        ) : null}
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  microDate: {
    fontFamily: fonts.monoMedium,
    fontSize: 10.5,
    letterSpacing: 1.05,
    marginTop: 6,
    marginBottom: 4,
  },
  greeting: {
    fontFamily: fonts.bold,
    fontSize: 28,
    lineHeight: 33,
    letterSpacing: -1.35,
  },
  teachHero: {
    marginTop: 15,
    marginBottom: 14,
    borderRadius: 24,
    paddingVertical: 20,
    paddingHorizontal: 19,
    backgroundColor: '#141414',
    borderWidth: 1,
    borderColor: '#292929',
    overflow: 'hidden',
    position: 'relative',
    minHeight: 172,
    justifyContent: 'center',
  },
  teachHeroCompact: {
    padding: 15,
  },
  folioWrap: {
    position: 'absolute',
    right: 24,
    top: 29,
  },
  folioCompact: {
    right: 19,
    top: 43,
  },
  heroBody: {
    maxWidth: '64%',
    zIndex: 1,
  },
  heroMicro: {
    color: '#c5c5c5',
    fontFamily: fonts.monoMedium,
    fontSize: 10,
    letterSpacing: 0.9,
  },
  heroTitle: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 29,
    lineHeight: 34,
    letterSpacing: -1.5,
    marginTop: 9,
  },
  heroTitleCompact: {
    fontSize: 26,
    letterSpacing: -1.1,
  },
  accentCompact: {
    fontSize: 29,
  },
  accent: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontWeight: '400',
    fontSize: 32,
  },
  heroCta: {
    marginTop: 19,
    alignSelf: 'flex-start',
  },
  monitorLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 20,
    borderWidth: 1,
    marginTop: 13,
  },
  pulseBox: {
    width: 43,
    height: 43,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  pulseDotIndicator: {
    position: 'absolute',
    right: -2,
    top: 4,
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  monitorTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    letterSpacing: -0.4,
  },
  monitorSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 2,
  },
  sectionHead: {
    marginTop: 22,
    marginBottom: 4,
  },
  paperTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingVertical: 15,
    borderBottomWidth: 1,
  },
  slab: {
    width: 43,
    height: 43,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  paperTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    letterSpacing: -0.4,
    lineHeight: 21,
  },
  paperSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 3,
    letterSpacing: -0.1,
  },
  duo: {
    flexDirection: 'row',
    gap: 10,
  },
  shortcutBtn: {
    flex: 1,
    minHeight: 50,
  },
  methodGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 12,
  },
  methodTile: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 20,
    paddingVertical: 17,
    paddingHorizontal: 14,
    gap: 2,
  },
  methodTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    marginTop: 17,
    letterSpacing: -0.3,
  },
  methodSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 2,
  },
});
