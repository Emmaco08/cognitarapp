import { AdminRetry } from '../../src/components/admin/AdminRetry';
import { isGradedAttempt, paperOption, teacherOption } from '../../src/components/admin/entrance';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchCommonEntrance, mutateCommonEntrance } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  AdminRippleOverlay,
  AdminStatePill,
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
  SelectField,
  StatRow,
  Subtitle,
  Tag,
  TextField,
  ToggleRow,
  TopBar,
  TourTarget,
} from '../../src/components/ui';
import { setNextNavIntent } from '../../src/motion/navigationIntent';
import { StaggerItem } from '../../src/motion/v11Motion';

export default function AdminCommonEntranceScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, isDark, isCompactWidth } = useTheme();
  const school = useAuthStore((s) => s.school);
  const showToast = useUiStore((s) => s.showToast);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [targetClass, setTargetClass] = useState('JSS 1');
  const [duration, setDuration] = useState('60');
  const [cutoff, setCutoff] = useState('50');
  const [calcType, setCalcType] = useState('none');

  const [delegateOpen, setDelegateOpen] = useState(false);
  const [delegateTeacher, setDelegateTeacher] = useState('');
  const [delegateExam, setDelegateExam] = useState('All entrance exams');
  const [delegateLevel, setDelegateLevel] = useState('questions_only');

  const [ceSettingsOpen, setCeSettingsOpen] = useState(false);
  const [ceTitle, setCeTitle] = useState('');
  const [ceSession, setCeSession] = useState('');
  const [ceBatch, setCeBatch] = useState('');
  const [ceRegOpen, setCeRegOpen] = useState(true);
  const [ceResultVis, setCeResultVis] = useState('hidden');
  const [cePassScore, setCePassScore] = useState('50');
  const [ceAntiCheat, setCeAntiCheat] = useState('medium');

  const [submitAttempt, setSubmitAttempt] = useState<string | null>(null);
  const [ceLiveOpen, setCeLiveOpen] = useState(false);
  const [ceAnalyticsOpen, setCeAnalyticsOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const { data, isLoading, isError, isPaused, isFetching, refetch } = useQuery({
    queryKey: ['admin-ce'],
    queryFn: () => fetchCommonEntrance(),
  });

  const exams = data?.exams ?? [];
  const delegates = data?.delegates ?? [];
  const teachers = data?.teachers ?? [];
  const applicants = data?.applicants ?? [];
  const classes = data?.classes?.length ? data.classes : school?.classes?.length ? school.classes : ['JSS 1'];
  const ceSettings = data?.settings ?? {};

  const liveAttempts = useMemo(
    () => applicants.filter((a) => !a.completed_at && typeof a.id === 'string'),
    [applicants]
  );

  const gradedApplicants = useMemo(
    () => applicants.filter(isGradedAttempt),
    [applicants]
  );
  const avgScore = useMemo(() => {
    if (!gradedApplicants.length) return 0;
    return Math.round(
      gradedApplicants.reduce((acc, a) => acc + Number(a.percentage || 0), 0) / gradedApplicants.length
    );
  }, [gradedApplicants]);
  const passCount = useMemo(() => {
    const passMark = Number(ceSettings.default_passing_score ?? 50);
    return gradedApplicants.filter((a) => Number(a.percentage ?? 0) >= passMark).length;
  }, [gradedApplicants, ceSettings.default_passing_score]);

  const sessionLabel = ceSettings.admission_session || school?.academic_session || '2026/2027';
  const batchLabel = ceSettings.admission_batch || 'Batch A';
  const regOpen = ceSettings.registration_open !== false;

  const pushRoute = (dest: any) => {
    setNextNavIntent('push');
    router.push(dest);
  };

  const handleCreate = async () => {
    if (!title.trim()) {
      showToast('Enter an exam title.');
      return;
    }
    setSaving(true);
    try {
      const created = await mutateCommonEntrance({
        action: 'create_exam',
        active: false,
        title: title.trim(),
        target_class: targetClass || classes[0] || 'JSS 1',
        duration_minutes: Math.max(10, Number(duration) || 60),
        cutoff_score: Math.max(1, Math.min(100, Number(cutoff) || 50)),
        calculator_type: calcType,
      });
      setTitle('');
      setCreateOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['admin-ce'] });
      showToast('Draft created. Add questions before starting.');
      if (Number(created?.exam_local_id) > 0) {
        pushRoute({
          pathname: '/(admin)/entry-desk',
          params: { examId: String(created.exam_local_id) },
        });
      }
    } catch (err: any) {
      showToast(err?.message || 'Unable to create Common Entrance exam.');
    } finally {
      setSaving(false);
    }
  };

  const handleGrantTeacher = async () => {
    const tObj = teachers.find((t) => teacherOption(t) === delegateTeacher);
    if (!tObj) {
      showToast('Select a teacher.');
      return;
    }
    const exObj = exams.find((e) => paperOption(e) === delegateExam);
    if (!exObj && delegateExam !== 'All entrance exams') {
      showToast('Choose an available paper before granting access.');
      return;
    }
    setSaving(true);
    try {
      await mutateCommonEntrance({
        action: 'grant_ce_permission',
        teacher_local_id: tObj.id,
        ce_exam_local_id: exObj ? exObj.id : null,
        permission_level: delegateLevel,
      });
      await queryClient.invalidateQueries({ queryKey: ['admin-ce'] });
      showToast(`Granted ${delegateLevel.replace('_', ' ')} to ${tObj.full_name}`);
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to grant access.');
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeDelegate = async (syncUid: string) => {
    setSaving(true);
    try {
      await mutateCommonEntrance({ action: 'revoke_ce_permission', sync_uid: syncUid });
      await queryClient.invalidateQueries({ queryKey: ['admin-ce'] });
      showToast('Delegation revoked');
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to revoke permission.');
    } finally {
      setSaving(false);
    }
  };

  const openCeSettings = () => {
    setCeTitle(String(ceSettings.portal_title || 'Entrance Examination Portal'));
    setCeSession(String(ceSettings.admission_session || school?.academic_session || '2026/2027'));
    setCeBatch(String(ceSettings.admission_batch || 'Batch A'));
    setCeRegOpen(ceSettings.registration_open !== false);
    setCeResultVis(String(ceSettings.result_visibility || 'hidden'));
    setCePassScore(String(ceSettings.default_passing_score ?? 50));
    setCeAntiCheat(String(ceSettings.anti_cheating_profile || 'medium'));
    setCeSettingsOpen(true);
  };

  const handleSaveCeSettings = async () => {
    setSaving(true);
    try {
      await mutateCommonEntrance({
        action: 'update_settings',
        portal_title: ceTitle.trim() || 'Entrance Examination Portal',
        institution_name: school?.school_name || 'CogniTara School',
        admission_session: ceSession.trim() || '2026/2027',
        admission_batch: ceBatch.trim() || 'Batch A',
        registration_open: ceRegOpen,
        result_visibility: ceResultVis,
        default_passing_score: Math.max(1, Math.min(100, Number(cePassScore) || 50)),
        anti_cheating_profile: ceAntiCheat,
      });
      setCeSettingsOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['admin-ce'] });
      showToast('Entrance settings saved');
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const runCeLiveAction = async (
    attemptId: string,
    action: 'pause_attempt' | 'resume_attempt' | 'add_time' | 'reset_warnings' | 'force_submit'
  ) => {
    setSaving(true);
    try {
      const res = await mutateCommonEntrance({
        action,
        attempt_id: attemptId,
        ...(action === 'add_time' ? { minutes: 5 } : {}),
      });
      setSubmitAttempt(null);
      showToast(res?.message || 'Updated sitting');
      await refetch();
    } catch (err: any) {
      showToast(err?.message || 'Action failed.');
    } finally {
      setSaving(false);
    }
  };

  const adIcon = (name: string) => (
    <View style={[styles.adTile, { backgroundColor: colors.wash }]}>
      <Icon name={name} size={17} color={colors.ink} />
    </View>
  );

  return (
    <ScreenFrame
      header={<TopBar title="Common Entrance" />}
      refreshing={isFetching && !isLoading}
      onRefresh={() => refetch()}
      footer={
        data && !isError && !isPaused ? (
          <TourTarget id="admin.entrance.new" style={{ flex: 1 }}>
            <PrimaryButton
              title="New entrance exam"
              icon="plus"
              onPress={() => {
                setTargetClass(classes[0] || 'JSS 1');
                setCreateOpen(true);
              }}
            />
          </TourTarget>
        ) : undefined
      }
    >
      {isLoading && !data ? (
        <GlassDetailSkeleton variant="entrance" label="Loading Common Entrance" />
      ) : isError || isPaused || !data ? (
        <AdminRetry title="Common Entrance unavailable" retry={refetch} busy={isFetching} />
      ) : (
        <>
          <StaggerItem family="admin" index={0}>
            <View
              style={[
                styles.adBanner,
                {
                  backgroundColor: isDark ? '#232323' : '#141414',
                  borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'transparent',
                  borderWidth: isDark ? 1 : 0,
                },
              ]}
            >
              <AdminRippleOverlay />
              <View style={styles.regPill}>
                <View style={[styles.regDot, { opacity: regOpen ? 1 : 0.4 }]} />
                <Text style={styles.regText}>{regOpen ? 'Registration open' : 'Registration closed'}</Text>
              </View>
              <Text style={styles.bannerTitle}>Common Entrance</Text>
              <Text style={styles.bannerSub}>{`${sessionLabel} · ${batchLabel}`}</Text>
            </View>
          </StaggerItem>

          <View style={styles.actionGrid}>
            {[
              { onPress: () => pushRoute('/(admin)/decisions'), icon: 'users', label: 'Applicants' },
              { onPress: () => pushRoute('/(admin)/decisions'), icon: 'target', label: 'Cutoff' },
              { onPress: () => setCeAnalyticsOpen(true), icon: 'chart', label: 'Analytics' },
              { onPress: () => setCeLiveOpen(true), icon: 'activity', label: 'CE Live' },
            ].map((item, idx) => (
              <StaggerItem key={item.label} family="admin" index={idx + 1} style={{ flex: 1 }}>
                <Pressable
                  onPress={item.onPress}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.shortcutWrap,
                    { opacity: pressed ? 0.72 : 1 },
                  ]}
                >
                  <View
                    style={[
                      styles.shortcutTile,
                      isCompactWidth ? { width: 43, height: 43 } : null,
                      { backgroundColor: colors.wash },
                    ]}
                  >
                    <Icon name={item.icon} size={21} color={colors.ink} />
                  </View>
                  <Text style={[styles.shortcutLabel, { color: colors.ink }]} numberOfLines={2}>
                    {item.label}
                  </Text>
                </Pressable>
              </StaggerItem>
            ))}
          </View>

          <Subtitle title="Entrance papers" style={styles.sectionHead} />
          {exams.length === 0 ? (
            <View style={[styles.zeroBlock, { backgroundColor: colors.wash }]}>
              <Icon name="grad" size={25} color={colors.ink} />
              <Text style={[styles.zeroTitle, { color: colors.ink }]}>No entrance papers</Text>
              <Text style={[styles.zeroSub, { color: colors.muted }]}>
                Create your first Common Entrance exam below.
              </Text>
            </View>
          ) : (
            exams.map((ce, idx) => (
              <StaggerItem key={ce.id} family="scroll" index={idx}>
                <Pressable
                  onPress={() =>
                    pushRoute({
                      pathname: '/(admin)/entry-desk',
                      params: { examId: String(ce.id), title: ce.title },
                    })
                  }
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.paperRow,
                    idx > 0 ? { borderTopWidth: 1, borderTopColor: colors.rule } : null,
                    { opacity: pressed ? 0.72 : 1 },
                  ]}
                >
                  <View style={[styles.paperTileIcon, { backgroundColor: colors.wash }]}>
                    <Icon name="grad" size={20} color={colors.ink} />
                  </View>
                  <View style={styles.grow}>
                    <Text style={[styles.paperTitle, { color: colors.ink }]} numberOfLines={1}>
                      {ce.title}
                    </Text>
                    <Text style={[styles.paperSub, { color: colors.muted }]} numberOfLines={1}>
                      {`${ce.target_class || 'JSS 1'} · ${ce.question_count} question${ce.question_count === 1 ? '' : 's'} · ${ce.duration_minutes} min`}
                    </Text>
                  </View>
                  <AdminStatePill active={Boolean(ce.is_active)} label={ce.is_active ? 'Live' : 'Draft'} />
                </Pressable>
              </StaggerItem>
            ))
          )}

          <Subtitle title="Admissions & delegation" style={styles.sectionHead} />
          <StaggerItem family="admin" index={5}>
            <Deck style={styles.adList}>
              <Cell
                left={adIcon('trophy')}
                title="Merit list & decisions"
                subtitle={`${applicants.length} candidate${applicants.length === 1 ? '' : 's'} · cutoff simulator`}
                compact
                onPress={() => pushRoute('/(admin)/decisions')}
              />
              <Cell
                left={adIcon('key')}
                title="Teacher delegation"
                subtitle={`${delegates.length} active teacher grant${delegates.length === 1 ? '' : 's'}`}
                compact
                borderTop
                onPress={() => {
                  setDelegateTeacher(teachers[0] ? teacherOption(teachers[0]) : '');
                  setDelegateExam(exams[0] ? paperOption(exams[0]) : 'All entrance exams');
                  setDelegateLevel('questions_only');
                  setDelegateOpen(true);
                }}
              />
              <Cell
                left={adIcon('activity')}
                title="CE live invigilation"
                subtitle={
                  liveAttempts.length > 0
                    ? `${liveAttempts.length} candidate${liveAttempts.length === 1 ? '' : 's'} writing now`
                    : 'Pause, add time, or submit sittings'
                }
                compact
                borderTop
                onPress={() => setCeLiveOpen(true)}
              />
              <Cell
                left={adIcon('settings')}
                title="Entrance portal settings"
                subtitle={`${regOpen ? 'Registration open' : 'Closed'} · Pass mark ${ceSettings.default_passing_score ?? 50}%`}
                compact
                borderTop
                onPress={openCeSettings}
              />
            </Deck>
          </StaggerItem>
          <Gap size={20} />
        </>
      )}

      {/* Create CE Exam Sheet */}
      <BottomSheet
        visible={createOpen}
        title="New entrance exam"
        medallionIcon="grad"
        adminSeal
        onClose={() => setCreateOpen(false)}
      >
        <TextField
          label="Title"
          value={title}
          onChangeText={setTitle}
          placeholder="e.g. 2026/27 JSS 1 Entrance"
        />
        <SelectField
          label="Target admission class"
          value={targetClass}
          options={classes}
          onChange={setTargetClass}
        />
        <TextField label="Duration (minutes)" value={duration} onChangeText={setDuration} keyboardType="numeric" />
        <TextField label="Pass mark (%)" value={cutoff} onChangeText={setCutoff} keyboardType="numeric" />
        <SelectField
          label="Calculator"
          value={calcType}
          options={['none', 'basic', 'scientific']}
          onChange={setCalcType}
        />
        <Gap size={14} />
        <PrimaryButton
          title={saving ? 'Creating...' : 'Create draft'}
          icon="plus"
          loading={saving}
          onPress={handleCreate}
        />
      </BottomSheet>

      {/* Teacher CE Delegation Sheet */}
      <BottomSheet
        visible={delegateOpen}
        title="Teacher delegation"
        medallionIcon="key"
        adminSeal
        onClose={() => setDelegateOpen(false)}
      >
        {teachers.length > 0 ? (
          <>
            <SelectField
              label="Teacher"
              value={delegateTeacher}
              options={teachers.map(teacherOption)}
              onChange={setDelegateTeacher}
            />
            <SelectField
              label="Scope"
              value={delegateExam}
              options={['All entrance exams', ...exams.map(paperOption)]}
              onChange={setDelegateExam}
            />
            <SelectField
              label="Permission tier"
              value={delegateLevel}
              options={['questions_only', 'exam_manager', 'full_access']}
              onChange={setDelegateLevel}
            />
            <Gap size={12} />
            <PrimaryButton
              title={saving ? 'Granting...' : 'Grant access'}
              icon="check"
              loading={saving}
              onPress={handleGrantTeacher}
            />
          </>
        ) : (
          <Note text="Add teachers in the People tab before delegating Common Entrance access." />
        )}
        {delegates.length > 0 ? (
          <>
            <Subtitle title="Active grants" />
            {delegates.map((d, idx) => (
              <Cell
                key={String(d.id)}
                icon="user"
                title={d.teacher_name}
                subtitle={`${d.access_level.replace('_', ' ')} · ${d.exam_name || 'All CE exams'}`}
                borderTop={idx > 0}
                right={<Icon name="x" size={16} color={colors.muted} />}
                onPress={() => d.sync_uid && handleRevokeDelegate(d.sync_uid)}
              />
            ))}
          </>
        ) : null}
      </BottomSheet>

      {/* CE Portal Settings Sheet */}
      <BottomSheet
        visible={ceSettingsOpen}
        title="Entrance portal settings"
        medallionIcon="settings"
        adminSeal
        onClose={() => setCeSettingsOpen(false)}
      >
        <TextField label="Portal title" value={ceTitle} onChangeText={setCeTitle} />
        <TextField label="Admission session" value={ceSession} onChangeText={setCeSession} />
        <TextField label="Admission batch" value={ceBatch} onChangeText={setCeBatch} />
        <ToggleRow
          title="Candidate self-registration"
          subtitle="Allow applicants to register online"
          value={ceRegOpen}
          onChange={setCeRegOpen}
        />
        <SelectField
          label="Result visibility"
          value={ceResultVis}
          options={['hidden', 'after_review', 'immediate']}
          onChange={setCeResultVis}
        />
        <TextField label="Default pass mark (%)" value={cePassScore} onChangeText={setCePassScore} keyboardType="numeric" />
        <SelectField
          label="Anti-cheating profile"
          value={ceAntiCheat}
          options={['none', 'low', 'medium', 'strict']}
          onChange={setCeAntiCheat}
        />
        <Gap size={14} />
        <PrimaryButton
          title={saving ? 'Saving...' : 'Save portal settings'}
          icon="check"
          loading={saving}
          onPress={handleSaveCeSettings}
        />
      </BottomSheet>

      {/* CE Live Invigilation Sheet */}
      <BottomSheet
        visible={ceLiveOpen}
        title={`CE live sittings (${liveAttempts.length})`}
        medallionIcon="activity"
        onClose={() => {
          setSubmitAttempt(null);
          setCeLiveOpen(false);
        }}
      >
        {liveAttempts.length === 0 ? (
          <Note title="No active sittings" text="Candidates currently writing Common Entrance exams appear here for live pause, +5 min, or force submit." />
        ) : (
          liveAttempts.map((a, idx) => (
            <View
              key={String(a.id)}
              style={[
                styles.liveCard,
                { borderColor: colors.rule, backgroundColor: colors.wash, marginTop: idx > 0 ? 10 : 0 },
              ]}
            >
              <View style={styles.liveHead}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.paperTitle, { color: colors.ink }]}>{a.full_name}</Text>
                  <Text style={[styles.paperSub, { color: colors.muted }]}>
                    {`${a.exam_name || 'Entrance'} · Warnings: ${a.warnings_count ?? 0}`}
                  </Text>
                </View>
                <Tag label={a.is_paused ? 'Paused' : 'Writing'} inverted={!a.is_paused} />
              </View>
              <View style={styles.liveBtns}>
                <SecondaryButton
                  title={a.is_paused ? 'Resume' : 'Pause'}
                  compact
                  disabled={saving}
                  onPress={() => runCeLiveAction(String(a.id), a.is_paused ? 'resume_attempt' : 'pause_attempt')}
                  style={{ flex: 1 }}
                />
                <SecondaryButton
                  title={isCompactWidth ? '+5m' : '+5 min'}
                  accessibilityLabel="Add five minutes"
                  compact
                  disabled={saving}
                  onPress={() => runCeLiveAction(String(a.id), 'add_time')}
                  style={{ flex: 0.75 }}
                />
                <SecondaryButton
                  title="Submit"
                  compact
                  disabled={saving}
                  onPress={() => setSubmitAttempt(String(a.id))}
                  style={{ flex: 0.85 }}
                />
              </View>
              {submitAttempt === String(a.id) ? (
                <>
                  <Note plain text={`Submit ${a.full_name}'s exam now? This ends their sitting.`} />
                  <PrimaryButton title="End and submit" icon="check" loading={saving} onPress={() => runCeLiveAction(String(a.id), 'force_submit')} />
                  <Gap size={8} />
                  <SecondaryButton title="Cancel" disabled={saving} onPress={() => setSubmitAttempt(null)} />
                </>
              ) : null}
            </View>
          ))
        )}
      </BottomSheet>

      {/* CE Analytics Sheet */}
      <BottomSheet
        visible={ceAnalyticsOpen}
        title="Admissions analytics"
        medallionIcon="chart"
        onClose={() => setCeAnalyticsOpen(false)}
      >
        <StatRow
          items={[
            { value: applicants.length, label: 'Candidates' },
            { value: `${avgScore}%`, label: 'Avg score' },
            {
              value: gradedApplicants.length
                ? `${Math.round((passCount / gradedApplicants.length) * 100)}%`
                : '0%',
              label: 'Pass rate',
            },
          ]}
        />
        <Gap size={12} />
        <Note
          plain
          text={`${gradedApplicants.length} graded script(s), ${passCount} above the ${ceSettings.default_passing_score ?? 50}% default pass mark, and ${applicants.filter((a) => a.status === 'admitted').length} admitted candidate(s).`}
        />
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  adBanner: {
    borderRadius: 24,
    padding: 20,
    overflow: 'hidden',
    position: 'relative',
    minHeight: 138,
    justifyContent: 'center',
  },
  regPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 20,
  },
  regDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#ffffff',
  },
  regText: {
    color: '#ffffff',
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  bannerTitle: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 25,
    letterSpacing: -0.9,
    marginTop: 12,
  },
  bannerSub: {
    color: 'rgba(255,255,255,0.68)',
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: 3,
  },
  actionGrid: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 18,
    marginBottom: 4,
  },
  shortcutWrap: {
    alignItems: 'center',
    gap: 6,
  },
  shortcutTile: {
    width: 52,
    height: 52,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutLabel: {
    fontFamily: fonts.semibold,
    fontSize: 11.5,
  },
  sectionHead: {
    marginTop: 18,
    marginBottom: 6,
  },
  zeroBlock: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 15,
    borderRadius: 21,
    marginVertical: 8,
  },
  zeroTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    marginTop: 10,
  },
  zeroSub: {
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: 4,
    textAlign: 'center',
  },
  paperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 15,
  },
  paperTileIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  paperTitle: {
    fontFamily: fonts.bold,
    fontSize: 15.5,
    letterSpacing: -0.35,
  },
  paperSub: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    marginTop: 3,
  },
  adList: {
    borderRadius: 21,
  },
  adTile: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveCard: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 13,
    gap: 10,
  },
  liveHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  liveBtns: {
    flexDirection: 'row',
    gap: 7,
  },
});
