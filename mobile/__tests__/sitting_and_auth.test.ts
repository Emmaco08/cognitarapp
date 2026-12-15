import { useSittingStore } from '../src/stores/sittingStore';
import { useAuthStore } from '../src/stores/authStore';
import { setApiBaseUrlOverride } from '../src/api/client';

describe('Sitting Store Offline Queue & Auth Store Flows', () => {
  beforeEach(() => {
    setApiBaseUrlOverride('http://127.0.0.1:3999');
  });

  test('sittingStore saves answers locally when offline and flushes cleanly on reconnect', async () => {
    const store = useSittingStore.getState();
    const attemptUuid = '550e8400-e29b-41d4-a716-446655440077';
    await store.initFromStart({
      ok: true,
      attempt_id: attemptUuid,
      exam: {
        id: 5,
        title: 'JAMB Mock',
        subject: 'Mixed',
        target_class: 'SS 3',
        duration_minutes: 60,
        question_count: 2,
        is_active: true,
        is_jamb: true,
        subjects: ['English', 'Biology'],
      },
      questions: [
        {
          id: 101,
          subject_name: 'English',
          question_text: 'Choose synonym for concise',
          option_a: 'Brief',
          option_b: 'Long',
          option_c: 'Vague',
          option_d: 'Hard',
        },
        {
          id: 102,
          subject_name: 'Biology',
          question_text: 'Powerhouse of the cell?',
          option_a: 'Ribosome',
          option_b: 'Mitochondrion',
          option_c: 'Vacuole',
          option_d: 'Nucleus',
        },
      ],
      answers: {},
      flagged: [],
      remaining_seconds: 3600,
      server_time: new Date().toISOString(),
    });

    // Answer while offline (fetch rejects)
    global.fetch = jest.fn().mockRejectedValue(new Error('Network down')) as any;
    useSittingStore.getState().selectAnswer(101, 'A');
    useSittingStore.getState().toggleFlag(102);

    expect(useSittingStore.getState().answers['101']).toBe('A');
    expect(useSittingStore.getState().pendingAnswers['101']).toBe('A');
    expect(useSittingStore.getState().flagged).toEqual([102]);

    await useSittingStore.getState().syncNow();
    // Still pending because network failed
    expect(useSittingStore.getState().syncPending).toBe(true);
    expect(useSittingStore.getState().pendingAnswers['101']).toBe('A');

    // Reconnect: server returns updated remaining_seconds
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          ok: true,
          attempt_id: attemptUuid,
          remaining_seconds: 3520,
          server_time: new Date().toISOString(),
          status: 'in_progress',
          is_paused: false,
          warnings_count: 0,
        }),
    }) as any;

    await useSittingStore.getState().syncNow();
    expect(useSittingStore.getState().syncPending).toBe(false);
    expect(Object.keys(useSittingStore.getState().pendingAnswers)).toHaveLength(0);
    expect(useSittingStore.getState().remainingSeconds).toBe(3520);

    // Switch JAMB subject tab
    useSittingStore.getState().setSelectedSubject('Biology');
    expect(useSittingStore.getState().currentIndex).toBe(1);

    // Idempotent submission
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          ok: true,
          result: {
            attempt_id: attemptUuid,
            status: 'submitted',
            results_released: false,
            total: 2,
          },
        }),
    }) as any;

    const receipt = await useSittingStore.getState().submitExam(false);
    expect(receipt.ok).toBe(true);
    expect(receipt.released).toBe(false);
  });

  test('authStore binds school, supports auto-role sign-in, and surfaces paused school notice', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          ok: true,
          school: {
            school_code: 'CT-4829A',
            school_name: 'Cedar Heights College',
            portal_enabled: true,
          },
        }),
    }) as any;

    const school = await useAuthStore.getState().lookupAndBindSchool('ct-4829a');
    expect(school.school_code).toBe('CT-4829A');

    // Paused portal 403 returns school_notice
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 403,
      text: async () =>
        JSON.stringify({
          error: 'Student portal access is currently paused.',
          school_notice: 'Exams open at 09:00 AM.',
        }),
    }) as any;

    await expect(useAuthStore.getState().signIn('ada.okafor', 'secret')).rejects.toThrow(/paused/i);
    expect(useAuthStore.getState().accessPausedMessage).toBe('Exams open at 09:00 AM.');
  });
});
