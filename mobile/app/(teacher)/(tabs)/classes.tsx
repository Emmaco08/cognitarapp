import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { fetchExams, fetchTeacherStudents } from '../../../src/api';
import { useAuthStore } from '../../../src/stores/authStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import { canTeacherRegisterStudent } from '../../../src/utils/rbac';
import {
  Avatar,
  BottomSheet,
  Cell,
  CircleButton,
  Icon,
  Note,
  PageHead,
  ScreenFrame,
  SecondaryButton,
  Subtitle,
  Tag,
  TextField,
  TourTarget,
} from '../../../src/components/ui';
import { SignatureWeave } from '../../../src/components/art/SignatureWeave';
import { setNextNavIntent } from '../../../src/motion/navigationIntent';
import { StaggerItem } from '../../../src/motion/v11Motion';

const TRACKS = ['All', 'General', 'Science', 'Arts', 'Commercial'];

export default function TeacherClassesScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);

  const [selectedClass, setSelectedClass] = useState<string>('');
  const [tabEntryNonce, setTabEntryNonce] = useState(0);
  const [trackFilter, setTrackFilter] = useState<string>('All');
  const [trackSheetOpen, setTrackSheetOpen] = useState(false);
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
      : ['SS 3', 'SS 2', 'SS 1', 'JSS 3'];
    return list;
  }, [studentsQ.data, user]);

  const activeClass = selectedClass || classes[0] || 'SS 3';

  const classRoster = useMemo(() => {
    const all = studentsQ.data?.students ?? [];
    return all.filter((s) => !s.class_name || s.class_name === activeClass);
  }, [studentsQ.data, activeClass]);

  const students = useMemo(() => {
    const q = search.trim().toLowerCase();
    return classRoster.filter((s) => {
      const track = (s.specialisation || 'General').trim();
      if (trackFilter !== 'All' && track.toLowerCase() !== trackFilter.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return `${s.full_name} ${s.username} ${track}`.toLowerCase().includes(q);
    });
  }, [classRoster, trackFilter, search]);

  const papersInClass = (examsQ.data?.exams ?? []).filter((e) => e.target_class === activeClass);
  const allowAdd =
    canTeacherRegisterStudent(user, school) && studentsQ.data?.registration_mode !== 'disabled';

  return (
    <ScreenFrame
      hasBottomNav
      tabEntryNonce={tabEntryNonce}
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
                onPress={() => {
                  setNextNavIntent('push');
                  router.push({ pathname: '/(teacher)/add-person', params: { className: activeClass } } as any);
                }}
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
              onPress={() => {
                if (cls !== activeClass) {
                  setSelectedClass(cls);
                  setTrackFilter('All');
                  setTabEntryNonce((n) => n + 1);
                }
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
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

      <StaggerItem family="teacher" index={0} triggerKey={activeClass}>
        <TourTarget id="teacher.classes.header">
          <View style={styles.courseHeader}>
            <View style={styles.courseMotif} pointerEvents="none">
              <SignatureWeave
                seedKey={activeClass}
                size={148}
                strokeColor="#ffffff"
                paused={!isFocused}
              />
            </View>
            <View style={styles.courseBody}>
              <Text style={styles.courseMicro}>
                {user?.form_class === activeClass || activeClass === 'SS 3'
                  ? 'FORM CLASS'
                  : 'TEACHING CLASS'}
              </Text>
              <Text style={styles.courseTitle}>{activeClass}</Text>
              <Text style={styles.courseMeta}>
                {`${classRoster.length} student${classRoster.length === 1 ? '' : 's'} · ${papersInClass.length} paper${papersInClass.length === 1 ? '' : 's'}`}
              </Text>
            </View>
          </View>
        </TourTarget>
      </StaggerItem>

      <View style={styles.duo}>
        <SecondaryButton
          title="Analytics"
          icon="chart"
          onPress={() => {
            setNextNavIntent('push');
            router.push('/(teacher)/analytics' as any);
          }}
          style={styles.duoBtn}
        />
        <SecondaryButton
          title="Progression"
          icon="trend"
          onPress={() => {
            setNextNavIntent('push');
            router.push('/(teacher)/progression' as any);
          }}
          style={styles.duoBtn}
        />
      </View>

      <Subtitle
        title="Students"
        actionLabel={`${trackFilter} ⌄`}
        onAction={() => setTrackSheetOpen(true)}
        style={styles.sectionHead}
      />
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
          <StaggerItem key={st.id} family="scroll" index={idx} triggerKey={`${activeClass}:${trackFilter}`}>
            <Cell
              left={<Avatar name={st.full_name} size={42} invertedOnDark />}
              title={st.full_name}
              subtitle={st.specialisation || 'General'}
              right={st.status === 'pending' ? <Tag label="Pending" /> : undefined}
              borderTop={idx > 0}
              onPress={() => {
                setNextNavIntent('push');
                router.push({
                  pathname: '/(teacher)/person',
                  params: { studentId: String(st.id), name: st.full_name, className: st.class_name || activeClass },
                } as any);
              }}
            />
          </StaggerItem>
        ))
      )}

      {/* Academic Track Filter Sheet */}
      <BottomSheet
        visible={trackSheetOpen}
        title="Academic track"
        onClose={() => setTrackSheetOpen(false)}
      >
        {TRACKS.map((tr, idx) => (
          <Cell
            key={tr}
            icon="grad"
            title={tr}
            borderTop={idx > 0}
            right={
              <Icon
                name={tr === trackFilter ? 'check' : 'chevron-right'}
                size={16}
                color={tr === trackFilter ? colors.ink : colors.muted}
              />
            }
            onPress={() => {
              setTrackFilter(tr);
              setTrackSheetOpen(false);
            }}
          />
        ))}
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  pills: {
    gap: 8,
    paddingTop: 2,
    paddingBottom: 17,
  },
  pill: {
    paddingHorizontal: 16,
    minHeight: 40,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  courseHeader: {
    backgroundColor: '#151515',
    borderWidth: 1,
    borderColor: '#333333',
    borderRadius: 24,
    padding: 21,
    marginBottom: 13,
    overflow: 'hidden',
    position: 'relative',
    minHeight: 130,
    justifyContent: 'center',
  },
  courseMotif: {
    position: 'absolute',
    right: 4,
    top: -10,
  },
  courseBody: {
    maxWidth: '62%',
    zIndex: 1,
  },
  courseMicro: {
    color: '#c5c5c5',
    fontFamily: fonts.monoMedium,
    fontSize: 10,
    letterSpacing: 0.9,
  },
  courseTitle: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 28,
    lineHeight: 33,
    letterSpacing: -1.35,
    marginTop: 7,
    marginBottom: 8,
  },
  courseMeta: {
    color: '#dcdcdc',
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  duo: {
    flexDirection: 'row',
    gap: 10,
  },
  duoBtn: {
    flex: 1,
    minHeight: 50,
  },
  sectionHead: {
    marginTop: 22,
    marginBottom: 4,
  },
});
