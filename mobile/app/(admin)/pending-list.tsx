import React, { useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { fetchRoster, RosterMember, updateRosterMember } from '../../src/api';
import { useUiStore } from '../../src/stores/uiStore';
import {
  Avatar,
  BottomSheet,
  Cell,
  Gap,
  Note,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  Tag,
  TitleBlock,
  TopBar,
} from '../../src/components/ui';
import { RiseView, StaggerItem } from '../../src/motion/v11Motion';

export default function AdminPendingApprovalsScreen() {
  const showToast = useUiStore((s) => s.showToast);
  const [selected, setSelected] = useState<RosterMember | null>(null);
  const [busy, setBusy] = useState(false);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['admin-roster'],
    queryFn: () => fetchRoster(),
  });

  const pending = data?.pending ?? [];

  const handleDecision = async (member: RosterMember, approve: boolean) => {
    setBusy(true);
    try {
      await updateRosterMember({
        action: approve ? 'approve_student' : 'reject_student',
        student_id: member.id,
        id: member.id,
      });
      setSelected(null);
      showToast(approve ? `${member.full_name} approved` : 'Registration declined');
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to process approval.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="Pending approvals" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
    >
      <RiseView>
        <TitleBlock
          title="Student registrations"
          subtitle="Approved students can immediately sign in and take class exams."
        />
      </RiseView>

      {pending.length === 0 ? (
        <Note title="All caught up" text="No pending student registrations at this time." />
      ) : (
        pending.map((st, idx) => (
          <StaggerItem key={st.id} family="admin" index={idx}>
            <Cell
              left={<Avatar name={st.full_name} size={42} />}
              title={st.full_name}
              subtitle={`${st.class_name || 'Unassigned'} · @${st.username}`}
              right={<Tag label="Pending" />}
              borderTop={idx > 0}
              onPress={() => setSelected(st)}
            />
          </StaggerItem>
        ))
      )}

      <BottomSheet
        visible={Boolean(selected)}
        title={selected?.full_name || 'Registration'}
        medallionIcon="user"
        adminSeal
        onClose={() => setSelected(null)}
      >
        {selected ? (
          <>
            <Note
              plain
              text={`Username: @${selected.username} · Requested class: ${selected.class_name || 'General'}`}
            />
            <View style={{ gap: 10 }}>
              <PrimaryButton
                title={busy ? 'Approving...' : 'Approve student'}
                icon="check"
                loading={busy}
                onPress={() => handleDecision(selected, true)}
              />
              <SecondaryButton
                title="Decline registration"
                icon="x"
                onPress={() => handleDecision(selected, false)}
              />
            </View>
            <Gap size={6} />
          </>
        ) : null}
      </BottomSheet>
    </ScreenFrame>
  );
}
