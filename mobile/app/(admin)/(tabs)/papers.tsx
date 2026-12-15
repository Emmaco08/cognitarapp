import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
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
  Icon,
  LinkButton,
  PageHead,
  PrimaryButton,
  ScreenFrame,
  Subtitle,
  TourTarget,
} from '../../../src/components/ui';
import { setNextNavIntent } from '../../../src/motion/navigationIntent';
import { StaggerItem } from '../../../src/motion/v11Motion';

const STATUS_TABS = ['All', 'Live', 'Inactive', 'Deactivated'];

export default function AdminPapersScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const showToast = useUiStore((s) => s.showToast);

  const [statusIdx, setStatusIdx] = useState(0);
  const [classFilter, setClassFilter] = useState('All classes');
  const [filterOpen, setFilterOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkSheetOpen, setBulkSheetOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['admin-exams'],
    queryFn: () => fetchExams(),
  });

  const allExams = data?.exams ?? [];
  const liveCount = allExams.filter((e) => e.is_active).length;

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    allExams.forEach((e) => e.target_class && set.add(e.target_class));
    if (set.size === 0) ['SS 3', 'SS 2', 'SS 1', 'JSS 3'].forEach((c) => set.add(c));
    return ['All classes', ...Array.from(set)];
  }, [allExams]);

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

  const runBulk = async (action: 'activate' | 'deactivate' | 'release_results') => {
    if (!selectedIds.length) return;
    setBulkBusy(true);
    try {
      await bulkUpdateExams({ exam_ids: selectedIds, action });
      showToast(`Updated ${selectedIds.length} paper${selectedIds.length === 1 ? '' : 's'}`);
      setSelectedIds([]);
      setSelectMode(false);
      setBulkSheetOpen(false);
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Bulk action failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  const listTrigger = `${statusIdx}:${classFilter}`;

  return (
    <ScreenFrame
      hasBottomNav={!selectMode}
      refreshing={isFetching}
      onRefresh={() => refetch()}
      header={
        <PageHead
          title="Papers"
          description={`${allExams.length} exam${allExams.length === 1 ? '' : 's'} · ${liveCount} live`}
          right={
            <View style={styles.headRight}>
              <LinkButton
                title={selectMode ? 'Done' : 'Select'}
                onPress={() => {
                  setSelectMode((v) => !v);
                  setSelectedIds([]);
                }}
              />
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
            disabled={selectedIds.length === 0}
            loading={bulkBusy}
            onPress={() => setBulkSheetOpen(true)}
          />
        ) : undefined
      }
    >
      {/* 1. Borderless wash .adSearch */}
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

      {/* 2. Horizontal full-pill .adPills */}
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

      {/* 3. Inverted dark Common Entrance banner (.adStrip.inverse: M063 index 0) */}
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
          actionLabel="Select visible"
          onAction={() => setSelectedIds(exams.map((e) => e.id))}
        />
      )}

      {/* 4. Paper rows (.adPaper: M063 indices 1..N) */}
      {exams.length === 0 ? (
        <View style={[styles.zeroBlock, { backgroundColor: colors.wash }]}>
          <Icon name="doc" size={25} color={colors.ink} />
          <Text style={[styles.zeroTitle, { color: colors.ink }]}>No papers here</Text>
          <Text style={[styles.zeroSub, { color: colors.muted }]}>
            Try another class or status.
          </Text>
        </View>
      ) : (
        exams.map((e, idx) => {
          const picked = selectMode && selectedIds.includes(e.id);
          return (
            <StaggerItem key={e.id} family="admin" index={idx + 1} triggerKey={listTrigger}>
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
                    {`${e.target_class} · ${e.created_by_name || 'Chidi Eze'}`}
                  </Text>
                  <Text style={[styles.adPaperMeta, { color: colors.muted }]} numberOfLines={1}>
                    {`${e.question_count} question${e.question_count === 1 ? '' : 's'} · ${e.duration_minutes} min`}
                  </Text>
                </View>
                <AdminStatePill active={Boolean(e.is_active)} label={e.is_active ? 'Live' : 'Inactive'} />
              </Pressable>
            </StaggerItem>
          );
        })
      )}

      {/* 5. Exam records Deck */}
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

      {/* Filter by Class Sheet */}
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

      {/* Manage Selected Sheet */}
      <BottomSheet
        visible={bulkSheetOpen}
        title="Manage papers"
        onClose={() => setBulkSheetOpen(false)}
      >
        <Cell
          icon="play"
          title="Start selected"
          onPress={() => runBulk('activate')}
        />
        <Cell
          icon="pause"
          title="Stop selected"
          borderTop
          onPress={() => runBulk('deactivate')}
        />
        <Cell
          icon="eye"
          title="Release results"
          borderTop
          onPress={() => runBulk('release_results')}
        />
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
    marginTop: 4,
    marginBottom: 4,
  },
  adSearchInput: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 14,
    paddingVertical: 9,
  },
  adPills: {
    gap: 7,
    paddingVertical: 11,
    paddingBottom: 14,
  },
  pill: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    minHeight: 36,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    fontFamily: fonts.bold,
    fontSize: 12,
  },
  activeClassChip: {
    alignSelf: 'flex-start',
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 30,
    marginBottom: 10,
  },
  adStripInverse: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    borderRadius: 18,
    paddingVertical: 15,
    paddingHorizontal: 16,
    marginTop: 2,
    marginBottom: 10,
  },
  stripTitle: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 15,
    letterSpacing: -0.35,
  },
  stripSub: {
    color: '#cfcfcf',
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 2,
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  adPaper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 16,
  },
  adSheetIcon: {
    width: 43,
    height: 49,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adPaperTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    letterSpacing: -0.4,
    lineHeight: 20,
  },
  adPaperSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 2,
  },
  adPaperMeta: {
    fontFamily: fonts.medium,
    fontSize: 11,
    marginTop: 1,
  },
  zeroBlock: {
    alignItems: 'center',
    paddingVertical: 30,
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
    marginBottom: 4,
  },
  adList: {
    borderRadius: 21,
    paddingVertical: 1,
  },
  adTile: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
