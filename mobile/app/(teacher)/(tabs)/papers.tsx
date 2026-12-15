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
  Gap,
  Icon,
  Note,
  PageHead,
  Panel,
  ScreenFrame,
  SegmentedTabs,
  Subtitle,
  Tag,
  TextField,
  TourTarget,
} from '../../../src/components/ui';

export default function TeacherPapersScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);

  const [tab, setTab] = useState(0);
  const [search, setSearch] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['teacher-exams'],
    queryFn: () => fetchExams(),
  });

  const exams = useMemo(() => {
    const all = data?.exams ?? [];
    const q = search.trim().toLowerCase();
    return all.filter((e) => {
      if (tab === 1 && !e.is_active) return false;
      if (tab === 2 && e.is_active) return false;
      if (!q) return true;
      return `${e.title} ${e.subject} ${e.target_class}`.toLowerCase().includes(q);
    });
  }, [data, tab, search]);

  const term = [school?.current_term, school?.academic_session].filter(Boolean).join(' · ') || 'Current term';
  const hasCe = hasTeacherCommonEntranceAccess(user);

  const openMethod = (path: string) => {
    setCreateOpen(false);
    router.push(path as any);
  };

  return (
    <ScreenFrame
      hasBottomNav
      refreshing={isFetching}
      onRefresh={() => refetch()}
      header={
        <PageHead
          title="Papers"
          description={term}
          right={
            <CircleButton
              icon="plus"
              inverted
              accessibilityLabel="Create exam"
              onPress={() => setCreateOpen(true)}
            />
          }
        />
      }
    >
      <SegmentedTabs
        options={['All papers', 'Live', 'Inactive']}
        selectedIndex={tab}
        onChange={setTab}
      />

      <TourTarget id="teacher.papers.bar">
        <View style={styles.libraryBar}>
          <Text style={[styles.countLabel, { color: colors.muted }]}>
            {exams.length} paper{exams.length === 1 ? '' : 's'}
          </Text>
          <CircleButton
            icon="search"
            size={36}
            iconSize={17}
            accessibilityLabel="Find an exam"
            onPress={() => setShowSearch((v) => !v)}
          />
        </View>
      </TourTarget>

      {showSearch ? (
        <TextField
          icon="search"
          value={search}
          onChangeText={setSearch}
          placeholder="Search title, subject, or class"
          containerStyle={{ marginTop: 0, marginBottom: 10 }}
        />
      ) : null}

      {exams.length === 0 ? (
        <Note text="No papers match this view." />
      ) : (
        exams.map((p, idx) => (
          <Cell
            key={p.id}
            icon={p.is_jamb ? 'layers' : 'doc'}
            title={p.title}
            subtitle={`${p.target_class} · ${p.question_count} question${p.question_count === 1 ? '' : 's'} · ${p.duration_minutes} min`}
            right={<Tag label={p.is_active ? 'Live' : 'Draft'} inverted={p.is_active} />}
            borderTop={idx > 0}
            onPress={() =>
              router.push({ pathname: '/(teacher)/paper', params: { examId: String(p.id) } } as any)
            }
          />
        ))
      )}

      <Subtitle title="Exam tools" />
      <Panel bordered style={{ paddingHorizontal: 14 }}>
        <Cell
          icon="upload"
          title="Import questions"
          onPress={() => router.push('/(teacher)/import' as any)}
        />
        <Cell
          icon="layers"
          title="JAMB CBT builder"
          borderTop
          onPress={() => router.push('/(teacher)/jamb' as any)}
        />
        {hasCe ? (
          <Cell
            icon="grad"
            title="Common Entrance"
            borderTop
            onPress={() => router.push('/(teacher)/entrance' as any)}
          />
        ) : null}
        <Cell
          icon="chart"
          title="Results & grades"
          borderTop
          onPress={() => router.push('/(teacher)/reports' as any)}
        />
      </Panel>
      <Gap size={12} />

      <BottomSheet visible={createOpen} title="Create an exam" onClose={() => setCreateOpen(false)}>
        <View style={styles.methodGrid}>
          {[
            { path: '/(teacher)/create', icon: 'edit', title: 'Blank paper', sub: 'Set your own questions' },
            { path: '/(teacher)/(tabs)/copilot', icon: 'activity', title: 'Copilot', sub: 'Plan a paper together' },
            { path: '/(teacher)/import', icon: 'upload', title: 'Import', sub: 'File or pasted text' },
            { path: '/(teacher)/jamb', icon: 'layers', title: 'JAMB CBT', sub: 'Mock or practice' },
          ].map((m) => (
            <Pressable
              key={m.title}
              onPress={() => openMethod(m.path)}
              style={[styles.methodTile, { backgroundColor: colors.wash }]}
            >
              <Icon name={m.icon} size={22} color={colors.ink} />
              <Text style={[styles.methodTitle, { color: colors.ink }]}>{m.title}</Text>
              <Text style={[styles.methodSub, { color: colors.muted }]}>{m.sub}</Text>
            </Pressable>
          ))}
        </View>
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  libraryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    marginBottom: 6,
  },
  countLabel: {
    fontFamily: fonts.monoMedium,
    fontSize: 12,
  },
  methodGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  methodTile: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 18,
    padding: 15,
    gap: 4,
  },
  methodTitle: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    marginTop: 6,
  },
  methodSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
  },
});
