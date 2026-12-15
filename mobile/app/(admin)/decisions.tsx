import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { CommonEntranceApplicant, fetchCommonEntrance, mutateCommonEntrance } from '../../src/api';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  Avatar,
  BottomSheet,
  Cell,
  Gap,
  Note,
  Panel,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  SegmentedTabs,
  StatRow,
  Subtitle,
  Tag,
  TextField,
  TitleBlock,
  TopBar,
} from '../../src/components/ui';

export default function AdminDecisionsScreen() {
  const { colors } = useTheme();
  const showToast = useUiStore((s) => s.showToast);
  const [tab, setTab] = useState(0);
  const [simCutoff, setSimCutoff] = useState('55');
  const [selected, setSelected] = useState<CommonEntranceApplicant | null>(null);
  const [busy, setBusy] = useState(false);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['admin-ce'],
    queryFn: () => fetchCommonEntrance(),
  });

  const applicants = data?.applicants ?? [];
  const cutoffNum = Math.max(0, Math.min(100, Number(simCutoff) || 0));

  const eligibleCount = useMemo(
    () => applicants.filter((a) => (a.percentage ?? 0) >= cutoffNum).length,
    [applicants, cutoffNum]
  );

  const visible = useMemo(() => {
    const sorted = [...applicants].sort((a, b) => (b.percentage ?? -1) - (a.percentage ?? -1));
    if (tab === 1) return sorted.filter((a) => a.status === 'pending');
    if (tab === 2) return sorted.filter((a) => a.status === 'admitted' || a.status === 'converted');
    return sorted;
  }, [applicants, tab]);

  const decide = async (status: 'admitted' | 'waitlisted' | 'declined' | 'converted') => {
    if (!selected) return;
    setBusy(true);
    try {
      await mutateCommonEntrance({
        action: status === 'converted' ? 'convert_applicant' : 'set_decision',
        applicant_id: selected.id,
        decision: status,
      });
      setSelected(null);
      showToast(`Applicant marked ${status}`);
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to save decision.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="Entrance decisions" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
    >
      <TitleBlock
        title="Merit & cutoff"
        subtitle="Simulate pass cutoffs and issue admissions decisions."
      />

      <Panel bordered style={styles.simCard}>
        <Text style={[styles.simLabel, { color: colors.muted }]}>CUTOFF SIMULATOR</Text>
        <TextField
          label="Simulated pass mark (%)"
          keyboardType="numeric"
          value={simCutoff}
          onChangeText={setSimCutoff}
          containerStyle={{ marginTop: 6 }}
        />
        <StatRow
          items={[
            { value: eligibleCount, label: 'Eligible' },
            { value: Math.max(0, applicants.length - eligibleCount), label: 'Below cutoff' },
            {
              value: applicants.length ? `${Math.round((eligibleCount / applicants.length) * 100)}%` : '0%',
              label: 'Pass rate',
            },
          ]}
        />
      </Panel>

      <Gap size={14} />
      <SegmentedTabs options={['Merit rank', 'Pending', 'Admitted']} selectedIndex={tab} onChange={setTab} />

      <Subtitle title={`Applicants (${visible.length})`} />
      {visible.length === 0 ? (
        <Note text="No Common Entrance applicants in this view." />
      ) : (
        visible.map((app, idx) => (
          <Cell
            key={app.id}
            left={<Avatar name={app.full_name} size={42} />}
            title={app.full_name}
            subtitle={`${app.application_number} · ${
              app.percentage !== null && app.percentage !== undefined
                ? `${Math.round(app.percentage)}%`
                : 'Not graded'
            }`}
            right={<Tag label={app.status} inverted={app.status === 'admitted'} />}
            borderTop={idx > 0}
            onPress={() => setSelected(app)}
          />
        ))
      )}

      <BottomSheet
        visible={Boolean(selected)}
        title={selected?.full_name || 'Applicant'}
        medallionIcon="grad"
        onClose={() => setSelected(null)}
      >
        {selected ? (
          <>
            <Note
              plain
              text={`Application ${selected.application_number} · Score: ${
                selected.percentage !== null && selected.percentage !== undefined
                  ? `${Math.round(selected.percentage)}%`
                  : 'Pending'
              }`}
            />
            <PrimaryButton
              title={busy ? 'Updating...' : 'Admit applicant'}
              icon="check"
              loading={busy}
              onPress={() => decide('admitted')}
            />
            <Gap size={8} />
            <View style={styles.duo}>
              <SecondaryButton
                title="Waitlist"
                onPress={() => decide('waitlisted')}
                style={{ flex: 1 }}
              />
              <SecondaryButton
                title="Decline"
                onPress={() => decide('declined')}
                style={{ flex: 1 }}
              />
            </View>
            {selected.status === 'admitted' ? (
              <>
                <Gap size={8} />
                <SecondaryButton
                  title="Convert to enrolled student"
                  icon="users"
                  onPress={() => decide('converted')}
                />
              </>
            ) : null}
          </>
        ) : null}
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  simCard: {
    borderRadius: 22,
    padding: 16,
  },
  simLabel: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
    letterSpacing: 1,
  },
  duo: {
    flexDirection: 'row',
    gap: 10,
  },
});
