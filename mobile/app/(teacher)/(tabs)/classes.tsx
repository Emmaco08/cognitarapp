import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchExams, fetchTeacherStudents } from '../../../src/api';
import { useAuthStore } from '../../../src/stores/authStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import { canTeacherRegisterStudent } from '../../../src/utils/rbac';
import {
  Avatar,
  Cell,
  CircleButton,
  Gap,
  Note,
  PageHead,
  ScreenFrame,
  SecondaryButton,
  Subtitle,
  Tag,
  TextField,
  TourTarget,
} from '../../../src/components/ui';
import { SignatureMotif } from '../../../src/components/art/SignatureMotif';

export default function TeacherClassesScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);

  const [selectedClass, setSelectedClass] = useState<string>('');
  const [search, setSearch] = useState('');

  const studentsQ = useQuery({
    queryKey: ['teacher-students'],
    queryFn: () => fetchTeacherStudents(),
  });
  const examsQ = useQuery({
    queryKey: ['teacher-exams'],
    queryFn: () => fetchExams(),
  });

  const classes = useMemo(() => {
    const list = studentsQ.data?.classes?.length
      ? studentsQ.data.classes
      : user?.assigned_classes?.length
      ? user.assigned_classes
      : ['SS 3', 'SS 2', 'SS 1'];
    return list;
  }, [studentsQ.data, user]);

  const activeClass = selectedClass || classes[0] || 'SS 3';
  const students = useMemo(() => {
    const all = studentsQ.data?.students ?? [];
    const q = search.trim().toLowerCase();
    return all.filter((s) => {
      if (s.class_name && s.class_name !== activeClass) return false;
      if (!q) return true;
      return `${s.full_name} ${s.username} ${s.specialisation || ''}`.toLowerCase().includes(q);
    });
  }, [studentsQ.data, activeClass, search]);

  const papersInClass = (examsQ.data?.exams ?? []).filter((e) => e.target_class === activeClass);
  const allowAdd = canTeacherRegisterStudent(user, school) && studentsQ.data?.registration_mode !== 'disabled';

  return (
    <ScreenFrame
      hasBottomNav
      refreshing={studentsQ.isFetching}
      onRefresh={() => {
        studentsQ.refetch();
        examsQ.refetch();
      }}
      header={
        <PageHead
          title="Classes"
          description={school?.school_name || 'Assigned classes'}
          right={
            allowAdd ? (
              <CircleButton
                icon="plus"
                inverted
                accessibilityLabel="Add student"
                onPress={() =>
                  router.push({ pathname: '/(teacher)/add-person', params: { className: activeClass } } as any)
                }
              />
            ) : undefined
          }
        />
      }
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.pills}
      >
        {classes.map((cls) => {
          const active = cls === activeClass;
          return (
            <Pressable
              key={cls}
              onPress={() => setSelectedClass(cls)}
              style={[
                styles.pill,
                { backgroundColor: active ? colors.ink : colors.wash },
              ]}
            >
              <Text style={[styles.pillText, { color: active ? colors.paper : colors.ink }]}>
                {cls}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <TourTarget id="teacher.classes.header">
        <View
          style={[
            styles.courseHeader,
            {
              backgroundColor: colors.heroBg,
              borderColor: colors.heroBorder,
              borderWidth: isDark ? 1 : 0,
            },
          ]}
        >
          <View style={styles.courseMotif} pointerEvents="none">
            <SignatureMotif seedName={activeClass} size={115} color="#ffffff" />
          </View>
          <Text style={styles.courseMicro}>
            {user?.form_class === activeClass ? 'FORM CLASS' : 'TEACHING CLASS'}
          </Text>
          <Text style={styles.courseTitle}>{activeClass}</Text>
          <Text style={styles.courseMeta}>
            {students.length} student{students.length === 1 ? '' : 's'} · {papersInClass.length} paper
            {papersInClass.length === 1 ? '' : 's'}
          </Text>
        </View>
      </TourTarget>

      <Gap size={12} />
      <View style={styles.duo}>
        <SecondaryButton
          title="Analytics"
          icon="chart"
          onPress={() => router.push('/(teacher)/analytics' as any)}
          style={{ flex: 1 }}
        />
        <SecondaryButton
          title="Progression"
          icon="trend"
          onPress={() => router.push('/(teacher)/progression' as any)}
          style={{ flex: 1 }}
        />
      </View>

      <Subtitle title="Students" />
      <TextField
        icon="search"
        value={search}
        onChangeText={setSearch}
        placeholder="Find a student"
        containerStyle={{ marginTop: 4, marginBottom: 8 }}
      />

      {students.length === 0 ? (
        <Note text="No matching students in this class." />
      ) : (
        students.map((st, idx) => (
          <Cell
            key={st.id}
            left={<Avatar name={st.full_name} size={42} />}
            title={st.full_name}
            subtitle={st.specialisation || `@${st.username}`}
            right={st.status === 'pending' ? <Tag label="Pending" /> : undefined}
            borderTop={idx > 0}
            onPress={() =>
              router.push({
                pathname: '/(teacher)/person',
                params: { studentId: String(st.id), name: st.full_name, className: st.class_name || activeClass },
              } as any)
            }
          />
        ))
      )}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  pills: {
    gap: 8,
    paddingBottom: 14,
  },
  pill: {
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: 13,
  },
  pillText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
  },
  courseHeader: {
    borderRadius: 24,
    padding: 20,
    overflow: 'hidden',
    position: 'relative',
  },
  courseMotif: {
    position: 'absolute',
    right: -12,
    top: -4,
    opacity: 0.85,
  },
  courseMicro: {
    color: '#cccccc',
    fontFamily: fonts.monoMedium,
    fontSize: 10.5,
    letterSpacing: 1.1,
  },
  courseTitle: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 28,
    letterSpacing: -1.1,
    marginTop: 6,
  },
  courseMeta: {
    color: '#d1d1d1',
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: 4,
  },
  duo: {
    flexDirection: 'row',
    gap: 10,
  },
});
