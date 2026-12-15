import React, { useState } from 'react';
import { Platform, Share, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { fetchPortalControl, updatePortalControl } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  BottomSheet,
  Cell,
  Deck,
  Gap,
  Icon,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  Subtitle,
  TextField,
  ToggleRow,
  TopBar,
  TourTarget,
} from '../../src/components/ui';
import { PowerDial } from '../../src/components/art/PowerDial';
import { StaggerItem } from '../../src/motion/v11Motion';

export default function AdminCloudScreen() {
  const { colors } = useTheme();
  const school = useAuthStore((s) => s.school);
  const showToast = useUiStore((s) => s.showToast);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['admin-control'],
    queryFn: fetchPortalControl,
  });

  const [pauseTarget, setPauseTarget] = useState<null | 0 | 1 | 2>(null);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [noticeDraft, setNoticeDraft] = useState('');
  const [busy, setBusy] = useState(false);

  const serverOn = data?.portal_enabled !== false;
  const teachersOn = data?.allow_teacher_login !== false;
  const studentsOn = data?.allow_student_login !== false;
  const schoolCode = school?.school_code || 'CT-4829A';

  const applyControl = async (patch: Parameters<typeof updatePortalControl>[0], message: string) => {
    setBusy(true);
    try {
      await updatePortalControl(patch);
      setPauseTarget(null);
      setNoticeOpen(false);
      showToast(message);
      refetch();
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

  return (
    <ScreenFrame
      header={<TopBar title="Manage access" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
    >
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
            subtitle={schoolCode}
            compact
            right={<Icon name="copy" size={16} color={colors.muted} />}
            onPress={handleCopyId}
          />
          <Cell
            left={adIcon('key')}
            title="Licence & payments"
            compact
            borderTop
            onPress={() => showToast('School licence is active.')}
          />
          <Cell
            left={adIcon('server')}
            title="Cloud backups"
            compact
            borderTop
            onPress={() => applyControl({ action: 'create_backup' }, 'Cloud backup created')}
          />
          <Cell
            left={adIcon('download')}
            title="Desktop import"
            subtitle={`${data?.pending_desktop_imports ?? 0} change${
              (data?.pending_desktop_imports ?? 0) === 1 ? '' : 's'
            } waiting`}
            compact
            borderTop
            onPress={() => showToast('Desktop sync status is up to date.')}
          />
        </Deck>
      </StaggerItem>

      {/* Confirmation Sheet with M065 adSeal (adPop 560ms CSS, principal.js line 114) */}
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
          Shown when a teacher or student tries to sign in during a pause.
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
