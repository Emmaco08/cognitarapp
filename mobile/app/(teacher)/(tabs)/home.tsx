import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchExams, fetchLiveSupport, fetchResults, fetchTeacherStudents } from '../../../src/api';
import { useAuthStore } from '../../../src/stores/authStore';
import { useTheme } from '../../../src/theme/ThemeContext';
import { fonts } from '../../../src/theme/tokens';
import { formatReadableDate, getTimeGreeting, hasTeacherCommonEntranceAccess } from '../../../src/utils/rbac';
import {
  BottomSheet,
  Cell,
  DashHead,
  Icon,
  Note,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  StatRow,
  Subtitle,
  Tag,
  TourTarget,
} from '../../../src/components/ui';
import { SignatureMotif } from '../../../src/components/art/SignatureMotif';
import { TourInviteCard } from '../../../src/components/tour/AppTourOverlay';

export default function TeacherHomeScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const [createOpen, setCreateOpen] = useState(false);

  const examsQ = useQuery({ queryKey: ['teacher-exams'], queryFn: () => fetchExams() });
  const liveQ = useQuery({ queryKey: ['live-support', 'teacher'], queryFn: () => fetchLiveSupport() });
  const studentsQ = useQuery({ queryKey: ['teacher-students'], queryFn: () => fetchTeacherStudents() });
  const resultsQ = useQuery({ queryKey: ['portal-results', 'teacher'], queryFn: () => fetchResults() });

  const exams = examsQ.data?.exams ?? [];
  const activeCount = exams.filter((e) => e.is_active).length;
  const liveSessions = liveQ.data?.sessions ?? [];
  const studentCount = studentsQ.data?.students?.length ?? 0;
  const resultsCount = resultsQ.data?.results?.length ?? 0;

  const firstName = (user?.full_name || 'Teacher').trim().split(/\s+/)[0];
  const subtitle = [user?.subject_specialty, user?.form_class].filter(Boolean).join(' · ') || 'Teacher';
  const term = [school?.current_term, school?.academic_session].filter(Boolean).join(' · ') || 'Current term';
  const hasCe = hasTeacherCommonEntranceAccess(user);

  const refreshAll = () => {
    examsQ.refetch();
    liveQ.refetch();
    studentsQ.refetch();
    resultsQ.refetch();
  };

  const openMethod = (path: string) => {
    setCreateOpen(false);
    router.push(path as any);
  };

  return (
    <ScreenFrame
      hasBottomNav
      refreshing={examsQ.isFetching}
      onRefresh={refreshAll}
      header={
        <DashHead
          userName={user?.full_name || 'Teacher'}
          photoUrl={user?.photo_url}
          schoolName={school?.school_name || user?.school_name || 'School Portal'}
          subtitle={subtitle}
          onProfilePress={() => router.push('/(teacher)/(tabs)/profile')}
        />
      }
    >
      <Text style={[styles.microDate, { color: colors.muted }]}>
        {formatReadableDate().toUpperCase()}
      </Text>
      <Text style={[styles.greeting, { color: colors.ink }]}>
        {`Good ${getTimeGreeting()}, ${firstName}.`}
      </Text>

      <TourTarget id="teacher.home.hero">
        <View
          style={[
            styles.teachHero,
            {
              backgroundColor: colors.heroBg,
              borderColor: colors.heroBorder,
              borderWidth: isDark ? 1 : 0,
            },
          ]}
        >
          <View style={styles.heroMotif} pointerEvents="none">
            <SignatureMotif seedName={school?.school_name || 'Faculty'} size={136} color="#ffffff" />
          </View>
          <View style={{ maxWidth: '66%' }}>
            <Text style={styles.heroMicro}>{term.toUpperCase()}</Text>
            <Text style={styles.heroTitle}>
              Set an <Text style={styles.accent}>exam.</Text>
            </Text>
            <PrimaryButton
              variant="inverted"
              title="Create exam"
              icon="plus"
              onPress={() => setCreateOpen(true)}
              style={{ marginTop: 18 }}
            />
          </View>
        </View>
      </TourTarget>

      <TourInviteCard role="teacher" originRoute="/(teacher)/(tabs)/home" />

      <StatRow
        items={[
          { value: activeCount, label: 'Live exams', onPress: () => router.push('/(teacher)/(tabs)/papers') },
          { value: studentCount, label: 'Students', onPress: () => router.push('/(teacher)/(tabs)/classes') },
          { value: resultsCount, label: 'Results', onPress: () => router.push('/(teacher)/reports' as any) },
        ]}
      />

      <Pressable
        onPress={() => router.push('/(teacher)/live' as any)}
        accessibilityRole="button"
        style={[styles.monitorLink, { backgroundColor: colors.wash, borderColor: colors.rule }]}
      >
        <View style={[styles.monitorIcon, { backgroundColor: colors.ink }]}>
          <Icon name="activity" size={20} color={colors.paper} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.monitorTitle, { color: colors.ink }]}>Live support</Text>
          <Text style={[styles.monitorSub, { color: colors.muted }]}>
            {liveSessions.length} active session{liveSessions.length === 1 ? '' : 's'}
          </Text>
        </View>
        <Icon name="arrow-up-right" size={18} color={colors.ink} />
      </Pressable>

      <Subtitle title="Recent papers" onAction={() => router.push('/(teacher)/(tabs)/papers')} />
      {exams.length === 0 ? (
        <Note text="Create a blank paper, import questions, or build a JAMB mock to get started." />
      ) : (
        exams.slice(0, 3).map((p, idx) => (
          <Cell
            key={p.id}
            icon={p.is_jamb ? 'layers' : 'doc'}
            title={p.title}
            subtitle={`${p.target_class} · ${p.question_count} question${p.question_count === 1 ? '' : 's'} · ${p.duration_minutes} min`}
            right={<Tag label={p.is_active ? 'Live' : 'Draft'} inverted={p.is_active} />}
            borderTop={idx > 0}
            onPress={() =>
              router.push({ pathname: '/(teacher)/paper', params: { examId: String(p.id) } } as any)
            }
          />
        ))
      )}

      <Subtitle title="Shortcuts" />
      <View style={styles.duo}>
        <SecondaryButton
          title="Import"
          icon="upload"
          onPress={() => router.push('/(teacher)/import' as any)}
          style={{ flex: 1 }}
        />
        <SecondaryButton
          title="Analytics"
          icon="chart"
          onPress={() => router.push('/(teacher)/analytics' as any)}
          style={{ flex: 1 }}
        />
      </View>

      {/* Creation Methods Sheet */}
      <BottomSheet
        visible={createOpen}
        title="Create an exam"
        onClose={() => setCreateOpen(false)}
      >
        <View style={styles.methodGrid}>
          {[
            { path: '/(teacher)/create', icon: 'edit', title: 'Blank paper', sub: 'Set your own questions' },
            { path: '/(teacher)/(tabs)/copilot', icon: 'activity', title: 'Copilot', sub: 'Plan a paper together' },
            { path: '/(teacher)/import', icon: 'upload', title: 'Import', sub: 'File or pasted text' },
            { path: '/(teacher)/jamb', icon: 'layers', title: 'JAMB CBT', sub: 'Mock or practice' },
          ].map((m) => (
            <Pressable
              key={m.title}
              onPress={() => openMethod(m.path)}
              style={[styles.methodTile, { backgroundColor: colors.wash }]}
            >
              <Icon name={m.icon} size={22} color={colors.ink} />
              <Text style={[styles.methodTitle, { color: colors.ink }]}>{m.title}</Text>
              <Text style={[styles.methodSub, { color: colors.muted }]}>{m.sub}</Text>
            </Pressable>
          ))}
        </View>
        {hasCe ? (
          <Cell
            icon="grad"
            title="Common Entrance"
            subtitle="Delegated admissions desk"
            onPress={() => openMethod('/(teacher)/entrance')}
          />
        ) : null}
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  microDate: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
    letterSpacing: 1.15,
    marginTop: 6,
    marginBottom: 6,
  },
  greeting: {
    fontFamily: fonts.bold,
    fontSize: 29,
    lineHeight: 35,
    letterSpacing: -1.35,
  },
  teachHero: {
    marginTop: 18,
    borderRadius: 26,
    padding: 21,
    overflow: 'hidden',
    position: 'relative',
    minHeight: 174,
    justifyContent: 'center',
  },
  heroMotif: {
    position: 'absolute',
    right: -12,
    top: 12,
    opacity: 0.9,
  },
  heroMicro: {
    color: '#cccccc',
    fontFamily: fonts.monoMedium,
    fontSize: 11,
    letterSpacing: 1.1,
  },
  heroTitle: {
    color: '#ffffff',
    fontFamily: fonts.bold,
    fontSize: 30,
    letterSpacing: -1.4,
    marginTop: 10,
  },
  accent: {
    fontFamily: fonts.serif,
    fontStyle: 'italic',
    fontWeight: '400',
    fontSize: 33,
  },
  monitorLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 20,
    borderWidth: 1,
    marginTop: 4,
  },
  monitorIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monitorTitle: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
  },
  monitorSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 2,
  },
  duo: {
    flexDirection: 'row',
    gap: 10,
  },
  methodGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 12,
  },
  methodTile: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 18,
    padding: 15,
    gap: 4,
  },
  methodTitle: {
    fontFamily: fonts.bold,
    fontSize: 14.5,
    marginTop: 6,
  },
  methodSub: {
    fontFamily: fonts.medium,
    fontSize: 12,
  },
});
