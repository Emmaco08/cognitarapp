import { ApiError } from '../src/api/client';
import { fetchRegistrationMeta } from '../src/api/auth';
import { normalizeStudentExam, normalizeStudentResultSummary } from '../src/api/student';
import {
  answerProgress,
  homePapers,
  passwordChecks,
  portalIssue,
  registrationOptions,
  resultPreview,
} from '../src/utils/entry';

describe('Entry and school registration', () => {
  test('network and rate limits are not described as a bad login or unknown school', () => {
    expect(portalIssue(new ApiError('timeout', { isNetwork: true })).icon).toBe('wifi');
    expect(portalIssue(new ApiError('wait', { status: 429 })).icon).toBe('clock');
    expect(portalIssue(new ApiError('offline', {
      status: 403, schoolNotice: 'Weekday access only.',
    })).detail).toBe('Weekday access only.');
  });

  test('class search options preserve order, remove duplicates, blanks and surrounding spaces', () => {
    expect(registrationOptions(['SS 2', '', 'SS 1', ' SS 2 ', ' '])).toEqual(['SS 2', 'SS 1']);
  });

  test('each validation indicator follows the registration password rules', () => {
    expect(passwordChecks('abcdefgh').map((c) => c.met)).toEqual([true, false, true, false]);
    expect(passwordChecks('Valid123').every((c) => c.met)).toBe(true);
  });

  test.each(['online_students_enabled', 'online_portal_enabled', 'allow_student_self_registration'])(
    'registration is unavailable when the school disables %s', async (flag) => {
      const original = global.fetch;
      try {
        global.fetch = jest.fn().mockResolvedValue({
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ school: { classes: ['SS 2'], [flag]: false } }),
        });
        const meta = await fetchRegistrationMeta('CT-TEST1');
        expect(meta.allow_self_registration).toBe(false);
        expect(meta.classes).toEqual(['SS 2']);
      } finally {
        global.fetch = original;
      }
    }
  );
});

describe('Home exam desk', () => {
  test('keeps one row per paper, puts active attempts first and removes completed papers', () => {
    const paused = normalizeStudentExam({ id: 4, attempt_status: 'paused' });
    const live = normalizeStudentExam({ id: 2, attempt_status: 'in_progress' });
    const available = normalizeStudentExam({ id: 3 });
    const submitted = normalizeStudentExam({ id: 5, attempt_status: 'submitted' });
    expect(homePapers([paused, live], [available, normalizeStudentExam({ id: 2 }), submitted]))
      .toEqual([live, paused, available]);
  });

  test('missing progress is not a zero; zero answered is real progress', () => {
    const exam = normalizeStudentExam({ id: 1, attempt_status: 'paused', question_count: 12 });
    expect(answerProgress(exam)).toBeNull();
    expect(answerProgress({ ...exam, answered_count: 0 })?.percent).toBe(0);
    expect(answerProgress({ ...exam, answered_count: 9 })?.percent).toBe(75);
    expect(answerProgress({ ...exam, answered_count: 13 })).toBeNull();
  });

  test('JAMB detail is gated by release, and a missing grade is never invented', () => {
    const result = normalizeStudentResultSummary({
      id: 'sample', is_jamb: true, released: true, jamb_score: 269,
    });
    expect(resultPreview({ ...result, released: false })).toEqual({ detail: 'Awaiting release', value: null });
    expect(resultPreview(result).value).toBe('269/400');
    expect(resultPreview({ ...result, jamb_score: null })).toEqual({ detail: 'Result released', value: null });
    expect(resultPreview({ ...result, jamb_score: null, score: 0, total_questions: 10, percentage: 0 }))
      .toEqual({ detail: '0 of 10 correct', value: '0%' });
  });
});
