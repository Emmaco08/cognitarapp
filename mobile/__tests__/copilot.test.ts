import {
  COPILOT_TOOLS,
  getCopilotGreeting,
  getCopilotHeadlines,
  inferTaskTopic,
  rankCopilotTopics,
} from '../src/stores/copilotStore';

describe('Copilot V12 Personalisation & Role Tools', () => {
  test('Greeting hour bands match V12 exact local clock thresholds', () => {
    expect(getCopilotGreeting('Chidi Eze', 0)).toBe('Still up, Chidi?');
    expect(getCopilotGreeting('Chidi Eze', 4)).toBe('Still up, Chidi?');
    expect(getCopilotGreeting('Chidi Eze', 5)).toBe('Early bird, Chidi.');
    expect(getCopilotGreeting('Chidi Eze', 6)).toBe('Early bird, Chidi.');
    expect(getCopilotGreeting('Chidi Eze', 7)).toBe('Good morning, Chidi.');
    expect(getCopilotGreeting('Chidi Eze', 11)).toBe('Good morning, Chidi.');
    expect(getCopilotGreeting('Chidi Eze', 12)).toBe('Good afternoon, Chidi.');
    expect(getCopilotGreeting('Chidi Eze', 16)).toBe('Good afternoon, Chidi.');
    expect(getCopilotGreeting('Chidi Eze', 17)).toBe('Good evening, Chidi.');
    expect(getCopilotGreeting('Chidi Eze', 23)).toBe('Good evening, Chidi.');
  });

  test('Default topic rankings respect Teacher vs Admin role tool boundaries', () => {
    const teacherDefaults = rankCopilotTopics('teacher', []);
    expect(teacherDefaults.slice(0, 4).map((t) => t.key)).toEqual([
      'blueprint',
      'compare',
      'scan',
      'readiness',
    ]);
    // Admin-only tools must not appear for teachers
    expect(teacherDefaults.some((t) => t.key === 'audit-school')).toBe(false);
    expect(teacherDefaults.some((t) => t.key === 'ce')).toBe(false);

    const adminDefaults = rankCopilotTopics('admin', []);
    expect(adminDefaults.slice(0, 4).map((t) => t.key)).toEqual([
      'approvals',
      'compare',
      'ce',
      'audit-school',
    ]);
    // Teacher regular exam authoring tools must not appear for admins
    expect(adminDefaults.some((t) => t.key === 'blueprint')).toBe(false);
    expect(adminDefaults.some((t) => t.key === 'generate')).toBe(false);
    expect(adminDefaults.some((t) => t.key === 'forms')).toBe(false);
  });

  test('Recent topic history boosts matching and related topics with 0.73 decay', () => {
    const ranked = rankCopilotTopics('admin', ['cutoff', 'ce']);
    expect(ranked[0].key).toBe('ce');
    expect(ranked.slice(0, 3).map((t) => t.key)).toContain('cutoff');

    const teacherRanked = rankCopilotTopics('teacher', ['generate']);
    expect(teacherRanked[0].key).toBe('generate');
    expect(teacherRanked.slice(1, 4).map((t) => t.key)).toContain('readiness');
  });

  test('Headlines adapt to recent topic category', () => {
    expect(getCopilotHeadlines('teacher', 'generate')[0]).toEqual({
      prefix: 'Another ',
      accent: 'paper?',
    });
    expect(getCopilotHeadlines('admin', 'cutoff')[0]).toEqual({
      prefix: 'Review ',
      accent: 'admissions?',
    });
    expect(getCopilotHeadlines('teacher', 'at-risk')[0]).toEqual({
      prefix: 'Check ',
      accent: 'progress?',
    });
    expect(getCopilotHeadlines('teacher')[0]).toEqual({
      prefix: 'What shall we ',
      accent: 'explore?',
    });
  });

  test('inferTaskTopic matches keywords and explicit tool IDs within role', () => {
    expect(inferTaskTopic('Draft biology quiz questions for SS 3', 'teacher')).toBe('generate');
    expect(inferTaskTopic('Simulate admissions cutoff threshold', 'admin')).toBe('cutoff');
    // Admin asking to draft regular questions must not match teacher-only generate
    expect(inferTaskTopic('Draft questions', 'admin')).not.toBe('generate');
  });

  test('COPILOT_TOOLS isolates regular exam generation strictly to teacher role', () => {
    const adminToolIds = COPILOT_TOOLS.filter((t) => t.roles.includes('admin')).map((t) => t.id);
    expect(adminToolIds).not.toContain('blueprint');
    expect(adminToolIds).not.toContain('generate');
    expect(adminToolIds).not.toContain('forms');
    expect(adminToolIds).toContain('ce');
    expect(adminToolIds).toContain('ce-questions');
  });
});
