import { fetchTeacherStudents } from '../src/api/admin';
import { fetchExamQuestions, fetchExams, fetchLiveSupport, fetchResults } from '../src/api/exams';
import { apiRequest } from '../src/api/client';

jest.mock('../src/api/client', () => ({
  ...jest.requireActual('../src/api/client'),
  apiRequest: jest.fn(),
}));

const read = apiRequest as jest.MockedFunction<typeof apiRequest>;
const metadata = { ok: true, allowed_classes: ['JS 1'], recent_students: [], mode: 'pending_approval' };
const roster = { ok: true, students: [{ local_id: 21, full_name: 'Student B', student_class: 'JS 1' }] };

test('a partial outage must not turn recent registrations into a roster or replace cached data with zero', async () => {
  read.mockResolvedValueOnce(metadata).mockRejectedValueOnce(new Error('Lost roster'));
  await expect(fetchTeacherStudents()).rejects.toThrow('Lost roster');
  read.mockRejectedValueOnce(new Error('Lost assignments')).mockResolvedValueOnce(roster);
  await expect(fetchTeacherStudents()).rejects.toThrow('Lost assignments');
  read.mockResolvedValueOnce(metadata).mockResolvedValueOnce({ ok: false, students: [] });
  await expect(fetchTeacherStudents()).rejects.toMatchObject({ code: 'invalid_roster' });
  read.mockResolvedValueOnce({}).mockResolvedValueOnce(roster);
  await expect(fetchTeacherStudents()).rejects.toMatchObject({ code: 'invalid_teacher_roster' });
  read.mockResolvedValueOnce(metadata).mockResolvedValueOnce(roster);
  await expect(fetchTeacherStudents()).resolves.toMatchObject({
    students: [{ id: 21, full_name: 'Student B' }], classes: ['JS 1'], registration_mode: 'approval',
  });
});

test.each([
  ['exams', () => fetchExams()],
  ['questions', () => fetchExamQuestions(1)],
  ['sessions', () => fetchLiveSupport()],
  ['results', () => fetchResults()],
] as const)('valid empty %s and a failed response are distinct', async (key, load) => {
  read.mockResolvedValueOnce({ raw: '<html />' });
  await expect(load()).rejects.toMatchObject({ code: 'invalid_' + key });
  read.mockResolvedValueOnce({ ok: false, [key]: [] });
  await expect(load()).rejects.toMatchObject({ code: 'invalid_' + key });
  read.mockResolvedValueOnce({ ok: true, [key]: [] });
  await expect(load()).resolves.toMatchObject({ [key]: [] });
});

test('older paper servers may return a bare list', async () => {
  read.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
  await expect(fetchExams()).resolves.toMatchObject({ exams: [] });
  await expect(fetchExamQuestions(1)).resolves.toMatchObject({ questions: [] });
});
