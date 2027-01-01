const mockApiRequest = jest.fn();
const mockSetStoredToken = jest.fn().mockResolvedValue(undefined);
const mockOpenURL = jest.fn().mockResolvedValue(true);

jest.mock('react-native', () => ({
  Platform: { OS: 'web' },
  Linking: { openURL: (...args: any[]) => mockOpenURL(...args) },
}));

jest.mock('expo-print', () => ({
  printAsync: jest.fn().mockResolvedValue(undefined),
  printToFileAsync: jest.fn().mockResolvedValue({ uri: 'file:///tmp/out.pdf' }),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn().mockResolvedValue(false),
  shareAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: {} } },
}));

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn().mockResolvedValue(null),
  setItemAsync: jest.fn().mockResolvedValue(undefined),
  deleteItemAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn().mockResolvedValue(null),
    setItem: jest.fn().mockResolvedValue(undefined),
    removeItem: jest.fn().mockResolvedValue(undefined),
  },
}));

jest.mock('../api/client', () => {
  const actual = jest.requireActual('../api/client');
  return {
    ...actual,
    apiRequest: (...args: any[]) => mockApiRequest(...args),
    setStoredToken: (...args: any[]) => mockSetStoredToken(...args),
  };
});

import { escapeHtml, isSafeExternalUrl, openSafeExternalUrl } from '../utils/webPrint';
import {
  bulkUpdateExams,
  createRegularExam,
  normalizePassageGroup,
  normalizeStaffExam,
  updateExam,
} from '../api/exams';
import { createRosterMember, fetchUsageInsights, handoverTeacherExams } from '../api/admin';
import { logoutSession } from '../api/auth';

describe('Campus bugfix sweep regressions', () => {
  beforeEach(() => {
    mockApiRequest.mockReset();
    mockSetStoredToken.mockClear();
    mockOpenURL.mockClear();
  });

  test('escapeHtml neutralizes HTML tags and preserves math comparisons safely', () => {
    expect(escapeHtml('If x < 5 & y > 2 "ok" \'x\'')).toBe(
      'If x &lt; 5 &amp; y &gt; 2 &quot;ok&quot; &#39;x&#39;'
    );
    expect(escapeHtml('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  test('isSafeExternalUrl and openSafeExternalUrl allow only http/https schemes', async () => {
    expect(isSafeExternalUrl('https://cognitara.net/docs?a=1')).toBe('https://cognitara.net/docs?a=1');
    expect(isSafeExternalUrl('http://example.com')).toBe('http://example.com/');
    expect(isSafeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(isSafeExternalUrl('tel:+2348000000000')).toBeNull();
    expect(isSafeExternalUrl('intent://scan/#Intent;end')).toBeNull();

    await expect(openSafeExternalUrl('tel:+2348000000000')).resolves.toBe(false);
    expect(mockOpenURL).not.toHaveBeenCalled();

    await expect(openSafeExternalUrl('https://cognitara.net/help')).resolves.toBe(true);
    expect(mockOpenURL).toHaveBeenCalledWith('https://cognitara.net/help');
  });

  test('normalizeStaffExam disables anti_cheat_enabled for both none and off profiles', () => {
    expect(normalizeStaffExam({ id: 1, name: 'Math', anti_cheating_profile: 'none' }).anti_cheat_enabled).toBe(false);
    expect(normalizeStaffExam({ id: 2, name: 'Math', anti_cheating_profile: 'off' }).anti_cheat_enabled).toBe(false);
    expect(normalizeStaffExam({ id: 3, name: 'Math', anti_cheating_profile: 'low' }).anti_cheat_enabled).toBe(true);
    expect(normalizeStaffExam({ id: 4, name: 'Math', anti_cheating_profile: 'strict' }).anti_cheat_enabled).toBe(true);
  });

  test('normalizePassageGroup reads backend instruction_text field', () => {
    const group = normalizePassageGroup({
      local_id: 7,
      group_name: 'Comprehension A',
      group_type: 'sequence',
      group_content: 'Read carefully.',
      instruction_text: 'Answer Q1 to Q4.',
    });
    expect(group.instructions).toBe('Answer Q1 to Q4.');
    expect(group.passage_text).toBe('Read carefully.');
    expect(group.group_type).toBe('sequence');
  });

  test('createRegularExam defaults specialisation to General (never All)', async () => {
    mockApiRequest.mockResolvedValue({ ok: true, exam: { local_id: 10, name: 'Physics' } });
    await createRegularExam({
      title: 'Physics Term 1',
      subject: 'Physics',
      target_class: 'SS 2',
      duration_minutes: 45,
    });
    expect(mockApiRequest).toHaveBeenCalledWith(
      '/api/v1/portal/exams',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({ specialisation: 'General' }),
      })
    );
  });

  test('bulkUpdateExams and handoverTeacherExams hit /api/v1/portal/exams/bulk', async () => {
    mockApiRequest.mockResolvedValue({ ok: true, updated: 2 });
    await bulkUpdateExams({ exam_ids: [11, 12], action: 'activate' });
    expect(mockApiRequest).toHaveBeenCalledWith('/api/v1/portal/exams/bulk', {
      method: 'PATCH',
      body: { action: 'bulk_start', exam_ids: [11, 12] },
    });

    await handoverTeacherExams({
      anchor_exam_id: 11,
      from_teacher_local_id: 3,
      to_teacher_local_id: 5,
      keep_as_collaborator: true,
    });
    expect(mockApiRequest).toHaveBeenCalledWith('/api/v1/portal/exams/bulk', {
      method: 'PATCH',
      body: expect.objectContaining({
        action: 'handover_teacher_exams',
        mode: 'co_teacher',
      }),
    });
  });

  test('updateExam forwards passage_text, instructions, sequence group_type, and keep_old_as_co_teacher', async () => {
    mockApiRequest.mockResolvedValue({ ok: true });
    await updateExam(9, {
      action: 'update_group',
      group_local_id: 4,
      group_name: 'Passage 1',
      group_type: 'sequential',
      passage_text: 'Main text',
      instructions: 'Read carefully',
    });
    expect(mockApiRequest).toHaveBeenCalledWith('/api/v1/portal/exams/9', {
      method: 'PATCH',
      body: expect.objectContaining({
        action: 'update_group',
        group_type: 'sequence',
        group_content: 'Main text',
        instruction_text: 'Read carefully',
      }),
    });

    await updateExam(9, {
      action: 'transfer_exam',
      to_teacher_local_id: 8,
      keep_as_collaborator: true,
    });
    expect(mockApiRequest).toHaveBeenCalledWith('/api/v1/portal/exams/9', {
      method: 'PATCH',
      body: expect.objectContaining({
        action: 'transfer_exam',
        keep_old_as_co_teacher: true,
      }),
    });
  });

  test('createRosterMember builds teacher assignments and fetchUsageInsights uses window param', async () => {
    mockApiRequest.mockResolvedValue({ ok: true });
    await createRosterMember({
      kind: 'teacher',
      full_name: 'Ada Obi',
      username: 'adaobi',
      password: 'Password1!',
      classes: ['SS 1', 'SS 2'],
      specialisations_by_class: { 'SS 1': ['Science', 'Arts'], 'SS 2': ['Science'] },
    });
    expect(mockApiRequest).toHaveBeenCalledWith(
      '/api/v1/portal/roster',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({
          assignments: [
            { class_name: 'SS 1', specialisation: 'Science' },
            { class_name: 'SS 1', specialisation: 'Arts' },
            { class_name: 'SS 2', specialisation: 'Science' },
          ],
        }),
      })
    );

    mockApiRequest.mockResolvedValue({ report: { adoption_pct: 80, top_features: [], unused_features: [] } });
    await fetchUsageInsights(90);
    expect(mockApiRequest).toHaveBeenCalledWith('/api/v1/portal/usage-insights', {
      method: 'GET',
      query: { window: '90' },
    });
  });

  test('logoutSession resolves cleanly even when offline logout fails', async () => {
    mockApiRequest.mockRejectedValue(new Error('Network unavailable'));
    await expect(logoutSession()).resolves.toBeUndefined();
    expect(mockSetStoredToken).toHaveBeenCalledWith(null);
  });
});
