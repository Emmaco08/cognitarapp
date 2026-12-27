import { OfflineDraftLink } from '../../../src/offline/OfflineDraftLink';
import { AdminRetry } from '../../../src/components/admin/AdminRetry';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { bulkUpdateExams, fetchExams } from '../../../src/api';
import { useUiStore } from '../../../src/stores/uiStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import {
  AdminStatePill,
  BottomSheet,
  Cell,
  CircleButton,
  Deck,
  Gap,
  GlassPapersSkeleton,
  Icon,
  LinkButton,
  Note,
  PageHead,
  PaginationBar,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  Subtitle,
  TourTarget,
  usePagination,
} from '../../../src/components/ui';
import { setNextNavIntent } from '../../../src/motion/navigationIntent';
import { StaggerItem } from '../../../src/motion/v11Motion';

const STATUS_TABS = ['All', 'Live', 'Inactive', 'Deactivated'];

type BulkActionKind =
  | 'activate'
  | 'deactivate'
  | 'soft_deactivate'
  | 'restore'
  | 'release_results'
  | 'hide_results'
  | 'delete';

export default function AdminPapersScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, isDark } = useTheme();
  const showToast = useUiStore((s) => s.showToast);

  const [statusIdx, setStatusIdx] = useState(0);
  const [classFilter, setClassFilter] = useState('All classes');
  const [filterOpen, setFilterOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkSheetOpen, setBulkSheetOpen] = useState(false);
  const [pendingBulkAction, setPendingBulkAction] = useState<{
    action: BulkActionKind;
    title: string;
    body: string;
    cta: string;
    icon: string;
  } | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const { data, isLoading, isError, isPaused, isFetching, refetch } = useQuery({
    queryKey: ['admin-exams'],
    queryFn: () => fetchExams(),
  });

  const allExams = data?.exams ?? [];
  const selectionCurrent = useMemo(() => {
    if (!data || isError || isPaused || !selectedIds.length) return false;
    const available = new Set(data.exams.map((e) => e.id));
    return selectedIds.every((id) => available.has(id));
  }, [data, isError, isPaused, selectedIds]);

  React.useEffect(() => {
    // An interrupted refresh must not revive an old delete/release confirmation.
    if (!selectionCurrent) {
      setBulkSheetOpen(false);
      setPendingBulkAction(null);
      if (selectedIds.length) setSelectedIds([]);
    }
  }, [selectionCurrent, selectedIds.length]);
  const liveCount = allExams.filter((e) => e.is_active && !e.deactivated).length;

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    (data?.all_classes ?? data?.classes ?? []).forEach((c) => c && set.add(c));
    allExams.forEach((e) => e.target_class && set.add(e.target_class));
    return ['All classes', ...Array.from(set)];
  }, [allExams, data?.all_classes, data?.classes]);

  const exams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allExams.filter((e) => {
      if (statusIdx === 1 && (!e.is_active || e.deactivated)) return false;
      if (statusIdx === 2 && (e.is_active || e.deactivated)) return false;
      if (statusIdx === 3 && !e.deactivated) return false;
      if (classFilter !== 'All classes' && e.target_class !== classFilter) return false;
      if (!q) return true;
      return `${e.title} ${e.subject} ${e.target_class} ${e.created_by_name || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [allExams, statusIdx, classFilter, search]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const pushRoute = (dest: any) => {
    setNextNavIntent('push');
    router.push(dest);
  };

  const requestBulkConfirm = (
    action: BulkActionKind,
    title: string,
    body: string,
    cta: string,
    icon: string
  ) => {
    setBulkSheetOpen(false);
    setPendingBulkAction({ action, title, body, cta, icon });
  };

  const executeConfirmedBulk = async () => {
    if (!selectionCurrent || !pendingBulkAction || bulkBusy) return;
    setBulkBusy(true);
    try {
      await bulkUpdateExams({ exam_ids: selectedIds, action: pendingBulkAction.action });
      showToast(`Updated ${selectedIds.length} paper${selectedIds.length === 1 ? '' : 's'}`);
      setSelectedIds([]);
      setSelectMode(false);
      setPendingBulkAction(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-exams'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-control'] }),
        queryClient.invalidateQueries({ queryKey: ['teacher-exams'] }),
      ]);
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Bulk action failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  const listTrigger = `${statusIdx}:${classFilter}:${search}`;
  const pagedExams = usePagination(exams, 10, listTrigger);

  return (
    <ScreenFrame
      hasBottomNav={!selectMode}
      refreshing={isFetching && !isLoading}
      onRefresh={() => refetch()}
      header={
        <PageHead
          title="Papers"
          description={isError || isPaused ? 'Papers unavailable' : !data ? 'Loading papers...' : `${allExams.length} exam${allExams.length === 1 ? '' : 's'} · ${liveCount} live`}
          right={
            <View style={styles.headRight}>
              <TourTarget id="admin.papers.select"><LinkButton
                title={selectMode ? 'Done' : 'Select'}
                onPress={() => {
                  setSelectMode((v) => !v);
                  setSelectedIds([]);
                }}
              /></TourTarget>
              <CircleButton
                icon="filter"
                size={40}
                iconSize={18}
                accessibilityLabel="Filter by class"
                onPress={() => setFilterOpen(true)}
              />
            </View>
          }
        />
      }
      footer={
        selectMode ? (
          <PrimaryButton
            title={`Manage selected (${selectedIds.length})`}
            icon="sliders"
            disabled={!selectionCurrent}
            loading={bulkBusy}
            onPress={() => setBulkSheetOpen(true)}
          />
        ) : undefined
      }
    >
      <View style={[styles.adSearch, { backgroundColor: colors.wash }]}>
        <Icon name="search" size={17} color={colors.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Exam, subject, teacher or class"
          placeholderTextColor={colors.placeholder}
          style={[styles.adSearchInput, { color: colors.ink }]}
        />
        {search.length > 0 ? (
          <Pressable onPress={() => setSearch('')} accessibilityLabel="Clear search">
            <Icon name="x" size={16} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>

      <TourTarget id="admin.papers.pills">
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.adPills}
        >
          {STATUS_TABS.map((f, idx) => {
            const on = idx === statusIdx;
            return (
              <Pressable
                key={f}
                onPress={() => setStatusIdx(idx)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[styles.pill, { backgroundColor: on ? colors.ink : colors.wash }]}
              >
                <Text style={[styles.pillText, { color: on ? colors.paper : colors.ink }]}>{f}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </TourTarget>

      {classFilter !== 'All classes' ? (
        <Pressable
          onPress={() => setClassFilter('All classes')}
          style={[styles.activeClassChip, { backgroundColor: colors.ink }]}
        >
          <Text style={[styles.pillText, { color: colors.paper }]}>{`${classFilter} ×`}</Text>
        </Pressable>
      ) : null}

      {!selectMode ? <OfflineDraftLink role="admin" /> : null}

      {!selectMode ? (
        <StaggerItem family="admin" index={0}>
          <Pressable
            onPress={() => pushRoute('/(admin)/entrance')}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.adStripInverse,
              {
                backgroundColor: isDark ? '#232323' : '#141414',
                borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'transparent',
                borderWidth: isDark ? 1 : 0,
                opacity: pressed ? 0.9 : 1,
              },
            ]}
          >
            <Icon name="grad" size={24} color="#ffffff" />
            <View style={styles.grow}>
              <Text style={styles.stripTitle}>Common Entrance</Text>
              <Text style={styles.stripSub}>Exams & admissions</Text>
            </View>
            <Icon name="arrow-up-right" size={18} color="#ffffff" />
          </Pressable>
        </StaggerItem>
      ) : (
        <Subtitle
          title={`${selectedIds.length} selected`}
          actionLabel={selectedIds.length === exams.length && exams.length > 0 ? 'Clear' : 'Select visible'}
          onAction={() =>
            setSelectedIds(
              selectedIds.length === exams.length ? [] : exams.map((e) => e.id)
            )
          }
        />
      )}

      {isLoading && !data ? (
        <GlassPapersSkeleton layout="admin" />
      ) : isError || isPaused || !data ? (
        <AdminRetry title="Papers unavailable" retry={refetch} busy={isFetching} />
      ) : exams.length === 0 ? (
        <View style={[styles.zeroBlock, { backgroundColor: colors.wash }]}>
          <Icon name="doc" size={25} color={colors.ink} />
          <Text style={[styles.zeroTitle, { color: colors.ink }]}>No papers here</Text>
          <Text style={[styles.zeroSub, { color: colors.muted }]}>
            Try another class or status.
          </Text>
        </View>
      ) : (
        <>
          {pagedExams.items.map((e, idx) => {
            const picked = selectMode && selectedIds.includes(e.id);
            const statusLabel = e.deactivated ? 'Deactivated' : e.is_active ? 'Live' : 'Inactive';
            return (
              <StaggerItem key={e.id} family="admin" index={idx + 1} triggerKey={`${listTrigger}:${pagedExams.page}`}>
                <Pressable
                  onPress={() =>
                    selectMode
                      ? toggleSelect(e.id)
                      : pushRoute({ pathname: '/(admin)/paper', params: { examId: String(e.id) } })
                  }
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.adPaper,
                    idx > 0 ? { borderTopWidth: 1, borderTopColor: colors.rule } : null,
                    { opacity: pressed ? 0.72 : 1 },
                  ]}
                >
                  <View
                    style={[
                      styles.adSheetIcon,
                      { backgroundColor: picked ? colors.ink : colors.wash },
                    ]}
                  >
                    <Icon
                      name={selectMode ? (picked ? 'check' : 'grid') : e.is_jamb ? 'layers' : 'doc'}
                      size={20}
                      color={picked ? colors.paper : colors.ink}
                    />
                  </View>
                  <View style={styles.grow}>
                    <Text style={[styles.adPaperTitle, { color: colors.ink }]} numberOfLines={1}>
                      {e.title}
                    </Text>
                    <Text style={[styles.adPaperSub, { color: colors.muted }]} numberOfLines={1}>
                      {[e.target_class, e.created_by_name].filter(Boolean).join(' · ') || 'School paper'}
                    </Text>
                    <Text style={[styles.adPaperMeta, { color: colors.muted }]} numberOfLines={1}>
                      {`${e.question_count} question${e.question_count === 1 ? '' : 's'} · ${e.duration_minutes} min`}
                    </Text>
                  </View>
                  <AdminStatePill active={Boolean(e.is_active && !e.deactivated)} label={statusLabel} />
                </Pressable>
              </StaggerItem>
            );
          })}
          <PaginationBar
            page={pagedExams.page}
            totalPages={pagedExams.totalPages}
            totalItems={pagedExams.totalItems}
            startIndex={pagedExams.startIndex}
            endIndex={pagedExams.endIndex}
            itemLabel="papers"
            onPrev={pagedExams.prevPage}
            onNext={pagedExams.nextPage}
            onGoToPage={pagedExams.setPage}
          />
        </>
      )}

      <Subtitle title="Exam records" style={styles.sectionHead} />
      <StaggerItem family="admin" index={Math.min(exams.length + 1, 8)} triggerKey={listTrigger}>
        <Deck style={styles.adList}>
          <Cell
            left={
              <View style={[styles.adTile, { backgroundColor: colors.wash }]}>
                <Icon name="clock" size={17} color={colors.ink} />
              </View>
            }
            title="All attempts"
            compact
            onPress={() => pushRoute('/(admin)/reports')}
          />
          <Cell
            left={
              <View style={[styles.adTile, { backgroundColor: colors.wash }]}>
                <Icon name="activity" size={17} color={colors.ink} />
              </View>
            }
            title="Live support"
            compact
            borderTop
            onPress={() => pushRoute('/(admin)/live')}
          />
          <Cell
            left={
              <View style={[styles.adTile, { backgroundColor: colors.wash }]}>
                <Icon name="eye" size={17} color={colors.ink} />
              </View>
            }
            title="Release results"
            compact
            borderTop
            onPress={() => pushRoute('/(admin)/releases')}
          />
        </Deck>
      </StaggerItem>
      <Gap size={12} />

      <BottomSheet
        visible={filterOpen}
        title="Filter by class"
        onClose={() => setFilterOpen(false)}
      >
        {classOptions.map((cls, idx) => (
          <Cell
            key={cls}
            icon="grad"
            title={cls}
            borderTop={idx > 0}
            right={
              <Icon
                name={cls === classFilter ? 'check' : 'chevron-right'}
                size={16}
                color={cls === classFilter ? colors.ink : colors.muted}
              />
            }
            onPress={() => {
              setClassFilter(cls);
              setFilterOpen(false);
            }}
          />
        ))}
      </BottomSheet>

      <BottomSheet
        visible={bulkSheetOpen && selectionCurrent}
        title={`Manage ${selectedIds.length} paper${selectedIds.length === 1 ? '' : 's'}`}
        onClose={() => setBulkSheetOpen(false)}
      >
        <Cell
          icon="play"
          title="Start selected"
          subtitle="Make selected papers available to students"
          onPress={() =>
            requestBulkConfirm(
              'activate',
              'Start selected exams?',
              `This opens ${selectedIds.length} exam(s) for eligible students immediately.`,
              'Start exams',
              'play'
            )
          }
        />
        <Cell
          icon="pause"
          title="Stop selected"
          subtitle="Close entry for new sittings"
          borderTop
          onPress={() =>
            requestBulkConfirm(
              'deactivate',
              'Stop selected exams?',
              `This stops ${selectedIds.length} exam(s) so students cannot begin new sittings.`,
              'Stop exams',
              'pause'
            )
          }
        />
        <Cell
          icon="eye"
          title="Release results"
          borderTop
          onPress={() =>
            requestBulkConfirm(
              'release_results',
              'Release results?',
              `Students will be able to see their released grades for ${selectedIds.length} exam(s).`,
              'Release results',
              'eye'
            )
          }
        />
        <Cell
          icon="lock"
          title="Hide results"
          borderTop
          onPress={() =>
            requestBulkConfirm(
              'hide_results',
              'Hide results?',
              `Scores for ${selectedIds.length} exam(s) will be withheld from students until released again.`,
              'Hide results',
              'lock'
            )
          }
        />
        <Cell
          icon="refresh"
          title="Restore deactivated"
          borderTop
          onPress={() =>
            requestBulkConfirm(
              'restore',
              'Restore selected exams?',
              `Selected deactivated exam(s) will return to inactive status.`,
              'Restore exams',
              'refresh'
            )
          }
        />
        <Cell
          icon="trash"
          title="Delete selected"
          subtitle="Permanently delete papers with no attempts"
          borderTop
          onPress={() =>
            requestBulkConfirm(
              'delete',
              'Delete selected exams?',
              `This permanently removes ${selectedIds.length} selected paper(s). Papers with completed attempts are protected.`,
              'Delete papers',
              'trash'
            )
          }
        />
      </BottomSheet>

      <BottomSheet
        visible={selectionCurrent && Boolean(pendingBulkAction)}
        title={pendingBulkAction?.title || 'Confirm action'}
        medallionIcon={pendingBulkAction?.icon || 'check'}
        adminSeal
        onClose={() => setPendingBulkAction(null)}
      >
        <Note plain text={pendingBulkAction?.body || ''} />
        <Gap size={12} />
        <PrimaryButton
          title={bulkBusy ? 'Updating...' : pendingBulkAction?.cta || 'Confirm'}
          icon={pendingBulkAction?.icon || 'check'}
          loading={bulkBusy}
          onPress={executeConfirmedBulk}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setPendingBulkAction(null)} />
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  headRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  adSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    borderRadius: 16,
    paddingHorizontal: 14,
    minHeight: 46,
    marginTop: 10,
    marginBottom: 10,
  },
  adSearchInput: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 14,
    paddingVertical: 9,
  },
  adPills: {
    gap: 7,
    paddingBottom: 8,
  },
  pill: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 30,
  },
  pillText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  activeClassChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 30,
    marginBottom: 8,
  },
  adStripInverse: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    borderRadius: 21,
    paddingVertical: 16,
    paddingHorizontal: 17,
    marginTop: 6,
    marginBottom: 10,
  },
  stripTitle: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 15.5,
    letterSpacing: -0.35,
  },
  stripSub: {
    color: 'rgba(255,255,255,0.68)',
    fontFamily: fonts.medium,
    fontSize: 12.5,
    marginTop: 2,
  },
  adPaper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 15,
  },
  adSheetIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  adPaperTitle: {
    fontFamily: fonts.bold,
    fontSize: 15.5,
    letterSpacing: -0.35,
  },
  adPaperSub: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    marginTop: 3,
  },
  adPaperMeta: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    marginTop: 2,
  },
  zeroBlock: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 15,
    borderRadius: 21,
    marginVertical: 8,
  },
  zeroTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    marginTop: 10,
  },
  zeroSub: {
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: 4,
  },
  sectionHead: {
    marginTop: 18,
    marginBottom: 6,
  },
  adList: {
    borderRadius: 21,
  },
  adTile: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
