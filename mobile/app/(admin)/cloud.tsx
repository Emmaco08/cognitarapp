import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useQuery } from '@tanstack/react-query';
import { fetchPortalControl, updatePortalControl } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  BottomSheet,
  Cell,
  Gap,
  Icon,
  Note,
  Panel,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  Subtitle,
  Tag,
  TextField,
  ToggleRow,
  TopBar,
  TourTarget,
} from '../../src/components/ui';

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
    if (serverOn) setPauseTarget(0);
    else applyControl({ portal_enabled: true }, 'School server online');
  };

  const handleToggleTeachers = (next: boolean) => {
    if (!serverOn) return;
    if (!next) setPauseTarget(1);
    else applyControl({ allow_teacher_login: true }, 'Teacher access restored');
  };

  const handleToggleStudents = (next: boolean) => {
    if (!serverOn) return;
    if (!next) setPauseTarget(2);
    else applyControl({ allow_student_login: true }, 'Student access restored');
  };

  const confirmPause = () => {
    if (pauseTarget === 0) applyControl({ portal_enabled: false }, 'School server paused');
    else if (pauseTarget === 1) applyControl({ allow_teacher_login: false }, 'Teacher access paused');
    else if (pauseTarget === 2) applyControl({ allow_student_login: false }, 'Student access paused');
  };

  const ticks = Array.from({ length: 48 }, (_, j) => ({
    angle: j * 5.7 - 134,
    major: j % 4 === 0,
  }));

  const impactWho =
    pauseTarget === 0 ? 'Everyone except admins' : pauseTarget === 1 ? 'Teachers' : 'Students';

  return (
    <ScreenFrame
      header={<TopBar title="Manage access" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
    >
      <TourTarget id="admin.cloud.power">
        <View style={styles.powerFace}>
          <Svg width={190} height={162} viewBox="0 0 180 154" fill="none">
            {ticks.map((t, idx) => (
              <Path
                key={idx}
                d={`M90 12v${t.major ? 12 : 7}`}
                transform={`rotate(${t.angle} 90 90)`}
                stroke={serverOn ? colors.ink : colors.rule}
                strokeWidth={2.4}
                strokeLinecap="round"
                strokeOpacity={serverOn ? 0.85 : 0.45}
              />
            ))}
          </Svg>
          <Pressable
            onPress={handleToggleMaster}
            accessibilityRole="switch"
            accessibilityState={{ checked: serverOn }}
            accessibilityLabel="Toggle online exam server"
            style={[
              styles.powerBtn,
              {
                backgroundColor: serverOn ? colors.ink : colors.wash,
                borderColor: colors.paper,
              },
            ]}
          >
            <Svg width={36} height={36} viewBox="0 0 40 40" fill="none">
              <Path
                d="M20 4v15M12 9a14 14 0 1 0 16 0"
                stroke={serverOn ? colors.paper : colors.ink}
                strokeWidth={3}
                strokeLinecap="round"
              />
            </Svg>
          </Pressable>
        </View>
      </TourTarget>

      <View style={styles.serverTitle}>
        <Text style={[styles.serverH2, { color: colors.ink }]}>
          Server {serverOn ? 'online' : 'paused'}
        </Text>
        <Text style={[styles.serverSub, { color: colors.muted }]}>
          {serverOn ? 'Manage who can sign in to your school.' : 'Only administrators can sign in.'}
        </Text>
      </View>

      <Panel bordered style={{ paddingHorizontal: 14 }}>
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
      </Panel>

      <Gap size={12} />
      <Panel bordered style={{ paddingHorizontal: 14 }}>
        <Cell
          icon="mail"
          title="Sign-in notice"
          subtitle={data?.school_notice || 'Add a message for paused accounts'}
          onPress={() => {
            setNoticeDraft(data?.school_notice || '');
            setNoticeOpen(true);
          }}
        />
      </Panel>

      <Subtitle title="School account & sync" />
      <Panel bordered style={{ paddingHorizontal: 14 }}>
        <Cell
          icon="grad"
          title="School ID"
          subtitle={school?.school_code || 'CT-XXXXX'}
          right={<Tag label="Active" />}
        />
        <Cell
          icon="download"
          title="Desktop import"
          subtitle={`${data?.pending_desktop_imports ?? 0} change${
            (data?.pending_desktop_imports ?? 0) === 1 ? '' : 's'
          } waiting for desktop sync`}
          borderTop
        />
        <Cell
          icon="server"
          title="Create cloud backup"
          subtitle={data?.last_sync_at ? `Last sync: ${data.last_sync_at}` : 'Snapshot school records now'}
          borderTop
          onPress={() => applyControl({ action: 'create_backup' }, 'Cloud backup created')}
        />
      </Panel>

      {/* Impact Pause Confirmation Sheet */}
      <BottomSheet
        visible={pauseTarget !== null}
        title="Pause access?"
        medallionIcon="pause"
        onClose={() => setPauseTarget(null)}
      >
        <Text style={[styles.reason, { color: colors.muted }]}>
          {impactWho} will be unable to sign in until you restore access. Administrators can still sign in.
        </Text>

        <View style={[styles.impactBox, { backgroundColor: colors.wash }]}>
          {[
            { name: 'Students', icon: 'grad', paused: pauseTarget === 0 || pauseTarget === 2 || !studentsOn },
            { name: 'Teachers', icon: 'teacher', paused: pauseTarget === 0 || pauseTarget === 1 || !teachersOn },
            { name: 'Admins', icon: 'shield', paused: false },
          ].map((row, idx) => (
            <View
              key={row.name}
              style={[
                styles.impactRow,
                idx > 0 ? { borderTopWidth: 1, borderTopColor: colors.rule } : null,
              ]}
            >
              <View style={styles.impactLeft}>
                <Icon name={row.icon} size={18} color={colors.ink} />
                <Text style={[styles.impactName, { color: colors.ink }]}>{row.name}</Text>
              </View>
              <Text style={[styles.impactState, { color: row.paused ? colors.muted : colors.ink }]}>
                {row.paused ? 'Paused' : 'Active'}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.decisionRow}>
          <SecondaryButton title="Cancel" onPress={() => setPauseTarget(null)} style={{ flex: 1 }} />
          <PrimaryButton
            title={busy ? 'Pausing...' : 'Pause access'}
            icon="pause"
            loading={busy}
            onPress={confirmPause}
            style={{ flex: 1.45 }}
          />
        </View>
      </BottomSheet>

      {/* Sign-in Notice Sheet */}
      <BottomSheet visible={noticeOpen} title="Sign-in notice" onClose={() => setNoticeOpen(false)}>
        <TextField
          label="Notice shown when access is paused"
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
          onPress={() => applyControl({ school_notice: noticeDraft.trim() }, 'Sign-in notice updated')}
        />
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  powerFace: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    position: 'relative',
  },
  powerBtn: {
    position: 'absolute',
    width: 82,
    height: 82,
    borderRadius: 41,
    borderWidth: 5,
    alignItems: 'center',
    justifyContent: 'center',
    top: 46,
  },
  serverTitle: {
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 18,
  },
  serverH2: {
    fontFamily: fonts.bold,
    fontSize: 24,
    letterSpacing: -0.9,
  },
  serverSub: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    marginTop: 4,
    textAlign: 'center',
  },
  reason: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 21,
  },
  impactBox: {
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 6,
    marginVertical: 18,
  },
  impactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  impactLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  impactName: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  impactState: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
  },
  decisionRow: {
    flexDirection: 'row',
    gap: 10,
  },
});
