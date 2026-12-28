import { AdminRetry } from '../../src/components/admin/AdminRetry';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  bulkApprovePending,
  bulkRejectPending,
  fetchRoster,
  RosterMember,
  updateRosterMember,
} from '../../src/api';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  Avatar,
  BottomSheet,
  Gap,
  GlassPeopleSkeleton,
  Icon,
  LinkButton,
  Note,
  PaginationBar,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  TitleBlock,
  TopBar,
  usePagination,
} from '../../src/components/ui';
import { RiseView, StaggerItem } from '../../src/motion/v11Motion';

export default function AdminPendingApprovalsScreen() {
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const showToast = useUiStore((s) => s.showToast);

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [inspectMember, setInspectMember] = useState<RosterMember | null>(null);
  const [bulkConfirm, setBulkConfirm] = useState<'approve' | 'reject' | null>(null);
  const [busy, setBusy] = useState(false);

  const { data, isLoading, isError, isPaused, isFetching, refetch } = useQuery({
    queryKey: ['admin-roster'],
    queryFn: () => fetchRoster(),
  });

  const pending = data?.pending ?? [];
  const pagedPending = usePagination(pending, 12);

  const toggleId = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSingleDecision = async (member: RosterMember, approve: boolean) => {
    setBusy(true);
    try {
      await updateRosterMember({
        action: approve ? 'approve_student' : 'reject_student',
        student_id: member.id,
        id: member.id,
      });
      setInspectMember(null);
      setSelectedIds((prev) => prev.filter((x) => x !== member.id));
      await queryClient.invalidateQueries({ queryKey: ['admin-roster'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-control'] });
      showToast(approve ? `${member.full_name} approved` : 'Registration declined');
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to process approval.');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkDecision = async () => {
    if (!selectedIds.length || !bulkConfirm) return;
    setBusy(true);
    try {
      if (bulkConfirm === 'approve') {
        await bulkApprovePending(selectedIds);
        showToast(`Approved ${selectedIds.length} student${selectedIds.length === 1 ? '' : 's'}`);
      } else {
        await bulkRejectPending(selectedIds);
        showToast(`Declined ${selectedIds.length} registration${selectedIds.length === 1 ? '' : 's'}`);
      }
      setSelectedIds([]);
      setBulkConfirm(null);
      await queryClient.invalidateQueries({ queryKey: ['admin-roster'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-control'] });
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Bulk action failed.');
    } finally {
      setBusy(false);
    }
  };

  const allSelected = pending.length > 0 && selectedIds.length === pending.length;

  return (
    <ScreenFrame
      header={
        <TopBar
          title="Pending approvals"
          right={
            !isError && !isPaused && pending.length > 0 ? (
              <LinkButton
                title={allSelected ? 'Clear' : 'Select all'}
                onPress={() => setSelectedIds(allSelected ? [] : pending.map((p) => p.id))}
              />
            ) : undefined
          }
        />
      }
      refreshing={isFetching && !isLoading}
      onRefresh={() => refetch()}
      footer={
        !isError && !isPaused && selectedIds.length > 0 ? (
          <View style={styles.footRow}>
            <SecondaryButton
              title={`Decline (${selectedIds.length})`}
              icon="x"
              onPress={() => setBulkConfirm('reject')}
              style={{ flex: 0.85 }}
            />
            <PrimaryButton
              title={`Approve (${selectedIds.length})`}
              icon="check"
              onPress={() => setBulkConfirm('approve')}
              style={{ flex: 1 }}
            />
          </View>
        ) : undefined
      }
    >
      <RiseView>
        <TitleBlock
          title="Student registrations"
          subtitle="Select multiple requests to approve at once, or tap a student to review details."
        />
      </RiseView>

      {isLoading && !data ? (
        <GlassPeopleSkeleton />
      ) : isError || isPaused || !data ? (
        <AdminRetry title="Pending approvals unavailable" retry={refetch} busy={isFetching} />
      ) : pending.length === 0 ? (
        <Note title="All caught up" text="No pending student registrations at this time." />
      ) : (
        <>
          {pagedPending.items.map((st, idx) => {
            const checked = selectedIds.includes(st.id);
            return (
              <StaggerItem key={st.id} family="admin" index={idx} triggerKey={pagedPending.page}>
                <View
                  style={[
                    styles.row,
                    idx > 0 ? { borderTopWidth: 1, borderTopColor: colors.rule } : null,
                  ]}
                >
                  <Pressable
                    onPress={() => toggleId(st.id)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked }}
                    style={[
                      styles.checkbox,
                      {
                        borderColor: colors.ink,
                        backgroundColor: checked ? colors.ink : 'transparent',
                      },
                    ]}
                  >
                    {checked ? <Icon name="check" size={14} color={colors.paper} /> : null}
                  </Pressable>
                  <Pressable
                    onPress={() => setInspectMember(st)}
                    style={styles.rowMain}
                  >
                    <Avatar name={st.full_name} photoUrl={st.photo_url} size={40} invertedOnDark />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.name, { color: colors.ink }]} numberOfLines={1}>
                        {st.full_name}
                      </Text>
                      <Text style={[styles.sub, { color: colors.muted }]} numberOfLines={1}>
                        {`${st.class_name || 'Unassigned'} · @${st.username}`}
                      </Text>
                    </View>
                    <Icon name="chevron-right" size={16} color={colors.muted} />
                  </Pressable>
                </View>
              </StaggerItem>
            );
          })}
          <PaginationBar
            page={pagedPending.page}
            totalPages={pagedPending.totalPages}
            totalItems={pagedPending.totalItems}
            startIndex={pagedPending.startIndex}
            endIndex={pagedPending.endIndex}
            itemLabel="requests"
            onPrev={pagedPending.prevPage}
            onNext={pagedPending.nextPage}
            onGoToPage={pagedPending.setPage}
          />
        </>
      )}

      <BottomSheet
        visible={Boolean(inspectMember)}
        title={inspectMember?.full_name || 'Registration'}
        medallionIcon="user"
        adminSeal
        onClose={() => setInspectMember(null)}
      >
        {inspectMember ? (
          <>
            <Note
              plain
              text={`Username: @${inspectMember.username} · Requested class: ${inspectMember.class_name || 'General'}${
                inspectMember.specialisation ? ` · ${inspectMember.specialisation}` : ''
              }`}
            />
            <View style={{ gap: 10 }}>
              <PrimaryButton
                title={busy ? 'Approving...' : 'Approve student'}
                icon="check"
                loading={busy}
                onPress={() => handleSingleDecision(inspectMember, true)}
              />
              <SecondaryButton
                title="Decline registration"
                icon="x"
                onPress={() => handleSingleDecision(inspectMember, false)}
              />
            </View>
            <Gap size={6} />
          </>
        ) : null}
      </BottomSheet>

      <BottomSheet
        visible={Boolean(bulkConfirm)}
        title={
          bulkConfirm === 'approve'
            ? `Approve ${selectedIds.length} students?`
            : `Decline ${selectedIds.length} registrations?`
        }
        medallionIcon={bulkConfirm === 'approve' ? 'check' : 'x'}
        adminSeal
        onClose={() => setBulkConfirm(null)}
      >
        <Note
          plain
          text={
            bulkConfirm === 'approve'
              ? 'Approved students can immediately sign in and sit exams for their assigned class.'
              : 'Declined registrations are removed from the pending queue.'
          }
        />
        <Gap size={10} />
        <PrimaryButton
          title={busy ? 'Working...' : bulkConfirm === 'approve' ? 'Approve all selected' : 'Decline all selected'}
          icon={bulkConfirm === 'approve' ? 'check' : 'trash'}
          loading={busy}
          onPress={handleBulkDecision}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setBulkConfirm(null)} />
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  name: {
    fontFamily: fonts.bold,
    fontSize: 15,
    letterSpacing: -0.3,
  },
  sub: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    marginTop: 2,
  },
  footRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
});
