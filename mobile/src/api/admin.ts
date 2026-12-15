import { apiRequest } from './client';
import {
  CommonEntranceApplicant,
  CommonEntranceExam,
  PortalControlState,
  RosterMember,
} from './types';

export async function fetchPortalControl(): Promise<PortalControlState> {
  const data = await apiRequest<any>('/api/v1/portal/control', { method: 'GET' });
  return {
    portal_enabled: data.portal_enabled ?? true,
    allow_student_login: data.allow_student_login ?? true,
    allow_teacher_login: data.allow_teacher_login ?? true,
    school_notice: data.school_notice ?? '',
    active_exams_count: data.active_exams_count ?? 0,
    live_sittings_count: data.live_sittings_count ?? 0,
    pending_students_count: data.pending_students_count ?? 0,
    pending_desktop_imports: data.pending_desktop_imports ?? 0,
    last_sync_at: data.last_sync_at ?? null,
    sync_events: Array.isArray(data.sync_events) ? data.sync_events : [],
    backups: Array.isArray(data.backups) ? data.backups : [],
  };
}

export async function updatePortalControl(payload: {
  portal_enabled?: boolean;
  allow_student_login?: boolean;
  allow_teacher_login?: boolean;
  school_notice?: string;
  action?: 'create_backup' | 'mark_imported';
}): Promise<{ ok: boolean; control?: PortalControlState; message?: string }> {
  return apiRequest('/api/v1/portal/control', {
    method: 'PATCH',
    body: payload,
  });
}

export async function fetchRoster(query?: {
  role?: 'student' | 'teacher' | 'admin' | 'pending';
  class_name?: string;
  search?: string;
}): Promise<{
  students: RosterMember[];
  teachers: RosterMember[];
  admins: RosterMember[];
  pending: RosterMember[];
  classes: string[];
}> {
  const data = await apiRequest<any>('/api/v1/portal/roster', {
    method: 'GET',
    query,
  });
  return {
    students: Array.isArray(data.students) ? data.students : [],
    teachers: Array.isArray(data.teachers) ? data.teachers : [],
    admins: Array.isArray(data.admins) ? data.admins : [],
    pending: Array.isArray(data.pending) ? data.pending : [],
    classes: Array.isArray(data.classes) ? data.classes : [],
  };
}

export async function createRosterMember(payload: Record<string, unknown>): Promise<any> {
  return apiRequest('/api/v1/portal/roster', {
    method: 'POST',
    body: payload,
  });
}

export async function updateRosterMember(payload: Record<string, unknown>): Promise<any> {
  return apiRequest('/api/v1/portal/roster', {
    method: 'PATCH',
    body: payload,
  });
}

export async function deleteRosterMember(params: { id: number; role: string }): Promise<any> {
  return apiRequest('/api/v1/portal/roster', {
    method: 'DELETE',
    query: params,
  });
}

export async function fetchTeacherStudents(className?: string): Promise<{
  students: RosterMember[];
  classes: string[];
  registration_mode: 'disabled' | 'approval' | 'direct';
}> {
  const data = await apiRequest<any>('/api/v1/portal/teacher/students', {
    method: 'GET',
    query: className ? { class_name: className } : undefined,
  });
  return {
    students: Array.isArray(data.students) ? data.students : [],
    classes: Array.isArray(data.classes) ? data.classes : [],
    registration_mode: data.registration_mode ?? 'approval',
  };
}

export async function registerTeacherStudent(payload: {
  full_name: string;
  username: string;
  class_name: string;
  specialisation?: string;
  password: string;
}): Promise<any> {
  return apiRequest('/api/v1/portal/teacher/students', {
    method: 'POST',
    body: payload,
  });
}

export async function fetchCommonEntrance(query?: {
  exam_id?: number;
  view?: string;
}): Promise<{
  exams: CommonEntranceExam[];
  applicants: CommonEntranceApplicant[];
  delegates: Array<{ id: number; teacher_id: number; teacher_name: string; exam_id: number; access_level: string }>;
  settings: Record<string, unknown>;
  analytics?: Record<string, unknown>;
}> {
  const data = await apiRequest<any>('/api/v1/portal/common-entrance', {
    method: 'GET',
    query,
  });
  return {
    exams: Array.isArray(data.exams) ? data.exams : [],
    applicants: Array.isArray(data.applicants) ? data.applicants : [],
    delegates: Array.isArray(data.delegates) ? data.delegates : [],
    settings: data.settings ?? {},
    analytics: data.analytics,
  };
}

export async function mutateCommonEntrance(payload: Record<string, unknown>): Promise<any> {
  return apiRequest('/api/v1/portal/common-entrance', {
    method: 'POST',
    body: payload,
  });
}

export async function fetchSchoolSettings(): Promise<Record<string, any>> {
  return apiRequest('/api/v1/portal/settings', { method: 'GET' });
}

export async function updateSchoolSettings(payload: Record<string, unknown>): Promise<any> {
  return apiRequest('/api/v1/portal/settings', {
    method: 'POST',
    body: payload,
  });
}

export async function fetchSubjects(): Promise<{ subjects: Array<{ id: number; name: string; code?: string; question_count?: number }> }> {
  const data = await apiRequest<any>('/api/v1/portal/subjects', { method: 'GET' });
  return { subjects: Array.isArray(data.subjects) ? data.subjects : [] };
}

export async function mutateSubject(
  method: 'POST' | 'PATCH' | 'DELETE',
  payload: Record<string, unknown>
): Promise<any> {
  return apiRequest('/api/v1/portal/subjects', {
    method,
    body: method === 'DELETE' ? undefined : payload,
    query: method === 'DELETE' ? (payload as Record<string, string | number>) : undefined,
  });
}

export async function fetchLogs(type: 'audit' | 'warnings' = 'audit'): Promise<{
  audit_logs: Array<{ id: number; action: string; actor_name: string; details?: string; created_at: string }>;
  warning_logs: Array<{ id: number; student_name: string; exam_title: string; event_type: string; created_at: string }>;
}> {
  const data = await apiRequest<any>('/api/v1/portal/logs', {
    method: 'GET',
    query: { type },
  });
  return {
    audit_logs: Array.isArray(data.audit_logs) ? data.audit_logs : Array.isArray(data.logs) ? data.logs : [],
    warning_logs: Array.isArray(data.warning_logs) ? data.warning_logs : Array.isArray(data.warnings) ? data.warnings : [],
  };
}

export async function clearLogs(type: 'audit' | 'warnings'): Promise<{ ok: boolean }> {
  return apiRequest('/api/v1/portal/logs', {
    method: 'DELETE',
    query: { type },
  });
}

export async function fetchUsageInsights(): Promise<{
  adoption_score: number;
  most_used: Array<{ feature: string; count: number }>;
  unused_features: string[];
  summary?: string;
}> {
  const data = await apiRequest<any>('/api/v1/portal/usage-insights', { method: 'GET' });
  return {
    adoption_score: data.adoption_score ?? 0,
    most_used: Array.isArray(data.most_used) ? data.most_used : [],
    unused_features: Array.isArray(data.unused_features) ? data.unused_features : [],
    summary: data.summary,
  };
}

export async function fetchSyncDelta(): Promise<any> {
  return apiRequest('/api/v1/portal/sync/delta', { method: 'GET' });
}
