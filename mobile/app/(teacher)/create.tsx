import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createRegularExam, fetchExamDetail, fetchExams, updateExam } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  Deck,
  Gap,
  GlassFormSkeleton,
  Icon,
  Note,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  SelectField,
  Subtitle,
  TextField,
  TitleBlock,
  ToggleRow,
  TopBar,
} from '../../src/components/ui';
import { RiseView } from '../../src/motion/v11Motion';

const CALC_LABELS = ['None', 'Simple', 'Scientific'] as const;
const RELEASE_LABELS = ['Hold for review', 'Release after submission'] as const;
const ANTI_CHEAT_PROFILES = ['Standard (Medium)', 'Strict', 'Low', 'Off (None)'] as const;

function calcLabelFromType(type?: string | null): (typeof CALC_LABELS)[number] {
  const t = String(type || '').toLowerCase();
  if (t === 'scientific') return 'Scientific';
  if (t === 'basic' || t === 'simple') return 'Simple';
  return 'None';
}

function calcTypeFromLabel(label: string): 'none' | 'basic' | 'scientific' {
  if (label === 'Scientific') return 'scientific';
  if (label === 'Simple') return 'basic';
  return 'none';
}

function profileFromLabel(label: string): 'strict' | 'medium' | 'low' | 'none' {
  if (label === 'Strict') return 'strict';
  if (label === 'Low') return 'low';
  if (label === 'Off (None)') return 'none';
  return 'medium';
}

function labelFromProfile(profile?: string | null): (typeof ANTI_CHEAT_PROFILES)[number] {
  const p = String(profile || '').toLowerCase();
  if (p === 'strict' || p === 'high') return 'Strict';
  if (p === 'low' || p === 'relaxed') return 'Low';
  if (p === 'none' || p === 'off') return 'Off (None)';
  return 'Standard (Medium)';
}

export default function TeacherCreateExamScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ examId?: string }>();
  const examId = Number(params.examId || 0);
  const isEditing = examId > 0;

  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const showToast = useUiStore((s) => s.showToast);

  const metaQ = useQuery({
    queryKey: ['teacher-exams'],
    queryFn: () => fetchExams(),
  });

  const detailQ = useQuery({
    queryKey: ['exam-detail', examId],
    queryFn: () => fetchExamDetail(examId),
    enabled: isEditing,
  });

  // Real school/teacher classes only (ZERO hardcoded fake classes)
  const classes = useMemo(() => {
    const set = new Set<string>();
    (metaQ.data?.classes ?? []).forEach((c) => c && set.add(c));
    (user?.assigned_classes ?? []).forEach((c) => c && set.add(c));
    (school?.classes ?? []).forEach((c) => c && set.add(c));
    if (detailQ.data?.exam?.target_class) set.add(detailQ.data.exam.target_class);
    return Array.from(set);
  }, [metaQ.data?.classes, user?.assigned_classes, school?.classes, detailQ.data?.exam?.target_class]);

  const subjectCatalog = useMemo(() => {
    const set = new Set<string>();
    (metaQ.data?.subjects ?? []).forEach((s) => s.name && set.add(s.name));
    if (user?.subject_specialty) set.add(user.subject_specialty);
    if (detailQ.data?.exam?.subject) set.add(detailQ.data.exam.subject);
    return Array.from(set);
  }, [metaQ.data?.subjects, user?.subject_specialty, detailQ.data?.exam?.subject]);

  const schoolPolicy = metaQ.data?.school_policy ?? {};
  const schoolWarnLimit = Number(schoolPolicy?.max_warnings ?? 5);

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState(user?.subject_specialty || '');
  const [customSubject, setCustomSubject] = useState('');
  const [targetClass, setTargetClass] = useState('');
  const [track, setTrack] = useState('General');
  const [duration, setDuration] = useState('30');
  const [calcLabel, setCalcLabel] = useState<string>('Simple');
  const [releaseLabel, setReleaseLabel] = useState<string>(RELEASE_LABELS[0]);
  const [shuffleQs, setShuffleQs] = useState(true);
  const [shuffleOpts, setShuffleOpts] = useState(true);
  const [warningsFoldOpen, setWarningsFoldOpen] = useState(false);
  const [warningLimit, setWarningLimit] = useState('');
  const [antiCheatLabel, setAntiCheatLabel] = useState<string>(ANTI_CHEAT_PROFILES[0]);
  const [saving, setSaving] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  // Hydrate defaults for New Exam once metadata arrives
  useEffect(() => {
    if (isEditing) return;
    if (classes.length > 0 && !targetClass) {
      setTargetClass(classes[0]);
    }
    if (subjectCatalog.length > 0 && !subject) {
      setSubject(subjectCatalog[0]);
    }
  }, [isEditing, classes, subjectCatalog, targetClass, subject]);

  // Hydrate existing exam settings when editing
  useEffect(() => {
    if (!isEditing || hydrated || !detailQ.data?.exam) return;
    const ex = detailQ.data.exam;
    setTitle(ex.title || '');
    setSubject(ex.subject || '');
    setTargetClass(ex.target_class || classes[0] || '');
    setTrack(ex.specialisation && ex.specialisation !== 'All' ? ex.specialisation : 'General');
    setDuration(String(ex.duration_minutes || 30));
    setCalcLabel(calcLabelFromType(ex.calculator_type || (ex.allow_calculator ? 'basic' : 'none')));
    setReleaseLabel(ex.show_result_immediately ? RELEASE_LABELS[1] : RELEASE_LABELS[0]);
    setShuffleQs(ex.shuffle_questions !== false);
    setShuffleOpts(ex.shuffle_options !== false);
    setWarningLimit(ex.max_warnings ? String(ex.max_warnings) : '');
    setAntiCheatLabel(labelFromProfile(ex.anti_cheating_profile));
    setHydrated(true);
  }, [isEditing, hydrated, detailQ.data?.exam, classes]);

  // Real tracks for selected class
  const trackOptions = useMemo(() => {
    const specMap = metaQ.data?.specialisations_by_class ?? school?.specialisations_by_class ?? {};
    const forClass = targetClass && Array.isArray(specMap[targetClass]) ? specMap[targetClass] : [];
    const cleaned = forClass.map(String).filter((t) => t && t.toLowerCase() !== 'all' && t.toLowerCase() !== 'general');
    return ['General', ...Array.from(new Set(cleaned))];
  }, [metaQ.data?.specialisations_by_class, school?.specialisations_by_class, targetClass]);

  useEffect(() => {
    if (track && !trackOptions.includes(track)) {
      setTrack('General');
    }
  }, [track, trackOptions]);

  const effectiveSubject = subject === 'Other / Custom' ? customSubject.trim() : subject.trim();

  const handleSave = async () => {
    const mins = Number(duration);
    const parsedWarn = warningLimit.trim() ? Number(warningLimit) : schoolWarnLimit;
    if (!title.trim()) {
      showToast('Enter an exam title.');
      return;
    }
    if (!targetClass) {
      showToast('No classes are assigned to your account yet. Contact your school admin.');
      return;
    }
    if (!Number.isInteger(mins) || mins < 1 || mins > 600) {
      showToast('Duration must be between 1 and 600 minutes.');
      return;
    }
    if (!Number.isInteger(parsedWarn) || parsedWarn < 0) {
      showToast('Enter a valid warning limit.');
      return;
    }

    const calcType = calcTypeFromLabel(calcLabel);
    const immediate = releaseLabel === RELEASE_LABELS[1];
    const specialisation = track || 'General';
    const antiCheating = profileFromLabel(antiCheatLabel);

    setSaving(true);
    try {
      if (isEditing) {
        await updateExam(examId, {
          title: title.trim(),
          subject: effectiveSubject || title.trim(),
          target_class: targetClass,
          specialisation,
          duration_minutes: mins,
          calculator_type: calcType,
          shuffle_questions: shuffleQs,
          shuffle_options: shuffleOpts,
          show_result_immediately: immediate,
          max_warnings: parsedWarn,
          anti_cheating_profile: antiCheating,
        });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['exam-detail', examId] }),
          queryClient.invalidateQueries({ queryKey: ['teacher-exams'] }),
        ]);
        showToast('Exam settings updated');
        router.back();
      } else {
        const res = await createRegularExam(
          {
            title: title.trim(),
            subject: effectiveSubject || title.trim(),
            target_class: targetClass,
            specialisation,
            duration_minutes: mins,
            calculator_type: calcType,
            allow_calculator: calcType !== 'none',
            shuffle_questions: shuffleQs,
            shuffle_options: shuffleOpts,
            show_result_immediately: immediate,
            max_warnings: parsedWarn,
            anti_cheating_profile: antiCheating,
          },
          user?.role
        );
        await queryClient.invalidateQueries({ queryKey: ['teacher-exams'] });
        showToast('Paper created');
        router.replace({ pathname: '/(teacher)/paper', params: { examId: String(res.exam.id) } } as any);
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not save exam.');
    } finally {
      setSaving(false);
    }
  };

  const initialLoading = (metaQ.isLoading && !metaQ.data) || (isEditing && detailQ.isLoading && !detailQ.data);
  const subjectOptions = useMemo(() => {
    const list = [...subjectCatalog];
    if (subject && !list.includes(subject) && subject !== 'Other / Custom') {
      list.unshift(subject);
    }
    return [...list, 'Other / Custom'];
  }, [subjectCatalog, subject]);

  if ((!metaQ.data && (metaQ.isError || metaQ.isPaused)) || (isEditing && !detailQ.data && (detailQ.isError || detailQ.isPaused))) {
    return (
      <ScreenFrame header={<TopBar title={isEditing ? 'Exam settings' : 'New exam'} />}>
        <Note title="Exam settings unavailable" text="We couldn't load the details needed for this paper.">
          <SecondaryButton title="Try again" onPress={() => {
            if (metaQ.isError || metaQ.isPaused) void metaQ.refetch();
            if (isEditing && (detailQ.isError || detailQ.isPaused)) void detailQ.refetch();
          }} />
        </Note>
      </ScreenFrame>
    );
  }

  return (
    <ScreenFrame
      header={<TopBar title={isEditing ? 'Exam settings' : 'New exam'} />}
      footer={
        <PrimaryButton
          title={saving ? (isEditing ? 'Saving...' : 'Creating...') : isEditing ? 'Save changes' : 'Create paper'}
          icon={isEditing ? 'check' : 'arrow-right'}
          loading={saving}
          disabled={initialLoading || (isEditing ? !hydrated : classes.length === 0)}
          onPress={handleSave}
        />
      }
      keyboardAware
    >
      <RiseView y={15} duration={450} curve="css">
        <TitleBlock
          title={isEditing ? 'Paper details' : 'Set up your paper'}
          subtitle={isEditing ? detailQ.data?.exam?.title || 'Update exam settings' : 'Choose who will take this exam.'}
        />
      </RiseView>

      {initialLoading ? (
        <GlassFormSkeleton label="Loading exam settings" />
      ) : (
        <>
          {classes.length === 0 ? (
            <Note
              title="No classes assigned"
              text="Your account does not have any classes configured yet. Ask your school administrator to add classes in School Settings or assign them to your profile."
            />
          ) : null}

          <TextField
            label="Exam title"
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. Midterm assessment"
          />

          {subjectCatalog.length > 0 ? (
            <>
              <SelectField
                label="Subject"
                value={subject || subjectOptions[0]}
                options={subjectOptions}
                onChange={setSubject}
              />
              {subject === 'Other / Custom' ? (
                <TextField
                  label="Custom subject name"
                  value={customSubject}
                  onChangeText={setCustomSubject}
                  placeholder="e.g. Agricultural Science"
                />
              ) : null}
            </>
          ) : (
            <TextField
              label="Subject"
              value={subject}
              onChangeText={setSubject}
              placeholder="e.g. Mathematics"
            />
          )}

          {classes.length > 0 ? (
            <View style={styles.duo}>
              <View style={{ flex: 1 }}>
                <SelectField
                  label="Class"
                  value={targetClass || classes[0]}
                  options={classes}
                  onChange={setTargetClass}
                />
              </View>
              <View style={{ flex: 1 }}>
                <SelectField
                  label="Track"
                  value={track}
                  options={trackOptions}
                  onChange={setTrack}
                />
              </View>
            </View>
          ) : null}

          <Subtitle title="Exam rules" style={{ marginTop: 22 }} />
          <View style={styles.duo}>
            <View style={{ flex: 1 }}>
              <TextField
                label="Minutes"
                keyboardType="numeric"
                value={duration}
                onChangeText={setDuration}
                placeholder="30"
              />
            </View>
            <View style={{ flex: 1 }}>
              <SelectField
                label="Calculator"
                value={calcLabel}
                options={[...CALC_LABELS]}
                onChange={setCalcLabel}
              />
            </View>
          </View>

          <SelectField
            label="Results"
            value={releaseLabel}
            options={[...RELEASE_LABELS]}
            onChange={setReleaseLabel}
          />

          <Gap size={12} />
          <Deck>
            <ToggleRow
              title="Shuffle questions"
              subtitle="Randomise question order per student"
              value={shuffleQs}
              onChange={setShuffleQs}
            />
            <ToggleRow
              title="Shuffle answer choices"
              subtitle="Randomise A-D option order per sitting"
              value={shuffleOpts}
              onChange={setShuffleOpts}
              borderTop
            />
          </Deck>

          {/* Exact V11 collapsible Focus warnings fold */}
          <Pressable
            onPress={() => setWarningsFoldOpen((v) => !v)}
            accessibilityState={{ expanded: warningsFoldOpen }}
            accessibilityRole="button"
            style={[styles.foldHead, { borderColor: colors.rule, backgroundColor: colors.wash }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[styles.foldTitle, { color: colors.ink }]}>Focus warnings</Text>
              <Text style={[styles.foldSub, { color: colors.muted }]}>
                Limit: {warningLimit.trim() || `${schoolWarnLimit} (school policy)`} · {antiCheatLabel}
              </Text>
            </View>
            <Icon name={warningsFoldOpen ? 'chevron-up' : 'chevron-down'} size={17} color={colors.muted} />
          </Pressable>

          {warningsFoldOpen ? (
            <View style={[styles.foldBody, { borderColor: colors.rule }]}>
              <TextField
                label={`Limit · Leave blank for school policy (${schoolWarnLimit})`}
                keyboardType="numeric"
                value={warningLimit}
                onChangeText={setWarningLimit}
                placeholder={String(schoolWarnLimit)}
              />
              <SelectField
                label="Anti-cheating profile"
                value={antiCheatLabel}
                options={[...ANTI_CHEAT_PROFILES]}
                onChange={setAntiCheatLabel}
              />
              <Text style={[styles.hintLine, { color: colors.muted }]}>
                Switching away during the exam uses a warning.
              </Text>
            </View>
          ) : null}

          {!isEditing ? (
            <Text style={[styles.hintLine, { color: colors.muted, marginTop: 14 }]}>
              Your first section will be ready when you add questions. You can start the exam after reviewing it.
            </Text>
          ) : null}
        </>
      )}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  duo: {
    flexDirection: 'row',
    gap: 10,
  },
  foldHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 13,
    marginTop: 14,
  },
  foldTitle: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    letterSpacing: -0.2,
  },
  foldSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 2,
  },
  foldBody: {
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingBottom: 14,
    marginTop: 8,
  },
  hintLine: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    lineHeight: 19,
    marginTop: 8,
  },
});
