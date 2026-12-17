import AsyncStorage from '@react-native-async-storage/async-storage';
import { PortalUser, StartExamResponse, setApiBaseUrlOverride } from '../src/api';
import { useAuthStore } from '../src/stores/authStore';
import { savedExamHint, useSittingStore } from '../src/stores/sittingStore';
import { useUiStore } from '../src/stores/uiStore';
import { readDraft, removeDraft, studentScope } from '../src/stores/examJournal';

const student: PortalUser = {
  id: 42, username: 'Student1', role: 'student', full_name: 'Test Student',
  school_code: 'CT-TEST', school_name: 'Test School',
};
const school = { school_code: student.school_code, school_name: student.school_name };
const portal = 'https://school.invalid';
const id = '55555555-5555-4555-8555-555555555555';
const paper: StartExamResponse = {
  ok: true, attempt_id: id,
  exam: { id: 17, title: 'Sample', subject: 'Mock', target_class: 'SS1', duration_minutes: 10,
    question_count: 2, is_active: true, is_jamb: true, anti_cheat_enabled: true, max_warnings: 2 },
  questions: [12, 23].map(q => ({ id: q, question_text: 'Never persist the full paper ' + q,
    option_a: 'One', option_b: 'Two', option_c: 'Three', option_d: 'Four', image_url: 'never-cache-image' })),
  remaining_seconds: 600, server_time: new Date().toISOString(), answers: {}, flagged: [],
};
const active = { ...paper.exam, attempt_id: id, attempt_status: 'in_progress' as const };
const state = useSittingStore.getState;
const network = useUiStore.getState;
const scope = studentScope(student, school, portal)!;
const originalFetch = global.fetch;
let requests: jest.Mock;
function reply(data: unknown, status = 200) {
  return { ok: status === 200, status, text: async () => JSON.stringify(data) } as Response;
}
const ok = (remaining_seconds = 580) => reply({ ok: true, attempt_id: id, remaining_seconds });
const submitted = reply({ ok: true, submitted: true, reason: 'time_up',
  result: { attempt_id: id, results_released: false, score: 90 } });
const reload = () => {
  useAuthStore.setState({ user: null });
  useAuthStore.setState({ user: student, school });
};

beforeEach(async () => {
  setApiBaseUrlOverride(portal);
  requests = jest.fn();
  global.fetch = requests;
  useAuthStore.setState({ user: student, school });
  network().finishConnectionRestore();
  await state().initFromStart(paper);
});

afterEach(async () => {
  jest.restoreAllMocks();
  global.fetch = originalFetch;
  setApiBaseUrlOverride(portal);
  useAuthStore.setState({ user: student, school });
  await state().clearSitting();
  await removeDraft(scope, id);
  useAuthStore.setState({ user: null, school: null, needsSessionCheck: false });
  network().finishConnectionRestore();
});

test('loaded paper accepts local edits offline; recovery requires authenticated school confirmation', async () => {
  network().setOffline(true);
  state().selectAnswer(12, 'B');
  state().setCurrentIndex(1);
  state().toggleFlag(23);
  await state().syncNow({ warning_event: 'app_backgrounded' });
  await expect(state().submitExam()).rejects.toThrow(/Reconnect/);
  expect(requests).not.toHaveBeenCalled();
  expect(await savedExamHint()).toMatchObject({ attemptId: id, pending: 1 });
  reload();
  expect(await state().hydrateSitting()).toBe(true);
  expect(state()).toMatchObject({ questions: [], exam: null, deadlineMs: null, warningsCount: 1 });
  state().selectAnswer(12, 'C');
  expect(state().pendingAnswers).toEqual({ 12: 'B' });
  await expect(state().beginExam(active)).rejects.toThrow(/Reconnect/);
  expect(requests).not.toHaveBeenCalled();

  network().setOffline(false);
  requests.mockResolvedValueOnce(ok()).mockResolvedValueOnce(reply({
    ok: true, attempt_id: id, exam: active, remaining_seconds: 575, is_paused: true,
    answers: { 12: 'B' }, questions: paper.questions, warnings_count: 1,
  }));
  await state().beginExam(active);
  expect(requests.mock.calls[0][0]).toMatch(/\/sync$/);
  expect(JSON.parse(requests.mock.calls[0][1].body)).toMatchObject({ answers: { 12: 'B' }, warnings_count: 1 });
  expect(requests.mock.calls[1][0]).toMatch(/\/start$/);
  expect(state()).toMatchObject({ isPaused: true, remainingSeconds: 575, currentIndex: 1,
    answers: { 12: 'B' }, pendingAnswers: {}, flagged: [23] });
  state().selectAnswer(23, 'D');
  expect(state().answers).toEqual({ 12: 'B' });
});

test('offline expiry locks edits, rechecks server time and honors late extension instead of posting', async () => {
  network().setOffline(true);
  state().selectAnswer(12, 'A');
  useSittingStore.setState({ deadlineMs: Date.now() - 5000, remainingSeconds: 0 });
  state().selectAnswer(12, 'B');
  expect(state().answers).toEqual({ 12: 'A' });
  await expect(state().submitExam(true)).rejects.toThrow(/Reconnect/);
  network().setOffline(false);
  requests.mockResolvedValueOnce(ok(90));
  await expect(state().submitExam(true)).rejects.toThrow(/updated/);
  expect(requests).toHaveBeenCalledTimes(1);
  expect(requests.mock.calls[0][0]).toMatch(/\/sync$/);
  expect(state().remainingSeconds).toBe(90);
  expect(state().receipt).toBeNull();
});

test('offline edits go to /sync only if the portal has already closed the exam', async () => {
  network().setOffline(true);
  state().selectAnswer(12, 'B');
  network().setOffline(false);
  requests.mockResolvedValueOnce(submitted);
  const first = state().submitExam(true);
  const second = state().submitExam(true);
  expect(first).toBe(second);
  expect(await first).toMatchObject({ attempt_id: id, released: false, score: null, timed_out: true });
  expect(requests).toHaveBeenCalledTimes(1);
  expect(await savedExamHint()).toBeNull();
});

test('blocked account locks editing until an authenticated sync confirms access again', async () => {
  requests.mockResolvedValueOnce(reply({ error: 'students_disabled' }, 403)).mockResolvedValueOnce(ok());
  await state().syncNow();
  expect(state().accessBlocked).toBe(true);
  state().selectAnswer(12, 'B');
  expect(state().answers).toEqual({});
  await expect(state().submitExam()).rejects.toThrow();
  await state().syncNow();
  expect(state().accessBlocked).toBe(false);
  state().selectAnswer(12, 'A');
  expect(state().answers).toEqual({ 12: 'A' });
});

test('a wrong account, school, role, server or exam cannot replay an interrupted draft', async () => {
  state().selectAnswer(12, 'D');
  expect(await savedExamHint()).toBeTruthy();
  for (const user of [{ ...student, role: 'teacher' as const }, { ...student, id: 43 },
    { ...student, username: 'Student2' }, { ...student, school_code: 'CT-OTHER' }]) {
    useAuthStore.setState({ user });
    expect(await savedExamHint()).toBeNull();
  }
  reload();
  setApiBaseUrlOverride('https://other.invalid');
  expect(await savedExamHint()).toBeNull();
  setApiBaseUrlOverride(portal);
  await expect(state().beginExam({ ...active, id: 100 })).rejects.toThrow(/does not match/);
  expect(requests).not.toHaveBeenCalled();
});

test('secure journal is compact, split below native limits and retains the last good revision after interrupted write', async () => {
  const native = jest.requireActual<typeof import('expo-secure-store')>('expo-secure-store');
  const device = jest.spyOn(native, 'setItemAsync');
  const plain = jest.spyOn(AsyncStorage, 'setItem');
  const response = 'Òṣù 🌙'.repeat(310);
  state().selectAnswer(12, response);
  await savedExamHint();
  expect(device.mock.calls.length).toBeGreaterThan(1);
  for (const [, value] of device.mock.calls) {
    expect(value.length).toBeLessThanOrEqual(1700);
    expect(value).not.toMatch(/Never persist|never-cache-image/);
  }
  expect(JSON.stringify(plain.mock.calls)).not.toMatch(/Student1|Òṣù|Never persist|never-cache-image/);
  expect((await readDraft(scope, id))?.pendingAnswers).toEqual({ 12: response });
  device.mockRejectedValueOnce(new Error('Device unavailable'));
  state().selectAnswer(12, 'A');
  await savedExamHint();
  expect(state().localSaveError).toBe(true);
  expect((await readDraft(scope, id))?.pendingAnswers).toEqual({ 12: response });
  expect(state().pendingAnswers).toEqual({ 12: 'A' });
  requests.mockResolvedValueOnce(ok());
  await state().syncNow();
  await savedExamHint();
  expect(state().localSaveError).toBe(false);
  expect((await readDraft(scope, id))?.pendingAnswers).toEqual({});
});

test('legacy unscoped cache is never used without matching server confirmation', async () => {
  await state().clearSitting();
  const key = 'ct-mobile-v11-active-sitting';
  await AsyncStorage.setItem(key, JSON.stringify({
    attemptId: id, exam: paper.exam, questions: paper.questions, currentIndex: 1,
    pendingAnswers: { 23: 'D' }, flagged: [], warningsCount: 0, idempotencyKey: 'legacy',
  }));
  expect(await state().hydrateSitting(id)).toBe(false);
  await state().initFromStart(paper);
  expect(state().pendingAnswers).toEqual({ 23: 'D' });
  expect(state().currentIndex).toBe(1);
  expect(await AsyncStorage.getItem(key)).toBeNull();
});

test('lost submission response is reconciled before a repeat tap can send a second POST', async () => {
  state().selectAnswer(12, 'B');
  requests.mockRejectedValueOnce(new Error('Network lost')).mockResolvedValueOnce(submitted);
  await expect(state().submitExam()).rejects.toThrow();
  expect(state().receipt).toBeNull();
  expect(state().pendingAnswers).toEqual({ 12: 'B' });
  expect((await state().submitExam()).attempt_id).toBe(id);
  expect(requests.mock.calls.map(([url]) => url.split('/').pop())).toEqual(['submit', 'sync']);
});

test('an unverified cold session cannot upload edits or open a paper on another account', async () => {
  state().selectAnswer(12, 'D');
  reload();
  useAuthStore.setState({ needsSessionCheck: true });
  requests.mockResolvedValueOnce(reply({ ok: true, authenticated: true, user: { ...student, id: 43 }, school }));
  await expect(state().beginExam(active)).rejects.toThrow(/verify/);
  expect(requests).toHaveBeenCalledTimes(1);
  expect(requests.mock.calls[0][0]).toMatch(/auth\/me$/);
  expect(useAuthStore.getState().user).toBeNull();
  expect((await readDraft(scope, id))?.pendingAnswers).toEqual({ 12: 'D' });
});
