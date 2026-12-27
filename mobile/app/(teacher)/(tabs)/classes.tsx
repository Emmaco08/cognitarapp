import { StaffLoadIssue } from '../../../src/components/staff/StaffLoadIssue';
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
  GlassClassesSkeleton,
  Icon,
  Note,
  PageHead,
  PaginationBar,
  ScreenFrame,
  SecondaryButton,
  Subtitle,
  Tag,
  TextField,
  TourTarget,
  usePagination,
} from '../../../src/components/ui';
import { SignatureWeave } from '../../../src/components/art/SignatureWeave';
import { setNextNavIntent } from '../../../src/motion/navigationIntent';
import { StaggerItem } from '../../../src/motion/v11Motion';

export default function TeacherClassesScreen() {
  const router = useRouter();
  const isFocused = useIsFocused();
  const { colors, isCompactWidth } = useTheme();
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

  // Real classes only (NO hardcoded fake classes)
  const classes = useMemo(() => {
    const set = new Set<string>();
    (studentsQ.data?.classes ?? []).forEach((c) => c && set.add(c));
    (examsQ.data?.classes ?? []).forEach((c) => c && set.add(c));
    (user?.assigned_classes ?? []).forEach((c) => c && set.add(c));
    (school?.classes ?? []).forEach((c) => c && set.add(c));
    (studentsQ.data?.students ?? []).forEach((s) => s.class_name && set.add(s.class_name));
    return Array.from(set);
  }, [studentsQ.data, examsQ.data?.classes, user?.assigned_classes, school?.classes]);

  const activeClass = (selectedClass && classes.includes(selectedClass) ? selectedClass : classes[0]) || '';

  const classRoster = useMemo(() => {
    const all = studentsQ.data?.students ?? [];
    if (!activeClass) return all;
    return all.filter((s) => !s.class_name || s.class_name === activeClass);
  }, [studentsQ.data, activeClass]);

  const trackOptions = useMemo(() => {
    const set = new Set<string>(['All', 'General']);
    const map = examsQ.data?.specialisations_by_class ?? school?.specialisations_by_class ?? {};
    if (activeClass && Array.isArray(map[activeClass])) {
      map[activeClass].forEach((t) => t && set.add(String(t)));
    }
    classRoster.forEach((s) => s.specialisation && set.add(s.specialisation));
    return Array.from(set);
  }, [activeClass, classRoster, examsQ.data?.specialisations_by_class, school?.specialisations_by_class]);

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

  const pagedStudents = usePagination(students, 12, `${activeClass}:${trackFilter}:${search}`);

  const papersInClass = (examsQ.data?.exams ?? []).filter((e) => !activeClass || e.target_class === activeClass);
  const allowAdd =
    studentsQ.isSuccess && !studentsQ.isPaused &&
    canTeacherRegisterStudent(user, school) && studentsQ.data.registration_mode !== 'disabled';
  const initialLoading = studentsQ.isLoading || (!classes.length && examsQ.isLoading);
  const refresh = () => Promise.all([studentsQ.refetch(), examsQ.refetch()]);
  const papersReady = examsQ.isSuccess && !examsQ.isPaused;

  return (
    <ScreenFrame
      hasBottomNav
      tabEntryNonce={tabEntryNonce}
      refreshing={studentsQ.isFetching && !initialLoading}
      onRefresh={refresh}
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
      {initialLoading ? (
        <GlassClassesSkeleton />
      ) : studentsQ.isError || studentsQ.isPaused || !studentsQ.data ? (
        <StaffLoadIssue title="Class list unavailable" retry={refresh} busy={studentsQ.isFetching} />
      ) : !classes.length && !papersReady ? (
        <StaffLoadIssue title="Class assignments unavailable" retry={refresh} busy={examsQ.isFetching} />
      ) : classes.length === 0 ? (
        <Note
          title="No classes assigned"
          text="Ask your school administrator to assign your teaching classes in People."
        />
      ) : (
        <>
          <TourTarget id="teacher.classes.tabs"><ScrollView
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
          </ScrollView></TourTarget>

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
                    {user?.form_class && user.form_class === activeClass
                      ? 'FORM CLASS'
                      : 'TEACHING CLASS'}
                  </Text>
                  <Text style={styles.courseTitle}>{activeClass}</Text>
                  <Text style={styles.courseMeta}>
                    {`${classRoster.length} student${classRoster.length === 1 ? '' : 's'}`}
                    {papersReady ? ` · ${papersInClass.length} paper${papersInClass.length === 1 ? '' : 's'}` : ''}
                  </Text>
                </View>
              </View>
            </TourTarget>
          </StaggerItem>

          {examsQ.isError || examsQ.isPaused ? (
            <StaffLoadIssue title="Paper count unavailable" retry={examsQ.refetch} busy={examsQ.isFetching} />
          ) : null}
          <View style={styles.duo}>
            <SecondaryButton
              title="Analytics"
              icon={isCompactWidth ? undefined : 'chart'}
              onPress={() => {
                setNextNavIntent('push');
                router.push('/(teacher)/analytics' as any);
              }}
              style={styles.duoBtn}
            />
            <SecondaryButton
              title="Progression"
              icon={isCompactWidth ? undefined : 'trend'}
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
            <>
              {pagedStudents.items.map((st, idx) => (
                <StaggerItem key={st.id} family="scroll" index={Math.min(idx, 10)} triggerKey={`${activeClass}:${trackFilter}:${pagedStudents.page}`}>
                  <Cell
                    left={<Avatar name={st.full_name} size={42} invertedOnDark />}
                    title={st.full_name}
                    subtitle={[st.specialisation || 'General', st.email || `@${st.username}`].filter(Boolean).join(' · ')}
                    right={st.status === 'pending' ? <Tag label="Pending" /> : undefined}
                    borderTop={idx > 0}
                    onPress={() => {
                      setNextNavIntent('push');
                      router.push({
                        pathname: '/(teacher)/person',
                        params: {
                          studentId: String(st.id),
                          name: st.full_name,
                          username: st.username || '',
                          className: st.class_name || activeClass,
                          specialisation: st.specialisation || 'General',
                          email: st.email || '',
                        },
                      } as any);
                    }}
                  />
                </StaggerItem>
              ))}
              <PaginationBar
                page={pagedStudents.page}
                totalPages={pagedStudents.totalPages}
                totalItems={pagedStudents.totalItems}
                startIndex={pagedStudents.startIndex}
                endIndex={pagedStudents.endIndex}
                itemLabel="students"
                onPrev={pagedStudents.prevPage}
                onNext={pagedStudents.nextPage}
                onGoToPage={pagedStudents.setPage}
              />
            </>
          )}
        </>
      )}

      {/* Academic Track Filter Sheet */}
      <BottomSheet
        visible={trackSheetOpen}
        title="Academic track"
        onClose={() => setTrackSheetOpen(false)}
      >
        {trackOptions.map((tr, idx) => (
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
