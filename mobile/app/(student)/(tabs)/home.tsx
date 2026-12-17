import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { ExamItem, fetchStudentDashboard } from '../../../src/api';
import { EntryFeedback } from '../../../src/components/entry/EntryFeedback';
import { answerProgress, homePapers, portalIssue, resultPreview } from '../../../src/utils/entry';
import { useAuthStore } from '../../../src/stores/authStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import { formatGreetingName, formatReadableDate, getTimeGreeting } from '../../../src/utils/rbac';
import {
  BottomSheet,
  Cell,
  DashHead,
  GlassBox,
  GlassHeroCardSkeleton,
  GlassListSkeleton,
  Icon,
  Note,
  PrimaryButton,
  ProgressBar,
  ScreenFrame,
  StatRow,
  StatusBadge,
  Subtitle,
  Tag,
  TextField,
  TourTarget,
} from '../../../src/components/ui';
import { SignatureWeave } from '../../../src/components/art/SignatureWeave';
import { ClearSkyCard } from '../../../src/components/exam/ClearSkyCard';
import { TourInviteCard } from '../../../src/components/tour/AppTourOverlay';
import {
  EASE_JS,
  HeroTiltView,
  RiseView,
  StaggerItem,
} from '../../../src/motion/v11Motion';
import {
  setNextNavIntent,
  useMotionNavStore,
} from '../../../src/motion/navigationIntent';

function formatShortDate(iso?: string | null): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
  } catch {
    return '';
  }
}

function actionTitle(exam: ExamItem) {
  if (exam.attempt_status === 'paused') return 'View session';
  return exam.attempt_status === 'in_progress' ? 'Resume exam' : 'View exam';
}

export default function StudentHomeScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const { colors, isDark, reduceMotion, isCompactWidth, isAppActive } = useTheme();
  const { fontScale } = useWindowDimensions();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const intentNonce = useMotionNavStore((s) => s.intentNonce);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const closeChooser = () => {
    setChooserOpen(false);
    setFilter('');
  };

  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['student-dashboard'],
    queryFn: fetchStudentDashboard,
    refetchInterval: isFocused && isAppActive ? 45_000 : false,
  });

  const openPapers = useMemo(
    () => homePapers(data?.active_exams ?? [], data?.available_exams ?? []),
    [data]
  );
  const countPapers = openPapers.length;
  // An automatic refresh can reorder the list. Keep the same paper under the student's finger.
  const safeIdx = Math.max(0, openPapers.findIndex((paper) => paper.id === selectedId));
  const featured = openPapers[safeIdx] ?? null;
  const progress = featured ? answerProgress(featured) : null;
  const matches = useMemo(() => {
    if (!chooserOpen) return [];
    const needle = filter.toLowerCase().trim();
    return openPapers.filter((p) => p.title.toLowerCase().includes(needle));
  }, [openPapers, filter, chooserOpen]);
  const results = data?.results ?? [];
  const firstName = formatGreetingName(user?.full_name, 'student');
  const classSubtitle =
    [user?.class_name || user?.student_class, user?.specialisation]
      .filter(Boolean)
      .join(' · ') || 'Student';

  const avgText =
    data?.stats?.term_average !== null && data?.stats?.term_average !== undefined
      ? `${Math.round(data.stats.term_average)}%`
      : '-';

  // Hero cycling motion (motion.js lines 271-279: EASE_JS 430ms copy, 520ms motif)
  const copyX = useSharedValue(0);
  const copyOp = useSharedValue(1);
  const motifRot = useSharedValue(0);
  const motifScale = useSharedValue(1);
  const motifOp = useSharedValue(1);

  const cyclePaper = (delta: 1 | -1) => {
    if (countPapers < 2) return;
    setSelectedId(openPapers[(safeIdx + countPapers + delta) % countPapers].id);
    if (!reduceMotion) {
      copyX.value = delta * 24;
      copyOp.value = 0.1;
      copyX.value = withTiming(0, { duration: 430, easing: EASE_JS });
      copyOp.value = withTiming(1, { duration: 430, easing: EASE_JS });

      motifRot.value = delta * 50;
      motifScale.value = 0.7;
      motifOp.value = 0;
      motifRot.value = withTiming(0, { duration: 520, easing: EASE_JS });
      motifScale.value = withTiming(1, { duration: 520, easing: EASE_JS });
      motifOp.value = withTiming(1, { duration: 520, easing: EASE_JS });
    }
  };

  const cycleRef = useRef(cyclePaper);
  cycleRef.current = cyclePaper;

  const heroPan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dx) > 22 && Math.abs(g.dy) < Math.abs(g.dx) * 0.65,
      onPanResponderRelease: (_, g) => {
        if (Math.abs(g.dx) > 48 && Math.abs(g.dy) < Math.abs(g.dx) * 0.65) {
          cycleRef.current(g.dx < 0 ? 1 : -1);
        }
      },
    })
  ).current;

  const copyAnimStyle = useAnimatedStyle(() => ({
    opacity: copyOp.value,
    transform: [{ translateX: copyX.value }],
  }));

  const motifAnimStyle = useAnimatedStyle(() => ({
    opacity: motifOp.value,
    transform: [{ rotate: `${motifRot.value}deg` }, { scale: motifScale.value }],
  }));

  const openBrief = (exam: ExamItem) => {
    setNextNavIntent('push');
    router.push({ pathname: '/(student)/brief', params: { examId: String(exam.id) } } as any);
  };

  const isWideTitle = Boolean(
    featured && (featured.title.length > 22 || /\S{13}/.test(featured.title) || fontScale > 1.12)
  );

  const morePapers = useMemo(
    () => openPapers.filter((p) => p.id !== featured?.id).slice(0, 2),
    [openPapers, featured?.id]
  );

  const schoolNotice = (school?.online_portal_notice || '').trim();
  const initialLoading = !data && !error;
  const motifSize = isWideTitle ? 86 : isCompactWidth ? 96 : 124;

  return (
    <ScreenFrame
      hasBottomNav
      transitionKind="home"
      onRefresh={() => refetch()}
      header={
        <DashHead
          userName={user?.full_name || 'Student'}
          photoUrl={user?.photo_url}
          schoolName={school?.school_name || user?.school_name || 'School Portal'}
          subtitle={classSubtitle}
          onProfilePress={() => router.push('/(student)/(tabs)/profile')}
        />
      }
    >
      <RiseView y={15} duration={450} curve="css" triggerKey={intentNonce}>
        <Text style={[styles.microDate, { color: colors.muted }]}>
          {formatReadableDate().toUpperCase()}
        </Text>
        <Text accessibilityRole="header" style={[styles.greeting, { color: colors.ink }]}>
          {`Good ${getTimeGreeting()}, ${firstName}.`}
        </Text>
      </RiseView>

      {schoolNotice ? (
        <Note title="School notice" text={schoolNotice} style={{ marginTop: 12 }} />
      ) : null}

      {error ? (
        <EntryFeedback
          {...(data
            ? { title: 'Showing the last update', detail: 'The exam list may have changed.', icon: 'refresh' }
            : portalIssue(error))}
          onRetry={() => refetch()}
          busy={isFetching}
          testID="dashboard-retry"
        />
      ) : null}

      {initialLoading ? (
        <View style={{ marginTop: 14, gap: 14 }}>
          <GlassHeroCardSkeleton dark height={212} />
          <View style={styles.statSkeletonRow}>
            {['Available', 'Completed', 'Average'].map((lbl) => (
              <View
                key={lbl}
                style={[styles.statSkeletonTile, { backgroundColor: colors.wash }]}
              >
                <GlassBox width={40} height={24} radius={7} tone="elevated" />
                <Text style={[styles.statSkeletonLabel, { color: colors.muted }]}>{lbl}</Text>
              </View>
            ))}
          </View>
          <GlassListSkeleton rows={2} showAvatar={false} />
        </View>
      ) : data ? (
        <>
          <HeroTiltView style={styles.heroWrap}>
            <TourTarget id="student.home.hero">
              {featured ? (
                <View
                  {...(countPapers > 1 ? heroPan.panHandlers : {})}
                  style={[
                    styles.heroCard,
                    {
                      backgroundColor: colors.heroBg,
                      borderColor: colors.heroBorder,
                      borderWidth: isDark ? 1 : 0,
                    },
                  ]}
                >
                  {/* Radial spotlight matching student.css lines 6-7 */}
                  <Svg
                    pointerEvents="none"
                    style={StyleSheet.absoluteFill}
                    width="100%"
                    height="100%"
                    preserveAspectRatio="none"
                    viewBox="0 0 100 100"
                  >
                    <Defs>
                      <RadialGradient
                        id="stuHeroGrad"
                        cx={isDark ? '86%' : '87%'}
                        cy={isDark ? '40%' : '35%'}
                        rx={isDark ? '67%' : '50%'}
                        ry={isDark ? '142%' : '120%'}
                      >
                        <Stop offset="0" stopColor={isDark ? '#393939' : '#303030'} />
                        <Stop offset="1" stopColor={colors.heroBg} />
                      </RadialGradient>
                    </Defs>
                    <Rect x={0} y={0} width={100} height={100} fill="url(#stuHeroGrad)" />
                  </Svg>

                  {isWideTitle ? (
                    <Animated.View style={copyAnimStyle}>
                      <Text style={[styles.heroTitle, styles.heroTitleCompact]}>{featured.title}</Text>
                    </Animated.View>
                  ) : null}
                  <View style={styles.paperRow}>
                    <Animated.View style={[styles.heroCopy, copyAnimStyle]}>
                      <StatusBadge
                        onDark
                        label={
                          featured.attempt_status === 'paused'
                            ? 'Paused'
                            : featured.attempt_status === 'in_progress' ? 'In progress' : 'Available now'
                        }
                      />
                      {!isWideTitle ? (
                        <Text style={styles.heroTitle} accessibilityLiveRegion="polite">{featured.title}</Text>
                      ) : null}
                      <Text style={styles.heroMeta}>
                        {featured.question_count} question{featured.question_count === 1 ? '' : 's'} ·{' '}
                        {featured.duration_minutes} min
                      </Text>
                      {progress ? (
                        <View style={styles.coverage}>
                          <ProgressBar onDark percent={progress.percent} />
                          <Text style={styles.coverageText}>{progress.label}</Text>
                        </View>
                      ) : null}
                      {!isWideTitle ? (
                        <PrimaryButton
                          variant="inverted"
                          title={actionTitle(featured)}
                          accessibilityLabel={`${actionTitle(featured)}: ${featured.title}`}
                          onPress={() => openBrief(featured)}
                          style={styles.openButton}
                        />
                      ) : null}
                    </Animated.View>

                    <View style={[styles.artRail, { width: motifSize }]}>
                      <Pressable
                        onPress={() => cyclePaper(1)}
                        disabled={countPapers < 2}
                        accessible={countPapers > 1}
                        accessibilityRole="button"
                        accessibilityLabel="Show next exam"
                        testID="next-paper"
                      >
                        <Animated.View style={motifAnimStyle}>
                          <SignatureWeave seedKey={featured.title} size={motifSize} paused={!isFocused || chooserOpen} />
                        </Animated.View>
                      </Pressable>
                      {countPapers > 1 ? (
                        <Pressable
                          onPress={() => setChooserOpen(true)}
                          accessibilityRole="button"
                          accessibilityLabel={`Choose exam, ${safeIdx + 1} of ${countPapers}`}
                          testID="choose-paper"
                          style={styles.switchButton}
                        >
                          <View style={styles.switchLabel}>
                            <Text style={styles.dotCountText}>{safeIdx + 1} / {countPapers}</Text>
                            <Icon name="chevron-down" size={14} color={colors.heroInk} />
                          </View>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                  {isWideTitle ? (
                    <PrimaryButton
                      variant="inverted"
                      title={actionTitle(featured)}
                      accessibilityLabel={`${actionTitle(featured)}: ${featured.title}`}
                      onPress={() => openBrief(featured)}
                      style={styles.wideButton}
                    />
                  ) : null}
                </View>
              ) : (
                <ClearSkyCard
                  hasResults={results.length > 0}
                  onAction={() => {
                    setNextNavIntent('tab');
                    router.push('/(student)/(tabs)/results');
                  }}
                />
              )}
            </TourTarget>
          </HeroTiltView>

          <StatRow
            items={[
              {
                value: openPapers.filter((p) => !p.attempt_status || p.attempt_status === 'not_started').length,
                label: 'Available',
                onPress: () => {
                  setNextNavIntent('tab');
                  router.push('/(student)/(tabs)/exams');
                },
              },
              {
                value: data?.stats?.completed_count ?? results.length,
                label: 'Completed',
                onPress: () => {
                  setNextNavIntent('tab');
                  router.push('/(student)/(tabs)/results');
                },
              },
              {
                value: avgText,
                label: 'Average',
                onPress: () => {
                  setNextNavIntent('push');
                  router.push('/(student)/summary' as any);
                },
              },
            ]}
          />

          <TourInviteCard role="student" originRoute="/(student)/(tabs)/home" />

          {openPapers.length > 1 ? (
            <>
              <Subtitle
                title="More exams"
                onAction={() => {
                  setNextNavIntent('tab');
                  router.push('/(student)/(tabs)/exams');
                }}
                style={{ marginTop: 8, marginBottom: 0 }}
              />
              {morePapers.map((paper, idx) => (
                <StaggerItem key={paper.id} family="scroll" index={idx}>
                  <Cell
                    compact
                    icon={paper.is_jamb ? 'layers' : /math/i.test(paper.title) ? 'grid' : 'doc'}
                    title={paper.title}
                    subtitle={`${paper.duration_minutes} min · ${paper.question_count} question${
                      paper.question_count === 1 ? '' : 's'
                    }`}
                    right={
                      paper.attempt_status === 'in_progress' ? (
                        <Tag label="Resume" />
                      ) : paper.attempt_status === 'paused' ? (
                        <Tag label="Paused" />
                      ) : (
                        <Icon name="chevron-right" size={18} color={colors.muted} />
                      )
                    }
                    borderTop={idx > 0}
                    onPress={() => openBrief(paper)}
                  />
                </StaggerItem>
              ))}
            </>
          ) : null}

          {results.length > 0 ? (
            <>
              <Subtitle
                title="Latest results"
                onAction={() => {
                  setNextNavIntent('tab');
                  router.push('/(student)/(tabs)/results');
                }}
                style={{ marginTop: 10, marginBottom: 0 }}
              />
              {results.slice(0, 1).map((res) => {
                const dateStr = formatShortDate(res.submitted_at);
                const { detail, value } = resultPreview(res);
                return (
                  <StaggerItem key={res.attempt_id} family="scroll" index={morePapers.length}>
                    <Cell
                      compact
                      icon="doc"
                      title={res.exam_title}
                      subtitle={dateStr ? `${dateStr} · ${detail}` : detail}
                      right={
                        value !== null ? (
                          <Text style={[styles.scoreVal, { color: colors.ink }]}>{value}</Text>
                        ) : res.released ? (
                          <Icon name="chevron-right" size={18} color={colors.muted} />
                        ) : (
                          <Tag label="Pending" />
                        )
                      }
                      onPress={() => {
                        setNextNavIntent('push');
                        router.push({
                          pathname: '/(student)/score',
                          params: { attemptId: String(res.attempt_id) },
                        } as any);
                      }}
                    />
                  </StaggerItem>
                );
              })}
            </>
          ) : null}
        </>
      ) : null}
      <BottomSheet title="Choose exam" visible={chooserOpen} onClose={closeChooser}>
        {openPapers.length > 6 || filter ? (
          <TextField
            icon="search"
            value={filter}
            onChangeText={setFilter}
            accessibilityLabel="Search exams"
            placeholder="Search exams"
            autoCorrect={false}
            containerStyle={{ marginTop: 0, marginBottom: 8 }}
          />
        ) : null}
        <View>
          {matches.length === 0 ? <Note plain text="No matching exams." /> : null}
          {matches.map((paper, index) => (
            <Cell
              key={paper.id}
              title={paper.title}
              subtitle={`${actionTitle(paper)} · ${paper.question_count} questions · ${paper.duration_minutes} min`}
              borderTop={index > 0}
              right={paper.id === featured?.id
                ? <Icon name="check" color={colors.ink} />
                : <Icon name="chevron-right" color={colors.muted} />}
              onPress={() => {
                setSelectedId(paper.id);
                closeChooser();
              }}
            />
          ))}
        </View>
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  microDate: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
    letterSpacing: 1.15,
    marginTop: 7,
    marginBottom: 8,
  },
  greeting: {
    fontFamily: fonts.bold,
    fontSize: 29,
    lineHeight: 34,
    letterSpacing: -1.4,
  },
  heroWrap: {
    marginTop: 4,
  },
  heroCard: {
    marginTop: 15,
    shadowColor: '#000000',
    shadowOpacity: 0.12,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
    elevation: 3,
    borderRadius: 27,
    paddingVertical: 17,
    paddingHorizontal: 20,
    overflow: 'hidden',
    position: 'relative',
    minHeight: 198,
    justifyContent: 'center',
  },
  paperRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heroCopy: { flex: 1, minWidth: 0 },
  artRail: { alignItems: 'center', justifyContent: 'center' },
  switchButton: { minHeight: 44, justifyContent: 'center', alignItems: 'center', minWidth: 74 },
  switchLabel: {
    flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 24,
    paddingHorizontal: 10, paddingVertical: 5, backgroundColor: 'rgba(255,255,255,0.11)',
  },
  dotCountText: { color: '#ffffff', fontFamily: fonts.monoMedium, fontSize: 11 },
  openButton: { marginTop: 18 },
  wideButton: { alignSelf: 'stretch', marginTop: 12 },
  heroTitle: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 26,
    lineHeight: 31,
    letterSpacing: -1.2,
    marginTop: 12,
  },
  heroTitleCompact: {
    fontSize: 22,
    letterSpacing: -0.9,
    lineHeight: 27,
    marginTop: 0,
    marginBottom: 8,
  },
  heroMeta: {
    color: '#d1d1d1',
    fontFamily: fonts.medium,
    fontSize: 13.5,
    marginTop: 4,
  },
  coverage: {
    marginTop: 12,
    gap: 5,
  },
  coverageText: {
    color: '#d1d1d1',
    fontFamily: fonts.medium,
    fontSize: 11,
  },
  scoreVal: {
    fontFamily: fonts.bold,
    fontSize: 19,
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
  },
  statSkeletonRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statSkeletonTile: {
    flex: 1,
    borderRadius: 17,
    paddingVertical: 14,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  statSkeletonLabel: {
    fontFamily: fonts.semibold,
    fontSize: 11.5,
  },
});
