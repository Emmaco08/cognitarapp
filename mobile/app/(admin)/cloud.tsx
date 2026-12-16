import React, { useState } from 'react';
import { Platform, Share, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchPortalControl, fetchSyncDelta, updatePortalControl } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  BottomSheet,
  Cell,
  Deck,
  Gap,
  GlassDetailSkeleton,
  Icon,
  Note,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  StatRow,
  Subtitle,
  Tag,
  TextField,
  ToggleRow,
  TopBar,
  TourTarget,
} from '../../src/components/ui';
import { PowerDial } from '../../src/components/art/PowerDial';
import { StaggerItem } from '../../src/motion/v11Motion';

export default function AdminCloudScreen() {
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const school = useAuthStore((s) => s.school);
  const showToast = useUiStore((s) => s.showToast);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['admin-control'],
    queryFn: fetchPortalControl,
  });

  const [pauseTarget, setPauseTarget] = useState<null | 0 | 1 | 2>(null);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [noticeDraft, setNoticeDraft] = useState('');
  const [backupsOpen, setBackupsOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [licenceOpen, setLicenceOpen] = useState(false);
  const [deltaResult, setDeltaResult] = useState<{ summary?: string; counts?: Record<string, number> } | null>(null);
  const [deltaChecking, setDeltaChecking] = useState(false);
  const [busy, setBusy] = useState(false);

  const serverOn = data?.portal_enabled !== false;
  const teachersOn = data?.allow_teacher_login !== false;
  const studentsOn = data?.allow_student_login !== false;
  const schoolCode = school?.school_code || '';

  const applyControl = async (patch: Parameters<typeof updatePortalControl>[0], message: string) => {
    setBusy(true);
    try {
      await updatePortalControl(patch);
      queryClient.setQueryData(['admin-control'], (prev: any) => {
        if (!prev) return prev;
        return {
          ...prev,
          ...(patch.portal_enabled !== undefined ? { portal_enabled: patch.portal_enabled } : {}),
          ...(patch.allow_teacher_login !== undefined ? { allow_teacher_login: patch.allow_teacher_login } : {}),
          ...(patch.allow_student_login !== undefined ? { allow_student_login: patch.allow_student_login } : {}),
          ...(patch.school_notice !== undefined ? { school_notice: patch.school_notice } : {}),
        };
      });
      setPauseTarget(null);
      setNoticeOpen(false);
      showToast(message);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-control'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] }),
      ]);
    } catch (err: any) {
      showToast(err?.message || 'Unable to update portal access.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMaster = () => {
    setPauseTarget(0);
  };

  const handleToggleTeachers = (next: boolean) => {
    if (!serverOn) {
      showToast('Turn on the server to change role access.');
      return;
    }
    if (!next) setPauseTarget(1);
    else applyControl({ allow_teacher_login: true }, 'Teacher access enabled');
  };

  const handleToggleStudents = (next: boolean) => {
    if (!serverOn) {
      showToast('Turn on the server to change role access.');
      return;
    }
    if (!next) setPauseTarget(2);
    else applyControl({ allow_student_login: true }, 'Student access enabled');
  };

  const confirmAction = () => {
    if (pauseTarget === 0) {
      applyControl(
        { portal_enabled: !serverOn },
        serverOn ? 'Exam server paused' : 'Exam server enabled'
      );
    } else if (pauseTarget === 1) {
      applyControl({ allow_teacher_login: false }, 'Teacher access paused');
    } else if (pauseTarget === 2) {
      applyControl({ allow_student_login: false }, 'Student access paused');
    }
  };

  const handleCopyId = async () => {
    if (!schoolCode) {
      showToast('School ID is not available yet.');
      return;
    }
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(schoolCode);
      } else {
        await Share.share({ message: schoolCode });
      }
    } catch {
      // ignore clipboard errors
    }
    showToast('Copied');
  };

  const handleCheckSyncDelta = async () => {
    setDeltaChecking(true);
    try {
      const res = await fetchSyncDelta();
      setDeltaResult({ summary: res.summary, counts: res.counts });
      showToast('Sync delta checked');
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to check sync delta.');
    } finally {
      setDeltaChecking(false);
    }
  };

  const adIcon = (name: string) => (
    <View style={[styles.adTile, { backgroundColor: colors.wash }]}>
      <Icon name={name} size={17} color={colors.ink} />
    </View>
  );

  const isPausing = pauseTarget === 0 ? serverOn : true;
  const confirmNoun =
    pauseTarget === 0 ? 'the exam server' : pauseTarget === 1 ? 'teacher access' : 'student access';
  const confirmWho =
    pauseTarget === 0 ? 'Teachers and students' : pauseTarget === 1 ? 'Teachers' : 'Students';
  const backups = data?.backups ?? [];
  const syncEvents = data?.sync_events ?? [];

  return (
    <ScreenFrame
      header={<TopBar title="Manage access" />}
      refreshing={isFetching && !isLoading}
      onRefresh={() => refetch()}
    >
      {isLoading && !data ? (
        <GlassDetailSkeleton />
      ) : (
        <>
          {/* Exact 218dp 59-tick PowerDial + 107dp circular button */}
          <TourTarget id="admin.cloud.power">
            <View style={styles.dialWrap}>
              <PowerDial powered={serverOn} onPress={handleToggleMaster} />
            </View>
          </TourTarget>

          <View style={styles.serverTitle}>
            <Text style={[styles.serverH2, { color: colors.ink }]}>
              {`Server ${serverOn ? 'online' : 'paused'}`}
            </Text>
            <Text style={[styles.serverSub, { color: colors.muted }]}>
              {serverOn ? 'Manage who can sign in to your school.' : 'Only administrators can sign in.'}
            </Text>
          </View>

          <StaggerItem family="admin" index={0}>
            <Deck style={styles.adCard}>
              <ToggleRow
                title="Teachers"
                subtitle={serverOn ? (teachersOn ? 'Sign-in enabled' : 'Access paused') : 'Server paused'}
                value={serverOn && teachersOn}
                disabled={!serverOn}
                onChange={handleToggleTeachers}
              />
              <ToggleRow
                title="Students"
                subtitle={serverOn ? (studentsOn ? 'Sign-in enabled' : 'Access paused') : 'Server paused'}
                value={serverOn && studentsOn}
                disabled={!serverOn}
                onChange={handleToggleStudents}
                borderTop
              />
            </Deck>
          </StaggerItem>

          <StaggerItem family="admin" index={1}>
            <Deck style={styles.adList}>
              <Cell
                left={adIcon('mail')}
                title="Sign-in notice"
                subtitle={data?.school_notice || 'Add a message for paused accounts'}
                compact
                onPress={() => {
                  setNoticeDraft(data?.school_notice || '');
                  setNoticeOpen(true);
                }}
              />
            </Deck>
          </StaggerItem>

          <Subtitle title="School account" style={styles.sectionHead} />
          <StaggerItem family="admin" index={2}>
            <Deck style={styles.adList}>
              <Cell
                left={adIcon('copy')}
                title="School ID"
                subtitle={schoolCode || 'Not assigned'}
                compact
                right={<Icon name="copy" size={16} color={colors.muted} />}
                onPress={handleCopyId}
              />
              <Cell
                left={adIcon('key')}
                title="Licence & payments"
                subtitle={school?.school_name || 'Active cloud workspace'}
                compact
                borderTop
                onPress={() => setLicenceOpen(true)}
              />
              <Cell
                left={adIcon('server')}
                title="Cloud backups"
                subtitle={
                  backups.length > 0
                    ? `${backups.length} snapshot${backups.length === 1 ? '' : 's'} stored`
                    : 'Create or inspect snapshots'
                }
                compact
                borderTop
                onPress={() => setBackupsOpen(true)}
              />
              <Cell
                left={adIcon('download')}
                title="Desktop import"
                subtitle={`${data?.pending_desktop_imports ?? 0} change${
                  (data?.pending_desktop_imports ?? 0) === 1 ? '' : 's'
                } waiting`}
                compact
                borderTop
                onPress={() => setSyncOpen(true)}
              />
            </Deck>
          </StaggerItem>
        </>
      )}

      {/* Confirmation Sheet with M065 adSeal (adPop 560ms CSS) */}
      <BottomSheet
        visible={pauseTarget !== null}
        title={`${isPausing ? 'Pause' : 'Restore'} ${confirmNoun}?`}
        medallionIcon={isPausing ? 'pause' : 'play'}
        adminSeal
        onClose={() => setPauseTarget(null)}
      >
        <Text style={[styles.reason, { color: colors.muted }]}>
          {`${confirmWho} ${
            isPausing
              ? 'will be unable to sign in.'
              : 'will follow the enabled access settings.'
          } Admin access stays available.`}
        </Text>

        <Gap size={18} />
        <PrimaryButton
          title={busy ? 'Updating...' : isPausing ? 'Pause access' : 'Restore access'}
          icon={isPausing ? 'pause' : 'play'}
          loading={busy}
          onPress={confirmAction}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setPauseTarget(null)} />
      </BottomSheet>

      {/* Sign-in Notice Sheet */}
      <BottomSheet visible={noticeOpen} title="Sign-in notice" onClose={() => setNoticeOpen(false)}>
        <Text style={[styles.reason, { color: colors.muted, marginBottom: 12 }]}>
          Shown when a teacher or student tries to sign in during a pause or portal notice window.
        </Text>
        <TextField
          multiline
          value={noticeDraft}
          onChangeText={setNoticeDraft}
          placeholder="e.g. Exam portal opens at 08:30 AM."
        />
        <Gap size={14} />
        <PrimaryButton
          title={busy ? 'Saving...' : 'Save notice'}
          icon="check"
          loading={busy}
          onPress={() => applyControl({ school_notice: noticeDraft.trim() }, 'Sign-in notice saved')}
        />
      </BottomSheet>

      {/* Cloud Backups Sheet */}
      <BottomSheet visible={backupsOpen} title="Cloud backups" onClose={() => setBackupsOpen(false)}>
        <Text style={[styles.reason, { color: colors.muted, marginBottom: 12 }]}>
          Encrypted snapshots of your school database synced from CogniTara Desktop or created on demand.
        </Text>
        {backups.length === 0 ? (
          <Note text="No cloud backup snapshots recorded yet. Create one now or sync from CogniTara Desktop." />
        ) : (
          <Deck>
            {backups.slice(0, 8).map((b, idx) => (
              <Cell
                key={String(b.id)}
                icon="server"
                title={b.label}
                subtitle={b.created_at ? b.created_at.slice(0, 16).replace('T', ' ') : 'Snapshot'}
                right={b.size_label ? <Tag label={b.size_label} /> : undefined}
                compact
                borderTop={idx > 0}
              />
            ))}
          </Deck>
        )}
        <Gap size={14} />
        <PrimaryButton
          title={busy ? 'Creating backup...' : 'Create cloud backup'}
          icon="server"
          loading={busy}
          onPress={() => applyControl({ action: 'create_backup' }, 'Cloud backup created')}
        />
      </BottomSheet>

      {/* Desktop Sync & Import Sheet */}
      <BottomSheet visible={syncOpen} title="Desktop sync" onClose={() => setSyncOpen(false)}>
        <StatRow
          items={[
            { value: data?.pending_desktop_imports ?? 0, label: 'Waiting' },
            { value: syncEvents.length, label: 'Recent items' },
            { value: data?.live_sittings_count ?? 0, label: 'Live now' },
          ]}
        />
        <Text style={[styles.reason, { color: colors.muted, marginBottom: 12 }]}>
          {data?.last_sync_at
            ? `Last desktop sync: ${String(data.last_sync_at).slice(0, 16).replace('T', ' ')}`
            : 'Open CogniTara Desktop and run Pull / Push to exchange exams, roster changes, and results.'}
        </Text>

        {deltaResult ? (
          <Note
            title="Live sync delta"
            text={
              deltaResult.summary ||
              (deltaResult.counts
                ? Object.entries(deltaResult.counts)
                    .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`)
                    .join(' · ')
                : 'Portal and desktop queues are checked.')
            }
          />
        ) : null}

        {syncEvents.length === 0 ? (
          <Note text="No recent desktop sync events queued." />
        ) : (
          <Deck>
            {syncEvents.slice(0, 8).map((ev, idx) => (
              <Cell
                key={String(ev.id ?? idx)}
                icon="download"
                title={ev.label}
                subtitle={ev.created_at ? ev.created_at.slice(0, 16).replace('T', ' ') : undefined}
                right={<Tag label={ev.imported ? 'Synced' : 'Queued'} filled={!ev.imported} />}
                compact
                borderTop={idx > 0}
              />
            ))}
          </Deck>
        )}

        <Gap size={14} />
        <PrimaryButton
          title={deltaChecking ? 'Checking...' : 'Check live sync delta'}
          icon="refresh"
          loading={deltaChecking}
          onPress={handleCheckSyncDelta}
        />
      </BottomSheet>

      {/* Licence & Account Sheet */}
      <BottomSheet visible={licenceOpen} title="Licence & account" onClose={() => setLicenceOpen(false)}>
        <Deck>
          <Cell
            icon="award"
            title={school?.school_name || 'School workspace'}
            subtitle={schoolCode ? `School ID · ${schoolCode}` : 'Online cloud portal'}
            right={<Tag label="Active" filled />}
            compact
          />
          <Cell
            icon="server"
            title="Portal availability"
            subtitle={serverOn ? 'Online for enabled roles' : 'Paused (Admin only)'}
            compact
            borderTop
          />
          <Cell
            icon="file"
            title="Active exams"
            subtitle={`${data?.active_exams_count ?? 0} live · ${data?.pending_students_count ?? 0} pending approvals`}
            compact
            borderTop
          />
        </Deck>
        <Gap size={12} />
        <Note text="Manage subscription renewals or seat upgrades from your CogniTara Cloud account using your School ID." />
        <Gap size={14} />
        <PrimaryButton title="Copy School ID" icon="copy" onPress={handleCopyId} />
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  dialWrap: {
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 0,
  },
  serverTitle: {
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 22,
  },
  serverH2: {
    fontFamily: fonts.bold,
    fontSize: 23,
    letterSpacing: -0.9,
  },
  serverSub: {
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: 5,
    textAlign: 'center',
  },
  adCard: {
    borderRadius: 21,
    paddingVertical: 1,
    marginBottom: 14,
  },
  adList: {
    borderRadius: 21,
    paddingVertical: 1,
    marginVertical: 6,
  },
  adTile: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHead: {
    marginTop: 18,
    marginBottom: 4,
  },
  reason: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 22,
  },
});
