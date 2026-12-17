import { StaffLoadIssue } from '../../src/components/staff/StaffLoadIssue';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchResults, performResultsAction, ReviewScriptItem } from '../../src/api';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  Avatar,
  BottomSheet,
  Cell,
  Deck,
  Gap,
  GlassAnalyticsSkeleton,
  Note,
  Panel,
  ScreenFrame,
  SecondaryButton,
  SegmentedTabs,
  StatRow,
  Subtitle,
  Tag,
  TopBar,
} from '../../src/components/ui';
import { InlineMathText } from '../../src/components/exam/InlineMathText';

export default function TeacherPersonDetailScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const showToast = useUiStore((s) => s.showToast);
  const params = useLocalSearchParams<{
    studentId?: string;
    name?: string;
    username?: string;
    className?: string;
    specialisation?: string;
    email?: string;
  }>();
  const studentName = params.name || 'Student';
  const className = params.className || 'Class';
  const track = params.specialisation || 'General';

  const [scriptModal, setScriptModal] = useState<{
    exam_name: string;
    score: number;
    total: number;
    percentage: number;
    items: ReviewScriptItem[];
  } | null>(null);
  const [scriptFilter, setScriptFilter] = useState<'wrong' | 'all'>('wrong');
  const [loadingAttemptId, setLoadingAttemptId] = useState<string | null>(null);

  const { data, isLoading, isFetching, isError, isPaused, refetch } = useQuery({
    queryKey: ['portal-results', 'teacher'],
    queryFn: () => fetchResults(),
  });

  const attempts = useMemo(
    () =>
      (data?.results ?? []).filter(
        (r) => params.studentId
          ? r.student_id === Number(params.studentId)
          : r.student_name === studentName
      ),
    [data?.results, params.studentId, studentName]
  );

  const averagePct = useMemo(() => {
    if (attempts.length === 0) return null;
    const sum = attempts.reduce((acc, a) => acc + Number(a.percentage || 0), 0);
    return Math.round(sum / attempts.length);
  }, [attempts]);

  const bestPct = useMemo(() => {
    if (attempts.length === 0) return null;
    return Math.round(Math.max(...attempts.map((a) => Number(a.percentage || 0))));
  }, [attempts]);

  const openScript = async (attemptId: string) => {
    setLoadingAttemptId(attemptId);
    try {
      const res = await performResultsAction({ action: 'get_script', attempt_id: attemptId });
      if (!res?.script) {
        showToast('Script breakdown is not available for this attempt.');
        return;
      }
      setScriptFilter('wrong');
      setScriptModal(res.script);
    } catch (err: any) {
      showToast(err?.message || 'Unable to load script.');
    } finally {
      setLoadingAttemptId(null);
    }
  };

  const displayedItems = useMemo(() => {
    const items = scriptModal?.items ?? [];
    return scriptFilter === 'wrong' ? items.filter((i) => !i.is_correct) : items;
  }, [scriptModal, scriptFilter]);

  return (
    <ScreenFrame
      header={<TopBar title="Student profile" />}
      refreshing={isFetching && !isLoading}
      onRefresh={() => refetch()}
    >
      <View style={[styles.card, { backgroundColor: colors.wash, borderColor: colors.rule }]}>
        <Avatar name={studentName} size={56} invertedOnDark />
        <View style={{ flex: 1 }}>
          <Text style={[styles.name, { color: colors.ink }]}>{studentName}</Text>
          <Text style={[styles.sub, { color: colors.muted }]}>
            {[className, track, params.username ? `@${params.username}` : ''].filter(Boolean).join(' · ')}
          </Text>
          {params.email ? (
            <Text style={[styles.sub, { color: colors.muted }]}>{params.email}</Text>
          ) : null}
        </View>
      </View>

      {isLoading && !data ? (
        <GlassAnalyticsSkeleton chart={false} label="Loading student exam history" />
      ) : isError || isPaused || !data ? (
        <StaffLoadIssue title="Exam history unavailable" retry={refetch} busy={isFetching} />
      ) : (
        <>
          <Gap size={12} />
          <StatRow
            items={[
              { value: attempts.length, label: 'Papers' },
              { value: averagePct != null ? `${averagePct}%` : '-', label: 'Average' },
              { value: bestPct != null ? `${bestPct}%` : '-', label: 'Best' },
            ]}
          />

          <Subtitle title="Exam scripts & mistakes" />
          {attempts.length === 0 ? (
            <Note text="No exam attempts recorded yet." />
          ) : (
            <Deck>
              {attempts.map((a, idx) => (
                <Cell
                  key={a.attempt_id}
                  icon="doc"
                  title={a.exam_title}
                  subtitle={`${a.score} of ${a.total_questions} correct · ${
                    loadingAttemptId === a.attempt_id ? 'Loading script...' : 'Tap to inspect mistakes'
                  }`}
                  right={<Tag label={`${Math.round(a.percentage)}%`} />}
                  borderTop={idx > 0}
                  onPress={() => openScript(a.attempt_id)}
                />
              ))}
            </Deck>
          )}

          <Gap size={16} />
          <SecondaryButton
            title="Class progression"
            icon="trend"
            onPress={() => router.push('/(teacher)/progression' as any)}
          />
        </>
      )}

      <BottomSheet
        visible={Boolean(scriptModal)}
        title={scriptModal ? `${scriptModal.exam_name} · Script` : 'Script review'}
        onClose={() => setScriptModal(null)}
      >
        {scriptModal ? (
          <>
            <StatRow
              items={[
                { value: `${scriptModal.score}/${scriptModal.total}`, label: 'Score' },
                { value: `${Math.round(scriptModal.percentage)}%`, label: 'Percent' },
                { value: scriptModal.items.filter((i) => !i.is_correct).length, label: 'Mistakes' },
              ]}
            />
            <SegmentedTabs
              options={[
                `Mistakes (${scriptModal.items.filter((i) => !i.is_correct).length})`,
                `All (${scriptModal.items.length})`,
              ]}
              selectedIndex={scriptFilter === 'wrong' ? 0 : 1}
              onChange={(idx) => setScriptFilter(idx === 0 ? 'wrong' : 'all')}
            />
            <Gap size={10} />
            {displayedItems.length === 0 ? (
              <Note title="Perfect score" text="No missed questions on this paper." />
            ) : (
              displayedItems.slice(0, 60).map((it, idx) => (
                <Panel key={`${it.question_id}-${idx}`} style={{ marginBottom: 10 }}>
                  <View style={styles.scriptHead}>
                    <Text style={[styles.mono, { color: colors.muted }]}>
                      {it.subject ? `${it.subject.toUpperCase()} · Q${it.number ?? idx + 1}` : `QUESTION ${it.number ?? idx + 1}`}
                    </Text>
                    <Tag label={it.is_correct ? 'Correct' : 'Missed'} filled={!it.is_correct} />
                  </View>
                  <Gap size={6} />
                  <InlineMathText text={it.question_text} style={[styles.stem, { color: colors.ink }]} />
                  <Gap size={6} />
                  <Text style={[styles.meta, { color: colors.muted }]}>
                    Student: <Text style={{ color: colors.ink, fontFamily: fonts.bold }}>{it.selected_option || 'None'}</Text>
                    {'   '}Key: <Text style={{ color: colors.ink, fontFamily: fonts.bold }}>{it.correct_option || '-'}</Text>
                  </Text>
                  {it.explanation ? (
                    <View style={[styles.explain, { borderColor: colors.rule }]}>
                      <InlineMathText text={it.explanation} style={[styles.meta, { color: colors.muted }]} />
                    </View>
                  ) : null}
                </Panel>
              ))
            )}
          </>
        ) : null}
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    padding: 16,
    borderRadius: 22,
    borderWidth: 1,
  },
  name: {
    fontFamily: fonts.bold,
    fontSize: 18,
  },
  sub: {
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: 2,
  },
  scriptHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  mono: {
    fontFamily: fonts.monoMedium,
    fontSize: 10.5,
    letterSpacing: 0.9,
  },
  stem: {
    fontFamily: fonts.semibold,
    fontSize: 14.5,
    lineHeight: 21,
  },
  meta: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    lineHeight: 19,
  },
  explain: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
