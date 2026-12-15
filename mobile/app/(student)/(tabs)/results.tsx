import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchStudentDashboard } from '../../../src/api';
import { useAuthStore } from '../../../src/stores/authStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import {
  Cell,
  Note,
  PageHead,
  ProgressBar,
  ScoreDial,
  ScreenFrame,
  Subtitle,
  Tag,
  TourTarget,
} from '../../../src/components/ui';

export default function StudentResultsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const school = useAuthStore((s) => s.school);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['student-dashboard'],
    queryFn: fetchStudentDashboard,
  });

  const results = data?.results ?? [];
  const released = results.filter((r) => r.released);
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

  const termLabel = [school?.current_term, school?.academic_session].filter(Boolean).join(' · ') || 'Current term';

  return (
    <ScreenFrame
      hasBottomNav
      refreshing={isFetching}
      onRefresh={() => refetch()}
      header={<PageHead title="Results" description={termLabel} />}
    >
      <TourTarget id="student.results.performance">
        <ScoreDial
          average={avg}
          releasedCount={released.length}
          highestScore={best}
          onSummaryPress={() => router.push('/(student)/summary' as any)}
        />
      </TourTarget>

      <Subtitle title="Transcript" />

      {results.length === 0 ? (
        <Note text="Completed papers will appear here once submitted. Only released scores count toward your term average." />
      ) : (
        results.map((r, idx) => (
          <View key={r.attempt_id} style={[idx > 0 ? { borderTopWidth: 1, borderTopColor: colors.rule } : null]}>
            <Cell
              left={
                <View style={[styles.letterBox, { backgroundColor: colors.wash }]}>
                  <Text style={[styles.letterText, { color: r.released ? colors.ink : colors.muted }]}>
                    {r.released ? r.grade || 'P' : '·'}
                  </Text>
                </View>
              }
              title={r.exam_title}
              subtitle={
                r.released
                  ? `${r.score ?? 0} of ${r.total_questions} correct`
                  : 'Awaiting release'
              }
              right={
                r.released && r.percentage !== null ? (
                  <Text style={[styles.scoreVal, { color: colors.ink }]}>
                    {Math.round(r.percentage)}%
                  </Text>
                ) : (
                  <Tag label="Pending" />
                )
              }
              onPress={() =>
                router.push({
                  pathname: '/(student)/score',
                  params: { attemptId: String(r.attempt_id) },
                } as any)
              }
            />
            {r.released && r.percentage !== null ? (
              <ProgressBar percent={r.percentage} height={3} style={{ marginBottom: 14, width: '92%' }} />
            ) : null}
          </View>
        ))
      )}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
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
    letterSpacing: -0.8,
  },
  scoreVal: {
    fontFamily: fonts.bold,
    fontSize: 20,
    letterSpacing: -0.7,
    fontVariant: ['tabular-nums'],
  },
});
