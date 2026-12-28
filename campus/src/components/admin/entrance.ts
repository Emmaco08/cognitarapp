import type { CommonEntranceApplicant, CommonEntranceExam } from '../../api/types';

// When an exam is removed or access changes, the portal sends its first accessible
// exam instead. Never redirect an existing edit, delete or start action to it.
export function requestedExam(
  data: { selected_exam_id: number; exams: CommonEntranceExam[] } | undefined,
  id: number
) {
  if (!Number.isSafeInteger(id) || id <= 0 || data?.selected_exam_id !== id) return undefined;
  return data.exams.find((e) => e.id === id);
}

// Candidates without a sitting have numeric local IDs, not attempt IDs. A live
// sitting can have a provisional score of zero. Neither belongs in the merit list.
export function isGradedAttempt(a: CommonEntranceApplicant): boolean {
  return typeof a.id === 'string' && !!a.id.trim() && !!a.completed_at &&
    a.percentage != null && Number.isFinite(a.percentage) && a.percentage >= 0 && a.percentage <= 100;
}

export function parseCutoff(text: string): number | null {
  const value = text.trim();
  if (!/^\d+(?:\.\d+)?$/.test(value)) return null;
  const n = Number(value);
  return n >= 0 && n <= 100 ? n : null;
}

export function paperOption(exam: Pick<CommonEntranceExam, 'id' | 'title'>) {
  return `${exam.title} · #${exam.id}`;
}

export function teacherOption(teacher: { id: number; full_name: string; username: string }) {
  return `${teacher.full_name} · #${teacher.id}`;
}
