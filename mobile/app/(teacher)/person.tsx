import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchResults } from '../../src/api';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  Avatar,
  Cell,
  Gap,
  Note,
  ScreenFrame,
  SecondaryButton,
  Subtitle,
  Tag,
  TopBar,
} from '../../src/components/ui';

export default function TeacherPersonDetailScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ studentId?: string; name?: string; className?: string }>();
  const studentName = params.name || 'Student';
  const className = params.className || 'Class';

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['portal-results', 'teacher'],
    queryFn: () => fetchResults(),
  });

  const attempts = (data?.results ?? []).filter(
    (r) => r.student_id === Number(params.studentId) || r.student_name === studentName
  );

  return (
    <ScreenFrame
      header={<TopBar title="Student profile" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
    >
      <View style={[styles.card, { backgroundColor: colors.wash, borderColor: colors.rule }]}>
        <Avatar name={studentName} size={52} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.name, { color: colors.ink }]}>{studentName}</Text>
          <Text style={[styles.sub, { color: colors.muted }]}>{className}</Text>
        </View>
      </View>

      <Subtitle title="Exam results" />
      {attempts.length === 0 ? (
        <Note text="No exam attempts recorded yet." />
      ) : (
        attempts.map((a, idx) => (
          <Cell
            key={a.attempt_id}
            icon="doc"
            title={a.exam_title}
            subtitle={`${a.score} of ${a.total_questions} correct`}
            right={<Tag label={`${Math.round(a.percentage)}%`} />}
            borderTop={idx > 0}
          />
        ))
      )}

      <Gap size={16} />
      <SecondaryButton
        title="Class progression"
        icon="trend"
        onPress={() => router.push('/(teacher)/progression' as any)}
      />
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
});
