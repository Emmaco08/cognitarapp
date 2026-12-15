import React, { useState } from 'react';
import { Platform } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { bulkImportQuestions, fetchExams, parseQuestionsWithAI } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import {
  Cell,
  Gap,
  Note,
  PrimaryButton,
  ScreenFrame,
  SecondaryButton,
  SelectField,
  Subtitle,
  TextField,
  TitleBlock,
  TopBar,
} from '../../src/components/ui';

export default function TeacherImportScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ examId?: string }>();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);

  const { data } = useQuery({ queryKey: ['teacher-exams'], queryFn: () => fetchExams() });
  const draftExams = (data?.exams ?? []).filter((e) => !e.is_active);
  const [selectedTitle, setSelectedTitle] = useState('');
  const [rawText, setRawText] = useState('');
  const [parsed, setParsed] = useState<Array<Record<string, any>>>([]);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);

  const targetExam =
    draftExams.find((e) => e.id === Number(params.examId || 0)) ??
    draftExams.find((e) => e.title === selectedTitle) ??
    draftExams[0];

  const handlePickFile = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['text/*', 'application/json', 'application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      if (Platform.OS !== 'web' && asset.uri) {
        const content = await FileSystem.readAsStringAsync(asset.uri).catch(() => '');
        if (content) setRawText(content.slice(0, 20000));
      }
      showToast(`Loaded ${asset.name}`);
    } catch {
      showToast('Could not read file.');
    }
  };

  const handleParse = async () => {
    if (!rawText.trim()) {
      showToast('Paste question text or pick a document first.');
      return;
    }
    setParsing(true);
    try {
      const res = await parseQuestionsWithAI(
        { text: rawText.trim(), exam_id: targetExam?.id },
        user?.role
      );
      setParsed(res.questions);
      showToast(`Parsed ${res.questions.length} question${res.questions.length === 1 ? '' : 's'}`);
    } catch (err: any) {
      showToast(err?.message || 'Could not parse questions.');
    } finally {
      setParsing(false);
    }
  };

  const handleImport = async () => {
    if (!targetExam) {
      showToast('Create a draft paper first.');
      return;
    }
    if (!parsed.length) {
      showToast('Parse questions before importing.');
      return;
    }
    setImporting(true);
    try {
      const res = await bulkImportQuestions(targetExam.id, { questions: parsed }, user?.role);
      await queryClient.invalidateQueries({ queryKey: ['exam-detail', targetExam.id] });
      showToast(`Imported ${res.imported_count} questions`);
      router.replace({ pathname: '/(teacher)/paper', params: { examId: String(targetExam.id) } } as any);
    } catch (err: any) {
      showToast(err?.message || 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <ScreenFrame
      header={<TopBar title="Import questions" />}
      footer={
        parsed.length > 0 ? (
          <PrimaryButton
            title={importing ? 'Importing...' : `Import ${parsed.length} questions`}
            icon="check"
            loading={importing}
            onPress={handleImport}
          />
        ) : (
          <PrimaryButton
            title={parsing ? 'Parsing...' : 'Parse questions'}
            icon="arrow"
            loading={parsing}
            onPress={handleParse}
          />
        )
      }
      keyboardAware
    >
      <TitleBlock
        title="Smart import"
        subtitle="Upload a text, CSV, JSON, or DOCX file, or paste questions directly."
      />

      {draftExams.length > 0 ? (
        <SelectField
          label="Destination draft paper"
          value={targetExam?.title || draftExams[0].title}
          options={draftExams.map((e) => e.title)}
          onChange={setSelectedTitle}
        />
      ) : (
        <Note text="Create an inactive draft paper before importing questions." />
      )}

      <Gap size={12} />
      <SecondaryButton title="Choose document" icon="upload" onPress={handlePickFile} />

      <TextField
        label="Or paste questions"
        multiline
        value={rawText}
        onChangeText={setRawText}
        placeholder="1. What is the SI unit of force?&#10;A. Watt  B. Joule  C. Newton  D. Pascal&#10;Answer: C"
      />

      {parsed.length > 0 ? (
        <>
          <Subtitle title={`Preview (${parsed.length})`} />
          {parsed.slice(0, 12).map((q, idx) => (
            <Cell
              key={idx}
              icon="check-circle"
              title={`${idx + 1}. ${q.question_text || q.question || 'Question'}`}
              subtitle={`Answer: ${q.correct_option || 'A'}`}
              borderTop={idx > 0}
            />
          ))}
        </>
      ) : null}
    </ScreenFrame>
  );
}
