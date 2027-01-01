import { AppState, Platform } from 'react-native';
import { focusManager, QueryClient } from '@tanstack/react-query';
import {
  fetchCommonEntrance,
  fetchLogs,
  fetchPortalControl,
  fetchRoster,
  fetchTeacherStudents,
} from './admin';
import { fetchExams, fetchLiveSupport, fetchResults } from './exams';
import { fetchStudentDashboard } from './student';
import type { UserRole } from './types';

if (Platform.OS !== 'web' && typeof AppState?.addEventListener === 'function') {
  focusManager.setEventListener((handleFocus) => {
    const sub = AppState.addEventListener('change', (state) => {
      handleFocus(state === 'active');
    });
    return () => {
      sub.remove();
    };
  });
}

/**
 * Shared singleton QueryClient tuned for instant, seamless tab & screen transitions:
 * - 2-minute staleTime avoids redundant refetch storms when moving between tabs or screens.
 * - 30-minute gcTime keeps recently visited screens warm in memory.
 * - Background refreshes stay completely silent (never triggering Android SwipeRefreshLayout spinners).
 */
export const appQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 2 * 60_000,
      gcTime: 30 * 60_000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
    },
  },
});

/**
 * Silently pre-warms primary tab caches right after sign-in so Home, Papers/Exams,
 * People/Classes, and Results land smoothly without blank screens or reload flashes.
 */
export function prefetchRoleWorkspace(role: UserRole): void {
  if (role === 'admin') {
    appQueryClient.prefetchQuery({ queryKey: ['admin-control'], queryFn: fetchPortalControl }).catch(() => {});
    appQueryClient.prefetchQuery({ queryKey: ['admin-exams'], queryFn: () => fetchExams() }).catch(() => {});
    appQueryClient.prefetchQuery({ queryKey: ['admin-roster'], queryFn: () => fetchRoster() }).catch(() => {});
    appQueryClient.prefetchQuery({ queryKey: ['admin-ce'], queryFn: () => fetchCommonEntrance() }).catch(() => {});
    appQueryClient.prefetchQuery({ queryKey: ['admin-warnings'], queryFn: () => fetchLogs('warnings') }).catch(() => {});
    return;
  }
  if (role === 'teacher') {
    appQueryClient.prefetchQuery({ queryKey: ['teacher-exams'], queryFn: () => fetchExams() }).catch(() => {});
    appQueryClient.prefetchQuery({ queryKey: ['live-support', 'teacher'], queryFn: () => fetchLiveSupport() }).catch(() => {});
    appQueryClient.prefetchQuery({ queryKey: ['teacher-students'], queryFn: () => fetchTeacherStudents() }).catch(() => {});
    appQueryClient.prefetchQuery({ queryKey: ['portal-results', 'teacher'], queryFn: () => fetchResults() }).catch(() => {});
    return;
  }
  if (role === 'student') {
    appQueryClient.prefetchQuery({ queryKey: ['student-dashboard'], queryFn: fetchStudentDashboard }).catch(() => {});
  }
}
