import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { StudentLoadIssue } from '../../../src/components/exam/StudentLoadIssue';
import { markDetail } from '../../../src/utils/studentMarks';
import { fetchStudentDashboard } from '../../../src/api';
import { useAuthStore } from '../../../src/stores/authStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import {
  GlassResultsSkeleton,
  Icon,
  Note,
  PageHead,
  PaginationBar,
  ProgressBar,
  ScoreDial,
  ScreenFrame,
  SegmentedTabs,
  Subtitle,
  TourTarget,
  usePagination,
} from '../../../src/components/ui';
import { StaggerItem } from '../../../src/motion/v11Motion';
import { setNextNavIntent } from '../../../src/motion/navigationIntent';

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

function waecGradeFromPercent(pct?: number | null): string {
  if (pct === null || pct === undefined || Number.isNaN(pct)) return '-';
  if (pct >= 75) return 'A1';
  if (pct >= 70) return 'B2';
  if (pct >= 65) return 'B3';
  if (pct >= 60) return 'C4';
  if (pct >= 55) return 'C5';
  if (pct >= 50) return 'C6';
  if (pct >= 45) return 'D7';
  if (pct >= 40) return 'E8';
  return 'F9';
}

export default function StudentResultsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const school = useAuthStore((s) => s.school);
  const [filterIdx, setFilterIdx] = useState(0);

  const { data, error, isLoading, isFetching, isPaused, refetch } = useQuery({
    queryKey: ['student-dashboard'],
    queryFn: fetchStudentDashboard,
  });

  const results = data?.results ?? [];
  const released = useMemo(() => results.filter((r) => r.released), [results]);
  const pending = useMemo(() => results.filter((r) => !r.released), [results]);

  const visibleResults =
    filterIdx === 0 ? results : filterIdx === 1 ? released : pending;
  const pagedResults = usePagination(visibleResults, 10, filterIdx);

  const avg =
    data?.stats?.term_average !== undefined
      ? data.stats.term_average
      : released.length > 0
      ? released.reduce((sum, r) => sum + (r.percentage ?? 0), 0) / released.length
      : null;

  const best =
    data?.stats?.highest_score !== undefined
      ? data.stats.highest_score
      : released.length > 0
      ? Math.max(...released.map((r) => r.percentage ?? 0))
      : null;

  const highestAttempt = useMemo(() => {
    if (!released.length) return null;
    return released.reduce((top, r) =>
      (r.percentage ?? 0) > (top.percentage ?? 0) ? r : top
    );
  }, [released]);

  const termLabel =
    [school?.current_term, school?.academic_session].filter(Boolean).join(' · ') ||
    'Current term';

  return (
    <ScreenFrame
      hasBottomNav
      refreshing={isFetching && !isLoading}
      onRefresh={() => refetch()}
      header={<PageHead title="My results" description={termLabel} />}
    >
      {error || isPaused ? (
        <StudentLoadIssue error={error} retry={refetch} busy={isFetching} stale={!!data} testID="results-retry" />
      ) : null}

      {!data && (error || isPaused) ? null : isLoading && !data ? (
        <GlassResultsSkeleton />
      ) : (
        <>
          <TourTarget id="student.results.performance">
            <ScoreDial
              average={avg}
              releasedCount={released.length}
              totalCount={results.length}
              highestScore={best}
              onReleasedPress={() => {
                setNextNavIntent('push');
                router.push('/(student)/summary' as any);
              }}
              onHighestPress={() => {
                setNextNavIntent('push');
                if (highestAttempt) {
                  router.push({
                    pathname: '/(student)/score',
                    params: { attemptId: String(highestAttempt.attempt_id) },
                  } as any);
                } else {
                  router.push('/(student)/summary' as any);
                }
              }}
            />
          </TourTarget>

          <Subtitle
            title="Transcript"
            actionLabel="Details"
            onAction={() => {
              setNextNavIntent('push');
              router.push('/(student)/summary' as any);
            }}
          />

          <SegmentedTabs
            options={['All results', 'Released', 'Pending']}
            selectedIndex={filterIdx}
            onChange={setFilterIdx}
            style={{ marginTop: 4, marginBottom: 8 }}
          />

          {visibleResults.length === 0 ? (
            <Note
              text={
                filterIdx === 2
                  ? 'No pending results right now.'
                  : 'Completed papers will appear here once submitted. Only released scores count toward your term average.'
              }
            />
          ) : (
            <View style={styles.transcript}>
              {pagedResults.items.map((r, idx) => {
                const dateStr = formatShortDate(r.submitted_at);
                const detail = markDetail(r);
                const gradeLabel = r.grade || waecGradeFromPercent(r.percentage);
                return (
                  <StaggerItem key={r.attempt_id} family="scroll" index={idx} triggerKey={`${filterIdx}:${pagedResults.page}`}>
                    <Pressable
                      onPress={() => {
                        setNextNavIntent('push');
                        router.push({
                          pathname: '/(student)/score',
                          params: { attemptId: String(r.attempt_id) },
                        } as any);
                      }}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.transcriptRow,
                        idx > 0 ? { borderTopWidth: 1, borderTopColor: colors.rule } : null,
                        { opacity: pressed ? 0.65 : 1 },
                      ]}
                    >
                      <View style={[styles.letterBox, { backgroundColor: colors.wash }]}>
                        {r.released && r.is_jamb ? (
                          <Icon name="layers" size={20} color={colors.ink} />
                        ) : r.released ? (
                          <Text style={[styles.letterText, { color: colors.ink }]}>
                            {gradeLabel}
                          </Text>
                        ) : (
                          <Icon name="clock" size={20} color={colors.muted} />
                        )}
                      </View>

                      <View style={styles.grow}>
                        <Text style={[styles.rowTitle, { color: colors.ink }]}>{r.exam_title}</Text>
                        <Text style={[styles.rowSub, { color: colors.muted }]}>
                          {dateStr ? `${dateStr} · ${detail}` : detail}
                        </Text>
                        {r.released && r.percentage !== null ? (
                          <ProgressBar
                            percent={r.percentage}
                            height={3}
                            style={{ marginTop: 10, width: '92%' }}
                          />
                        ) : null}
                      </View>

                      <View style={styles.rightCluster}>
                        {r.released && r.percentage !== null ? (
                          <Text style={[styles.scoreVal, { color: colors.ink }]}>
                            {Math.round(r.percentage)}%
                          </Text>
                        ) : null}
                        <Icon name="chevron-right" size={16} color={colors.muted} />
                      </View>
                    </Pressable>
                  </StaggerItem>
                );
              })}
              <PaginationBar
                page={pagedResults.page}
                totalPages={pagedResults.totalPages}
                totalItems={pagedResults.totalItems}
                startIndex={pagedResults.startIndex}
                endIndex={pagedResults.endIndex}
                itemLabel="results"
                onPrev={pagedResults.prevPage}
                onNext={pagedResults.nextPage}
                onGoToPage={pagedResults.setPage}
              />
            </View>
          )}
        </>
      )}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  transcript: {
    marginTop: 4,
  },
  transcriptRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 16,
  },
  letterBox: {
    width: 48,
    height: 48,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letterText: {
    fontFamily: fonts.bold,
    fontSize: 18,
    letterSpacing: -0.9,
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    letterSpacing: -0.3,
  },
  rowSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 3,
  },
  rightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scoreVal: {
    fontFamily: fonts.bold,
    fontSize: 20,
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
});
