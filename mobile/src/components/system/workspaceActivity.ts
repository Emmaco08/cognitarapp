import type { QueryClient } from '@tanstack/react-query';
import type { fetchLiveSupport } from '../../api/exams';
import type { PortalControlState, PortalUser, StudentDashboardData, UserRole } from '../../api/types';

// Observe the same account-scoped, session-cleared caches as the three home screens.
// The bell must never start a query, query another role, or manufacture a notification.
export const activityKeys = {
  student: ['student-dashboard'],
  teacher: ['live-support', 'teacher'],
  admin: ['admin-control'],
} as const satisfies Record<UserRole, readonly string[]>;

interface Activity {
  signal: string | null;
  updatedAt?: number;
  rows: Array<{ title: string; subtitle: string; icon: string; path: string }>;
}

function count(n: number, noun: string) {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

export function workspaceActivity(
  client: QueryClient,
  user: Pick<PortalUser, 'role' | 'username' | 'school_code'>,
): Activity {
  if (user.role === 'student') {
    const cache = client.getQueryState<StudentDashboardData>(activityKeys.student);
    const dashboard = cache?.status === 'success' ? cache.data : undefined;
    const data = dashboard?.student?.username === user.username &&
      dashboard?.student?.school_code === user.school_code ? dashboard : undefined;
    const released = data?.results.filter((r) => r.released).length ?? 0;
    const available = data?.available_exams.length ?? 0;
    const active = data?.active_exams.length ?? 0;
    return {
      signal: released || available || active ? `student:${released}:${available}:${active}` : null,
      updatedAt: data && cache?.dataUpdatedAt,
      rows: [
        { icon: 'trophy', title: 'Results', path: '/(student)/(tabs)/results',
          subtitle: data ? `${count(released, 'result')} released` : 'Check your academic transcript' },
        { icon: 'doc', title: 'Exam room', path: '/(student)/(tabs)/exams',
          subtitle: data ? `${available} available · ${active} in progress` : 'Check available papers for your class' },
      ],
    };
  }

  if (user.role === 'teacher') {
    const cache = client.getQueryState<Awaited<ReturnType<typeof fetchLiveSupport>>>(activityKeys.teacher);
    const data = cache?.status === 'success' ? cache.data : undefined;
    const requests = data?.resume_requests_count ?? 0;
    return {
      signal: requests > 0 ? `teacher:${requests}` : null,
      updatedAt: data && cache?.dataUpdatedAt,
      rows: [
        { icon: 'activity', title: 'Live support', path: '/(teacher)/live',
          subtitle: data ? `${count(requests, 'resume request')} · ${count(data.sessions.length, 'sitting')}` : 'Review active sittings and resume requests' },
        { icon: 'doc', title: 'Papers & drafts', path: '/(teacher)/(tabs)/papers',
          subtitle: 'Review your active and draft assessments' },
      ],
    };
  }

  if (user.role !== 'admin') return { signal: null, rows: [] };
  const cache = client.getQueryState<PortalControlState>(activityKeys.admin);
  const data = cache?.status === 'success' ? cache.data : undefined;
  const pending = data?.pending_students_count;
  const imports = data?.pending_desktop_imports;
  const live = data?.live_sittings_count;
  return {
    signal: pending || imports ? `admin:${pending ?? 0}:${imports ?? 0}` : null,
    updatedAt: data && cache?.dataUpdatedAt,
    rows: [
      { icon: 'users', title: 'Pending approvals', path: '/(admin)/pending-list',
        subtitle: pending != null ? `${count(pending, 'student')} awaiting approval` : 'Review student registrations' },
      { icon: 'activity', title: 'Live support', path: '/(admin)/live',
        subtitle: live != null ? count(live, 'active sitting') : 'Monitor school-wide exam sittings' },
      { icon: 'server', title: 'School cloud', path: '/(admin)/cloud',
        subtitle: imports != null ? `${count(imports, 'change')} awaiting desktop import` : 'Check access controls and desktop imports' },
    ],
  };
}
