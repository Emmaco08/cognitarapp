import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { getApiBaseUrl } from '../api/client';
import type { ExamQuestion } from '../api/types';
import { QuestionComposeView } from '../components/staff/StaffSharedViews';
import {
  BottomSheet, Cell, CircleButton, Deck, Gap, GlassDetailSkeleton, Note, PaginationBar, PrimaryButton,
  ScreenFrame, SecondaryButton, Subtitle, TextField, TitleBlock, TopBar, usePagination,
} from '../components/ui';
import { useAuthStore } from '../stores/authStore';
import { useUiStore } from '../stores/uiStore';
import { useTheme } from '../theme/ThemeContext';
import { fonts } from '../theme/tokens';
import { MAX_DRAFTS, MAX_QUESTIONS, ownerOf, PaperDraft, paperDetails, prepareQuestion, StaffRole } from './draft';
import { readShelf, saveShelf, Shelf } from './vault';
import { chooseDesktopDraft, shareDesktopDraft } from './files';
import { SendDraft } from './SendDraft';
import { TestRun } from './TestRun';

function currentOwner() {
  const { user, school } = useAuthStore.getState();
  return ownerOf(user, school?.school_code, getApiBaseUrl());
}

export function OfflineDrafts() {
  const user = useAuthStore(s => s.user);
  const school = useAuthStore(s => s.school);
  const owner = ownerOf(user, school?.school_code, getApiBaseUrl());
  if (!owner || !user || user.role === 'student') return (
    <ScreenFrame header={<TopBar title="Offline drafts" />}>
      <Note text="Sign in to your staff account before using offline drafts." />
    </ScreenFrame>
  );
  return <DraftDesk key={owner} owner={owner} role={user.role} />;
}

type Mode = 'shelf' | 'details' | 'paper' | 'question' | 'run' | 'send';
type Dialog = 'discard' | 'delete' | 'remove' | 'share' | 'unlock' | 'end' | '';

function DraftDesk({ owner, role }: { owner: string; role: StaffRole }) {
  const { colors } = useTheme();
  const router = useRouter();
  const showToast = useUiStore(s => s.showToast);
  const offline = useUiStore(s => s.isOffline);
  const [shelf, setShelf] = useState<Shelf | null>(null);
  const latest = useRef<Shelf | null>(null);
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState('');
  const [mode, setMode] = useState<Mode>('shelf');
  const [dialog, setDialog] = useState<Dialog>('');
  const [id, setId] = useState('');
  const [index, setIndex] = useState(-1);
  const [title, setTitle] = useState('');
  const [className, setClassName] = useState('');
  const [subject, setSubject] = useState('');
  const [minutes, setMinutes] = useState('30');
  const paper = shelf?.papers.find(p => p.id === id);
  const paged = usePagination(paper?.questions ?? [], 8, id);
  const count = paper?.questions.length ?? 0;
  const canCreate = (shelf?.papers.length ?? 0) < MAX_DRAFTS;
  const teacher = role === 'teacher';
  const transfer = paper?.transfer;
  const open = (page: Mode) => { setDialog(''); setIssue(''); setMode(page); };

  async function run(job: () => Promise<void>, bubble = false) {
    if (locked.current) { if (bubble) throw new Error('Wait for the previous save.'); return; }
    locked.current = true;
    setBusy(true);
    setIssue('');
    try { await job(); }
    catch (e: any) {
      if (bubble) throw e;
      setDialog('');
      setIssue(e?.message || 'Could not finish. Try again.');
    } finally { locked.current = false; setBusy(false); }
  }

  const load = () => run(async () => {
    latest.current = await readShelf(owner);
    setShelf(latest.current);
  });
  useEffect(() => { void load(); }, []);

  const store = async (next: PaperDraft | null) => {
    const base = latest.current;
    if (!base || currentOwner() !== owner) throw new Error('Sign in again to save this draft.');
    const rows = next && !base.papers.some(p => p.id === next.id)
      ? [...base.papers, next]
      : next ? base.papers.map(p => p.id === next.id ? next : p) : base.papers.filter(p => p.id !== id);
    const updated = await saveShelf(base, rows);
    latest.current = updated;
    setShelf(updated);
  };

  const back = () => {
    if (locked.current) return;
    if (mode === 'shelf') {
      if (router.canGoBack()) router.back();
      else router.replace(teacher ? '/(teacher)/(tabs)/papers' : '/(admin)/(tabs)/papers');
    } else if (mode === 'paper') { setId(''); open('shelf'); }
    else if (mode === 'question' || mode === 'details') setDialog('discard');
    else if (mode === 'run') setDialog('end');
    else open('paper');
  };
  useEffect(() => {
    if (Platform.OS !== 'android' || mode === 'shelf') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      back();
      return true;
    });
    return () => sub.remove();
  });

  const editDetails = (row?: PaperDraft) => {
    setId(row?.id || '');
    setTitle(row?.title || ''); setSubject(row?.subject || (teacher ? '' : 'Common Entrance'));
    setClassName(row?.className || (teacher ? '' : 'JSS 1')); setMinutes(String(row?.minutes ?? 30));
    open('details');
  };
  const saveDetails = () => run(async () => {
    const details = paperDetails(title, className, subject, minutes);
    const updated = { ...details, id: paper?.id || String(Date.now()), questions: paper?.questions ?? [] };
    await store(updated); setId(updated.id); open('paper');
  });
  const importFile = () => run(async () => {
    const draft = await chooseDesktopDraft(String(Date.now()));
    if (!draft) return;
    await store(draft); setId(draft.id); open('paper');
  });
  const saveQuestion = (answer: Partial<ExamQuestion>, more = false) => run(async () => {
    if (!paper || transfer) throw new Error('Reopen the original draft.');
    const existing = paper.questions[index];
    const q = prepareQuestion({ ...answer, section_name: existing?.section_name });
    const questions = existing ? paper.questions.map((prev, i) => i === index ? q : prev) : [...paper.questions, q];
    await store({ ...paper, questions });
    if (!more) { paged.setPage(Math.floor((existing ? index : count) / 8) + 1); open('paper'); }
    showToast('Question saved locally');
  }, true);

  const confirm = () => run(async () => {
    setDialog('');
    if (dialog === 'discard') { open(paper ? 'paper' : 'shelf'); return; }
    if (!paper) return;
    if (dialog === 'end') open('paper');
    if (dialog === 'share' && teacher && currentOwner() === owner) await shareDesktopDraft(paper);
    if (dialog === 'delete') { await store(null); setId(''); open('shelf'); }
    if (dialog === 'remove') await store({ ...paper, questions: paper.questions.filter((_, i) => i !== index) });
    if (dialog === 'unlock' && transfer?.phase === 'check') await store({ ...paper, transfer: undefined });
  });
  const prompts = {
    discard: ['Discard changes?', 'Your unsaved edits will be lost. Questions already saved will stay on this device.', 'Discard edits'],
    end: ['Leave test run?', 'Your practice answers will be cleared. The draft stays on this device.', 'Leave test run'],
    delete: ['Delete local draft?', 'This removes the paper and answer key from this device only. Portal papers will not change.', 'Delete draft'],
    remove: ['Remove question?', 'Question ' + (index + 1) + ' will be removed from this draft only.', 'Remove question'],
    share: ['Export answer key?', 'The JSON file includes correct answers in plain text. Transfer only to a trusted school PC. Import it through Teacher → Import exam. No live paper is created here.', 'Export JSON'],
    unlock: ['Checked the paper?', 'Only unlock after checking which questions arrived. Remove any that were added before retrying. Nothing is sent now.', 'I checked the paper'],
  };
  const modal = dialog ? (
    <BottomSheet visible title={prompts[dialog][0]} onClose={() => setDialog('')}>
      <Note text={prompts[dialog][1]} />
      <PrimaryButton title={prompts[dialog][2]} loading={busy} onPress={confirm} />
      <Gap size={10} />
      <SecondaryButton title="Cancel" onPress={() => setDialog('')} />
    </BottomSheet>
  ) : null;
  const warning = issue ? <Note title="Could not finish" text={issue} /> : null;
  if (!shelf) return (
    <ScreenFrame header={<TopBar title="Offline drafts" onBack={back} />}>
      {issue ? <>{warning}<SecondaryButton title="Try again" onPress={load} /></> : <GlassDetailSkeleton />}
    </ScreenFrame>
  );
  if (mode === 'question' && paper && !transfer) return <>
    <QuestionComposeView title={index < 0 ? 'Offline question' : 'Edit question'} onBack={back} textOnly
      initial={index < 0 ? { correct_option: '' } : { ...paper.questions[index], id: index + 1 }}
      onSave={answer => saveQuestion(answer)} onSaveAndNext={index < 0 ? answer => saveQuestion(answer, true) : undefined} />
    {modal}
  </>;
  if (mode === 'run' && paper) return <><TestRun paper={paper} close={back} done={() => open('paper')} />{modal}</>;
  if (mode === 'send' && paper) return <SendDraft owner={owner} currentOwner={currentOwner}
    role={role} paper={paper} back={back} record={tx => store({ ...paper, transfer: tx })} />;
  if (mode === 'details') return (
    <ScreenFrame keyboardAware header={<TopBar title={paper ? 'Edit draft' : 'New draft'} onBack={back} />}
      footer={<PrimaryButton title="Save on this device" icon="save" loading={busy} onPress={saveDetails} />}>
      <TitleBlock title={teacher ? 'Regular paper' : 'Common Entrance'} subtitle="Write and test questions without a connection." />
      {warning}
      <TextField label="Paper title" placeholder="e.g. First term revision" value={title} onChangeText={setTitle} maxLength={100} />
      <TextField label="Class" placeholder="e.g. JSS 2" value={className} onChangeText={setClassName} maxLength={100} />
      <TextField label="Subject" placeholder="Use the school subject name" value={subject} onChangeText={setSubject} maxLength={100} />
      <TextField label="Test run · minutes" keyboardType="number-pad" value={minutes} onChangeText={setMinutes} maxLength={3} />
      {modal}
    </ScreenFrame>
  );
  if (mode === 'paper' && paper) return (
    <ScreenFrame header={<TopBar title="Paper draft" onBack={back} right={
      transfer ? undefined : <CircleButton accessibilityLabel="Edit paper details" icon="edit" onPress={() => editDetails(paper)} />
    } />} footer={!transfer && count < MAX_QUESTIONS ?
      <PrimaryButton title="Add question" icon="plus" disabled={busy} onPress={() => { setIndex(-1); open('question'); }} /> : undefined}>
      <TitleBlock title={paper.title} subtitle={[paper.subject, paper.className, paper.minutes + ' min'].join(' · ')} />
      {warning}
      {transfer ? <Note title={transfer.phase === 'confirmed' ? 'Questions added' : 'Transfer not confirmed'}
        text={transfer.title + ' · #' + transfer.examId + (transfer.phase === 'confirmed' ? '. Saved on the portal, not published.' :
          '. Inspect the destination before retrying. Some questions may have arrived.')}>
        {transfer.phase === 'check' ? <SecondaryButton title="I checked the destination" onPress={() => setDialog('unlock')} /> : null}
      </Note> : null}
      {count ? <>
        <Deck>
          <Cell title="Test run" icon="play" subtitle="Try all questions and review your score" onPress={() => open('run')} />
          {!transfer && !offline ? <Cell title="Send to portal" borderTop icon="upload"
            subtitle="Review an inactive paper first" onPress={() => open('send')} /> : null}
          {teacher ? <Cell title="Export for PC" borderTop icon="download" subtitle="Desktop exam JSON · includes keys"
            onPress={() => setDialog('share')} /> : null}
        </Deck>
        {offline && !transfer ? <Note text="Reconnect to add these questions to a portal draft." /> : null}
        <Subtitle title={'Questions · ' + count} />
        <Deck>
          {paged.items.map((q, i) => {
            const pos = paged.startIndex - 1 + i;
            return (
              <View key={pos} style={[styles.questionRow, { borderTopColor: colors.rule, borderTopWidth: i ? 1 : 0 }]}>
                <View style={{ flex: 1 }}>
                  <Cell title={(pos + 1) + '. ' + q.question_text} subtitle={q.section_name + ' · Key ' + q.correct_option}
                    compact right={null} onPress={!transfer ? () => { setIndex(pos); open('question'); } : undefined} />
                </View>
                {!transfer ? <CircleButton icon="trash" size={44} transparent accessibilityLabel={'Remove question ' + (pos + 1)}
                  onPress={() => { setIndex(pos); setDialog('remove'); }} /> : null}
              </View>
            );
          })}
        </Deck>
        <PaginationBar {...paged} itemLabel="questions" onNext={paged.nextPage} onPrev={paged.prevPage} onGoToPage={paged.setPage} />
      </> : <Note title="Start with a question" text="Write text or maths, choose a correct option and add an explanation. Run through the paper before sending it." />}
      <Gap size={16} />
      <SecondaryButton title="Delete local draft" icon="trash" disabled={busy} onPress={() => setDialog('delete')} />
      {modal}
    </ScreenFrame>
  );
  return (
    <ScreenFrame header={<TopBar title="Offline drafts" onBack={back} />}
      footer={canCreate ? <PrimaryButton title="New draft" disabled={busy} icon="plus" onPress={() => editDetails()} /> : undefined}>
      <View style={[styles.hero, { backgroundColor: colors.heroBg }]}>
        <Text style={[styles.small, { color: colors.heroMuted }]}>{teacher ? 'TEACHER  /  REGULAR' : 'ADMIN  /  COMMON ENTRANCE'}</Text>
        <Text style={[styles.head, { color: colors.heroInk }]}>{teacher ? 'Paper workshop' : 'Entrance workshop'}</Text>
        <Text style={[styles.body, { color: colors.heroMuted }]}>Write and test papers here. You decide when to send them to your school.</Text>
      </View>
      {warning}
      <Subtitle title={Platform.OS === 'web' ? 'This browser session' : 'On this device'} />
      {Platform.OS === 'web' ? <Note text="Browser drafts are temporary. Refreshing or closing this page clears them." /> : null}
      {shelf.papers.length ? <Deck>{shelf.papers.map((p, i) => (
        <Cell title={p.title} key={p.id} icon={p.transfer?.phase === 'confirmed' ? 'check-circle' : 'doc'} borderTop={i > 0}
          subtitle={p.className + ' · ' + p.questions.length + (p.questions.length === 1 ? ' question' : ' questions') +
            (p.transfer ? p.transfer.phase === 'confirmed' ? ' · Sent' : ' · Check transfer' : '')}
          onPress={() => { setId(p.id); open('paper'); }} />
      ))}</Deck> : <Note text="No drafts yet. Start a new paper to add your first question." />}
      {!canCreate ? <Note text="You have 10 drafts. Remove a finished draft to make room." /> : null}
      {teacher && canCreate ? <>
        <Gap size={14} />
        <SecondaryButton title="Import desktop JSON" icon="folder" onPress={importFile} loading={busy} />
        <Note plain text="Text and maths only, up to 200 KB. Review answer keys after import. Passages appear with each question. Random draws and exam settings are not copied." />
      </> : null}
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 26, padding: 22, gap: 12 },
  head: { fontFamily: fonts.extrabold, fontSize: 27, lineHeight: 34, letterSpacing: -1 },
  small: { fontFamily: fonts.monoMedium, fontSize: 11, lineHeight: 17 },
  body: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 22 },
  questionRow: { flexDirection: 'row', alignItems: 'center', paddingRight: 8 },
});
