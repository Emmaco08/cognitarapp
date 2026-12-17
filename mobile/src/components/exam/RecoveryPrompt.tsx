import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ExamItem, StudentDashboardData } from '../../api/types';
import { useAuthStore } from '../../stores/authStore';
import { savedExamHint, useSittingStore } from '../../stores/sittingStore';
import { useTheme } from '../../theme/ThemeContext';
import { fonts } from '../../theme/tokens';
import { Icon, LinkButton } from '../ui';

type Hint = NonNullable<Awaited<ReturnType<typeof savedExamHint>>>;

// A device record is only a hint. The dashboard must independently confirm
// this account and this same attempt. The briefing performs the server resume.
export function RecoveryPrompt({ data, focused, onResume }: {
  data?: StudentDashboardData;
  focused: boolean;
  onResume: (exam: ExamItem) => void;
}) {
  const { colors } = useTheme();
  const user = useAuthStore(s => s.user);
  const receipt = useSittingStore(s => s.receipt);
  const [hint, setHint] = useState<Hint | null>(null);
  useEffect(() => {
    let current = true;
    setHint(null);
    if (focused && user?.role === 'student') {
      savedExamHint().then(value => { if (current) setHint(value); }).catch(() => {});
    }
    return () => { current = false; };
  }, [user, focused, receipt, data]);

  if (!hint || !user || !data || user.role !== 'student' ||
      data.student.role !== 'student' || data.student.id !== user.id ||
      data.student.username !== user.username || data.school.school_code !== user.school_code ||
      data.student.school_code !== user.school_code) return null;
  const paper = data.active_exams.find(exam => exam.id === hint.examId &&
    exam.attempt_id === hint.attemptId && ['paused', 'in_progress'].includes(exam.attempt_status ?? ''));
  if (!paper) return null;
  return (
    <View style={[styles.card, { backgroundColor: colors.wash }]} testID="exam-recovery">
      <Icon name="clock" size={20} color={colors.ink} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.title, { color: colors.ink }]} numberOfLines={2}>{paper.title}</Text>
        <Text accessibilityLiveRegion="polite" style={[styles.detail, { color: colors.muted }]}>
          {hint.pending
            ? hint.pending + (hint.pending === 1 ? ' answer is' : ' answers are') + ' waiting to sync. Resume to send them to school.'
            : 'Reopen your paper to check the time and return to your last question.'}
        </Text>
        <LinkButton title="Resume saved exam" icon="arrow" onPress={() => onResume(paper)}
          style={{ alignSelf: 'flex-start', marginTop: 4, marginBottom: -6 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 14, flexDirection: 'row', alignItems: 'flex-start', gap: 11, padding: 15, borderRadius: 18 },
  title: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20 },
  detail: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 19, marginTop: 4 },
});
