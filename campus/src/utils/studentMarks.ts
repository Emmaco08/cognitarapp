import type { StudentResultSummary } from '../api/types';

type Marks = Pick<StudentResultSummary, 'released' | 'is_jamb' | 'jamb_score' | 'score' | 'total_questions'>;

// The portal stores standardised scores in points, not the number of answers.
export function markDetail(result: Marks): string {
  if (!result.released) return 'Awaiting release';
  const scaled = result.is_jamb || result.jamb_score != null;
  const value = scaled ? result.jamb_score ?? result.score : result.score;
  if (value == null || !Number.isFinite(value)) return 'Released';
  const total = result.total_questions;
  const count = total > 0 ? `${value} of ${total}` : String(value);
  return `${count} ${scaled ? 'points' : 'correct'}`;
}

export function slipDetail(result: Marks, rawCorrect?: number, rawTotal?: number): string {
  if (
    result.released && result.is_jamb &&
    rawCorrect != null && Number.isFinite(rawCorrect) && rawTotal != null &&
    rawTotal > 0 && rawCorrect >= 0 && rawCorrect <= rawTotal
  ) {
    return `${rawCorrect} of ${rawTotal} correct`;
  }
  return markDetail(result);
}
