import React, { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Cell, Deck, Gap, GlassDetailSkeleton, Note, PrimaryButton, ScreenFrame, SecondaryButton, SelectField, TitleBlock, TopBar } from '../components/ui';
import { PaperDraft, StaffRole, Transfer } from './draft';
import { checkConflicts, Choice, Destination, destinations, inspectTarget, Target, transferDraft } from './transfer';

type Props = {
  role: StaffRole; paper: PaperDraft; owner: string;
  currentOwner: () => string | null; back: () => void;
  record: (tx: Transfer) => Promise<void>;
};

export function SendDraft({ role, paper, owner, currentOwner, back, record }: Props) {
  const [list, setList] = useState<Destination[]>([]);
  const [target, setTarget] = useState<Target | null>(null);
  const [section, setSection] = useState<Choice | null>(null);
  const [issue, setIssue] = useState('');
  const [busy, setBusy] = useState(true);
  const lock = useRef(false);
  const mounted = useRef(true);
  const query = useQueryClient();
  const count = paper.questions.length;
  const conflicts = target ? checkConflicts(paper, target) : 0;

  async function perform(job: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setIssue('');
    setBusy(true);
    try { await job(); }
    catch (e: any) { setIssue(e?.message || 'Could not reach your school.'); }
    finally { lock.current = false; setBusy(false); }
  }
  const load = () => perform(async () => {
    setTarget(null);
    setList(await destinations(role));
  });
  useEffect(() => {
    mounted.current = true;
    void load();
    return () => { mounted.current = false; };
  }, []);

  const pick = (choice: Destination) => perform(async () => {
    const detail = await inspectTarget(role, choice);
    setTarget(detail);
    setSection(detail.sections.length === 1 ? detail.sections[0] : null);
  });

  const send = () => perform(async () => {
    if (!target) return;
    await transferDraft({ role, paper, owner, target, section, record,
      currentOwner: () => mounted.current ? currentOwner() : null });
    const keys = role === 'admin'
      ? [['admin-ce-detail', target.id], ['admin-ce']]
      : [['exam-detail', target.id], ['teacher-exams']];
    keys.forEach(queryKey => { void query.invalidateQueries({ queryKey }); });
    back();
  });

  const label = (s: Choice) => s.title + ' · #' + s.id;
  return (
    <ScreenFrame header={<TopBar title="Send to portal" onBack={() => { if (!lock.current) back(); }} />}>
      <TitleBlock title={paper.title} subtitle={count + (count === 1 ? ' question' : ' questions') + ' · ' + paper.className} />
      {issue ? <Note title="Could not finish" text={issue} /> : null}
      {paper.transfer && !busy ? <SecondaryButton title="Review transfer" onPress={back} /> : target ? <>
        <Note title={label(target)} text={target.className + ' · ' + target.existing.length + ' questions already on this paper.'} />
        {target.sections.length ? <SelectField label="Destination section" value={section ? label(section) : ''}
          options={target.sections.map(label)}
          onChange={value => { if (!busy) setSection(target.sections.find(s => label(s) === value) ?? null); }} /> : null}
        <Gap size={14} />
        {conflicts ? <Note title="Matching questions" text={conflicts + ' stems already appear on that paper. Check them before adding more.'} /> :
          <Note title="Append questions only" text="All questions will go into one section. The portal keeps its own title, class and timer. Nothing will be published." />}
        <PrimaryButton title="Confirm and add" icon="upload" loading={busy}
          disabled={!!conflicts || (target.sections.length > 0 && !section)} onPress={send} />
        <Gap size={10} />
        <SecondaryButton disabled={busy} title="Choose another paper" onPress={load} />
      </> : busy ? <GlassDetailSkeleton /> : <>
        <Note text={list.length ? 'Choose an inactive ' + (role === 'admin' ? 'Common Entrance' : 'regular') + ' paper to review before sending.' :
          'No eligible paper found. Create an inactive ' + (role === 'admin' ? 'Common Entrance' : 'regular') + ' paper online, then return here.'} />
        {list.length ? <Deck>{list.map((row, i) => <Cell key={row.id} title={label(row)}
          subtitle={row.className} borderTop={i > 0} onPress={() => pick(row)} />)}</Deck> : null}
        <Gap size={10} />
        <SecondaryButton title="Refresh papers" icon="refresh" onPress={load} />
      </>}
    </ScreenFrame>
  );
}
