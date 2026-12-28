import type { CopilotQuestionPatchOp, CopilotSourceItem } from './types';

export function cleanOption(value: unknown): string {
  return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
    ? String(value).trim() : '';
}

export function answerLetter(value: unknown): string {
  const key = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return /^[A-D]$/.test(key) ? key : '';
}

/** The insert endpoint would otherwise drop malformed rows or substitute a key. */
export function questionIssue(q: CopilotQuestionPatchOp): string | undefined {
  if (typeof q?.question !== 'string' || !q.question.trim()) return 'Enter the question.';
  if (q.question.trim().length > 4000) return 'Shorten the question to 4,000 characters.';
  const options = [q.option1, q.option2, q.option3, q.option4].map(cleanOption);
  if (!options[0] || !options[1]) return 'Fill in options A and B.';
  if (options[3] && !options[2]) return 'Fill in option C or move D to C.';
  if (options.some(option => option.length > 1000)) return 'Use at most 1,000 characters per option.';
  const filled = options.filter(Boolean);
  if (new Set(filled).size !== filled.length) return 'Each option needs a different answer.';
  const key = answerLetter(q.answer);
  if (!key || !options[key.charCodeAt(0) - 65]) return 'Choose an answer that has an option.';
  return undefined;
}

export function needsReview(q: CopilotQuestionPatchOp): boolean {
  return Boolean(q.flagged || q.verification?.ok === false || questionIssue(q));
}

export function isSourceLink(url: unknown): url is string {
  // RN 0.76 does not implement URL.hostname/username on all native builds.
  return typeof url === 'string' &&
    /^https?:\/\/(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d{1,5})?(?:[/?#][^\s\\]*)?$/i.test(url);
}

/** A trace records attempts, not results. Require material the teacher can inspect. */
export function hasResearchEvidence(sources?: CopilotSourceItem[]): boolean {
  return Boolean(sources?.some(s => isSourceLink(s.url) && s.excerpt?.trim()));
}

export function isInsertAction(action: unknown): boolean {
  return typeof action === 'string' &&
    ['insert_questions_to_exam', 'insert_ce_questions', 'add_ce_questions'].includes(action.trim());
}

/** Server scopes idempotency keys by school, actor and action. Reuse across thread reloads. */
export function patchKey(thread: string | null | undefined, message: string, undo: boolean): string {
  const prefix = undo ? 'mobile:undo:' : 'mobile:add:';
  const key = prefix + (thread ? thread + ':' : '') + message;
  return key.length <= 120 ? key : prefix + message.slice(-100);
}

/** Preserve source indices across pages. An advisory flag can be accepted by
 * staff in bulk, but cannot make an incomplete question insertable. */
export function reviewSelection(ops: CopilotQuestionPatchOp[], selected: boolean[]) {
  const invalid: number[] = [];
  const flagged: number[] = [];
  const questions = ops.filter((q, i) => {
    if (!selected[i]) return false;
    if (questionIssue(q)) invalid.push(i);
    else if (needsReview(q)) flagged.push(i);
    return true;
  });
  return { questions, invalid, flagged };
}
