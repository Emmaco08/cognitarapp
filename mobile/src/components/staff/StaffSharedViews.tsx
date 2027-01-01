import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { escapeHtml, printHtmlDocument } from '../../utils/webPrint';
import { runWithExternalIntent } from '../system/externalIntent';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Ellipse } from 'react-native-svg';
import {
  ExamPassageGroup,
  ExamQuestion,
  ExamSection,
  fetchAnalytics,
  fetchLiveSupport,
  fetchResults,
  fetchRoster,
  LiveSessionItem,
  performResultsAction,
  ReviewScriptItem,
  sendSupportAction,
  updateRosterMember,
} from '../../api';
import { useAuthStore } from '../../stores/authStore';
import { StaffLoadIssue } from './StaffLoadIssue';
import { jambBreakdown } from './jambBreakdown';
import { useUiStore } from '../../stores/uiStore';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { canReleaseResults } from '../../utils/rbac';
import {
  AdminRippleOverlay,
  Avatar,
  BarChart,
  BottomSheet,
  Cell,
  CheckboxRow,
  CircleButton,
  Deck,
  Gap,
  GlassAnalyticsSkeleton,
  GlassBox,
  GlassFormSkeleton,
  GlassSkeletonScope,
  GlassPeopleSkeleton,
  Icon,
  Note,
  PaginationBar,
  Panel,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  SegmentedTabs,
  SelectField,
  StatRow,
  StatusBadge,
  Subtitle,
  Tag,
  TextField,
  TitleBlock,
  ToggleRow,
  TopBar,
  TourTarget,
  usePagination,
} from '../ui';
import { InlineMathText } from '../exam/InlineMathText';
import { formatExamClock } from '../../../app/(student)/sit';
import { setNextNavIntent } from '../../motion/navigationIntent';
import { useSafeIsFocused } from '../../motion/useSafeIsFocused';
import {
  EASE_CSS,
  EASE_IN_OUT,
  EASE_JS,
  RiseView,
  sampleOffsets,
  StaggerItem,
} from '../../motion/v11Motion';

const TOUR_SAMPLE_SESSIONS: LiveSessionItem[] = [
  {
    attempt_id: 'tour-sample-1',
    student_id: 9001,
    student_name: 'Sample Candidate (Tour)',
    username: 'sample.student',
    class_name: 'Demo Class',
    exam_id: 0,
    exam_title: 'Live Monitoring Walkthrough',
    status: 'resume_requested',
    is_paused: true,
    resume_requested: true,
    answered_count: 14,
    total_questions: 25,
    remaining_seconds: 1620,
    warnings_count: 1,
  },
];

/** Animated concentric radar field matching faculty.css `.monitorHero:after` (M058 radarPulse 4000ms ease-in-out) */
function MonitorRadarField() {
  const { reduceMotion, isAppActive } = useTheme();
  const pulse = useSharedValue(0);
  const isFocused = useSafeIsFocused();

  useEffect(() => {
    if (reduceMotion || !isAppActive || !isFocused) {
      pulse.value = 0;
      return;
    }
    pulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 2000, easing: EASE_IN_OUT }),
        withTiming(0, { duration: 2000, easing: EASE_IN_OUT })
      ),
      -1,
      false
    );
  }, [reduceMotion, isAppActive, isFocused, pulse]);

  const anim = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${33 + pulse.value * 4}deg` },
      { scale: 1 + pulse.value * 0.13 },
    ],
  }));

  return (
    <Animated.View pointerEvents="none" style={[styles.radarWrap, anim]}>
      <Svg width={210} height={210} viewBox="0 0 210 210">
        {Array.from({ length: 10 }, (_, idx) => {
          const r = 14 + idx * 10;
          const opacity = Math.max(0.06, 0.28 - idx * 0.022);
          return (
            <Ellipse
              key={idx}
              cx={118}
              cy={105}
              rx={r * 1.1}
              ry={r * 0.85}
              fill="none"
              stroke={`rgba(255,255,255,${opacity.toFixed(3)})`}
              strokeWidth={1.1}
            />
          );
        })}
      </Svg>
    </Animated.View>
  );
}

export const LiveSupportView: React.FC<{ roleScope: 'teacher' | 'admin' }> = ({ roleScope }) => {
  const { colors, isAppActive } = useTheme();
  const isFocused = useSafeIsFocused();
  const queryClient = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);
  const params = useLocalSearchParams<{ examId?: string; tourSample?: string }>();
  const filterExamId = Number(params.examId || 0) || undefined;
  const isTourSample = params.tourSample === '1';

  const [filterIdx, setFilterIdx] = useState(0);
  const [selected, setSelected] = useState<LiveSessionItem | null>(null);
  const [confirmForceStudent, setConfirmForceStudent] = useState<LiveSessionItem | null>(null);
  const [forceAllOpen, setForceAllOpen] = useState(false);
  const [customMinutes, setCustomMinutes] = useState('5');
  const [busyAction, setBusyAction] = useState(false);

  const { data, isLoading, isFetching, isError, isPaused, refetch } = useQuery({
    queryKey: ['live-support', roleScope, filterExamId ?? 'all'],
    queryFn: () => fetchLiveSupport(filterExamId),
    enabled: !isTourSample,
    refetchInterval: isFocused && isAppActive && !isTourSample ? 15_000 : false,
  });

  const recentResultsQ = useQuery({
    queryKey: ['live-recent-submissions', roleScope, filterExamId ?? 'all'],
    queryFn: () => fetchResults(filterExamId ? { exam_id: filterExamId } : undefined),
    enabled: !isTourSample,
    refetchInterval: isFocused && isAppActive && !isTourSample ? 30_000 : false,
  });

  const unavailable = !isTourSample && (isError || isPaused || !data);
  const liveSessions = unavailable || isTourSample ? [] : data?.sessions ?? [];
  const sessions = isTourSample ? TOUR_SAMPLE_SESSIONS : liveSessions;
  const recentUnavailable = !isTourSample && (recentResultsQ.isError || recentResultsQ.isPaused);
  const recentSubmissions = isTourSample || recentUnavailable ? [] : (recentResultsQ.data?.results ?? []).slice(0, 3);
  const refreshMonitor = isTourSample ? undefined : () => Promise.all([refetch(), recentResultsQ.refetch()]);
  const filtered = useMemo(() => {
    return sessions.filter((s) => {
      if (filterIdx === 1) return s.is_paused;
      if (filterIdx === 2) return Boolean(s.resume_requested);
      if (filterIdx === 3) return s.warnings_count > 0;
      return true;
    });
  }, [sessions, filterIdx]);
  const pagedLive = usePagination(filtered, 12, filterIdx);

  const allPaused = sessions.length > 0 && sessions.every((s) => s.is_paused);
  const listFamily = roleScope === 'admin' ? 'admin' : 'scroll';

  useEffect(() => {
    // A failed poll must not leave a destructive confirmation waiting behind
    // a retry, and a refreshed roster must not keep a completed attempt open.
    if (unavailable || !sessions.length) setForceAllOpen(false);
    if (selected && !sessions.some((s) => s.attempt_id === selected.attempt_id)) setSelected(null);
    if (confirmForceStudent && !sessions.some((s) => s.attempt_id === confirmForceStudent.attempt_id)) {
      setConfirmForceStudent(null);
    }
  }, [unavailable, sessions, selected, confirmForceStudent]);

  const runAction = async (
    action: Parameters<typeof sendSupportAction>[0]['action'],
    attemptId?: string,
    minutes?: number
  ) => {
    if (isTourSample) {
      showToast('Preview action (tour sample)');
      setSelected(null);
      setConfirmForceStudent(null);
      return;
    }
    if (busyAction || unavailable || !sessions.length) return;
    if (attemptId && !sessions.some((s) => s.attempt_id === attemptId)) return;
    setBusyAction(true);
    try {
      await sendSupportAction({
        action,
        attempt_id: attemptId,
        exam_id: filterExamId,
        minutes,
      });
      showToast(
        action === 'reset_warnings'
          ? 'Warnings reset'
          : action === 'force_submit'
          ? 'Attempt force-submitted'
          : 'Session updated'
      );
      setSelected(null);
      setConfirmForceStudent(null);
      setForceAllOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['live-support'] }),
        queryClient.invalidateQueries({ queryKey: ['live-recent-submissions'] }),
        queryClient.invalidateQueries({ queryKey: ['portal-results'] }),
      ]);
    } catch (err: any) {
      showToast(err?.message || 'Unable to update session.');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <ScreenFrame
      header={
        <TopBar
          title="Live support"
          right={
            <CircleButton
              icon="refresh"
              size={38}
              iconSize={18}
              accessibilityLabel="Refresh"
              disabled={!refreshMonitor || isFetching}
              onPress={() => refreshMonitor?.()}
            />
          }
        />
      }
      onRefresh={refreshMonitor}
    >
      <StaggerItem family={roleScope === 'admin' ? 'admin' : 'teacher'} index={0}>
        <TourTarget id={roleScope === 'admin' ? 'admin.live.banner' : 'teacher.live.hero'}>
          <View style={styles.liveHero}>
            {roleScope === 'admin' ? <AdminRippleOverlay /> : <MonitorRadarField />}
            <StatusBadge
              onDark
              pulse={!isTourSample && !unavailable && !allPaused && sessions.length > 0}
              label={isTourSample ? 'Preview' : isLoading ? 'Checking sessions' : unavailable
                ? 'Connection needed' : allPaused ? 'Sessions paused' : 'Monitoring'}
            />
            {isLoading && !data && !isTourSample ? (
              <GlassSkeletonScope label="Loading session totals" style={{ marginTop: 12, gap: 8 }}>
                <GlassBox width="68%" height={28} radius={8} tone="darkHero" />
                <GlassBox width="53%" height={14} radius={6} tone="darkHero" />
              </GlassSkeletonScope>
            ) : unavailable ? (
              <Text style={styles.liveHeroNum}>Status unavailable</Text>
            ) : (
              <>
                <Text style={styles.liveHeroNum}>
                  {sessions.length} active session{sessions.length === 1 ? '' : 's'}
                </Text>
                <Text style={styles.liveHeroSub}>
                  {isTourSample ? 1 : data?.paused_count} paused ·{' '}
                  {isTourSample ? 1 : data?.resume_requests_count} resume requests
                </Text>
              </>
            )}
            <PrimaryButton
              variant="inverted"
              pill
              compact
              title={allPaused ? 'Resume all' : 'Pause all'}
              icon={allPaused ? 'play' : 'pause'}
              loading={busyAction}
              disabled={unavailable || !sessions.length}
              onPress={() => runAction(allPaused ? 'resume_all' : 'pause_all')}
              style={styles.liveHeroCta}
            />
          </View>
        </TourTarget>
      </StaggerItem>

      <TourTarget id={roleScope+".live.filters"}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterPills}
      >
        {['All', 'Paused', 'Requests', 'Warnings'].map((lbl, idx) => {
          const active = idx === filterIdx;
          return (
            <Pressable
              key={lbl}
              onPress={() => setFilterIdx(idx)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[
                styles.filterPill,
                { backgroundColor: active ? colors.ink : colors.wash },
              ]}
            >
              <Text style={[styles.filterPillText, { color: active ? colors.paper : colors.ink }]}>
                {lbl}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      </TourTarget>

      {isLoading && !data && !isTourSample ? (
        <GlassPeopleSkeleton label="Loading active sessions" />
      ) : unavailable ? (
        <StaffLoadIssue
          title={recentUnavailable ? 'Sessions and submissions unavailable' : 'Live sessions unavailable'}
          retry={recentUnavailable && refreshMonitor ? refreshMonitor : refetch}
          busy={isFetching || (recentUnavailable && recentResultsQ.isFetching)}
        />
      ) : filtered.length === 0 ? (
        <Note text="No matching active exam sessions right now." />
      ) : (
        <>
          <Deck>
            {pagedLive.items.map((s, idx) => (
              <StaggerItem
                key={s.attempt_id}
                family={listFamily}
                index={idx + 1}
                triggerKey={`${filterIdx}:${pagedLive.page}`}
              >
                <Cell
                  left={<Avatar name={s.student_name} size={42} invertedOnDark />}
                  title={s.student_name}
                  subtitle={`${s.exam_title} · ${s.answered_count}/${s.total_questions} answered`}
                  right={
                    <Tag
                      label={s.resume_requested ? 'Resume?' : s.is_paused ? 'Paused' : 'Live'}
                      inverted={Boolean(s.resume_requested)}
                    />
                  }
                  borderTop={idx > 0}
                  onPress={() => setSelected(s)}
                />
              </StaggerItem>
            ))}
          </Deck>
          <PaginationBar
            page={pagedLive.page}
            totalPages={pagedLive.totalPages}
            totalItems={pagedLive.totalItems}
            startIndex={pagedLive.startIndex}
            endIndex={pagedLive.endIndex}
            itemLabel="sittings"
            onPageChange={pagedLive.setPage}
          />
        </>
      )}

      {!unavailable && recentUnavailable ? (
        <StaffLoadIssue title="Recent submissions unavailable" retry={recentResultsQ.refetch} busy={recentResultsQ.isFetching} />
      ) : recentSubmissions.length > 0 ? (
        <>
          <Subtitle title="Recent submissions" style={{ marginTop: 22, marginBottom: 4 }} />
          <Deck>
            {recentSubmissions.map((r, idx) => (
              <StaggerItem key={r.attempt_id} family={listFamily} index={filtered.length + idx + 1}>
                <Cell
                  icon="doc"
                  title={r.student_name}
                  subtitle={`${r.exam_title} · ${r.score} of ${r.total_questions} correct`}
                  right={<Text style={[styles.scoreNum, { color: colors.ink }]}>{Math.round(r.percentage)}%</Text>}
                  borderTop={idx > 0}
                />
              </StaggerItem>
            ))}
          </Deck>
        </>
      ) : null}

      {liveSessions.length > 0 ? (
        <>
          <Gap size={18} />
          <SecondaryButton
            title="Force submit all"
            icon="stop"
            onPress={() => setForceAllOpen(true)}
          />
        </>
      ) : null}

      <BottomSheet
        visible={!unavailable && Boolean(selected)}
        title={selected?.student_name || 'Live session'}
        medallionIcon="activity"
        adminSeal={roleScope === 'admin'}
        onClose={() => setSelected(null)}
      >
        {selected ? (
          <>
            <Note
              plain
              text={`${selected.exam_title} · ${
                selected.is_paused
                  ? 'Paused'
                  : `${formatExamClock(selected.remaining_seconds)} remaining`
              } · ${selected.warnings_count} warning${selected.warnings_count === 1 ? '' : 's'}`}
            />
            <PrimaryButton
              title={
                selected.resume_requested
                  ? 'Approve resume'
                  : selected.is_paused
                  ? 'Resume student'
                  : 'Pause student'
              }
              icon={selected.is_paused || selected.resume_requested ? 'play' : 'pause'}
              loading={busyAction}
              onPress={() =>
                runAction(
                  selected.resume_requested ? 'approve_resume' : selected.is_paused ? 'resume' : 'pause',
                  selected.attempt_id
                )
              }
            />

            <Subtitle title="Adjust time" />
            <View style={styles.chipRow}>
              {[-5, 5, 10].map((m) => (
                <Pressable
                  key={m}
                  onPress={() =>
                    runAction(m > 0 ? 'add_time' : 'subtract_time', selected.attempt_id, Math.abs(m))
                  }
                  style={[styles.filterPill, { backgroundColor: colors.wash }]}
                >
                  <Text style={[styles.filterPillText, { color: colors.ink }]}>
                    {`${m > 0 ? '+' : ''}${m} min`}
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextField
              label="Custom minutes"
              keyboardType="numeric"
              value={customMinutes}
              onChangeText={setCustomMinutes}
            />
            <Gap size={10} />
            <View style={styles.duoRow}>
              <SecondaryButton
                title="Subtract"
                icon="minus"
                onPress={() =>
                  runAction('subtract_time', selected.attempt_id, Math.max(1, Number(customMinutes) || 1))
                }
                style={{ flex: 1 }}
              />
              <SecondaryButton
                title="Add"
                icon="plus"
                onPress={() =>
                  runAction('add_time', selected.attempt_id, Math.max(1, Number(customMinutes) || 1))
                }
                style={{ flex: 1 }}
              />
            </View>

            <Gap size={12} />
            <Cell
              icon="undo"
              title="Reset warnings"
              subtitle={`${selected.warnings_count} warning${selected.warnings_count === 1 ? '' : 's'}`}
              onPress={() => runAction('reset_warnings', selected.attempt_id)}
            />
            <Cell
              icon="stop"
              title="Force submit"
              subtitle="End and grade this attempt now"
              borderTop
              onPress={() => {
                const target = selected;
                setSelected(null);
                setConfirmForceStudent(target);
              }}
            />
          </>
        ) : null}
      </BottomSheet>

      <BottomSheet
        visible={!unavailable && Boolean(confirmForceStudent)}
        title={`Force submit ${confirmForceStudent?.student_name || 'student'}?`}
        medallionIcon="stop"
        adminSeal={roleScope === 'admin'}
        onClose={() => setConfirmForceStudent(null)}
      >
        <Note
          plain
          text="This immediately ends the student's sitting and grades their saved answers. This cannot be undone."
        />
        <Gap size={12} />
        <PrimaryButton
          title={busyAction ? 'Submitting...' : 'Confirm force submit'}
          icon="stop"
          loading={busyAction}
          onPress={() => {
            if (confirmForceStudent) {
              runAction('force_submit', confirmForceStudent.attempt_id);
            }
          }}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setConfirmForceStudent(null)} />
      </BottomSheet>

      <BottomSheet
        visible={forceAllOpen && !unavailable && !isTourSample && liveSessions.length > 0}
        title="Submit all papers?"
        medallionIcon="stop"
        adminSeal={roleScope === 'admin'}
        onClose={() => setForceAllOpen(false)}
      >
        <Note
          plain
          text="Students will stop writing. Current answers will be graded. This cannot be undone."
        />
        <PrimaryButton
          title="Force submit"
          icon="stop"
          loading={busyAction}
          onPress={async () => {
            if (isTourSample || busyAction || unavailable || !liveSessions.length) return;
            setBusyAction(true);
            try {
              for (const s of liveSessions) {
                await sendSupportAction({ action: 'force_submit', attempt_id: s.attempt_id });
              }
              setForceAllOpen(false);
              showToast('All papers submitted');
              await queryClient.invalidateQueries({ queryKey: ['live-support'] });
            } catch (err: any) {
              showToast(err?.message || 'Unable to submit all sessions.');
            } finally {
              setBusyAction(false);
            }
          }}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setForceAllOpen(false)} />
      </BottomSheet>
    </ScreenFrame>
  );
};

export const ResultsLedgerView: React.FC<{ roleScope: 'teacher' | 'admin' }> = ({ roleScope }) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const showToast = useUiStore((s) => s.showToast);

  const [tab, setTab] = useState(0);
  const [search, setSearch] = useState('');
  const [selectedRow, setSelectedRow] = useState<any | null>(null);
  const [confirmResetRow, setConfirmResetRow] = useState<any | null>(null);
  const [scriptModal, setScriptModal] = useState<{
    student_name: string;
    exam_name: string;
    exam_body?: string;
    score: number;
    total: number;
    percentage: number;
    jamb_result?: Record<string, any> | null;
    items: ReviewScriptItem[];
  } | null>(null);
  const [scriptFilter, setScriptFilter] = useState<'all' | 'wrong'>('wrong');
  const [loadingScript, setLoadingScript] = useState(false);
  const [updating, setUpdating] = useState(false);

  const { data, isLoading, isFetching, isError, isPaused, refetch } = useQuery({
    queryKey: ['portal-results', roleScope],
    queryFn: () => fetchResults(),
  });

  const ledgerReady = !!data && !isError && !isPaused;
  const canRelease = ledgerReady && canReleaseResults(user, school);

  useEffect(() => {
    if (!ledgerReady) {
      setSelectedRow(null);
      setConfirmResetRow(null);
    }
  }, [ledgerReady]);

  const rows = useMemo(() => {
    const all = data?.results ?? [];
    const q = search.trim().toLowerCase();
    return all.filter((r) => {
      if (tab === 1 && !r.released) return false;
      if (tab === 2 && r.released) return false;
      if (!q) return true;
      return `${r.student_name} ${r.exam_title} ${r.class_name}`.toLowerCase().includes(q);
    });
  }, [data, tab, search]);

  const pagedRows = usePagination(rows, 12, `${tab}:${search}`);

  const handleToggleRelease = async (row: any) => {
    if (!canRelease) {
      showToast('Only school administrators can release scores under current school policy.');
      return;
    }
    setUpdating(true);
    try {
      const nextReleased = !row.released;
      await performResultsAction({
        action: 'toggle_release',
        attempt_id: row.attempt_id,
        released: nextReleased,
      });
      queryClient.setQueryData(['portal-results', roleScope], (prev: any) => {
        if (!prev?.results) return prev;
        return {
          ...prev,
          results: prev.results.map((r: any) =>
            r.attempt_id === row.attempt_id ? { ...r, released: nextReleased } : r
          ),
        };
      });
      showToast(nextReleased ? 'Result released to student' : 'Result hidden from student');
      setSelectedRow(null);
      await queryClient.invalidateQueries({ queryKey: ['portal-results'] });
    } catch (err: any) {
      showToast(err?.message || 'Unable to update release state.');
    } finally {
      setUpdating(false);
    }
  };

  const handleInspectScript = async (row: any) => {
    setLoadingScript(true);
    try {
      const res = await performResultsAction({
        action: 'get_script',
        attempt_id: row.attempt_id,
      });
      if (!res?.script) {
        showToast('Script details are not available for this attempt yet.');
        return;
      }
      setSelectedRow(null);
      setScriptFilter('wrong');
      setScriptModal(res.script);
    } catch (err: any) {
      showToast(err?.message || 'Unable to load student script.');
    } finally {
      setLoadingScript(false);
    }
  };

  const handleResetAttempt = async () => {
    if (!ledgerReady || !confirmResetRow) return;
    setUpdating(true);
    try {
      await performResultsAction({
        action: 'reset_attempt',
        attempt_id: confirmResetRow.attempt_id,
      });
      queryClient.setQueryData(['portal-results', roleScope], (prev: any) => {
        if (!prev?.results) return prev;
        return {
          ...prev,
          results: prev.results.filter((r: any) => r.attempt_id !== confirmResetRow.attempt_id),
        };
      });
      showToast('Attempt reset. Student can sit again.');
      setConfirmResetRow(null);
      await queryClient.invalidateQueries({ queryKey: ['portal-results'] });
    } catch (err: any) {
      showToast(err?.message || 'Unable to reset attempt.');
    } finally {
      setUpdating(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      const header = ['Student', 'Class', 'Exam', 'Score', 'Total', 'Percentage', 'Status'];
      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [
        header.join(','),
        ...rows.map((r) =>
          [
            esc(r.student_name),
            esc(r.class_name),
            esc(r.exam_title),
            r.score,
            r.total_questions,
            `${Math.round(r.percentage)}%`,
            r.released ? 'Released' : 'Pending',
          ].join(',')
        ),
      ];
      const csv = lines.join('\n');
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'cognitara-results.csv';
        a.click();
        URL.revokeObjectURL(url);
        showToast('CSV downloaded');
      } else {
        await Share.share({ message: csv, title: 'CogniTara Results CSV' });
      }
    } catch {
      showToast('Unable to export CSV.');
    }
  };

  const handlePrintLedger = async () => {
    try {
      const htmlRows = rows
        .map(
          (r) =>
            `<tr><td>${escapeHtml(r.student_name)}</td><td>${escapeHtml(r.class_name)}</td><td>${escapeHtml(r.exam_title)}</td><td>${Number(r.score) || 0}/${Number(r.total_questions) || 0} (${Math.round(
              r.percentage
            )}%)</td><td>${r.released ? 'Released' : 'Pending'}</td></tr>`
        )
        .join('');
      const html = `<html><body style="font-family:sans-serif;padding:24px;"><h2>${escapeHtml(
        school?.school_name || 'School'
      )} · Results Ledger</h2><table border="1" cellspacing="0" cellpadding="8" style="width:100%;border-collapse:collapse;"><thead><tr><th>Student</th><th>Class</th><th>Exam</th><th>Score</th><th>Status</th></tr></thead><tbody>${htmlRows}</tbody></table></body></html>`;
      await printHtmlDocument(html, { dialogTitle: 'Results Ledger' });
      if (Platform.OS === 'web') showToast('Print sheet prepared');
    } catch {
      showToast('Unable to open print preview.');
    }
  };

  const jamb = jambBreakdown(scriptModal?.jamb_result);
  const displayedScriptItems = useMemo(() => {
    const items = scriptModal?.items ?? [];
    if (scriptFilter === 'wrong') return items.filter((it) => !it.is_correct);
    return items;
  }, [scriptModal, scriptFilter]);

  return (
    <ScreenFrame
      header={
        <TopBar
          title="Results & grades"
          right={
            <CircleButton
              icon="download"
              size={38}
              iconSize={18}
              accessibilityLabel="Export CSV"
              disabled={!ledgerReady || !rows.length}
              onPress={handleExportCsv}
            />
          }
        />
      }
      refreshing={isFetching && !isLoading}
      onRefresh={() => refetch()}
      footer={
        <View style={styles.duoRow}>
          <SecondaryButton title="Print PDF" disabled={!ledgerReady || !rows.length} icon="print" onPress={handlePrintLedger} style={{ flex: 1 }} />
          {roleScope === 'admin' ? (
            <TourTarget id="admin.reports.releases" style={{ flex: 1 }}>
              <PrimaryButton
                title="Bulk release"
                icon="trophy"
                onPress={() => {
                  setNextNavIntent('push');
                  router.push('/(admin)/releases' as any);
                }}
              />
            </TourTarget>
          ) : (
            <SecondaryButton title="Export CSV" disabled={!ledgerReady || !rows.length} icon="download" onPress={handleExportCsv} style={{ flex: 1 }} />
          )}
        </View>
      }
    >
      <RiseView y={15} duration={450} curve="css">
        <TitleBlock title="Score ledger" subtitle={school?.school_name || 'Submitted attempts'} />
      </RiseView>
      <SegmentedTabs options={['All', 'Released', 'Pending']} selectedIndex={tab} onChange={setTab} />
      <TextField
        icon="search"
        value={search}
        onChangeText={setSearch}
        placeholder="Find student or paper"
        containerStyle={{ marginTop: 12 }}
      />
      <Gap size={10} />

      {isLoading && !data ? (
        <GlassPeopleSkeleton label="Loading grades" />
      ) : !ledgerReady ? (
        <StaffLoadIssue title="Grades unavailable" retry={refetch} busy={isFetching} />
      ) : rows.length === 0 ? (
        <Note text="No results match this filter." />
      ) : (
        <>
          <Deck>
            {pagedRows.items.map((r, idx) => (
              <StaggerItem
                key={r.attempt_id}
                family={roleScope === 'admin' ? 'admin' : 'scroll'}
                index={Math.min(idx, 10)}
                triggerKey={`${tab}:${pagedRows.page}`}
              >
                <Cell
                  left={<Avatar name={r.student_name} size={42} invertedOnDark />}
                  title={r.student_name}
                  subtitle={`${r.exam_title} · ${r.class_name}`}
                  right={
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <Text style={[styles.scoreNum, { color: colors.ink }]}>
                        {Math.round(r.percentage)}%
                      </Text>
                      <Tag label={r.released ? 'Released' : 'Pending'} />
                    </View>
                  }
                  borderTop={idx > 0}
                  onPress={() => setSelectedRow(r)}
                />
              </StaggerItem>
            ))}
          </Deck>
          <PaginationBar
            page={pagedRows.page}
            totalPages={pagedRows.totalPages}
            totalItems={pagedRows.totalItems}
            startIndex={pagedRows.startIndex}
            endIndex={pagedRows.endIndex}
            itemLabel="results"
            onPageChange={pagedRows.setPage}
          />
        </>
      )}

      {/* Selected attempt actions sheet */}
      <BottomSheet
        visible={ledgerReady && Boolean(selectedRow)}
        title={selectedRow?.student_name || 'Script summary'}
        medallionIcon="trophy"
        adminSeal={roleScope === 'admin'}
        onClose={() => setSelectedRow(null)}
      >
        {selectedRow ? (
          <>
            <Note
              plain
              text={`${selectedRow.exam_title} (${selectedRow.class_name || 'General'}) · ${selectedRow.score} of ${selectedRow.total_questions} correct (${Math.round(
                selectedRow.percentage
              )}%)`}
            />
            <PrimaryButton
              title={loadingScript ? 'Loading script...' : 'Inspect script & mistakes'}
              icon="eye"
              loading={loadingScript}
              onPress={() => handleInspectScript(selectedRow)}
            />
            <Gap size={10} />
            {canRelease ? (
              <SecondaryButton
                title={
                  updating
                    ? 'Updating...'
                    : selectedRow.released
                    ? 'Hide from student'
                    : 'Release result'
                }
                icon={selectedRow.released ? 'eye-off' : 'check'}
                loading={updating}
                onPress={() => handleToggleRelease(selectedRow)}
              />
            ) : (
              <Note text="Your school administrator controls result releases." />
            )}
            <Gap size={10} />
            <SecondaryButton
              title="Reset attempt (allow retake)"
              icon="undo"
              onPress={() => {
                const target = selectedRow;
                setSelectedRow(null);
                setConfirmResetRow(target);
              }}
            />
          </>
        ) : null}
      </BottomSheet>

      {/* Confirm reset attempt sheet */}
      <BottomSheet
        visible={ledgerReady && Boolean(confirmResetRow)}
        title="Reset student attempt?"
        medallionIcon="undo"
        adminSeal={roleScope === 'admin'}
        onClose={() => setConfirmResetRow(null)}
      >
        <Note
          plain
          text={`This deletes ${confirmResetRow?.student_name || 'this student'}'s submitted attempt on ${confirmResetRow?.exam_title || 'this paper'} so they can sit again.`}
        />
        <Gap size={12} />
        <PrimaryButton
          title={updating ? 'Resetting...' : 'Reset attempt'}
          icon="undo"
          loading={updating}
          onPress={handleResetAttempt}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setConfirmResetRow(null)} />
      </BottomSheet>

      {/* Full Script & Mistakes Review Sheet (Staff only, incl. JAMB) */}
      <BottomSheet
        visible={Boolean(scriptModal)}
        title={scriptModal ? `${scriptModal.student_name} · Script` : 'Script review'}
        onClose={() => setScriptModal(null)}
      >
        {scriptModal ? (
          <>
            <StatRow
              items={[
                { value: `${scriptModal.score}/${scriptModal.total}`, label: 'Score' },
                { value: `${Math.round(scriptModal.percentage)}%`, label: 'Percent' },
                {
                  value: scriptModal.items.filter((i) => !i.is_correct).length,
                  label: 'Mistakes',
                },
              ]}
            />
            {jamb ? (
              <Panel style={{ marginVertical: 10 }}>
                <Text style={[styles.previewLabel, { color: colors.muted }]}>
                  JAMB BREAKDOWN · {`${jamb.score}/${jamb.max}`}
                </Text>
                {jamb.subjects.map((sub, idx) => (
                  <Cell
                    key={`${sub.name}:${idx}`}
                    title={sub.name}
                    subtitle={`${sub.correct}/${sub.count} correct`}
                    right={<Tag label={`${sub.score}/100`} filled />}
                    compact
                    borderTop={idx > 0}
                  />
                ))}
              </Panel>
            ) : null}

            <SegmentedTabs
              options={[
                `Mistakes (${scriptModal.items.filter((i) => !i.is_correct).length})`,
                `All (${scriptModal.items.length})`,
              ]}
              selectedIndex={scriptFilter === 'wrong' ? 0 : 1}
              onChange={(idx) => setScriptFilter(idx === 0 ? 'wrong' : 'all')}
            />
            <Gap size={10} />

            {displayedScriptItems.length === 0 ? (
              <Note title="Perfect score" text="No incorrect answers in this script." />
            ) : (
              displayedScriptItems.slice(0, 60).map((it, idx) => (
                <Panel key={`${it.question_id}-${idx}`} style={{ marginBottom: 10 }}>
                  <View style={styles.scriptItemHead}>
                    <Text style={[styles.previewLabel, { color: colors.muted, marginBottom: 0 }]}>
                      {it.subject ? `${it.subject.toUpperCase()} · Q${it.number ?? idx + 1}` : `QUESTION ${it.number ?? idx + 1}`}
                    </Text>
                    <Tag label={it.is_correct ? 'Correct' : 'Missed'} filled={!it.is_correct} />
                  </View>
                  <Gap size={6} />
                  <InlineMathText text={it.question_text} style={[styles.scriptStem, { color: colors.ink }]} />
                  <Gap size={6} />
                  <Text style={[styles.scriptMeta, { color: colors.muted }]}>
                    Student answer:{' '}
                    <Text style={{ color: colors.ink, fontFamily: fonts.bold }}>
                      {it.selected_option || 'Unanswered'}
                    </Text>
                    {'   '}Correct key:{' '}
                    <Text style={{ color: colors.ink, fontFamily: fonts.bold }}>
                      {it.correct_option || '-'}
                    </Text>
                  </Text>
                  {it.explanation ? (
                    <View style={[styles.scriptExplain, { borderColor: colors.rule }]}>
                      <InlineMathText
                        text={it.explanation}
                        style={[styles.scriptMeta, { color: colors.muted }]}
                      />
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
};

export const AnalyticsDashboardView: React.FC<{ roleScope: 'teacher' | 'admin' }> = ({ roleScope }) => {
  const school = useAuthStore((s) => s.school);
  const { colors } = useTheme();
  const { data, isLoading, isFetching, isError, isPaused, refetch } = useQuery({
    queryKey: ['portal-analytics', roleScope],
    queryFn: () => fetchAnalytics(),
  });

  const classBreakdown = data?.class_breakdown ?? [];
  const subjectBreakdown = data?.subject_breakdown ?? [];
  const hardestQuestions = data?.hardest_questions ?? [];
  const atRiskStudents = data?.at_risk_students ?? [];

  const chartSource = classBreakdown.length > 0
    ? classBreakdown.slice(0, 6).map((c) => ({ label: c.class_name, value: Math.round(c.average || 0) }))
    : subjectBreakdown.slice(0, 6).map((s) => ({ label: s.subject, value: Math.round(s.average || 0) }));
  const chartData = chartSource.map((item) => item.value);
  const chartLabels = chartSource.map((item) => String(item.label || '').slice(0, 7));

  return (
    <ScreenFrame
      header={<TopBar title={roleScope === 'admin' ? 'School analytics' : 'Class analytics'} />}
      onRefresh={() => refetch()}
    >
      <RiseView y={15} duration={450} curve="css">
        <TitleBlock
          title={roleScope === 'admin' ? 'Performance overview' : 'Class performance'}
          subtitle={school?.school_name || 'Current term'}
        />
      </RiseView>

      {isLoading && !data ? (
        <GlassAnalyticsSkeleton />
      ) : isError || isPaused || !data ? (
        <StaffLoadIssue title="Analytics unavailable" retry={refetch} busy={isFetching} />
      ) : (
        <>
          <StatRow
            items={[
              { value: data?.total_attempts ?? 0, label: 'Submissions' },
              data?.pass_rate != null
                ? { value: `${Math.round(data.pass_rate)}%`, label: 'Pass rate' }
                : { value: data?.students_assessed ?? '-', label: 'Assessed' },
              {
                value: data?.total_attempts ? `${Math.round(data.average_score)}%` : '-',
                label: 'Average',
              },
            ]}
          />

          {chartData.length > 0 ? (
            <StaggerItem family={roleScope === 'admin' ? 'admin' : 'teacher'} index={0}>
              <Deck style={{ paddingVertical: 14, marginTop: 14 }}>
                <Subtitle title="Score distribution" style={{ marginTop: 0 }} />
                <BarChart data={chartData} labels={chartLabels} />
              </Deck>
            </StaggerItem>
          ) : null}

          <Subtitle title="By class" />
          {classBreakdown.length === 0 ? (
            <Note text="Class averages will appear once students submit exams." />
          ) : (
            <Deck>
              {classBreakdown.map((c, idx) => (
                <StaggerItem key={`${c.class_name}-${idx}`} family="scroll" index={idx}>
                  <Cell
                    icon="chart"
                    title={c.class_name}
                    subtitle={`${c.attempts} submission${c.attempts === 1 ? '' : 's'}`}
                    right={<Tag label={`${Math.round(c.average || 0)}%`} />}
                    borderTop={idx > 0}
                  />
                </StaggerItem>
              ))}
            </Deck>
          )}

          {subjectBreakdown.length > 0 ? (
            <>
              <Subtitle title="By paper" />
              <Deck>
                {subjectBreakdown.slice(0, 12).map((s, idx) => (
                  <Cell
                    key={`${s.subject}-${idx}`}
                    icon="doc"
                    title={s.subject}
                    subtitle={`${s.attempts} attempt${s.attempts === 1 ? '' : 's'}`}
                    right={<Tag label={`${Math.round(s.average || 0)}%`} />}
                    borderTop={idx > 0}
                  />
                ))}
              </Deck>
            </>
          ) : null}

          {atRiskStudents.length > 0 ? (
            <>
              <Subtitle title="Needs attention" />
              <Deck>
                {atRiskStudents.slice(0, 8).map((st, idx) => (
                  <Cell
                    key={`${st.student_id}-${idx}`}
                    left={<Avatar name={st.name} size={38} invertedOnDark />}
                    title={st.name}
                    subtitle={st.class_name || 'Student'}
                    right={<Tag label={`${Math.round(st.average)}%`} filled />}
                    borderTop={idx > 0}
                  />
                ))}
              </Deck>
            </>
          ) : null}

          {hardestQuestions.length > 0 ? (
            <>
              <Subtitle title="Hardest questions" />
              {hardestQuestions.slice(0, 6).map((q, idx) => (
                <Panel key={`${q.question_id}-${idx}`} style={{ marginBottom: 10 }}>
                  <View style={styles.scriptItemHead}>
                    <Text style={[styles.previewLabel, { color: colors.muted, marginBottom: 0 }]}>
                      {q.attempts} ATTEMPTS
                    </Text>
                    <Tag label={`${Math.round(q.accuracy)}% accuracy`} />
                  </View>
                  <Gap size={6} />
                  <InlineMathText text={q.text} style={[styles.scriptStem, { color: colors.ink }]} />
                </Panel>
              ))}
            </>
          ) : null}
        </>
      )}
    </ScreenFrame>
  );
};

export const ProgressionView: React.FC<{ roleScope: 'teacher' | 'admin' }> = ({ roleScope }) => {
  const queryClient = useQueryClient();
  const showToast = useUiStore((s) => s.showToast);
  const { data, isLoading, isFetching, isError, isPaused, refetch } = useQuery({
    queryKey: ['roster-progression', roleScope],
    queryFn: () => fetchRoster({ role: 'student' }),
  });

  const classes = useMemo(() => {
    const listed = (data?.classes ?? []).filter(Boolean);
    if (listed.length > 0) return listed;
    const derived = Array.from(
      new Set((data?.students ?? []).map((s) => s.class_name).filter(Boolean) as string[])
    );
    return derived;
  }, [data]);

  const [sourceClass, setSourceClass] = useState('');
  const [action, setAction] = useState('Promote');
  const [destClass, setDestClass] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (classes.length > 0) {
      setSourceClass((prev) => (prev && classes.includes(prev) ? prev : classes[0]));
      setDestClass((prev) => (prev && classes.includes(prev) ? prev : classes[Math.min(1, classes.length - 1)]));
    }
  }, [classes]);

  const studentsInClass = useMemo(
    () => (data?.students ?? []).filter((s) => !sourceClass || s.class_name === sourceClass),
    [data, sourceClass]
  );

  const selectionCurrent = useMemo(() => {
    if (!data || isError || isPaused || !selectedIds.length) return false;
    const eligible = new Set(studentsInClass.map((student) => student.id));
    return selectedIds.every((id) => eligible.has(id));
  }, [data, isError, isPaused, selectedIds, studentsInClass]);

  useEffect(() => {
    if (!selectionCurrent) {
      setConfirmOpen(false);
      if (selectedIds.length) setSelectedIds([]);
    }
  }, [selectionCurrent, selectedIds.length]);

  const toggleId = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleConfirmApply = async () => {
    if (!selectionCurrent || saving) return;
    const mode = action.toLowerCase();
    const targetClass = mode === 'graduate' ? 'Graduated' : mode === 'retain' ? sourceClass : destClass;
    if (mode === 'promote' && !targetClass) {
      showToast('Choose a destination class.');
      return;
    }
    setSaving(true);
    try {
      const decisions = selectedIds.map((student_local_id) => ({
        student_local_id,
        decision: mode === 'graduate' ? 'graduate' : mode === 'retain' ? 'retain' : 'promote',
        target_class: targetClass,
      }));
      await updateRosterMember({
        action: 'progression',
        mode,
        student_ids: selectedIds,
        target_class: targetClass,
        decisions,
      });
      showToast(`Updated ${selectedIds.length} student${selectedIds.length === 1 ? '' : 's'}`);
      setSelectedIds([]);
      setConfirmOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['roster-progression'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-roster'] }),
        queryClient.invalidateQueries({ queryKey: ['teacher-students'] }),
      ]);
    } catch (err: any) {
      showToast(err?.message || 'Unable to process progression.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="Progression" />}
      refreshing={isFetching && !isLoading}
      onRefresh={() => refetch()}
      footer={
        <PrimaryButton
          title={saving ? 'Applying...' : `Apply (${selectedIds.length})`}
          icon="check"
          loading={saving}
          disabled={!selectionCurrent}
          onPress={() => setConfirmOpen(true)}
        />
      }
    >
      <RiseView y={15} duration={450} curve="css">
        <TitleBlock title="Move students" subtitle="Promote, retain, or graduate students safely." />
      </RiseView>

      {isLoading && !data ? (
        <GlassSkeletonScope label="Loading classes and students">
          <GlassFormSkeleton sections={3} />
          <Gap size={20} />
          <GlassPeopleSkeleton rowCount={3} />
        </GlassSkeletonScope>
      ) : isError || isPaused || !data ? (
        <StaffLoadIssue title="Class list unavailable" retry={refetch} busy={isFetching} />
      ) : classes.length === 0 ? (
        <Note text="No school classes configured yet. Configure classes in School Settings first." />
      ) : (
        <>
          <SelectField
            label="From class"
            value={sourceClass}
            options={classes}
            onChange={(val) => {
              setSourceClass(val);
              setSelectedIds([]);
            }}
          />
          <SelectField label="Action" value={action} options={['Promote', 'Retain', 'Graduate']} onChange={setAction} />
          {action === 'Promote' ? (
            <SelectField label="Destination class" value={destClass} options={classes} onChange={setDestClass} />
          ) : null}

          <Subtitle
            title={`Class list (${studentsInClass.length})`}
            actionLabel={selectedIds.length === studentsInClass.length && studentsInClass.length > 0 ? 'Clear' : 'Select all'}
            onAction={() =>
              setSelectedIds(
                selectedIds.length === studentsInClass.length
                  ? []
                  : studentsInClass.map((s) => s.id)
              )
            }
          />
          {studentsInClass.length === 0 ? (
            <Note text="No students found in this class." />
          ) : (
            <Deck>
              {studentsInClass.map((st, idx) => (
                <StaggerItem key={st.id} family="scroll" index={Math.min(idx, 10)} triggerKey={sourceClass}>
                  <CheckboxRow
                    label={`${st.full_name} (@${st.username})`}
                    checked={selectedIds.includes(st.id)}
                    onChange={() => toggleId(st.id)}
                  />
                </StaggerItem>
              ))}
            </Deck>
          )}
        </>
      )}

      <BottomSheet
        visible={confirmOpen && selectionCurrent}
        title={`${action} ${selectedIds.length} student${selectedIds.length === 1 ? '' : 's'}?`}
        medallionIcon="trend"
        adminSeal={roleScope === 'admin'}
        onClose={() => setConfirmOpen(false)}
      >
        <Note
          plain
          text={
            action === 'Graduate'
              ? `Selected students from ${sourceClass} will be marked as Graduated.`
              : action === 'Retain'
              ? `Selected students will remain in ${sourceClass}.`
              : `Selected students will move from ${sourceClass} to ${destClass}.`
          }
        />
        <Gap size={12} />
        <PrimaryButton
          title={saving ? 'Applying...' : `Confirm ${action.toLowerCase()}`}
          icon="check"
          loading={saving}
          onPress={handleConfirmApply}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setConfirmOpen(false)} />
      </BottomSheet>
    </ScreenFrame>
  );
};

// Exact V11 templates + 2x2 Matrix template for full STEM authoring parity
interface FormulaTemplate {
  symbol: string;
  name: string;
  fields: string[];
  examples: string[];
  build: (vals: string[]) => string;
}

const FORMULA_TEMPLATES: FormulaTemplate[] = [
  {
    symbol: '½',
    name: 'Fraction',
    fields: ['Top', 'Bottom'],
    examples: ['a', 'b'],
    build: ([a, b]) => `\\frac{${a}}{${b}}`,
  },
  {
    symbol: '2½',
    name: 'Mixed number',
    fields: ['Whole', 'Top', 'Bottom'],
    examples: ['2', '1', '3'],
    build: ([w, a, b]) => `${w}\\frac{${a}}{${b}}`,
  },
  {
    symbol: '√',
    name: 'Root',
    fields: ['Index', 'Value'],
    examples: ['2', 'x'],
    build: ([n, x]) => (n === '2' ? `\\sqrt{${x}}` : `\\sqrt[${n}]{${x}}`),
  },
  {
    symbol: 'x²',
    name: 'Power',
    fields: ['Base', 'Power'],
    examples: ['x', '2'],
    build: ([a, b]) => `{${a}}^{${b}}`,
  },
  {
    symbol: 'x₂',
    name: 'Subscript',
    fields: ['Base', 'Subscript'],
    examples: ['x', '1'],
    build: ([a, b]) => `{${a}}_{${b}}`,
  },
  {
    symbol: '∑',
    name: 'Summation',
    fields: ['From', 'To', 'Term'],
    examples: ['i=1', 'n', 'x_i'],
    build: ([a, b, c]) => `\\sum_{${a}}^{${b}}${c}`,
  },
  {
    symbol: '∫',
    name: 'Integral',
    fields: ['From', 'To', 'Expression'],
    examples: ['0', '1', 'x^2'],
    build: ([a, b, c]) => `\\int_{${a}}^{${b}}${c}\\,dx`,
  },
  {
    symbol: 'H₂O',
    name: 'Chemistry',
    fields: ['Formula'],
    examples: ['H2O'],
    build: ([c]) => `\\ce{${c}}`,
  },
  {
    symbol: '[M]',
    name: '2x2 Matrix',
    fields: ['a', 'b', 'c', 'd'],
    examples: ['1', '0', '0', '1'],
    build: ([a, b, c, d]) => `\\begin{pmatrix} ${a} & ${b} \\\\ ${c} & ${d} \\end{pmatrix}`,
  },
];

const QUICK_SYMBOLS = [
  '×', '÷', '±', '≠', '≤', '≥',
  'π', 'θ', '°', '√', '∞', '→',
  'α', 'β', 'Δ', '∑', '∫', '≈',
];

type ComposeTarget = 'stem' | 'A' | 'B' | 'C' | 'D' | 'passage' | 'explanation';

/** Animated answer option row with pop on key select (400ms CSS) & rising "Correct" pill (320ms CSS) */
function ComposeAnswerRow({
  letter,
  val,
  isKey,
  onChangeText,
  onSelectKey,
  onOpenFormula,
}: {
  letter: 'A' | 'B' | 'C' | 'D';
  val: string;
  isKey: boolean;
  onChangeText: (v: string) => void;
  onSelectKey: () => void;
  onOpenFormula: () => void;
}) {
  const { colors, reduceMotion } = useTheme();
  const keyScale = useSharedValue(1);
  const wasKeyRef = React.useRef(isKey);

  useEffect(() => {
    if (isKey && !wasKeyRef.current && !reduceMotion) {
      keyScale.value = withSequence(
        withTiming(0.68, { duration: 1 }),
        withTiming(1.1, { duration: 220, easing: EASE_CSS }),
        withTiming(1, { duration: 180, easing: EASE_CSS })
      );
    }
    wasKeyRef.current = isKey;
  }, [isKey, reduceMotion, keyScale]);

  const keyAnim = useAnimatedStyle(() => ({
    transform: [{ scale: keyScale.value }],
  }));

  const hasMath = val.includes('$') || val.includes('\\');

  return (
    <View>
      <View
        style={[
          styles.answerEntry,
          {
            backgroundColor: isKey ? colors.wash : colors.paper,
            borderColor: isKey ? colors.ink : colors.rule,
            borderWidth: isKey ? 1.5 : 1,
          },
        ]}
      >
        {isKey ? (
          <RiseView y={15} duration={320} curve="css" style={[styles.correctPill, { backgroundColor: colors.ink }]}>
            <Text style={[styles.correctPillText, { color: colors.paper }]}>Correct</Text>
          </RiseView>
        ) : null}

        <Animated.View style={keyAnim}>
          <Pressable
            onPress={onSelectKey}
            accessibilityRole="radio"
            accessibilityState={{ selected: isKey }}
            style={[
              styles.keyLetterBtn,
              { backgroundColor: isKey ? colors.ink : colors.wash },
            ]}
          >
            <Text style={[styles.keyLetterText, { color: isKey ? colors.paper : colors.ink }]}>
              {letter}
            </Text>
          </Pressable>
        </Animated.View>
        <TextInput
          value={val}
          onChangeText={onChangeText}
          placeholder={`Option ${letter}`}
          placeholderTextColor={colors.muted}
          multiline
          style={[styles.optionInput, { color: colors.ink }]}
        />
        <Pressable
          onPress={onOpenFormula}
          accessibilityRole="button"
          accessibilityLabel={`Insert formula in option ${letter}`}
          style={styles.inlineFxBtn}
        >
          <Text style={[styles.inlineFxText, { color: colors.muted }]}>ƒx</Text>
        </Pressable>
      </View>
      {hasMath ? (
        <View style={[styles.optionMathPreview, { borderColor: colors.rule, backgroundColor: colors.wash }]}>
          <InlineMathText text={val} style={[styles.scriptMeta, { color: colors.ink }]} />
        </View>
      ) : null}
    </View>
  );
}

export const QuestionComposeView: React.FC<{
  title: string;
  onBack?: () => void;
  textOnly?: boolean;
  initial?: Partial<ExamQuestion>;
  sections?: ExamSection[];
  groups?: ExamPassageGroup[];
  defaultSectionId?: number;
  onSave: (q: Partial<ExamQuestion>) => Promise<void>;
  onSaveAndNext?: (q: Partial<ExamQuestion>) => Promise<void>;
}> = ({ title, onBack, textOnly, initial, sections, groups, defaultSectionId, onSave, onSaveAndNext }) => {
  const { colors, reduceMotion } = useTheme();
  const showToast = useUiStore((s) => s.showToast);

  const [stem, setStem] = useState(initial?.question_text ?? '');
  const [optA, setOptA] = useState(initial?.option_a ?? '');
  const [optB, setOptB] = useState(initial?.option_b ?? '');
  const [optC, setOptC] = useState(initial?.option_c ?? '');
  const [optD, setOptD] = useState(initial?.option_d ?? '');
  const [correct, setCorrect] = useState(initial?.correct_option ?? 'A');
  const [passage, setPassage] = useState(initial?.passage_text ?? '');
  const [explanation, setExplanation] = useState(initial?.explanation ?? '');
  const [imageUrl, setImageUrl] = useState<string | null>(initial?.image_url ?? null);
  const [sectionId, setSectionId] = useState<number | null>(initial?.section_id ?? defaultSectionId ?? null);
  const [groupId, setGroupId] = useState<number | null>(initial?.group_id ?? null);
  const normalizeDiff = (v?: string | null): 'easy' | 'medium' | 'hard' => {
    const low = String(v || '').toLowerCase();
    return low === 'easy' ? 'easy' : low === 'hard' ? 'hard' : 'medium';
  };
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>(normalizeDiff(initial?.difficulty));
  const [mandatory, setMandatory] = useState(Boolean(initial?.mandatory));
  const [showPassage, setShowPassage] = useState(Boolean(initial?.passage_text || initial?.explanation));
  const [saving, setSaving] = useState(false);

  // Sync form when editing an existing question that resolves asynchronously
  useEffect(() => {
    if (!initial?.id) return;
    setStem(initial.question_text ?? '');
    setOptA(initial.option_a ?? '');
    setOptB(initial.option_b ?? '');
    setOptC(initial.option_c ?? '');
    setOptD(initial.option_d ?? '');
    setCorrect(initial.correct_option ?? 'A');
    setPassage(initial.passage_text ?? '');
    setExplanation(initial.explanation ?? '');
    setImageUrl(initial.image_url ?? null);
    setSectionId(initial.section_id ?? defaultSectionId ?? null);
    setGroupId(initial.group_id ?? null);
    setDifficulty(normalizeDiff(initial.difficulty));
    setMandatory(Boolean(initial.mandatory));
    if (initial.passage_text || initial.explanation) setShowPassage(true);
  }, [initial?.id]);

  const [fxOpen, setFxOpen] = useState(false);
  const [fxTarget, setFxTarget] = useState<ComposeTarget>('stem');
  const [fxIdx, setFxIdx] = useState(0);
  const [fxValues, setFxValues] = useState<string[]>(FORMULA_TEMPLATES[0].examples);

  const fxDisplayProg = useSharedValue(1);
  const previewPopProg = useSharedValue(1);

  const triggerFxDisplayAnim = () => {
    if (reduceMotion) return;
    fxDisplayProg.value = 0;
    fxDisplayProg.value = withTiming(1, { duration: 300, easing: EASE_JS });
  };

  const triggerPreviewPop = () => {
    if (reduceMotion) return;
    previewPopProg.value = 0;
    previewPopProg.value = withTiming(1, { duration: 380, easing: EASE_JS });
  };

  const fxDisplayAnim = useAnimatedStyle(() => ({
    opacity: 0.2 + 0.8 * fxDisplayProg.value,
    transform: [{ scale: 0.9 + 0.1 * fxDisplayProg.value }],
  }));

  const previewPopAnim = useAnimatedStyle(() => {
    const p = previewPopProg.value;
    const sc = sampleOffsets(p, [0, 0.7, 1], [0.68, 1.08, 1]);
    const op = sampleOffsets(p, [0, 0.7, 1], [0.1, 1, 1]);
    return { opacity: op, transform: [{ scale: sc }] };
  });

  const openFormulaFor = (target: ComposeTarget) => {
    setFxTarget(target);
    setFxIdx(0);
    setFxValues(FORMULA_TEMPLATES[0].examples.slice());
    setFxOpen(true);
    triggerFxDisplayAnim();
  };

  const selectTemplate = (idx: number) => {
    setFxIdx(idx);
    setFxValues(FORMULA_TEMPLATES[idx].examples.slice());
    triggerFxDisplayAnim();
  };

  const appendToTarget = (snippet: string) => {
    const append = (prev: string) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${snippet}`;
    if (fxTarget === 'stem') setStem(append);
    else if (fxTarget === 'A') setOptA(append);
    else if (fxTarget === 'B') setOptB(append);
    else if (fxTarget === 'C') setOptC(append);
    else if (fxTarget === 'D') setOptD(append);
    else if (fxTarget === 'passage') setPassage(append);
    else if (fxTarget === 'explanation') setExplanation(append);
  };

  const activeTemplate = FORMULA_TEMPLATES[fxIdx];
  const formulaExpression = useMemo(() => {
    if (fxValues.some((v) => !v.trim())) return '';
    return activeTemplate.build(fxValues.map((v) => v.trim()));
  }, [activeTemplate, fxValues]);

  const handleInsertFormula = () => {
    if (!formulaExpression) return;
    appendToTarget(`$${formulaExpression}$`);
    setFxOpen(false);
    triggerPreviewPop();
  };

  const pickDiagram = async () => {
    const res = await runWithExternalIntent(() =>
      ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.72,
        base64: true,
      })
    );
    const asset = !res.canceled ? res.assets?.[0] : null;
    if (asset?.base64) {
      const mime = asset.mimeType || 'image/jpeg';
      setImageUrl(`data:${mime};base64,${asset.base64}`);
    } else if (asset?.uri) {
      setImageUrl(asset.uri);
    }
  };

  const buildPayload = (): Partial<ExamQuestion> | null => {
    if (!stem.trim() || !optA.trim() || !optB.trim()) {
      showToast('Enter a question stem and at least options A and B.');
      return null;
    }
    return {
      id: initial?.id,
      question_text: stem.trim(),
      option_a: optA.trim(),
      option_b: optB.trim(),
      option_c: optC.trim(),
      option_d: optD.trim(),
      correct_option: correct,
      passage_text: passage.trim() || undefined,
      explanation: explanation.trim() || undefined,
      image_url: imageUrl,
      section_id: sectionId,
      group_id: groupId,
      difficulty,
      mandatory,
    };
  };

  const handleSave = async (andNext = false) => {
    const payload = buildPayload();
    if (!payload) return;
    setSaving(true);
    try {
      if (andNext && onSaveAndNext) {
        await onSaveAndNext(payload);
        setStem('');
        setOptA('');
        setOptB('');
        setOptC('');
        setOptD('');
        setCorrect(textOnly ? '' : 'A');
        setExplanation('');
        setImageUrl(null);
      } else {
        await onSave(payload);
      }
    } catch (err: any) {
      showToast(err?.message || 'Unable to save question.');
    } finally {
      setSaving(false);
    }
  };

  const optionRows: Array<{ key: 'A' | 'B' | 'C' | 'D'; val: string; set: (v: string) => void }> = [
    { key: 'A', val: optA, set: setOptA },
    { key: 'B', val: optB, set: setOptB },
    { key: 'C', val: optC, set: setOptC },
    { key: 'D', val: optD, set: setOptD },
  ];

  const sectionOptions = useMemo(() => {
    const list = sections ?? [];
    return ['None', ...list.map((s) => s.title)];
  }, [sections]);

  const activeSectionLabel = useMemo(() => {
    if (!sectionId || !sections?.length) return 'None';
    return sections.find((s) => s.id === sectionId)?.title || 'None';
  }, [sectionId, sections]);

  const groupOptions = useMemo(() => {
    const list = groups ?? [];
    return ['None', ...list.map((g) => g.group_name)];
  }, [groups]);

  const activeGroupLabel = useMemo(() => {
    if (!groupId || !groups?.length) return 'None';
    return groups.find((g) => g.id === groupId)?.group_name || 'None';
  }, [groupId, groups]);

  return (
    <ScreenFrame
      header={<TopBar title={title} onBack={onBack} bordered />}
      footer={
        onSaveAndNext && !initial?.id ? (
          <View style={styles.duoRow}>
            <SecondaryButton
              title="Save & next"
              icon="plus"
              disabled={saving}
              onPress={() => handleSave(true)}
              style={{ flex: 1 }}
            />
            <PrimaryButton
              title={saving ? 'Saving...' : 'Save'}
              icon="check"
              loading={saving}
              onPress={() => handleSave(false)}
              style={{ flex: 1 }}
            />
          </View>
        ) : (
          <PrimaryButton
            title={saving ? 'Saving...' : 'Save'}
            icon="check"
            loading={saving}
            onPress={() => handleSave(false)}
          />
        )
      }
      keyboardAware
    >
      {/* White bordered .writer card */}
      <View style={[styles.writerCard, { backgroundColor: colors.paper, borderColor: colors.rule }]}>
        <TextInput
          multiline
          value={stem}
          onChangeText={setStem}
          placeholder="Write the question..."
          placeholderTextColor={colors.muted}
          style={[styles.writerInput, { color: colors.ink }]}
        />
        <View style={styles.editorTools}>
          <Pressable
            onPress={() => openFormulaFor('stem')}
            accessibilityRole="button"
            style={[styles.editorToolBtn, { backgroundColor: colors.wash }]}
          >
            <Text style={[styles.fxLabel, { color: colors.ink }]}>ƒx Formula</Text>
          </Pressable>
          {!textOnly ? <Pressable
            onPress={pickDiagram}
            accessibilityRole="button"
            style={[styles.editorToolBtn, { backgroundColor: colors.wash }]}
          >
            <Icon name="camera" size={16} color={colors.ink} />
            <Text style={[styles.editorToolText, { color: colors.ink }]}>Image</Text>
          </Pressable> : null}
        </View>
      </View>

      {stem.includes('$') || stem.includes('\\') ? (
        <Animated.View style={previewPopAnim}>
          <Panel style={{ marginTop: 10 }}>
            <Text style={[styles.previewLabel, { color: colors.muted }]}>LIVE PREVIEW</Text>
            <InlineMathText text={stem} style={[styles.previewBody, { color: colors.ink }]} />
          </Panel>
        </Animated.View>
      ) : null}

      {imageUrl ? (
        <View style={[styles.imgBox, { backgroundColor: colors.wash }]}>
          <Image source={{ uri: imageUrl }} style={styles.imgPreview} resizeMode="contain" />
          <CircleButton
            icon="x"
            size={32}
            iconSize={15}
            accessibilityLabel="Remove diagram"
            onPress={() => setImageUrl(null)}
            style={styles.imgRemove}
          />
        </View>
      ) : null}

      <Subtitle title="Answer choices" style={{ marginTop: 22 }} />
      {textOnly ? <Note plain text="Tap a letter to choose the correct answer." /> : null}
      {optionRows.map((row, idx) => (
        <StaggerItem key={row.key} family="scroll" index={idx}>
          <ComposeAnswerRow
            letter={row.key}
            val={row.val}
            isKey={correct === row.key}
            onChangeText={row.set}
            onSelectKey={() => setCorrect(row.key)}
            onOpenFormula={() => openFormulaFor(row.key)}
          />
        </StaggerItem>
      ))}

      <Subtitle title="Question metadata" style={{ marginTop: 20 }} />
      {sections && sections.length > 0 ? (
        <SelectField
          label="Section"
          value={activeSectionLabel}
          options={sectionOptions}
          onChange={(lbl) => {
            if (lbl === 'None') setSectionId(null);
            else setSectionId(sections.find((s) => s.title === lbl)?.id ?? null);
          }}
        />
      ) : null}
      {groups && groups.length > 0 ? (
        <SelectField
          label="Comprehension passage group"
          value={activeGroupLabel}
          options={groupOptions}
          onChange={(lbl) => {
            if (lbl === 'None') setGroupId(null);
            else {
              const found = groups.find((g) => g.group_name === lbl);
              setGroupId(found?.id ?? null);
              const content = found?.group_content || found?.passage_text;
              if (content && !passage) setPassage(content);
            }
          }}
        />
      ) : null}
      <SelectField
        label="Difficulty"
        value={difficulty.charAt(0).toUpperCase() + difficulty.slice(1)}
        options={['Easy', 'Medium', 'Hard']}
        onChange={(v) => setDifficulty(v.toLowerCase() as 'easy' | 'medium' | 'hard')}
      />
      <Deck style={{ marginTop: 10 }}>
        <ToggleRow
          title="Mandatory question"
          subtitle="Always include even when drawing a random subset"
          value={mandatory}
          onChange={setMandatory}
        />
      </Deck>

      <Gap size={14} />
      <SecondaryButton
        title={showPassage ? 'Hide passage & explanation' : 'Passage & answer explanation'}
        icon="book"
        onPress={() => setShowPassage((v) => !v)}
      />

      {showPassage ? (
        <>
          <TextField
            label="Shared passage · Optional"
            multiline
            value={passage}
            onChangeText={setPassage}
            placeholder="Paste reading passage..."
          />
          {passage.includes('$') || passage.includes('\\') ? (
            <Panel style={{ marginTop: 8 }}>
              <InlineMathText text={passage} style={[styles.scriptMeta, { color: colors.ink }]} />
            </Panel>
          ) : null}
          <TextField
            label="Answer explanation · Optional"
            multiline
            value={explanation}
            onChangeText={setExplanation}
            placeholder="Why is the key correct?"
          />
          {explanation.includes('$') || explanation.includes('\\') ? (
            <Panel style={{ marginTop: 8 }}>
              <InlineMathText text={explanation} style={[styles.scriptMeta, { color: colors.ink }]} />
            </Panel>
          ) : null}
        </>
      ) : null}

      {/* Visual Formula Builder Sheet */}
      <BottomSheet
        visible={fxOpen}
        title="Formula builder"
        dimmerInMs={210}
        onClose={() => setFxOpen(false)}
      >
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.fxTypes}>
          {FORMULA_TEMPLATES.map((tpl, j) => {
            const active = j === fxIdx;
            return (
              <Pressable
                key={tpl.name}
                onPress={() => selectTemplate(j)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[
                  styles.fxTypeBtn,
                  { backgroundColor: active ? colors.ink : colors.wash },
                ]}
              >
                <Text
                  style={[
                    styles.fxTypeText,
                    j >= 7 ? { fontSize: 12 } : null,
                    { color: active ? colors.paper : colors.ink },
                  ]}
                >
                  {tpl.symbol}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <Text style={[styles.fxTitle, { color: colors.muted }]}>{activeTemplate.name}</Text>

        <Animated.View style={[styles.fxDisplay, fxDisplayAnim]}>
          {formulaExpression ? (
            <InlineMathText
              text={`$${formulaExpression}$`}
              style={[styles.fxPreviewText, { color: colors.ink }]}
            />
          ) : (
            <Text style={{ color: colors.muted, fontFamily: fonts.medium, fontSize: 13 }}>
              Check your expression
            </Text>
          )}
        </Animated.View>

        <View style={styles.fxInputsRow}>
          {activeTemplate.fields.map((label, k) => (
            <View key={label} style={{ flex: 1 }}>
              <TextField
                label={label}
                value={fxValues[k] ?? ''}
                onChangeText={(val) =>
                  setFxValues((prev) => prev.map((item, idx) => (idx === k ? val : item)))
                }
                containerStyle={{ marginTop: 4 }}
              />
            </View>
          ))}
        </View>

        <Gap size={14} />
        <PrimaryButton
          title="Insert formula"
          icon="plus"
          disabled={!formulaExpression}
          onPress={handleInsertFormula}
        />

        <Subtitle title="Symbols & formatting" style={{ marginTop: 18, marginBottom: 10 }} />
        <View style={styles.mathGrid}>
          {QUICK_SYMBOLS.map((sym) => (
            <Pressable
              key={sym}
              onPress={() => {
                appendToTarget(sym);
                setFxOpen(false);
              }}
              style={[styles.mathGridBtn, { backgroundColor: colors.wash }]}
            >
              <Text style={[styles.mathGridText, { color: colors.ink }]}>{sym}</Text>
            </Pressable>
          ))}
        </View>
      </BottomSheet>
    </ScreenFrame>
  );
};

const styles = StyleSheet.create({
  liveHero: {
    backgroundColor: '#151515',
    borderWidth: 1,
    borderColor: '#333333',
    borderRadius: 24,
    padding: 21,
    marginTop: 4,
    marginBottom: 13,
    overflow: 'hidden',
    position: 'relative',
  },
  radarWrap: {
    position: 'absolute',
    right: -36,
    top: -32,
  },
  liveHeroNum: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 28,
    lineHeight: 33,
    letterSpacing: -1.3,
    marginTop: 10,
  },
  liveHeroSub: {
    color: '#cccccc',
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: 6,
  },
  liveHeroCta: {
    marginTop: 20,
    alignSelf: 'flex-start',
  },
  filterPills: {
    gap: 8,
    paddingTop: 2,
    paddingBottom: 16,
  },
  filterPill: {
    paddingHorizontal: 16,
    minHeight: 40,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPillText: {
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
    marginVertical: 6,
  },
  duoRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
  },
  scoreNum: {
    fontFamily: fonts.bold,
    fontSize: 18,
    fontVariant: ['tabular-nums'],
  },
  scriptItemHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  scriptStem: {
    fontFamily: fonts.semibold,
    fontSize: 14.5,
    lineHeight: 21,
  },
  scriptMeta: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    lineHeight: 19,
  },
  scriptExplain: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  writerCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 12,
    marginTop: 4,
  },
  writerInput: {
    minHeight: 104,
    fontFamily: fonts.medium,
    fontSize: 16,
    lineHeight: 25,
    textAlignVertical: 'top',
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  editorTools: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  editorToolBtn: {
    flex: 1,
    minHeight: 41,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  fxLabel: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontSize: 15,
  },
  editorToolText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  previewLabel: {
    fontFamily: fonts.monoMedium,
    fontSize: 10.5,
    letterSpacing: 1,
    marginBottom: 6,
  },
  previewBody: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    lineHeight: 24,
  },
  imgBox: {
    borderRadius: 17,
    marginTop: 12,
    position: 'relative',
    padding: 10,
  },
  imgPreview: {
    width: '100%',
    height: 160,
  },
  imgRemove: {
    position: 'absolute',
    top: 8,
    right: 8,
  },
  answerEntry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 9,
    paddingHorizontal: 9,
    minHeight: 63,
    borderRadius: 18,
    marginTop: 15,
    position: 'relative',
  },
  optionMathPreview: {
    marginTop: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  correctPill: {
    position: 'absolute',
    top: -10,
    right: 14,
    borderRadius: 20,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  correctPillText: {
    fontFamily: fonts.bold,
    fontSize: 10,
    lineHeight: 11,
  },
  keyLetterBtn: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyLetterText: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  optionInput: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 15.5,
    lineHeight: 22,
    paddingVertical: 6,
  },
  inlineFxBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineFxText: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontSize: 18,
  },
  fxTypes: {
    flexDirection: 'row',
    gap: 6,
    paddingTop: 6,
    paddingBottom: 2,
  },
  fxTypeBtn: {
    minWidth: 42,
    paddingHorizontal: 10,
    minHeight: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fxTypeText: {
    fontFamily: fonts.serif,
    fontSize: 16,
    fontWeight: '600',
  },
  fxTitle: {
    textAlign: 'center',
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: 16,
  },
  fxDisplay: {
    minHeight: 74,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  fxPreviewText: {
    fontFamily: fonts.semibold,
    fontSize: 24,
  },
  fxInputsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  mathGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  mathGridBtn: {
    width: '15%',
    flexGrow: 1,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mathGridText: {
    fontFamily: fonts.semibold,
    fontSize: 17,
  },
});
