import { apiRequest, ApiError } from './client';
import { normalizeTeacherRegMode } from './auth';
import { normalizePassageGroup, normalizeSection, normalizeStaffQuestion } from './exams';
import {
  CommonEntranceApplicant,
  CommonEntranceExam,
  ExamPassageGroup,
  ExamQuestion,
  ExamSection,
  PortalControlState,
  RosterMember,
  RosterStudentAttempt,
  UserRole,
} from './types';

function normalizeRosterMember(raw: any, defaultRole: UserRole): RosterMember {
  const roleRaw = String(raw?.role ?? defaultRole).toLowerCase();
  const role: UserRole = roleRaw === 'admin' ? 'admin' : roleRaw === 'teacher' ? 'teacher' : 'student';
  const rawStatus = String(raw?.status ?? 'approved').toLowerCase();
  const status: RosterMember['status'] =
    rawStatus === 'pending' ? 'pending' : rawStatus === 'suspended' ? 'suspended' : 'active';
  const assignedClasses = Array.isArray(raw?.assigned_classes)
    ? raw.assigned_classes.map(String).filter(Boolean)
    : Array.isArray(raw?.classes_json)
    ? raw.classes_json.map(String).filter(Boolean)
    : raw?.primary_class
    ? [String(raw.primary_class)]
    : undefined;

  const specialisations = Array.isArray(raw?.specialisations)
    ? raw.specialisations.map(String).filter(Boolean)
    : Array.isArray(raw?.specialisations_json)
    ? raw.specialisations_json.map(String).filter(Boolean)
    : undefined;

  const rawSpecByClass = raw?.specialisations_by_class ?? raw?.specialisations_by_class_json;
  const specialisationsByClass =
    rawSpecByClass && typeof rawSpecByClass === 'object' && !Array.isArray(rawSpecByClass)
      ? (rawSpecByClass as Record<string, string[]>)
      : undefined;

  const rawPhoto = raw?.photo_url ?? raw?.photo ?? null;
  const photoUrl =
    typeof rawPhoto === 'string' && rawPhoto.trim() && rawPhoto.trim().toLowerCase() !== 'default.png'
      ? rawPhoto.trim()
      : null;

  const attempts: RosterStudentAttempt[] | undefined = Array.isArray(raw?.attempts)
    ? raw.attempts.map((a: any) => ({
        attempt_id: String(a?.attempt_id ?? a?.id ?? ''),
        exam_id: Number(a?.exam_local_id ?? a?.exam_id ?? 0),
        exam_title: String(a?.exam_title ?? a?.exam_name ?? 'Exam'),
        score: Number(a?.score ?? 0),
        total_questions: Number(a?.total_questions ?? a?.total ?? 0),
        percentage: Number(a?.percentage ?? 0),
        released: Boolean(a?.released ?? a?.results_released),
        submitted_at: a?.submitted_at ?? a?.completed_at ?? undefined,
      }))
    : undefined;

  return {
    id: Number(raw?.local_id ?? raw?.id ?? 0),
    full_name: String(raw?.full_name || raw?.username || 'User').trim(),
    username: String(raw?.username || '').trim(),
    role,
    class_name: raw?.class_name ?? raw?.student_class ?? null,
    primary_class: raw?.primary_class ?? assignedClasses?.[0] ?? null,
    specialisation: raw?.specialisation ?? null,
    specialisations,
    specialisations_by_class: specialisationsByClass,
    assigned_classes: assignedClasses,
    assigned_subjects: Array.isArray(raw?.assigned_subjects) ? raw.assigned_subjects.map(String) : undefined,
    form_class: raw?.form_class ?? raw?.class_teacher_of ?? null,
    status,
    email: raw?.email ?? null,
    photo_url: photoUrl,
    is_super_admin: Boolean(raw?.is_super_admin ?? raw?.isSuperAdmin),
    exam_count:
      raw?.exam_count != null
        ? Number(raw.exam_count)
        : raw?.exams_authored != null
        ? Number(raw.exams_authored)
        : undefined,
    attempts_count:
      raw?.attempts_count != null
        ? Number(raw.attempts_count)
        : raw?.exams_taken != null
        ? Number(raw.exams_taken)
        : attempts?.length,
    average_score:
      raw?.average_score != null
        ? Number(raw.average_score)
        : raw?.avg_score != null
        ? Number(raw.avg_score)
        : null,
    attempts,
    created_at: raw?.created_at ?? raw?.updated_at ?? undefined,
  };
}

// A missing queue counter means "unknown", not "no work left".
function queueCount(raw: unknown): number | undefined {
  const n = typeof raw === 'string' && /^\d+$/.test(raw.trim()) ? Number(raw) : raw;
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : undefined;
}

export async function fetchPortalControl(): Promise<PortalControlState> {
  const data = await apiRequest<any>('/api/v1/portal/control', { method: 'GET' });
  const sc = data?.school ?? data ?? {};
  const master = sc.online_portal_enabled ?? data?.portal_enabled;
  const teachers = sc.online_teachers_enabled ?? data?.allow_teacher_login;
  const students = sc.online_students_enabled ?? data?.allow_student_login;
  if (data?.ok === false || [master, teachers, students].some((value) => typeof value !== 'boolean')) {
    throw new Error('Unable to confirm portal access. Refresh and try again.');
  }
  const counts = data.counts ?? {};
  // Mirror Desktop's Cloud panel via the summary endpoint. Never download the
  // full school delta, or acknowledge a desktop import from a mobile device.
  const desktopChanges = {
    submissions: queueCount(counts.unsynced_submissions),
    exams: queueCount(counts.online_created_exams),
    questions: queueCount(counts.online_created_questions),
    teachers: queueCount(counts.online_created_teachers),
    students: queueCount(counts.online_created_students),
  };
  const breakdown = Object.values(desktopChanges);
  const pending = queueCount(counts.pullable_total ?? data.pending_desktop_imports)
    ?? (breakdown.every((n): n is number => n !== undefined)
      ? queueCount(breakdown.reduce((sum, n) => sum + n, 0))
      : undefined);
  const rawChanges = Array.isArray(data?.recent_changes)
    ? data.recent_changes
    : Array.isArray(data?.sync_events)
    ? data.sync_events
    : [];
  const rawBackups = Array.isArray(data?.backups) ? data.backups : [];

  return {
    portal_enabled: master,
    allow_student_login: students,
    allow_teacher_login: teachers,
    school_notice: String(sc.online_portal_notice ?? data.school_notice ?? ''),
    active_exams_count: Number(counts.active_exams ?? data.active_exams_count ?? 0),
    live_sittings_count: Number(counts.live_sittings_count ?? counts.live_sittings ?? data.live_sittings_count ?? 0),
    pending_students_count: Number(counts.pending_students ?? data.pending_students_count ?? 0),
    pending_desktop_imports: pending,
    desktop_changes: desktopChanges,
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
      imported: typeof ev?.imported === 'boolean' ? ev.imported : undefined,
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
}): Promise<{ ok: boolean; control?: PortalControlState; message?: string }> {
  const body: Record<string, unknown> = {};
  if (payload.portal_enabled !== undefined) body.online_portal_enabled = payload.portal_enabled;
  if (payload.allow_student_login !== undefined) body.online_students_enabled = payload.allow_student_login;
  if (payload.allow_teacher_login !== undefined) body.online_teachers_enabled = payload.allow_teacher_login;
  if (payload.school_notice !== undefined) body.online_portal_notice = payload.school_notice;

  if (Object.keys(body).length === 0) throw new Error('No access change specified.');
  const result = await apiRequest<{ ok: boolean; message?: string }>('/api/v1/portal/control', {
    method: 'PATCH',
    body,
  });
  if (result?.ok !== true) {
    throw new Error(result?.message || 'Unable to confirm the access change.');
  }
  return result;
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
  specialisations_by_class: Record<string, string[]>;
  current_admin_local_id?: number;
  current_admin_is_super?: boolean;
}> {
  const data = await apiRequest<any>('/api/v1/portal/roster', {
    method: 'GET',
    query,
  });
  if (data?.ok === false || !Array.isArray(data?.students)) {
    throw new ApiError('Incomplete school directory.', { status: 502, code: 'invalid_roster' });
  }
  const allStudentsRaw = data.students;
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
    specialisations_by_class:
      data?.specialisations_by_class && typeof data.specialisations_by_class === 'object'
        ? (data.specialisations_by_class as Record<string, string[]>)
        : {},
    current_admin_local_id:
      data?.current_admin_local_id != null ? Number(data.current_admin_local_id) : undefined,
    current_admin_is_super:
      data?.current_admin_is_super !== undefined ? Boolean(data.current_admin_is_super) : undefined,
  };
}

function buildTeacherAssignments(
  classes?: unknown,
  specByClass?: unknown
): Array<{ class_name: string; specialisation: string }> {
  const clsList = Array.isArray(classes)
    ? classes.map((c) => String(c || '').trim()).filter(Boolean)
    : [];
  const map =
    specByClass && typeof specByClass === 'object' && !Array.isArray(specByClass)
      ? (specByClass as Record<string, unknown>)
      : {};
  const allClasses = Array.from(new Set([...clsList, ...Object.keys(map).map((k) => k.trim()).filter(Boolean)]));
  const out: Array<{ class_name: string; specialisation: string }> = [];
  for (const cls of allClasses) {
    const rawTracks = map[cls];
    const tracks = Array.isArray(rawTracks)
      ? rawTracks.map((t) => String(t || '').trim()).filter(Boolean)
      : typeof rawTracks === 'string' && rawTracks.trim()
      ? [rawTracks.trim()]
      : [];
    for (const track of tracks.length ? tracks : ['General']) {
      out.push({ class_name: cls, specialisation: track });
    }
  }
  return out;
}

export async function createRosterMember(payload: Record<string, unknown>): Promise<any> {
  const kind = String(payload.kind ?? payload.role ?? 'student').toLowerCase();
  const body: Record<string, unknown> = {
    kind,
    full_name: payload.full_name,
    username: payload.username,
    password: payload.password,
    email: payload.email,
    ...(payload.photo ? { photo: payload.photo } : {}),
  };
  if (kind === 'student') {
    body.student_class = payload.student_class ?? payload.class_name ?? '';
    body.specialisation = payload.specialisation ?? 'General';
    if (payload.status) body.status = payload.status;
  } else if (kind === 'teacher') {
    const classes = Array.isArray(payload.classes)
      ? payload.classes
      : payload.class_name
      ? [String(payload.class_name)]
      : undefined;
    if (classes) body.classes = classes;
    if (payload.specialisations_by_class && typeof payload.specialisations_by_class === 'object') {
      body.specialisations_by_class = payload.specialisations_by_class;
    }
    const assignments = Array.isArray(payload.assignments)
      ? payload.assignments
      : buildTeacherAssignments(classes, payload.specialisations_by_class);
    if (assignments.length) body.assignments = assignments;
    if (Array.isArray(payload.specialisations)) {
      body.specialisations = payload.specialisations;
    }
    if (payload.class_teacher_of !== undefined) body.class_teacher_of = payload.class_teacher_of;
  }
  return apiRequest('/api/v1/portal/roster', {
    method: 'POST',
    body,
  });
}

export async function updateRosterMember(payload: Record<string, unknown>): Promise<any> {
  const action = String(payload.action ?? '').toLowerCase();

  if (action === 'progression' || action === 'promote_students' || action === 'progress_students') {
    const studentIds = Array.isArray(payload.student_ids)
      ? payload.student_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0)
      : [];
    const rawMode = String(payload.mode ?? 'promote').toLowerCase();
    const decision =
      rawMode === 'graduate' ? 'graduate' : rawMode === 'retain' || rawMode === 'repeat' ? 'retain' : 'promote';
    const targetClass = String(payload.target_class ?? '');
    const decisions = Array.isArray(payload.decisions)
      ? payload.decisions
      : studentIds.map((student_local_id) => ({
          student_local_id,
          decision,
          target_class: decision === 'graduate' ? 'Graduated' : targetClass,
        }));
    const updates = decisions.map((d: any) => ({
      student_local_id: Number(d.student_local_id),
      decision: d.decision || decision,
      target_class: d.target_class || targetClass,
      new_class: d.decision === 'graduate' ? 'Graduated' : d.target_class || targetClass,
      action: d.decision || decision,
    }));
    return apiRequest('/api/v1/portal/roster', {
      method: 'POST',
      body: {
        action: 'promote_students',
        decisions,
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

  const kind = String(payload.kind ?? payload.role ?? 'student').toLowerCase();
  const localId = Number(payload.local_id ?? payload.id ?? 0);
  const body: Record<string, unknown> = {
    ...payload,
    kind,
    local_id: localId,
  };
  if (kind === 'student' && (payload.student_class !== undefined || payload.class_name !== undefined)) {
    body.student_class = payload.student_class ?? payload.class_name;
  }
  if (kind === 'teacher' && (payload.classes !== undefined || payload.specialisations_by_class !== undefined)) {
    const assignments = Array.isArray(payload.assignments)
      ? payload.assignments
      : buildTeacherAssignments(payload.classes, payload.specialisations_by_class);
    if (assignments.length) body.assignments = assignments;
  }
  return apiRequest('/api/v1/portal/roster', {
    method: 'PATCH',
    body,
  });
}

export async function bulkApprovePending(studentIds: number[]): Promise<{ ok: boolean; count: number }> {
  const ids = studentIds.filter((n) => Number.isInteger(n) && n > 0);
  await Promise.all(
    ids.map((local_id) =>
      apiRequest('/api/v1/portal/roster', {
        method: 'PATCH',
        body: { kind: 'student', local_id, status: 'approved' },
      })
    )
  );
  return { ok: true, count: ids.length };
}

export async function bulkRejectPending(studentIds: number[]): Promise<{ ok: boolean; count: number }> {
  const ids = studentIds.filter((n) => Number.isInteger(n) && n > 0);
  await Promise.all(
    ids.map((local_id) =>
      apiRequest('/api/v1/portal/roster', {
        method: 'DELETE',
        query: { kind: 'student', local_id },
      })
    )
  );
  return { ok: true, count: ids.length };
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

export async function handoverTeacherExams(params: {
  anchor_exam_id?: number;
  from_teacher_local_id: number;
  to_teacher_local_id: number;
  keep_as_collaborator?: boolean;
}): Promise<{ ok: boolean; message?: string; updated?: number }> {
  return apiRequest('/api/v1/portal/exams/bulk', {
    method: 'PATCH',
    body: {
      action: 'handover_teacher_exams',
      from_teacher_local_id: params.from_teacher_local_id,
      to_teacher_local_id: params.to_teacher_local_id,
      mode: params.keep_as_collaborator ? 'co_teacher' : 'transfer',
      keep_as_collaborator: Boolean(params.keep_as_collaborator),
    },
  });
}

export async function fetchTeacherStudents(className?: string): Promise<{
  students: RosterMember[];
  classes: string[];
  specialisations_by_class: Record<string, string[]>;
  registration_mode: 'disabled' | 'approval' | 'direct';
}> {
  // Recent registrations alone are not a class roster. Both responses must
  // arrive so a failed refresh cannot overwrite complete, cached data with [].
  const [meta, roster] = await Promise.all([
    apiRequest<any>('/api/v1/portal/teacher/students', { method: 'GET' }),
    fetchRoster({ role: 'student', class_name: className }),
  ]);
  if (meta?.ok === false || (!Array.isArray(meta?.allowed_classes) && !Array.isArray(meta?.recent_students))) {
    throw new ApiError('Could not verify assigned classes.', { status: 502, code: 'invalid_teacher_roster' });
  }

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
    specialisations_by_class: roster.specialisations_by_class,
    registration_mode: normalizeTeacherRegMode(meta?.mode ?? meta?.registration_mode),
  };
}

export async function registerTeacherStudent(payload: {
  full_name: string;
  username: string;
  class_name: string;
  specialisation?: string;
  email?: string;
  password: string;
}): Promise<any> {
  return apiRequest('/api/v1/portal/teacher/students', {
    method: 'POST',
    body: {
      full_name: payload.full_name.trim(),
      username: payload.username.trim(),
      student_class: payload.class_name,
      specialisation: payload.specialisation ?? 'General',
      ...(payload.email ? { email: payload.email.trim() } : {}),
      password: payload.password,
    },
  });
}

export async function fetchCommonEntrance(query?: {
  exam_id?: number;
  view?: string;
}): Promise<{
  exams: CommonEntranceExam[];
  selected_exam_id: number;
  sections: ExamSection[];
  groups: ExamPassageGroup[];
  questions: ExamQuestion[];
  candidates: CommonEntranceApplicant[];
  applicants: CommonEntranceApplicant[];
  delegates: Array<{
    id: number | string;
    sync_uid?: string;
    teacher_id: number;
    teacher_name: string;
    exam_id: number;
    exam_name?: string;
    access_level: string;
  }>;
  teachers: Array<{ id: number; full_name: string; username: string; primary_class?: string }>;
  classes: string[];
  is_global_ce_admin: boolean;
  settings: Record<string, any>;
  analytics?: Record<string, unknown>;
}> {
  const data = await apiRequest<any>('/api/v1/portal/common-entrance', {
    method: 'GET',
    query: query?.exam_id ? { exam_local_id: query.exam_id } : undefined,
  });

  const sections: ExamSection[] = Array.isArray(data?.sections) ? data.sections.map(normalizeSection) : [];
  const groups: ExamPassageGroup[] = Array.isArray(data?.groups) ? data.groups.map(normalizePassageGroup) : [];

  const exams: CommonEntranceExam[] = Array.isArray(data?.exams)
    ? data.exams.map((ex: any) => ({
        id: Number(ex?.local_id ?? ex?.id ?? 0),
        title: String(ex?.title ?? ex?.name ?? 'Common Entrance'),
        description: ex?.description ? String(ex.description) : undefined,
        target_class: String(ex?.target_class ?? 'JSS 1'),
        duration_minutes: Number(ex?.duration_minutes ?? ex?.duration ?? 60),
        question_count: Number(ex?.question_count ?? 0),
        section_count: ex?.section_count != null ? Number(ex.section_count) : undefined,
        applicant_count: Number(ex?.attempt_count ?? ex?.applicant_count ?? 0),
        pending_review_count: ex?.pending_review_count != null ? Number(ex.pending_review_count) : undefined,
        is_active: ex?.is_active !== undefined ? Boolean(ex.is_active) : Boolean(ex?.active),
        cutoff_score: Number(ex?.cutoff_score ?? ex?.passing_score ?? 50),
        passing_score: Number(ex?.passing_score ?? ex?.cutoff_score ?? 50),
        results_released: Boolean(ex?.results_released),
        effective_permission: ex?.effective_permission ? String(ex.effective_permission) : undefined,
      }))
    : [];

  const questions: ExamQuestion[] = Array.isArray(data?.questions)
    ? data.questions.map(normalizeStaffQuestion)
    : [];

  const mapCeStatus = (raw: unknown): CommonEntranceApplicant['status'] => {
    const s = String(raw || 'pending').toLowerCase();
    if (s === 'approved' || s === 'admitted') return 'admitted';
    if (s === 'rejected' || s === 'declined') return 'declined';
    if (s === 'waitlisted') return 'waitlisted';
    if (s === 'converted') return 'converted';
    return 'pending';
  };

  const rawAttempts = Array.isArray(data?.attempts) ? data.attempts : [];
  const rawCandidates = Array.isArray(data?.candidates) ? data.candidates : [];

  const normalizeApplicant = (a: any, idx: number): CommonEntranceApplicant => ({
    id: a?.id ? String(a.id) : Number(a?.local_id ?? idx + 1),
    candidate_local_id: a?.student_local_id != null ? Number(a.student_local_id) : a?.local_id != null ? Number(a.local_id) : undefined,
    application_number: String(a?.application_number ?? a?.username ?? `CE-${a?.local_id ?? idx + 1}`),
    full_name: String(a?.full_name ?? a?.username ?? 'Applicant'),
    username: a?.username ? String(a.username) : undefined,
    email: a?.email ? String(a.email) : undefined,
    target_class: a?.target_class ?? undefined,
    guardian_phone: a?.guardian_phone ?? a?.phone ?? undefined,
    status: mapCeStatus(a?.status),
    score: a?.score != null ? Number(a.score) : null,
    total: a?.total != null ? Number(a.total) : null,
    percentage: a?.percentage != null ? Number(a.percentage) : null,
    rank: idx + 1,
    exam_id: a?.exam_local_id != null ? Number(a.exam_local_id) : a?.exam_id != null ? Number(a.exam_id) : undefined,
    exam_name: a?.exam_name ? String(a.exam_name) : undefined,
    is_paused: Boolean(a?.is_paused),
    remaining_time: a?.remaining_time != null ? Number(a.remaining_time) : null,
    warnings_count: Number(a?.warnings_count ?? 0),
    completed_at: a?.completed_at ?? null,
    admin_notes: a?.admin_notes ? String(a.admin_notes) : undefined,
  });

  const candidates = rawCandidates.map(normalizeApplicant);
  const rawApplicants = Array.isArray(data?.applicants)
    ? data.applicants
    : rawAttempts.length > 0
    ? rawAttempts
    : rawCandidates;
  const applicants: CommonEntranceApplicant[] = rawApplicants.map(normalizeApplicant);

  const rawDelegates = Array.isArray(data?.ce_permissions)
    ? data.ce_permissions
    : Array.isArray(data?.delegates)
    ? data.delegates
    : [];
  const delegates = rawDelegates.map((d: any, idx: number) => ({
    id: d?.sync_uid ?? d?.id ?? idx,
    sync_uid: d?.sync_uid ? String(d.sync_uid) : undefined,
    teacher_id: Number(d?.teacher_local_id ?? d?.teacher_id ?? 0),
    teacher_name: String(d?.teacher_name ?? d?.teacher_username ?? 'Teacher'),
    exam_id: d?.ce_exam_local_id != null ? Number(d.ce_exam_local_id) : 0,
    exam_name: d?.exam_name ? String(d.exam_name) : undefined,
    access_level: String(d?.permission_level ?? d?.access_level ?? 'questions_only'),
  }));

  const teachers = Array.isArray(data?.teachers)
    ? data.teachers.map((t: any) => ({
        id: Number(t?.local_id ?? t?.id ?? 0),
        full_name: String(t?.full_name ?? t?.username ?? 'Teacher'),
        username: String(t?.username ?? ''),
        primary_class: t?.primary_class ? String(t.primary_class) : undefined,
      }))
    : [];

  return {
    exams,
    selected_exam_id: Number(data?.selected_exam_id ?? exams[0]?.id ?? 0),
    sections,
    groups,
    questions,
    candidates,
    applicants,
    delegates,
    teachers,
    classes: Array.isArray(data?.classes) ? data.classes.map(String) : [],
    is_global_ce_admin: Boolean(data?.is_global_ce_admin),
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
      description: payload.description ?? '',
      target_class: payload.target_class ?? 'JSS 1',
      duration: Number(payload.duration ?? payload.duration_minutes ?? 60),
      passing_score: Number(payload.passing_score ?? payload.cutoff_score ?? 50),
      total_questions_to_show: payload.total_questions_to_show ?? 100,
      calculator_type: payload.calculator_type ?? 'none',
      active: payload.active ?? true,
    };
  } else if (action === 'toggle_exam') {
    body = {
      action: 'toggle_exam',
      exam_local_id: Number(payload.exam_local_id ?? payload.exam_id ?? 0),
      active: Boolean(payload.active ?? payload.is_active),
    };
  } else if (action === 'add_question' || action === 'add_questions') {
    if (Array.isArray(payload.questions)) {
      body = {
        action: 'add_questions',
        exam_local_id: Number(payload.exam_local_id ?? payload.exam_id ?? 0),
        section_local_id: payload.section_local_id ? Number(payload.section_local_id) : undefined,
        group_local_id: payload.group_local_id ? Number(payload.group_local_id) : undefined,
        questions: payload.questions,
      };
    } else {
      const rawImg = payload.image_url ?? payload.image_data;
      const image_data = typeof rawImg === 'string' && rawImg.startsWith('data:image/') ? rawImg : undefined;
      body = {
        action: 'add_questions',
        exam_local_id: Number(payload.exam_local_id ?? payload.exam_id ?? 0),
        section_local_id: payload.section_local_id ?? payload.section_id ?? undefined,
        group_local_id: payload.group_local_id ?? payload.group_id ?? undefined,
        question: String(payload.question ?? payload.question_text ?? '').trim(),
        option1: String(payload.option1 ?? payload.option_a ?? '').trim(),
        option2: String(payload.option2 ?? payload.option_b ?? '').trim(),
        option3: String(payload.option3 ?? payload.option_c ?? '').trim(),
        option4: String(payload.option4 ?? payload.option_d ?? '').trim(),
        answer: String(payload.answer ?? payload.correct_option ?? 'A').trim(),
        explanation: payload.explanation ?? '',
        difficulty: payload.difficulty ?? 'medium',
        mandatory: Boolean(payload.mandatory),
        ...(image_data ? { image_data } : {}),
      };
    }
  } else if (action === 'edit_question') {
    const hasExplicitRemove =
      Boolean(payload.remove_image) ||
      ('image_url' in payload && (payload.image_url === null || payload.image_url === '')) ||
      ('image_data' in payload && (payload.image_data === null || payload.image_data === ''));
    const rawImg = payload.image_url ?? payload.image_data;
    const image_data = typeof rawImg === 'string' && rawImg.startsWith('data:image/') ? rawImg : undefined;
    body = {
      action: 'edit_question',
      question_local_id: Number(payload.question_local_id ?? payload.question_id ?? payload.id ?? 0),
      question: payload.question ?? payload.question_text,
      option1: payload.option1 ?? payload.option_a,
      option2: payload.option2 ?? payload.option_b,
      option3: payload.option3 ?? payload.option_c,
      option4: payload.option4 ?? payload.option_d,
      answer: payload.answer ?? payload.correct_option,
      explanation: payload.explanation,
      difficulty: payload.difficulty,
      section_local_id: payload.section_local_id ?? payload.section_id,
      group_local_id: payload.group_local_id ?? payload.group_id,
      mandatory: payload.mandatory,
      ...(image_data !== undefined ? { image_data } : {}),
      ...(hasExplicitRemove && image_data === undefined ? { remove_image: true } : {}),
    };
  } else if (action === 'delete_question') {
    body = {
      action: 'delete_question',
      question_local_id: Number(payload.question_local_id ?? payload.question_id ?? 0),
    };
  } else if (action === 'set_decision' || action === 'convert_applicant') {
    const decision = String(payload.decision ?? (action === 'convert_applicant' ? 'admitted' : '')).toLowerCase();
    const isApprove =
      decision === 'admitted' || decision === 'approved' || decision === 'converted' || action === 'convert_applicant';
    const attemptId = String(payload.attempt_id ?? payload.applicant_id ?? '').trim();
    body = {
      action: isApprove ? 'approve_candidates' : 'reject_candidates',
      attempt_ids: attemptId ? [attemptId] : Array.isArray(payload.attempt_ids) ? payload.attempt_ids : [],
      target_class: payload.target_class,
      admin_notes: payload.admin_notes ?? (decision === 'waitlisted' ? 'Waitlisted via mobile' : undefined),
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
      allow_student_self_registration: s.allow_student_self_registration !== false,
      teachers_can_release_results:
        s.teachers_can_release_results !== undefined
          ? Boolean(s.teachers_can_release_results)
          : s.allow_teacher_release !== false,
      allow_student_review: s.allow_student_review !== false,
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

export async function fetchSubjects(): Promise<{
  subjects: Array<{ id: number; name: string; code?: string; archived?: boolean; question_count?: number }>;
}> {
  const data = await apiRequest<any>('/api/v1/portal/subjects', { method: 'GET' });
  const rawList = Array.isArray(data?.subjects) ? data.subjects : [];
  return {
    subjects: rawList.map((s: any) => ({
      id: Number(s?.local_id ?? s?.id ?? 0),
      name: String(s?.name ?? ''),
      code: s?.code ?? undefined,
      archived: Boolean(s?.archived ?? s?.is_archived),
      question_count:
        s?.question_count != null
          ? Number(s.question_count)
          : s?.exam_count != null
          ? Number(s.exam_count)
          : undefined,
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
  audit_logs: Array<{
    id: number | string;
    action: string;
    actor_name: string;
    actor_role?: string;
    details?: string;
    created_at: string;
  }>;
  warning_logs: Array<{
    id: number | string;
    student_name: string;
    exam_title: string;
    event_type: string;
    created_at: string;
  }>;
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
      actor_role: l?.actor_role ? String(l.actor_role) : undefined,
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

export async function fetchUsageInsights(days?: number): Promise<{
  adoption_score: number;
  most_used: Array<{ feature: string; count: number }>;
  unused_features: string[];
  summary?: string;
}> {
  const data = await apiRequest<any>('/api/v1/portal/usage-insights', {
    method: 'GET',
    query: days ? { window: String(days) } : undefined,
  });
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
