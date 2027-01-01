import { StaffLoadIssue } from '../../src/components/staff/StaffLoadIssue';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import {
  bulkImportQuestions,
  createRegularExam,
  fetchExamDetail,
  fetchExams,
  parseQuestionsWithAI,
} from '../../src/api';
import { questionIssue } from '../../src/api/copilotReview';
import {
  MAX_CLIENT_UPLOAD_BYTES,
  base64ByteSize,
  cleanBase64ImageDataUrl,
  cleanBase64String,
  isBinaryImportFile,
  isImageImportFile,
  readWebUriAsBase64,
  readWebUriAsText,
} from '../../src/utils/importFileUtils';
import { useAuthStore } from '../../src/stores/authStore';
import { useUiStore } from '../../src/stores/uiStore';
import { useTheme } from '../../src/theme/ThemeContext';
import { fonts } from '../../src/theme/tokens';
import { runWithExternalIntent } from '../../src/components/system/externalIntent';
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

interface PickedImportFile {
  name: string;
  mimeType?: string;
  file_base64?: string;
  image_data_urls?: string[];
}

export default function TeacherImportScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ examId?: string }>();
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const school = useAuthStore((s) => s.school);
  const showToast = useUiStore((s) => s.showToast);

  const papers = useQuery({ queryKey: ['teacher-exams'], queryFn: () => fetchExams() });
  const draftExams = useMemo(
    () => (papers.data?.exams ?? []).filter((e) => !e.is_active),
    [papers.data?.exams]
  );

  const realClasses = useMemo(() => {
    const set = new Set<string>();
    (papers.data?.classes ?? []).forEach((c) => c && set.add(c));
    (user?.assigned_classes ?? []).forEach((c) => c && set.add(c));
    (school?.classes ?? []).forEach((c) => c && set.add(c));
    return Array.from(set);
  }, [papers.data?.classes, user?.assigned_classes, school?.classes]);

  const realSubjects = useMemo(() => {
    const set = new Set<string>();
    (papers.data?.subjects ?? []).forEach((s) => s.name && set.add(s.name));
    if (user?.subject_specialty) set.add(user.subject_specialty);
    return Array.from(set);
  }, [papers.data?.subjects, user?.subject_specialty]);

  const initialParamExamId = Number(params.examId) || 0;
  const [destMode, setDestMode] = useState<'existing' | 'create'>(
    initialParamExamId > 0 ? 'existing' : 'existing'
  );
  const [modeTouched, setModeTouched] = useState(initialParamExamId > 0);
  const [paperId, setPaperId] = useState(initialParamExamId);
  const [newTitle, setNewTitle] = useState('');
  const [newClass, setNewClass] = useState('');
  const [newSubject, setNewSubject] = useState('');
  const [newDuration, setNewDuration] = useState('45');

  const [rawText, setRawText] = useState('');
  const [pickedFile, setPickedFile] = useState<PickedImportFile | null>(null);
  const [parsed, setParsed] = useState<Array<Record<string, any>>>([]);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);

  const [sectionId, setSectionId] = useState<number | null>(null);
  const [index, setIndex] = useState(0);
  const lock = useRef(false);
  const [unconfirmed, setUnconfirmed] = useState(false);

  // Auto-select first draft paper or switch to create-new mode when no drafts exist.
  useEffect(() => {
    if (!papers.isSuccess) return;
    if (draftExams.length > 0) {
      if (!paperId || !draftExams.some((e) => e.id === paperId)) {
        setPaperId(draftExams[0].id);
      }
    } else if (!modeTouched) {
      setDestMode('create');
    }
  }, [papers.isSuccess, draftExams, paperId, modeTouched]);

  useEffect(() => {
    if (!newClass && realClasses.length > 0) setNewClass(realClasses[0]);
  }, [realClasses, newClass]);

  useEffect(() => {
    if (!newSubject && realSubjects.length > 0) setNewSubject(realSubjects[0]);
  }, [realSubjects, newSubject]);

  const targetExam = draftExams.find((e) => e.id === paperId);
  const paperLabels = draftExams.map((e) => e.title + ' · #' + e.id);
  const detail = useQuery({
    queryKey: ['exam-detail', paperId],
    queryFn: () => fetchExamDetail(paperId),
    enabled: Boolean(destMode === 'existing' && targetExam && user?.role === 'teacher'),
  });
  const sections = detail.data?.sections ?? [];
  const sectionLabels = sections.map((s) => s.title + ' · #' + s.id);
  const section = sections.length === 1 ? sections[0] : sections.find((s) => s.id === sectionId);

  const existingReady =
    user?.role === 'teacher' &&
    papers.isSuccess &&
    !papers.isPaused &&
    Boolean(targetExam) &&
    detail.isSuccess &&
    !detail.isPaused &&
    !detail.isFetching &&
    detail.data.exam.id === paperId &&
    !detail.data.exam.is_active &&
    (!sections.length || Boolean(section && section.id > 0));

  const parsedDuration = Math.max(5, Math.min(360, Number(newDuration) || 45));
  const createReady =
    user?.role === 'teacher' &&
    papers.isSuccess &&
    !papers.isPaused &&
    newTitle.trim().length > 0 &&
    newClass.trim().length > 0 &&
    (realSubjects.length === 0 || newSubject.trim().length > 0);

  const destinationReady = destMode === 'create' ? createReady : existingReady;

  const current = parsed[index];
  const missing = parsed.findIndex((q) => !q.checked);
  const issue = current
    ? questionIssue({
        question: current.question_text,
        answer: current.correct_option,
        option1: current.option_a,
        option2: current.option_b,
        option3: current.option_c,
        option4: current.option_d,
      })
    : undefined;
  const invalidIndex = parsed.findIndex((q) =>
    questionIssue({
      question: q.question_text,
      answer: q.correct_option,
      option1: q.option_a,
      option2: q.option_b,
      option3: q.option_c,
      option4: q.option_d,
    })
  );
  const canImport =
    invalidIndex === -1 &&
    Boolean(destinationReady && parsed.length && missing === -1 && !unconfirmed);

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
      const res = await runWithExternalIntent(() =>
        DocumentPicker.getDocumentAsync({
          type:
            Platform.OS === 'android'
              ? '*/*'
              : [
                  'text/*',
                  'text/csv',
                  'application/json',
                  'application/pdf',
                  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                  'image/*',
                ],
          copyToCacheDirectory: true,
        })
      );
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      const name = asset.name || 'document';
      const mimeType = asset.mimeType || '';
      const isImg = isImageImportFile(name, mimeType);
      const binary = isBinaryImportFile(name, mimeType);

      if (Platform.OS === 'web') {
        const webFile = (asset as any).file as Blob | undefined;
        if (binary) {
          const b64 = await readWebUriAsBase64(asset.uri || '', webFile);
          if (!b64) throw new Error('Could not read file.');
          if (base64ByteSize(b64) > MAX_CLIENT_UPLOAD_BYTES) {
            showToast('Choose a file under 3.2 MB.');
            return;
          }
          if (isImg) {
            const dataUrl = cleanBase64ImageDataUrl(b64, mimeType || 'image/jpeg');
            setPickedFile({ name, mimeType, image_data_urls: [dataUrl] });
          } else {
            setPickedFile({ name, mimeType, file_base64: b64 });
          }
        } else {
          const text = await readWebUriAsText(asset.uri || '', webFile);
          if (text.length > 180000) {
            showToast('Split very large text files into smaller sections.');
            return;
          }
          setRawText(text);
          setPickedFile({ name, mimeType });
        }
      } else if (asset.uri) {
        if (binary) {
          const info = await FileSystem.getInfoAsync(asset.uri);
          if (!info.exists) throw new Error('File is no longer available.');
          if ('size' in info && typeof info.size === 'number' && info.size > MAX_CLIENT_UPLOAD_BYTES) {
            showToast('Choose a file under 3.2 MB.');
            return;
          }
          const b64 = cleanBase64String(
            await FileSystem.readAsStringAsync(asset.uri, {
              encoding: FileSystem.EncodingType.Base64,
            })
          );
          if (isImg) {
            const dataUrl = cleanBase64ImageDataUrl(b64, mimeType || 'image/jpeg');
            setPickedFile({ name, mimeType, image_data_urls: [dataUrl] });
          } else {
            setPickedFile({ name, mimeType, file_base64: b64 });
          }
        } else {
          const content = await FileSystem.readAsStringAsync(asset.uri);
          if (content.length > 180000) {
            showToast('Split very large text files into smaller sections.');
            return;
          }
          setRawText(content);
          setPickedFile({ name, mimeType });
        }
      }
      if (binary) setRawText('');
      if (!newTitle.trim()) {
        const stem = name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        if (stem) setNewTitle(stem.slice(0, 90));
      }
      clearPreview();
      showToast(`Loaded ${name}`);
    } catch {
      showToast('Could not read file.');
    } finally {
      lock.current = false;
      setParsing(false);
    }
  };

  const handlePickPhoto = async (fromCamera: boolean) => {
    if (lock.current) return;
    lock.current = true;
    setParsing(true);
    try {
      if (fromCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          showToast('Camera permission is required.');
          return;
        }
      }
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        base64: Platform.OS !== 'web',
        quality: 0.72,
        allowsMultipleSelection: !fromCamera,
        selectionLimit: 4,
      };
      const res = await runWithExternalIntent(() =>
        fromCamera
          ? ImagePicker.launchCameraAsync(options)
          : ImagePicker.launchImageLibraryAsync(options)
      );
      if (res.canceled || !res.assets?.length) return;

      const dataUrls: string[] = [];
      for (const asset of res.assets.slice(0, 4)) {
        let b64 = asset.base64 ? cleanBase64String(asset.base64) : '';
        if (!b64 && Platform.OS === 'web') {
          const webFile = (asset as any).file as Blob | undefined;
          b64 = await readWebUriAsBase64(asset.uri || '', webFile).catch(() => '');
        }
        if (!b64 && asset.uri && Platform.OS !== 'web') {
          b64 = cleanBase64String(
            await FileSystem.readAsStringAsync(asset.uri, {
              encoding: FileSystem.EncodingType.Base64,
            })
          );
        }
        if (!b64) continue;
        if (base64ByteSize(b64) > MAX_CLIENT_UPLOAD_BYTES) {
          showToast('One of the photos is over 3.2 MB. Try a tighter crop.');
          continue;
        }
        const url = cleanBase64ImageDataUrl(b64, asset.mimeType || 'image/jpeg');
        if (url) dataUrls.push(url);
      }
      if (!dataUrls.length) {
        showToast('Could not read the selected photo.');
        return;
      }
      const label =
        dataUrls.length === 1
          ? res.assets[0].fileName || 'Exam page photo.jpg'
          : `${dataUrls.length} exam page photos`;
      setPickedFile({ name: label, mimeType: 'image/jpeg', image_data_urls: dataUrls });
      setRawText('');
      clearPreview();
      showToast(`Loaded ${label}`);
    } catch {
      showToast('Could not read photo.');
    } finally {
      lock.current = false;
      setParsing(false);
    }
  };

  const handleParse = async () => {
    if (lock.current) return;
    if (!rawText.trim() && !pickedFile?.file_base64 && !pickedFile?.image_data_urls?.length) {
      showToast('Paste question text, choose a file (DOCX, PDF, XLSX, CSV, JSON, TXT), or scan a photo first.');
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
          images: pickedFile?.image_data_urls,
          exam_id: destMode === 'existing' ? targetExam?.id : undefined,
        },
        user?.role
      );
      if (res.exam_meta) {
        if (res.exam_meta.name && !newTitle.trim()) setNewTitle(String(res.exam_meta.name));
        if (res.exam_meta.exam_class && realClasses.includes(String(res.exam_meta.exam_class))) {
          setNewClass(String(res.exam_meta.exam_class));
        }
        if (res.exam_meta.subject_tag) {
          const matchedSubj = realSubjects.find(
            (s) => s.toLowerCase() === String(res.exam_meta?.subject_tag).trim().toLowerCase()
          );
          if (matchedSubj) setNewSubject(matchedSubj);
        }
        if (res.exam_meta.duration && Number(res.exam_meta.duration) >= 5) {
          setNewDuration(String(res.exam_meta.duration));
        }
      }
      setIndex(0);
      setParsed(
        res.questions.map((q: any) => {
          const hasValid =
            q.answer_detected !== false &&
            !questionIssue({
              question: q.question_text,
              answer: q.correct_option,
              option1: q.option_a,
              option2: q.option_b,
              option3: q.option_c,
              option4: q.option_d,
            });
          return { ...q, checked: hasValid };
        })
      );
      const needsCheckCount = res.questions.filter((q: any) => q.answer_detected === false || !q.correct_option).length;
      showToast(
        needsCheckCount > 0
          ? `Parsed ${res.questions.length} question${res.questions.length === 1 ? '' : 's'} (${needsCheckCount} need answer check)`
          : `Parsed ${res.questions.length} question${res.questions.length === 1 ? '' : 's'}`
      );
    } catch (err: any) {
      showToast(err?.message || 'Could not parse questions.');
    } finally {
      lock.current = false;
      setParsing(false);
    }
  };

  const handleImport = async () => {
    if (lock.current || !canImport) return;
    if (!parsed.length) {
      showToast('Parse questions before importing.');
      return;
    }
    lock.current = true;
    setImporting(true);
    try {
      if (destMode === 'create') {
        const cleanTitle = newTitle.trim();
        const cleanClass = newClass.trim();
        const cleanSubject = newSubject.trim() || realSubjects[0] || 'General';
        const sectionNames = Array.from(
          new Set(
            parsed
              .map((q) => String(q.section_name || q.section_title || 'Section A').trim())
              .filter(Boolean)
          )
        );
        const sectionsPayload = (sectionNames.length ? sectionNames : ['Section A']).map((sn) => ({
          section_name: sn,
          questions_to_show: 0,
          randomize: true,
        }));
        const questionsPayload = parsed.map((q) => ({
          question_text: q.question_text,
          option_a: q.option_a,
          option_b: q.option_b,
          option_c: q.option_c,
          option_d: q.option_d,
          correct_option: q.correct_option,
          explanation: q.explanation ?? '',
          section_name: String(q.section_name || q.section_title || 'Section A').trim() || 'Section A',
          difficulty: q.difficulty || 'medium',
          mandatory: Boolean(q.mandatory),
        }));
        const created = await createRegularExam(
          {
            title: cleanTitle,
            subject: cleanSubject,
            target_class: cleanClass,
            duration_minutes: parsedDuration,
            sections: sectionsPayload,
            questions: questionsPayload,
          },
          user?.role
        );
        clearPreview();
        await Promise.allSettled([
          queryClient.invalidateQueries({ queryKey: ['teacher-exams'] }),
          queryClient.invalidateQueries({ queryKey: ['exam-detail', created.exam.id] }),
        ]);
        showToast(
          `Created ${cleanTitle} with ${questionsPayload.length} question${questionsPayload.length === 1 ? '' : 's'}`
        );
        router.replace({ pathname: '/(teacher)/paper', params: { examId: String(created.exam.id) } } as any);
        return;
      }

      if (!targetExam) {
        showToast('Choose a draft paper or switch to Create new paper.');
        return;
      }
      // Never take section/group IDs from generated text or a different paper.
      const questions = parsed.map((q) => ({ ...q, section_id: section?.id ?? null, group_id: null }));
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
        showToast('Check your papers before trying another import.');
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
          <PrimaryButton
            title={destMode === 'existing' && paperId ? 'Check paper' : 'Check papers'}
            onPress={() =>
              destMode === 'existing' && paperId
                ? router.replace({ pathname: '/(teacher)/paper', params: { examId: String(paperId) } } as any)
                : router.replace('/(teacher)/(tabs)/papers' as any)
            }
          />
        ) : parsed.length > 0 ? (
          <PrimaryButton
            title={
              importing
                ? destMode === 'create'
                  ? 'Creating paper...'
                  : 'Importing...'
                : destMode === 'create'
                ? `Create paper & import ${parsed.length}`
                : `Import ${parsed.length} question${parsed.length === 1 ? '' : 's'}`
            }
            icon="check"
            disabled={!canImport || importing || parsing}
            loading={importing}
            onPress={handleImport}
          />
        ) : (
          <PrimaryButton
            title={parsing ? 'Extracting questions...' : 'Parse questions'}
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
        subtitle="Upload DOCX, PDF, XLSX, CSV, JSON, TXT, or scan exam photos, or paste questions directly."
      />

      {papers.isLoading ? (
        <GlassFormSkeleton sections={1} label="Loading draft papers" />
      ) : papers.isError || papers.isPaused ? (
        <StaffLoadIssue title="Draft papers unavailable" retry={papers.refetch} busy={papers.isFetching} />
      ) : (
        <>
          <View style={styles.modeRow}>
            <Pressable
              disabled={importing || unconfirmed || draftExams.length === 0}
              onPress={() => {
                setModeTouched(true);
                setDestMode('existing');
              }}
              style={[
                styles.modePill,
                {
                  backgroundColor: destMode === 'existing' ? colors.ink : colors.wash,
                  borderColor: destMode === 'existing' ? colors.ink : colors.rule,
                  opacity: draftExams.length === 0 ? 0.45 : 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.modePillText,
                  { color: destMode === 'existing' ? colors.paper : colors.ink },
                ]}
              >
                Add to draft{draftExams.length ? ` (${draftExams.length})` : ''}
              </Text>
            </Pressable>
            <Pressable
              disabled={importing || unconfirmed}
              onPress={() => {
                setModeTouched(true);
                setDestMode('create');
              }}
              style={[
                styles.modePill,
                {
                  backgroundColor: destMode === 'create' ? colors.ink : colors.wash,
                  borderColor: destMode === 'create' ? colors.ink : colors.rule,
                },
              ]}
            >
              <Text
                style={[
                  styles.modePillText,
                  { color: destMode === 'create' ? colors.paper : colors.ink },
                ]}
              >
                + Create new paper
              </Text>
            </Pressable>
          </View>

          {destMode === 'existing' ? (
            draftExams.length > 0 ? (
              <>
                <SelectField
                  label="Destination draft paper"
                  value={paperLabels[draftExams.findIndex((e) => e.id === paperId)] || ''}
                  options={paperLabels}
                  onChange={(choice) => {
                    if (lock.current || unconfirmed) return;
                    const idx = paperLabels.indexOf(choice);
                    if (idx >= 0) {
                      setPaperId(draftExams[idx].id);
                      setSectionId(null);
                    }
                  }}
                />
                {targetExam ? (
                  detail.isError || detail.isPaused ? (
                    <SecondaryButton compact title="Retry loading sections" onPress={() => void detail.refetch()} />
                  ) : detail.isLoading ? (
                    <GlassFormSkeleton sections={1} label="Loading draft sections" />
                  ) : detail.data?.exam.is_active ? (
                    <Note text="This paper is live. Choose another draft or create a new paper." />
                  ) : sections.length ? (
                    <SelectField
                      label="Destination section"
                      value={sectionLabels[sections.findIndex((s) => s.id === section?.id)] || ''}
                      options={sectionLabels}
                      onChange={(choice) => {
                        if (!lock.current && !unconfirmed) {
                          const idx = sectionLabels.indexOf(choice);
                          if (idx >= 0) setSectionId(sections[idx].id);
                        }
                      }}
                    />
                  ) : null
                ) : null}
              </>
            ) : (
              <Note text="No inactive draft papers found. Switch to Create new paper to import directly." />
            )
          ) : (
            <View style={{ gap: 8 }}>
              <TextField
                label="New paper title"
                value={newTitle}
                editable={!importing && !unconfirmed}
                onChangeText={setNewTitle}
                placeholder="e.g. SS2 Biology Mid-Term Test"
              />
              {realClasses.length > 0 ? (
                <SelectField
                  label="Target class"
                  value={newClass}
                  options={realClasses}
                  onChange={(v) => {
                    if (!importing && !unconfirmed) setNewClass(v);
                  }}
                />
              ) : (
                <Note text="No classes are assigned to your account yet. Ask an administrator to assign classes." />
              )}
              {realSubjects.length > 0 ? (
                <SelectField
                  label="Subject"
                  value={newSubject}
                  options={realSubjects}
                  onChange={(v) => {
                    if (!importing && !unconfirmed) setNewSubject(v);
                  }}
                />
              ) : null}
              <TextField
                label="Duration (minutes)"
                keyboardType="numeric"
                value={newDuration}
                editable={!importing && !unconfirmed}
                onChangeText={(t) => setNewDuration(t.replace(/[^0-9]/g, '').slice(0, 3))}
                placeholder="45"
              />
            </View>
          )}
        </>
      )}

      <Gap size={12} />
      <View style={styles.pickerActions}>
        <SecondaryButton
          title="Choose document"
          icon="upload"
          disabled={parsing || importing || unconfirmed}
          onPress={handlePickFile}
          style={{ flex: 1 }}
        />
      </View>
      <View style={styles.photoRow}>
        {Platform.OS !== 'web' ? (
          <SecondaryButton
            compact
            title="Scan photo"
            icon="camera"
            disabled={parsing || importing || unconfirmed}
            onPress={() => void handlePickPhoto(true)}
            style={{ flex: 1 }}
          />
        ) : null}
        <SecondaryButton
          compact
          title={Platform.OS === 'web' ? 'Upload exam photo' : 'Photo library'}
          icon="image"
          disabled={parsing || importing || unconfirmed}
          onPress={() => void handlePickPhoto(false)}
          style={{ flex: 1 }}
        />
      </View>

      {pickedFile ? (
        <Panel style={styles.fileChip}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.fileName, { color: colors.ink }]} numberOfLines={1}>
              {pickedFile.name}
            </Text>
            <Text style={[styles.fileMeta, { color: colors.muted }]}>
              {pickedFile.image_data_urls?.length
                ? `${pickedFile.image_data_urls.length} page image${pickedFile.image_data_urls.length === 1 ? '' : 's'} ready for vision extraction`
                : pickedFile.file_base64
                ? 'Document ready for extraction'
                : 'Text loaded below'}
            </Text>
          </View>
          <CircleButton
            icon="x"
            size={30}
            iconSize={14}
            accessibilityLabel="Clear file"
            disabled={parsing || importing || unconfirmed}
            onPress={() => {
              setPickedFile(null);
              setRawText('');
              clearPreview();
            }}
          />
        </Panel>
      ) : null}

      <TextField
        label="Or paste questions"
        multiline
        value={rawText}
        editable={!parsing && !importing && !unconfirmed}
        onChangeText={(text) => {
          setRawText(text);
          setPickedFile(null);
          clearPreview();
        }}
        placeholder="1. What is the SI unit of force?&#10;A. Watt  B. Joule  C. Newton  D. Pascal&#10;Answer: C"
      />

      {unconfirmed ? (
        <Note text="Import not confirmed. Inspect your papers before starting another import to avoid duplicate questions." />
      ) : current ? (
        <>
          <Subtitle title={'Answer check · ' + parsed.filter((q) => q.checked).length + ' of ' + parsed.length} />
          {missing !== -1 ? (
            <SecondaryButton
              compact
              title={invalidIndex === -1 ? 'Accept all answer keys' : 'Review question ' + (invalidIndex + 1)}
              disabled={importing || parsing}
              onPress={() => {
                if (invalidIndex !== -1) {
                  setIndex(invalidIndex);
                  return;
                }
                setParsed((prev) => prev.map((q) => ({ ...q, checked: true })));
                showToast('Answer keys accepted. Review the destination before importing.');
              }}
            />
          ) : null}
          <Panel bordered style={styles.previewCard}>
            <View style={styles.previewHead}>
              <Tag
                label={
                  'Q' +
                  (index + 1) +
                  (current.checked
                    ? ' · Key ' + current.correct_option
                    : current.correct_option
                    ? ' · Suggested ' + current.correct_option
                    : ' · No answer key')
                }
              />
              <CircleButton
                icon="trash"
                size={44}
                transparent
                disabled={importing}
                accessibilityLabel="Remove this question"
                onPress={() => {
                  setParsed((prev) => prev.filter((_, i) => i !== index));
                  setIndex(Math.max(0, Math.min(index, parsed.length - 2)));
                }}
              />
            </View>
            <InlineMathText
              text={current.question_text || 'Missing question'}
              style={[styles.previewStem, { color: colors.ink }]}
            />
            <Text style={[styles.fileMeta, { color: colors.muted }]}>
              Tap the correct option to confirm or change the answer key.
            </Text>
            {(['A', 'B', 'C', 'D'] as const).map((letter) => {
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
                    const next = parsed.map((q, i) =>
                      i === index ? { ...q, correct_option: letter, checked: true } : q
                    );
                    if (
                      questionIssue({
                        question: current.question_text,
                        option1: current.option_a,
                        option2: current.option_b,
                        option3: current.option_c,
                        option4: current.option_d,
                        answer: letter,
                      })
                    ) {
                      return;
                    }
                    setParsed(next);
                    const nextMissing = next.findIndex((q, i) => i > index && !q.checked);
                    const remaining = next.findIndex((q) => !q.checked);
                    if (remaining >= 0) setIndex(nextMissing >= 0 ? nextMissing : remaining);
                  }}
                >
                  <Text style={{ color, fontFamily: fonts.bold }}>{letter}</Text>
                  <View style={{ flex: 1 }}>
                    <InlineMathText text={text} style={{ color }} />
                  </View>
                </Pressable>
              );
            })}
            {issue ? <Note text={issue + ' Remove this question if the options are incomplete.'} /> : null}
            <View style={styles.previewHead}>
              <SecondaryButton compact title="Previous" disabled={index === 0 || importing} onPress={() => setIndex(index - 1)} />
              <SecondaryButton
                compact
                title="Next"
                disabled={index + 1 >= parsed.length || importing}
                onPress={() => setIndex(index + 1)}
              />
            </View>
          </Panel>
          {destMode === 'existing' ? (
            !targetExam ? (
              <Note text="Select a destination draft above or switch to Create new paper." />
            ) : sections.length > 1 && !section ? (
              <Note text="Select the section for these questions above." />
            ) : null
          ) : !createReady ? (
            <Note text="Enter a title and choose a class above to create the new paper." />
          ) : null}
        </>
      ) : null}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  modeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  modePill: {
    flex: 1,
    minHeight: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  modePillText: {
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  pickerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  photoRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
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
    minHeight: 48,
    padding: 12,
    borderRadius: 14,
    gap: 12,
    flexDirection: 'row',
    alignItems: 'center',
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
