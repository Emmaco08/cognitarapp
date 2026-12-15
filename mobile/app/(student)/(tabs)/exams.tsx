import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ExamItem, fetchStudentDashboard } from '../../../src/api';
import { useAuthStore } from '../../../src/stores/authStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import {
  Cell,
  Icon,
  LinkButton,
  PageHead,
  ScreenFrame,
  SegmentedTabs,
  Tag,
  TourTarget,
} from '../../../src/components/ui';
import { SignatureMotif } from '../../../src/components/art/SignatureMotif';
import { ClearSkyCard } from '../../../src/components/exam/ClearSkyCard';

export default function StudentExamsScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const school = useAuthStore((s) => s.school);
  const [tab, setTab] = useState(0);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['student-dashboard'],
    queryFn: fetchStudentDashboard,
  });

  const available = data?.available_exams ?? [];
  const active = data?.active_exams ?? [];
  const results = data?.results ?? [];
  const termLabel = [school?.current_term, school?.academic_session].filter(Boolean).join(' · ') || 'Current term';

  const openBrief = (exam: ExamItem) => {
    router.push({ pathname: '/(student)/brief', params: { examId: String(exam.id) } } as any);
  };

  const renderExamCard = (exam: ExamItem, isInProgress: boolean) => (
    <Pressable
      key={exam.id}
      onPress={() => openBrief(exam)}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.examCard,
        {
          backgroundColor: colors.wash,
          borderColor: colors.rule,
          opacity: pressed ? 0.78 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.cover,
          { backgroundColor: isDark ? '#282828' : '#141414' },
        ]}
      >
        <SignatureMotif seedName={exam.title} size={52} color="#ffffff" />
      </View>
      <View style={styles.grow}>
        <Text style={[styles.kind, { color: colors.muted }]}>
          {isInProgress ? 'In progress' : exam.is_jamb ? 'JAMB CBT' : 'School exam'}
        </Text>
        <Text numberOfLines={2} style={[styles.cardTitle, { color: colors.ink }]}>
          {exam.title}
        </Text>
        <Text style={[styles.meta, { color: colors.muted }]}>
          {isInProgress
            ? `${exam.answered_count ?? 0}/${exam.question_count} answered · ${
                exam.attempt_status === 'paused' ? 'Paused' : `${exam.duration_minutes} min`
              }`
            : `${exam.question_count} question${exam.question_count === 1 ? '' : 's'} · ${exam.duration_minutes} min`}
        </Text>
      </View>
      <Icon name={isInProgress ? 'play' : 'arrow-up-right'} size={19} color={colors.ink} />
    </Pressable>
  );

  const activeRows = tab === 0 ? available : tab === 1 ? active : results;
  const heading = ['Ready to start', 'Continue working', 'Past papers'][tab];

  return (
    <ScreenFrame
      hasBottomNav
      refreshing={isFetching}
      onRefresh={() => refetch()}
      header={<PageHead title="My exams" description={termLabel} />}
    >
      <TourTarget id="student.exams.tabs">
        <SegmentedTabs
          options={['Available', 'In progress', 'Completed']}
          selectedIndex={tab}
          onChange={setTab}
        />
      </TourTarget>

      {tab === 0 && available.length === 0 ? (
        active.length > 0 ? (
          <View style={styles.emptyBox}>
            <Icon name="clock" size={34} color={colors.muted} />
            <Text style={[styles.emptyTitle, { color: colors.ink }]}>Nothing new to start</Text>
            <Text style={[styles.emptySub, { color: colors.muted }]}>
              {active.length} exam{active.length === 1 ? '' : 's'} in progress.
            </Text>
            <LinkButton title="Continue working" icon="arrow" onPress={() => setTab(1)} />
          </View>
        ) : (
          <ClearSkyCard
            hasResults={results.length > 0}
            actionLabel="Past papers"
            onAction={() => setTab(2)}
          />
        )
      ) : (
        <>
          <View style={styles.listIntro}>
            <Text style={[styles.listTitle, { color: colors.ink }]}>{heading}</Text>
            <Text style={[styles.listCount, { color: colors.muted }]}>
              {String(activeRows.length).padStart(2, '0')}
            </Text>
          </View>

          {tab === 0 ? available.map((e) => renderExamCard(e, false)) : null}
          {tab === 1 ? (
            active.length > 0 ? (
              active.map((e) => renderExamCard(e, true))
            ) : (
              <View style={styles.emptyBox}>
                <Icon name="check-circle" size={34} color={colors.muted} />
                <Text style={[styles.emptyTitle, { color: colors.ink }]}>No active exams</Text>
                <Text style={[styles.emptySub, { color: colors.muted }]}>
                  Start a paper to resume it here.
                </Text>
                <LinkButton title="View available exams" icon="arrow" onPress={() => setTab(0)} />
              </View>
            )
          ) : null}

          {tab === 2 ? (
            results.length > 0 ? (
              results.map((r, idx) => (
                <Cell
                  key={r.attempt_id}
                  icon="doc"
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
                  borderTop={idx > 0}
                  onPress={() =>
                    router.push({
                      pathname: '/(student)/score',
                      params: { attemptId: String(r.attempt_id) },
                    } as any)
                  }
                />
              ))
            ) : (
              <View style={styles.emptyBox}>
                <Icon name="check-circle" size={34} color={colors.muted} />
                <Text style={[styles.emptyTitle, { color: colors.ink }]}>No submissions</Text>
                <Text style={[styles.emptySub, { color: colors.muted }]}>
                  Submitted exams will appear here.
                </Text>
              </View>
            )
          ) : null}
        </>
      )}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  listIntro: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 20,
    marginBottom: 10,
  },
  listTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    letterSpacing: -0.3,
  },
  listCount: {
    fontFamily: fonts.monoMedium,
    fontSize: 13,
  },
  examCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    padding: 13,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 10,
  },
  cover: {
    width: 60,
    height: 60,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  kind: {
    fontFamily: fonts.medium,
    fontSize: 11,
    marginBottom: 2,
  },
  cardTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.3,
  },
  meta: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 3,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 44,
    gap: 8,
  },
  emptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    marginTop: 4,
  },
  emptySub: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    textAlign: 'center',
  },
  scoreVal: {
    fontFamily: fonts.bold,
    fontSize: 19,
    fontVariant: ['tabular-nums'],
  },
});
