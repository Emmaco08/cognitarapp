import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import * as Print from 'expo-print';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Ellipse } from 'react-native-svg';
import {
  ExamQuestion,
  fetchAnalytics,
  fetchLiveSupport,
  fetchResults,
  fetchRoster,
  LiveSessionItem,
  performResultsAction,
  sendSupportAction,
  updateRosterMember,
} from '../../api';
import { useAuthStore } from '../../stores/authStore';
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
  Icon,
  Note,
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
  TopBar,
  TourTarget,
} from '../ui';
import { InlineMathText } from '../exam/InlineMathText';
import { formatExamClock } from '../../../app/(student)/sit';
import { setNextNavIntent } from '../../motion/navigationIntent';
import {
  EASE_CSS,
  EASE_IN_OUT,
  EASE_JS,
  RiseView,
  sampleOffsets,
  StaggerItem,
} from '../../motion/v11Motion';

/** Animated concentric radar field matching faculty.css `.monitorHero:after` (M058 radarPulse 4000ms ease-in-out) */
function MonitorRadarField() {
  const { reduceMotion, isAppActive } = useTheme();
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion || !isAppActive) {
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
  }, [reduceMotion, isAppActive, pulse]);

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
  const { colors } = useTheme();
  const showToast = useUiStore((s) => s.showToast);
  const [filterIdx, setFilterIdx] = useState(0);
  const [selected, setSelected] = useState<LiveSessionItem | null>(null);
  const [forceAllOpen, setForceAllOpen] = useState(false);
  const [customMinutes, setCustomMinutes] = useState('5');
  const [busyAction, setBusyAction] = useState(false);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['live-support', roleScope],
    queryFn: () => fetchLiveSupport(),
    refetchInterval: 10000,
  });

  const recentResultsQ = useQuery({
    queryKey: ['live-recent-submissions', roleScope],
    queryFn: () => fetchResults(),
  });

  const sessions = data?.sessions ?? [];
  const recentSubmissions = (recentResultsQ.data?.results ?? []).slice(0, 3);
  const filtered = useMemo(() => {
    return sessions.filter((s) => {
      if (filterIdx === 1) return s.is_paused;
      if (filterIdx === 2) return Boolean(s.resume_requested);
      if (filterIdx === 3) return s.warnings_count > 0;
      return true;
    });
  }, [sessions, filterIdx]);

  const allPaused = sessions.length > 0 && sessions.every((s) => s.is_paused);
  const listFamily = roleScope === 'admin' ? 'admin' : 'scroll';

  const runAction = async (
    action: Parameters<typeof sendSupportAction>[0]['action'],
    attemptId?: string,
    minutes?: number
  ) => {
    setBusyAction(true);
    try {
      await sendSupportAction({ action, attempt_id: attemptId, minutes });
      showToast('Session updated');
      setSelected(null);
      setForceAllOpen(false);
      refetch();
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
              onPress={() => refetch()}
            />
          }
        />
      }
      refreshing={isFetching}
      onRefresh={() => refetch()}
    >
      <StaggerItem family={roleScope === 'admin' ? 'admin' : 'teacher'} index={0}>
        <TourTarget id={roleScope === 'admin' ? 'admin.live.banner' : 'teacher.live.hero'}>
          <View style={styles.liveHero}>
            {roleScope === 'admin' ? <AdminRippleOverlay /> : <MonitorRadarField />}
            <StatusBadge onDark pulse={!allPaused} label={allPaused ? 'Sessions paused' : 'Monitoring'} />
            <Text style={styles.liveHeroNum}>
              {sessions.length} active session{sessions.length === 1 ? '' : 's'}
            </Text>
            <Text style={styles.liveHeroSub}>
              {data?.paused_count ?? 0} paused · {data?.resume_requests_count ?? 0} resume requests
            </Text>
            <PrimaryButton
              variant="inverted"
              pill
              compact
              title={allPaused ? 'Resume all' : 'Pause all'}
              icon={allPaused ? 'play' : 'pause'}
              loading={busyAction}
              onPress={() => runAction(allPaused ? 'resume_all' : 'pause_all')}
              style={styles.liveHeroCta}
            />
          </View>
        </TourTarget>
      </StaggerItem>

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

      {filtered.length === 0 ? (
        <Note text="No matching active exam sessions right now." />
      ) : (
        filtered.map((s, idx) => (
          <StaggerItem key={s.attempt_id} family={listFamily} index={idx + 1} triggerKey={filterIdx}>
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
        ))
      )}

      {recentSubmissions.length > 0 ? (
        <>
          <Subtitle title="Recent submissions" style={{ marginTop: 22, marginBottom: 4 }} />
          {recentSubmissions.map((r, idx) => (
            <StaggerItem key={r.attempt_id} family={listFamily} index={filtered.length + idx + 1}>
              <Cell
                icon="doc"
                title={r.exam_title}
                subtitle={`${r.submitted_at ? r.submitted_at.slice(0, 10) : 'Today'} · ${r.score} of ${r.total_questions} correct`}
                right={<Text style={[styles.scoreNum, { color: colors.ink }]}>{Math.round(r.percentage)}%</Text>}
                borderTop={idx > 0}
              />
            </StaggerItem>
          ))}
        </>
      ) : null}

      {sessions.length > 0 ? (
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
        visible={Boolean(selected)}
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
              onPress={() => runAction('force_submit', selected.attempt_id)}
            />
          </>
        ) : null}
      </BottomSheet>

      <BottomSheet
        visible={forceAllOpen}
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
            setBusyAction(true);
            try {
              for (const s of sessions) {
                await sendSupportAction({ action: 'force_submit', attempt_id: s.attempt_id });
              }
              setForceAllOpen(false);
              showToast('All papers submitted');
              refetch();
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
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const showToast = useUiStore((s) => s.showToast);

  const [tab, setTab] = useState(0);
  const [search, setSearch] = useState('');
  const [selectedRow, setSelectedRow] = useState<any | null>(null);
  const [updating, setUpdating] = useState(false);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['portal-results', roleScope],
    queryFn: () => fetchResults(),
  });

  const canRelease = canReleaseResults(user, school);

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

  const handleToggleRelease = async (row: any) => {
    if (!canRelease) {
      showToast('Only school administrators can release scores under current school policy.');
      return;
    }
    setUpdating(true);
    try {
      await performResultsAction({
        action: 'toggle_release',
        attempt_id: row.attempt_id,
        released: !row.released,
      });
      showToast(row.released ? 'Result hidden from student' : 'Result released to student');
      setSelectedRow(null);
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to update release state.');
    } finally {
      setUpdating(false);
    }
  };

  const handlePrintLedger = async () => {
    try {
      const htmlRows = rows
        .map(
          (r) =>
            `<tr><td>${r.student_name}</td><td>${r.class_name}</td><td>${r.exam_title}</td><td>${r.score}/${r.total_questions} (${Math.round(
              r.percentage
            )}%)</td><td>${r.released ? 'Released' : 'Pending'}</td></tr>`
        )
        .join('');
      const html = `<html><body style="font-family:sans-serif;padding:24px;"><h2>${
        school?.school_name || 'School'
      } · Results Ledger</h2><table border="1" cellspacing="0" cellpadding="8" style="width:100%;border-collapse:collapse;"><thead><tr><th>Student</th><th>Class</th><th>Exam</th><th>Score</th><th>Status</th></tr></thead><tbody>${htmlRows}</tbody></table></body></html>`;
      if (Platform.OS === 'web') {
        showToast('Print sheet prepared');
      } else {
        await Print.printAsync({ html });
      }
    } catch {
      showToast('Unable to open print preview.');
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="Results & grades" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
      footer={
        <View style={styles.duoRow}>
          <SecondaryButton title="Print" icon="print" onPress={handlePrintLedger} style={{ flex: 1 }} />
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
          ) : null}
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

      {rows.length === 0 ? (
        <Note text="No results match this filter." />
      ) : (
        rows.map((r, idx) => (
          <StaggerItem
            key={r.attempt_id}
            family={roleScope === 'admin' ? 'admin' : 'scroll'}
            index={idx}
            triggerKey={tab}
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
        ))
      )}

      <BottomSheet
        visible={Boolean(selectedRow)}
        title={selectedRow?.student_name || 'Script summary'}
        medallionIcon="trophy"
        adminSeal={roleScope === 'admin'}
        onClose={() => setSelectedRow(null)}
      >
        {selectedRow ? (
          <>
            <Note
              plain
              text={`${selectedRow.exam_title} (${selectedRow.class_name}) · ${selectedRow.score} of ${selectedRow.total_questions} correct (${Math.round(
                selectedRow.percentage
              )}%)`}
            />
            {canRelease ? (
              <PrimaryButton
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
          </>
        ) : null}
      </BottomSheet>
    </ScreenFrame>
  );
};

export const AnalyticsDashboardView: React.FC<{ roleScope: 'teacher' | 'admin' }> = ({ roleScope }) => {
  const school = useAuthStore((s) => s.school);
  const { data, isFetching, refetch } = useQuery({
    queryKey: ['portal-analytics', roleScope],
    queryFn: () => fetchAnalytics(),
  });

  const summary = data?.summary ?? data ?? {};
  const classBreakdown: Array<{ name: string; average: number; attempts?: number }> =
    Array.isArray(data?.classes)
      ? data.classes
      : Array.isArray(data?.class_averages)
      ? data.class_averages
      : [{ name: 'SS 3', average: summary.average_score ?? 0 }];

  const chartData = classBreakdown.slice(0, 6).map((c) => Math.round(c.average || 0));
  const chartLabels = classBreakdown.slice(0, 6).map((c) => String(c.name || '').slice(0, 6));

  return (
    <ScreenFrame
      header={<TopBar title={roleScope === 'admin' ? 'School analytics' : 'Class analytics'} />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
    >
      <RiseView y={15} duration={450} curve="css">
        <TitleBlock
          title={roleScope === 'admin' ? 'Performance overview' : 'Class performance'}
          subtitle={school?.school_name || 'Current term'}
        />
      </RiseView>

      <StatRow
        items={[
          { value: summary.total_students ?? summary.students_count ?? 0, label: 'Students' },
          { value: summary.total_exams ?? summary.exams_count ?? 0, label: 'Papers' },
          {
            value:
              summary.average_score !== undefined && summary.average_score !== null
                ? `${Math.round(summary.average_score)}%`
                : '-',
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

      <Subtitle title="Breakdown" />
      {classBreakdown.length === 0 ? (
        <Note text="Analytics will populate as students complete exams." />
      ) : (
        classBreakdown.map((c, idx) => (
          <StaggerItem key={`${c.name}-${idx}`} family="scroll" index={idx}>
            <Cell
              icon="chart"
              title={c.name}
              subtitle={c.attempts !== undefined ? `${c.attempts} submissions` : 'Class performance'}
              right={<Tag label={`${Math.round(c.average || 0)}%`} />}
              borderTop={idx > 0}
            />
          </StaggerItem>
        ))
      )}
    </ScreenFrame>
  );
};

export const ProgressionView: React.FC<{ roleScope: 'teacher' | 'admin' }> = ({ roleScope }) => {
  const showToast = useUiStore((s) => s.showToast);
  const { data, isFetching, refetch } = useQuery({
    queryKey: ['roster-progression', roleScope],
    queryFn: () => fetchRoster({ role: 'student' }),
  });

  const classes = data?.classes?.length ? data.classes : ['SS 3', 'SS 2', 'SS 1', 'JSS 3', 'JSS 2', 'JSS 1'];
  const [sourceClass, setSourceClass] = useState(classes[0]);
  const [action, setAction] = useState('Promote');
  const [destClass, setDestClass] = useState(classes[0]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);

  const studentsInClass = (data?.students ?? []).filter(
    (s) => !sourceClass || s.class_name === sourceClass
  );

  const toggleId = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleApply = async () => {
    if (!selectedIds.length) {
      showToast('Select at least one student.');
      return;
    }
    setSaving(true);
    try {
      await updateRosterMember({
        action: 'progression',
        mode: action.toLowerCase(),
        student_ids: selectedIds,
        target_class: destClass,
      });
      showToast(`Updated ${selectedIds.length} student${selectedIds.length === 1 ? '' : 's'}`);
      setSelectedIds([]);
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to process progression.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="Progression" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
      footer={
        <PrimaryButton
          title={saving ? 'Applying...' : `Apply (${selectedIds.length})`}
          icon="check"
          loading={saving}
          onPress={handleApply}
        />
      }
    >
      <RiseView y={15} duration={450} curve="css">
        <TitleBlock title="Move students" subtitle="Promote, retain, or graduate students safely." />
      </RiseView>
      <SelectField label="From class" value={sourceClass} options={classes} onChange={setSourceClass} />
      <SelectField label="Action" value={action} options={['Promote', 'Retain', 'Graduate']} onChange={setAction} />
      {action !== 'Graduate' ? (
        <SelectField label="Destination class" value={destClass} options={classes} onChange={setDestClass} />
      ) : null}

      <Subtitle
        title="Class list"
        actionLabel="Select all"
        onAction={() => setSelectedIds(studentsInClass.map((s) => s.id))}
      />
      {studentsInClass.length === 0 ? (
        <Note text="No students found in this class." />
      ) : (
        studentsInClass.map((st, idx) => (
          <StaggerItem key={st.id} family="scroll" index={idx} triggerKey={sourceClass}>
            <CheckboxRow
              label={`${st.full_name} (@${st.username})`}
              checked={selectedIds.includes(st.id)}
              onChange={() => toggleId(st.id)}
            />
          </StaggerItem>
        ))
      )}
    </ScreenFrame>
  );
};

// Exact 8 templates from visual.js lines 3-4 & v9.css lines 139-146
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
      // Exact pop keyframe: .68 -> 1.1 @ .55 -> 1 over 400ms CSS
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

  return (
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
      {/* Floating "Correct" pill badge on top-right of selected option (v9.css line 162: rise 320ms CSS) */}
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
  );
}

export const QuestionComposeView: React.FC<{
  title: string;
  initial?: Partial<ExamQuestion>;
  onSave: (q: Partial<ExamQuestion>) => Promise<void>;
}> = ({ title, initial, onSave }) => {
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
  const [showPassage, setShowPassage] = useState(Boolean(initial?.passage_text));
  const [saving, setSaving] = useState(false);

  // Formula builder modal state (exact V11 visual.js 8-template sheet)
  const [fxOpen, setFxOpen] = useState(false);
  const [fxTarget, setFxTarget] = useState<ComposeTarget>('stem');
  const [fxIdx, setFxIdx] = useState(0);
  const [fxValues, setFxValues] = useState<string[]>(FORMULA_TEMPLATES[0].examples);

  // V11 visual.js line 164 (#fxDisplay rescale .9, op .2 -> 1 over 300ms JS)
  const fxDisplayProg = useSharedValue(1);
  // V11 visual.js line 194 (inserted formula pop .68 -> 1.08 @ .70 -> 1 over 380ms JS)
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
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.72,
      base64: true,
    });
    const asset = !res.canceled ? res.assets?.[0] : null;
    if (asset?.base64) {
      const mime = asset.mimeType || 'image/jpeg';
      setImageUrl(`data:${mime};base64,${asset.base64}`);
    } else if (asset?.uri) {
      setImageUrl(asset.uri);
    }
  };

  const handleSave = async () => {
    if (!stem.trim() || !optA.trim() || !optB.trim()) {
      showToast('Enter a question stem and at least options A and B.');
      return;
    }
    setSaving(true);
    try {
      await onSave({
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
      });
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

  return (
    <ScreenFrame
      header={<TopBar title={title} bordered />}
      footer={
        <PrimaryButton
          title={saving ? 'Saving...' : 'Save'}
          icon="check"
          loading={saving}
          onPress={handleSave}
        />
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
          <Pressable
            onPress={pickDiagram}
            accessibilityRole="button"
            style={[styles.editorToolBtn, { backgroundColor: colors.wash }]}
          >
            <Icon name="camera" size={16} color={colors.ink} />
            <Text style={[styles.editorToolText, { color: colors.ink }]}>Image</Text>
          </Pressable>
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
          <TextField
            label="Answer explanation · Optional"
            multiline
            value={explanation}
            onChangeText={setExplanation}
            placeholder="Why is the key correct?"
          />
        </>
      ) : null}

      {/* Visual 8-Template Formula Builder Sheet (visual.js lines 140-147, M056 210ms dimmer fade) */}
      <BottomSheet
        visible={fxOpen}
        title="Formula builder"
        dimmerInMs={210}
        onClose={() => setFxOpen(false)}
      >
        <View style={styles.fxTypes}>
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
                    j === 7 ? { fontSize: 12 } : null,
                    { color: active ? colors.paper : colors.ink },
                  ]}
                >
                  {tpl.symbol}
                </Text>
              </Pressable>
            );
          })}
        </View>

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
    flex: 1,
    flexDirection: 'row',
    gap: 10,
  },
  scoreNum: {
    fontFamily: fonts.bold,
    fontSize: 18,
    fontVariant: ['tabular-nums'],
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
    gap: 4,
    paddingTop: 6,
  },
  fxTypeBtn: {
    flex: 1,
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
