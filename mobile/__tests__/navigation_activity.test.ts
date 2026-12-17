import { QueryClient } from '@tanstack/react-query';
import { activityKeys, workspaceActivity } from '../src/components/system/workspaceActivity';
import { pageWindow } from '../src/components/ui/PaginationBar';
import { useUiStore } from '../src/stores/uiStore';

describe('Responsive pagination', () => {
  test('keeps both navigation controls and the selected page on a 320-wide phone', () => {
    // 320dp minus the two 16dp screen insets and the 30dp pager padding/borders.
    expect(pageWindow(1, 19, 258)).toEqual([1, 2, 3]);
    expect(pageWindow(10, 19, 258)).toEqual([9, 10, 11]);
    expect(pageWindow(19, 19, 258)).toEqual([17, 18, 19]);
  });

  test('adapts to a narrow container, large type, large numbers, and a wider screen', () => {
    expect(pageWindow(150, 300, 258, 2)).toEqual([150]);
    expect(pageWindow(150, 300, 130, 2)).toEqual([]);
    expect(pageWindow(3, 5, 356)).toEqual([1, 2, 3, 4, 5]);
    expect(pageWindow(1, 1, 356)).toEqual([]);
  });
});

describe('Notification sheet uses authorized activity, not sample notifications', () => {
  const client = new QueryClient();
  const student = { username: 'tester', school_code: 'demo', role: 'student' as const };
  const dashboard = {
    student,
    results: [{ released: false, score: 89 }],
    available_exams: [],
    active_exams: [],
  };

  afterEach(() => {
    client.clear();
    useUiStore.setState({ notificationsOpen: false, unreadAlerts: false });
  });

  test('an empty or cleared cache gives neutral shortcuts without starting queries', () => {
    expect(workspaceActivity(client, student)).toMatchObject({ signal: null, updatedAt: undefined });
    expect(client.getQueryCache().getAll()).toHaveLength(0);
    client.setQueryData(activityKeys.student, dashboard);
    expect(workspaceActivity(client, student).signal).toBeNull();
    client.clear();
    expect(workspaceActivity(client, student).rows[0].title).toBe('Results');
  });

  test('counts only released results, without exposing marks or other students', () => {
    client.setQueryData(activityKeys.student, {
      ...dashboard,
      results: [...dashboard.results, { released: true, score: 92 }],
      available_exams: [{}, {}],
      active_exams: [{}],
    }, { updatedAt: 1234 });
    const summary = workspaceActivity(client, student);
    expect(summary.updatedAt).toBe(1234);
    expect(summary.signal).not.toBeNull();
    expect(summary.rows.map((r) => r.subtitle)).toEqual(['1 result released', '2 available · 1 in progress']);
    expect(summary.rows.every((row) => row.path.startsWith('/(student)/'))).toBe(true);
    expect(workspaceActivity(client, { ...student, school_code: 'other' }).signal).toBeNull();
    expect(workspaceActivity(client, { ...student, username: 'other' }).updatedAt).toBeUndefined();
  });

  test('teacher and admin actions stay separate, with no invented import count', () => {
    client.setQueryData(activityKeys.teacher, { resume_requests_count: 1, sessions: [{}, {}] });
    client.setQueryData(activityKeys.admin, { pending_students_count: 2, live_sittings_count: 3 });
    const teacher = workspaceActivity(client, { ...student, role: 'teacher' });
    expect(teacher.rows[0].subtitle).toBe('1 resume request · 2 sittings');
    expect(teacher.rows.every((row) => row.path.startsWith('/(teacher)/'))).toBe(true);
    const admin = workspaceActivity(client, { ...student, role: 'admin' });
    expect(admin.rows.every((row) => row.path.startsWith('/(admin)/'))).toBe(true);
    expect(admin.rows[0].subtitle).toBe('2 students awaiting approval');
    expect(admin.rows[2].subtitle).not.toMatch(/0 change/);
    expect(workspaceActivity(client, student).signal).toBeNull();
  });

  test('opening the sheet clears the badge and it stays clear while open', () => {
    const ui = useUiStore.getState();
    expect(ui.unreadAlerts).toBe(false);
    ui.setUnreadAlerts(true);
    expect(useUiStore.getState().unreadAlerts).toBe(true);
    ui.setNotificationsOpen(true);
    ui.setUnreadAlerts(true);
    ui.setNotificationsOpen(false);
    expect(useUiStore.getState().unreadAlerts).toBe(false);
  });
});
