import React, { useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { fetchExams, performResultsAction } from '../../src/api';
import { useUiStore } from '../../src/stores/uiStore';
import {
  CheckboxRow,
  GlassListSkeleton,
  Note,
  PaginationBar,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  TitleBlock,
  TopBar,
  usePagination,
} from '../../src/components/ui';

export default function AdminBulkReleasesScreen() {
  const showToast = useUiStore((s) => s.showToast);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['admin-exams'],
    queryFn: () => fetchExams(),
  });

  const exams = data?.exams ?? [];
  const pagedExams = usePagination(exams, 12);
  const toggle = (id: number) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const runBulk = async (action: 'bulk_release' | 'bulk_hide') => {
    if (!selectedIds.length) {
      showToast('Select at least one paper.');
      return;
    }
    setBusy(true);
    try {
      await performResultsAction({ action, exam_ids: selectedIds });
      showToast(action === 'bulk_release' ? 'Results released for selected papers' : 'Results hidden');
      setSelectedIds([]);
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to update release state.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="Bulk release" />}
      onRefresh={() => refetch()}
      footer={
        <View style={{ flex: 1, flexDirection: 'row', gap: 10 }}>
          <SecondaryButton
            title="Hide scores"
            onPress={() => runBulk('bulk_hide')}
            style={{ flex: 1 }}
          />
          <PrimaryButton
            title={busy ? 'Updating...' : `Release (${selectedIds.length})`}
            icon="trophy"
            loading={busy}
            onPress={() => runBulk('bulk_release')}
            style={{ flex: 1 }}
          />
        </View>
      }
    >
      <TitleBlock
        title="Release visibility"
        subtitle="Bulk release updates result visibility for every student who sat the selected papers."
      />
      {isLoading && !data ? (
        <GlassListSkeleton rows={5} showAvatar={false} />
      ) : exams.length === 0 ? (
        <Note text="No exams available." />
      ) : (
        <>
          {pagedExams.items.map((e) => (
            <CheckboxRow
              key={e.id}
              label={`${e.title} · ${e.target_class} (${e.results_released ? 'Released' : 'Pending'})`}
              checked={selectedIds.includes(e.id)}
              onChange={() => toggle(e.id)}
            />
          ))}
          <PaginationBar
            page={pagedExams.page}
            totalPages={pagedExams.totalPages}
            totalItems={pagedExams.totalItems}
            startIndex={pagedExams.startIndex}
            endIndex={pagedExams.endIndex}
            itemLabel="papers"
            onPageChange={pagedExams.setPage}
          />
        </>
      )}
    </ScreenFrame>
  );
}
