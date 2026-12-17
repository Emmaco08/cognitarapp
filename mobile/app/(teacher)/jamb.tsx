import React, { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createJambExam, fetchExams, fetchJambCatalog, fetchJambTopics } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  BottomSheet, Cell, Deck, Gap, GlassFormSkeleton, GlassListSkeleton, Icon, Note, PrimaryButton,
  ScreenFrame, SecondaryButton, SelectField, Subtitle, TextField, TitleBlock, TopBar,
} from '../../src/components/ui';
import { RiseView } from '../../src/motion/v11Motion';

type Paper = Parameters<typeof createJambExam>[0] & { topicName?: string };

export default function TeacherJambBuilderScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const showToast = useUiStore((s) => s.showToast);
  const catalogQ = useQuery({ queryKey: ['jamb-catalog'], queryFn: fetchJambCatalog });
  const examsQ = useQuery({ queryKey: ['teacher-exams'], queryFn: () => fetchExams() });

  const [mode, setMode] = useState('full_mock');
  const [title, setTitle] = useState('JAMB UTME Practice Mock');
  const titleEdited = useRef(false);
  const [targetClass, setTargetClass] = useState('');
  const [picked, setPicked] = useState<string[] | null>(null);
  const [singleSubject, setSingleSubject] = useState('');
  const [topicId, setTopicId] = useState<number | null>(null);
  const [topicOpen, setTopicOpen] = useState(false);
  const [duration, setDuration] = useState('120');
  const [review, setReview] = useState<Paper | null>(null);
  const [creating, setCreating] = useState(false);
  const submitLock = useRef(false);

  // The catalog is already scoped to the teacher's assignment. Don't append all school classes.
  const classes = [catalogQ.data?.classes, examsQ.data?.classes, user?.assigned_classes, school?.classes]
    .find((list) => list?.length) ?? [];
  const selectedClass = targetClass || classes[0] || '';
  const subjects = catalogQ.data?.subjects;
  const english = subjects?.find((s) => s.code === 'eng')?.name
    ?? subjects?.find((s) => /^(use of english|english language|english)$/i.test(s.name))?.name;
  const names = useMemo(() => Array.from(new Set(subjects?.map((s) => s.name).filter(Boolean))), [subjects]);
  const defaults = [english, 'Mathematics', 'Biology', 'Chemistry']
    .filter((name): name is string => Boolean(name && names.includes(name)));
  const single = mode === 'subject' || mode === 'topic';
  const full = mode === 'full_mock';
  const list = (picked ?? defaults).filter((s) => names.includes(s));
  const selectedSubjects = single
    ? [singleSubject || list[0] || names[0]].filter((s) => names.includes(s))
    : list;
  const subjectId = subjects?.find((s) => s.name === selectedSubjects[0])?.id ?? 0;
  const topicsQ = useQuery({
    queryKey: ['jamb-topics', subjectId],
    queryFn: () => fetchJambTopics(subjectId),
    enabled: mode === 'topic' && subjectId > 0,
  });
  const topic = mode === 'topic' ? topicsQ.data?.find((t) => t.id === topicId) : undefined;

  const chooseMode = (id: string) => {
    if (id === mode) return;
    if (id === 'full_mock') {
      if (english && !list.includes(english)) {
        // Preserve the teacher's choices rather than silently replacing the fourth subject.
        if (list.length === 4) {
          showToast('Remove one subject first to make room for English.');
          return;
        }
        setPicked([english, ...list]);
      }
      setDuration('120');
    } else if (id === 'subject') setDuration('60');
    if (!titleEdited.current) {
      const label = catalogQ.data?.modes.find((m) => m.id === id)?.label;
      if (label) setTitle(id === 'full_mock' ? 'JAMB UTME Practice Mock' : label);
    }
    setMode(id);
    setTopicId(null);
  };

  const toggleSubject = (name: string) => {
    if (single) {
      setSingleSubject(name);
      setTopicId(null);
    } else if (list.includes(name)) {
      if (!full || name !== english) setPicked(list.filter((s) => s !== name));
    } else if (list.length === 4) {
      showToast('Remove a subject first. You can choose up to four.');
    } else {
      setPicked([...list, name]);
    }
  };

  const reviewPaper = () => {
    const mins = Number(duration);
    if (!title.trim()) return showToast('Enter a title for this paper.');
    if (!classes.includes(selectedClass)) return showToast('Choose an assigned class.');
    if (!Number.isInteger(mins) || mins < 5 || mins > 240) return showToast('Enter 5 to 240 whole minutes.');
    if (!selectedSubjects.length) return showToast('Choose a subject.');
    if (full && (!english || !selectedSubjects.includes(english) || selectedSubjects.length !== 4)) {
      return showToast('Choose English and three more subjects for a full mock.');
    }
    if (mode === 'topic' && !topic) return showToast('Choose a topic for the drill.');
    setReview({
      title: title.trim(),
      target_class: selectedClass,
      mode,
      subjects: selectedSubjects,
      topic_id: topic?.id,
      topicName: topic?.name,
      duration_minutes: mins,
    });
  };

  const handleCreate = async () => {
    if (!review || submitLock.current) return;
    submitLock.current = true;
    setCreating(true);
    try {
      const res = await createJambExam(review, user?.role);
      setReview(null);
      void queryClient.invalidateQueries({ queryKey: ['teacher-exams'] });
      if (!res.exam.id) {
        showToast('Check Papers for the new exam before trying again.');
        router.replace('/(teacher)/(tabs)/papers');
        return;
      }
      showToast('JAMB paper created');
      router.replace({ pathname: '/(teacher)/paper', params: { examId: String(res.exam.id) } } as any);
    } catch (err: any) {
      setReview(null);
      showToast(err?.message || 'Unable to build JAMB paper.');
    } finally {
      submitLock.current = false;
      setCreating(false);
    }
  };

  const loading = catalogQ.isLoading && !catalogQ.data;

  return (
    <ScreenFrame
      header={<TopBar title="JAMB CBT builder" />}
      refreshing={catalogQ.isFetching && !loading}
      onRefresh={() => {
        void catalogQ.refetch();
        void examsQ.refetch();
      }}
      footer={
        <PrimaryButton
          title="Review paper"
          icon="arrow-right"
          disabled={!classes.length || !names.length || creating || !catalogQ.data}
          onPress={reviewPaper}
        />
      }
      keyboardAware
    >
      <TitleBlock title="Build a paper" subtitle="Choose a format, then review it before it goes live." />
      {loading ? (
        <GlassFormSkeleton label="Loading JAMB paper options" />
      ) : !names.length ? (
        <Note
          title="Subject list unavailable"
          text={catalogQ.isError || catalogQ.isPaused ? "We couldn't load the JAMB bank." : 'There are no published JAMB subjects yet.'}
        >
          <SecondaryButton title="Try again" onPress={() => void catalogQ.refetch()} />
        </Note>
      ) : (
        <>
          <View style={styles.modeGrid}>
            {catalogQ.data?.modes.map((m) => {
              const active = m.id === mode;
              const fg = active ? colors.paper : colors.ink;
              return (
                <Pressable
                  key={m.id}
                  onPress={() => chooseMode(m.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active }}
                  style={({ pressed }) => [
                    styles.modeCard,
                    { backgroundColor: active ? colors.ink : colors.wash, opacity: pressed ? 0.8 : 1 },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.modeTitle, { color: fg }]}>{m.label}</Text>
                    <Text style={[styles.modeDesc, { color: active ? colors.paper : colors.muted }]}>{m.description}</Text>
                  </View>
                  {active ? <Icon name="check" color={fg} size={18} /> : null}
                </Pressable>
              );
            })}
          </View>

          <TextField label="Paper title" value={title} onChangeText={(v) => { titleEdited.current = true; setTitle(v); }} />
          {classes.length ? (
            <SelectField label="Target class" value={selectedClass} options={classes} onChange={setTargetClass} />
          ) : (
            <Note text="Ask your school administrator to assign a class." />
          )}
          <TextField label="Duration (minutes)" keyboardType="numeric" value={duration} onChangeText={setDuration} />
          <Gap size={12} />
          <Subtitle title={single ? 'Choose one subject' : `Subjects (${list.length}/4)`} />
          <View style={styles.subjectWrap}>
            {names.map((name) => {
              const on = selectedSubjects.includes(name);
              const required = full && name === english;
              return (
                <Pressable
                  key={name}
                  accessibilityRole={single ? 'radio' : 'checkbox'}
                  accessibilityLabel={required ? `${name}, required` : name}
                  accessibilityState={{ checked: on, disabled: required }}
                  disabled={required}
                  onPress={() => toggleSubject(name)}
                  style={[styles.subPill, { backgroundColor: on ? colors.ink : colors.wash }]}
                >
                  {required ? <Icon name="lock" size={13} color={colors.paper} /> : null}
                  <Text style={[styles.subText, { color: on ? colors.paper : colors.ink }]}>{name}</Text>
                </Pressable>
              );
            })}
          </View>
          <Gap size={10} />
          {full ? <Note text={english ? 'English is required. Select three other subjects.' : 'English is unavailable. Choose a different format.'} /> : null}
          {mode === 'topic' ? (
            <RiseView key={subjectId} y={9} duration={260} curve="css">
              {topicsQ.isLoading ? (
                <GlassListSkeleton rows={1} showAvatar={false} label="Loading topics" />
              ) : topicsQ.isError || topicsQ.isPaused ? (
                <Note text="We couldn't load the topic list.">
                  <SecondaryButton title="Try again" onPress={() => void topicsQ.refetch()} />
                </Note>
              ) : topicsQ.data?.length ? (
                <Deck>
                  <Cell title="Topic" subtitle={topic?.name || 'Choose a topic'} onPress={() => setTopicOpen(true)} />
                </Deck>
              ) : (
                <Note text="No topics available. Choose another subject or use Subject Practice." />
              )}
            </RiseView>
          ) : null}
        </>
      )}

      <BottomSheet visible={topicOpen} title="Choose a topic" onClose={() => setTopicOpen(false)}>
        {topicsQ.data?.map((item, index) => (
          <Cell key={item.id} title={item.name} subtitle={`${item.count} questions available`} borderTop={index > 0}
            onPress={() => { setTopicId(item.id); setTopicOpen(false); }} />
        ))}
      </BottomSheet>

      <BottomSheet visible={!!review} dismissible={!creating} title="Review paper" onClose={() => setReview(null)}>
        {review ? (
          <>
            <Text style={[styles.reviewTitle, { color: colors.ink }]}>{review.title}</Text>
            <Text style={[styles.reviewBody, { color: colors.muted }]}>
              {`${catalogQ.data?.modes.find((m) => m.id === review.mode)?.label || 'JAMB'}\n${review.target_class} · ${review.duration_minutes} min\n${review.subjects.join(', ')}`}
              {review.topicName ? `\nTopic: ${review.topicName}` : ''}
            </Text>
            {review.topicName ? <Note plain text="If the topic has too few questions, the bank fills the rest from the same subject." /> : null}
            <Note title="Students can start immediately" text="This paper goes live as soon as you create it. Results are released on submission." />
            <PrimaryButton title="Create live paper" icon="check" loading={creating} onPress={handleCreate} />
            <Gap size={10} />
            <SecondaryButton title="Keep editing" disabled={creating} onPress={() => setReview(null)} />
          </>
        ) : null}
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  modeGrid: { gap: 8 },
  modeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 18,
    paddingHorizontal: 15,
    paddingVertical: 13,
  },
  modeTitle: { fontFamily: fonts.bold, fontSize: 15 },
  modeDesc: { fontFamily: fonts.medium, fontSize: 12.5, marginTop: 3, lineHeight: 18 },
  subjectWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  subPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '100%',
    minHeight: 44,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 13,
  },
  subText: { fontFamily: fonts.semibold, fontSize: 13, flexShrink: 1 },
  reviewTitle: { fontFamily: fonts.bold, fontSize: 19, letterSpacing: -0.5 },
  reviewBody: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 22, marginTop: 6 },
});
