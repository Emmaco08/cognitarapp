import React, { useMemo, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import * as Print from 'expo-print';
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
  Avatar,
  BarChart,
  BottomSheet,
  Cell,
  CheckboxRow,
  CircleButton,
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

export const LiveSupportView: React.FC<{ roleScope: 'teacher' | 'admin' }> = ({ roleScope }) => {
  const { colors, isDark } = useTheme();
  const showToast = useUiStore((s) => s.showToast);
  const [filterIdx, setFilterIdx] = useState(0);
  const [selected, setSelected] = useState<LiveSessionItem | null>(null);
  const [customMinutes, setCustomMinutes] = useState('5');
  const [busyAction, setBusyAction] = useState(false);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['live-support', roleScope],
    queryFn: () => fetchLiveSupport(),
    refetchInterval: 10000,
  });

  const sessions = data?.sessions ?? [];
  const filtered = useMemo(() => {
    return sessions.filter((s) => {
      if (filterIdx === 1) return s.is_paused;
      if (filterIdx === 2) return Boolean(s.resume_requested);
      if (filterIdx === 3) return s.warnings_count > 0;
      return true;
    });
  }, [sessions, filterIdx]);

  const allPaused = sessions.length > 0 && sessions.every((s) => s.is_paused);

  const runAction = async (
    action: Parameters<typeof sendSupportAction>[0]['action'],
    attemptId?: number,
    minutes?: number
  ) => {
    setBusyAction(true);
    try {
      await sendSupportAction({ action, attempt_id: attemptId, minutes });
      showToast('Session updated');
      setSelected(null);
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
              accessibilityLabel="Refresh"
              onPress={() => refetch()}
            />
          }
        />
      }
      refreshing={isFetching}
      onRefresh={() => refetch()}
    >
      <TourTarget id={roleScope === 'admin' ? 'admin.live.banner' : 'teacher.live.hero'}>
        <View
          style={[
            styles.liveHero,
            {
              backgroundColor: colors.heroBg,
              borderColor: colors.heroBorder,
              borderWidth: isDark ? 1 : 0,
            },
          ]}
        >
          <StatusBadge onDark label={allPaused ? 'Sessions paused' : 'Monitoring'} />
          <Text style={styles.liveHeroNum}>
            {sessions.length} active session{sessions.length === 1 ? '' : 's'}
          </Text>
          <Text style={styles.liveHeroSub}>
            {data?.paused_count ?? 0} paused · {data?.resume_requests_count ?? 0} resume requests
          </Text>
          <PrimaryButton
            variant="inverted"
            title={allPaused ? 'Resume all' : 'Pause all'}
            icon={allPaused ? 'play' : 'pause'}
            loading={busyAction}
            onPress={() => runAction(allPaused ? 'resume_all' : 'pause_all')}
            style={{ marginTop: 16 }}
          />
        </View>
      </TourTarget>

      <Gap size={14} />
      <SegmentedTabs
        options={['All', 'Paused', 'Requests', 'Warnings']}
        selectedIndex={filterIdx}
        onChange={setFilterIdx}
      />

      <Gap size={12} />
      {filtered.length === 0 ? (
        <Note text="No matching active exam sessions right now." />
      ) : (
        filtered.map((s, idx) => (
          <Cell
            key={s.attempt_id}
            left={<Avatar name={s.student_name} size={42} />}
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
        ))
      )}

      <BottomSheet
        visible={Boolean(selected)}
        title={selected?.student_name || 'Live session'}
        medallionIcon="activity"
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
                <SecondaryButton
                  key={m}
                  title={`${m > 0 ? '+' : ''}${m} min`}
                  compact
                  onPress={() =>
                    runAction(m > 0 ? 'add_time' : 'subtract_time', selected.attempt_id, Math.abs(m))
                  }
                />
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
                onPress={() => router.push('/(admin)/releases' as any)}
              />
            </TourTarget>
          ) : null}
        </View>
      }
    >
      <TitleBlock title="Score ledger" subtitle={school?.school_name || 'Submitted attempts'} />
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
          <Cell
            key={r.attempt_id}
            left={<Avatar name={r.student_name} size={42} />}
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
        ))
      )}

      <BottomSheet
        visible={Boolean(selectedRow)}
        title={selectedRow?.student_name || 'Script summary'}
        medallionIcon="trophy"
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
      : [
          { name: 'SS 3', average: summary.average_score ?? 0 },
        ];

  const chartData = classBreakdown.slice(0, 6).map((c) => Math.round(c.average || 0));
  const chartLabels = classBreakdown.slice(0, 6).map((c) => String(c.name || '').slice(0, 6));

  return (
    <ScreenFrame
      header={<TopBar title={roleScope === 'admin' ? 'School analytics' : 'Class analytics'} />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
    >
      <TitleBlock
        title={roleScope === 'admin' ? 'Performance overview' : 'Class performance'}
        subtitle={school?.school_name || 'Current term'}
      />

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
        <Panel bordered style={{ marginTop: 12 }}>
          <Subtitle title="Score distribution" style={{ marginTop: 0 }} />
          <BarChart data={chartData} labels={chartLabels} />
        </Panel>
      ) : null}

      <Subtitle title="Breakdown" />
      {classBreakdown.length === 0 ? (
        <Note text="Analytics will populate as students complete exams." />
      ) : (
        classBreakdown.map((c, idx) => (
          <Cell
            key={`${c.name}-${idx}`}
            icon="chart"
            title={c.name}
            subtitle={c.attempts !== undefined ? `${c.attempts} submissions` : 'Class performance'}
            right={<Tag label={`${Math.round(c.average || 0)}%`} />}
            borderTop={idx > 0}
          />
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
      <TitleBlock title="Move students" subtitle="Promote, retain, or graduate students safely." />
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
        studentsInClass.map((st) => (
          <CheckboxRow
            key={st.id}
            label={`${st.full_name} (@${st.username})`}
            checked={selectedIds.includes(st.id)}
            onChange={() => toggleId(st.id)}
          />
        ))
      )}
    </ScreenFrame>
  );
};

const MATH_PALETTE = [
  { label: 'x²', snippet: '$x^{2}$' },
  { label: 'a/b', snippet: '$\\frac{a}{b}$' },
  { label: '√', snippet: '$\\sqrt{x}$' },
  { label: 'π', snippet: '$\\pi$' },
  { label: '°', snippet: '$^{\\circ}$' },
  { label: '±', snippet: '$\\pm$' },
  { label: 'H₂O', snippet: '$\\ce{H2O}$' },
  { label: '→', snippet: '$\\ce{->}$' },
];

export const QuestionComposeView: React.FC<{
  title: string;
  initial?: Partial<ExamQuestion>;
  onSave: (q: Partial<ExamQuestion>) => Promise<void>;
}> = ({ title, initial, onSave }) => {
  const { colors } = useTheme();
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

  const insertSymbol = (snippet: string) => {
    setStem((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${snippet} `);
  };

  const pickDiagram = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.75,
    });
    if (!res.canceled && res.assets?.[0]?.uri) {
      setImageUrl(res.assets[0].uri);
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

  const optionRows = [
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
          title={saving ? 'Saving...' : 'Save question'}
          icon="check"
          loading={saving}
          onPress={handleSave}
        />
      }
      keyboardAware
    >
      <TextField
        label="Question stem"
        multiline
        value={stem}
        onChangeText={setStem}
        placeholder="Write the question..."
      />

      {/* Visual Math & Chemistry Insert Bar */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.mathBar}
      >
        {MATH_PALETTE.map((item) => (
          <Pressable
            key={item.label}
            onPress={() => insertSymbol(item.snippet)}
            style={[styles.mathKey, { backgroundColor: colors.wash, borderColor: colors.rule }]}
          >
            <Text style={[styles.mathKeyText, { color: colors.ink }]}>{item.label}</Text>
          </Pressable>
        ))}
        <Pressable
          onPress={pickDiagram}
          style={[styles.mathKey, { backgroundColor: colors.wash, borderColor: colors.rule }]}
        >
          <Icon name="camera" size={14} color={colors.ink} />
          <Text style={[styles.mathKeyText, { color: colors.ink }]}>Diagram</Text>
        </Pressable>
      </ScrollView>

      {stem.includes('$') || stem.includes('\\') ? (
        <Panel style={{ marginTop: 10 }}>
          <Text style={[styles.previewLabel, { color: colors.muted }]}>LIVE PREVIEW</Text>
          <InlineMathText text={stem} style={[styles.previewBody, { color: colors.ink }]} />
        </Panel>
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

      <Subtitle title="Answer choices (tap letter to set key)" />
      {optionRows.map((row) => {
        const isKey = correct === row.key;
        return (
          <View
            key={row.key}
            style={[
              styles.answerEntry,
              {
                backgroundColor: isKey ? colors.paper : colors.wash,
                borderColor: isKey ? colors.ink : colors.rule,
              },
            ]}
          >
            <Pressable
              onPress={() => setCorrect(row.key)}
              accessibilityRole="radio"
              accessibilityState={{ selected: isKey }}
              style={[
                styles.keyLetterBtn,
                { backgroundColor: isKey ? colors.ink : colors.paper },
              ]}
            >
              <Text style={[styles.keyLetterText, { color: isKey ? colors.paper : colors.ink }]}>
                {row.key}
              </Text>
            </Pressable>
            <View style={{ flex: 1 }}>
              <TextField
                value={row.val}
                onChangeText={row.set}
                placeholder={`Option ${row.key}`}
                containerStyle={{ marginTop: 0 }}
              />
            </View>
          </View>
        );
      })}

      <Gap size={12} />
      <SecondaryButton
        title={showPassage ? 'Hide passage & explanation' : 'Add passage or explanation'}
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
            label="Explanation · Optional"
            multiline
            value={explanation}
            onChangeText={setExplanation}
            placeholder="Why is the key correct?"
          />
        </>
      ) : null}
    </ScreenFrame>
  );
};

const styles = StyleSheet.create({
  liveHero: {
    borderRadius: 26,
    padding: 20,
    marginTop: 8,
  },
  liveHeroNum: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 27,
    letterSpacing: -1.1,
    marginTop: 12,
  },
  liveHeroSub: {
    color: '#d1d1d1',
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: 4,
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
  mathBar: {
    gap: 7,
    paddingTop: 10,
  },
  mathKey: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 37,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  mathKeyText: {
    fontFamily: fonts.monoMedium,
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
    gap: 8,
    padding: 7,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 10,
  },
  keyLetterBtn: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyLetterText: {
    fontFamily: fonts.bold,
    fontSize: 14,
  },
});
