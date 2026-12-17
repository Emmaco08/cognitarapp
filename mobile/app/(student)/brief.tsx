import React, { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { StudentLoadIssue } from '../../src/components/exam/StudentLoadIssue';
import { ExamItem, fetchStudentDashboard } from '../../src/api';
import { useSittingStore } from '../../src/stores/sittingStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  CheckboxRow,
  GlassHeroCardSkeleton,
  GlassListSkeleton,
  Icon,
  PrimaryButton,
  ScreenFrame,
  Subtitle,
  TopBar,
  TourTarget,
} from '../../src/components/ui';
import { SignatureWeave } from '../../src/components/art/SignatureWeave';
import { StaggerItem } from '../../src/motion/v11Motion';
import { setNextNavIntent } from '../../src/motion/navigationIntent';

const TOUR_SAMPLE_EXAM: ExamItem = {
  id: -1,
  title: 'Biology',
  subject: 'Biology',
  target_class: 'SS 3',
  duration_minutes: 15,
  question_count: 5,
  is_active: true,
  allow_calculator: true,
};

export default function ExamBriefingScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const params = useLocalSearchParams<{ examId?: string; tourSample?: string }>();
  const { colors, isDark } = useTheme();
  const showToast = useUiStore((s) => s.showToast);
  const beginExam = useSittingStore((s) => s.beginExam);
  const startLock = useRef(false);

  const isTourSample = params.tourSample === '1';
  const examId = Number(params.examId || 0);

  const { data, error, isLoading, isFetching, isPaused: queryPaused, refetch } = useQuery({
    queryKey: ['student-dashboard'],
    queryFn: fetchStudentDashboard,
    enabled: !isTourSample,
  });
  const loadingExam = !isTourSample && isLoading && !data;

  const exam = useMemo(() => {
    if (isTourSample) return TOUR_SAMPLE_EXAM;
    const all = [...(data?.active_exams ?? []), ...(data?.available_exams ?? [])];
    return all.find((e) => e.id === examId);
  }, [data, examId, isTourSample]);

  const isResuming = exam?.attempt_status === 'in_progress' || exam?.attempt_status === 'paused';
  const isPaused = exam?.attempt_status === 'paused';
  const [accepted, setAgreed] = useState<boolean>();
  const agreed = accepted ?? isResuming;
  const [starting, setStarting] = useState(false);

  if (!exam) {
    return (
      <ScreenFrame header={<TopBar title="Exam briefing" />}>
        {loadingExam ? (
          <>
            <GlassHeroCardSkeleton height={190} action={false} label="Loading exam briefing" style={{ marginTop: 9 }} />
            <GlassListSkeleton rows={3} leading="icon" framed={false} showTag={false} label="Loading instructions" />
          </>
        ) : error || queryPaused ? (
          <StudentLoadIssue error={error} retry={refetch} busy={isFetching} testID="brief-retry" />
        ) : (
          <>
            <Subtitle title="This paper isn’t available." />
            <Text style={[styles.planBody, { color: colors.muted }]}>
              Check your connection and open the paper again from My exams.
            </Text>
            <PrimaryButton
              title="Back to exams"
              onPress={() => router.replace('/(student)/(tabs)/exams')}
              style={{ marginTop: 24 }}
            />
          </>
        )}
      </ScreenFrame>
    );
  }

  const handleStart = async () => {
    if (isTourSample || loadingExam || startLock.current) return;
    if (!agreed) {
      showToast('Read and accept the instructions first.');
      return;
    }
    startLock.current = true;
    setStarting(true);
    try {
      await beginExam(exam);
      const { receipt } = useSittingStore.getState();
      setNextNavIntent('tab');
      if (receipt) {
        if (receipt.released && receipt.attempt_id) {
          router.replace({
            pathname: '/(student)/score',
            params: { attemptId: String(receipt.attempt_id) },
          } as any);
        } else {
          router.replace('/(student)/finished' as any);
        }
        return;
      }
      router.replace('/(student)/sit' as any);
    } catch (err: any) {
      showToast(err?.message || 'Unable to start exam.');
    } finally {
      startLock.current = false;
      setStarting(false);
    }
  };

  const instructions = [
    {
      icon: 'wifi',
      title: 'Save as you go',
      body: 'Check the save status below your answers. Flag questions to review later.',
    },
    {
      icon: 'clock',
      title: 'Watch the time',
      body: 'Your paper submits when time runs out.',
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
            label="I’ve read the instructions."
            checked={agreed}
            onChange={setAgreed}
            testID="brief-agree-checkbox"
          />
          <PrimaryButton
            pill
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
            disabled={loadingExam}
            onPress={handleStart}
            testID="brief-start-btn"
          />
        </View>
      }
    >
      <TourTarget id="student.brief.hero">
        <View style={styles.hero}>
          <Svg
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
            width="100%"
            height="100%"
            preserveAspectRatio="none"
            viewBox="0 0 100 100"
          >
            <Defs>
              <LinearGradient id="briefGrad" x1="0" y1="0" x2="1" y2="0.85">
                <Stop offset="0" stopColor={isDark ? '#202020' : '#111111'} />
                <Stop offset="1" stopColor={isDark ? '#333333' : '#282828'} />
              </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width={100} height={100} fill="url(#briefGrad)" />
          </Svg>

          <View style={styles.motifPos} pointerEvents="none">
            <SignatureWeave seedKey={exam.title} size={117} paused={!isFocused} />
          </View>

          <View style={styles.heroTop}>
            <Text style={styles.micro}>
              {(exam.is_jamb ? 'JAMB CBT' : `${exam.target_class} · School exam`).toUpperCase()}
            </Text>
            <Text style={styles.title}>{exam.title}</Text>
          </View>

          {/* Dashed ticket tear line with exact left/right semicircular paper notches */}
          <View style={styles.ticketRow}>
            <View style={[styles.notch, styles.notchLeft, { backgroundColor: colors.paper }]} />
            <View style={styles.ticketLine} />
            <View style={[styles.notch, styles.notchRight, { backgroundColor: colors.paper }]} />
          </View>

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
          <Subtitle title="Sections" style={{ marginTop: 14 }} />
          <View style={styles.sectionsGrid}>
            {exam.subjects.map((sub) => (
              <View key={sub} style={[styles.sectionTile, { backgroundColor: colors.wash }]}>
                <Text style={[styles.sectionName, { color: colors.ink }]}>{sub}</Text>
              </View>
            ))}
          </View>
        </>
      ) : null}

      <Subtitle
        title={isResuming ? 'Before you resume' : 'Before you start'}
        style={{ marginTop: 14, minHeight: 38 }}
      />
      {instructions.map((item, idx) => (
        <StaggerItem key={item.title} family="student" index={idx}>
          <View
            style={[
              styles.planLine,
              idx > 0 ? { borderTopWidth: 1, borderTopColor: colors.rule } : null,
            ]}
          >
            <View style={styles.planIconBare}>
              <Icon name={item.icon} size={20} color={colors.ink} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.planTitle, { color: colors.ink }]}>{item.title}</Text>
              <Text style={[styles.planBody, { color: colors.muted }]}>{item.body}</Text>
            </View>
          </View>
        </StaggerItem>
      ))}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: 25,
    paddingTop: 21,
    paddingHorizontal: 19,
    paddingBottom: 18,
    marginTop: 9,
    overflow: 'hidden',
    position: 'relative',
  },
  motifPos: {
    position: 'absolute',
    right: 6,
    top: 4,
  },
  heroTop: {
    maxWidth: '70%',
    minHeight: 75,
    justifyContent: 'center',
  },
  micro: {
    color: '#cccccc',
    fontFamily: fonts.monoMedium,
    fontSize: 10,
    letterSpacing: 1.05,
  },
  title: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 28,
    lineHeight: 33,
    letterSpacing: -1.4,
    marginTop: 6,
  },
  ticketRow: {
    position: 'relative',
    marginHorizontal: -19,
    marginTop: 19,
    marginBottom: 17,
    justifyContent: 'center',
  },
  ticketLine: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.34)',
  },
  notch: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    top: -10,
  },
  notchLeft: {
    left: -10,
  },
  notchRight: {
    right: -10,
  },
  ticketStats: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ticketStat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  ticketVal: {
    color: '#ffffff',
    fontFamily: fonts.semibold,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  sectionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sectionTile: {
    width: '48.5%',
    paddingVertical: 11,
    paddingHorizontal: 13,
    borderRadius: 16,
  },
  sectionName: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
  },
  planLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    paddingVertical: 11,
  },
  planIconBare: {
    marginTop: 2,
  },
  planTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  planBody: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    marginTop: 3,
    lineHeight: 18,
  },
});
