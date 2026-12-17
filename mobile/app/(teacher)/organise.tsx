import { PaperLoadState } from '../../src/components/staff/PaperLoadState';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ExamPassageGroup, ExamSection, fetchExamDetail, updateExam } from '../../src/api';
import { useUiStore } from '../../src/stores/uiStore';
import {
  BottomSheet,
  Cell,
  Deck,
  Gap,
  Note,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  SelectField,
  Subtitle,
  Tag,
  TextField,
  TitleBlock,
  ToggleRow,
  TopBar,
} from '../../src/components/ui';
import { RiseView } from '../../src/motion/v11Motion';

export default function TeacherOrganiseScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ examId?: string }>();
  const examId = Number(params.examId || 0);
  const showToast = useUiStore((s) => s.showToast);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['exam-detail', examId],
    queryFn: () => fetchExamDetail(examId),
    enabled: examId > 0,
  });

  const sections = data?.sections ?? data?.exam?.sections ?? [];
  const groups = data?.groups ?? [];
  const questions = data?.questions ?? [];
  const isLive = Boolean(data?.exam?.is_active);

  // Section modal state
  const [sectionSheetOpen, setSectionSheetOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<ExamSection | null>(null);
  const [secName, setSecName] = useState('');
  const [secLimit, setSecLimit] = useState('0');
  const [secRandomize, setSecRandomize] = useState(true);
  const [secActive, setSecActive] = useState(true);

  // Passage group modal state
  const [groupSheetOpen, setGroupSheetOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<ExamPassageGroup | null>(null);
  const [grpName, setGrpName] = useState('');
  const [grpType, setGrpType] = useState('Comprehension');
  const [grpSectionName, setGrpSectionName] = useState('None');
  const [grpInstructions, setGrpInstructions] = useState('');
  const [grpPassage, setGrpPassage] = useState('');

  const [saving, setSaving] = useState(false);

  const openNewSection = () => {
    setEditingSection(null);
    setSecName('');
    setSecLimit('0');
    setSecRandomize(true);
    setSecActive(true);
    setSectionSheetOpen(true);
  };

  const openEditSection = (sec: ExamSection) => {
    setEditingSection(sec);
    setSecName(sec.title);
    setSecLimit(String(sec.questions_to_show ?? 0));
    setSecRandomize(sec.randomize !== false);
    setSecActive(sec.active !== false);
    setSectionSheetOpen(true);
  };

  const handleSaveSection = async () => {
    if (!secName.trim()) {
      showToast('Enter a section name.');
      return;
    }
    setSaving(true);
    try {
      if (editingSection) {
        await updateExam(examId, {
          action: 'update_section',
          section_local_id: editingSection.id,
          section_name: secName.trim(),
          questions_to_show: Math.max(0, Number(secLimit) || 0),
          randomize: secRandomize,
          active: secActive,
        });
        showToast('Section updated');
      } else {
        await updateExam(examId, {
          action: 'add_section',
          section_name: secName.trim(),
          questions_to_show: Math.max(0, Number(secLimit) || 0),
          randomize: secRandomize,
        });
        showToast('Section added');
      }
      setSectionSheetOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['exam-detail', examId] });
    } catch (err: any) {
      showToast(err?.message || 'Unable to save section.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSection = async () => {
    if (!editingSection) return;
    setSaving(true);
    try {
      await updateExam(examId, {
        action: 'delete_section',
        section_local_id: editingSection.id,
      });
      setSectionSheetOpen(false);
      showToast('Section removed');
      await queryClient.invalidateQueries({ queryKey: ['exam-detail', examId] });
    } catch (err: any) {
      showToast(err?.message || 'Unable to delete section.');
    } finally {
      setSaving(false);
    }
  };

  const openNewGroup = () => {
    setEditingGroup(null);
    setGrpName('');
    setGrpType('Comprehension');
    setGrpSectionName(sections[0]?.title ?? 'None');
    setGrpInstructions('');
    setGrpPassage('');
    setGroupSheetOpen(true);
  };

  const openEditGroup = (grp: ExamPassageGroup) => {
    setEditingGroup(grp);
    setGrpName(grp.group_name);
    setGrpType(
      grp.group_type
        ? grp.group_type.charAt(0).toUpperCase() + grp.group_type.slice(1)
        : 'Comprehension'
    );
    setGrpSectionName(sections.find((s) => s.id === grp.section_id)?.title ?? 'None');
    setGrpInstructions(grp.instructions ?? '');
    setGrpPassage(grp.group_content ?? grp.passage_text ?? '');
    setGroupSheetOpen(true);
  };

  const handleSaveGroup = async () => {
    if (!grpName.trim()) {
      showToast('Enter a group name.');
      return;
    }
    const targetSectionId = sections.find((s) => s.title === grpSectionName)?.id ?? null;
    setSaving(true);
    try {
      if (editingGroup) {
        await updateExam(examId, {
          action: 'update_group',
          group_local_id: editingGroup.id,
          group_name: grpName.trim(),
          group_type: grpType.toLowerCase(),
          section_local_id: targetSectionId,
          instructions: grpInstructions.trim(),
          passage_text: grpPassage.trim(),
        });
        showToast('Passage group updated');
      } else {
        await updateExam(examId, {
          action: 'add_group',
          group_name: grpName.trim(),
          group_type: grpType.toLowerCase(),
          section_local_id: targetSectionId,
          instructions: grpInstructions.trim(),
          passage_text: grpPassage.trim(),
        });
        showToast('Passage group added');
      }
      setGroupSheetOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['exam-detail', examId] });
    } catch (err: any) {
      showToast(err?.message || 'Unable to save passage group.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteGroup = async () => {
    if (!editingGroup) return;
    setSaving(true);
    try {
      await updateExam(examId, {
        action: 'delete_group',
        group_local_id: editingGroup.id,
      });
      setGroupSheetOpen(false);
      showToast('Passage group deleted');
      await queryClient.invalidateQueries({ queryKey: ['exam-detail', examId] });
    } catch (err: any) {
      showToast(err?.message || 'Unable to delete passage group.');
    } finally {
      setSaving(false);
    }
  };

  const sectionOptions = ['None', ...sections.map((s) => s.title)];

  if (!data) {
    return <PaperLoadState title="Structure" loading={isLoading} retry={examId > 0 ? () => void refetch() : undefined} />;
  }

  return (
    <ScreenFrame
      header={<TopBar title="Structure" />}
      refreshing={isFetching && !isLoading}
      onRefresh={() => refetch()}
      footer={
        isLive ? (
          <PrimaryButton title="Done" icon="check" onPress={() => router.back()} />
        ) : (
          <View style={styles.footRow}>
            <SecondaryButton title="New group" icon="book" onPress={openNewGroup} style={{ flex: 1 }} />
            <PrimaryButton title="New section" icon="plus" onPress={openNewSection} style={{ flex: 1 }} />
          </View>
        )
      }
    >
      <RiseView y={15} duration={450} curve="css">
        <TitleBlock
          title="Sections & groups"
          subtitle={data?.exam?.title || 'Organise questions into sections or shared comprehension passages.'}
        />
      </RiseView>

      {isLive ? (
        <Note text="This paper is currently live. Stop the exam before editing sections or passage groups." />
      ) : null}

        <>
          <Subtitle title={`Sections (${sections.length})`} />
          {sections.length === 0 ? (
            <Note text="This paper currently uses a single default section. Tap New section to split your exam." />
          ) : (
            <Deck>
              {sections.map((s, idx) => {
                const qCount = questions.filter((q) => q.section_id === s.id).length || s.question_count || 0;
                const limitLabel = s.questions_to_show ? `Show ${s.questions_to_show}` : 'Show all';
                return (
                  <Cell
                    key={s.id}
                    icon="layers"
                    title={s.title}
                    subtitle={`${qCount} question${qCount === 1 ? '' : 's'} · ${limitLabel}${
                      s.randomize ? ' · Shuffled' : ''
                    }`}
                    right={<Tag label={s.active === false ? 'Hidden' : 'Active'} filled={s.active !== false} />}
                    borderTop={idx > 0}
                    onPress={isLive ? undefined : () => openEditSection(s)}
                  />
                );
              })}
            </Deck>
          )}

          <Subtitle title={`Passage groups (${groups.length})`} style={{ marginTop: 22 }} />
          {groups.length === 0 ? (
            <Note text="Group questions that share a reading comprehension passage or stay in sequence." />
          ) : (
            <Deck>
              {groups.map((g, idx) => {
                const qCount = questions.filter((q) => q.group_id === g.id).length;
                const secTitle = sections.find((s) => s.id === g.section_id)?.title;
                return (
                  <Cell
                    key={g.id}
                    icon="book"
                    title={g.group_name}
                    subtitle={[g.group_type || 'Comprehension', secTitle, `${qCount} question${qCount === 1 ? '' : 's'}`]
                      .filter(Boolean)
                      .join(' · ')}
                    borderTop={idx > 0}
                    onPress={isLive ? undefined : () => openEditGroup(g)}
                  />
                );
              })}
            </Deck>
          )}
        </>

      {/* Section Editor Sheet */}
      <BottomSheet
        visible={sectionSheetOpen}
        title={editingSection ? 'Edit section' : 'New section'}
        onClose={() => setSectionSheetOpen(false)}
      >
        <TextField
          label="Section name"
          value={secName}
          onChangeText={setSecName}
          placeholder="e.g. Section A: Comprehension"
        />
        <TextField
          label="Questions per student · 0 for all"
          keyboardType="numeric"
          value={secLimit}
          onChangeText={setSecLimit}
          placeholder="0"
        />
        <Gap size={12} />
        <Deck>
          <ToggleRow
            title="Shuffle question order"
            value={secRandomize}
            onChange={setSecRandomize}
          />
          {editingSection ? (
            <ToggleRow
              title="Include in exam"
              subtitle="Hide section without deleting its questions"
              value={secActive}
              onChange={setSecActive}
              borderTop
            />
          ) : null}
        </Deck>
        <Gap size={14} />
        <PrimaryButton
          title={saving ? 'Saving...' : 'Save section'}
          icon="check"
          loading={saving}
          onPress={handleSaveSection}
        />
        {editingSection ? (
          <>
            <Gap size={10} />
            <SecondaryButton title="Delete section" icon="trash" onPress={handleDeleteSection} />
          </>
        ) : null}
      </BottomSheet>

      {/* Passage Group Editor Sheet */}
      <BottomSheet
        visible={groupSheetOpen}
        title={editingGroup ? 'Edit passage group' : 'New passage group'}
        onClose={() => setGroupSheetOpen(false)}
      >
        <TextField
          label="Group name"
          value={grpName}
          onChangeText={setGrpName}
          placeholder="e.g. Comprehension Passage A"
        />
        <SelectField
          label="Group type"
          value={grpType}
          options={['Comprehension', 'Normal', 'Sequential']}
          onChange={setGrpType}
        />
        {sections.length > 0 ? (
          <SelectField
            label="Section"
            value={grpSectionName}
            options={sectionOptions}
            onChange={setGrpSectionName}
          />
        ) : null}
        <TextField
          label="Instructions · Optional"
          value={grpInstructions}
          onChangeText={setGrpInstructions}
          placeholder="Read the passage carefully and answer questions 1 to 5."
        />
        <TextField
          label="Shared reading passage"
          multiline
          value={grpPassage}
          onChangeText={setGrpPassage}
          placeholder="Enter shared passage or stem text..."
        />
        <Gap size={14} />
        <PrimaryButton
          title={saving ? 'Saving...' : 'Save group'}
          icon="check"
          loading={saving}
          onPress={handleSaveGroup}
        />
        {editingGroup ? (
          <>
            <Gap size={10} />
            <SecondaryButton title="Delete group" icon="trash" onPress={handleDeleteGroup} />
          </>
        ) : null}
      </BottomSheet>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  footRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
  },
});
