import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { StudentLoadIssue } from '../../../src/components/exam/StudentLoadIssue';
import { markDetail } from '../../../src/utils/studentMarks';
import { ExamItem, fetchStudentDashboard } from '../../../src/api';
import { useAuthStore } from '../../../src/stores/authStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import {
  Cell,
  GlassPapersSkeleton,
  Icon,
  LinkButton,
  PageHead,
  PaginationBar,
  ScreenFrame,
  SegmentedTabs,
  Tag,
  TourTarget,
  usePagination,
} from '../../../src/components/ui';
import { SignatureWeave } from '../../../src/components/art/SignatureWeave';
import { ClearSkyCard } from '../../../src/components/exam/ClearSkyCard';
import { StaggerItem } from '../../../src/motion/v11Motion';
import { setNextNavIntent } from '../../../src/motion/navigationIntent';

export default function StudentExamsScreen() {
  const router = useRouter();
  const { colors, isDark, isCompactWidth } = useTheme();
  const school = useAuthStore((s) => s.school);
  const [tab, setTab] = useState(0);

  const { data, error, isLoading, isFetching, isPaused, refetch } = useQuery({
    queryKey: ['student-dashboard'],
    queryFn: fetchStudentDashboard,
  });

  const available = data?.available_exams ?? [];
  const active = data?.active_exams ?? [];
  const results = data?.results ?? [];
  const termLabel =
    [school?.current_term, school?.academic_session].filter(Boolean).join(' · ') ||
    'Current term';

  const openBrief = (exam: ExamItem) => {
    setNextNavIntent('push');
    router.push({ pathname: '/(student)/brief', params: { examId: String(exam.id) } } as any);
  };

  const renderExamCard = (exam: ExamItem, isInProgress: boolean, index: number) => (
    <StaggerItem key={exam.id} family="student" index={index} triggerKey={tab}>
      <Pressable
        onPress={() => openBrief(exam)}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.examCard,
          {
            backgroundColor: colors.wash,
            gap: isCompactWidth ? 11 : 15,
            transform: [{ scale: pressed ? 0.954 : 1 }],
          },
        ]}
      >
        <View
          style={[
            styles.cover,
            {
              width: isCompactWidth ? 57 : 68,
              height: isCompactWidth ? 70 : 78,
              backgroundColor: isDark ? '#101010' : '#151515',
              borderColor: isDark ? '#333333' : 'transparent',
              borderWidth: isDark ? 1 : 0,
            },
          ]}
        >
          <SignatureWeave
            seedKey={exam.title}
            size={isCompactWidth ? 56 : 66}
            fixed
          />
        </View>
        <View style={styles.grow}>
          <Text style={[styles.kind, { color: colors.muted }]}>
            {isInProgress ? 'In progress' : exam.is_jamb ? 'JAMB CBT' : 'School exam'}
          </Text>
          <Text
            numberOfLines={2}
            style={[
              styles.cardTitle,
              { color: colors.ink, fontSize: isCompactWidth ? 16 : 18 },
            ]}
          >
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
        <View style={styles.trailingIcon}>
          <Icon name={isInProgress ? 'play' : 'arrow-up-right'} size={19} color={colors.ink} />
        </View>
      </Pressable>
    </StaggerItem>
  );

  const activeRows = tab === 0 ? available : tab === 1 ? active : results;
  const heading = ['Ready to start', 'Continue working', 'Past papers'][tab];
  const pagedAvailable = usePagination(available, 8, tab);
  const pagedActive = usePagination(active, 8, tab);
  const pagedCompleted = usePagination(results, 10, tab);

  return (
    <ScreenFrame
      hasBottomNav
      refreshing={isFetching && !isLoading}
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

      {error || isPaused ? (
        <StudentLoadIssue error={error} retry={refetch} busy={isFetching} stale={!!data} testID="exams-retry" />
      ) : null}

      {!data && (error || isPaused) ? null : isLoading && !data ? (
        <GlassPapersSkeleton layout={tab === 2 ? 'list' : 'exam'} label="Loading exams" />
      ) : tab === 0 && available.length === 0 ? (
        active.length > 0 ? (
          <View style={styles.emptyBox}>
            <Icon name="clock" size={35} color={colors.muted} />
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

          {tab === 0 ? (
            <>
              {pagedAvailable.items.map((e, idx) => renderExamCard(e, false, idx))}
              <PaginationBar
                page={pagedAvailable.page}
                totalPages={pagedAvailable.totalPages}
                totalItems={pagedAvailable.totalItems}
                startIndex={pagedAvailable.startIndex}
                endIndex={pagedAvailable.endIndex}
                itemLabel="exams"
                onPrev={pagedAvailable.prevPage}
                onNext={pagedAvailable.nextPage}
                onGoToPage={pagedAvailable.setPage}
              />
            </>
          ) : null}
          {tab === 1 ? (
            active.length > 0 ? (
              <>
                {pagedActive.items.map((e, idx) => renderExamCard(e, true, idx))}
                <PaginationBar
                  page={pagedActive.page}
                  totalPages={pagedActive.totalPages}
                  totalItems={pagedActive.totalItems}
                  startIndex={pagedActive.startIndex}
                  endIndex={pagedActive.endIndex}
                  itemLabel="exams"
                  onPrev={pagedActive.prevPage}
                  onNext={pagedActive.nextPage}
                  onGoToPage={pagedActive.setPage}
                />
              </>
            ) : (
              <View style={styles.emptyBox}>
                <Icon name="check-circle" size={35} color={colors.muted} />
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
              <>
                {pagedCompleted.items.map((r, idx) => (
                  <StaggerItem key={r.attempt_id} family="scroll" index={idx} triggerKey={`${tab}:${pagedCompleted.page}`}>
                    <Cell
                      icon="doc"
                      title={r.exam_title}
                      subtitle={markDetail(r)}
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
                      onPress={() => {
                        setNextNavIntent('push');
                        router.push({
                          pathname: '/(student)/score',
                          params: { attemptId: String(r.attempt_id) },
                        } as any);
                      }}
                    />
                  </StaggerItem>
                ))}
                <PaginationBar
                  page={pagedCompleted.page}
                  totalPages={pagedCompleted.totalPages}
                  totalItems={pagedCompleted.totalItems}
                  startIndex={pagedCompleted.startIndex}
                  endIndex={pagedCompleted.endIndex}
                  itemLabel="papers"
                  onPrev={pagedCompleted.prevPage}
                  onNext={pagedCompleted.nextPage}
                  onGoToPage={pagedCompleted.setPage}
                />
              </>
            ) : (
              <View style={styles.emptyBox}>
                <Icon name="check-circle" size={35} color={colors.muted} />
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
    marginTop: 26,
    marginBottom: 13,
  },
  listTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    letterSpacing: -0.65,
  },
  listCount: {
    fontFamily: fonts.monoMedium,
    fontSize: 13,
    letterSpacing: -0.3,
  },
  examCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 13,
    paddingBottom: 13,
    paddingLeft: 13,
    paddingRight: 16,
    borderRadius: 23,
    marginBottom: 12,
  },
  cover: {
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  kind: {
    fontFamily: fonts.semibold,
    fontSize: 11,
  },
  cardTitle: {
    fontFamily: fonts.bold,
    lineHeight: 22,
    letterSpacing: -0.7,
    marginVertical: 2,
  },
  meta: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 2,
  },
  trailingIcon: {
    alignSelf: 'flex-start',
    marginTop: 5,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 48,
    gap: 8,
  },
  emptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    marginTop: 6,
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
