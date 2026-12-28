import { AdminRetry } from '../../src/components/admin/AdminRetry';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { clearLogs, fetchLogs } from '../../src/api';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  BottomSheet,
  Cell,
  CircleButton,
  Deck,
  Gap,
  GlassListSkeleton,
  Note,
  PaginationBar,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  SegmentedTabs,
  Tag,
  TitleBlock,
  TopBar,
  usePagination,
} from '../../src/components/ui';
import { RiseView, StaggerItem } from '../../src/motion/v11Motion';

const VIEW_MODES = ['All', 'By student', 'By paper'];
const MODE_KEYS = ['all', 'student', 'paper'] as const;

export default function AdminWarningsScreen() {
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);

  const [modeIdx, setModeIdx] = useState(0);
  const mode = MODE_KEYS[modeIdx];
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  const { data, isLoading, isError, isPaused, isFetching, refetch } = useQuery({
    queryKey: ['admin-warnings'],
    queryFn: () => fetchLogs('warnings'),
  });

  const warnings = data?.warning_logs ?? [];

  const groupedByStudent = useMemo(() => {
    const map = new Map<string, { name: string; count: number; papers: Set<string>; latest: string }>();
    for (const w of warnings) {
      const key = w.student_name || 'Student';
      const cur = map.get(key) ?? { name: key, count: 0, papers: new Set<string>(), latest: w.created_at || '' };
      cur.count += 1;
      if (w.exam_title) cur.papers.add(w.exam_title);
      if (w.created_at && w.created_at > cur.latest) cur.latest = w.created_at;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [warnings]);

  const groupedByPaper = useMemo(() => {
    const map = new Map<string, { title: string; count: number; students: Set<string>; latest: string }>();
    for (const w of warnings) {
      const key = w.exam_title || 'Exam';
      const cur = map.get(key) ?? { title: key, count: 0, students: new Set<string>(), latest: w.created_at || '' };
      cur.count += 1;
      if (w.student_name) cur.students.add(w.student_name);
      if (w.created_at && w.created_at > cur.latest) cur.latest = w.created_at;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [warnings]);

  const pagedAll = usePagination(warnings, 15, mode);
  const pagedStudents = usePagination(groupedByStudent, 15, mode);
  const pagedPapers = usePagination(groupedByPaper, 15, mode);

  const handleClearAll = async () => {
    setClearing(true);
    try {
      await clearLogs('warnings');
      queryClient.setQueryData(['admin-warnings'], (prev: any) =>
        prev ? { ...prev, warning_logs: [] } : { audit_logs: [], warning_logs: [] }
      );
      setConfirmClear(false);
      showToast('Warning log cleared');
      await queryClient.invalidateQueries({ queryKey: ['admin-warnings'] });
    } catch (err: any) {
      showToast(err?.message || 'Unable to clear warnings.');
    } finally {
      setClearing(false);
    }
  };

  return (
    <ScreenFrame
      header={
        <TopBar
          title="Exam warnings"
          right={
            !isError && !isPaused && warnings.length > 0 ? (
              <CircleButton
                icon="trash"
                size={38}
                iconSize={18}
                onPress={() => setConfirmClear(true)}
                accessibilityLabel="Clear all warnings"
              />
            ) : undefined
          }
        />
      }
      refreshing={isFetching && !isLoading}
      onRefresh={() => refetch()}
    >
      <RiseView>
        <TitleBlock
          title="Proctoring events"
          subtitle="Focus switches and anti-cheating events recorded during live exams."
        />
      </RiseView>

      <SegmentedTabs
        options={VIEW_MODES}
        selectedIndex={modeIdx}
        onChange={setModeIdx}
      />
      <Gap size={12} />

      {isLoading && !data ? (
        <GlassListSkeleton leading="icon" label="Loading exam warnings" />
      ) : isError || isPaused || !data ? (
        <AdminRetry title="Exam warnings unavailable" retry={refetch} busy={isFetching} />
      ) : warnings.length === 0 ? (
        <Note title="Clean record" text="No proctoring warnings recorded." />
      ) : mode === 'student' ? (
        <>
          <Deck>
            {pagedStudents.items.map((item, idx) => (
              <StaggerItem key={item.name} family="admin" index={Math.min(idx, 10)} triggerKey={pagedStudents.page}>
                <Cell
                  icon="user"
                  title={item.name}
                  subtitle={`${item.papers.size} paper${item.papers.size === 1 ? '' : 's'} affected`}
                  right={<Tag label={`${item.count} alert${item.count === 1 ? '' : 's'}`} filled={item.count >= 3} />}
                  borderTop={idx > 0}
                />
              </StaggerItem>
            ))}
          </Deck>
          <PaginationBar
            page={pagedStudents.page}
            totalPages={pagedStudents.totalPages}
            totalItems={pagedStudents.totalItems}
            startIndex={pagedStudents.startIndex}
            endIndex={pagedStudents.endIndex}
            itemLabel="students"
            onPrev={pagedStudents.prevPage}
            onNext={pagedStudents.nextPage}
            onGoToPage={pagedStudents.setPage}
          />
        </>
      ) : mode === 'paper' ? (
        <>
          <Deck>
            {pagedPapers.items.map((item, idx) => (
              <StaggerItem key={item.title} family="admin" index={Math.min(idx, 10)} triggerKey={pagedPapers.page}>
                <Cell
                  icon="file"
                  title={item.title}
                  subtitle={`${item.students.size} student${item.students.size === 1 ? '' : 's'} flagged`}
                  right={<Tag label={`${item.count} alert${item.count === 1 ? '' : 's'}`} filled={item.count >= 3} />}
                  borderTop={idx > 0}
                />
              </StaggerItem>
            ))}
          </Deck>
          <PaginationBar
            page={pagedPapers.page}
            totalPages={pagedPapers.totalPages}
            totalItems={pagedPapers.totalItems}
            startIndex={pagedPapers.startIndex}
            endIndex={pagedPapers.endIndex}
            itemLabel="papers"
            onPrev={pagedPapers.prevPage}
            onNext={pagedPapers.nextPage}
            onGoToPage={pagedPapers.setPage}
          />
        </>
      ) : (
        <>
          <Deck>
            {pagedAll.items.map((w, idx) => {
              const stamp = w.created_at ? w.created_at.slice(0, 16).replace('T', ' ') : '';
              return (
                <StaggerItem key={String(w.id)} family="admin" index={Math.min(idx, 10)} triggerKey={pagedAll.page}>
                  <Cell
                    icon="shield"
                    title={w.student_name}
                    subtitle={[w.exam_title, w.event_type, stamp].filter(Boolean).join(' · ')}
                    right={<Tag label="Alert" />}
                    borderTop={idx > 0}
                  />
                </StaggerItem>
              );
            })}
          </Deck>
          <PaginationBar
            page={pagedAll.page}
            totalPages={pagedAll.totalPages}
            totalItems={pagedAll.totalItems}
            startIndex={pagedAll.startIndex}
            endIndex={pagedAll.endIndex}
            itemLabel="warnings"
            onPrev={pagedAll.prevPage}
            onNext={pagedAll.nextPage}
            onGoToPage={pagedAll.setPage}
          />
        </>
      )}

      <BottomSheet
        visible={confirmClear}
        title="Clear all exam warnings?"
        medallionIcon="trash"
        adminSeal
        onClose={() => setConfirmClear(false)}
      >
        <Text style={[styles.confirmCopy, { color: colors.muted }]}>
          This clears all {warnings.length} recorded proctoring warning{warnings.length === 1 ? '' : 's'} for your school. Exam scores and attempts are not affected.
        </Text>
        <Gap size={16} />
        <PrimaryButton
          title={clearing ? 'Clearing...' : 'Clear warning log'}
          icon="trash"
          loading={clearing}
          onPress={handleClearAll}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setConfirmClear(false)} />
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  confirmCopy: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 22,
  },
});
