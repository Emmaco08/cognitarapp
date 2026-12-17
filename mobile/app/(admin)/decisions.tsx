import { AdminRetry } from '../../src/components/admin/AdminRetry';
import { isGradedAttempt, paperOption, parseCutoff } from '../../src/components/admin/entrance';
import { StaggerItem } from '../../src/motion/v11Motion';
import React, { useMemo, useState } from 'react';
import { Platform, Share, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { CommonEntranceApplicant, fetchCommonEntrance, mutateCommonEntrance } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  Avatar,
  BottomSheet,
  Cell,
  CircleButton,
  Gap,
  GlassPeopleSkeleton,
  Note,
  PaginationBar,
  Panel,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  SegmentedTabs,
  SelectField,
  StatRow,
  Subtitle,
  Tag,
  TextField,
  TitleBlock,
  TopBar,
  usePagination,
} from '../../src/components/ui';

export default function AdminDecisionsScreen() {
  const queryClient = useQueryClient();
  const { colors, isCompactWidth } = useTheme();
  const school = useAuthStore((s) => s.school);
  const showToast = useUiStore((s) => s.showToast);

  const [tab, setTab] = useState(0);
  const [simCutoff, setSimCutoff] = useState('55');
  const [selected, setSelected] = useState<CommonEntranceApplicant | null>(null);
  const [targetEnrollClass, setTargetEnrollClass] = useState('JSS 1');
  const [batchConfirm, setBatchConfirm] = useState<'approve' | 'reject' | null>(null);

  const [walkinOpen, setWalkinOpen] = useState(false);
  const [candName, setCandName] = useState('');
  const [candEmail, setCandEmail] = useState('');
  const [candPhone, setCandPhone] = useState('');
  const [candExamTitle, setCandExamTitle] = useState('');
  const [issuedCreds, setIssuedCreds] = useState<{ name: string; username: string; password: string } | null>(null);

  const [busy, setBusy] = useState(false);

  const { data, isLoading, isError, isPaused, isFetching, refetch } = useQuery({
    queryKey: ['admin-ce'],
    queryFn: () => fetchCommonEntrance(),
  });

  const exams = data?.exams ?? [];
  const applicants = useMemo(() => (data?.applicants ?? []).filter(isGradedAttempt), [data]);
  const classes = data?.classes?.length ? data.classes : school?.classes?.length ? school.classes : ['JSS 1'];
  const cutoffNum = parseCutoff(simCutoff);

  const eligiblePending = useMemo(
    () => cutoffNum == null ? [] : applicants.filter((a) => a.status === 'pending' && (a.percentage ?? -1) >= cutoffNum),
    [applicants, cutoffNum]
  );
  const belowPending = useMemo(
    () => cutoffNum == null ? [] : applicants.filter((a) => a.status === 'pending' && a.percentage != null && a.percentage < cutoffNum),
    [applicants, cutoffNum]
  );
  const eligibleCount = useMemo(
    () => cutoffNum == null ? 0 : applicants.filter((a) => (a.percentage ?? -1) >= cutoffNum).length,
    [applicants, cutoffNum]
  );

  const passRate = applicants.length ? `${Math.round((eligibleCount / applicants.length) * 100)}%` : 'N/A';

  const visible = useMemo(() => {
    const sorted = [...applicants].sort((a, b) => (b.percentage ?? -1) - (a.percentage ?? -1));
    if (tab === 1) return sorted.filter((a) => a.status === 'pending');
    if (tab === 2) return sorted.filter((a) => a.status === 'admitted' || a.status === 'converted');
    return sorted;
  }, [applicants, tab]);
  const pagedVisible = usePagination(visible, 12, tab);

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-ce'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-roster'] }),
    ]);
  };

  const decide = async (status: 'admitted' | 'declined') => {
    if (!selected || busy || isError || isPaused) return;
    if (!applicants.some((a) => a.id === selected.id && a.status === 'pending')) {
      setSelected(null);
      showToast('This candidate is no longer pending.');
      return;
    }
    setBusy(true);
    try {
      const res = await mutateCommonEntrance({
        action: 'set_decision',
        applicant_id: selected.id,
        decision: status,
        target_class: targetEnrollClass || selected.target_class || classes[0] || 'JSS 1',
      });
      setSelected(null);
      await invalidate();
      showToast(res?.updated === 1
        ? status === 'admitted' ? 'Candidate admitted and enrolled' : 'Candidate declined'
        : 'No confirmed change. Check the updated list.');
    } catch (err: any) {
      showToast(err?.message || 'Unable to save decision.');
    } finally {
      setBusy(false);
    }
  };

  const handleBatchCutoff = async () => {
    if (!batchConfirm || busy || isError || isPaused || cutoffNum == null) return;
    const targetList = batchConfirm === 'approve' ? eligiblePending : belowPending;
    const ids = targetList.map((a) => String(a.id)).filter(Boolean);
    if (!ids.length) {
      setBatchConfirm(null);
      showToast('No pending candidates match that cutoff.');
      return;
    }
    setBusy(true);
    try {
      const res = await mutateCommonEntrance({
        action: batchConfirm === 'approve' ? 'approve_candidates' : 'reject_candidates',
        attempt_ids: ids,
        target_class: targetEnrollClass || classes[0] || 'JSS 1',
      });
      setBatchConfirm(null);
      await invalidate();
      showToast(res?.message || 'Check the refreshed list for updated decisions.');
    } catch (err: any) {
      showToast(err?.message || 'Batch decision failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterWalkin = async () => {
    if (!candName.trim()) {
      showToast('Enter candidate full name.');
      return;
    }
    const chosenExam = exams.find((e) => paperOption(e) === candExamTitle);
    if (candExamTitle && !chosenExam) {
      showToast('Choose an available entrance paper.');
      return;
    }
    setBusy(true);
    try {
      const res = await mutateCommonEntrance({
        action: 'register_candidate',
        full_name: candName.trim(),
        email: candEmail.trim(),
        phone: candPhone.trim(),
        exam_local_id: chosenExam?.id ?? null,
      });
      setCandName('');
      setCandEmail('');
      setCandPhone('');
      setWalkinOpen(false);
      setIssuedCreds({
        name: candName.trim(),
        username: String(res?.username || ''),
        password: String(res?.temporary_password || ''),
      });
      await invalidate();
    } catch (err: any) {
      showToast(err?.message || 'Could not register candidate.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportMerit = async () => {
    if (cutoffNum == null || !visible.length) {
      showToast('Choose a valid cutoff and a list with graded candidates.');
      return;
    }
    const htmlText = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const html = `<!doctype html><html><head><meta charset="utf-8"/><style>
      body{font-family:-apple-system,Segoe UI,sans-serif;padding:24px;color:#111;}
      h1{font-size:20px;margin:0 0 6px;} p{color:#555;font-size:13px;}
      table{width:100%;border-collapse:collapse;margin-top:14px;font-size:12px;}
      th,td{border:1px solid #ddd;padding:7px 8px;text-align:left;} th{background:#f5f5f5;}
    </style></head><body>
      <h1>Common Entrance Merit List</h1>
      <p>${htmlText(school?.school_name || 'School')} · Cutoff ${cutoffNum}% · ${visible.length} candidates</p>
      <table><thead><tr><th>Rank</th><th>Candidate</th><th>Application ID</th><th>Score</th><th>Status</th></tr></thead><tbody>
      ${visible
        .map(
          (a, i) =>
            `<tr><td>${i + 1}</td><td>${htmlText(a.full_name)}</td><td>${htmlText(a.application_number)}</td><td>${
              a.percentage != null ? `${Math.round(a.percentage)}%` : 'Pending'
            }</td><td>${a.status}</td></tr>`
        )
        .join('')}
      </tbody></table></body></html>`;
    try {
      if (Platform.OS === 'web') {
        await Print.printAsync({ html });
      } else {
        const { uri } = await Print.printToFileAsync({ html });
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Merit List' });
        } else {
          await Print.printAsync({ html });
        }
      }
    } catch {
      showToast('Unable to export merit list.');
    }
  };

  if (isError || isPaused || !data) {
    return (
      <ScreenFrame header={<TopBar title="Entrance decisions" />}>
        {isLoading ? <GlassPeopleSkeleton /> : (
          <AdminRetry title="Entrance decisions unavailable" retry={refetch} busy={isFetching} />
        )}
      </ScreenFrame>
    );
  }

  return (
    <ScreenFrame
      header={
        <TopBar
          title={isCompactWidth ? "Decisions" : "Entrance decisions"}
          right={
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <CircleButton
                icon="doc"
                size={38}
                iconSize={17}
                accessibilityLabel="Export merit list"
                onPress={handleExportMerit}
              />
              <CircleButton
                icon="plus"
                size={38}
                iconSize={18}
                accessibilityLabel="Register walk-in candidate"
                onPress={() => {
                  setCandExamTitle(exams[0] ? paperOption(exams[0]) : '');
                  setWalkinOpen(true);
                }}
              />
            </View>
          }
        />
      }
      refreshing={isFetching && !isLoading}
      onRefresh={() => refetch()}
    >
      <TitleBlock
        title="Merit & cutoff"
        subtitle="Simulate pass cutoffs, batch-admit candidates, or register walk-in applicants."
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
        {cutoffNum == null ? (
          <Note title="Invalid cutoff" text="Enter a percentage from 0 to 100 before applying decisions." />
        ) : isCompactWidth ? (
          <>
            <StatRow
              items={[
                { value: eligibleCount, label: 'Eligible' },
                { value: applicants.length - eligibleCount, label: 'Below cutoff' },
              ]}
            />
            <Text style={{ color: colors.ink, fontFamily: fonts.semibold, fontSize: 13 }}>
              {`Pass rate: ${passRate}`}
            </Text>
          </>
        ) : (
          <StatRow
            items={[
              { value: eligibleCount, label: 'Eligible' },
              { value: Math.max(0, applicants.length - eligibleCount), label: 'Below cutoff' },
              {
                value: passRate,
                label: 'Pass rate',
              },
            ]}
          />
        )}
        {eligiblePending.length > 0 || belowPending.length > 0 ? (
          <View style={[styles.duo, { marginTop: 12 }, isCompactWidth && { flexDirection: 'column' }]}>
            <PrimaryButton
              title={`Admit ≥ ${cutoffNum}% (${eligiblePending.length})`}
              variant="compact"
              disabled={eligiblePending.length === 0}
              onPress={() => {
                setTargetEnrollClass(classes[0] || 'JSS 1');
                setBatchConfirm('approve');
              }}
              style={isCompactWidth ? { width: '100%' } : { flex: 1 }}
            />
            <SecondaryButton
              title={`Decline (${belowPending.length})`}
              compact
              disabled={belowPending.length === 0}
              onPress={() => setBatchConfirm('reject')}
              style={isCompactWidth ? { width: '100%' } : { flex: 0.72 }}
            />
          </View>
        ) : null}
      </Panel>

      <Gap size={14} />
      <SegmentedTabs options={['Merit rank', 'Pending', 'Admitted']} selectedIndex={tab} onChange={setTab} />

      <Subtitle title={`Applicants (${visible.length})`} />
      {visible.length === 0 ? (
        <Note text="No graded sittings in this view. Tap + to register a walk-in candidate." />
      ) : (
        <>
          {pagedVisible.items.map((app, idx) => (
            <StaggerItem key={String(app.id)} family="admin" index={idx} triggerKey={`${tab}:${pagedVisible.page}`}>
              <Cell
                left={<Avatar name={app.full_name} size={42} />}
                title={app.full_name}
                subtitle={`${app.exam_name || app.application_number} · ${
                  app.percentage !== null && app.percentage !== undefined
                    ? `${Math.round(app.percentage)}%`
                    : 'Not graded'
                }`}
                right={<Tag label={app.status} inverted={app.status === 'admitted'} />}
                borderTop={idx > 0}
                onPress={() => {
                  setTargetEnrollClass(app.target_class || classes[0] || 'JSS 1');
                  setSelected(app);
                }}
              />
            </StaggerItem>
          ))}
          <PaginationBar
            page={pagedVisible.page}
            totalPages={pagedVisible.totalPages}
            totalItems={pagedVisible.totalItems}
            startIndex={pagedVisible.startIndex}
            endIndex={pagedVisible.endIndex}
            itemLabel="applicants"
            onPageChange={pagedVisible.setPage}
          />
        </>
      )}

      {/* Individual Decision Sheet */}
      <BottomSheet
        visible={Boolean(selected)}
        title={selected?.full_name || 'Applicant'}
        medallionIcon="grad"
        adminSeal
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
            {selected.status === 'pending' ? (
              <>
                <SelectField
                  label="Enroll into class"
                  value={targetEnrollClass}
                  options={classes}
                  onChange={setTargetEnrollClass}
                />
                <Gap size={8} />
                <PrimaryButton
                  title={busy ? 'Updating...' : 'Admit & enroll student'}
                  icon="check"
                  loading={busy}
                  onPress={() => decide('admitted')}
                />
                <Gap size={8} />
                <SecondaryButton title="Decline" disabled={busy} onPress={() => decide('declined')} />
                <Gap size={8} />
                <SecondaryButton title="Keep pending" disabled={busy} onPress={() => setSelected(null)} />
              </>
            ) : (
              <Note title={selected.status === 'admitted' ? 'Admitted' : 'Decision recorded'} text="No pending decision for this sitting." />
            )}
          </>
        ) : null}
      </BottomSheet>

      {/* Batch Cutoff Confirmation Sheet */}
      <BottomSheet
        visible={Boolean(batchConfirm)}
        title={
          batchConfirm === 'approve'
            ? `Admit ${eligiblePending.length} candidate(s)?`
            : `Decline ${belowPending.length} candidate(s)?`
        }
        medallionIcon={batchConfirm === 'approve' ? 'check' : 'x'}
        adminSeal
        onClose={() => setBatchConfirm(null)}
      >
        {batchConfirm === 'approve' ? (
          <SelectField
            label="Enroll admitted candidates into"
            value={targetEnrollClass}
            options={classes}
            onChange={setTargetEnrollClass}
          />
        ) : null}
        <Note
          plain
          text={
            batchConfirm === 'approve'
              ? `All pending candidates scoring ${cutoffNum}% or above will be admitted and enrolled automatically.`
              : `All pending graded candidates scoring below ${cutoffNum}% will be marked declined.`
          }
        />
        <Gap size={10} />
        <PrimaryButton
          title={busy ? 'Applying...' : 'Confirm batch decision'}
          icon="check"
          loading={busy}
          onPress={handleBatchCutoff}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setBatchConfirm(null)} />
      </BottomSheet>

      {/* Register Walk-in Candidate Sheet */}
      <BottomSheet
        visible={walkinOpen}
        title="Register candidate"
        medallionIcon="user"
        adminSeal
        onClose={() => setWalkinOpen(false)}
      >
        <TextField label="Candidate full name" value={candName} onChangeText={setCandName} placeholder="Full name" />
        {exams.length > 0 ? (
          <SelectField
            label="Entrance exam"
            value={candExamTitle}
            options={exams.map(paperOption)}
            onChange={setCandExamTitle}
          />
        ) : null}
        <TextField
          label="Email (optional)"
          value={candEmail}
          onChangeText={setCandEmail}
          autoCapitalize="none"
          keyboardType="email-address"
        />
        <TextField label="Guardian phone (optional)" value={candPhone} onChangeText={setCandPhone} keyboardType="phone-pad" />
        <Gap size={12} />
        <PrimaryButton
          title={busy ? 'Registering...' : 'Create candidate login'}
          icon="plus"
          loading={busy}
          onPress={handleRegisterWalkin}
        />
      </BottomSheet>

      {/* Issued Walk-in Credentials Receipt */}
      <BottomSheet
        visible={Boolean(issuedCreds)}
        title="Candidate registered"
        medallionIcon="key"
        adminSeal
        onClose={() => setIssuedCreds(null)}
      >
        {issuedCreds ? (
          <>
            <Note
              plain
              text={`Share these one-time entrance portal credentials with ${issuedCreds.name}:\n\nUsername: ${issuedCreds.username}\nPassword: ${issuedCreds.password}`}
            />
            <PrimaryButton
              title="Share credentials"
              icon="copy"
              onPress={() => {
                Share.share({
                  message: `Common Entrance Login for ${issuedCreds.name}\nSchool Code: ${school?.school_code || ''}\nUsername: ${issuedCreds.username}\nPassword: ${issuedCreds.password}`,
                }).catch(() => {});
              }}
            />
            <Gap size={8} />
            <SecondaryButton title="Done" onPress={() => setIssuedCreds(null)} />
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
