import {
  bulkUpdateExams,
  createRegularExam,
  createRosterMember,
  fetchStudentDashboard,
  fetchUsageInsights,
  handoverTeacherExams,
  logoutSession,
  mutateCommonEntrance,
  setApiBaseUrlOverride,
  setStoredToken,
  startStudentExam,
  updateExam,
  updateRosterMember,
} from '../src/api';
import { appQueryClient } from '../src/api/queryClient';
import { useSittingStore } from '../src/stores/sittingStore';
import {
  escapeHtml,
  isSafeExternalUrl,
  sanitizePrintableHtml,
} from '../src/utils/webPrint';
import {
  _resetExternalIntentForTests,
  EXTERNAL_INTENT_MAX_MS,
  isExternalIntentSuppressed,
  runWithExternalIntent,
} from '../src/components/system/externalIntent';

const originalFetch = global.fetch;

function okJson(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(payload),
  } as unknown as Response;
}

describe('Mobile Bugfix Sweep Regression Tests', () => {
  let fetchMock: jest.Mock;

  beforeEach(async () => {
    setApiBaseUrlOverride('https://portal.cognitara.test');
    fetchMock = jest.fn();
    global.fetch = fetchMock as any;
    await setStoredToken(null);
    _resetExternalIntentForTests();
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  test('webPrint escapes HTML, strips dangerous markup, and allows only http/https URLs', () => {
    expect(escapeHtml(`<img src="x" onerror='alert(1)'> & ok`)).toBe(
      '&lt;img src=&quot;x&quot; onerror=&#39;alert(1)&#39;&gt; &amp; ok'
    );
    const cleaned = sanitizePrintableHtml(
      `<h1>Paper</h1><script>alert(1)</script><iframe src="https://evil"></iframe><a href="javascript:alert(2)" onclick="evil()">Link</a>`
    );
    expect(cleaned).not.toMatch(/<script/i);
    expect(cleaned).not.toMatch(/<iframe/i);
    expect(cleaned).not.toMatch(/onclick=/i);
    expect(cleaned).not.toMatch(/javascript:/i);
    expect(cleaned).toContain('<h1>Paper</h1>');

    expect(isSafeExternalUrl('https://cognitara.net/docs')).toBe('https://cognitara.net/docs');
    expect(isSafeExternalUrl('http://example.com/a?b=1')).toBe('http://example.com/a?b=1');
    expect(isSafeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(isSafeExternalUrl('tel:+2348000000000')).toBeNull();
    expect(isSafeExternalUrl('file:///etc/passwd')).toBeNull();
    expect(isSafeExternalUrl('   ')).toBeNull();
  });

  test('externalIntent suppresses StaffGuard during active OS picker and respects max timeout cap', async () => {
    expect(isExternalIntentSuppressed()).toBe(false);
    let inside = false;
    let overCap = true;
    await runWithExternalIntent(async () => {
      inside = isExternalIntentSuppressed();
      overCap = isExternalIntentSuppressed(Date.now() + EXTERNAL_INTENT_MAX_MS + 1000);
    });
    expect(inside).toBe(true);
    expect(overCap).toBe(false);
    expect(isExternalIntentSuppressed()).toBe(true);
    expect(isExternalIntentSuppressed(Date.now() + 5_000)).toBe(false);
  });

  test('bulkUpdateExams and handoverTeacherExams call /api/v1/portal/exams/bulk with backend-compatible payloads', async () => {
    fetchMock.mockResolvedValueOnce(okJson({ ok: true, affected: 2 }));
    await bulkUpdateExams({ exam_ids: [11, 12], action: 'activate' });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://portal.cognitara.test/api/v1/portal/exams/bulk',
      expect.objectContaining({
        method: 'PATCH',
      })
    );
    const bulkBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(bulkBody).toEqual({ action: 'bulk_start', exam_ids: [11, 12] });

    fetchMock.mockResolvedValueOnce(okJson({ ok: true, affected: 3 }));
    await handoverTeacherExams({
      from_teacher_local_id: 4,
      to_teacher_local_id: 9,
      keep_as_collaborator: true,
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://portal.cognitara.test/api/v1/portal/exams/bulk',
      expect.objectContaining({ method: 'PATCH' })
    );
    const handoverBody = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(handoverBody).toEqual({
      action: 'handover_teacher_exams',
      from_teacher_local_id: 4,
      to_teacher_local_id: 9,
      mode: 'co_teacher',
      keep_as_collaborator: true,
    });
  });

  test('createRegularExam defaults specialisation to General and updateExam maps passage group + transfer fields', async () => {
    fetchMock.mockResolvedValueOnce(okJson({ ok: true, exam: { id: 5, title: 'Physics', target_class: 'SS 2' } }));
    await createRegularExam({ title: 'Physics', subject: 'Physics', target_class: 'SS 2', duration_minutes: 45 });
    const createBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(createBody.specialisation).toBe('General');

    fetchMock.mockResolvedValueOnce(okJson({ ok: true }));
    await updateExam(5, {
      action: 'add_group',
      group_name: 'Passage 1',
      passage_text: 'Read carefully',
      instructions: 'Answer 1-5',
      group_type: 'sequential',
    });
    const groupBody = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(groupBody).toEqual(
      expect.objectContaining({
        action: 'add_group',
        group_name: 'Passage 1',
        group_content: 'Read carefully',
        instruction_text: 'Answer 1-5',
        group_type: 'sequence',
      })
    );

    fetchMock.mockResolvedValueOnce(okJson({ ok: true }));
    await updateExam(5, {
      action: 'transfer_exam',
      to_teacher_local_id: 8,
      keep_as_collaborator: true,
    });
    const transferBody = JSON.parse(fetchMock.mock.calls[2][1].body);
    expect(transferBody).toEqual(
      expect.objectContaining({
        action: 'transfer_exam',
        to_teacher_local_id: 8,
        keep_old_as_co_teacher: true,
      })
    );
  });

  test('createRosterMember and updateRosterMember send multi-track teacher assignments array', async () => {
    fetchMock.mockResolvedValueOnce(okJson({ ok: true }));
    await createRosterMember({
      role: 'teacher',
      full_name: 'Ada Lovelace',
      username: 'ada',
      password: 'Password1!',
      classes: ['SS 1', 'SS 2'],
      specialisations_by_class: { 'SS 1': ['Science', 'Art'], 'SS 2': ['General'] },
    });
    const postBody = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(postBody.assignments).toEqual([
      { class_name: 'SS 1', specialisation: 'Science' },
      { class_name: 'SS 1', specialisation: 'Art' },
      { class_name: 'SS 2', specialisation: 'General' },
    ]);

    fetchMock.mockResolvedValueOnce(okJson({ ok: true }));
    await updateRosterMember({
      id: 22,
      role: 'teacher',
      full_name: 'Ada Lovelace',
      classes: ['JSS 3'],
      specialisations_by_class: {},
    });
    const patchBody = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(patchBody.assignments).toEqual([{ class_name: 'JSS 3', specialisation: 'General' }]);
  });

  test('fetchUsageInsights passes window query param and mutateCommonEntrance edit_question supports remove_image', async () => {
    fetchMock.mockResolvedValueOnce(okJson({ ok: true, summary: {} }));
    await fetchUsageInsights(14);
    expect(fetchMock.mock.calls[0][0]).toBe('https://portal.cognitara.test/api/v1/portal/usage-insights?window=14');

    fetchMock.mockResolvedValueOnce(okJson({ ok: true }));
    await mutateCommonEntrance({
      action: 'edit_question',
      question_id: 99,
      question_text: 'Updated stem',
      option_a: 'A',
      option_b: 'B',
      image_url: null,
    });
    const ceBody = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(ceBody.remove_image).toBe(true);
  });

  test('student anti_cheat_enabled respects none/off profiles across dashboard and start endpoints', async () => {
    fetchMock.mockResolvedValueOnce(
      okJson({
        ok: true,
        exams: [
          { id: 1, title: 'Off Exam', target_class: 'SS 1', duration_minutes: 30, anti_cheating_profile: 'none' },
          { id: 2, title: 'Strict Exam', target_class: 'SS 1', duration_minutes: 30, anti_cheating_profile: 'strict' },
        ],
        results: [],
      })
    );
    const dash = await fetchStudentDashboard();
    expect(dash.available_exams[0].anti_cheat_enabled).toBe(false);
    expect(dash.available_exams[1].anti_cheat_enabled).toBe(true);

    fetchMock.mockResolvedValueOnce(
      okJson({
        ok: true,
        attempt_id: 'attempt-1',
        exam: { id: 1, title: 'Off Exam', target_class: 'SS 1', duration_minutes: 30, anti_cheating_profile: 'off' },
        questions: [{ id: 10, question_text: '2+2?', option_a: '4', option_b: '5' }],
        remaining_seconds: 1800,
      })
    );
    const started = await startStudentExam(1);
    expect(started.exam.anti_cheat_enabled).toBe(false);
  });

  test('logoutSession reads persisted token before clearing it so server revocation receives Bearer header', async () => {
    await jest.isolateModulesAsync(async () => {
      const freshSecureStore = require('expo-secure-store');
      const freshClient = require('../src/api/client');
      const freshAuth = require('../src/api/auth');
      freshClient.setApiBaseUrlOverride('https://portal.cognitara.test');
      await freshSecureStore.setItemAsync(freshClient.TOKEN_KEY, 'cold-start-jwt-token');
      fetchMock.mockResolvedValueOnce(okJson({ ok: true }));

      await freshAuth.logoutSession();
      await Promise.resolve();

      expect(fetchMock).toHaveBeenCalledWith(
        'https://portal.cognitara.test/api/v1/portal/auth/logout',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer cold-start-jwt-token',
          }),
        })
      );
      expect(await freshClient.getStoredToken()).toBeNull();
    });
  });

  test('sittingStore invalidates student-dashboard query cache when a confirmed receipt is set', async () => {
    const invSpy = jest.spyOn(appQueryClient, 'invalidateQueries').mockResolvedValue();
    try {
      await useSittingStore.getState().initFromStart({
        ok: true,
        attempt_id: 'att-already-done',
        already_submitted: true,
        exam: {
          id: 7,
          title: 'Chemistry',
          subject: 'Chemistry',
          target_class: 'SS 3',
          duration_minutes: 40,
          question_count: 10,
          is_active: true,
        },
        questions: [],
        answers: {},
        flagged: [],
        remaining_seconds: 0,
        server_time: new Date().toISOString(),
        result: {
          ok: true,
          attempt_id: 'att-already-done',
          status: 'submitted',
          score: 8,
          total_questions: 10,
          percentage: 80,
          released: true,
          submitted_at: new Date().toISOString(),
        },
      });
      expect(invSpy).toHaveBeenCalledWith({ queryKey: ['student-dashboard'] });
    } finally {
      await useSittingStore.getState().clearSitting();
      invSpy.mockRestore();
    }
  });
});
