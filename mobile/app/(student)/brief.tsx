import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ExamItem, fetchStudentDashboard, startStudentExam } from '../../src/api';
import { useSittingStore } from '../../src/stores/sittingStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  CheckboxRow,
  Icon,
  PrimaryButton,
  ScreenFrame,
  Subtitle,
  TopBar,
  TourTarget,
} from '../../src/components/ui';
import { SignatureMotif } from '../../src/components/art/SignatureMotif';

const TOUR_SAMPLE_EXAM: ExamItem = {
  id: -1,
  title: 'Biology Term Assessment',
  subject: 'Biology',
  target_class: 'SS 3',
  duration_minutes: 30,
  question_count: 20,
  is_active: true,
  allow_calculator: true,
};

export default function ExamBriefingScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ examId?: string; tourSample?: string }>();
  const { colors, isDark } = useTheme();
  const showToast = useUiStore((s) => s.showToast);
  const initFromStart = useSittingStore((s) => s.initFromStart);

  const isTourSample = params.tourSample === '1';
  const examId = Number(params.examId || 0);

  const { data } = useQuery({
    queryKey: ['student-dashboard'],
    queryFn: fetchStudentDashboard,
    enabled: !isTourSample,
  });

  const exam = useMemo<ExamItem>(() => {
    if (isTourSample) return TOUR_SAMPLE_EXAM;
    const all = [...(data?.active_exams ?? []), ...(data?.available_exams ?? [])];
    return all.find((e) => e.id === examId) ?? all[0] ?? TOUR_SAMPLE_EXAM;
  }, [data, examId, isTourSample]);

  const isResuming = exam.attempt_status === 'in_progress' || exam.attempt_status === 'paused';
  const isPaused = exam.attempt_status === 'paused';
  const [agreed, setAgreed] = useState(isResuming);
  const [starting, setStarting] = useState(false);

  const handleStart = async () => {
    if (isTourSample) return;
    if (!agreed) {
      showToast('Read and accept the instructions first.');
      return;
    }
    setStarting(true);
    try {
      const res = await startStudentExam(exam.id);
      await initFromStart(res);
      router.replace('/(student)/sit' as any);
    } catch (err: any) {
      showToast(err?.message || 'Unable to start exam.');
    } finally {
      setStarting(false);
    }
  };

  const instructions = [
    {
      icon: 'wifi',
      title: 'Save as you go',
      body: 'Stay online and flag questions to review.',
    },
    {
      icon: 'clock',
      title: 'Watch the time',
      body: 'Your paper submits automatically when time runs out.',
    },
    {
      icon: exam.allow_calculator ? 'calculator' : 'shield',
      title: exam.allow_calculator ? 'Calculator allowed' : 'No calculator',
      body: exam.allow_calculator
        ? 'Open it from the bottom toolbar.'
        : 'Complete this paper without a calculator.',
    },
  ];

  return (
    <ScreenFrame
      header={<TopBar title="Exam briefing" />}
      footer={
        <View style={{ flex: 1 }}>
          <CheckboxRow
            label="I've read the instructions."
            checked={agreed}
            onChange={setAgreed}
            testID="brief-agree-checkbox"
          />
          <PrimaryButton
            title={
              starting
                ? 'Preparing exam...'
                : isResuming
                ? isPaused
                  ? 'View session'
                  : 'Resume exam'
                : 'Start exam'
            }
            icon="play"
            loading={starting}
            onPress={handleStart}
            testID="brief-start-btn"
          />
        </View>
      }
    >
      <TourTarget id="student.brief.hero">
        <View
          style={[
            styles.hero,
            {
              backgroundColor: colors.heroBg,
              borderColor: colors.heroBorder,
              borderWidth: isDark ? 1 : 0,
            },
          ]}
        >
          <View style={styles.motifPos} pointerEvents="none">
            <SignatureMotif seedName={exam.title} size={126} color="#ffffff" />
          </View>
          <View style={styles.heroTop}>
            <Text style={styles.micro}>
              {(exam.is_jamb ? 'JAMB CBT' : `${exam.target_class} · School exam`).toUpperCase()}
            </Text>
            <Text style={styles.title}>{exam.title}</Text>
          </View>

          <View style={styles.ticketLine} />

          <View style={styles.ticketStats}>
            <View style={styles.ticketStat}>
              <Icon name="clock" size={18} color="#ffffff" />
              <Text style={styles.ticketVal}>
                {isPaused ? 'Paused' : `${exam.duration_minutes} min`}
              </Text>
            </View>
            <View style={styles.ticketStat}>
              <Icon name="doc" size={18} color="#ffffff" />
              <Text style={styles.ticketVal}>
                {exam.question_count} question{exam.question_count === 1 ? '' : 's'}
              </Text>
            </View>
          </View>
        </View>
      </TourTarget>

      {exam.subjects && exam.subjects.length > 1 ? (
        <>
          <Subtitle title="Subjects" />
          <View style={styles.sectionsWrap}>
            {exam.subjects.map((sub) => (
              <View
                key={sub}
                style={[styles.sectionPill, { backgroundColor: colors.wash, borderColor: colors.rule }]}
              >
                <Text style={[styles.sectionName, { color: colors.ink }]}>{sub}</Text>
              </View>
            ))}
          </View>
        </>
      ) : null}

      <Subtitle title={isResuming ? 'Before you resume' : 'Before you start'} />
      {instructions.map((item, idx) => (
        <View
          key={item.title}
          style={[
            styles.planLine,
            idx > 0 ? { borderTopWidth: 1, borderTopColor: colors.rule } : null,
          ]}
        >
          <View style={[styles.planIcon, { backgroundColor: colors.wash }]}>
            <Icon name={item.icon} size={20} color={colors.ink} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.planTitle, { color: colors.ink }]}>{item.title}</Text>
            <Text style={[styles.planBody, { color: colors.muted }]}>{item.body}</Text>
          </View>
        </View>
      ))}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: 28,
    padding: 22,
    marginTop: 10,
    overflow: 'hidden',
    position: 'relative',
  },
  motifPos: {
    position: 'absolute',
    right: -10,
    top: 8,
    opacity: 0.9,
  },
  heroTop: {
    maxWidth: '72%',
    minHeight: 92,
  },
  micro: {
    color: '#cccccc',
    fontFamily: fonts.monoMedium,
    fontSize: 11,
    letterSpacing: 1.1,
  },
  title: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 27,
    lineHeight: 32,
    letterSpacing: -1.2,
    marginTop: 12,
  },
  ticketLine: {
    height: 1,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.28)',
    marginVertical: 18,
  },
  ticketStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 22,
  },
  ticketStat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ticketVal: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  sectionsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sectionPill: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  sectionName: {
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  planLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 14,
  },
  planIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  planBody: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    marginTop: 2,
    lineHeight: 18,
  },
});
