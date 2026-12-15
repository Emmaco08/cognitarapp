import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { deleteExamQuestion, fetchExamDetail, updateExam } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  BottomSheet,
  Cell,
  CircleButton,
  Gap,
  Icon,
  Note,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  StatRow,
  Subtitle,
  TopBar,
  TourTarget,
} from '../../src/components/ui';
import { InlineMathText } from '../../src/components/exam/InlineMathText';
import { setNextNavIntent } from '../../src/motion/navigationIntent';
import { StaggerItem } from '../../src/motion/v11Motion';

export default function TeacherPaperDeskScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ examId?: string; tourSample?: string }>();
  const isTourSample = params.tourSample === '1';
  const examId = Number(params.examId || 0);
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);

  const [toggling, setToggling] = useState(false);
  const [confirmStartOpen, setConfirmStartOpen] = useState(false);
  const [confirmStopOpen, setConfirmStopOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['exam-detail', examId],
    queryFn: () => fetchExamDetail(examId),
    enabled: !isTourSample && examId > 0,
  });

  const exam = isTourSample
    ? {
        id: -1,
        title: 'Cell biology',
        subject: 'Biology',
        target_class: 'SS 3',
        duration_minutes: 15,
        question_count: 3,
        is_active: false,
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
        },
      ]
    : data?.questions ?? [];

  const isLive = Boolean(exam?.is_active);

  const handleToggleActive = async () => {
    if (isTourSample || !exam) return;
    setToggling(true);
    try {
      await updateExam(exam.id, { is_active: !isLive });
      setConfirmStartOpen(false);
      setConfirmStopOpen(false);
      showToast(isLive ? 'Exam stopped' : 'Exam is now live for students');
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to update exam status.');
    } finally {
      setToggling(false);
    }
  };

  const handleDeleteQuestion = async (questionId: number) => {
    if (isTourSample || !exam || isLive) return;
    try {
      await deleteExamQuestion(exam.id, questionId, user?.role);
      showToast('Question removed');
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to remove question.');
    }
  };

  const pushTo = (dest: any) => {
    setNextNavIntent('push');
    router.push(dest);
  };

  return (
    <ScreenFrame
      header={
        <TopBar
          title="Paper details"
          right={
            <CircleButton
              icon="more"
              size={38}
              iconSize={18}
              accessibilityLabel="Paper actions"
              onPress={() => setActionsOpen(true)}
            />
          }
        />
      }
      refreshing={isFetching}
      onRefresh={() => !isTourSample && refetch()}
      footer={
        <TourTarget id="teacher.paper.foot" style={{ flex: 1 }}>
          <View style={styles.footRow}>
            {isLive ? (
              <SecondaryButton
                title="Stop exam"
                icon="stop"
                onPress={() => setConfirmStopOpen(true)}
                style={{ flex: 1 }}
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
                  style={{ flex: 1 }}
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
                  style={{ flex: 1 }}
                />
              </>
            )}
          </View>
        </TourTarget>
      }
    >
      {/* Dark .paperCover matching faculty.css line 61 & builder.js line 64 */}
      <View style={styles.paperCover}>
        <Text style={styles.coverOverline}>
          {`${isLive ? 'LIVE' : 'DRAFT'} · ${(exam?.target_class || 'SS 3').toUpperCase()} · GENERAL`}
        </Text>
        <Text style={styles.coverTitle}>{exam?.title || 'Exam paper'}</Text>
        <Text style={styles.coverMeta}>
          {`${questions.length} of ${questions.length} questions · ${exam?.duration_minutes ?? 30} min`}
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
            onPress={() => pushTo('/(teacher)/live')}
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
                    pushTo({ pathname: '/(teacher)/jamb', params: { examId: String(examId) } }),
                },
                {
                  icon: 'activity',
                  label: 'Copilot',
                  onPress: () => {
                    setNextNavIntent('tab');
                    router.push('/(teacher)/(tabs)/copilot');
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

      <Subtitle
        title={`${exam?.subject || 'Paper'} Questions`}
        actionLabel={isLive ? undefined : '+ Add'}
        onAction={
          isLive
            ? undefined
            : () =>
                !isTourSample &&
                pushTo({ pathname: '/(teacher)/compose', params: { examId: String(examId) } })
        }
        style={styles.sectionHead}
      />
      <Text style={[styles.explainer, { color: colors.muted }]}>
        {isLive
          ? 'Live paper · Stop the exam before making changes'
          : 'Show all · In order'}
      </Text>

      {questions.length === 0 ? (
        <Pressable
          onPress={() =>
            !isLive &&
            !isTourSample &&
            pushTo({ pathname: '/(teacher)/compose', params: { examId: String(examId) } })
          }
          accessibilityRole="button"
          style={[styles.emptyPart, { borderColor: colors.muted }]}
        >
          <Text style={[styles.emptyPartText, { color: colors.ink }]}>Add your first question</Text>
          <Icon name="plus" size={18} color={colors.ink} />
        </Pressable>
      ) : (
        questions.map((q, idx) => (
          <StaggerItem key={q.id} family="teacher" index={idx}>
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
                {String(idx + 1).padStart(2, '0')}
              </Text>
              <View style={styles.grow}>
                <InlineMathText
                  text={q.question_text}
                  style={[styles.qText, { color: colors.ink }]}
                />
                <Text style={[styles.qMeta, { color: colors.muted }]}>
                  {[
                    `Key ${q.correct_option || 'A'}`,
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
                  onPress={() => handleDeleteQuestion(Number(q.id))}
                />
              ) : (
                <Icon name="chevron-right" size={16} color={colors.muted} />
              )}
            </Pressable>
          </StaggerItem>
        ))
      )}

      {/* Paper Actions Sheet */}
      <BottomSheet
        visible={actionsOpen}
        title="Paper actions"
        onClose={() => setActionsOpen(false)}
      >
        <Cell
          icon="eye"
          title="Preview answer key"
          onPress={() => {
            setActionsOpen(false);
            if (!isTourSample) {
              pushTo({ pathname: '/(teacher)/preview', params: { examId: String(examId) } });
            }
          }}
        />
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
          {`${exam?.target_class || 'SS 3'} · General`}
        </Text>
        <StatRow
          items={[
            { value: questions.length, label: 'Questions' },
            { value: exam?.duration_minutes ?? 30, label: 'Minutes' },
            { value: 1, label: 'Sections' },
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
  footRow: {
    flexDirection: 'row',
    gap: 9,
    flex: 1,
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
