import { StaffLoadIssue } from '../../src/components/staff/StaffLoadIssue';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  bulkImportQuestions,
  ExamQuestion,
  fetchExamDetail,
  fetchExamQuestions,
  fetchExams,
} from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  Gap,
  GlassDetailSkeleton,
  GlassFormSkeleton,
  Icon,
  Note,
  PaginationBar,
  Panel,
  PrimaryButton,
  ScreenFrame,
  SelectField,
  Tag,
  TextField,
  TitleBlock,
  TopBar,
  usePagination,
} from '../../src/components/ui';
import { InlineMathText } from '../../src/components/exam/InlineMathText';
import { RiseView, StaggerItem } from '../../src/motion/v11Motion';

interface BankQuestionItem extends ExamQuestion {
  sourceExamTitle: string;
  sourceSubject: string;
  sourceClass: string;
  uniqueKey: string;
}

export default function TeacherQuestionBankScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ examId?: string }>();
  const targetExamId = Number(params.examId || 0);
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);

  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [targetSection, setTargetSection] = useState('Default section');
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [copying, setCopying] = useState(false);

  const targetDetailQ = useQuery({
    queryKey: ['exam-detail', targetExamId],
    queryFn: () => fetchExamDetail(targetExamId),
    enabled: targetExamId > 0,
  });

  const bankQ = useQuery({
    queryKey: ['teacher-question-bank', targetExamId],
    queryFn: async () => {
      const { exams } = await fetchExams();
      const sourceExams = exams.filter((e) => e.id !== targetExamId && (e.question_count ?? 0) > 0).slice(0, 12);
      const settled = await Promise.all(
        sourceExams.map(async (ex) => {
          try {
            const { questions } = await fetchExamQuestions(ex.id);
            return questions.map((q) => ({
              ...q,
              sourceExamTitle: ex.title,
              sourceSubject: ex.subject || ex.title,
              sourceClass: ex.target_class || '',
              uniqueKey: `${ex.id}:${q.id}`,
            }));
          } catch {
            return null;
          }
        })
      );
      const loaded = settled.filter((items): items is NonNullable<typeof items> => items !== null);
      if (settled.length && !loaded.length) throw new Error('Source papers unavailable.');
      const seen = new Set<string>();
      const items: BankQuestionItem[] = loaded.flat().filter((item) => {
        const norm = item.question_text.trim().toLowerCase();
        if (!norm || seen.has(norm)) return false;
        seen.add(norm);
        return true;
      });
      return { items, missing: settled.length - loaded.length };
    },
  });

  const bankItems = bankQ.data?.items ?? [];
  const targetReady = targetDetailQ.isSuccess && !targetDetailQ.isPaused &&
    targetDetailQ.data.exam.id === targetExamId && !targetDetailQ.data.exam.is_active;
  const canCopy = targetReady && bankQ.isSuccess && !bankQ.isPaused && !copying;
  const sections = targetDetailQ.data?.sections ?? [];
  const sectionOptions = useMemo(
    () => (sections.length > 0 ? sections.map((s) => s.title) : ['Default section']),
    [sections]
  );

  const subjectPills = useMemo(() => {
    const set = new Set<string>();
    bankItems.forEach((b) => b.sourceSubject && set.add(b.sourceSubject));
    return ['All', ...Array.from(set).slice(0, 10)];
  }, [bankItems]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bankItems.filter((item) => {
      if (subjectFilter !== 'All' && item.sourceSubject !== subjectFilter) return false;
      if (!q) return true;
      return (
        item.question_text.toLowerCase().includes(q) ||
        item.sourceExamTitle.toLowerCase().includes(q) ||
        item.sourceClass.toLowerCase().includes(q)
      );
    });
  }, [bankItems, search, subjectFilter]);

  const pagedBank = usePagination(filtered, 10, `${subjectFilter}:${search}`);

  const toggleSelect = (key: string) => {
    setSelectedKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const handleCopySelected = async () => {
    if (!canCopy) return;
    if (!targetExamId) {
      showToast('Open a paper first to copy questions into it.');
      return;
    }
    const chosen = bankItems.filter((b) => selectedKeys.includes(b.uniqueKey));
    if (chosen.length === 0) {
      showToast('Select at least one question to copy.');
      return;
    }
    if (chosen.length !== selectedKeys.length) {
      showToast('The question list changed. Select the questions again.');
      setSelectedKeys([]);
      return;
    }
    const chosenSectionId = (sections.find((s) => s.title === targetSection) ?? sections[0])?.id ?? null;
    setCopying(true);
    try {
      await bulkImportQuestions(
        targetExamId,
        {
          questions: chosen.map((q) => ({
            question_text: q.question_text,
            option_a: q.option_a,
            option_b: q.option_b,
            option_c: q.option_c,
            option_d: q.option_d,
            correct_option: q.correct_option,
            explanation: q.explanation,
            passage_text: q.passage_text,
            difficulty: q.difficulty,
            image_url: q.image_url,
            section_id: chosenSectionId,
          })),
        },
        user?.role
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['exam-detail', targetExamId] }),
        queryClient.invalidateQueries({ queryKey: ['teacher-exams'] }),
      ]);
      showToast(`Added ${chosen.length} question${chosen.length === 1 ? '' : 's'} to paper`);
      router.back();
    } catch (err: any) {
      showToast(err?.message || 'Unable to copy questions.');
    } finally {
      setCopying(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="Question bank" />}
      refreshing={bankQ.isFetching && !bankQ.isLoading}
      onRefresh={() => Promise.all([bankQ.refetch(), targetExamId > 0 && targetDetailQ.refetch()])}
      footer={
        <PrimaryButton
          title={copying ? 'Adding...' : `Add selected (${selectedKeys.length})`}
          icon="plus"
          loading={copying}
          disabled={!canCopy || selectedKeys.length === 0}
          onPress={handleCopySelected}
        />
      }
    >
      <RiseView y={15} duration={450} curve="css">
        <TitleBlock
          title="Reuse questions"
          subtitle="Choose verified items from your other papers to copy into this exam."
        />
      </RiseView>

      {!targetExamId ? (
        <Note text="Open a draft paper to copy questions into it." />
      ) : targetDetailQ.isLoading ? (
        <GlassFormSkeleton sections={1} label="Loading destination paper" />
      ) : targetDetailQ.isError || targetDetailQ.isPaused ? (
        <StaffLoadIssue title="Destination unavailable" retry={targetDetailQ.refetch} busy={targetDetailQ.isFetching} />
      ) : !targetReady ? (
        <Note text="Select a draft paper before adding questions." />
      ) : sections.length > 0 ? (
        <SelectField
          label="Destination section"
          value={sectionOptions.includes(targetSection) ? targetSection : sectionOptions[0]}
          options={sectionOptions}
          onChange={setTargetSection}
        />
      ) : null}

      <TextField
        icon="search"
        value={search}
        onChangeText={setSearch}
        placeholder="Search question text or paper"
        containerStyle={{ marginTop: 8 }}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 10 }}>
        {subjectPills.map((sub) => {
          const active = sub === subjectFilter;
          return (
            <Pressable
              key={sub}
              onPress={() => setSubjectFilter(sub)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={{
                paddingHorizontal: 14,
                minHeight: 36,
                borderRadius: 30,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: active ? colors.ink : colors.wash,
              }}
            >
              <Text style={{ fontFamily: fonts.bold, fontSize: 12.5, color: active ? colors.paper : colors.ink }}>
                {sub}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Gap size={4} />

      {bankQ.data?.missing && !bankQ.isError && !bankQ.isPaused ? (
        <StaffLoadIssue
          title="Some papers couldn't load"
          detail="Only questions from available papers are shown."
          retry={bankQ.refetch} busy={bankQ.isFetching}
        />
      ) : null}
      {bankQ.isLoading ? (
        <GlassDetailSkeleton variant="questions" label="Loading reusable questions" />
      ) : bankQ.isError || bankQ.isPaused ? (
        <StaffLoadIssue title="Question bank unavailable" retry={bankQ.refetch} busy={bankQ.isFetching} />
      ) : filtered.length === 0 ? (
        bankQ.data?.missing ? null : (
          <Note text={bankItems.length ? 'No questions match this filter.' : 'No reusable questions found in your other papers yet.'} />
        )
      ) : (
        <>
          {pagedBank.items.map((item, idx) => {
            const checked = selectedKeys.includes(item.uniqueKey);
            return (
              <StaggerItem key={item.uniqueKey} family="teacher" index={Math.min(idx, 10)} triggerKey={pagedBank.page}>
                <Pressable
                  onPress={() => toggleSelect(item.uniqueKey)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                >
                  <Panel
                    bordered
                    style={[
                      styles.bankCard,
                      {
                        borderColor: checked ? colors.ink : colors.rule,
                        backgroundColor: checked ? colors.wash : colors.paper,
                      },
                    ]}
                  >
                    <View style={styles.bankTop}>
                      <View
                        style={[
                          styles.checkBox,
                          {
                            borderColor: checked ? colors.ink : colors.muted,
                            backgroundColor: checked ? colors.ink : 'transparent',
                          },
                        ]}
                      >
                        {checked ? <Icon name="check" size={13} color={colors.paper} /> : null}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.bankSource, { color: colors.muted }]} numberOfLines={1}>
                          {`${item.sourceExamTitle}${item.sourceClass ? ` · ${item.sourceClass}` : ''}`}
                        </Text>
                      </View>
                      <Tag label={`Key ${item.correct_option || 'A'}`} />
                    </View>
                    <Gap size={8} />
                    <InlineMathText
                      text={item.question_text}
                      style={[styles.bankStem, { color: colors.ink }]}
                    />
                  </Panel>
                </Pressable>
              </StaggerItem>
            );
          })}
          <PaginationBar
            page={pagedBank.page}
            totalPages={pagedBank.totalPages}
            totalItems={pagedBank.totalItems}
            startIndex={pagedBank.startIndex}
            endIndex={pagedBank.endIndex}
            itemLabel="questions"
            onPrev={pagedBank.prevPage}
            onNext={pagedBank.nextPage}
            onGoToPage={pagedBank.setPage}
          />
        </>
      )}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  bankCard: {
    marginBottom: 10,
    padding: 13,
  },
  bankTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bankSource: {
    fontFamily: fonts.monoMedium,
    fontSize: 11,
  },
  bankStem: {
    fontFamily: fonts.semibold,
    fontSize: 14.5,
    lineHeight: 21,
  },
});
