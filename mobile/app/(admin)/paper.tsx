import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { fetchExamDetail, fetchRoster, updateExam } from '../../src/api';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  BottomSheet,
  Cell,
  Gap,
  Note,
  Panel,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  SelectField,
  Subtitle,
  Tag,
  TopBar,
} from '../../src/components/ui';
import { setNextNavIntent } from '../../src/motion/navigationIntent';
import { StaggerItem } from '../../src/motion/v11Motion';

export default function AdminPaperOversightScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ examId?: string }>();
  const examId = Number(params.examId || 0);
  const { colors } = useTheme();
  const showToast = useUiStore((s) => s.showToast);

  const [busy, setBusy] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [targetTeacher, setTargetTeacher] = useState('');

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['admin-exam-detail', examId],
    queryFn: () => fetchExamDetail(examId),
    enabled: examId > 0,
  });

  const rosterQ = useQuery({
    queryKey: ['admin-roster'],
    queryFn: () => fetchRoster(),
  });

  const exam = data?.exam;
  const questions = data?.questions ?? [];
  const teachers = rosterQ.data?.teachers ?? [];

  const handleToggleActive = async () => {
    if (!exam) return;
    setBusy(true);
    try {
      await updateExam(exam.id, { is_active: !exam.is_active });
      showToast(exam.is_active ? 'Exam stopped' : 'Exam started');
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to update exam status.');
    } finally {
      setBusy(false);
    }
  };

  const handleTransfer = async () => {
    const teacherObj = teachers.find((t) => t.full_name === targetTeacher) ?? teachers[0];
    if (!exam || !teacherObj) return;
    setBusy(true);
    try {
      await updateExam(exam.id, { action: 'transfer', new_owner_id: teacherObj.id });
      setTransferOpen(false);
      showToast(`Handed over to ${teacherObj.full_name}`);
      refetch();
    } catch (err: any) {
      showToast(err?.message || 'Unable to transfer ownership.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="Paper oversight" />}
      refreshing={isFetching}
      onRefresh={() => refetch()}
      footer={
        <PrimaryButton
          title={exam?.is_active ? 'Stop exam' : 'Start exam'}
          icon={exam?.is_active ? 'stop' : 'play'}
          loading={busy}
          onPress={handleToggleActive}
        />
      }
    >
      <StaggerItem family="admin" index={0}>
        <Panel bordered style={styles.card}>
          <View style={styles.topRow}>
            <Tag label={exam?.is_active ? 'Live' : 'Inactive'} inverted={Boolean(exam?.is_active)} />
            <Text style={[styles.mono, { color: colors.muted }]}>
              {exam?.target_class} · {exam?.duration_minutes ?? 30} MIN
            </Text>
          </View>
          <Text style={[styles.title, { color: colors.ink }]}>{exam?.title || 'Exam paper'}</Text>
          <Text style={[styles.sub, { color: colors.muted }]}>
            Author: {exam?.created_by_name || 'Teacher'} · {questions.length} questions
          </Text>
        </Panel>
      </StaggerItem>

      <Note text="Administrators govern status, ownership, and result release for regular and JAMB papers. Question editing is restricted to teachers." />

      <Subtitle title="Governance actions" />
      <StaggerItem family="admin" index={1}>
        <Panel bordered style={{ paddingHorizontal: 14 }}>
          <Cell
            icon="arrow-right"
            title="Hand over ownership"
            subtitle="Transfer this paper to another teacher"
            onPress={() => {
              setTargetTeacher(teachers[0]?.full_name || '');
              setTransferOpen(true);
            }}
          />
          <Cell
            icon="activity"
            title="Live support"
            subtitle="Monitor active sittings for this exam"
            borderTop
            onPress={() => {
              setNextNavIntent('push');
              router.push('/(admin)/live' as any);
            }}
          />
          <Cell
            icon="trophy"
            title="Results & releases"
            subtitle="Inspect submissions and release visibility"
            borderTop
            onPress={() => {
              setNextNavIntent('push');
              router.push('/(admin)/reports' as any);
            }}
          />
        </Panel>
      </StaggerItem>

      <Subtitle title={`Question preview (${questions.length})`} />
      {questions.slice(0, 15).map((q, idx) => (
        <StaggerItem key={q.id} family="scroll" index={idx}>
          <Cell
            icon="doc"
            title={`Q${idx + 1}. ${q.question_text}`}
            subtitle={`Key: ${q.correct_option || 'A'}`}
            borderTop={idx > 0}
          />
        </StaggerItem>
      ))}

      <BottomSheet
        visible={transferOpen}
        title="Hand over exam"
        medallionIcon="arrow-right"
        adminSeal
        onClose={() => setTransferOpen(false)}
      >
        {teachers.length > 0 ? (
          <>
            <SelectField
              label="New owner"
              value={targetTeacher || teachers[0].full_name}
              options={teachers.map((t) => t.full_name)}
              onChange={setTargetTeacher}
            />
            <Gap size={16} />
            <PrimaryButton
              title={busy ? 'Transferring...' : 'Confirm handover'}
              icon="check"
              loading={busy}
              onPress={handleTransfer}
            />
          </>
        ) : (
          <Note text="No teachers found in the school directory." />
        )}
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setTransferOpen(false)} />
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 22,
    padding: 18,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  mono: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
    letterSpacing: 0.9,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 22,
    letterSpacing: -0.7,
  },
  sub: {
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: 5,
  },
});
