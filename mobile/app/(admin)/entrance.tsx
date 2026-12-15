import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchCommonEntrance, mutateCommonEntrance } from '../../src/api';
import { useUiStore } from '../../src/stores/uiStore';
import {
  BottomSheet,
  Cell,
  Gap,
  Note,
  Panel,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  StatRow,
  Subtitle,
  Tag,
  TextField,
  TitleBlock,
  TopBar,
  TourTarget,
} from '../../src/components/ui';

export default function AdminCommonEntranceScreen() {
  const router = useRouter();
  const showToast = useUiStore((s) => s.showToast);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [duration, setDuration] = useState('60');
  const [cutoff, setCutoff] = useState('50');
  const [saving, setSaving] = useState(false);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['admin-ce'],
    queryFn: () => fetchCommonEntrance(),
  });

  const exams = data?.exams ?? [];
  const applicants = data?.applicants ?? [];
  const delegates = data?.delegates ?? [];

  const handleCreate = async () => {
    if (!title.trim()) {
      showToast('Enter an exam title.');
      return;
    }
    setSaving(true);
    try {
      await mutateCommonEntrance({
        action: 'create_exam',
        title: title.trim(),
        duration_minutes: Math.max(10, Number(duration) || 60),
        cutoff_score: Math.max(0, Math.min(100, Number(cutoff) || 50)),
      });
      setTitle('');
      setCreateOpen(false);
      showToast('Common Entrance exam created');
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to create Common Entrance exam.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="Common Entrance" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
      footer={
        <TourTarget id="admin.entrance.new" style={{ flex: 1 }}>
          <PrimaryButton
            title="New entrance exam"
            icon="plus"
            onPress={() => setCreateOpen(true)}
          />
        </TourTarget>
      }
    >
      <TitleBlock
        title="Admissions studio"
        subtitle="Create Common Entrance exams, author questions, simulate cutoffs, and admit applicants."
      />

      <StatRow
        items={[
          { value: exams.length, label: 'Exams' },
          { value: applicants.length, label: 'Applicants', onPress: () => router.push('/(admin)/decisions' as any) },
          { value: delegates.length, label: 'Delegates' },
        ]}
      />

      <View style={styles.duo}>
        <SecondaryButton
          title="Decisions & cutoff"
          icon="target"
          onPress={() => router.push('/(admin)/decisions' as any)}
          style={{ flex: 1 }}
        />
        <SecondaryButton
          title="Live sittings"
          icon="activity"
          onPress={() => router.push('/(admin)/live' as any)}
          style={{ flex: 1 }}
        />
      </View>

      <Subtitle title="Entrance exams" />
      {exams.length === 0 ? (
        <Note text="Create your first Common Entrance exam below." />
      ) : (
        <Panel bordered style={{ paddingHorizontal: 14 }}>
          {exams.map((ce, idx) => (
            <Cell
              key={ce.id}
              icon="grad"
              title={ce.title}
              subtitle={`${ce.question_count} questions · ${ce.duration_minutes} min · Cutoff ${ce.cutoff_score ?? 50}%`}
              right={<Tag label={ce.is_active ? 'Live' : 'Draft'} inverted={ce.is_active} />}
              borderTop={idx > 0}
              onPress={() =>
                router.push({
                  pathname: '/(admin)/entry-desk',
                  params: { examId: String(ce.id), title: ce.title },
                } as any)
              }
            />
          ))}
        </Panel>
      )}

      <BottomSheet
        visible={createOpen}
        title="New Common Entrance"
        medallionIcon="grad"
        onClose={() => setCreateOpen(false)}
      >
        <TextField
          label="Exam title"
          value={title}
          onChangeText={setTitle}
          placeholder="e.g. 2026/27 JSS 1 Common Entrance"
        />
        <TextField
          label="Duration (minutes)"
          keyboardType="numeric"
          value={duration}
          onChangeText={setDuration}
        />
        <TextField
          label="Pass cutoff (%)"
          keyboardType="numeric"
          value={cutoff}
          onChangeText={setCutoff}
        />
        <Gap size={16} />
        <PrimaryButton
          title={saving ? 'Creating...' : 'Create entrance exam'}
          icon="plus"
          loading={saving}
          onPress={handleCreate}
        />
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  duo: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
});
