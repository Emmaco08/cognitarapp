import AsyncStorage from '@react-native-async-storage/async-storage';
import { setApiBaseUrlOverride, setStoredToken } from '../src/api/client';
import { fetchMe, loginWithAutoRole } from '../src/api/auth';
import {
  fetchStudentDashboard,
  normalizeStartExamResponse,
} from '../src/api/student';
import { normalizeStaffExam } from '../src/api/exams';
import {
  executeCopilotAction,
  fetchCopilotSavedPrompts,
  fetchCopilotThreadDetail,
  sendCopilotFeedback,
  sendCopilotMessage,
} from '../src/api/copilot';
import { useAuthStore } from '../src/stores/authStore';
import { buildReplayNoise, buildSceneTables } from '../src/components/art/particleMath';

function mockJsonResponse(body: unknown, status = 200) {
  return jest.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
  }) as any;
}

describe('Real Backend API Contract Adapters & Particle Math Perf', () => {
  beforeEach(async () => {
    setApiBaseUrlOverride('http://127.0.0.1:3999');
    await setStoredToken('test-token');
  });

  test('loginWithAutoRole merges top-level role + user.local_id + school notice cleanly', async () => {
    global.fetch = mockJsonResponse({
      ok: true,
      role: 'student',
      redirect: '/student',
      token: 'signed-mobile-token',
      user: {
        local_id: 159,
        username: 'emmanuel',
        full_name: 'Emmanuel Akinbola',
        student_class: 'Grade 11',
        specialisation: 'Science',
      },
      school: {
        school_code: 'CT-PEBR6',
        school_name: 'The Maitrebuilder School',
        online_portal_notice: 'Welcome to exams',
      },
    });

    const res = await loginWithAutoRole({
      school_code: 'CT-PEBR6',
      username: 'emmanuel',
      password: 'secret',
    });

    expect(res.user.role).toBe('student');
    expect(res.user.id).toBe(159);
    expect(res.user.class_name).toBe('Grade 11');
    expect(res.user.school_code).toBe('CT-PEBR6');
    expect(res.school?.school_notice).toBe('Welcome to exams');
  });

  test('fetchMe normalizes camelCase session + ce_grants and fails closed when authenticated=false', async () => {
    global.fetch = mockJsonResponse({
      ok: true,
      authenticated: true,
      session: {
        schoolId: 'uuid-1',
        schoolCode: 'CT-PEBR6',
        role: 'teacher',
        localId: 12,
        username: 'chidi',
        fullName: 'Chidi Eze',
      },
      school: {
        school_code: 'CT-PEBR6',
        school_name: 'The Maitrebuilder School',
        online_portal_enabled: true,
        online_teachers_enabled: true,
        online_students_enabled: true,
        online_portal_notice: '',
      },
      ce_grants: [{ ce_exam_local_id: 100001, permission_level: 'questions_only' }],
      teachers_can_release_results: true,
      teacher_student_registration_mode: 'pending_approval',
    });

    const me = await fetchMe();
    expect(me.user.role).toBe('teacher');
    expect(me.user.id).toBe(12);
    expect(me.user.full_name).toBe('Chidi Eze');
    expect(me.user.ce_grants?.[0]?.access_level).toBe('editor');
    expect(me.user.ce_grants?.[0]?.can_manage_questions).toBe(true);
    expect(me.user.teachers_can_release_results).toBe(true);
    expect(me.user.teacher_student_registration_mode).toBe('approval');

    // Unauthenticated HTTP 200 must throw 401 ApiError so session clears!
    global.fetch = mockJsonResponse({ ok: false, authenticated: false }, 200);
    await expect(fetchMe()).rejects.toMatchObject({ status: 401, isUnauthorized: true });
  });

  test('authStore.hydrate purges legacy corrupt user cache missing role (no blank screen loop)', async () => {
    await AsyncStorage.setItem(
      'ct-mobile-v11-user-cache',
      JSON.stringify({ local_id: 159, username: 'emmanuel', full_name: 'Emmanuel' })
    );
    global.fetch = mockJsonResponse({ ok: false, authenticated: false }, 200);

    await useAuthStore.getState().hydrate();
    expect(useAuthStore.getState().user).toBeNull();
  });

  test('fetchStudentDashboard normalizes real backend available_exams & completed_results', async () => {
    const attemptUuid = '11111111-2222-3333-4444-555555555555';
    global.fetch = mockJsonResponse({
      ok: true,
      school: { school_code: 'CT-PEBR6', school_name: 'The Maitrebuilder School', online_portal_notice: '' },
      student: { local_id: 159, username: 'emmanuel', full_name: 'Emmanuel Akinbola', student_class: 'Grade 11' },
      available_exams: [
        {
          local_id: 100003,
          name: 'Further Mathematics',
          exam_class: 'Grade 11',
          duration: 45,
          question_count: 25,
          calculator_type: 'scientific',
          attempt_status: 'not_started',
        },
        {
          local_id: 100004,
          name: 'Physics Mid-Term',
          exam_class: 'Grade 11',
          duration: 30,
          question_count: 15,
          calculator_type: 'none',
          is_paused: true,
          attempt_status: 'in_progress',
          attempt_id: attemptUuid,
        },
      ],
      completed_results: [
        {
          attempt_id: attemptUuid,
          exam_local_id: 100001,
          exam_name: 'Biology',
          results_released: true,
          score: 18,
          total: 20,
          percentage: 90,
          grade_label: 'A1',
        },
      ],
    });

    const dash = await fetchStudentDashboard();
    expect(dash.available_exams).toHaveLength(1);
    expect(dash.available_exams[0].id).toBe(100003);
    expect(dash.available_exams[0].title).toBe('Further Mathematics');
    expect(dash.available_exams[0].allow_calculator).toBe(true);
    expect(dash.active_exams).toHaveLength(1);
    expect(dash.active_exams[0].attempt_status).toBe('paused');
    expect(dash.active_exams[0].attempt_id).toBe(attemptUuid);
    expect(dash.results).toHaveLength(1);
    expect(dash.results[0].attempt_id).toBe(attemptUuid);
    expect(dash.results[0].exam_title).toBe('Biology');
    expect(dash.stats.term_average).toBe(90);
  });

  test('normalizeStartExamResponse maps canonical text for regular exams and option letters for JAMB', () => {
    const reg = normalizeStartExamResponse(
      {
        ok: true,
        already_submitted: false,
        attempt: {
          id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
          exam_local_id: 100003,
          exam_name: 'Further Mathematics',
          exam_class: 'Grade 11',
          duration_minutes: 45,
          calculator_type: 'scientific',
          remaining_seconds: 2700,
          answers: {},
        },
        questions: [
          {
            local_id: 500001,
            question: 'Derivative of x^2?',
            options: ['x', '2x', 'x^3', '2'],
          },
        ],
      },
      100003
    );

    expect(reg.attempt_id).toBe('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee');
    expect(reg.questions[0].id).toBe(500001);
    expect(reg.questions[0].option_b).toBe('2x');
    // Regular exams MUST store canonical option text for portal-grading.ts!
    expect(reg.questions[0].option_values?.B).toBe('2x');

    const jamb = normalizeStartExamResponse(
      {
        ok: true,
        already_submitted: false,
        exam_body: 'jamb',
        attempt: {
          id: 'bbbbbbbb-cccc-dddd-eeee-ffffffffffff',
          exam_local_id: 100009,
          exam_name: 'JAMB UTME Mock',
          exam_body: 'jamb',
          duration_minutes: 120,
          remaining_seconds: 7200,
          answers: {},
        },
        std_paper: {
          subjects: [{ name: 'Use of English' }],
          questions: [
            {
              question_id: 'q-uuid-1',
              subject_name: 'Use of English',
              body: 'Pick the nearest in meaning.',
              options: [
                { key: 'A', text: 'Brief' },
                { key: 'B', text: 'Long' },
                { key: 'C', text: 'Vague' },
                { key: 'D', text: 'Hard' },
              ],
            },
          ],
        },
      },
      100009
    );

    expect(jamb.exam.is_jamb).toBe(true);
    expect(jamb.questions[0].id).toBe('q-uuid-1');
    // JAMB standardized engine grades by option letter 'A'..'E'!
    expect(jamb.questions[0].option_values?.A).toBe('A');
  });

  test('normalizeStaffExam always prioritizes school-scoped local_id over Postgres BIGSERIAL id', () => {
    const ex = normalizeStaffExam({
      id: 987654,
      local_id: 100003,
      name: 'Further Mathematics',
      exam_class: 'Grade 11',
      duration: 45,
      active: true,
      deactivated: false,
    });
    expect(ex.id).toBe(100003);
    expect(ex.title).toBe('Further Mathematics');
    expect(ex.is_active).toBe(true);
  });

  test('Copilot adapters hit /copilot-agent, map reply_markdown/params/saved_prompts/turn-pairs/feedback', async () => {
    const fetchMock = mockJsonResponse({
      ok: true,
      thread_id: 'th-1',
      message_id: 'msg-1',
      reply_markdown: 'Exam summary ready.',
      proposed_actions: [
        {
          action_type: 'create_exam',
          title: 'Create Physics Quiz',
          details: ['Grade 11', '30 min'],
          cautionary: false,
          params: { name: 'Physics Quiz', duration: 30 },
        },
      ],
    });
    global.fetch = fetchMock;

    const sent = await sendCopilotMessage({ message: 'Build quiz' }, 'teacher');
    expect(fetchMock.mock.calls[0][0]).toContain('/api/v1/ai/copilot-agent');
    expect(sent.reply).toBe('Exam summary ready.');
    expect(sent.proposal?.action_type).toBe('create_exam');
    expect(sent.proposal?.payload).toEqual({ name: 'Physics Quiz', duration: 30 });

    const execMock = mockJsonResponse({ ok: true, message: 'Created.' });
    global.fetch = execMock;
    const execRes = await executeCopilotAction(
      { action_type: 'create_exam', action_payload: { name: 'Physics Quiz' }, confirmed: true },
      'teacher'
    );
    expect(JSON.parse(execMock.mock.calls[0][1].body).params).toEqual({ name: 'Physics Quiz' });
    expect(execRes.summary).toBe('Created.');

    global.fetch = mockJsonResponse({
      ok: true,
      thread: { id: 'th-1', title: 'Physics' },
      messages: [{ id: 'turn-1', prompt: 'Hello', reply_markdown: 'Hi there!' }],
    });
    const detail = await fetchCopilotThreadDetail('th-1', 'teacher');
    expect(detail.messages).toHaveLength(2);
    expect(detail.messages[0]).toMatchObject({ role: 'user', content: 'Hello' });
    expect(detail.messages[1]).toMatchObject({ role: 'assistant', content: 'Hi there!' });

    global.fetch = mockJsonResponse({
      ok: true,
      saved_prompts: [{ id: 'sp-1', title: 'Audit', prompt: 'Audit exams' }],
    });
    const saved = await fetchCopilotSavedPrompts('teacher');
    expect(saved.prompts).toHaveLength(1);

    const fbMock = mockJsonResponse({ ok: true });
    global.fetch = fbMock;
    await sendCopilotFeedback({ message_id: 'msg-1', rating: 'up', reason: 'Helpful' }, 'teacher');
    const fbBody = JSON.parse(fbMock.mock.calls[0][1].body);
    expect(fbBody.feedback).toBe('up');
    expect(fbBody.reasons).toEqual(['Helpful']);
  });

  test('Particle math fast native paths (buildReplayNoise & isotropic buildSceneTables(2000)) stay valid', () => {
    const replay = buildReplayNoise(1200);
    expect(replay).toBeInstanceOf(Float32Array);
    expect(replay.length).toBe(1200 * 4);

    const nativeScene = buildSceneTables(2000);
    expect(nativeScene.globe.length).toBe(2000 * 3);
    expect(nativeScene.book.length).toBe(2000 * 3);
    expect(nativeScene.lock.length).toBe(2000 * 3);
    expect(nativeScene.noise.length).toBe(2000 * 4);
  });
});
