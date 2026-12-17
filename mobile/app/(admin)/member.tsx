import { AdminRetry } from '../../src/components/admin/AdminRetry';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deleteRosterMember,
  fetchExams,
  fetchResults,
  fetchRoster,
  handoverTeacherExams,
  performResultsAction,
  ReviewScriptItem,
  RosterMember,
  updateRosterMember,
} from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  Avatar,
  BottomSheet,
  Cell,
  Deck,
  Gap,
  GlassDetailSkeleton,
  GlassListSkeleton,
  Note,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  SelectField,
  Subtitle,
  SwitchRow,
  Tag,
  TextField,
  TopBar,
} from '../../src/components/ui';
import { InlineMathText } from '../../src/components/exam/InlineMathText';
import { setNextNavIntent } from '../../src/motion/navigationIntent';

export default function AdminMemberDetailScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ id?: string; role?: string }>();
  const showToast = useUiStore((s) => s.showToast);
  const currentUser = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);

  const memberId = Number(params.id || 0);
  const role = (params.role === 'teacher' || params.role === 'admin' ? params.role : 'student') as
    | 'student'
    | 'teacher'
    | 'admin';

  const [newPassword, setNewPassword] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [handoverOpen, setHandoverOpen] = useState(false);
  const [targetTeacher, setTargetTeacher] = useState('');
  const [keepAsCoTeacher, setKeepAsCoTeacher] = useState(true);
  const [scriptModal, setScriptModal] = useState<{
    attemptId: string;
    examName: string;
    score: number;
    total: number;
    percentage: number;
    items: ReviewScriptItem[];
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const rosterQ = useQuery({
    queryKey: ['admin-roster'],
    queryFn: () => fetchRoster(),
  });
  const examsQ = useQuery({
    queryKey: ['admin-exams'],
    queryFn: () => fetchExams(),
    enabled: role === 'teacher',
  });
  const resultsQ = useQuery({
    queryKey: ['admin-results-all'],
    queryFn: () => fetchResults(),
    enabled: role === 'student',
  });

  const member = useMemo<RosterMember | undefined>(() => {
    if (!rosterQ.data) return undefined;
    const pool =
      role === 'student'
        ? [...rosterQ.data.students, ...rosterQ.data.pending]
        : role === 'teacher'
        ? rosterQ.data.teachers
        : rosterQ.data.admins;
    return pool.find((m) => m.id === memberId);
  }, [rosterQ.data, memberId, role]);

  const scriptsReady = resultsQ.isSuccess && !resultsQ.isPaused;
  const papersReady = examsQ.isSuccess && !examsQ.isPaused;
  const studentAttempts = useMemo(() => {
    if (role !== 'student') return [];
    return (resultsQ.data?.results ?? []).filter((r) => r.student_id === memberId);
  }, [resultsQ.data, memberId, role]);

  const studentAvg = useMemo(() => {
    if (!studentAttempts.length) return member?.average_score ?? null;
    const sum = studentAttempts.reduce((a, b) => a + Number(b.percentage || 0), 0);
    return Math.round((sum / studentAttempts.length) * 10) / 10;
  }, [studentAttempts, member?.average_score]);

  const teacherExams = useMemo(() => {
    if (role !== 'teacher') return [];
    return (examsQ.data?.exams ?? []).filter((e) => e.created_by_id === memberId);
  }, [examsQ.data, memberId, role]);

  const otherTeachers = useMemo(() => {
    return (rosterQ.data?.teachers ?? []).filter((t) => t.id !== memberId);
  }, [rosterQ.data, memberId]);

  const isPrimarySuperadmin = role === 'admin' && Boolean(member?.is_super_admin);
  const isSelfAdmin = role === 'admin' && memberId === currentUser?.id;
  const canDelete = !isPrimarySuperadmin && !isSelfAdmin;
  const displayName = isPrimarySuperadmin
    ? school?.school_name || member?.full_name || 'Administrator'
    : member?.full_name || 'Member';

  const handleResetPassword = async () => {
    if (newPassword.length < 6) {
      showToast('Enter a temporary password (6+ chars).');
      return;
    }
    setBusy(true);
    try {
      await updateRosterMember({
        action: 'reset_password',
        id: memberId,
        role,
        password: newPassword,
      });
      setNewPassword('');
      setResetOpen(false);
      showToast('Password reset');
    } catch (err: any) {
      showToast(err?.message || 'Unable to reset password.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await deleteRosterMember({ id: memberId, role });
      await queryClient.invalidateQueries({ queryKey: ['admin-roster'] });
      setDeleteOpen(false);
      showToast('Account removed');
      setNextNavIntent('back');
      router.back();
    } catch (err: any) {
      showToast(err?.message || 'Unable to remove account.');
    } finally {
      setBusy(false);
    }
  };

  const handleHandoverAll = async () => {
    const recipient = otherTeachers.find((t) => t.full_name === targetTeacher) ?? otherTeachers[0];
    if (!recipient || !teacherExams.length) return;
    setBusy(true);
    try {
      await handoverTeacherExams({
        anchor_exam_id: teacherExams[0].id,
        from_teacher_local_id: memberId,
        to_teacher_local_id: recipient.id,
        keep_as_collaborator: keepAsCoTeacher,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-exams'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-roster'] }),
      ]);
      setHandoverOpen(false);
      showToast(`Handed over papers to ${recipient.full_name}`);
    } catch (err: any) {
      showToast(err?.message || 'Unable to hand over papers.');
    } finally {
      setBusy(false);
    }
  };

  const handleInspectScript = async (attemptId: string) => {
    setBusy(true);
    try {
      const res = await performResultsAction({ action: 'get_script', attempt_id: attemptId });
      if (res.script) {
        setScriptModal({
          attemptId,
          examName: res.script.exam_name,
          score: res.script.score,
          total: res.script.total,
          percentage: res.script.percentage,
          items: res.script.items ?? [],
        });
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not load script.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetAttempt = async (attemptId: string) => {
    setBusy(true);
    try {
      await performResultsAction({ action: 'reset_attempt', attempt_id: attemptId });
      setScriptModal(null);
      await queryClient.invalidateQueries({ queryKey: ['admin-results-all'] });
      showToast('Attempt reset');
    } catch (err: any) {
      showToast(err?.message || 'Could not reset attempt.');
    } finally {
      setBusy(false);
    }
  };

  const topTitle =
    role === 'student' ? 'Student' : role === 'teacher' ? 'Teacher' : 'Administrator';

  return (
    <ScreenFrame
      header={<TopBar title={topTitle} />}
      refreshing={rosterQ.isFetching}
      onRefresh={() => {
        rosterQ.refetch();
        if (role === 'teacher') examsQ.refetch();
        if (role === 'student') resultsQ.refetch();
      }}
      footer={
        member && !rosterQ.isError && !rosterQ.isPaused ? (
          <PrimaryButton
            title="Edit profile"
            icon="edit"
            onPress={() => {
              setNextNavIntent('push');
              router.push({
                pathname: '/(admin)/member-form',
                params: { mode: 'edit', role, id: String(member.id) },
              } as any);
            }}
          />
        ) : undefined
      }
    >
      {rosterQ.isLoading && !member ? (
        <GlassDetailSkeleton variant="profile" label="Loading account details" showStats={role !== 'admin'} />
      ) : rosterQ.isError || rosterQ.isPaused ? (
        <AdminRetry title="Account unavailable" retry={rosterQ.refetch} busy={rosterQ.isFetching} />
      ) : !member ? (
        <Note title="Account not found" text="This account may have been removed." />
      ) : (
        <>
          {/* Centered V11 member profile header */}
          <View style={styles.centerHead}>
            <Avatar name={displayName} photoUrl={member.photo_url} size={78} invertedOnDark />
            <Text style={[styles.memberName, { color: colors.ink }]}>{displayName}</Text>
            <Text style={[styles.memberUser, { color: colors.muted }]}>
              {`@${member.username} · ${
                isPrimarySuperadmin ? 'Primary superadmin' : topTitle
              }`}
            </Text>
          </View>

          {role === 'student' ? (
            <>
              <View style={styles.statsRow}>
                {[
                  { val: member.class_name || '-', label: 'Class' },
                  { val: scriptsReady ? studentAttempts.length : '-', label: 'Scripts' },
                  { val: scriptsReady && studentAvg != null ? `${studentAvg}%` : '-', label: 'Average' },
                ].map((s) => (
                  <View key={s.label} style={[styles.statBox, { backgroundColor: colors.wash }]}>
                    <Text style={[styles.statVal, { color: colors.ink }]} numberOfLines={1}>
                      {String(s.val)}
                    </Text>
                    <Text style={[styles.statLbl, { color: colors.muted }]}>{s.label}</Text>
                  </View>
                ))}
              </View>

              <Subtitle title="Student details" />
              <Deck>
                <Cell icon="grad" title="Class" subtitle={member.class_name || 'Unassigned'} />
                <Cell
                  icon="layers"
                  title="Track / specialisation"
                  subtitle={member.specialisation || 'General'}
                  borderTop
                />
                {member.email ? (
                  <Cell icon="mail" title="Email" subtitle={member.email} borderTop />
                ) : null}
                <Cell
                  icon="trend"
                  title="Class progression"
                  subtitle="Promote, retain, or graduate"
                  borderTop
                  onPress={() => {
                    setNextNavIntent('push');
                    router.push('/(admin)/progression' as any);
                  }}
                />
              </Deck>

              <Subtitle title={scriptsReady ? `Exam scripts (${studentAttempts.length})` : 'Exam scripts'} />
              {resultsQ.isLoading ? (
                <GlassListSkeleton rows={3} leading="icon" label="Loading exam scripts" />
              ) : resultsQ.isError || resultsQ.isPaused ? (
                <AdminRetry title="Exam scripts unavailable" retry={resultsQ.refetch} busy={resultsQ.isFetching} />
              ) : studentAttempts.length === 0 ? (
                <Note text="No completed exam scripts yet." />
              ) : (
                <Deck>
                  {studentAttempts.slice(0, 15).map((att, idx) => (
                    <Cell
                      key={att.attempt_id}
                      icon="trophy"
                      title={att.exam_title}
                      subtitle={`${att.score}/${att.total_questions} · ${Math.round(att.percentage)}%${
                        att.grade ? ` · ${att.grade}` : ''
                      }`}
                      right={<Tag label="Inspect" />}
                      borderTop={idx > 0}
                      onPress={() => handleInspectScript(att.attempt_id)}
                    />
                  ))}
                </Deck>
              )}
            </>
          ) : null}

          {role === 'teacher' ? (
            <>
              <View style={styles.statsRow}>
                {[
                  { val: (member.assigned_classes ?? []).length || (member.primary_class ? 1 : 0), label: 'Classes' },
                  { val: papersReady ? teacherExams.length : '-', label: 'Papers' },
                  { val: member.form_class || 'None', label: 'Form class' },
                ].map((s) => (
                  <View key={s.label} style={[styles.statBox, { backgroundColor: colors.wash }]}>
                    <Text style={[styles.statVal, { color: colors.ink }]} numberOfLines={1}>
                      {String(s.val)}
                    </Text>
                    <Text style={[styles.statLbl, { color: colors.muted }]}>{s.label}</Text>
                  </View>
                ))}
              </View>

              <Subtitle title="Teaching assignments" />
              <Deck>
                {(member.assigned_classes && member.assigned_classes.length > 0
                  ? member.assigned_classes
                  : [member.primary_class || 'No classes assigned']
                ).map((cls, idx) => {
                  const classSpecs = member.specialisations_by_class?.[cls];
                  const specLabel =
                    Array.isArray(classSpecs) && classSpecs.length
                      ? classSpecs.join(', ')
                      : 'All tracks';
                  return (
                    <Cell
                      key={`${cls}-${idx}`}
                      icon="grad"
                      title={cls}
                      subtitle={
                        member.form_class === cls ? `Form teacher · ${specLabel}` : specLabel
                      }
                      borderTop={idx > 0}
                    />
                  );
                })}
                <Cell
                  icon="key"
                  title="Common Entrance access"
                  subtitle="Manage delegated entrance permissions"
                  borderTop
                  onPress={() => {
                    setNextNavIntent('push');
                    router.push('/(admin)/entrance' as any);
                  }}
                />
              </Deck>

              <Subtitle
                title={papersReady ? `Owned papers (${teacherExams.length})` : 'Owned papers'}
                actionLabel={papersReady && teacherExams.length > 0 && otherTeachers.length > 0 ? 'Hand over all' : undefined}
                onAction={() => {
                  setTargetTeacher(otherTeachers[0]?.full_name || '');
                  setHandoverOpen(true);
                }}
              />
              {examsQ.isLoading ? (
                <GlassListSkeleton rows={3} leading="paper" label="Loading owned papers" />
              ) : examsQ.isError || examsQ.isPaused ? (
                <AdminRetry title="Exam papers unavailable" retry={examsQ.refetch} busy={examsQ.isFetching} />
              ) : teacherExams.length === 0 ? (
                <Note text="No papers authored by this teacher yet." />
              ) : (
                <Deck>
                  {teacherExams.slice(0, 15).map((ex, idx) => (
                    <Cell
                      key={ex.id}
                      icon={ex.is_jamb ? 'layers' : 'doc'}
                      title={ex.title}
                      subtitle={`${ex.target_class} · ${ex.question_count} questions`}
                      right={<Tag label={ex.is_active ? 'Live' : 'Draft'} inverted={ex.is_active} />}
                      borderTop={idx > 0}
                      onPress={() => {
                        setNextNavIntent('push');
                        router.push({ pathname: '/(admin)/paper', params: { examId: String(ex.id) } } as any);
                      }}
                    />
                  ))}
                </Deck>
              )}
            </>
          ) : null}

          {role === 'admin' ? (
            <>
              <Subtitle title="Administrator role" />
              <Deck>
                <Cell
                  icon="shield"
                  title={isPrimarySuperadmin ? 'Primary desktop superadmin' : 'School administrator'}
                  subtitle={
                    isPrimarySuperadmin
                      ? 'Registered via CogniTara Desktop. Protected from deletion.'
                      : 'Has their own personal name, username, and full school portal access.'
                  }
                />
              </Deck>
            </>
          ) : null}

          <Subtitle title="Account actions" />
          <Deck>
            <Cell
              icon="lock"
              title="Reset password"
              subtitle="Set a new temporary password"
              onPress={() => setResetOpen(true)}
            />
            {canDelete ? (
              <Cell
                icon="trash"
                title="Remove account"
                subtitle="Delete from school directory"
                borderTop
                onPress={() => setDeleteOpen(true)}
              />
            ) : null}
          </Deck>
          <Gap size={20} />
        </>
      )}

      <BottomSheet
        visible={resetOpen}
        title="Reset password"
        medallionIcon="lock"
        adminSeal
        onClose={() => setResetOpen(false)}
      >
        <TextField
          label="New temporary password"
          isPassword
          value={newPassword}
          onChangeText={setNewPassword}
          placeholder="At least 6 characters"
          autoCapitalize="none"
        />
        <Gap size={14} />
        <PrimaryButton
          title={busy ? 'Resetting...' : 'Update password'}
          icon="check"
          loading={busy}
          onPress={handleResetPassword}
        />
      </BottomSheet>

      <BottomSheet
        visible={deleteOpen}
        title="Remove account?"
        medallionIcon="trash"
        adminSeal
        onClose={() => setDeleteOpen(false)}
      >
        <Note plain text={`This removes ${displayName} from your school portal directory.`} />
        <PrimaryButton
          title={busy ? 'Removing...' : 'Confirm removal'}
          icon="trash"
          loading={busy}
          onPress={handleDelete}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setDeleteOpen(false)} />
      </BottomSheet>

      <BottomSheet
        visible={handoverOpen}
        title="Hand over all papers"
        medallionIcon="arrow-right"
        adminSeal
        onClose={() => setHandoverOpen(false)}
      >
        <SelectField
          label="Transfer to teacher"
          value={targetTeacher || otherTeachers[0]?.full_name || ''}
          options={otherTeachers.map((t) => t.full_name)}
          onChange={setTargetTeacher}
        />
        <SwitchRow
          title="Keep current owner as co-teacher"
          value={keepAsCoTeacher}
          onValueChange={setKeepAsCoTeacher}
        />
        <Gap size={14} />
        <PrimaryButton
          title={busy ? 'Handing over...' : `Transfer ${teacherExams.length} paper${teacherExams.length === 1 ? '' : 's'}`}
          icon="check"
          loading={busy}
          onPress={handleHandoverAll}
        />
      </BottomSheet>

      {/* Student Script & Mistake Review Sheet */}
      <BottomSheet
        visible={Boolean(scriptModal)}
        title={scriptModal ? `${scriptModal.examName} (${Math.round(scriptModal.percentage)}%)` : 'Script'}
        onClose={() => setScriptModal(null)}
      >
        {scriptModal ? (
          <>
            <Note
              plain
              text={`Score: ${scriptModal.score}/${scriptModal.total} (${Math.round(scriptModal.percentage)}%). Reviewing student answers and mistakes.`}
            />
            {scriptModal.items.slice(0, 35).map((item, idx) => (
              <View
                key={`${item.question_id}-${idx}`}
                style={[styles.scriptCard, { borderColor: colors.rule, backgroundColor: colors.wash }]}
              >
                <View style={styles.scriptHead}>
                  <Text style={[styles.scriptIdx, { color: colors.muted }]}>
                    Q{idx + 1}{item.subject_name ? ` · ${item.subject_name}` : ''}
                  </Text>
                  <Tag label={item.is_correct ? 'Correct' : 'Missed'} inverted={item.is_correct} />
                </View>
                <InlineMathText text={item.question_text} style={[styles.scriptQ, { color: colors.ink }]} />
                <Text style={[styles.scriptAns, { color: colors.muted }]}>
                  {`Student chose: ${item.selected_option || 'Unanswered'} · Correct: ${item.correct_option}`}
                </Text>
                {item.explanation ? (
                  <InlineMathText
                    text={`Explanation: ${item.explanation}`}
                    style={[styles.scriptExp, { color: colors.ink }]}
                  />
                ) : null}
              </View>
            ))}
            <Gap size={10} />
            <SecondaryButton
              title={busy ? 'Resetting...' : 'Reset attempt (allow retake)'}
              icon="refresh"
              onPress={() => handleResetAttempt(scriptModal.attemptId)}
            />
          </>
        ) : null}
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  centerHead: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 18,
  },
  memberName: {
    fontFamily: fonts.bold,
    fontSize: 22,
    letterSpacing: -0.7,
    marginTop: 12,
    textAlign: 'center',
  },
  memberUser: {
    fontFamily: fonts.monoRegular,
    fontSize: 12.5,
    marginTop: 4,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  statBox: {
    flex: 1,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  statVal: {
    fontFamily: fonts.bold,
    fontSize: 19,
    letterSpacing: -0.5,
  },
  statLbl: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    marginTop: 3,
  },
  scriptCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    gap: 6,
    marginBottom: 9,
  },
  scriptHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scriptIdx: {
    fontFamily: fonts.monoMedium,
    fontSize: 11.5,
  },
  scriptQ: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 20,
  },
  scriptAns: {
    fontFamily: fonts.semibold,
    fontSize: 12.5,
  },
  scriptExp: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    lineHeight: 18,
  },
});
