import { AdminRetry } from '../../src/components/admin/AdminRetry';
import { requestedExam } from '../../src/components/admin/entrance';
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchCommonEntrance, mutateCommonEntrance } from '../../src/api';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  BottomSheet,
  Cell,
  CircleButton,
  Deck,
  Gap,
  GlassDetailSkeleton,
  Note,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  SelectField,
  Subtitle,
  Tag,
  TextField,
  TitleBlock,
  TopBar,
} from '../../src/components/ui';
import { InlineMathText } from '../../src/components/exam/InlineMathText';
import { RiseView, StaggerItem } from '../../src/motion/v11Motion';
import { setNextNavIntent } from '../../src/motion/navigationIntent';

export default function AdminEntryDeskScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, isCompactWidth } = useTheme();
  const params = useLocalSearchParams<{ examId?: string; title?: string }>();
  const examId = Number(params.examId || 0);
  const showToast = useUiStore((s) => s.showToast);

  const [busy, setBusy] = useState(false);
  const [confirmToggle, setConfirmToggle] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [remove, setRemove] = useState<{
    kind: 'question' | 'section' | 'passage';
    id: number;
    title: string;
  } | null>(null);

  const [secOpen, setSecOpen] = useState(false);
  const [secName, setSecName] = useState('');
  const [secLimit, setSecLimit] = useState('0');

  const [groupOpen, setGroupOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupContent, setGroupContent] = useState('');

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDuration, setEditDuration] = useState('60');
  const [editPassMark, setEditPassMark] = useState('50');
  const [diffMode, setDiffMode] = useState('Keep current');

  const { data, isLoading, isError, isPaused, isFetching, refetch } = useQuery({
    queryKey: ['admin-ce-detail', examId],
    queryFn: () => fetchCommonEntrance({ exam_id: examId }),
    enabled: examId > 0,
  });

  const exam = requestedExam(data, examId);
  const sections = data?.sections ?? [];
  const groups = data?.groups ?? [];
  const questions = data?.questions ?? [];
  const isLive = Boolean(exam?.is_active);
  const canManageStructure =
    !exam?.effective_permission ||
    exam.effective_permission === 'admin' ||
    exam.effective_permission === 'exam_manager' ||
    exam.effective_permission === 'full_access';

  const invalidateCe = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-ce'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-ce-detail', examId] }),
    ]);
  };

  const deleteItem = async () => {
    if (!exam || isLive || !remove || busy) return;
    const { kind, id } = remove;
    setBusy(true);
    try {
      const payload = kind === 'section'
        ? { action: 'delete_section', section_local_id: id }
        : kind === 'passage'
        ? { action: 'delete_group', group_local_id: id }
        : { action: 'delete_question', question_id: id };
      await mutateCommonEntrance(payload);
      setRemove(null);
      await invalidateCe();
      showToast('Removed from entrance paper');
    } catch (err: any) {
      showToast(err?.message || 'Could not remove this item.');
    } finally {
      setBusy(false);
    }
  };

  const toggleLive = async () => {
    if (!exam || busy || (!isLive && !questions.length)) return;
    setBusy(true);
    try {
      await mutateCommonEntrance({
        action: 'toggle_exam',
        exam_id: exam.id,
        is_active: !isLive,
      });
      setConfirmToggle(false);
      await invalidateCe();
      showToast(isLive ? 'Entrance exam stopped' : 'Entrance exam is now live');
    } catch (err: any) {
      showToast(err?.message || 'Unable to toggle entrance exam.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddSection = async () => {
    if (!exam || !secName.trim()) return;
    setBusy(true);
    try {
      await mutateCommonEntrance({
        action: 'add_section',
        exam_local_id: exam.id,
        section_name: secName.trim(),
        questions_to_show: Math.max(0, Number(secLimit) || 0),
      });
      setSecName('');
      setSecLimit('0');
      setSecOpen(false);
      await invalidateCe();
      showToast('Section added');
    } catch (err: any) {
      showToast(err?.message || 'Unable to add section.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddGroup = async () => {
    if (!exam || !groupName.trim()) return;
    setBusy(true);
    try {
      await mutateCommonEntrance({
        action: 'add_group',
        exam_local_id: exam.id,
        group_name: groupName.trim(),
        group_content: groupContent.trim(),
        group_type: 'comprehension',
      });
      setGroupName('');
      setGroupContent('');
      setGroupOpen(false);
      await invalidateCe();
      showToast('Passage group added');
    } catch (err: any) {
      showToast(err?.message || 'Unable to add passage group.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async () => {
    if (!exam) return;
    setBusy(true);
    try {
      await mutateCommonEntrance({
        action: 'update_exam_settings',
        exam_local_id: exam.id,
        name: editTitle.trim() || exam.title,
        duration: Math.max(5, Number(editDuration) || 60),
        passing_score: Math.max(1, Math.min(100, Number(editPassMark) || 50)),
        difficulty_balance_mode: diffMode === 'Keep current' ? undefined : diffMode,
      });
      setSettingsOpen(false);
      await invalidateCe();
      showToast('Entrance settings saved');
    } catch (err: any) {
      showToast(err?.message || 'Unable to update settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteExam = async () => {
    if (!exam) return;
    setBusy(true);
    try {
      await mutateCommonEntrance({ action: 'delete_exam', exam_local_id: exam.id });
      setConfirmDelete(false);
      await invalidateCe();
      showToast('Entrance exam deleted');
      setNextNavIntent('back');
      router.back();
    } catch (err: any) {
      showToast(err?.message || 'Could not delete entrance exam.');
    } finally {
      setBusy(false);
    }
  };

  if (!exam || isPaused || isError) {
    return (
      <ScreenFrame header={<TopBar title="Entrance desk" />}>
        {isLoading ? (
          <GlassDetailSkeleton />
        ) : isError || isPaused ? (
          <AdminRetry title="Entrance paper unavailable" retry={refetch} busy={isFetching} />
        ) : (
          <Note title="Paper not found" text="Go back to Common Entrance and choose an available paper." />
        )}
      </ScreenFrame>
    );
  }

  return (
    <ScreenFrame
      header={
        <TopBar
          title={exam?.title || params.title || 'Entrance desk'}
          right={
            canManageStructure && exam ? (
              <CircleButton
                icon="sliders"
                size={38}
                iconSize={18}
                accessibilityLabel="Exam settings"
                onPress={() => {
                  setEditTitle(exam.title);
                  setEditDuration(String(exam.duration_minutes ?? 60));
                  setEditPassMark(String(exam.passing_score ?? exam.cutoff_score ?? 50));
                  setDiffMode('Keep current');
                  setSettingsOpen(true);
                }}
              />
            ) : undefined
          }
        />
      }
      refreshing={isFetching && !isLoading}
      onRefresh={() => refetch()}
      footer={
        <View style={[styles.footRow, isCompactWidth && { flexDirection: 'column' }]}>
          {!isLive ? (
            <SecondaryButton
              title="Add question"
              icon="plus"
              onPress={() => {
                setNextNavIntent('push');
                router.push({ pathname: '/(admin)/ce-compose', params: { examId: String(examId) } } as any);
              }}
              style={isCompactWidth ? undefined : { flex: 1 }}
            />
          ) : null}
          {canManageStructure ? (
            <PrimaryButton
              title={isLive ? 'Stop exam' : 'Start exam'}
              icon={isLive ? 'stop' : 'play'}
              loading={busy}
              disabled={!isLive && !questions.length}
              onPress={() => setConfirmToggle(true)}
              style={isCompactWidth ? undefined : { flex: 1 }}
            />
          ) : null}
        </View>
      }
    >
      <RiseView>
        <TitleBlock
          title={exam?.title || 'Common Entrance'}
          subtitle={`${exam?.target_class || 'JSS 1'} · ${exam?.duration_minutes ?? 60} min · Pass mark ${exam?.cutoff_score ?? 50}%`}
        />
      </RiseView>
      <Tag label={isLive ? 'Live' : 'Draft'} inverted={isLive} />

      {/* Sections */}
      <Subtitle
        title={`Sections (${sections.length})`}
        actionLabel={canManageStructure && !isLive ? '+ Add' : undefined}
        onAction={() => setSecOpen(true)}
      />
      {sections.length === 0 ? (
        <Note text="Default section A is active. Add sections to group Mathematics, English, and Verbal Reasoning." />
      ) : (
        <Deck>
          {sections.map((s, idx) => (
            <Cell
              key={s.id}
              icon="layers"
              title={s.title}
              subtitle={
                s.questions_to_show && s.questions_to_show > 0
                  ? `Shows ${s.questions_to_show} question(s)`
                  : 'Shows all questions'
              }
              borderTop={idx > 0}
              right={
                canManageStructure && !isLive && sections.length > 1 ? (
                  <CircleButton
                    icon="trash"
                    size={32}
                    iconSize={15}
                    transparent
                    accessibilityLabel={`Delete ${s.title}`}
                    onPress={() => setRemove({ kind: 'section', id: s.id, title: s.title })}
                  />
                ) : undefined
              }
            />
          ))}
        </Deck>
      )}

      {/* Comprehension Passage Groups */}
      <Subtitle
        title={`Passage groups (${groups.length})`}
        actionLabel={canManageStructure && !isLive ? '+ Add' : undefined}
        onAction={() => setGroupOpen(true)}
      />
      {groups.length === 0 ? (
        <Note text="Create shared comprehension passages or stimulus instructions for grouped entrance items." />
      ) : (
        <Deck>
          {groups.map((g, idx) => (
            <Cell
              key={g.id}
              icon="book"
              title={g.group_name}
              subtitle={g.group_content ? g.group_content.slice(0, 72) : 'Comprehension passage'}
              borderTop={idx > 0}
              right={
                canManageStructure && !isLive ? (
                  <CircleButton
                    icon="trash"
                    size={32}
                    iconSize={15}
                    transparent
                    accessibilityLabel={`Delete ${g.group_name}`}
                    onPress={() => setRemove({ kind: 'passage', id: g.id, title: g.group_name })}
                  />
                ) : undefined
              }
            />
          ))}
        </Deck>
      )}

      {/* Questions with 2D Math */}
      <Subtitle title={`Entrance questions (${questions.length})`} />
      {questions.length === 0 ? (
        <Note text="Add a question before starting this entrance exam." />
      ) : (
        questions.map((q, idx) => (
          <StaggerItem key={q.id} family="scroll" index={idx}>
            <View
              style={[
                styles.qRow,
                idx > 0 ? { borderTopWidth: 1, borderTopColor: colors.rule } : null,
              ]}
            >
              <Text style={[styles.qNum, { color: colors.muted }]}>{idx + 1}</Text>
              <View style={{ flex: 1, gap: 4 }}>
                <InlineMathText
                  text={q.question_text}
                  style={[styles.qStem, { color: colors.ink }]}
                />
                <Text style={[styles.qMeta, { color: colors.muted }]}>
                  {`Key: ${q.correct_option || 'A'}${q.section_name ? ` · ${q.section_name}` : ''}${
                    q.difficulty ? ` · ${q.difficulty}` : ''
                  }`}
                </Text>
              </View>
              {!isLive ? (
                <View>
                  <CircleButton
                    icon="edit"
                    size={38}
                    iconSize={17}
                    transparent
                    accessibilityLabel={`Edit question ${idx + 1}`}
                    onPress={() => {
                      setNextNavIntent('push');
                      router.push({
                        pathname: '/(admin)/ce-compose',
                        params: { examId: String(examId), questionId: String(q.id) },
                      } as any);
                    }}
                  />
                  <CircleButton
                    icon="trash"
                    size={38}
                    iconSize={17}
                    transparent
                    accessibilityLabel={`Delete question ${idx + 1}`}
                    onPress={() => setRemove({ kind: 'question', id: Number(q.id), title: `Question ${idx + 1}` })}
                  />
                </View>
              ) : null}
            </View>
          </StaggerItem>
        ))
      )}

      {canManageStructure && !isLive ? (
        <>
          <Gap size={18} />
          <SecondaryButton
            title="Delete entrance exam"
            icon="trash"
            onPress={() => setConfirmDelete(true)}
          />
        </>
      ) : null}
      <Gap size={20} />

      <BottomSheet
        visible={!!remove}
        title={remove ? `Remove ${remove.kind}?` : 'Remove item?'}
        medallionIcon="trash"
        adminSeal
        onClose={() => !busy && setRemove(null)}
      >
        <Note plain text={remove?.kind === 'question'
          ? `${remove.title} will be permanently deleted from this paper.`
          : `Remove "${remove?.title}"? Its questions will stay in this paper.`} />
        <Gap size={10} />
        <PrimaryButton title="Remove" icon="trash" loading={busy} onPress={deleteItem} />
        <Gap size={10} />
        <SecondaryButton title="Cancel" disabled={busy} onPress={() => setRemove(null)} />
      </BottomSheet>

      {/* V11 adConfirm Start/Stop Sheet */}
      <BottomSheet
        visible={confirmToggle}
        title={isLive ? 'Stop entrance exam?' : 'Start entrance exam?'}
        medallionIcon={isLive ? 'stop' : 'play'}
        adminSeal
        onClose={() => setConfirmToggle(false)}
      >
        <Note
          plain
          text={
            isLive
              ? 'Candidates will no longer be able to begin new sittings until you start it again.'
              : `"${exam?.title}" (${questions.length} questions, ${exam?.duration_minutes ?? 60} min) will open for registered candidates.`
          }
        />
        <Gap size={10} />
        <PrimaryButton
          title={busy ? 'Updating...' : isLive ? 'Stop exam' : 'Start exam'}
          icon={isLive ? 'stop' : 'play'}
          loading={busy}
          onPress={toggleLive}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setConfirmToggle(false)} />
      </BottomSheet>

      {/* Delete Confirm Sheet */}
      <BottomSheet
        visible={confirmDelete}
        title="Delete entrance exam?"
        medallionIcon="trash"
        adminSeal
        onClose={() => setConfirmDelete(false)}
      >
        <Note plain text="This permanently removes this entrance exam and its sections/questions. Exams with attempts cannot be deleted." />
        <Gap size={10} />
        <PrimaryButton
          title={busy ? 'Deleting...' : 'Delete permanently'}
          icon="trash"
          loading={busy}
          onPress={handleDeleteExam}
        />
        <Gap size={10} />
        <SecondaryButton title="Cancel" onPress={() => setConfirmDelete(false)} />
      </BottomSheet>

      {/* Add Section Sheet */}
      <BottomSheet visible={secOpen} title="Add section" medallionIcon="layers" onClose={() => setSecOpen(false)}>
        <TextField label="Section name" value={secName} onChangeText={setSecName} placeholder="e.g. Quantitative Reasoning" />
        <TextField label="Questions to show (0 = all)" value={secLimit} onChangeText={setSecLimit} keyboardType="numeric" />
        <Gap size={12} />
        <PrimaryButton title={busy ? 'Adding...' : 'Add section'} icon="plus" loading={busy} onPress={handleAddSection} />
      </BottomSheet>

      {/* Add Passage Group Sheet */}
      <BottomSheet visible={groupOpen} title="Add passage group" medallionIcon="book" onClose={() => setGroupOpen(false)}>
        <TextField label="Passage title" value={groupName} onChangeText={setGroupName} placeholder="e.g. Comprehension Passage 1" />
        <TextField
          label="Passage text"
          value={groupContent}
          onChangeText={setGroupContent}
          placeholder="Paste the comprehension passage..."
          multiline
        />
        <Gap size={12} />
        <PrimaryButton title={busy ? 'Saving...' : 'Save passage'} icon="check" loading={busy} onPress={handleAddGroup} />
      </BottomSheet>

      {/* Settings Sheet */}
      <BottomSheet visible={settingsOpen} title="Entrance settings" medallionIcon="sliders" adminSeal onClose={() => setSettingsOpen(false)}>
        <TextField label="Exam title" value={editTitle} onChangeText={setEditTitle} />
        <TextField label="Duration (minutes)" value={editDuration} onChangeText={setEditDuration} keyboardType="numeric" />
        <TextField label="Pass mark (%)" value={editPassMark} onChangeText={setEditPassMark} keyboardType="numeric" />
        <SelectField
          label="Difficulty balance"
          value={diffMode}
          options={['Keep current', 'balanced_auto', 'custom_mix', 'off']}
          onChange={setDiffMode}
        />
        <Gap size={12} />
        <PrimaryButton title={busy ? 'Saving...' : 'Save settings'} icon="check" loading={busy} onPress={handleSaveSettings} />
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
  qRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    paddingVertical: 14,
  },
  qNum: {
    fontFamily: fonts.monoMedium,
    fontSize: 12.5,
    minWidth: 22,
    marginTop: 2,
  },
  qStem: {
    fontFamily: fonts.semibold,
    fontSize: 14.5,
    lineHeight: 21,
  },
  qMeta: {
    fontFamily: fonts.medium,
    fontSize: 12,
  },
});
