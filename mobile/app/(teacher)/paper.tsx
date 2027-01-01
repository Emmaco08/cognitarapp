import { PaperLoadState } from '../../src/components/staff/PaperLoadState';
import React, { useMemo, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { escapeHtml, printHtmlDocument } from '../../src/utils/webPrint';
import {
  deleteExam,
  deleteExamQuestion,
  duplicateExamAsDraft,
  fetchExamDetail,
  updateExam,
} from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import { canReleaseResults } from '../../src/utils/rbac';
import {
  BottomSheet,
  Cell,
  CircleButton,
  Gap,
  Icon,
  Note,
  PaginationBar,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  StatRow,
  Subtitle,
  TopBar,
  TourTarget,
  usePagination,
} from '../../src/components/ui';
import { InlineMathText } from '../../src/components/exam/InlineMathText';
import { setNextNavIntent } from '../../src/motion/navigationIntent';
import { StaggerItem } from '../../src/motion/v11Motion';

export default function TeacherPaperDeskScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ examId?: string; tourSample?: string }>();
  const isTourSample = params.tourSample === '1';
  const examId = Number(params.examId || 0);
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const showToast = useUiStore((s) => s.showToast);

  const [toggling, setToggling] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [confirmStartOpen, setConfirmStartOpen] = useState(false);
  const [confirmStopOpen, setConfirmStopOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [removeId, setRemoveId] = useState<number | null>(null);
  const [actionsOpen, setActionsOpen] = useState(false);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['exam-detail', examId],
    queryFn: () => fetchExamDetail(examId),
    enabled: !isTourSample && examId > 0,
  });

  const exam = isTourSample
    ? {
        id: -1,
        title: 'Cell biology',
        subject: 'Biology',
        target_class: 'Demo Class',
        specialisation: 'General',
        duration_minutes: 15,
        question_count: 1,
        is_active: false,
        results_released: false,
        show_result_immediately: false,
      }
    : data?.exam;

  const questions = isTourSample
    ? [
        {
          id: -1,
          question_text: 'Which structure controls what enters and leaves a cell?',
          option_a: 'Cell wall',
          option_b: 'Cell membrane',
          option_c: 'Nucleus',
          option_d: 'Cytoplasm',
          correct_option: 'B',
          difficulty: 'medium' as const,
        },
      ]
    : data?.questions ?? [];

  const sections = isTourSample ? [] : data?.sections ?? [];
  const groups = isTourSample ? [] : data?.groups ?? [];
  const isLive = Boolean(exam?.is_active);
  const allowRelease = canReleaseResults(user, school);

  const groupNameMap = useMemo(() => {
    const map = new Map<number, string>();
    groups.forEach((g) => map.set(g.id, g.group_name));
    return map;
  }, [groups]);

  const sectionBuckets = useMemo(() => {
    if (sections.length === 0) {
      return [
        {
          id: 0,
          title: `${exam?.subject || 'Paper'} Questions`,
          active: true,
          randomize: Boolean(exam?.shuffle_questions),
          questions_to_show: 0,
          items: questions,
        },
      ];
    }
    const sectionIds = new Set(sections.map((s) => s.id));
    const buckets = sections.map((sec) => ({
      id: sec.id,
      title: sec.title,
      active: sec.active !== false,
      randomize: Boolean(sec.randomize),
      questions_to_show: sec.questions_to_show ?? 0,
      items: questions.filter((q) => q.section_id === sec.id),
    }));
    const unassigned = questions.filter((q) => !q.section_id || !sectionIds.has(q.section_id));
    if (unassigned.length > 0) {
      buckets.push({
        id: 0,
        title: 'General questions',
        active: true,
        randomize: Boolean(exam?.shuffle_questions),
        questions_to_show: 0,
        items: unassigned,
      });
    }
    return buckets;
  }, [sections, questions, exam?.subject, exam?.shuffle_questions]);

  const flatSectionQuestions = useMemo(() => {
    const list: Array<{ bucketKey: string; question: (typeof questions)[number]; globalIndex: number }> = [];
    let idx = 0;
    sectionBuckets.forEach((b) => {
      const key = `${b.id}-${b.title}`;
      b.items.forEach((q) => {
        list.push({ bucketKey: key, question: q, globalIndex: idx++ });
      });
    });
    return list;
  }, [sectionBuckets]);

  const pagedQuestions = usePagination(flatSectionQuestions, 10, examId);

  const visibleSectionBuckets = useMemo(() => {
    const pageByBucket = new Map<string, Array<{ question: (typeof questions)[number]; globalIndex: number }>>();
    pagedQuestions.items.forEach((entry) => {
      const arr = pageByBucket.get(entry.bucketKey) ?? [];
      arr.push({ question: entry.question, globalIndex: entry.globalIndex });
      pageByBucket.set(entry.bucketKey, arr);
    });
    return sectionBuckets
      .map((b) => {
        const key = `${b.id}-${b.title}`;
        return {
          ...b,
          key,
          pagedItems: pageByBucket.get(key) ?? [],
        };
      })
      .filter((b) => b.pagedItems.length > 0 || (b.items.length === 0 && pagedQuestions.page === 1));
  }, [sectionBuckets, pagedQuestions.items, pagedQuestions.page]);

  const activeSectionsCount = sections.length
    ? sections.filter((s) => s.active !== false).length
    : 1;

  const handleToggleActive = async () => {
    if (isTourSample || !exam) return;
    setToggling(true);
    const nextActive = !isLive;
    try {
      await updateExam(exam.id, { is_active: nextActive });
      // Instant UI update in both detail & list caches
      queryClient.setQueryData(['exam-detail', exam.id], (prev: any) =>
        prev?.exam ? { ...prev, exam: { ...prev.exam, is_active: nextActive } } : prev
      );
      queryClient.setQueryData(['teacher-exams'], (prev: any) =>
        prev?.exams
          ? {
              ...prev,
              exams: prev.exams.map((e: any) => (e.id === exam.id ? { ...e, is_active: nextActive } : e)),
            }
          : prev
      );
      setConfirmStartOpen(false);
      setConfirmStopOpen(false);
      showToast(nextActive ? 'Exam is now live for students' : 'Exam stopped');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['exam-detail', exam.id] }),
        queryClient.invalidateQueries({ queryKey: ['teacher-exams'] }),
      ]);
    } catch (err: any) {
      showToast(err?.message || 'Unable to update exam status.');
    } finally {
      setToggling(false);
    }
  };

  const handleToggleRelease = async () => {
    if (isTourSample || !exam || !allowRelease) return;
    setBusyAction(true);
    const nextReleased = !exam.results_released;
    try {
      await updateExam(exam.id, { results_released: nextReleased });
      queryClient.setQueryData(['exam-detail', exam.id], (prev: any) =>
        prev?.exam ? { ...prev, exam: { ...prev.exam, results_released: nextReleased } } : prev
      );
      setActionsOpen(false);
      showToast(nextReleased ? 'Results released to students' : 'Results hidden from students');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['exam-detail', exam.id] }),
        queryClient.invalidateQueries({ queryKey: ['teacher-exams'] }),
      ]);
    } catch (err: any) {
      showToast(err?.message || 'Unable to update result release.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDuplicate = async () => {
    if (isTourSample || !exam) return;
    setBusyAction(true);
    try {
      const created = await duplicateExamAsDraft(exam.id, user?.role);
      setActionsOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['teacher-exams'] });
      showToast('Draft copy created');
      if (created.exam?.id) {
        router.replace({ pathname: '/(teacher)/paper', params: { examId: String(created.exam.id) } } as any);
      }
    } catch (err: any) {
      showToast(err?.message || 'Unable to duplicate paper.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleExportJson = async () => {
    if (!exam) return;
    setActionsOpen(false);
    try {
      const payload = JSON.stringify(
        {
          exam: {
            title: exam.title,
            subject: exam.subject,
            target_class: exam.target_class,
            duration_minutes: exam.duration_minutes,
          },
          questions,
        },
        null,
        2
      );
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const blob = new Blob([payload], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${exam.title.replace(/[^a-z0-9]+/gi, '_').toLowerCase() || 'paper'}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('JSON exported');
      } else {
        await Share.share({ message: payload, title: `${exam.title} JSON` });
      }
    } catch {
      showToast('Unable to export JSON.');
    }
  };

  const handlePrintPdf = async () => {
    if (!exam) return;
    setActionsOpen(false);
    try {
      const itemsHtml = questions
        .map(
          (q, idx) =>
            `<div style="margin-bottom:16px;"><strong>${idx + 1}.</strong> ${escapeHtml(q.question_text)}<br/><span style="color:#444;">A. ${escapeHtml(q.option_a)} &nbsp; B. ${escapeHtml(q.option_b)} &nbsp; C. ${escapeHtml(q.option_c)} &nbsp; D. ${escapeHtml(q.option_d)}</span><br/><em>Answer: ${escapeHtml(q.correct_option || 'A')}</em></div>`
        )
        .join('');
      const html = `<html><body style="font-family:sans-serif;padding:24px;"><h2>${escapeHtml(exam.title)}</h2><p>${escapeHtml(exam.target_class)} · ${Number(exam.duration_minutes) || 0} min · ${questions.length} questions</p><hr/>${itemsHtml}</body></html>`;
      await printHtmlDocument(html, { dialogTitle: exam.title });
      if (Platform.OS === 'web') showToast('Print sheet prepared');
    } catch {
      showToast('Unable to print paper.');
    }
  };

  const handleDeletePaper = async () => {
    if (isTourSample || !exam || isLive) return;
    setBusyAction(true);
    try {
      await deleteExam(exam.id);
      queryClient.setQueryData(['teacher-exams'], (prev: any) =>
        prev?.exams ? { ...prev, exams: prev.exams.filter((e: any) => e.id !== exam.id) } : prev
      );
      setConfirmDeleteOpen(false);
      showToast(`${exam.title} deleted`);
      await queryClient.invalidateQueries({ queryKey: ['teacher-exams'] });
      router.back();
    } catch (err: any) {
      showToast(err?.message || 'Unable to delete paper.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteQuestion = async (questionId: number) => {
    if (isTourSample || !exam || isLive || busyAction) return;
    setBusyAction(true);
    try {
      await deleteExamQuestion(exam.id, questionId, user?.role);
      queryClient.setQueryData(['exam-detail', exam.id], (prev: any) =>
        prev?.questions
          ? { ...prev, questions: prev.questions.filter((q: any) => q.id !== questionId) }
          : prev
      );
      showToast('Question removed');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['exam-detail', exam.id] }),
        queryClient.invalidateQueries({ queryKey: ['teacher-exams'] }),
      ]);
    } catch (err: any) {
      showToast(err?.message || 'Unable to remove question.');
    } finally {
      setBusyAction(false);
      setRemoveId(null);
    }
  };

  const pushTo = (dest: any) => {
    setNextNavIntent('push');
    router.push(dest);
  };

  const removal = removeId == null ? undefined : questions.find((q) => Number(q.id) === removeId);

  if (!data && !isTourSample) {
    return <PaperLoadState title="Paper details" loading={isLoading} retry={examId > 0 ? () => void refetch() : undefined} />;
  }

  return (
    <ScreenFrame
      header={
        <TopBar
          title="Paper details"
          right={
            <TourTarget id="teacher.paper.actions"><CircleButton
              icon="more"
              size={38}
              iconSize={18}
              accessibilityLabel="Paper actions"
              onPress={() => setActionsOpen(true)}
            /></TourTarget>
          }
        />
      }
      refreshing={isFetching && !isLoading}
      onRefresh={() => !isTourSample && refetch()}
      footer={
        <TourTarget id="teacher.paper.foot" style={styles.footWrap}>
          <View style={styles.footRow}>
            {isLive ? (
              <SecondaryButton
                title="Stop exam"
                icon="stop"
                onPress={() => setConfirmStopOpen(true)}
                style={styles.footBtn}
              />
            ) : (
              <>
                <SecondaryButton
                  title="Question"
                  icon="plus"
                  onPress={() =>
                    !isTourSample &&
                    pushTo({ pathname: '/(teacher)/compose', params: { examId: String(examId) } })
                  }
                  style={styles.footBtn}
                />
                <PrimaryButton
                  title="Start exam"
                  icon="play"
                  loading={toggling}
                  onPress={() => {
                    if (questions.length === 0) {
                      showToast('Include questions in an active section first.');
                      return;
                    }
                    setConfirmStartOpen(true);
                  }}
                  style={styles.footBtn}
                />
              </>
            )}
          </View>
        </TourTarget>
      }
    >
        <>
          {/* Dark .paperCover matching faculty.css line 61 & builder.js line 64 */}
          <View style={styles.paperCover}>
            <Text style={styles.coverOverline}>
              {`${isLive ? 'LIVE' : 'DRAFT'} · ${(exam?.target_class || 'CLASS').toUpperCase()} · ${(
                exam?.specialisation && exam.specialisation !== 'All' ? exam.specialisation : 'GENERAL'
              ).toUpperCase()}`}
            </Text>
            <Text style={styles.coverTitle}>{exam?.title || 'Exam paper'}</Text>
            <Text style={styles.coverMeta}>
              {`${questions.length} question${questions.length === 1 ? '' : 's'} · ${exam?.duration_minutes ?? 30} min`}
            </Text>
          </View>

          {/* Primary pair: Structure & Preview */}
          <View style={styles.pair}>
            <SecondaryButton
              title="Structure"
              icon="layers"
              onPress={() =>
                !isTourSample &&
                pushTo({ pathname: '/(teacher)/organise', params: { examId: String(examId) } })
              }
              style={styles.pairBtn}
            />
            <SecondaryButton
              title="Preview"
              icon="eye"
              onPress={() =>
                !isTourSample &&
                pushTo({ pathname: '/(teacher)/preview', params: { examId: String(examId) } })
              }
              style={styles.pairBtn}
            />
          </View>

          {isLive ? (
            <>
              <Gap size={12} />
              <Cell
                icon="activity"
                title="Live support"
                subtitle="Manage active sittings"
                onPress={() => pushTo({ pathname: '/(teacher)/live', params: { examId: String(examId) } })}
              />
            </>
          ) : (
            <>
              <Subtitle title="Question tools" style={styles.sectionHead} />
              <TourTarget id="teacher.paper.tools">
                <View style={styles.quickTools}>
                  {[
                    {
                      icon: 'book',
                      label: 'Bank',
                      onPress: () =>
                        !isTourSample &&
                        pushTo({ pathname: '/(teacher)/bank', params: { examId: String(examId) } }),
                    },
                    {
                      icon: 'activity',
                      label: 'Copilot',
                      onPress: () => {
                        if (isTourSample) return;
                        setNextNavIntent('tab');
                        router.push({ pathname: '/(teacher)/(tabs)/copilot', params: { examId: String(examId) } });
                      },
                    },
                    {
                      icon: 'upload',
                      label: 'Import',
                      onPress: () =>
                        !isTourSample &&
                        pushTo({ pathname: '/(teacher)/import', params: { examId: String(examId) } }),
                    },
                    {
                      icon: 'sliders',
                      label: 'Settings',
                      onPress: () =>
                        !isTourSample &&
                        pushTo({ pathname: '/(teacher)/create', params: { examId: String(examId) } }),
                    },
                  ].map((t) => (
                    <Pressable
                      key={t.label}
                      onPress={t.onPress}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.quickToolBtn,
                        { backgroundColor: colors.wash, opacity: pressed ? 0.72 : 1 },
                      ]}
                    >
                      <Icon name={t.icon} size={20} color={colors.ink} />
                      <Text style={[styles.quickToolLabel, { color: colors.ink }]} numberOfLines={1}>
                        {t.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </TourTarget>
            </>
          )}

          {visibleSectionBuckets.map((bucket) => (
            <View key={bucket.key}>
              <Subtitle
                title={bucket.title}
                actionLabel={isLive ? undefined : '+ Add'}
                onAction={
                  isLive
                    ? undefined
                    : () =>
                        !isTourSample &&
                        pushTo({
                          pathname: '/(teacher)/compose',
                          params: {
                            examId: String(examId),
                            ...(bucket.id > 0 ? { sectionId: String(bucket.id) } : {}),
                          },
                        })
                }
                style={styles.sectionHead}
              />
              <Text style={[styles.explainer, { color: colors.muted }]}>
                {isLive
                  ? 'Live paper · Stop the exam before making changes'
                  : !bucket.active
                  ? 'Hidden from students'
                  : `${bucket.questions_to_show ? `Show up to ${bucket.questions_to_show}` : 'Show all'} · ${
                      bucket.randomize ? 'Shuffled' : 'In order'
                    }`}
              </Text>

              {bucket.items.length === 0 ? (
                <Pressable
                  onPress={() =>
                    !isLive &&
                    !isTourSample &&
                    pushTo({
                      pathname: '/(teacher)/compose',
                      params: {
                        examId: String(examId),
                        ...(bucket.id > 0 ? { sectionId: String(bucket.id) } : {}),
                      },
                    })
                  }
                  accessibilityRole="button"
                  style={[styles.emptyPart, { borderColor: colors.muted }]}
                >
                  <Text style={[styles.emptyPartText, { color: colors.ink }]}>Add your first question</Text>
                  <Icon name="plus" size={18} color={colors.ink} />
                </Pressable>
              ) : (
                bucket.pagedItems.map(({ question: q, globalIndex }, localIdx) => {
                  const grpName = q.group_id ? groupNameMap.get(q.group_id) : undefined;
                  const diffLabel = q.difficulty
                    ? q.difficulty.charAt(0).toUpperCase() + q.difficulty.slice(1)
                    : '';
                  return (
                    <StaggerItem
                      key={q.id}
                      family="teacher"
                      index={Math.min(localIdx, 10)}
                      triggerKey={pagedQuestions.page}
                    >
                      <Pressable
                        onPress={() =>
                          !isLive &&
                          !isTourSample &&
                          pushTo({
                            pathname: '/(teacher)/compose',
                            params: { examId: String(examId), questionId: String(q.id) },
                          })
                        }
                        accessibilityRole="button"
                        style={({ pressed }) => [
                          styles.questionItem,
                          { borderBottomColor: colors.rule, opacity: pressed ? 0.72 : 1 },
                        ]}
                      >
                        <Text style={[styles.qno, { color: colors.muted }]}>
                          {String(globalIndex + 1).padStart(2, '0')}
                        </Text>
                        <View style={styles.grow}>
                          <InlineMathText
                            text={q.question_text}
                            style={[styles.qText, { color: colors.ink }]}
                          />
                          <Text style={[styles.qMeta, { color: colors.muted }]}>
                            {[
                              `Key ${q.correct_option || 'A'}`,
                              diffLabel,
                              q.mandatory ? 'Required' : '',
                              grpName || '',
                              q.image_url ? 'Image' : '',
                              q.passage_text ? 'Passage' : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </Text>
                        </View>
                        {!isLive && !isTourSample ? (
                          <CircleButton
                            icon="trash"
                            size={32}
                            iconSize={15}
                            transparent
                            accessibilityLabel="Delete question"
                            onPress={() => setRemoveId(Number(q.id))}
                          />
                        ) : (
                          <Icon name="chevron-right" size={16} color={colors.muted} />
                        )}
                      </Pressable>
                    </StaggerItem>
                  );
                })
              )}
            </View>
          ))}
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

      {/* V11 Paper Actions Sheet */}
      <BottomSheet
        visible={actionsOpen}
        title="Paper actions"
        onClose={() => setActionsOpen(false)}
      >
        <Cell
          icon="copy"
          title="Duplicate as draft"
          subtitle="Clone questions and settings into a new draft"
          onPress={handleDuplicate}
        />
        <Cell
          icon="download"
          title="Export questions"
          subtitle="JSON"
          borderTop
          onPress={handleExportJson}
        />
        <Cell
          icon="print"
          title="Print answer key"
          subtitle="PDF sheet"
          borderTop
          onPress={handlePrintPdf}
        />
        <Cell
          icon="eye"
          title="Preview answer key"
          borderTop
          onPress={() => {
            setActionsOpen(false);
            if (!isTourSample) {
              pushTo({ pathname: '/(teacher)/preview', params: { examId: String(examId) } });
            }
          }}
        />
        {allowRelease ? (
          <Cell
            icon={exam?.results_released ? 'eye-off' : 'trophy'}
            title={exam?.results_released ? 'Hide released results' : 'Release results'}
            subtitle={exam?.results_released ? 'Currently visible to students' : 'Publish student scores'}
            borderTop
            onPress={handleToggleRelease}
          />
        ) : null}
        <Cell
          icon="chart"
          title="Exam analytics"
          borderTop
          onPress={() => {
            setActionsOpen(false);
            pushTo('/(teacher)/analytics');
          }}
        />
        <Cell
          icon="sliders"
          title="Exam settings"
          borderTop
          onPress={() => {
            setActionsOpen(false);
            if (!isTourSample) {
              pushTo({ pathname: '/(teacher)/create', params: { examId: String(examId) } });
            }
          }}
        />
        {!isLive ? (
          <Cell
            icon="trash"
            title="Delete paper"
            subtitle="Permanently remove this paper and its questions"
            borderTop
            onPress={() => {
              setActionsOpen(false);
              setConfirmDeleteOpen(true);
            }}
          />
        ) : null}
      </BottomSheet>

      {/* Start Exam Sheet matching builder.js line 135 */}
      <BottomSheet
        visible={confirmStartOpen}
        title="Start this exam?"
        onClose={() => setConfirmStartOpen(false)}
      >
        <Text style={[styles.sheetExamName, { color: colors.ink }]}>
          {exam?.title || 'Exam paper'}
        </Text>
        <Text style={[styles.sheetExamSub, { color: colors.muted }]}>
          {`${exam?.target_class || 'Class'} · ${
            exam?.specialisation && exam.specialisation !== 'All' ? exam.specialisation : 'General'
          }`}
        </Text>
        <StatRow
          items={[
            { value: questions.length, label: 'Questions' },
            { value: exam?.duration_minutes ?? 30, label: 'Minutes' },
            { value: activeSectionsCount, label: 'Sections' },
          ]}
        />
        <Note text="Students in this class will see the paper immediately. Stop the exam before making changes." />
        <PrimaryButton
          title={toggling ? 'Starting...' : 'Start exam'}
          icon="play"
          loading={toggling}
          onPress={handleToggleActive}
        />
      </BottomSheet>

      {/* Stop Exam Sheet */}
      <BottomSheet
        visible={confirmStopOpen}
        title="Stop this exam?"
        medallionIcon="stop"
        onClose={() => setConfirmStopOpen(false)}
      >
        <Note
          plain
          text="New students will no longer be able to start this exam. You can edit questions once stopped."
        />
        <PrimaryButton
          title={toggling ? 'Stopping...' : 'Stop exam'}
          icon="stop"
          loading={toggling}
          onPress={handleToggleActive}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setConfirmStopOpen(false)} />
      </BottomSheet>

      <BottomSheet
        visible={Boolean(removal) && !isLive}
        title="Remove question?"
        dismissible={!busyAction}
        onClose={() => setRemoveId(null)}
      >
        <Note title={exam?.title} text={removal?.question_text} />
        <PrimaryButton
          title="Remove question"
          icon="trash"
          loading={busyAction}
          onPress={() => { if (removal && removeId !== null) void handleDeleteQuestion(removeId); }}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" disabled={busyAction} onPress={() => setRemoveId(null)} />
      </BottomSheet>

      {/* Delete Paper Confirm Sheet */}
      <BottomSheet
        visible={confirmDeleteOpen}
        title="Delete paper?"
        medallionIcon="trash"
        onClose={() => setConfirmDeleteOpen(false)}
      >
        <Note
          plain
          text={`${exam?.title || 'This paper'} and all ${questions.length} question${
            questions.length === 1 ? '' : 's'
          } will be permanently removed.`}
        />
        <PrimaryButton
          title={busyAction ? 'Deleting...' : 'Delete paper'}
          icon="trash"
          loading={busyAction}
          onPress={handleDeletePaper}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setConfirmDeleteOpen(false)} />
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  paperCover: {
    backgroundColor: '#151515',
    borderWidth: 1,
    borderColor: '#333333',
    borderRadius: 24,
    padding: 21,
    marginTop: 4,
    marginBottom: 13,
  },
  coverOverline: {
    color: '#c5c5c5',
    fontFamily: fonts.monoMedium,
    fontSize: 10,
    letterSpacing: 0.9,
  },
  coverTitle: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 28,
    lineHeight: 33,
    letterSpacing: -1.35,
    marginTop: 7,
    marginBottom: 10,
  },
  coverMeta: {
    color: '#dcdcdc',
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  pair: {
    flexDirection: 'row',
    gap: 10,
  },
  pairBtn: {
    flex: 1,
    minHeight: 50,
  },
  sectionHead: {
    marginTop: 22,
    marginBottom: 6,
  },
  quickTools: {
    flexDirection: 'row',
    gap: 7,
  },
  quickToolBtn: {
    flex: 1,
    borderRadius: 18,
    paddingVertical: 15,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  quickToolLabel: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  explainer: {
    fontFamily: fonts.medium,
    fontSize: 13,
    marginBottom: 10,
  },
  emptyPart: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 18,
    paddingVertical: 24,
    paddingHorizontal: 12,
    marginTop: 6,
  },
  emptyPartText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
  },
  questionItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    paddingVertical: 15,
    borderBottomWidth: 1,
  },
  qno: {
    fontFamily: fonts.monoMedium,
    fontSize: 12,
    marginTop: 3,
    minWidth: 22,
  },
  grow: {
    flex: 1,
    minWidth: 0,
  },
  qText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    lineHeight: 21,
    letterSpacing: -0.35,
  },
  qMeta: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 3,
  },
  footWrap: {
    width: '100%',
  },
  footRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  footBtn: {
    flex: 1,
    minHeight: 52,
  },
  sheetExamName: {
    fontFamily: fonts.bold,
    fontSize: 22,
    letterSpacing: -0.7,
  },
  sheetExamSub: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    marginTop: 3,
    marginBottom: 14,
  },
});
