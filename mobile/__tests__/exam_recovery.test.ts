import AsyncStorage from '@react-native-async-storage/async-storage';
import { PortalUser, StartExamResponse, fetchStudentResult, normalizeStudentResultSummary, setApiBaseUrlOverride } from '../src/api';
import { useAuthStore } from '../src/stores/authStore';
import { useSittingStore } from '../src/stores/sittingStore';

const state = useSittingStore.getState;
const student: PortalUser = {
  id: 7, username: 'sample', full_name: 'Sample Student', role: 'student',
  school_code: 'CT-TEST', school_name: 'Sample School',
};
const paper: StartExamResponse = {
  ok: true,
  attempt_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  exam: {
    id: 42, title: 'Mock', subject: 'Mixed', is_jamb: true, duration_minutes: 15,
    target_class: 'SS 3', question_count: 2, is_active: true,
  },
  questions: ['Maths', 'Biology'].map((subject_name, index) => ({
    id: index + 1, subject_name, question_text: 'Sample question',
    option_a: 'One', option_b: 'Two', option_c: 'Three', option_d: 'Four',
  })),
  answers: {}, flagged: [], remaining_seconds: 900, server_time: '2026-01-01T00:00:00Z',
};
const receipt = { ok: true, result: { attempt_id: paper.attempt_id, results_released: false } };
const synced = { ok: true, remaining_seconds: 840, submitted: false };

function response(body: unknown) {
  return { ok: true, status: 200, text: async () => JSON.stringify(body) } as Response;
}
function deferred() {
  let resolve!: (value: Response) => void;
  const promise = new Promise<Response>((done) => { resolve = done; });
  return { promise, resolve };
}

describe('Exam recovery on a shared device', () => {
  const originalFetch = global.fetch;
  let fetchMock: jest.Mock;
  beforeEach(async () => {
    fetchMock = jest.fn();
    global.fetch = fetchMock;
    setApiBaseUrlOverride('http://127.0.0.1:3999');
    useAuthStore.setState({ user: student });
    await state().initFromStart(paper);
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    global.fetch = originalFetch;
    useAuthStore.setState({ user: student });
    await state().clearSitting();
    useAuthStore.setState({ user: null });
  });

  test('manual submit, timer and repeat tap share one request and one receipt', async () => {
    const pending = deferred();
    fetchMock.mockReturnValue(pending.promise);
    state().selectAnswer(1, 'A');
    const submit = state().submitExam();
    const timeout = state().submitExam(true);
    expect(timeout).toBe(submit);
    state().selectAnswer(1, 'B');
    expect(state().answers).toEqual({ 1: 'A' });
    pending.resolve(response(receipt));
    const result = await submit;
    expect(await timeout).toBe(result);
    expect(await state().submitExam()).toBe(result);
    await state().syncNow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({
      answers: { 1: 'A' }, auto_submitted: false, idempotency_key: state().idempotencyKey,
    });
    useAuthStore.setState({ user: null });
    useAuthStore.setState({ user: student });
    expect(await state().hydrateSitting()).toBe(false);
  });

  test('a server force-submit during an in-flight save wins before manual submit', async () => {
    const pending = deferred();
    fetchMock.mockReturnValue(pending.promise);
    const saving = state().syncNow();
    const submit = state().submitExam();
    pending.resolve(response({ ...receipt, submitted: true, reason: 'force_submit' }));
    expect((await saving).forceSubmitted).toBe(true);
    expect((await submit).status).toBe('force_submitted');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(state().isSubmitting).toBe(false);
  });

  test('a late time extension prevents automatic finalisation', async () => {
    const pending = deferred();
    fetchMock.mockReturnValue(pending.promise);
    useSittingStore.setState({ remainingSeconds: 0, deadlineMs: Date.now() - 1 });
    const saving = state().syncNow();
    const submit = state().submitExam(true);
    pending.resolve(response({ ...synced, remaining_seconds: 120 }));
    await saving;
    await expect(submit).rejects.toThrow(/updated/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(state().remainingSeconds).toBe(120);
  });

  test('a save of an earlier answer does not erase a newer edit', async () => {
    const pending = deferred();
    fetchMock.mockReturnValue(pending.promise);
    state().selectAnswer(1, 'A');
    const saving = state().syncNow();
    state().selectAnswer(1, 'C');
    pending.resolve(response(synced));
    await saving;
    expect(state().pendingAnswers).toEqual({ 1: 'C' });
    expect(state().syncPending).toBe(true);
  });

  test('restores only dirty answers, flags and location by question ID', async () => {
    const key = state().idempotencyKey;
    state().selectAnswer(1, 'D');
    state().toggleFlag(2);
    state().setCurrentIndex(1);
    useAuthStore.setState({ user: null });
    useAuthStore.setState({ user: student });
    await state().initFromStart({
      ...paper, questions: [...paper.questions].reverse(), remaining_seconds: 120,
      answers: { 1: 'A', 2: 'B' }, is_paused: true,
    });
    expect(state()).toMatchObject({
      answers: { 1: 'D', 2: 'B' }, pendingAnswers: { 1: 'D' }, syncPending: true,
      flagged: [2], currentIndex: 0, selectedSubject: 'Biology', remainingSeconds: 120,
      isPaused: true, idempotencyKey: key,
    });
    state().selectAnswer(1, 'A');
    expect(state().answers[1]).toBe('D');
    await expect(state().submitExam()).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('a cold resume sends unsynced edits before /start can close an expired attempt', async () => {
    state().selectAnswer(1, 'C');
    useAuthStore.setState({ user: null });
    useAuthStore.setState({ user: student });
    fetchMock.mockResolvedValue(response({ ...receipt, submitted: true, reason: 'time_up' }));
    await state().beginExam({ ...paper.exam, attempt_id: paper.attempt_id });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/sync$/);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).answers).toEqual({ 1: 'C' });
    expect(state().receipt?.timed_out).toBe(true);
  });

  test('another school cannot see a sitting or inherit a late network response', async () => {
    state().selectAnswer(1, 'A');
    const pending = deferred();
    fetchMock.mockReturnValue(pending.promise);
    const saving = state().syncNow();
    useAuthStore.setState({ user: { ...student, school_code: 'CT-OTHER' } });
    expect(state().exam).toBeNull();
    expect(await state().hydrateSitting()).toBe(false);
    pending.resolve(response({ ...receipt, submitted: true }));
    await saving;
    expect(state().receipt).toBeNull();
    useAuthStore.setState({ user: student });
    expect(await state().hydrateSitting()).toBe(true);
    expect(state().pendingAnswers).toEqual({ 1: 'A' });
  });

  test('late submission cannot erase another attempt or leave a receipt after clearing', async () => {
    const pending = deferred();
    fetchMock.mockReturnValue(pending.promise);
    const submitted = state().submitExam();
    await state().clearSitting();
    await state().initFromStart({ ...paper, attempt_id: 'another' });
    state().selectAnswer(2, 'B');
    pending.resolve(response(receipt));
    await expect(submitted).rejects.toThrow(/session changed/);
    expect(state().receipt).toBeNull();
    expect(state().pendingAnswers).toEqual({ 2: 'B' });
  });

  test.each([{}, { ok: false }, { ok: true, result: { attempt_id: 'other' } }])(
    'HTTP 200 without a valid receipt keeps local work for retry: %p', async (bad) => {
      state().selectAnswer(1, 'A');
      const key = state().idempotencyKey;
      fetchMock.mockResolvedValueOnce(response(bad))
        .mockResolvedValueOnce(response(synced)).mockResolvedValueOnce(response(receipt));
      await expect(state().submitExam()).rejects.toThrow(/not confirmed/);
      expect(state().isSubmitting).toBe(false);
      expect(state().receipt).toBeNull();
      expect(state().pendingAnswers).toEqual({ 1: 'A' });
      await state().submitExam();
      expect(fetchMock.mock.calls[1][0]).toMatch(/\/sync$/);
      expect(JSON.parse(fetchMock.mock.calls[2][1].body).idempotency_key).toBe(key);
      expect(state().syncPending).toBe(false);
    }
  );

  test.each([{saved_count: 1}, {saved_count: -1}, {remaining_seconds: -1}])(
    'keeps pending answers on a partial or invalid save: %p', async patch => {
      state().selectAnswer(1, 'A');
      state().selectAnswer(2, 'B');
      fetchMock.mockResolvedValue(response({ ...synced, ...patch }));
      expect((await state().syncNow()).synced).toBe(false);
      expect(state().pendingAnswers).toEqual({1: 'A', 2: 'B'});
    }
  );

  test('a local timeout checks the school clock even with no outstanding save', async () => {
    useSittingStore.setState({ remainingSeconds: 0, deadlineMs: Date.now() - 1 });
    fetchMock.mockResolvedValueOnce(response({ ...synced, remaining_seconds: 180 }));
    await expect(state().submitExam(true)).rejects.toThrow(/updated/);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/sync$/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(state().remainingSeconds).toBe(180);
  });

  test('a malformed save does not acknowledge local edits or a resume request', async () => {
    state().selectAnswer(2, 'D');
    fetchMock.mockResolvedValue(response({ ok: true }));
    expect((await state().syncNow({ request_resume: true })).synced).toBe(false);
    expect(state().syncError).toBe(true);
    expect(state().resumeRequested).toBe(false);
    expect(state().pendingAnswers).toEqual({ 2: 'D' });
  });

  test('withheld results never expose a score, subject breakdown or scripts', async () => {
    const hidden = {
      attempt_id: paper.attempt_id, released: false, allow_review: true,
      score: 12, jamb_score: 350, subject_breakdown: [{ name: 'Maths', score: 3 }],
      review_items: [{ question_id: 1, correct_option: 'A' }],
    };
    fetchMock.mockResolvedValue(response({ ok: true, result: hidden }));
    const result = await fetchStudentResult(paper.attempt_id);
    expect(result).toMatchObject({ score: null, jamb_score: null, subject_breakdown: [], allow_review: false });
    expect(result.review_items).toBeUndefined();
    const summary = normalizeStudentResultSummary(hidden);
    expect(summary.jamb_score).toBeNull();
    expect(summary.subject_breakdown).toBeUndefined();
  });

  test('device storage failure is surfaced without discarding pending answers', async () => {
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValue(new Error('Full'));
    state().selectAnswer(1, 'B');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(state().localSaveError).toBe(true);
    expect(state().pendingAnswers).toEqual({ 1: 'B' });
  });
});
