import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { createJambExam, fetchJambCatalog } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  Gap,
  Note,
  PrimaryButton,
  ScreenFrame,
  SelectField,
  Subtitle,
  TextField,
  TitleBlock,
  TopBar,
} from '../../src/components/ui';

export default function TeacherJambBuilderScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const showToast = useUiStore((s) => s.showToast);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['jamb-catalog'],
    queryFn: fetchJambCatalog,
  });

  const classes = school?.classes?.length ? school.classes : ['SS 3', 'SS 2', 'SS 1'];
  const modes = data?.modes ?? [];
  const catalogSubjects = data?.subjects?.length
    ? data.subjects.map((s) => s.name)
    : ['Use of English', 'Mathematics', 'Biology', 'Chemistry', 'Physics', 'Economics', 'Government'];

  const [mode, setMode] = useState('full_mock');
  const [title, setTitle] = useState('JAMB UTME Practice Mock');
  const [targetClass, setTargetClass] = useState(classes[0]);
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([
    'Use of English',
    'Mathematics',
    'Biology',
    'Chemistry',
  ]);
  const [duration, setDuration] = useState('120');
  const [creating, setCreating] = useState(false);

  const toggleSubject = (name: string) => {
    setSelectedSubjects((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  };

  const handleCreate = async () => {
    if (!title.trim() || selectedSubjects.length === 0) {
      showToast('Enter a title and choose at least one subject.');
      return;
    }
    setCreating(true);
    try {
      const res = await createJambExam(
        {
          title: title.trim(),
          target_class: targetClass,
          mode,
          subjects: selectedSubjects,
          duration_minutes: Math.max(10, Number(duration) || 120),
        },
        user?.role
      );
      showToast('JAMB CBT paper created');
      router.replace({ pathname: '/(teacher)/paper', params: { examId: String(res.exam.id) } } as any);
    } catch (err: any) {
      showToast(err?.message || 'Unable to build JAMB paper.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="JAMB CBT builder" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
      footer={
        <PrimaryButton
          title={creating ? 'Building...' : 'Build JAMB paper'}
          icon="layers"
          loading={creating}
          onPress={handleCreate}
        />
      }
      keyboardAware
    >
      <TitleBlock
        title="Standardised JAMB CBT"
        subtitle="Build a full 4-subject UTME mock, subject drill, or custom timed paper."
      />

      <Subtitle title="Exam format" />
      <View style={styles.modeGrid}>
        {modes.map((m) => {
          const active = m.id === mode;
          return (
            <Pressable
              key={m.id}
              onPress={() => {
                setMode(m.id);
                if (m.id === 'full_mock') setDuration('120');
                else if (m.id === 'subject') setDuration('60');
              }}
              style={[
                styles.modeCard,
                {
                  backgroundColor: active ? colors.ink : colors.wash,
                  borderColor: active ? colors.ink : colors.rule,
                },
              ]}
            >
              <Text style={[styles.modeTitle, { color: active ? colors.paper : colors.ink }]}>
                {m.label}
              </Text>
              <Text style={[styles.modeDesc, { color: active ? colors.paper : colors.muted }]}>
                {m.description}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <TextField label="Paper title" value={title} onChangeText={setTitle} />
      <SelectField label="Target class" value={targetClass} options={classes} onChange={setTargetClass} />
      <TextField
        label="Duration (minutes)"
        keyboardType="numeric"
        value={duration}
        onChangeText={setDuration}
      />

      <Subtitle title={`Subjects (${selectedSubjects.length} selected)`} />
      <View style={styles.subjectWrap}>
        {catalogSubjects.map((sub) => {
          const on = selectedSubjects.includes(sub);
          return (
            <Pressable
              key={sub}
              onPress={() => toggleSubject(sub)}
              style={[
                styles.subPill,
                {
                  backgroundColor: on ? colors.ink : colors.wash,
                  borderColor: on ? colors.ink : colors.rule,
                },
              ]}
            >
              <Text style={[styles.subText, { color: on ? colors.paper : colors.ink }]}>{sub}</Text>
            </Pressable>
          );
        })}
      </View>
      <Gap size={10} />
      <Note text="Full JAMB mocks pair Use of English (60 questions) with 3 subjects (40 questions each) and top up seamlessly when a year bank is short." />
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  modeGrid: {
    gap: 8,
  },
  modeCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 15,
  },
  modeTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
  },
  modeDesc: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    marginTop: 3,
    lineHeight: 18,
  },
  subjectWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  subPill: {
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 13,
    borderWidth: 1,
  },
  subText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
});
