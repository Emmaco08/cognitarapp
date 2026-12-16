import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { ExamItem, fetchStudentDashboard } from '../../../src/api';
import { useAuthStore } from '../../../src/stores/authStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import { formatGreetingName, formatReadableDate, getTimeGreeting } from '../../../src/utils/rbac';
import {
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

export default function StudentHomeScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const { colors, isDark, reduceMotion } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const intent = useMotionNavStore((s) => s.intent);
  const intentNonce = useMotionNavStore((s) => s.intentNonce);
  const [featuredIdx, setFeaturedIdx] = useState(0);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['student-dashboard'],
    queryFn: fetchStudentDashboard,
    refetchInterval: isFocused ? 45_000 : false,
  });

  const openPapers = useMemo<ExamItem[]>(() => {
    const active = data?.active_exams ?? [];
    const avail = data?.available_exams ?? [];
    return [...active, ...avail];
  }, [data]);

  const countPapers = openPapers.length;
  const safeIdx = countPapers > 0 ? ((featuredIdx % countPapers) + countPapers) % countPapers : 0;
  const featured = countPapers > 0 ? openPapers[safeIdx] : null;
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
    setFeaturedIdx((i) => (i + countPapers + delta) % countPapers);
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
    featured && (featured.title.length > 24 || /\S{13}/.test(featured.title))
  );

  const morePapers = useMemo(
    () => openPapers.filter((p) => p.id !== featured?.id).slice(0, 2),
    [openPapers, featured?.id]
  );

  const schoolNotice = (school?.online_portal_notice || '').trim();
  const initialLoading = isLoading && !data;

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
        <Text style={[styles.greeting, { color: colors.ink }]}>
          {`Good ${getTimeGreeting()}, ${firstName}.`}
        </Text>
      </RiseView>

      {schoolNotice ? (
        <Note title="School notice" text={schoolNotice} style={{ marginTop: 12 }} />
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
      ) : (
        <>
          <HeroTiltView>
            <TourTarget id="student.home.hero">
              {featured ? (
                <View
                  {...heroPan.panHandlers}
                  style={[
                    styles.heroCard,
                    {
                      backgroundColor: isDark ? '#202020' : '#141414',
                      borderColor: isDark ? '#393939' : 'transparent',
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
                        <Stop offset="1" stopColor={isDark ? '#202020' : '#141414'} />
                      </RadialGradient>
                    </Defs>
                    <Rect x={0} y={0} width={100} height={100} fill="url(#stuHeroGrad)" />
                  </Svg>

                  {/* Interactive GPU 36-loop 3D Weave sculpture + paper steps */}
                  <Pressable
                    onPress={() => cyclePaper(1)}
                    disabled={countPapers < 2}
                    accessibilityRole={countPapers > 1 ? 'button' : 'none'}
                    accessibilityLabel="Show next exam"
                    style={[styles.motifBtn, isWideTitle ? styles.motifBtnWide : null]}
                  >
                    <Animated.View style={motifAnimStyle}>
                      <SignatureWeave
                        seedKey={featured.title}
                        size={isWideTitle ? 82 : 132}
                        paused={!isFocused}
                      />
                    </Animated.View>
                    {countPapers > 1 ? (
                      <View style={styles.dotStrip}>
                        {countPapers < 7 ? (
                          openPapers.map((_, idx) => {
                            const on = idx === safeIdx;
                            return (
                              <View
                                key={idx}
                                style={[
                                  styles.motifDot,
                                  {
                                    width: on ? 14 : 5,
                                    backgroundColor: on ? '#ffffff' : '#565656',
                                  },
                                ]}
                              />
                            );
                          })
                        ) : (
                          <Text style={styles.dotCountText}>
                            {safeIdx + 1} / {countPapers}
                          </Text>
                        )}
                      </View>
                    ) : null}
                  </Pressable>

                  <Animated.View
                    style={[
                      styles.heroCopy,
                      isWideTitle ? { width: '100%' } : null,
                      copyAnimStyle,
                    ]}
                  >
                    <StatusBadge
                      onDark
                      label={
                        featured.attempt_status === 'paused'
                          ? 'Paused'
                          : featured.attempt_status === 'in_progress'
                          ? 'In progress'
                          : 'Available now'
                      }
                    />
                    <Text
                      numberOfLines={2}
                      style={[styles.heroTitle, isWideTitle ? styles.heroTitleCompact : null]}
                    >
                      {featured.title}
                    </Text>
                    <Text style={[styles.heroMeta, isWideTitle ? { width: '68%' } : null]}>
                      {featured.question_count} question{featured.question_count === 1 ? '' : 's'} ·{' '}
                      {featured.duration_minutes} min
                    </Text>

                    {featured.attempt_status === 'in_progress' || featured.attempt_status === 'paused' ? (
                      <View style={[styles.coverage, isWideTitle ? { width: '68%' } : null]}>
                        <ProgressBar
                          onDark
                          percent={
                            featured.question_count > 0
                              ? ((featured.answered_count ?? 0) / featured.question_count) * 100
                              : 0
                          }
                        />
                        <Text style={styles.coverageText}>
                          {featured.answered_count ?? 0} of {featured.question_count} answered
                        </Text>
                      </View>
                    ) : null}

                    <PrimaryButton
                      variant="inverted"
                      pill
                      title={
                        featured.attempt_status === 'paused'
                          ? 'View session'
                          : featured.attempt_status === 'in_progress'
                          ? 'Resume exam'
                          : 'View exam'
                      }
                      onPress={() => openBrief(featured)}
                      style={{ marginTop: 18 }}
                    />
                  </Animated.View>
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

          <TourInviteCard role="student" originRoute="/(student)/(tabs)/home" />

          <StatRow
        items={[
          {
            value: data?.available_exams?.length ?? 0,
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
            const detail = res.released
              ? `${res.score ?? 0} of ${res.total_questions} correct`
              : 'Awaiting release';
            return (
              <StaggerItem key={res.attempt_id} family="scroll" index={morePapers.length}>
                <Cell
                  compact
                  icon="doc"
                  title={res.exam_title}
                  subtitle={dateStr ? `${dateStr} · ${detail}` : detail}
                  right={
                    res.released && res.percentage !== null ? (
                      <Text style={[styles.scoreVal, { color: colors.ink }]}>
                        {Math.round(res.percentage)}%
                      </Text>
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
      )}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  microDate: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
    letterSpacing: 1.15,
    marginTop: 4,
    marginBottom: 5,
  },
  greeting: {
    fontFamily: fonts.bold,
    fontSize: 29,
    lineHeight: 34,
    letterSpacing: -1.4,
  },
  heroCard: {
    marginTop: 15,
    borderRadius: 27,
    paddingVertical: 19,
    paddingHorizontal: 20,
    overflow: 'hidden',
    position: 'relative',
    minHeight: 194,
    justifyContent: 'center',
  },
  motifBtn: {
    position: 'absolute',
    right: 6,
    top: '50%',
    marginTop: -76,
    width: '40%',
    height: 152,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    zIndex: 2,
  },
  motifBtnWide: {
    top: undefined,
    bottom: 12,
    marginTop: 0,
    width: '32%',
    height: 92,
    right: 10,
  },
  dotStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  motifDot: {
    height: 5,
    borderRadius: 7,
  },
  dotCountText: {
    color: '#ffffff',
    fontFamily: fonts.monoMedium,
    fontSize: 10,
  },
  heroCopy: {
    width: '64%',
    zIndex: 1,
  },
  heroTitle: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 26,
    lineHeight: 31,
    letterSpacing: -1.2,
    marginTop: 12,
  },
  heroTitleCompact: {
    fontSize: 20,
    lineHeight: 24,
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
