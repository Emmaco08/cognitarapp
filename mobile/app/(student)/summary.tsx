import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { StudentLoadIssue } from '../../src/components/exam/StudentLoadIssue';
import { markDetail } from '../../src/utils/studentMarks';
import { fetchStudentDashboard } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  Cell,
  GlassBox,
  GlassSkeletonScope,
  GlassListSkeleton,
  Note,
  Panel,
  ScreenFrame,
  Subtitle,
  TitleBlock,
  TopBar,
} from '../../src/components/ui';
import { RiseView, StaggerItem } from '../../src/motion/v11Motion';
import { setNextNavIntent } from '../../src/motion/navigationIntent';

export default function StudentSummaryScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const school = useAuthStore((s) => s.school);

  const { data, error, isLoading, isFetching, isPaused, refetch } = useQuery({
    queryKey: ['student-dashboard'],
    queryFn: fetchStudentDashboard,
  });

  const released = (data?.results ?? [])
    .filter((r) => r.released && r.percentage !== null)
    .sort((a, b) => (b.percentage ?? 0) - (a.percentage ?? 0));

  const avg =
    data?.stats?.term_average !== null && data?.stats?.term_average !== undefined
      ? `${Math.round(data.stats.term_average)}%`
      : released.length > 0
      ? `${Math.round(released.reduce((s, r) => s + (r.percentage ?? 0), 0) / released.length)}%`
      : '-';

  const termLabel = [school?.current_term, school?.academic_session].filter(Boolean).join(' · ') || 'Current term';

  return (
    <ScreenFrame
      header={<TopBar title="Academic standing" />}
      refreshing={isFetching && !isLoading}
      onRefresh={() => refetch()}
    >
      <RiseView y={15} duration={450} curve="css">
        <TitleBlock title="Term overview" subtitle={termLabel} />
      </RiseView>

      {error || isPaused ? (
        <StudentLoadIssue error={error} retry={refetch} busy={isFetching} stale={!!data} testID="summary-retry" />
      ) : null}

      {!data && (error || isPaused) ? null : (
        <>
          <StaggerItem family="student" index={0}>
            <Panel bordered style={styles.termCard}>
              <Text style={[styles.small, { color: colors.muted }]}>Term average</Text>
              {isLoading && !data ? (
                <GlassSkeletonScope label="Loading term average">
                  <GlassBox width={110} height={42} radius={10} tone="elevated" style={{ marginVertical: 8 }} />
                  <GlassBox width="75%" height={14} radius={6} />
                </GlassSkeletonScope>
              ) : (
                <>
                  <Text style={[styles.big, { color: colors.ink }]}>{avg}</Text>
                  <Text style={[styles.desc, { color: colors.muted }]}>
                    Based on {released.length} released paper{released.length === 1 ? '' : 's'}. Pending grades are excluded.
                  </Text>
                </>
              )}
            </Panel>
          </StaggerItem>

          <Subtitle title="By subject" />
          {isLoading && !data ? (
            <GlassListSkeleton rows={4} leading="icon" framed={false} label="Loading subject scores" />
          ) : released.length === 0 ? (
            <Note text="Released subject scores will appear here." />
          ) : (
            released.map((r, idx) => (
              <StaggerItem key={r.attempt_id} family="scroll" index={idx}>
                <Cell
                  icon="doc"
                  title={r.exam_title}
                  subtitle={markDetail(r)}
                  right={
                    <Text style={[styles.scoreVal, { color: colors.ink }]}>
                      {Math.round(r.percentage ?? 0)}%
                    </Text>
                  }
                  borderTop={idx > 0}
                  onPress={() => {
                    setNextNavIntent('push');
                    router.push({
                      pathname: '/(student)/score',
                      params: { attemptId: String(r.attempt_id) },
                    } as any);
                  }}
                />
              </StaggerItem>
            ))
          )}
        </>
      )}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  termCard: {
    borderRadius: 22,
    padding: 20,
  },
  small: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
  },
  big: {
    fontFamily: fonts.bold,
    fontSize: 42,
    letterSpacing: -1.8,
    marginVertical: 4,
    fontVariant: ['tabular-nums'],
  },
  desc: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    lineHeight: 20,
  },
  scoreVal: {
    fontFamily: fonts.bold,
    fontSize: 19,
    fontVariant: ['tabular-nums'],
  },
});
