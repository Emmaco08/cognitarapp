import { apiRequest } from './client';
import { normalizeTeacherRegMode } from './auth';
import { normalizeStaffQuestion } from './exams';
import {
  CommonEntranceApplicant,
  CommonEntranceExam,
  ExamQuestion,
  PortalControlState,
  RosterMember,
  UserRole,
} from './types';

function normalizeRosterMember(raw: any, defaultRole: UserRole): RosterMember {
  const roleRaw = String(raw?.role ?? defaultRole).toLowerCase();
  const role: UserRole = roleRaw === 'admin' ? 'admin' : roleRaw === 'teacher' ? 'teacher' : 'student';
  const rawStatus = String(raw?.status ?? 'approved').toLowerCase();
  const status: RosterMember['status'] =
    rawStatus === 'pending' ? 'pending' : rawStatus === 'suspended' ? 'suspended' : 'active';
  const assignedClasses = Array.isArray(raw?.assigned_classes)
    ? raw.assigned_classes.map(String)
    : Array.isArray(raw?.classes_json)
    ? raw.classes_json.map(String)
    : raw?.primary_class
    ? [String(raw.primary_class)]
    : undefined;

  return {
    id: Number(raw?.local_id ?? raw?.id ?? 0),
    full_name: String(raw?.full_name || raw?.username || 'User').trim(),
    username: String(raw?.username || '').trim(),
    role,
    class_name: raw?.class_name ?? raw?.student_class ?? null,
    specialisation: raw?.specialisation ?? null,
    assigned_classes: assignedClasses,
    assigned_subjects: Array.isArray(raw?.assigned_subjects) ? raw.assigned_subjects.map(String) : undefined,
    form_class: raw?.form_class ?? raw?.class_teacher_of ?? null,
    status,
    email: raw?.email ?? null,
    exam_count: raw?.exam_count != null ? Number(raw.exam_count) : raw?.exams_authored != null ? Number(raw.exams_authored) : undefined,
    attempts_count: raw?.attempts_count != null ? Number(raw.attempts_count) : raw?.exams_taken != null ? Number(raw.exams_taken) : undefined,
    average_score:
      raw?.average_score != null
        ? Number(raw.average_score)
        : raw?.avg_score != null
        ? Number(raw.avg_score)
        : null,
    created_at: raw?.created_at ?? raw?.updated_at ?? undefined,
  };
}

export async function fetchPortalControl(): Promise<PortalControlState> {
  const data = await apiRequest<any>('/api/v1/portal/control', { method: 'GET' });
  const sc = data?.school ?? data ?? {};
  const counts = data?.counts ?? {};
  const rawChanges = Array.isArray(data?.recent_changes)
    ? data.recent_changes
    : Array.isArray(data?.sync_events)
    ? data.sync_events
    : [];
  const rawBackups = Array.isArray(data?.backups) ? data.backups : [];

  return {
    portal_enabled: sc.online_portal_enabled ?? data.portal_enabled ?? true,
    allow_student_login: sc.online_students_enabled ?? data.allow_student_login ?? true,
    allow_teacher_login: sc.online_teachers_enabled ?? data.allow_teacher_login ?? true,
    school_notice: String(sc.online_portal_notice ?? data.school_notice ?? ''),
    active_exams_count: Number(counts.active_exams ?? data.active_exams_count ?? 0),
    live_sittings_count: Number(counts.live_sittings_count ?? counts.live_sittings ?? data.live_sittings_count ?? 0),
    pending_students_count: Number(counts.pending_students ?? data.pending_students_count ?? 0),
    pending_desktop_imports: Number(counts.pullable_total ?? data.pending_desktop_imports ?? 0),
    last_sync_at: sc.online_synced_at ?? data.last_sync_at ?? null,
    sync_events: rawChanges.map((ev: any) => ({
      id: ev?.local_id ?? ev?.id,
      label: String(
        ev?.label ??
          `${ev?.name || 'Exam'}${ev?.exam_class ? ` (${ev.exam_class})` : ''}${
            ev?.online_questions_count ? ` · +${ev.online_questions_count} Qs` : ''
          }`
      ),
      created_at: ev?.created_at ?? ev?.updated_at ?? undefined,
      imported: Boolean(ev?.imported),
    })),
    backups: rawBackups.map((b: any) => {
      const bytes = Number(b?.compressed_bytes ?? b?.raw_size_bytes ?? 0);
      const sizeLabel =
        b?.size_label ??
        (bytes > 0 ? `${(bytes / (1024 * 1024)).toFixed(2)} MB` : undefined);
      return {
        id: b?.id ?? b?.filename ?? String(Math.random()),
        label: String(b?.label || b?.filename || 'Backup snapshot'),
        created_at: String(b?.created_at ?? ''),
        size_label: sizeLabel,
      };
    }),
  };
}

export async function updatePortalControl(payload: {
  portal_enabled?: boolean;
  allow_student_login?: boolean;
  allow_teacher_login?: boolean;
  school_notice?: string;
  action?: 'create_backup' | 'mark_imported';
}): Promise<{ ok: boolean; control?: PortalControlState; message?: string }> {
  const body: Record<string, unknown> = {};
  if (payload.portal_enabled !== undefined) body.online_portal_enabled = payload.portal_enabled;
  if (payload.allow_student_login !== undefined) body.online_students_enabled = payload.allow_student_login;
  if (payload.allow_teacher_login !== undefined) body.online_teachers_enabled = payload.allow_teacher_login;
  if (payload.school_notice !== undefined) body.online_portal_notice = payload.school_notice;
  if (payload.action) body.action = payload.action;

  return apiRequest('/api/v1/portal/control', {
    method: 'PATCH',
    body,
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
  const allStudentsRaw = Array.isArray(data?.students) ? data.students : [];
  const allStudents: RosterMember[] = allStudentsRaw.map((s: any) => normalizeRosterMember(s, 'student'));
  const explicitPending = Array.isArray(data?.pending)
    ? data.pending.map((s: any) => normalizeRosterMember(s, 'student'))
    : null;
  const pending = explicitPending ?? allStudents.filter((s) => s.status === 'pending');
  const approvedStudents = explicitPending
    ? allStudents
    : allStudents.filter((s) => s.status !== 'pending');
  const teachers: RosterMember[] = Array.isArray(data?.teachers)
    ? data.teachers.map((t: any) => normalizeRosterMember(t, 'teacher'))
    : [];
  const admins: RosterMember[] = Array.isArray(data?.admins)
    ? data.admins.map((a: any) => normalizeRosterMember(a, 'admin'))
    : [];

  return {
    students: approvedStudents,
    teachers,
    admins,
    pending,
    classes: Array.isArray(data?.classes) ? data.classes.map(String) : [],
  };
}

export async function createRosterMember(payload: Record<string, unknown>): Promise<any> {
  const kind = String(payload.kind ?? payload.role ?? 'student').toLowerCase();
  const body: Record<string, unknown> = {
    kind,
    full_name: payload.full_name,
    username: payload.username,
    password: payload.password,
    email: payload.email,
  };
  if (kind === 'student') {
    body.student_class = payload.student_class ?? payload.class_name ?? '';
    body.specialisation = payload.specialisation ?? 'General';
  } else if (kind === 'teacher') {
    if (Array.isArray(payload.classes)) body.classes = payload.classes;
    else if (payload.class_name) body.classes = [String(payload.class_name)];
    if (payload.class_teacher_of !== undefined) body.class_teacher_of = payload.class_teacher_of;
  }
  return apiRequest('/api/v1/portal/roster', {
    method: 'POST',
    body,
  });
}

export async function updateRosterMember(payload: Record<string, unknown>): Promise<any> {
  const action = String(payload.action ?? '').toLowerCase();

  // Progression uses POST /api/v1/portal/roster { action: 'promote_students', updates: [...] }
  if (action === 'progression' || action === 'promote_students') {
    const studentIds = Array.isArray(payload.student_ids)
      ? payload.student_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0)
      : [];
    const mode = String(payload.mode ?? 'promote').toLowerCase();
    const targetClass = String(payload.target_class ?? '');
    const updates = Array.isArray(payload.updates)
      ? payload.updates
      : studentIds.map((student_local_id) => ({
          student_local_id,
          new_class: mode === 'graduate' ? 'Graduated' : targetClass,
          action: mode,
        }));
    return apiRequest('/api/v1/portal/roster', {
      method: 'POST',
      body: {
        action: 'promote_students',
        updates,
      },
    });
  }

  if (action === 'approve_student') {
    const localId = Number(payload.local_id ?? payload.student_id ?? payload.id ?? 0);
    return apiRequest('/api/v1/portal/roster', {
      method: 'PATCH',
      body: { kind: 'student', local_id: localId, status: 'approved' },
    });
  }

  if (action === 'reject_student') {
    const localId = Number(payload.local_id ?? payload.student_id ?? payload.id ?? 0);
    return apiRequest('/api/v1/portal/roster', {
      method: 'DELETE',
      query: { kind: 'student', local_id: localId },
    });
  }

  if (action === 'reset_password') {
    const kind = String(payload.kind ?? payload.role ?? 'student').toLowerCase();
    const localId = Number(payload.local_id ?? payload.id ?? 0);
    return apiRequest('/api/v1/portal/roster', {
      method: 'PATCH',
      body: {
        kind,
        local_id: localId,
        password: payload.password,
      },
    });
  }

  // Generic direct edit
  const kind = String(payload.kind ?? payload.role ?? 'student').toLowerCase();
  const localId = Number(payload.local_id ?? payload.id ?? 0);
  return apiRequest('/api/v1/portal/roster', {
    method: 'PATCH',
    body: {
      ...payload,
      kind,
      local_id: localId,
      student_class: payload.student_class ?? payload.class_name,
    },
  });
}

export async function deleteRosterMember(params: { id: number; role: string }): Promise<any> {
  return apiRequest('/api/v1/portal/roster', {
    method: 'DELETE',
    query: {
      kind: params.role.toLowerCase(),
      local_id: params.id,
    },
  });
}

export async function fetchTeacherStudents(className?: string): Promise<{
  students: RosterMember[];
  classes: string[];
  registration_mode: 'disabled' | 'approval' | 'direct';
}> {
  const [meta, roster] = await Promise.all([
    apiRequest<any>('/api/v1/portal/teacher/students', { method: 'GET' }).catch(() => ({})),
    fetchRoster({ role: 'student', class_name: className }).catch(() => ({
      students: [] as RosterMember[],
      teachers: [],
      admins: [],
      pending: [],
      classes: [] as string[],
    })),
  ]);

  const recentRaw = Array.isArray(meta?.recent_students) ? meta.recent_students : [];
  const mergedMap = new Map<number, RosterMember>();
  for (const s of [...roster.students, ...roster.pending]) {
    mergedMap.set(s.id, s);
  }
  for (const r of recentRaw) {
    const norm = normalizeRosterMember(r, 'student');
    if (!mergedMap.has(norm.id)) mergedMap.set(norm.id, norm);
  }
  let students = Array.from(mergedMap.values());
  if (className) {
    students = students.filter((s) => s.class_name === className);
  }

  const classes =
    Array.isArray(meta?.allowed_classes) && meta.allowed_classes.length
      ? meta.allowed_classes.map(String)
      : roster.classes;

  return {
    students,
    classes,
    registration_mode: normalizeTeacherRegMode(meta?.mode ?? meta?.registration_mode),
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
    body: {
      full_name: payload.full_name.trim(),
      username: payload.username.trim(),
      student_class: payload.class_name,
      specialisation: payload.specialisation ?? 'General',
      password: payload.password,
    },
  });
}

export async function fetchCommonEntrance(query?: {
  exam_id?: number;
  view?: string;
}): Promise<{
  exams: CommonEntranceExam[];
  questions: ExamQuestion[];
  applicants: CommonEntranceApplicant[];
  delegates: Array<{ id: number | string; teacher_id: number; teacher_name: string; exam_id: number; access_level: string }>;
  settings: Record<string, unknown>;
  analytics?: Record<string, unknown>;
}> {
  const data = await apiRequest<any>('/api/v1/portal/common-entrance', {
    method: 'GET',
    query: query?.exam_id ? { exam_local_id: query.exam_id } : undefined,
  });

  const exams: CommonEntranceExam[] = Array.isArray(data?.exams)
    ? data.exams.map((ex: any) => ({
        id: Number(ex?.local_id ?? ex?.id ?? 0),
        title: String(ex?.title ?? ex?.name ?? 'Common Entrance'),
        target_class: String(ex?.target_class ?? 'JSS 1'),
        duration_minutes: Number(ex?.duration_minutes ?? ex?.duration ?? 60),
        question_count: Number(ex?.question_count ?? 0),
        applicant_count: Number(ex?.attempt_count ?? ex?.applicant_count ?? 0),
        is_active: ex?.is_active !== undefined ? Boolean(ex.is_active) : Boolean(ex?.active),
        cutoff_score: Number(ex?.cutoff_score ?? ex?.passing_score ?? 50),
        results_released: Boolean(ex?.results_released),
      }))
    : [];

  const questions: ExamQuestion[] = Array.isArray(data?.questions)
    ? data.questions.map(normalizeStaffQuestion)
    : [];

  // Prefer attempts (which carry UUID id, scores, percentages, and admission decision status); fall back to candidates
  const rawAttempts = Array.isArray(data?.attempts) ? data.attempts : [];
  const rawCandidates = Array.isArray(data?.candidates) ? data.candidates : [];
  const rawApplicants = Array.isArray(data?.applicants)
    ? data.applicants
    : rawAttempts.length > 0
    ? rawAttempts
    : rawCandidates;

  const mapCeStatus = (raw: unknown): CommonEntranceApplicant['status'] => {
    const s = String(raw || 'pending').toLowerCase();
    if (s === 'approved' || s === 'admitted') return 'admitted';
    if (s === 'rejected' || s === 'declined') return 'declined';
    if (s === 'waitlisted') return 'waitlisted';
    if (s === 'converted') return 'converted';
    return 'pending';
  };

  const applicants: CommonEntranceApplicant[] = rawApplicants.map((a: any, idx: number) => ({
    id: a?.id ? String(a.id) : Number(a?.local_id ?? idx + 1),
    application_number: String(a?.application_number ?? a?.username ?? `CE-${a?.local_id ?? idx + 1}`),
    full_name: String(a?.full_name ?? a?.username ?? 'Applicant'),
    target_class: a?.target_class ?? undefined,
    guardian_phone: a?.guardian_phone ?? a?.phone ?? undefined,
    status: mapCeStatus(a?.status),
    score: a?.score != null ? Number(a.score) : null,
    percentage: a?.percentage != null ? Number(a.percentage) : null,
    rank: idx + 1,
    exam_id: a?.exam_local_id != null ? Number(a.exam_local_id) : a?.exam_id != null ? Number(a.exam_id) : undefined,
  }));

  const rawDelegates = Array.isArray(data?.ce_permissions)
    ? data.ce_permissions
    : Array.isArray(data?.delegates)
    ? data.delegates
    : [];
  const delegates = rawDelegates.map((d: any, idx: number) => ({
    id: d?.sync_uid ?? d?.id ?? idx,
    teacher_id: Number(d?.teacher_local_id ?? d?.teacher_id ?? 0),
    teacher_name: String(d?.teacher_name ?? d?.teacher_username ?? 'Teacher'),
    exam_id: Number(d?.ce_exam_local_id ?? d?.exam_id ?? 0),
    access_level: String(d?.permission_level ?? d?.access_level ?? 'questions_only'),
  }));

  return {
    exams,
    questions,
    applicants,
    delegates,
    settings: data?.settings ?? {},
    analytics: data?.analytics,
  };
}

export async function mutateCommonEntrance(payload: Record<string, unknown>): Promise<any> {
  const action = String(payload.action ?? '').trim();
  let body: Record<string, unknown> = { ...payload };

  if (action === 'create_exam') {
    body = {
      action: 'create_exam',
      name: payload.name ?? payload.title,
      target_class: payload.target_class ?? 'JSS 1',
      duration: Number(payload.duration ?? payload.duration_minutes ?? 60),
      passing_score: Number(payload.passing_score ?? payload.cutoff_score ?? 50),
      active: payload.active ?? true,
    };
  } else if (action === 'toggle_exam') {
    body = {
      action: 'toggle_exam',
      exam_local_id: Number(payload.exam_local_id ?? payload.exam_id ?? 0),
      active: Boolean(payload.active ?? payload.is_active),
    };
  } else if (action === 'add_question' || action === 'add_questions') {
    const rawImg = payload.image_url ?? payload.image_data;
    const image_data = typeof rawImg === 'string' && rawImg.startsWith('data:image/') ? rawImg : undefined;
    body = {
      action: 'add_questions',
      exam_local_id: Number(payload.exam_local_id ?? payload.exam_id ?? 0),
      question: String(payload.question ?? payload.question_text ?? '').trim(),
      option1: String(payload.option1 ?? payload.option_a ?? '').trim(),
      option2: String(payload.option2 ?? payload.option_b ?? '').trim(),
      option3: String(payload.option3 ?? payload.option_c ?? '').trim(),
      option4: String(payload.option4 ?? payload.option_d ?? '').trim(),
      answer: String(payload.answer ?? payload.correct_option ?? 'A').trim(),
      explanation: payload.explanation ?? '',
      ...(image_data ? { image_data } : {}),
    };
  } else if (action === 'delete_question') {
    body = {
      action: 'delete_question',
      question_local_id: Number(payload.question_local_id ?? payload.question_id ?? 0),
    };
  } else if (action === 'set_decision' || action === 'convert_applicant') {
    const decision = String(payload.decision ?? (action === 'convert_applicant' ? 'admitted' : '')).toLowerCase();
    const isApprove = decision === 'admitted' || decision === 'approved' || decision === 'converted' || action === 'convert_applicant';
    const attemptId = String(payload.attempt_id ?? payload.applicant_id ?? '').trim();
    body = {
      action: isApprove ? 'approve_candidates' : 'reject_candidates',
      attempt_ids: attemptId ? [attemptId] : [],
      admin_notes: decision === 'waitlisted' ? 'Waitlisted via mobile' : undefined,
    };
  }

  return apiRequest('/api/v1/portal/common-entrance', {
    method: 'POST',
    body,
  });
}

export async function fetchSchoolSettings(): Promise<Record<string, any>> {
  const data = await apiRequest<any>('/api/v1/portal/settings', { method: 'GET' });
  const s = data?.settings ?? data ?? {};
  return {
    ...data,
    settings: {
      ...s,
      teachers_can_release_results:
        s.teachers_can_release_results !== undefined
          ? Boolean(s.teachers_can_release_results)
          : s.allow_teacher_release !== false,
      teacher_student_registration_mode: normalizeTeacherRegMode(s.teacher_student_registration_mode),
    },
  };
}

export async function updateSchoolSettings(payload: Record<string, unknown>): Promise<any> {
  const rawMode = String(payload.teacher_student_registration_mode ?? '').trim().toLowerCase();
  const backendMode =
    rawMode === 'approval'
      ? 'pending_approval'
      : rawMode === 'direct'
      ? 'direct_approve'
      : rawMode || undefined;

  return apiRequest('/api/v1/portal/settings', {
    method: 'POST',
    body: {
      action: payload.action ?? 'update_general',
      ...payload,
      ...(backendMode ? { teacher_student_registration_mode: backendMode } : {}),
      ...(payload.teachers_can_release_results !== undefined
        ? { allow_teacher_release: Boolean(payload.teachers_can_release_results) }
        : {}),
    },
  });
}

export async function fetchSubjects(): Promise<{ subjects: Array<{ id: number; name: string; code?: string; question_count?: number }> }> {
  const data = await apiRequest<any>('/api/v1/portal/subjects', { method: 'GET' });
  const rawList = Array.isArray(data?.subjects) ? data.subjects : [];
  return {
    subjects: rawList.map((s: any) => ({
      id: Number(s?.local_id ?? s?.id ?? 0),
      name: String(s?.name ?? ''),
      code: s?.code ?? undefined,
      question_count: s?.question_count != null ? Number(s.question_count) : s?.exam_count != null ? Number(s.exam_count) : undefined,
    })),
  };
}

export async function mutateSubject(
  method: 'POST' | 'PATCH' | 'DELETE',
  payload: Record<string, unknown>
): Promise<any> {
  const mapped: Record<string, unknown> = { ...payload };
  if (mapped.id !== undefined && mapped.local_id === undefined) {
    mapped.local_id = Number(mapped.id);
    delete mapped.id;
  }
  return apiRequest('/api/v1/portal/subjects', {
    method,
    body: method === 'DELETE' ? undefined : mapped,
    query: method === 'DELETE' ? (mapped as Record<string, string | number>) : undefined,
  });
}

export async function fetchLogs(type: 'audit' | 'warnings' = 'audit'): Promise<{
  audit_logs: Array<{ id: number | string; action: string; actor_name: string; details?: string; created_at: string }>;
  warning_logs: Array<{ id: number | string; student_name: string; exam_title: string; event_type: string; created_at: string }>;
}> {
  const data = await apiRequest<any>('/api/v1/portal/logs', {
    method: 'GET',
    query: { type },
  });
  const rawAudit = Array.isArray(data?.audit_logs)
    ? data.audit_logs
    : Array.isArray(data?.logs)
    ? data.logs
    : [];
  const rawWarnings = Array.isArray(data?.warning_logs)
    ? data.warning_logs
    : Array.isArray(data?.events)
    ? data.events
    : Array.isArray(data?.warnings)
    ? data.warnings
    : [];

  return {
    audit_logs: rawAudit.map((l: any, idx: number) => ({
      id: l?.id ?? idx,
      action: String(l?.action ?? ''),
      actor_name: String(l?.actor_name ?? l?.actor_username ?? l?.actor_role ?? 'System'),
      details: l?.details ?? undefined,
      created_at: String(l?.created_at ?? ''),
    })),
    warning_logs: rawWarnings.map((w: any, idx: number) => ({
      id: w?.id ?? idx,
      student_name: String(w?.student_name ?? 'Student'),
      exam_title: String(w?.exam_title ?? w?.exam_name ?? 'Exam'),
      event_type: String(w?.event_type ?? w?.warning_type ?? 'Warning'),
      created_at: String(w?.created_at ?? ''),
    })),
  };
}

export async function clearLogs(type: 'audit' | 'warnings'): Promise<{ ok: boolean }> {
  return apiRequest('/api/v1/portal/logs', {
    method: 'DELETE',
    query: type === 'warnings' ? { type, scope: 'all' } : { type },
  });
}

export async function fetchUsageInsights(): Promise<{
  adoption_score: number;
  most_used: Array<{ feature: string; count: number }>;
  unused_features: string[];
  summary?: string;
}> {
  const data = await apiRequest<any>('/api/v1/portal/usage-insights', { method: 'GET' });
  const report = data?.report ?? data ?? {};
  const rawTop = Array.isArray(report?.top_features)
    ? report.top_features
    : Array.isArray(report?.most_used)
    ? report.most_used
    : [];
  const rawUnused = Array.isArray(report?.unused_features) ? report.unused_features : [];

  return {
    adoption_score: Number(report?.adoption_pct ?? report?.adoption_score ?? 0),
    most_used: rawTop.map((f: any) => ({
      feature: String(f?.label ?? f?.feature ?? f?.key ?? 'Feature'),
      count: Number(f?.hits ?? f?.count ?? 0),
    })),
    unused_features: rawUnused
      .map((u: any) => (typeof u === 'string' ? u : String(u?.label ?? u?.feature ?? '')))
      .filter(Boolean),
    summary: report?.summary,
  };
}

export async function fetchSyncDelta(): Promise<any> {
  return apiRequest('/api/v1/portal/sync/delta', { method: 'GET' });
}
