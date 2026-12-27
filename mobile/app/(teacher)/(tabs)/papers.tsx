import { OfflineDraftLink } from '../../../src/offline/OfflineDraftLink';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchExams } from '../../../src/api';
import { useAuthStore } from '../../../src/stores/authStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import { hasTeacherCommonEntranceAccess } from '../../../src/utils/rbac';
import {
  BottomSheet,
  Cell,
  CircleButton,
  Deck,
  Gap,
  GlassPapersSkeleton,
  Icon,
  Note,
  PageHead,
  PaginationBar,
  PaperStatePill,
  ScreenFrame,
  SecondaryButton,
  SegmentedTabs,
  Subtitle,
  TextField,
  TourTarget,
  usePagination,
} from '../../../src/components/ui';
import { setNextNavIntent } from '../../../src/motion/navigationIntent';
import { StaggerItem } from '../../../src/motion/v11Motion';

const CREATE_METHODS = [
  { path: '/(teacher)/create', icon: 'edit', title: 'Blank paper', sub: 'Set your own questions' },
  { path: '/(teacher)/(tabs)/copilot', icon: 'activity', title: 'Copilot', sub: 'Plan a paper together' },
  { path: '/(teacher)/import', icon: 'upload', title: 'Import', sub: 'File or pasted text' },
  { path: '/(teacher)/jamb', icon: 'layers', title: 'JAMB CBT', sub: 'Mock or practice' },
];

export default function TeacherPapersScreen() {
  const router = useRouter();
  const { colors, isCompactWidth } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);

  const [tab, setTab] = useState(0);
  const [paperClass, setPaperClass] = useState('All classes');
  const [catalogMode, setCatalogMode] = useState(false);
  const [classSheetOpen, setClassSheetOpen] = useState(false);
  const [searchSheetOpen, setSearchSheetOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  const { data, isLoading, isError, isFetching, isPaused, refetch } = useQuery({
    queryKey: ['teacher-exams'],
    queryFn: () => fetchExams(),
  });

  const allExams = useMemo(() => data?.exams ?? [], [data]);

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    (data?.classes ?? []).forEach((c) => c && set.add(c));
    (user?.assigned_classes ?? []).forEach((c) => c && set.add(c));
    (school?.classes ?? []).forEach((c) => c && set.add(c));
    allExams.forEach((e) => e.target_class && set.add(e.target_class));
    return ['All classes', ...Array.from(set)];
  }, [allExams, data?.classes, school?.classes, user]);

  const exams = useMemo(() => {
    return allExams.filter((e) => {
      if (paperClass !== 'All classes' && e.target_class !== paperClass) return false;
      if (tab === 1 && !e.is_active) return false;
      if (tab === 2 && e.is_active) return false;
      return true;
    });
  }, [allExams, paperClass, tab]);

  const searchMatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allExams;
    return allExams.filter((e) =>
      `${e.title} ${e.subject} ${e.target_class}`.toLowerCase().includes(q)
    );
  }, [allExams, search]);

  const term =
    [school?.current_term, school?.academic_session].filter(Boolean).join(' · ') ||
    school?.school_name ||
    'Current term';
  const hasCe = hasTeacherCommonEntranceAccess(user);

  const openMethod = (path: string) => {
    setCreateOpen(false);
    setNextNavIntent(path.includes('/(tabs)/') ? 'tab' : 'push');
    router.push(path as any);
  };

  const openPaper = (examId: number) => {
    setSearchSheetOpen(false);
    setNextNavIntent('push');
    router.push({ pathname: '/(teacher)/paper', params: { examId: String(examId) } } as any);
  };

  const listTrigger = `${tab}:${paperClass}:${catalogMode ? 'grid' : 'list'}`;
  const pagedExams = usePagination(exams, 10, `${tab}:${paperClass}`);

  const renderPaperListItem = (p: (typeof allExams)[number], idx?: number) => {
    const row = (
      <Pressable
        key={p.id}
        onPress={() => openPaper(p.id)}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.paperTile,
          { borderBottomColor: colors.rule, opacity: pressed ? 0.72 : 1 },
        ]}
      >
        <View style={[styles.slab, { backgroundColor: colors.wash }]}>
          <Icon name={p.is_jamb ? 'layers' : 'doc'} size={20} color={colors.ink} />
        </View>
        <View style={styles.grow}>
          <Text style={[styles.paperTitle, { color: colors.ink }]} numberOfLines={1}>
            {p.title}
          </Text>
          <Text style={[styles.paperSub, { color: colors.muted }]} numberOfLines={1}>
            {`${p.target_class} · ${p.question_count} question${p.question_count === 1 ? '' : 's'} · ${p.duration_minutes} min`}
          </Text>
        </View>
        <PaperStatePill live={Boolean(p.is_active)} />
      </Pressable>
    );
    if (idx === undefined) return row;
    return (
      <StaggerItem key={p.id} family="teacher" index={idx} triggerKey={`${listTrigger}:${pagedExams.page}`}>
        {row}
      </StaggerItem>
    );
  };

  return (
    <ScreenFrame
      hasBottomNav
      refreshing={isFetching && !isLoading}
      onRefresh={() => refetch()}
      header={
        <PageHead
          title="Papers"
          description={term}
          right={
            <TourTarget id="teacher.papers.add"><CircleButton
              icon="plus"
              inverted
              accessibilityLabel="Create exam"
              onPress={() => setCreateOpen(true)}
            /></TourTarget>
          }
        />
      }
    >
      <TourTarget id="teacher.papers.tabs"><SegmentedTabs
        options={['All papers', 'Live', 'Inactive']}
        selectedIndex={tab}
        onChange={setTab}
      /></TourTarget>

      <TourTarget id="teacher.papers.bar">
        <View style={styles.libraryBar}>
          <Pressable
            onPress={() => setClassSheetOpen(true)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.classFilterBtn, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Text numberOfLines={1} style={[styles.classFilterText, { color: colors.ink }]}>{paperClass}</Text>
            <Icon name="chevron-down" size={14} color={colors.ink} />
          </Pressable>
          <CircleButton
            icon={catalogMode ? 'doc' : 'grid'}
            size={38}
            iconSize={18}
            accessibilityLabel="Change view"
            onPress={() => setCatalogMode((v) => !v)}
          />
          <CircleButton
            icon="search"
            size={38}
            iconSize={18}
            accessibilityLabel="Find an exam"
            onPress={() => {
              setSearch('');
              setSearchSheetOpen(true);
            }}
          />
        </View>
      </TourTarget>

      <OfflineDraftLink role="teacher" />

      {isLoading && !data ? (
        <GlassPapersSkeleton layout={catalogMode ? 'grid' : 'list'} />
      ) : (isError || isPaused) && !data ? (
        <Note title="Papers unavailable" text="We couldn't load your exams.">
          <SecondaryButton title="Try again" onPress={() => void refetch()} />
        </Note>
      ) : exams.length === 0 ? (
        <Note text="No papers match this view." />
      ) : (
        <>
          {catalogMode ? (
            <View style={styles.paperGrid}>
              {pagedExams.items.map((p, idx) => (
                <StaggerItem
                  key={p.id}
                  family="teacher"
                  index={idx}
                  triggerKey={`${listTrigger}:${pagedExams.page}`}
                  style={{ width: '48%', flexGrow: 1 }}
                >
                  <Pressable
                    onPress={() => openPaper(p.id)}
                    accessibilityRole="button"
                    style={({ pressed }) => [
                      styles.gridCard,
                      { width: '100%', borderColor: colors.rule, backgroundColor: colors.paper, opacity: pressed ? 0.75 : 1 },
                    ]}
                  >
                    <View style={[styles.gridTop, isCompactWidth && { flexWrap: 'wrap' }]}>
                      <View style={[styles.gridSlab, { backgroundColor: colors.wash }]}>
                        <Icon name={p.is_jamb ? 'layers' : 'doc'} size={18} color={colors.ink} />
                      </View>
                      <PaperStatePill live={Boolean(p.is_active)} />
                    </View>
                    <Text style={[styles.paperTitle, { color: colors.ink }]} numberOfLines={2}>
                      {p.title}
                    </Text>
                    <Text style={[styles.paperSub, { color: colors.muted }]} numberOfLines={2}>
                      {`${p.target_class} · ${p.question_count} question${p.question_count === 1 ? '' : 's'} · ${p.duration_minutes} min`}
                    </Text>
                  </Pressable>
                </StaggerItem>
              ))}
            </View>
          ) : (
            <View>{pagedExams.items.map((p, idx) => renderPaperListItem(p, idx))}</View>
          )}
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

      <Subtitle title="Exam tools" style={styles.sectionHead} />
      <StaggerItem family="teacher" index={Math.min(exams.length, 6)} triggerKey={listTrigger}>
        <Deck>
          <Cell
            icon="upload"
            title="Import questions"
            compact
            onPress={() => {
              setNextNavIntent('push');
              router.push('/(teacher)/import' as any);
            }}
          />
          <Cell
            icon="layers"
            title="JAMB CBT builder"
            compact
            borderTop
            onPress={() => {
              setNextNavIntent('push');
              router.push('/(teacher)/jamb' as any);
            }}
          />
          {hasCe ? (
            <Cell
              icon="grad"
              title="Common Entrance"
              compact
              borderTop
              onPress={() => {
                setNextNavIntent('push');
                router.push('/(teacher)/entrance' as any);
              }}
            />
          ) : null}
          <Cell
            icon="chart"
            title="Results & grades"
            compact
            borderTop
            onPress={() => {
              setNextNavIntent('push');
              router.push('/(teacher)/reports' as any);
            }}
          />
        </Deck>
      </StaggerItem>
      <Gap size={12} />

      {/* Filter by Class Sheet */}
      <BottomSheet
        visible={classSheetOpen}
        title="Filter by class"
        onClose={() => setClassSheetOpen(false)}
      >
        {classOptions.map((cls, idx) => (
          <Cell
            key={cls}
            icon="grad"
            title={cls}
            borderTop={idx > 0}
            right={
              <Icon
                name={cls === paperClass ? 'check' : 'chevron-right'}
                size={16}
                color={cls === paperClass ? colors.ink : colors.muted}
              />
            }
            onPress={() => {
              setPaperClass(cls);
              setClassSheetOpen(false);
            }}
          />
        ))}
      </BottomSheet>

      {/* Find a Paper Sheet */}
      <BottomSheet
        visible={searchSheetOpen}
        title="Find a paper"
        onClose={() => setSearchSheetOpen(false)}
      >
        <TextField
          label="Title or class"
          icon="search"
          value={search}
          onChangeText={setSearch}
          placeholder="Search"
          containerStyle={{ marginTop: 0, marginBottom: 8 }}
        />
        {searchMatches.length === 0 ? (
          <Note text="No matching papers." />
        ) : (
          searchMatches.map(renderPaperListItem)
        )}
      </BottomSheet>

      {/* Create an Exam Sheet */}
      <BottomSheet visible={createOpen} title="Create an exam" onClose={() => setCreateOpen(false)}>
        <View style={styles.methodGrid}>
          {CREATE_METHODS.map((m, idx) => {
            const first = idx === 0;
            return (
              <Pressable
                key={m.title}
                onPress={() => openMethod(m.path)}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.methodTile,
                  {
                    backgroundColor: first ? colors.ink : colors.wash,
                    opacity: pressed ? 0.82 : 1,
                  },
                ]}
              >
                <Icon name={m.icon} size={23} color={first ? colors.paper : colors.ink} />
                <Text style={[styles.methodTitle, { color: first ? colors.paper : colors.ink }]}>
                  {m.title}
                </Text>
                <Text
                  style={[
                    styles.methodSub,
                    { color: first ? colors.paper : colors.muted, opacity: first ? 0.8 : 1 },
                  ]}
                >
                  {m.sub}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {hasCe ? (
          <Cell
            icon="grad"
            title="Common Entrance"
            onPress={() => openMethod('/(teacher)/entrance')}
          />
        ) : null}
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  libraryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginTop: 15,
    marginBottom: 5,
  },
  classFilterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
    minWidth: 0,
    minHeight: 44,
    marginRight: 'auto',
    paddingVertical: 6,
  },
  classFilterText: {
    flexShrink: 1,
    fontFamily: fonts.bold,
    fontSize: 13.5,
    letterSpacing: -0.25,
  },
  paperTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingVertical: 15,
    borderBottomWidth: 1,
  },
  slab: {
    width: 43,
    height: 43,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  paperTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    letterSpacing: -0.4,
    lineHeight: 21,
  },
  paperSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 3,
    letterSpacing: -0.1,
  },
  paperGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 14,
  },
  gridCard: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 19,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  gridTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 6,
  },
  gridSlab: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHead: {
    marginTop: 24,
    marginBottom: 4,
  },
  methodGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 12,
  },
  methodTile: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 20,
    paddingVertical: 17,
    paddingHorizontal: 14,
    gap: 2,
  },
  methodTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    marginTop: 17,
    letterSpacing: -0.3,
  },
  methodSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 2,
  },
});
