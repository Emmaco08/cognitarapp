import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { bulkUpdateExams, fetchExams } from '../../../src/api';
import { useUiStore } from '../../../src/stores/uiStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import {
  Cell,
  CheckboxRow,
  Gap,
  LinkButton,
  Note,
  PageHead,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  Subtitle,
  Tag,
  TextField,
  TourTarget,
} from '../../../src/components/ui';

export default function AdminPapersScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const showToast = useUiStore((s) => s.showToast);

  const [filterIdx, setFilterIdx] = useState(0);
  const [search, setSearch] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['admin-exams'],
    queryFn: () => fetchExams(),
  });

  const filters = ['All', 'Live', 'Inactive', 'JAMB'];
  const exams = useMemo(() => {
    const all = data?.exams ?? [];
    const q = search.trim().toLowerCase();
    return all.filter((e) => {
      if (filterIdx === 1 && !e.is_active) return false;
      if (filterIdx === 2 && e.is_active) return false;
      if (filterIdx === 3 && !e.is_jamb) return false;
      if (!q) return true;
      return `${e.title} ${e.subject} ${e.target_class} ${e.created_by_name || ''}`.toLowerCase().includes(q);
    });
  }, [data, filterIdx, search]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const runBulk = async (action: 'activate' | 'deactivate' | 'release_results') => {
    if (!selectedIds.length) return;
    setBulkBusy(true);
    try {
      await bulkUpdateExams({ exam_ids: selectedIds, action });
      showToast(`Updated ${selectedIds.length} paper${selectedIds.length === 1 ? '' : 's'}`);
      setSelectedIds([]);
      setSelectMode(false);
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Bulk action failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <ScreenFrame
      hasBottomNav
      refreshing={isFetching}
      onRefresh={() => refetch()}
      header={
        <PageHead
          title="Papers"
          description="Teachers author regular & JAMB papers. Manage oversight and publishing here."
          right={
            <LinkButton
              title={selectMode ? 'Done' : 'Select'}
              onPress={() => {
                setSelectMode((v) => !v);
                setSelectedIds([]);
              }}
            />
          }
        />
      }
      footer={
        selectMode && selectedIds.length > 0 ? (
          <View style={styles.bulkBar}>
            <SecondaryButton
              title="Stop"
              compact
              onPress={() => runBulk('deactivate')}
              style={{ flex: 1 }}
            />
            <PrimaryButton
              title={bulkBusy ? 'Updating...' : `Start (${selectedIds.length})`}
              icon="play"
              variant="compact"
              loading={bulkBusy}
              onPress={() => runBulk('activate')}
              style={{ flex: 1 }}
            />
          </View>
        ) : undefined
      }
    >
      <TourTarget id="admin.papers.pills">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
          {filters.map((f, idx) => {
            const on = idx === filterIdx;
            return (
              <Pressable
                key={f}
                onPress={() => setFilterIdx(idx)}
                style={[styles.pill, { backgroundColor: on ? colors.ink : colors.wash }]}
              >
                <Text style={[styles.pillText, { color: on ? colors.paper : colors.ink }]}>{f}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </TourTarget>

      <TextField
        icon="search"
        value={search}
        onChangeText={setSearch}
        placeholder="Search papers, classes, or teachers"
        containerStyle={{ marginTop: 4, marginBottom: 10 }}
      />

      {exams.length === 0 ? (
        <Note text="No papers match this filter." />
      ) : selectMode ? (
        exams.map((e) => (
          <CheckboxRow
            key={e.id}
            label={`${e.title} · ${e.target_class} (${e.is_active ? 'Live' : 'Draft'})`}
            checked={selectedIds.includes(e.id)}
            onChange={() => toggleSelect(e.id)}
          />
        ))
      ) : (
        exams.map((e, idx) => (
          <Cell
            key={e.id}
            icon={e.is_jamb ? 'layers' : 'doc'}
            title={e.title}
            subtitle={`${e.target_class} · ${e.created_by_name || 'Teacher'} · ${e.question_count} Qs`}
            right={<Tag label={e.is_active ? 'Live' : 'Inactive'} inverted={e.is_active} />}
            borderTop={idx > 0}
            onPress={() =>
              router.push({ pathname: '/(admin)/paper', params: { examId: String(e.id) } } as any)
            }
          />
        ))
      )}

      <Subtitle title="Admin authoring" />
      <Cell
        icon="grad"
        title="Common Entrance studio"
        subtitle="Create admissions exams, author questions, and manage cutoffs"
        onPress={() => router.push('/(admin)/entrance' as any)}
      />
      <Gap size={10} />
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  pills: {
    gap: 8,
    paddingBottom: 10,
  },
  pill: {
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: 13,
  },
  pillText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
  },
  bulkBar: {
    flex: 1,
    flexDirection: 'row',
    gap: 10,
  },
});
