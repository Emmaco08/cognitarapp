import { ApiError } from '../api/client';
import type { ExamItem, StudentResultSummary } from '../api/types';

export interface EntryIssue {
  title: string;
  detail?: string;
  icon?: string;
}

// A connection or service failure should never be described as a rejected password or ID.
export function portalIssue(error: unknown): EntryIssue {
  if (error instanceof ApiError) {
    if (error.isNetwork) {
      return { title: 'Couldn’t reach your school', detail: 'Check your connection and try again.', icon: 'wifi' };
    }
    if (error.status === 429) {
      return { title: 'Too many attempts', detail: 'Wait a little, then try again.', icon: 'clock' };
    }
    if (error.isPaused || error.status === 403) {
      return {
        title: error.isPaused ? 'Access paused' : 'Access restricted',
        detail: error.schoolNotice || 'Contact your school administrator for help.',
        icon: 'lock',
      };
    }
  }
  return { title: 'The portal isn’t responding', detail: 'Try again in a moment.', icon: 'server' };
}

export function registrationOptions(values?: string[]): string[] {
  return Array.from(new Set((values ?? []).map((v) => v.trim()).filter(Boolean)));
}

export function passwordChecks(value: string) {
  return [
    { label: '8+ characters', met: value.length >= 8 },
    { label: 'Uppercase', met: /[A-Z]/.test(value) },
    { label: 'Lowercase', met: /[a-z]/.test(value) },
    { label: 'Number', met: /[0-9]/.test(value) },
  ];
}

// Keep a live attempt first if the school returns overlapping lists during refresh.
export function homePapers(active: ExamItem[], available: ExamItem[]): ExamItem[] {
  const papers = new Map<number, ExamItem>();
  for (const paper of [...active, ...available]) {
    if (papers.has(paper.id)) continue;
    if (paper.attempt_status && !['not_started', 'in_progress', 'paused'].includes(paper.attempt_status)) continue;
    papers.set(paper.id, paper);
  }
  const priority = (exam: ExamItem) =>
    exam.attempt_status === 'in_progress' ? 0 : exam.attempt_status === 'paused' ? 1 : 2;
  return [...papers.values()].sort((a, b) => priority(a) - priority(b));
}

export function answerProgress(exam: ExamItem) {
  const { answered_count: answered, question_count: total } = exam;
  if (exam.attempt_status !== 'in_progress' && exam.attempt_status !== 'paused') return null;
  if (answered == null || !Number.isFinite(answered) || !Number.isFinite(total) || total <= 0) return null;
  if (answered < 0 || answered > total) return null;
  return { label: `${answered} of ${total} answered`, percent: (answered / total) * 100 };
}

export function resultPreview(result: StudentResultSummary): { detail: string; value: string | null } {
  if (!result.released) return { detail: 'Awaiting release', value: null };
  if (result.is_jamb && result.jamb_score != null && Number.isFinite(result.jamb_score)) {
    const maximum = result.total_questions > 0 ? result.total_questions : 400;
    return { detail: result.subject === 'JAMB UTME' ? 'JAMB score' : 'Scaled score', value: `${result.jamb_score}/${maximum}` };
  }
  const hasScore = result.score != null && Number.isFinite(result.score) && result.total_questions > 0;
  return {
    detail: hasScore ? `${result.score} of ${result.total_questions} correct` : 'Result released',
    value: result.percentage != null && Number.isFinite(result.percentage)
      ? `${Math.round(result.percentage)}%` : null,
  };
}
