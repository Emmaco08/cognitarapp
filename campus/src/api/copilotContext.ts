import type { CopilotActorProfile, CopilotMessage, PortalUser } from './types';
import { apiRequest } from './client';

export type StaffRole = 'teacher' | 'admin';
export type PaperFocus = {
  kind: 'exam' | 'ce_exam';
  examId: number;
  name: string;
  className: string;
  section?: { id: number; name: string };
};
export type CopilotFocus = { kind: 'class'; className: string } | PaperFocus;
export type FocusChoice = PaperFocus & { sections: Array<{ id: number; name: string }>; active: boolean };

export const scopeFor = (user: PortalUser | null, role: StaffRole) =>
  user?.role === role && user.school_code && user.username
    ? [user.school_code.toUpperCase(), role, user.username.toLowerCase()].join('|')
    : null;

function clean(value: unknown, limit = 120): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  return trimmed.length <= limit ? trimmed : '';
}

function positiveId(value: unknown): number | null {
  const id = typeof value === 'string' && /^[1-9]\d*$/.test(value) ? Number(value) : value;
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? id : null;
}

// The portal's authoring resolver uses independent ID spaces for school papers
// (teachers) and Common Entrance papers (administrators). Never combine them.
export function focusChoices(profile: CopilotActorProfile | null, role: StaffRole) {
  const papers: FocusChoice[] = [];
  const classes = new Set<string>();
  if (!profile || profile.role !== role) return { papers, classes: [] as string[] };
  const source = role === 'teacher' ? profile.accessible_exams : profile.accessible_ce_exams;
  const classNames = role === 'teacher'
    ? [...profile.assigned_classes, profile.form_class]
    : [...profile.available_classes, ...profile.accessible_exams.map(p => p?.class_name)];
  for (const name of classNames) {
    const label = clean(name, 40);
    if (label) classes.add(label);
  }
  const seen = new Set<number>();
  for (const item of source) {
    const examId = positiveId(item?.id);
    const name = clean(item?.name);
    if (!examId || !name || seen.has(examId)) continue;
    seen.add(examId);
    const sections: FocusChoice['sections'] = [];
    if (Array.isArray(item.sections)) {
      for (const sec of item.sections) {
        const id = positiveId(sec?.id);
        const title = clean(sec?.name, 80);
        if (id && title && !sections.some(s => s.id === id)) sections.push({ id, name: title });
      }
    }
    papers.push({
      kind: role === 'teacher' ? 'exam' : 'ce_exam',
      examId, name, className: clean(item.class_name || item.target_class, 40),
      active: item.active === true, sections,
    });
  }
  return { papers, classes: [...classes] };
}

export function focusLabel(focus: CopilotFocus): string {
  if (focus.kind === 'class') return focus.className;
  return [focus.name, focus.className, focus.section?.name].filter(Boolean).join(' · ');
}

/** Resolve against the current account on every send, never a raw route parameter. */
export function resolveFocus(
  focus: CopilotFocus,
  choices: ReturnType<typeof focusChoices>
): CopilotFocus | null {
  if (focus.kind === 'class') return choices.classes.includes(focus.className) ? focus : null;
  const paper = choices.papers.find(p => p.examId === focus.examId && p.kind === focus.kind);
  if (!paper || paper.name !== focus.name || paper.className !== focus.className) return null;
  const section = paper.sections.find(s => s.id === focus.section?.id && s.name === focus.section?.name);
  if (focus.section && !section) return null;
  return { kind: paper.kind, name: paper.name, className: paper.className, examId: paper.examId, section };
}

export function focusContext(focus: CopilotFocus, role?: string) {
  if (role !== 'admin' && role !== 'teacher') throw Error('A staff account is required.');
  if (focus.kind === 'class') return { page_type: 'class', class_name: focus.className };
  if ((role === 'admin' ? 'ce_exam' : 'exam') !== focus.kind || !positiveId(focus.examId) ||
      (focus.section && !positiveId(focus.section.id))) {
    throw Error('Select a paper available to this account.');
  }
  return {
    page_type: 'questions',
    exam_kind: focus.kind, exam_id: focus.examId, exam_name: focus.name,
    class_name: focus.className || undefined,
    section_id: focus.section?.id, section_name: focus.section?.name,
  };
}

// Only finished, paired turns belong in the next request. Avoid stale commands
// from a failed send, progress labels, cancellation notices and action payloads.
export function completedHistory(
  messages: CopilotMessage[],
  privateMode: boolean,
  containsSecret: (text: string) => boolean,
) {
  const turns: { role: 'user' | 'assistant'; content: string }[][] = [];
  let budget = 12000;
  for (let i = messages.length - 1; i > 0 && turns.length < 10 && budget > 0; i--) {
    const answer = messages[i];
    const ask = messages[i - 1];
    if (answer.role !== 'assistant' || ask.role !== 'user' || answer.is_streaming ||
        answer.stopped || answer.error_code || !ask.content.trim()) continue;
    if ([ask.quoted_text, ask.focus_label, answer.closing_question].some(s => s && containsSecret(s))) continue;
    if ([ask, answer].some(m => (m.privacy === 'private') !== privateMode || containsSecret(m.content))) continue;
    const receipts = [answer.receipt, answer.input_card?.receipt, answer.plan_card?.receipt,
      answer.question_patch?.receipt, ...((answer.proposed_actions ?? []).map(a => a.receipt))];
    const statuses = [...new Set(receipts.flatMap(r => r ? [r.status] : []))];
    const hasProposal = !!(answer.proposed_actions?.length || answer.proposal || answer.input_card || answer.plan_card || answer.question_patch);
    const note = statuses.length ? 'Action status: ' + statuses.join(', ') : hasProposal ? 'Proposal only. No verified action receipt.' : '';
    // Keep conclusions and corrections at the end of long replies as well as their opening.
    const text = answer.content.trim();
    const summary = text.length <= 2400 ? text : text.slice(0, 1500) + '\n[…]\n' + text.slice(-880);
    const pending = !answer.choice_resolved && answer.closing_question?.trim();
    const reply = [summary, pending && !text.includes(pending) ? pending.slice(0, 240) : '', note].filter(Boolean).join('\n');
    if (!reply) continue;
    const request = ask.content.trim().slice(0, 1500);
    const reference = [
      ask.focus_label && 'Focus: ' + ask.focus_label.slice(0, 120),
      ask.quoted_text && 'Quoted context: ' + ask.quoted_text.slice(0, 200),
    ].filter(Boolean).join('\n');
    const prompt = reference && request.length + reference.length < 1500 ? request + '\n' + reference : request;
    if (prompt.length + reply.length > budget) break;
    turns.unshift([{ role: 'user', content: prompt }, { role: 'assistant', content: reply }]);
    budget -= prompt.length + reply.length;
    i--;
  }
  return turns.flat();
}

export interface PaperAudit {
  total: number;
  flagged: number;
  checks: Array<{ label: string; items: number[] }>;
}

/** No question content or person data leaves this routine. Never default a missing key to A. */
export function auditPaper(data: any, paper: PaperFocus): PaperAudit {
  const examId = paper.kind === 'ce_exam' ? data?.selected_exam_id : data?.exam?.local_id ?? data?.exam?.id;
  if (data?.ok !== true || !Array.isArray(data?.questions) || positiveId(examId) !== paper.examId) {
    throw Error('Could not verify the selected paper. Refresh and try again.');
  }
  const checks = ['Missing question text', 'Answer key missing or invalid', 'Missing choices',
    'Repeated choices', 'Possible duplicate questions'].map(label => ({ label, items: [] as number[] }));
  const flagged = new Set<number>();
  const stems = new Map<string, number>();
  const normalize = (s: unknown) => typeof s === 'string' || typeof s === 'number'
    ? String(s).trim().replace(/\s+/g, ' ') : '';
  let total = 0;
  for (const row of data.questions) {
    if (row?.exam_local_id != null && positiveId(row.exam_local_id) !== paper.examId) {
      throw Error('The question list does not match the paper.');
    }
    if (paper.section && positiveId(row?.section_local_id ?? row?.section_id) !== paper.section.id) continue;
    total++;
    const mark = (check: number, n = total) => {
      checks[check].items.push(n);
      flagged.add(n);
    };
    const stem = normalize(row?.question ?? row?.question_text);
    if (!stem && !row?.image_data && !row?.image_url) mark(0);
    if (stem && !row?.image_data && !row?.image_url) {
      const key = JSON.stringify([row?.group_local_id ?? row?.group_id ?? null, stem]);
      const previous = stems.get(key);
      if (previous && previous > 0) {
        mark(4, previous);
        stems.set(key, -1);
      }
      if (previous) mark(4);
      else stems.set(key, total);
    }
    const options = ['a','b','c','d','e'].map((letter, i) => normalize(row?.['option' + (i + 1)] ?? row?.['option_' + letter]));
    const filled = options.filter(Boolean);
    const key = normalize(row?.correct_option ?? row?.answer);
    const isLetter = /^[A-E]$/i.test(key);
    if (!key || (isLetter ? !options[key.toUpperCase().charCodeAt(0)-65] : !filled.includes(key))) mark(1);
    if (filled.length < 2 || options.slice(0, filled.length).some(x => !x)) mark(2);
    if (new Set(filled).size !== filled.length) mark(3);
  }
  return { total, flagged: flagged.size, checks: checks.filter(c => c.items.length) };
}

export async function readPaperAudit(paper: PaperFocus, role: StaffRole, signal?: AbortSignal) {
  focusContext(paper, role);
  const data = paper.kind === 'exam'
    ? await apiRequest<unknown>('/api/v1/portal/exams/' + paper.examId + '/questions', { method: 'GET', signal })
    : await apiRequest<unknown>('/api/v1/portal/common-entrance', {
      method: 'GET', query: { exam_local_id: paper.examId }, signal,
    });
  return auditPaper(data, paper);
}

export function auditPrompt(audit: PaperAudit) {
  const checks = audit.checks.map(c => c.label + ': ' + c.items.length).join('; ');
  if (!audit.total) return 'Help me plan this empty paper. Ask for the topic, level and time limit before drafting questions.';
  return 'I checked ' + audit.total + ' questions in my selected paper. ' +
    (checks ? checks + '. ' : 'Basic checks found no missing keys, repeated stems or choice issues. ') +
    'Use the paper if available. Check for ambiguity, pacing and distractor quality. Explain one fix at a time, cite the question numbers, and tell me if you cannot inspect them. Do not save changes.';
}
