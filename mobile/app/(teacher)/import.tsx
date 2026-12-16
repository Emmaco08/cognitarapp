import React, { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { bulkImportQuestions, fetchExams, parseQuestionsWithAI } from '../../src/api';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import {
  CircleButton,
  Gap,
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
  const lower = `${name} ${mime || ''}`.toLowerCase();
  return lower.endsWith('.docx') || lower.endsWith('.pdf') || lower.includes('wordprocessingml') || lower.includes('pdf');
}

export default function TeacherImportScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ examId?: string }>();
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const showToast = useUiStore((s) => s.showToast);

  const { data } = useQuery({ queryKey: ['teacher-exams'], queryFn: () => fetchExams() });
  const draftExams = (data?.exams ?? []).filter((e) => !e.is_active);
  const [selectedTitle, setSelectedTitle] = useState('');
  const [rawText, setRawText] = useState('');
  const [pickedFile, setPickedFile] = useState<{
    name: string;
    mimeType?: string;
    file_base64?: string;
  } | null>(null);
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
            setRawText(text.slice(0, 30000));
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
          const content = await FileSystem.readAsStringAsync(asset.uri).catch(() => '');
          if (content) setRawText(content.slice(0, 30000));
          setPickedFile({ name, mimeType });
        }
      }
      setParsed([]);
      showToast(`Loaded ${name}`);
    } catch {
      showToast('Could not read file.');
    }
  };

  const handleParse = async () => {
    if (!rawText.trim() && !pickedFile?.file_base64) {
      showToast('Paste question text or choose a DOCX, PDF, CSV, or TXT file first.');
      return;
    }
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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['exam-detail', targetExam.id] }),
        queryClient.invalidateQueries({ queryKey: ['teacher-exams'] }),
      ]);
      showToast(`Imported ${res.imported_count} question${res.imported_count === 1 ? '' : 's'}`);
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
            title={importing ? 'Importing...' : `Import ${parsed.length} question${parsed.length === 1 ? '' : 's'}`}
            icon="check"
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
      <SecondaryButton title="Choose document (DOCX, PDF, TXT)" icon="upload" onPress={handlePickFile} />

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
            onPress={() => setPickedFile(null)}
          />
        </Panel>
      ) : null}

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
          {parsed.slice(0, 40).map((q, idx) => (
            <Panel key={idx} bordered style={styles.previewCard}>
              <View style={styles.previewHead}>
                <Tag label={`Q${idx + 1} · Key ${q.correct_option || 'A'}`} />
                <CircleButton
                  icon="trash"
                  size={28}
                  iconSize={13}
                  transparent
                  accessibilityLabel="Remove parsed question"
                  onPress={() => setParsed((prev) => prev.filter((_, i) => i !== idx))}
                />
              </View>
              <InlineMathText
                text={String(q.question_text || q.question || 'Question')}
                style={[styles.previewStem, { color: colors.ink }]}
              />
            </Panel>
          ))}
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
