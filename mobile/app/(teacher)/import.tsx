import { StaffLoadIssue } from '../../src/components/staff/StaffLoadIssue';
import React, { useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { bulkImportQuestions, fetchExamDetail, fetchExams, parseQuestionsWithAI } from '../../src/api';
import { questionIssue } from '../../src/api/copilotReview';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  CircleButton,
  Gap,
  GlassFormSkeleton,
  Note,
  Panel,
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

function isBinaryDoc(name: string, mime?: string): boolean {
  const lower = [mime, name].join(' ').toLowerCase();
  return lower.endsWith('.docx') || lower.endsWith('.pdf') || lower.includes('wordprocessingml') || lower.includes('pdf');
}

export default function TeacherImportScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ examId?: string }>();
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);

  const papers = useQuery({ queryKey: ['teacher-exams'], queryFn: () => fetchExams() });
  const draftExams = (papers.data?.exams ?? []).filter((e) => !e.is_active);
  const [paperId, setPaperId] = useState(Number(params.examId) || 0);
  const [rawText, setRawText] = useState('');
  const [pickedFile, setPickedFile] = useState<{
    name: string;
    mimeType?: string;
    file_base64?: string;
  } | null>(null);
  const [parsed, setParsed] = useState<Array<Record<string, any>>>([]);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);

  const [sectionId, setSectionId] = useState<number | null>(null);
  const [index, setIndex] = useState(0);
  const lock = useRef(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const targetExam = draftExams.find(e => e.id === paperId);
  const paperLabels = draftExams.map(e => e.title + ' · #' + e.id);
  const detail = useQuery({
    queryKey: ['exam-detail', paperId],
    queryFn: () => fetchExamDetail(paperId),
    enabled: Boolean(targetExam && user?.role === 'teacher'),
  });
  const sections = detail.data?.sections ?? [];
  const sectionLabels = sections.map(s => s.title + ' · #' + s.id);
  const section = sections.length === 1 ? sections[0] : sections.find(s => s.id === sectionId);
  const ready = user?.role === 'teacher' && papers.isSuccess && !papers.isPaused &&
    detail.isSuccess && !detail.isPaused && !detail.isFetching &&
    detail.data.exam.id === paperId && !detail.data.exam.is_active &&
    (!sections.length || (section && section.id > 0));
  const current = parsed[index];
  const missing = parsed.findIndex(q => !q.checked);
  const issue = current ? questionIssue({
    question: current.question_text, answer: current.correct_option,
    option1: current.option_a, option2: current.option_b, option3: current.option_c, option4: current.option_d,
  }) : undefined;
  const invalidIndex=parsed.findIndex(q=>questionIssue({
    question:q.question_text,answer:q.correct_option,option1:q.option_a,option2:q.option_b,option3:q.option_c,option4:q.option_d,
  }));
  const canImport = invalidIndex === -1 && Boolean(targetExam && ready && parsed.length && missing === -1 && !unconfirmed);
  const clearPreview = () => {
    setParsed([]);
    setIndex(0);
    setUnconfirmed(false);
  };

  const handlePickFile = async () => {
    if (lock.current) return;
    lock.current = true;
    setParsing(true);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: [
          'text/*',
          'application/json',
          'application/pdf',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        ],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      const name = asset.name || 'document';
      const mimeType = asset.mimeType || '';
      const binary = isBinaryDoc(name, mimeType);

      if (Platform.OS === 'web') {
        const webFile: File | undefined = (asset as any).file;
        if (webFile) {
          if (binary) {
            const b64 = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => {
                const str = String(reader.result || '');
                resolve(str.includes(',') ? str.split(',')[1] : str);
              };
              reader.onerror = () => reject(new Error('read failed'));
              reader.readAsDataURL(webFile);
            });
            setPickedFile({ name, mimeType, file_base64: b64 });
          } else {
            const text = await webFile.text();
            if (text.length>30000) return showToast('Split the file into sections of up to 30,000 characters.');
            setRawText(text);
            setPickedFile({ name, mimeType });
          }
        }
      } else if (asset.uri) {
        if (binary) {
          const b64 = await FileSystem.readAsStringAsync(asset.uri, {
            encoding: FileSystem.EncodingType.Base64,
          });
          setPickedFile({ name, mimeType, file_base64: b64 });
        } else {
          const content = await FileSystem.readAsStringAsync(asset.uri);
          if (content.length>30000) return showToast('Split the file into sections of up to 30,000 characters.');
          setRawText(content);
          setPickedFile({ name, mimeType });
        }
      }
      if (binary) setRawText('');
      clearPreview();
      showToast(`Loaded ${name}`);
    } catch {
      showToast('Could not read file.');
    } finally {
      lock.current = false;
      setParsing(false);
    }
  };

  const handleParse = async () => {
    if (lock.current) return;
    if (!rawText.trim() && !pickedFile?.file_base64) {
      showToast('Paste question text or choose a DOCX, PDF, CSV, or TXT file first.');
      return;
    }
    lock.current = true;
    setParsing(true);
    try {
      const res = await parseQuestionsWithAI(
        {
          text: rawText.trim() || undefined,
          file_base64: pickedFile?.file_base64,
          file_name: pickedFile?.name,
          exam_id: targetExam?.id,
        },
        user?.role
      );
      setIndex(0);
      setParsed(res.questions.map(q => ({ ...q, checked: false })));
      showToast(`Parsed ${res.questions.length} question${res.questions.length === 1 ? '' : 's'}`);
    } catch (err: any) {
      showToast(err?.message || 'Could not parse questions.');
    } finally {
      lock.current = false;
      setParsing(false);
    }
  };

  const handleImport = async () => {
    if (lock.current || !canImport) return;
    if (!targetExam) {
      showToast('Create a draft paper first.');
      return;
    }
    if (!parsed.length) {
      showToast('Parse questions before importing.');
      return;
    }
    lock.current = true;
    setImporting(true);
    try {
      // Never take section/group IDs from generated text or a different paper.
      const questions = parsed.map(q => ({ ...q, section_id: section?.id ?? null, group_id: null }));
      const res = await bulkImportQuestions(targetExam.id, { questions }, user?.role);
      clearPreview();
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: ['exam-detail', targetExam.id] }),
        queryClient.invalidateQueries({ queryKey: ['teacher-exams'] }),
      ]);
      showToast(`Imported ${res.imported_count} question${res.imported_count === 1 ? '' : 's'}`);
      router.replace({ pathname: '/(teacher)/paper', params: { examId: String(targetExam.id) } } as any);
    } catch (err: any) {
      if (err?.code === 'IMPORT_UNCONFIRMED' || err?.isNetwork || err?.status >= 500 || err?.status === 408) {
        setUnconfirmed(true);
        showToast('Check the paper before trying another import.');
      } else showToast(err?.message || 'Import failed.');
    } finally {
      lock.current = false;
      setImporting(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="Import questions" />}
      footer={
        unconfirmed ? (
          <PrimaryButton title="Check paper" onPress={() =>
            router.replace({ pathname: '/(teacher)/paper', params: { examId: String(paperId) } } as any)
          } />
        ) : parsed.length > 0 ? (
          <PrimaryButton
            title={importing ? 'Importing...' : `Import ${parsed.length} question${parsed.length === 1 ? '' : 's'}`}
            icon="check"
            disabled={!canImport || importing || parsing}
            loading={importing}
            onPress={handleImport}
          />
        ) : (
          <PrimaryButton
            title={parsing ? 'Parsing...' : 'Parse questions'}
            icon="arrow-right"
            loading={parsing}
            onPress={handleParse}
          />
        )
      }
      keyboardAware
    >
      <TitleBlock
        title="Smart import"
        subtitle="Upload a DOCX, PDF, CSV, JSON, or text file, or paste questions directly."
      />

      {papers.isLoading ? (
        <GlassFormSkeleton sections={1} label="Loading draft papers" />
      ) : papers.isError || papers.isPaused ? (
        <StaffLoadIssue title="Draft papers unavailable" retry={papers.refetch} busy={papers.isFetching} />
      ) : draftExams.length > 0 ? (
        <SelectField
          label="Destination draft paper"
          value={paperLabels[draftExams.findIndex(e => e.id === paperId)] || ''}
          options={paperLabels}
          onChange={choice => {
            if (lock.current || unconfirmed) return;
            setPaperId(draftExams[paperLabels.indexOf(choice)].id);
            setSectionId(null);
          }}
        />
      ) : (
        <Note text="Create an inactive draft paper before importing questions." />
      )}

      {targetExam && papers.isSuccess && !papers.isPaused ? (
        detail.isError || detail.isPaused ? (
          <SecondaryButton compact title="Retry loading sections" onPress={() => void detail.refetch()} />
        ) : detail.isLoading ? (
          <GlassFormSkeleton sections={1} label="Loading draft sections" />
        ) : detail.data?.exam.is_active ? (
          <Note text="This paper is live. Choose another draft." />
        ) : sections.length ? (
          <SelectField
            label="Destination section"
            value={sectionLabels[sections.findIndex(s => s.id === section?.id)] || ''}
            options={sectionLabels}
            onChange={choice => {
              if (!lock.current && !unconfirmed) setSectionId(sections[sectionLabels.indexOf(choice)].id);
            }}
          />
        ) : null
      ) : null}
      <Gap size={12} />
      <SecondaryButton title="Choose a document" icon="upload" disabled={parsing || importing || unconfirmed} onPress={handlePickFile} />

      {pickedFile ? (
        <Panel style={styles.fileChip}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.fileName, { color: colors.ink }]} numberOfLines={1}>
              {pickedFile.name}
            </Text>
            <Text style={[styles.fileMeta, { color: colors.muted }]}>
              {pickedFile.file_base64 ? 'Binary file ready for AI extraction' : 'Text loaded below'}
            </Text>
          </View>
          <CircleButton
            icon="x"
            size={30}
            iconSize={14}
            accessibilityLabel="Clear file"
            disabled={parsing || importing || unconfirmed}
            onPress={() => { setPickedFile(null); setRawText(''); clearPreview(); }}
          />
        </Panel>
      ) : null}

      <TextField
        label="Or paste questions"
        multiline
        value={rawText}
        editable={!parsing && !importing && !unconfirmed}
        onChangeText={text => { setRawText(text); setPickedFile(null); clearPreview(); }}
        placeholder="1. What is the SI unit of force?&#10;A. Watt  B. Joule  C. Newton  D. Pascal&#10;Answer: C"
      />

      {unconfirmed ? (
        <Note text="Import not confirmed. Inspect the paper before starting another import to avoid duplicate questions." />
      ) : current ? (
        <>
          <Subtitle title={'Answer check · ' + parsed.filter(q => q.checked).length + ' of ' + parsed.length} />
          {missing!==-1 && parsed.length>1 && <SecondaryButton compact
            title={invalidIndex===-1?'Accept all answer keys':'Review question '+(invalidIndex+1)}
            disabled={importing || parsing}
            onPress={()=>{
              if(invalidIndex!==-1){ setIndex(invalidIndex);return; }
              setParsed(prev=>prev.map(q=>({...q,checked:true})));
              showToast('Answer keys accepted. Review the destination before importing.');
            }}/>}
          <Panel bordered style={styles.previewCard}>
            <View style={styles.previewHead}>
              <Tag label={'Q' + (index + 1) + (current.checked ? ' · Key ' + current.correct_option :
                current.correct_option ? ' · Suggested ' + current.correct_option : ' · No answer key')} />
              <CircleButton
                icon="trash"
                size={44}
                transparent
                disabled={importing}
                accessibilityLabel="Remove this question"
                onPress={() => {
                  setParsed(prev => prev.filter((_, i) => i !== index));
                  setIndex(Math.max(0, Math.min(index, parsed.length - 2)));
                }}
              />
            </View>
            <InlineMathText text={current.question_text || 'Missing question'} style={[styles.previewStem, { color: colors.ink }]} />
            <Text style={[styles.fileMeta, { color: colors.muted }]}>Tap the correct option to confirm the key.</Text>
            {(['A', 'B', 'C', 'D'] as const).map(letter => {
              const text = current['option_' + letter.toLowerCase()];
              if (!text) return null;
              const chosen = current.checked && current.correct_option === letter;
              const color = chosen ? colors.paper : colors.ink;
              return (
                <Pressable
                  key={letter}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: chosen }}
                  accessibilityLabel={letter + '. ' + text}
                  disabled={importing}
                  style={[styles.answer, { backgroundColor: chosen ? colors.ink : colors.wash }]}
                  onPress={() => {
                    if (lock.current) return;
                    const next = parsed.map((q, i) => i === index ? { ...q, correct_option: letter, checked: true } : q);
                    if (questionIssue({
                      question: current.question_text, option1: current.option_a, option2: current.option_b,
                      option3: current.option_c, option4: current.option_d, answer: letter,
                    })) return;
                    setParsed(next);
                    const nextMissing = next.findIndex((q, i) => i > index && !q.checked);
                    const remaining = next.findIndex(q => !q.checked);
                    if (remaining >= 0) setIndex(nextMissing >= 0 ? nextMissing : remaining);
                  }}
                >
                  <Text style={{ color, fontFamily: fonts.bold }}>{letter}</Text>
                  <View style={{ flex: 1 }}><InlineMathText text={text} style={{ color }} /></View>
                </Pressable>
              );
            })}
            {issue ? <Note text={issue + ' Remove this question if the options are incomplete.'} /> : null}
            <View style={styles.previewHead}>
              <SecondaryButton compact title="Previous" disabled={index === 0 || importing} onPress={() => setIndex(index - 1)} />
              <SecondaryButton compact title="Next" disabled={index + 1 >= parsed.length || importing} onPress={() => setIndex(index + 1)} />
            </View>
          </Panel>
          {!targetExam ? <Note text="Select a destination draft above." />
            : sections.length > 1 && !section ? <Note text="Select the section for these questions above." /> : null}
        </>
      ) : null}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  fileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
    paddingVertical: 10,
  },
  fileName: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
  },
  fileMeta: {
    fontFamily: fonts.medium,
    fontSize: 12,
    marginTop: 2,
  },
  answer: {
    minHeight: 48, padding: 12, borderRadius: 14, gap: 12, flexDirection: 'row', alignItems: 'center',
  },
  previewCard: {
    marginBottom: 10,
    padding: 12,
    gap: 6,
  },
  previewHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewStem: {
    fontFamily: fonts.semibold,
    fontSize: 14.5,
    lineHeight: 21,
  },
});
