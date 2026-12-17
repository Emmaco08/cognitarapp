import { fetchStudentResult, normalizeStudentResultSummary, normalizeSubmitReceipt } from '../src/api/student';
import { resultPreview } from '../src/utils/entry';

const originalFetch = global.fetch;
const attempt = 'fixture-attempt';
const scores = {
  attempt_id: attempt, exam_body: 'jamb', exam_name: 'Mock', results_released: true,
  score: 150, total: 200, percentage: 75,
};
const portalSlip = {
  ...scores, allow_review: true,
  jamb_result: {
    jamb_aggregate: 150, jamb_max_score: 200, raw_correct: 9, raw_total: 12,
    subjects: [
      { name: 'Biology', correct_count: 3, total_questions: 4, jamb_score: 75 },
      { name: 'Chemistry', correct_count: 6, total_questions: 8, jamb_score: 75 },
    ],
    review: [{ correct_answer: 'private-key' }],
  },
  review_items: [{ correct_option: 'private-key' }],
};

function slip(result: unknown) {
  global.fetch = jest.fn().mockResolvedValue({
    status: 200, ok: true, text: async () => JSON.stringify({ ok: true, result }),
  });
  return fetchStudentResult(attempt);
}
afterEach(() => { global.fetch = originalFetch; });

test('dashboard displays scaled points, including a real zero, against the reported maximum', () => {
  const summary = normalizeStudentResultSummary(scores);
  expect(resultPreview(summary)).toEqual({ detail: 'JAMB score', value: '150/200' });
  expect(normalizeStudentResultSummary(summary)).toEqual(summary);
  expect(resultPreview(normalizeStudentResultSummary({ ...scores, score: 0 })).value).toBe('0/200');
  expect(resultPreview(normalizeStudentResultSummary({ ...scores, exam_body: 'neco' })).detail).toBe('Scaled score');
});

test('server slip maps raw counts separately from scaled scores and excludes restricted review', async () => {
  const result = await slip(portalSlip);
  expect(result.jamb_result).toEqual({
    exam_body: 'jamb', total_score: 150, max_score: 200, raw_correct: 9, raw_total: 12,
    subjects: [
      { subject: 'Biology', raw_correct: 3, raw_total: 4, scaled_score: 75 },
      { subject: 'Chemistry', raw_correct: 6, raw_total: 8, scaled_score: 75 },
    ],
  });
  expect(result.subject_breakdown?.[0]).toMatchObject({ subject: 'Biology', score: 3, total: 4, jamb_scaled: 75 });
  expect(result.allow_review).toBe(false);
  expect(JSON.stringify(result)).not.toContain('private-key');
  expect(await slip(result)).toEqual(result);
});

test('legacy aggregate and subject aliases still work without requiring engine fields', async () => {
  const result = await slip({
    attempt_id: attempt, released: true, is_jamb: true,
    jamb_result: { utme_score: 0, max_score: 100, subjects: [
      { subject: 'English', raw_correct: 0, raw_total: 12, scaled_score: 0 },
    ] },
  });
  expect(result.jamb_score).toBe(0);
  expect(result.total_questions).toBe(100);
  expect(result.jamb_result?.subjects[0]).toMatchObject({ raw_correct: 0, scaled_score: 0 });
});

test.each([false, 'false', null])('a missing or withheld release flag (%p) suppresses all scores and review', async flag => {
  const raw = { ...portalSlip, results_released: flag };
  expect(await slip(raw)).toMatchObject({
    released: false, score: null, jamb_score: null, jamb_result: null, subject_breakdown: [], allow_review: false,
  });
  expect(normalizeSubmitReceipt({ ok: true, result: raw }).score).toBeNull();
  expect(resultPreview(normalizeStudentResultSummary(raw)).value).toBeNull();
});

test('ordinary released scripts remain viewable only when allowed, and wrong attempts are rejected', async () => {
  const regular = { attempt_id: attempt, released: true, allow_review: true, score: 3, total: 5,
    review_items: [{ question_id: 1 }], jamb_result: {} };
  expect((await slip(regular)).review_items).toEqual(regular.review_items);
  expect((await slip({ ...regular, allow_review: false })).review_items).toBeUndefined();
  await expect(slip({ ...regular, attempt_id: 'other' })).rejects.toThrow('did not confirm');
});
