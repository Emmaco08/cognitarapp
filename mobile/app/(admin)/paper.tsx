import { AdminRetry } from '../../src/components/admin/AdminRetry';
import React, { useMemo, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import {
  deleteExam,
  ExamItem,
  fetchExamDetail,
  fetchLiveSupport,
  fetchRoster,
  updateExam,
} from '../../src/api';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  AdminStatePill,
  AdminRippleOverlay,
  BottomSheet,
  Cell,
  Deck,
  Gap,
  GlassDetailSkeleton,
  Icon,
  Note,
  PaginationBar,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  SelectField,
  StatusBadge,
  Subtitle,
  SwitchRow,
  TextField,
  TopBar,
  usePagination,
} from '../../src/components/ui';
import { InlineMathText } from '../../src/components/exam/InlineMathText';
import { setNextNavIntent } from '../../src/motion/navigationIntent';
import { StaggerItem } from '../../src/motion/v11Motion';

type ConfirmSheetState =
  | null
  | {
      kind: 'start' | 'stop' | 'restore' | 'delete' | 'live_guard' | 'zero_questions';
      title: string;
      body: string;
      cta: string;
      icon: string;
    };

function escHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export default function AdminPaperOversightScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ examId?: string }>();
  const examId = Number(params.examId || 0);
  const { colors, isDark } = useTheme();
  const showToast = useUiStore((s) => s.showToast);

  const [busy, setBusy] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmSheetState>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [targetTeacher, setTargetTeacher] = useState('');
  const [keepAsCoTeacher, setKeepAsCoTeacher] = useState(true);
  const [collabOpen, setCollabOpen] = useState(false);
  const [collabTeacher, setCollabTeacher] = useState('');
  const [collabRole, setCollabRole] = useState('co_teacher');
  const [rulesOpen, setRulesOpen] = useState(false);
  const [durationVal, setDurationVal] = useState('60');
  const [calcVal, setCalcVal] = useState('none');
  const [shuffleQ, setShuffleQ] = useState(true);
  const [shuffleOpt, setShuffleOpt] = useState(true);
  const [resultsReleased, setResultsReleased] = useState(false);
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [deactivateNote, setDeactivateNote] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);

  const { data, isLoading, isError, isPaused, isFetching, refetch } = useQuery({
    queryKey: ['admin-exam-detail', examId],
    queryFn: () => fetchExamDetail(examId),
    enabled: examId > 0,
  });

  const liveQ = useQuery({
    queryKey: ['admin-live-exam', examId],
    queryFn: () => fetchLiveSupport(examId),
    enabled: examId > 0,
  });

  const rosterQ = useQuery({
    queryKey: ['admin-roster'],
    queryFn: () => fetchRoster(),
  });

  const exam = data?.exam;
  const questions = data?.questions ?? [];
  const pagedQuestions = usePagination(questions, 10, examId);
  const collaborators = data?.collaborators ?? [];
  const attemptsCount = data?.attempts?.length ?? exam?.attempt_count ?? 0;
  const liveSessions = liveQ.data?.sessions ?? [];
  const teachers = rosterQ.data?.teachers ?? [];

  const syncExamPatchToCaches = (patch: Partial<ExamItem>) => {
    queryClient.setQueryData(['admin-exam-detail', examId], (prev: any) =>
      prev?.exam ? { ...prev, exam: { ...prev.exam, ...patch } } : prev
    );
    queryClient.setQueryData(['admin-exams'], (prev: any) =>
      prev?.exams
        ? {
            ...prev,
            exams: prev.exams.map((ex: ExamItem) => (ex.id === examId ? { ...ex, ...patch } : ex)),
          }
        : prev
    );
    queryClient.invalidateQueries({ queryKey: ['admin-exams'] });
    queryClient.invalidateQueries({ queryKey: ['admin-control'] });
    queryClient.invalidateQueries({ queryKey: ['teacher-exams'] });
    queryClient.invalidateQueries({ queryKey: ['exam-detail', examId] });
  };

  const openStartStopConfirm = () => {
    if (!exam) return;
    if (exam.deactivated) {
      setConfirmState({
        kind: 'restore',
        title: 'Restore exam?',
        body: `"${exam.title}" will be restored from deactivated status so it can be managed or started again.`,
        cta: 'Restore exam',
        icon: 'refresh',
      });
      return;
    }
    if (exam.is_active) {
      if (!liveQ.data || liveQ.isError || liveQ.isPaused) {
        setConfirmState({
          kind: 'live_guard',
          title: 'Live status unavailable',
          body: 'Students may still be writing. Check Live support before stopping this exam.',
          cta: 'Stop exam anyway',
          icon: 'alert-triangle',
        });
        return;
      }
      if (liveSessions.length > 0) {
        setConfirmState({
          kind: 'live_guard',
          title: `${liveSessions.length} student${liveSessions.length === 1 ? '' : 's'} writing right now`,
          body: 'Students currently have active sittings in this exam. You can still stop entry for new students, or open Live support to manage active sittings first.',
          cta: 'Stop exam anyway',
          icon: 'alert-triangle',
        });
      } else {
        setConfirmState({
          kind: 'stop',
          title: 'Stop this exam?',
          body: `Students in ${exam.target_class || 'this class'} will no longer be able to start "${exam.title}".`,
          cta: 'Stop exam',
          icon: 'stop',
        });
      }
      return;
    }
    if (questions.length === 0 && !exam.is_jamb) {
      setConfirmState({
        kind: 'zero_questions',
        title: 'No questions added yet',
        body: 'This paper has 0 questions. Ask the assigned teacher to add questions before starting it for students.',
        cta: 'Got it',
        icon: 'alert-triangle',
      });
      return;
    }
    setConfirmState({
      kind: 'start',
      title: 'Start this exam?',
      body: `"${exam.title}" (${exam.duration_minutes} min, ${questions.length || exam.question_count} questions) will open immediately for ${exam.target_class || 'eligible students'}.`,
      cta: 'Start exam',
      icon: 'play',
    });
  };

  const handleConfirmAction = async () => {
    if (!exam || !confirmState) return;
    if (confirmState.kind === 'zero_questions') {
      setConfirmState(null);
      return;
    }
    setBusy(true);
    try {
      if (confirmState.kind === 'start') {
        await updateExam(exam.id, { is_active: true });
        syncExamPatchToCaches({ is_active: true, deactivated: false });
        showToast('Exam is now live');
      } else if (confirmState.kind === 'stop' || confirmState.kind === 'live_guard') {
        await updateExam(exam.id, { is_active: false });
        syncExamPatchToCaches({ is_active: false });
        showToast('Exam stopped');
      } else if (confirmState.kind === 'restore') {
        await updateExam(exam.id, { action: 'reactivate' });
        syncExamPatchToCaches({ deactivated: false, is_active: false });
        showToast('Exam restored');
      } else if (confirmState.kind === 'delete') {
        await deleteExam(exam.id);
        queryClient.invalidateQueries({ queryKey: ['admin-exams'] });
        queryClient.invalidateQueries({ queryKey: ['admin-control'] });
        showToast('Exam deleted');
        setConfirmState(null);
        setNextNavIntent('back');
        router.back();
        return;
      }
      setConfirmState(null);
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to update exam.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivate = async () => {
    if (!exam) return;
    setBusy(true);
    try {
      await updateExam(exam.id, {
        action: 'deactivate',
        deactivation_note: deactivateNote.trim() || 'Deactivated by administrator',
      });
      syncExamPatchToCaches({ is_active: false, deactivated: true, deactivation_note: deactivateNote.trim() });
      setDeactivateOpen(false);
      setDeactivateNote('');
      showToast('Exam deactivated');
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to deactivate exam.');
    } finally {
      setBusy(false);
    }
  };

  const handleTransfer = async () => {
    const teacherObj = teachers.find((t) => t.full_name === targetTeacher) ?? teachers[0];
    if (!exam || !teacherObj) return;
    setBusy(true);
    try {
      await updateExam(exam.id, {
        action: 'transfer_exam',
        to_teacher_local_id: teacherObj.id,
        keep_as_collaborator: keepAsCoTeacher,
      });
      syncExamPatchToCaches({ created_by_name: teacherObj.full_name, created_by_id: teacherObj.id });
      setTransferOpen(false);
      showToast(`Handed over to ${teacherObj.full_name}`);
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to transfer ownership.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddCollaborator = async () => {
    const teacherObj = teachers.find((t) => t.full_name === collabTeacher) ?? teachers[0];
    if (!exam || !teacherObj) return;
    setBusy(true);
    try {
      await updateExam(exam.id, {
        action: 'add_collaborator',
        teacher_local_id: teacherObj.id,
        access_role: collabRole,
      });
      setCollabOpen(false);
      showToast(`Added ${teacherObj.full_name}`);
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to add collaborator.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveCollaborator = async (teacherId: number, name: string) => {
    if (!exam) return;
    setBusy(true);
    try {
      await updateExam(exam.id, { action: 'remove_collaborator', teacher_local_id: teacherId });
      showToast(`Removed ${name}`);
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to remove collaborator.');
    } finally {
      setBusy(false);
    }
  };

  const openRules = () => {
    if (!exam) return;
    setDurationVal(String(exam.duration_minutes ?? 60));
    setCalcVal(exam.calculator_type || 'none');
    setShuffleQ(Boolean(exam.shuffle_questions));
    setShuffleOpt(Boolean(exam.shuffle_options));
    setResultsReleased(Boolean(exam.results_released));
    setRulesOpen(true);
  };

  const handleSaveRules = async () => {
    if (!exam) return;
    const mins = Math.max(5, Math.min(360, Number(durationVal) || 60));
    setBusy(true);
    try {
      await updateExam(exam.id, {
        duration_minutes: mins,
        calculator_type: calcVal,
        shuffle_questions: shuffleQ,
        shuffle_options: shuffleOpt,
        results_released: resultsReleased,
      });
      syncExamPatchToCaches({
        duration_minutes: mins,
        calculator_type: calcVal,
        shuffle_questions: shuffleQ,
        shuffle_options: shuffleOpt,
        results_released: resultsReleased,
      });
      setRulesOpen(false);
      showToast('Exam rules saved');
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to save exam rules.');
    } finally {
      setBusy(false);
    }
  };

  const handlePrintPaper = async () => {
    if (!exam) return;
    const html = `<!doctype html><html><head><meta charset="utf-8"/><style>
      body{font-family:-apple-system,Segoe UI,sans-serif;padding:28px;color:#111;line-height:1.5;}
      h1{margin:0 0 4px;font-size:22px;} .sub{color:#555;font-size:13px;margin-bottom:18px;}
      li{margin-bottom:12px;} .opts{color:#333;font-size:13px;margin-top:4px;}
    </style></head><body>
      <h1>${escHtml(exam.title)}</h1>
      <div class="sub">${escHtml(exam.target_class)} · ${exam.duration_minutes} min · ${questions.length} questions</div>
      <ol>${questions
        .map(
          (q) =>
            `<li><div>${escHtml(q.question_text)}</div><div class="opts">A. ${escHtml(q.option_a)} &nbsp; B. ${escHtml(q.option_b)} ${
              q.option_c ? `&nbsp; C. ${escHtml(q.option_c)}` : ''
            } ${q.option_d ? `&nbsp; D. ${escHtml(q.option_d)}` : ''}</div></li>`
        )
        .join('')}</ol>
    </body></html>`;
    try {
      if (Platform.OS === 'web') {
        await Print.printAsync({ html });
      } else {
        const { uri } = await Print.printToFileAsync({ html });
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: exam.title });
        } else {
          await Print.printAsync({ html });
        }
      }
    } catch {
      showToast('Could not print paper right now.');
    }
  };

  const handleExportJson = async () => {
    if (!exam) return;
    try {
      const payload = JSON.stringify({ exam, questions }, null, 2);
      await Share.share({ message: payload, title: `${exam.title}.json` });
    } catch {
      showToast('Could not export JSON.');
    }
  };

  const subtitleLine = useMemo(() => {
    if (!exam) return '';
    return [exam.target_class, exam.specialisation && exam.specialisation !== 'All' ? exam.specialisation : null, exam.created_by_name]
      .filter(Boolean)
      .join(' · ');
  }, [exam]);

  const statusText = exam?.deactivated ? 'Deactivated' : exam?.is_active ? 'Live' : 'Inactive';

  return (
    <ScreenFrame
      header={<TopBar title="Exam details" />}
      refreshing={isFetching && !isLoading}
      onRefresh={() => {
        refetch();
        liveQ.refetch();
      }}
      footer={
        exam && !isError && !isPaused ? (
          <PrimaryButton
            title={
              exam.deactivated
                ? 'Restore exam'
                : exam.is_active
                ? 'Stop exam'
                : 'Start exam'
            }
            icon={exam.deactivated ? 'refresh' : exam.is_active ? 'stop' : 'play'}
            loading={busy}
            onPress={openStartStopConfirm}
          />
        ) : undefined
      }
    >
      {isLoading && !exam ? (
        <GlassDetailSkeleton />
      ) : isError || isPaused || !exam ? (
        <AdminRetry title="Exam details unavailable" retry={refetch} busy={isFetching} />
      ) : (
        <>
          {/* Dark V11 .adBanner hero with AdminRippleOverlay */}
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
              <View style={styles.bannerTop}>
                <StatusBadge onDark pulse={Boolean(exam?.is_active && !exam?.deactivated)} label={statusText} />
                {exam?.results_released ? (
                  <AdminStatePill active={false} label="Results released" />
                ) : null}
              </View>
              <Text style={styles.bannerTitle}>{exam?.title || 'Exam paper'}</Text>
              <Text style={styles.bannerSub}>{subtitleLine || 'School assessment'}</Text>
              {exam?.deactivated && exam.deactivation_note ? (
                <Text style={styles.bannerNote}>Note: {exam.deactivation_note}</Text>
              ) : null}
            </View>
          </StaggerItem>

          {/* 3-col .adStats */}
          <StaggerItem family="admin" index={1}>
            <View style={styles.adStats}>
              {[
                { val: questions.length || exam?.question_count || 0, label: 'Questions' },
                { val: exam?.duration_minutes ?? 60, label: 'Minutes' },
                { val: attemptsCount, label: 'Completed' },
              ].map((st) => (
                <View key={st.label} style={[styles.statBox, { backgroundColor: colors.wash }]}>
                  <Text style={[styles.statVal, { color: colors.ink }]}>{st.val}</Text>
                  <Text style={[styles.statLbl, { color: colors.muted }]}>{st.label}</Text>
                </View>
              ))}
            </View>
          </StaggerItem>

          {/* 4-col .adActions (Preview, Test run, Print, JSON) */}
          <StaggerItem family="admin" index={2}>
            <View style={styles.actionRow}>
              {[
                { icon: 'eye', label: 'Preview', onPress: () => setPreviewOpen(true) },
                {
                  icon: 'play',
                  label: 'Live',
                  onPress: () => {
                    setNextNavIntent('push');
                    router.push('/(admin)/live' as any);
                  },
                },
                { icon: 'doc', label: 'Print', onPress: handlePrintPaper },
                { icon: 'copy', label: 'JSON', onPress: handleExportJson },
              ].map((a) => (
                <Pressable
                  key={a.label}
                  onPress={a.onPress}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.actionBtn,
                    { opacity: pressed ? 0.7 : 1 },
                  ]}
                >
                  <View style={[styles.actionTile, { backgroundColor: colors.wash }]}>
                    <Icon name={a.icon} size={19} color={colors.ink} />
                  </View>
                  <Text style={[styles.actionLabel, { color: colors.ink }]}>{a.label}</Text>
                </Pressable>
              ))}
            </View>
          </StaggerItem>

          {/* Teaching team */}
          <Subtitle title="Teaching team" />
          <StaggerItem family="admin" index={3}>
            <Deck>
              <Cell
                icon="user"
                title={exam?.created_by_name || 'Assigned teacher'}
                subtitle="Paper owner · tap to hand over"
                onPress={() => {
                  setTargetTeacher(teachers[0]?.full_name || '');
                  setTransferOpen(true);
                }}
              />
              {collaborators.map((c) => (
                <Cell
                  key={c.id}
                  icon="users"
                  title={c.full_name}
                  subtitle={`${c.role_level.replace('_', ' ')} · tap to remove`}
                  borderTop
                  right={<Icon name="x" size={16} color={colors.muted} />}
                  onPress={() => handleRemoveCollaborator(c.id, c.full_name)}
                />
              ))}
              <Cell
                icon="plus"
                title="Add co-teacher or editor"
                subtitle="Share access without changing ownership"
                borderTop
                onPress={() => {
                  setCollabTeacher(teachers[0]?.full_name || '');
                  setCollabOpen(true);
                }}
              />
            </Deck>
          </StaggerItem>

          {/* Management & performance */}
          <Subtitle title="Management" />
          <StaggerItem family="admin" index={4}>
            <Deck>
              <Cell
                icon="activity"
                title="Live support"
                subtitle={
                  liveQ.isError || liveQ.isPaused
                    ? 'Live status unavailable'
                    : !liveQ.data
                    ? 'Checking live sittings...'
                    : liveSessions.length > 0
                    ? `${liveSessions.length} active sitting${liveSessions.length === 1 ? '' : 's'} right now`
                    : 'Monitor sittings, pause, or add time'
                }
                onPress={() => {
                  setNextNavIntent('push');
                  router.push('/(admin)/live' as any);
                }}
              />
              <Cell
                icon="trophy"
                title="Results & releases"
                subtitle={exam?.results_released ? 'Scores visible to students' : 'Scores withheld until released'}
                borderTop
                onPress={() => {
                  setNextNavIntent('push');
                  router.push('/(admin)/reports' as any);
                }}
              />
              <Cell
                icon="sliders"
                title="Exam rules"
                subtitle={`${exam?.duration_minutes ?? 60} min · Calculator: ${exam?.calculator_type || 'none'}`}
                borderTop
                onPress={openRules}
              />
              {!exam?.deactivated ? (
                <Cell
                  icon="pause"
                  title="Deactivate exam"
                  subtitle="Archive with an audit note"
                  borderTop
                  onPress={() => setDeactivateOpen(true)}
                />
              ) : (
                <Cell
                  icon="refresh"
                  title="Restore exam"
                  subtitle="Return from deactivated archive"
                  borderTop
                  onPress={openStartStopConfirm}
                />
              )}
              <Cell
                icon="trash"
                title="Delete exam"
                subtitle="Permanently remove this paper"
                borderTop
                onPress={() =>
                  setConfirmState({
                    kind: 'delete',
                    title: 'Delete this exam?',
                    body: `This permanently deletes "${exam?.title}" and its questions. Exams with attempts cannot be deleted.`,
                    cta: 'Delete permanently',
                    icon: 'trash',
                  })
                }
              />
            </Deck>
          </StaggerItem>

          {/* Question preview with full 2D LaTeX/KaTeX rendering */}
          <Subtitle
            title={`Questions (${questions.length})`}
            actionLabel={questions.length > 0 ? 'Full view' : undefined}
            onAction={() => setPreviewOpen(true)}
          />
          {questions.length === 0 ? (
            <Note text="No questions in this paper yet. Regular and JAMB questions are authored by teachers." />
          ) : (
            <>
              {pagedQuestions.items.map((q, idx) => {
                const displayNum = pagedQuestions.startIndex + idx;
                return (
                  <StaggerItem
                    key={q.id}
                    family="scroll"
                    index={idx}
                    triggerKey={pagedQuestions.page}
                  >
                    <View
                      style={[
                        styles.qPreviewRow,
                        idx > 0 ? { borderTopWidth: 1, borderTopColor: colors.rule } : null,
                      ]}
                    >
                      <Text style={[styles.qNum, { color: colors.muted }]}>{displayNum}</Text>
                      <View style={{ flex: 1, gap: 4 }}>
                        <InlineMathText
                          text={q.question_text}
                          style={[styles.qText, { color: colors.ink }]}
                        />
                        <Text style={[styles.qMeta, { color: colors.muted }]}>
                          {`Key: ${q.correct_option || 'A'}${q.difficulty ? ` · ${q.difficulty}` : ''}${
                            q.section_name ? ` · ${q.section_name}` : ''
                          }`}
                        </Text>
                      </View>
                    </View>
                  </StaggerItem>
                );
              })}
              <PaginationBar
                page={pagedQuestions.page}
                totalPages={pagedQuestions.totalPages}
                totalItems={pagedQuestions.totalItems}
                startIndex={pagedQuestions.startIndex}
                endIndex={pagedQuestions.endIndex}
                itemLabel="questions"
                onPageChange={pagedQuestions.setPage}
              />
            </>
          )}
          <Gap size={20} />
        </>
      )}

      {/* V11 adConfirm confirmation pop-card */}
      <BottomSheet
        visible={Boolean(confirmState)}
        title={confirmState?.title || 'Confirm'}
        medallionIcon={confirmState?.icon || 'check'}
        adminSeal
        onClose={() => setConfirmState(null)}
      >
        <Note plain text={confirmState?.body || ''} />
        <Gap size={12} />
        {confirmState?.kind === 'live_guard' ? (
          <>
            <PrimaryButton
              title="Open live support"
              icon="activity"
              onPress={() => {
                setConfirmState(null);
                setNextNavIntent('push');
                router.push('/(admin)/live' as any);
              }}
            />
            <Gap size={10} />
            <SecondaryButton
              title={busy ? 'Stopping...' : confirmState.cta}
              icon="stop"
              onPress={handleConfirmAction}
            />
          </>
        ) : (
          <PrimaryButton
            title={busy ? 'Working...' : confirmState?.cta || 'Confirm'}
            icon={confirmState?.icon || 'check'}
            loading={busy}
            onPress={handleConfirmAction}
          />
        )}
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setConfirmState(null)} />
      </BottomSheet>

      {/* Handover Sheet */}
      <BottomSheet
        visible={transferOpen}
        title="Hand over exam"
        medallionIcon="arrow-right"
        adminSeal
        onClose={() => setTransferOpen(false)}
      >
        {teachers.length > 0 ? (
          <>
            <SelectField
              label="New owner"
              value={targetTeacher || teachers[0].full_name}
              options={teachers.map((t) => t.full_name)}
              onChange={setTargetTeacher}
            />
            <SwitchRow
              title="Keep current owner as co-teacher"
              subtitle="Retains editing and invigilation access"
              value={keepAsCoTeacher}
              onValueChange={setKeepAsCoTeacher}
            />
            <Gap size={14} />
            <PrimaryButton
              title={busy ? 'Transferring...' : 'Confirm handover'}
              icon="check"
              loading={busy}
              onPress={handleTransfer}
            />
          </>
        ) : (
          <Note text="No teachers found in the school directory." />
        )}
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setTransferOpen(false)} />
      </BottomSheet>

      {/* Add Collaborator Sheet */}
      <BottomSheet
        visible={collabOpen}
        title="Add collaborator"
        medallionIcon="users"
        adminSeal
        onClose={() => setCollabOpen(false)}
      >
        {teachers.length > 0 ? (
          <>
            <SelectField
              label="Teacher"
              value={collabTeacher || teachers[0].full_name}
              options={teachers.map((t) => t.full_name)}
              onChange={setCollabTeacher}
            />
            <SelectField
              label="Role"
              value={collabRole}
              options={['co_teacher', 'editor', 'viewer']}
              onChange={setCollabRole}
            />
            <Gap size={14} />
            <PrimaryButton
              title={busy ? 'Adding...' : 'Grant access'}
              icon="check"
              loading={busy}
              onPress={handleAddCollaborator}
            />
          </>
        ) : (
          <Note text="No teachers found in the school directory." />
        )}
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setCollabOpen(false)} />
      </BottomSheet>

      {/* Exam Rules Sheet */}
      <BottomSheet
        visible={rulesOpen}
        title="Exam rules"
        medallionIcon="sliders"
        adminSeal
        onClose={() => setRulesOpen(false)}
      >
        <TextField
          label="Duration (minutes)"
          value={durationVal}
          onChangeText={setDurationVal}
          keyboardType="numeric"
        />
        <SelectField
          label="Calculator"
          value={calcVal}
          options={['none', 'basic', 'scientific']}
          onChange={setCalcVal}
        />
        <SwitchRow title="Shuffle questions" value={shuffleQ} onValueChange={setShuffleQ} />
        <SwitchRow title="Shuffle options" value={shuffleOpt} onValueChange={setShuffleOpt} />
        <SwitchRow
          title="Results released"
          subtitle="Students can view graded results"
          value={resultsReleased}
          onValueChange={setResultsReleased}
        />
        <Gap size={14} />
        <PrimaryButton
          title={busy ? 'Saving...' : 'Save rules'}
          icon="check"
          loading={busy}
          onPress={handleSaveRules}
        />
      </BottomSheet>

      {/* Deactivate with audit note Sheet */}
      <BottomSheet
        visible={deactivateOpen}
        title="Deactivate exam?"
        medallionIcon="pause"
        adminSeal
        onClose={() => setDeactivateOpen(false)}
      >
        <Note plain text="Deactivating stops the exam and moves it out of the active roster while keeping all attempt history." />
        <TextField
          label="Audit note (optional)"
          value={deactivateNote}
          onChangeText={setDeactivateNote}
          placeholder="e.g. Term concluded"
        />
        <Gap size={14} />
        <PrimaryButton
          title={busy ? 'Deactivating...' : 'Deactivate exam'}
          icon="pause"
          loading={busy}
          onPress={handleDeactivate}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setDeactivateOpen(false)} />
      </BottomSheet>

      {/* Full Question Preview Sheet with full 2D Math */}
      <BottomSheet
        visible={previewOpen}
        title={`Paper preview (${questions.length})`}
        onClose={() => setPreviewOpen(false)}
      >
        {questions.slice(0, 40).map((q, idx) => (
          <View
            key={q.id}
            style={[
              styles.fullQCard,
              { borderColor: colors.rule, backgroundColor: colors.wash },
            ]}
          >
            <Text style={[styles.qMeta, { color: colors.muted }]}>
              Question {idx + 1} · Answer {q.correct_option || 'A'}
            </Text>
            <InlineMathText text={q.question_text} style={[styles.qText, { color: colors.ink }]} />
            {(['A', 'B', 'C', 'D'] as const).map((ltr, oi) => {
              const val = [q.option_a, q.option_b, q.option_c, q.option_d][oi];
              if (!val) return null;
              const isAns = (q.correct_option || 'A').toUpperCase() === ltr;
              return (
                <View key={ltr} style={styles.optLine}>
                  <Text
                    style={[
                      styles.optLtr,
                      { color: isAns ? colors.ink : colors.muted, fontFamily: isAns ? fonts.bold : fonts.monoRegular },
                    ]}
                  >
                    {ltr}.
                  </Text>
                  <View style={{ flex: 1 }}>
                    <InlineMathText
                      text={val}
                      style={[
                        styles.optTxt,
                        { color: isAns ? colors.ink : colors.muted, fontFamily: isAns ? fonts.semibold : fonts.medium },
                      ]}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        ))}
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
    minHeight: 146,
    justifyContent: 'center',
  },
  bannerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bannerTitle: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 24,
    lineHeight: 29,
    letterSpacing: -0.9,
    marginTop: 12,
  },
  bannerSub: {
    color: 'rgba(255,255,255,0.7)',
    fontFamily: fonts.medium,
    fontSize: 13.5,
    marginTop: 5,
  },
  bannerNote: {
    color: 'rgba(255,255,255,0.82)',
    fontFamily: fonts.medium,
    fontSize: 12.5,
    marginTop: 8,
  },
  adStats: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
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
    fontSize: 21,
    letterSpacing: -0.7,
    fontVariant: ['tabular-nums'],
  },
  statLbl: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    marginTop: 3,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
    marginBottom: 4,
  },
  actionBtn: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  actionTile: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    fontFamily: fonts.semibold,
    fontSize: 11.5,
  },
  qPreviewRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 14,
  },
  qNum: {
    fontFamily: fonts.monoMedium,
    fontSize: 12.5,
    minWidth: 22,
    marginTop: 2,
  },
  qText: {
    fontFamily: fonts.semibold,
    fontSize: 14.5,
    lineHeight: 21,
  },
  qMeta: {
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  fullQCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 13,
    gap: 6,
    marginBottom: 10,
  },
  optLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    paddingLeft: 4,
  },
  optLtr: {
    fontSize: 12.5,
    lineHeight: 19,
  },
  optTxt: {
    fontSize: 13.5,
    lineHeight: 19,
  },
});
