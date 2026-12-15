import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ExamItem, fetchStudentDashboard } from '../../../src/api';
import { useAuthStore } from '../../../src/stores/authStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import { formatReadableDate, getTimeGreeting } from '../../../src/utils/rbac';
import {
  Cell,
  DashHead,
  Icon,
  PrimaryButton,
  ProgressBar,
  ScreenFrame,
  StatRow,
  StatusBadge,
  Subtitle,
  Tag,
  TourTarget,
} from '../../../src/components/ui';
import { SignatureMotif } from '../../../src/components/art/SignatureMotif';
import { ClearSkyCard } from '../../../src/components/exam/ClearSkyCard';
import { TourInviteCard } from '../../../src/components/tour/AppTourOverlay';

export default function StudentHomeScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const [featuredIdx, setFeaturedIdx] = useState(0);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['student-dashboard'],
    queryFn: fetchStudentDashboard,
  });

  const openPapers = useMemo<ExamItem[]>(() => {
    const active = data?.active_exams ?? [];
    const avail = data?.available_exams ?? [];
    return [...active, ...avail];
  }, [data]);

  const featured = openPapers.length > 0 ? openPapers[featuredIdx % openPapers.length] : null;
  const results = data?.results ?? [];
  const firstName = (user?.full_name || 'Student').trim().split(/\s+/)[0];
  const classSubtitle = [user?.class_name || user?.student_class, user?.specialisation]
    .filter(Boolean)
    .join(' · ') || 'Student';

  const avgText =
    data?.stats?.term_average !== null && data?.stats?.term_average !== undefined
      ? `${Math.round(data.stats.term_average)}%`
      : '-';

  const openBrief = (exam: ExamItem) => {
    router.push({ pathname: '/(student)/brief', params: { examId: String(exam.id) } } as any);
  };

  return (
    <ScreenFrame
      hasBottomNav
      refreshing={isFetching}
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
      <Text style={[styles.microDate, { color: colors.muted }]}>
        {formatReadableDate().toUpperCase()}
      </Text>
      <Text style={[styles.greeting, { color: colors.ink }]}>
        {`Good ${getTimeGreeting()}, ${firstName}.`}
      </Text>

      <TourTarget id="student.home.hero">
        {featured ? (
          <View
            style={[
              styles.heroCard,
              {
                backgroundColor: colors.heroBg,
                borderColor: colors.heroBorder,
                borderWidth: isDark ? 1 : 0,
              },
            ]}
          >
            <Pressable
              onPress={() => openPapers.length > 1 && setFeaturedIdx((i) => (i + 1) % openPapers.length)}
              accessibilityRole="button"
              accessibilityLabel="Show next exam"
              style={styles.motifBtn}
            >
              <SignatureMotif seedName={featured.title} size={138} color="#ffffff" />
              {openPapers.length > 1 ? (
                <View style={styles.dotStrip}>
                  {openPapers.slice(0, 6).map((_, idx) => (
                    <View
                      key={idx}
                      style={[
                        styles.motifDot,
                        {
                          width: idx === featuredIdx % openPapers.length ? 14 : 5,
                          opacity: idx === featuredIdx % openPapers.length ? 1 : 0.4,
                        },
                      ]}
                    />
                  ))}
                </View>
              ) : null}
            </Pressable>

            <View style={styles.heroCopy}>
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
                style={[styles.heroTitle, featured.title.length > 22 ? styles.heroTitleCompact : null]}
              >
                {featured.title}
              </Text>
              <Text style={styles.heroMeta}>
                {featured.question_count} question{featured.question_count === 1 ? '' : 's'} ·{' '}
                {featured.duration_minutes} min
              </Text>

              {featured.attempt_status === 'in_progress' || featured.attempt_status === 'paused' ? (
                <View style={styles.coverage}>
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
            </View>
          </View>
        ) : (
          <ClearSkyCard
            hasResults={results.length > 0}
            onAction={() => router.push('/(student)/(tabs)/results')}
          />
        )}
      </TourTarget>

      <TourInviteCard role="student" originRoute="/(student)/(tabs)/home" />

      <StatRow
        items={[
          {
            value: data?.available_exams?.length ?? 0,
            label: 'Available',
            onPress: () => router.push('/(student)/(tabs)/exams'),
          },
          {
            value: data?.stats?.completed_count ?? results.length,
            label: 'Completed',
            onPress: () => router.push('/(student)/(tabs)/results'),
          },
          {
            value: avgText,
            label: 'Average',
            onPress: () => router.push('/(student)/summary' as any),
          },
        ]}
      />

      {openPapers.length > 1 ? (
        <>
          <Subtitle
            title="More exams"
            onAction={() => router.push('/(student)/(tabs)/exams')}
          />
          {openPapers
            .filter((p) => p.id !== featured?.id)
            .slice(0, 2)
            .map((paper, idx) => (
              <Cell
                key={paper.id}
                icon={paper.is_jamb ? 'layers' : 'doc'}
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
            ))}
        </>
      ) : null}

      {results.length > 0 ? (
        <>
          <Subtitle
            title="Latest results"
            onAction={() => router.push('/(student)/(tabs)/results')}
          />
          {results.slice(0, 2).map((res, idx) => (
            <Cell
              key={res.attempt_id}
              icon="doc"
              title={res.exam_title}
              subtitle={
                res.released
                  ? `${res.score ?? 0} of ${res.total_questions} correct`
                  : 'Awaiting release'
              }
              right={
                res.released && res.percentage !== null ? (
                  <Text style={[styles.scoreVal, { color: colors.ink }]}>
                    {Math.round(res.percentage)}%
                  </Text>
                ) : (
                  <Tag label="Pending" />
                )
              }
              borderTop={idx > 0}
              onPress={() =>
                router.push({
                  pathname: '/(student)/score',
                  params: { attemptId: String(res.attempt_id) },
                } as any)
              }
            />
          ))}
        </>
      ) : null}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  microDate: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
    letterSpacing: 1.15,
    marginTop: 6,
    marginBottom: 6,
  },
  greeting: {
    fontFamily: fonts.bold,
    fontSize: 29,
    lineHeight: 35,
    letterSpacing: -1.35,
  },
  heroCard: {
    marginTop: 18,
    borderRadius: 26,
    padding: 21,
    overflow: 'hidden',
    position: 'relative',
    minHeight: 196,
    justifyContent: 'center',
  },
  motifBtn: {
    position: 'absolute',
    right: -6,
    top: 18,
    alignItems: 'center',
  },
  dotStrip: {
    flexDirection: 'row',
    gap: 4,
    marginTop: 6,
  },
  motifDot: {
    height: 4,
    borderRadius: 4,
    backgroundColor: '#ffffff',
  },
  heroCopy: {
    width: '65%',
    zIndex: 1,
  },
  heroTitle: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 26,
    lineHeight: 30,
    letterSpacing: -1.1,
    marginTop: 14,
  },
  heroTitleCompact: {
    fontSize: 20,
    lineHeight: 24,
  },
  heroMeta: {
    color: '#d1d1d1',
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: 6,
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
});
