import { isGradedAttempt, paperOption, parseCutoff, requestedExam, teacherOption } from '../src/components/admin/entrance';
import type { CommonEntranceApplicant, CommonEntranceExam } from '../src/api/types';

const paper: CommonEntranceExam = {
  id: 51, title: 'JSS 1', duration_minutes: 60, question_count: 2, is_active: false,
};
const graded: CommonEntranceApplicant = {
  id: 'attempt-1', full_name: 'Test Candidate', application_number: 'C-1', status: 'pending',
  completed_at: '2026-01-15T11:01:00Z', percentage: 0,
};

test('a stale link cannot open or mutate a different entrance exam', () => {
  const data = { exams: [paper, { ...paper, id: 52 }], selected_exam_id: 51 };
  expect(requestedExam(data, 51)).toBe(paper);
  expect(requestedExam(data, 52)).toBeUndefined();
  expect(requestedExam({ ...data, selected_exam_id: 53 }, 53)).toBeUndefined();
  expect(requestedExam(undefined, 51)).toBeUndefined();
});

test('only completed, graded sittings count toward admissions; a real zero still counts', () => {
  expect(isGradedAttempt(graded)).toBe(true);
  expect(isGradedAttempt({ ...graded, id: 1 })).toBe(false);
  expect(isGradedAttempt({ ...graded, completed_at: null })).toBe(false);
  expect(isGradedAttempt({ ...graded, percentage: null })).toBe(false);
  expect(isGradedAttempt({ ...graded, percentage: NaN })).toBe(false);
});

test('clearing or mistyping the cutoff must not enable a batch decision', () => {
  for (const text of ['', ' ', '101', '-1', '1e1', '50x']) expect(parseCutoff(text)).toBeNull();
  expect(parseCutoff('0')).toBe(0);
  expect(parseCutoff(' 57.5 ')).toBe(57.5);
  expect(parseCutoff('100')).toBe(100);
});

test('same names never hide which paper or teacher is receiving access', () => {
  expect(paperOption(paper)).not.toEqual(paperOption({ ...paper, id: 52 }));
  const teacher = { full_name: 'Teacher A', username: 'teacher.a', id: 3 };
  expect(teacherOption(teacher)).not.toEqual(teacherOption({ ...teacher, id: 4 }));
});
