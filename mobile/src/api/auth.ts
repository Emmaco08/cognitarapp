import { ApiError, apiRequest, getStoredToken, setStoredToken } from './client';
import { AuthSessionResponse, CeGrant, PortalUser, SchoolSummary, UserRole } from './types';

export function isValidRole(value: unknown): value is UserRole {
  return value === 'student' || value === 'teacher' || value === 'admin';
}

export function normalizeTeacherRegMode(raw: unknown): 'disabled' | 'approval' | 'direct' {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'disabled') return 'disabled';
  if (s === 'direct' || s === 'direct_approve') return 'direct';
  if (s === 'approval' || s === 'pending_approval') return 'approval';
  return 'disabled';
}

export function normalizeCeGrant(raw: any): CeGrant {
  const perm = String(raw?.permission_level ?? raw?.access_level ?? 'viewer').toLowerCase();
  let access_level: CeGrant['access_level'] = 'viewer';
  if (perm === 'full_access' || perm === 'exam_manager' || perm === 'manager') {
    access_level = 'manager';
  } else if (perm === 'questions_only' || perm === 'editor') {
    access_level = 'editor';
  } else if (perm === 'proctor') {
    access_level = 'proctor';
  }
  const canManageQuestions =
    raw?.can_manage_questions !== undefined
      ? Boolean(raw.can_manage_questions)
      : access_level === 'editor' || access_level === 'manager';
  const canManageApplicants =
    raw?.can_manage_applicants !== undefined
      ? Boolean(raw.can_manage_applicants)
      : access_level === 'manager';
  return {
    exam_id: Number(raw?.ce_exam_local_id ?? raw?.exam_id ?? 0),
    exam_title: raw?.exam_title ?? raw?.exam_name ?? undefined,
    access_level,
    can_view_results: raw?.can_view_results !== undefined ? Boolean(raw.can_view_results) : true,
    can_manage_questions: canManageQuestions,
    can_manage_applicants: canManageApplicants,
    can_invigilate: raw?.can_invigilate !== undefined ? Boolean(raw.can_invigilate) : access_level === 'manager' || access_level === 'proctor',
  };
}

export function normalizeSchool(raw: any, fallbackCode = ''): SchoolSummary {
  const s = raw?.school ?? raw ?? {};
  const portalEnabled =
    typeof s.portal_enabled === 'boolean'
      ? s.portal_enabled
      : typeof s.online_portal_enabled === 'boolean'
      ? s.online_portal_enabled
      : true;
  const allowStudent =
    typeof s.allow_student_login === 'boolean'
      ? s.allow_student_login
      : typeof s.online_students_enabled === 'boolean'
      ? s.online_students_enabled
      : true;
  const allowTeacher =
    typeof s.allow_teacher_login === 'boolean'
      ? s.allow_teacher_login
      : typeof s.online_teachers_enabled === 'boolean'
      ? s.online_teachers_enabled
      : true;
  const teacherRelease =
    typeof s.teachers_can_release_results === 'boolean'
      ? s.teachers_can_release_results
      : typeof s.allow_teacher_release === 'boolean'
      ? s.allow_teacher_release
      : undefined;

  return {
    school_code: String(s.school_code ?? fallbackCode ?? '').trim().toUpperCase(),
    school_name: String(s.school_name ?? s.name ?? 'School Portal'),
    school_logo_url: s.school_logo_url ?? (s.school_logo_b64 || null),
    school_motto: s.school_motto ?? null,
    portal_enabled: portalEnabled,
    allow_student_login: allowStudent,
    allow_teacher_login: allowTeacher,
    allow_student_self_registration: s.allow_student_self_registration ?? true,
    allow_student_review: s.allow_student_review !== undefined ? Boolean(s.allow_student_review) : undefined,
    teacher_student_registration_mode:
      s.teacher_student_registration_mode !== undefined
        ? normalizeTeacherRegMode(s.teacher_student_registration_mode)
        : undefined,
    teachers_can_release_results: teacherRelease,
    academic_session: s.academic_session ?? '2026/2027',
    current_term: s.current_term ?? 'First Term',
    school_notice: String(s.school_notice ?? s.online_portal_notice ?? ''),
    online_portal_notice: String(s.online_portal_notice ?? s.school_notice ?? ''),
    classes: Array.isArray(s.classes) ? s.classes.map(String) : undefined,
    specialisations: Array.isArray(s.specialisations) ? s.specialisations.map(String) : undefined,
    specialisations_by_class:
      s.specialisations_by_class && typeof s.specialisations_by_class === 'object'
        ? (s.specialisations_by_class as Record<string, string[]>)
        : undefined,
  };
}

export function normalizeUser(
  rawUser: any,
  extras: {
    topLevelRole?: unknown;
    school?: Partial<SchoolSummary> | null;
    ce_grants?: unknown;
    teachers_can_release_results?: unknown;
    teacher_student_registration_mode?: unknown;
  } = {}
): PortalUser | null {
  if (!rawUser || typeof rawUser !== 'object') return null;
  const roleCandidate = String(rawUser.role ?? extras.topLevelRole ?? '').trim().toLowerCase();
  if (!isValidRole(roleCandidate)) return null;

  const school = extras.school ?? {};
  const className =
    rawUser.class_name ?? rawUser.student_class ?? rawUser.studentClass ?? null;
  const rawGrants = Array.isArray(rawUser.ce_grants)
    ? rawUser.ce_grants
    : Array.isArray(extras.ce_grants)
    ? extras.ce_grants
    : undefined;
  const teacherRelease =
    typeof rawUser.teachers_can_release_results === 'boolean'
      ? rawUser.teachers_can_release_results
      : typeof extras.teachers_can_release_results === 'boolean'
      ? extras.teachers_can_release_results
      : school.teachers_can_release_results;
  const rawRegMode =
    rawUser.teacher_student_registration_mode ??
    extras.teacher_student_registration_mode ??
    school.teacher_student_registration_mode;

  const username = String(rawUser.username ?? '').trim();
  const fullName = String(rawUser.full_name ?? rawUser.fullName ?? username ?? 'User').trim();
  const rawPhoto = rawUser.photo_url ?? rawUser.photo ?? null;
  const photoUrl =
    typeof rawPhoto === 'string' && rawPhoto.trim() && rawPhoto.trim().toLowerCase() !== 'default.png'
      ? rawPhoto.trim()
      : null;

  return {
    id: Number(rawUser.local_id ?? rawUser.localId ?? rawUser.id ?? 0),
    username,
    full_name: fullName,
    role: roleCandidate,
    school_code: String(
      rawUser.school_code ?? rawUser.schoolCode ?? school.school_code ?? ''
    ).trim().toUpperCase(),
    school_name: String(
      rawUser.school_name ?? rawUser.schoolName ?? school.school_name ?? 'School Portal'
    ),
    class_name: className ? String(className) : null,
    student_class: className ? String(className) : null,
    specialisation: rawUser.specialisation ? String(rawUser.specialisation) : null,
    subject_specialty: rawUser.subject_specialty ? String(rawUser.subject_specialty) : null,
    assigned_classes: Array.isArray(rawUser.assigned_classes)
      ? rawUser.assigned_classes.map(String)
      : Array.isArray(rawUser.classes_json)
      ? rawUser.classes_json.map(String)
      : undefined,
    assigned_subjects: Array.isArray(rawUser.assigned_subjects)
      ? rawUser.assigned_subjects.map(String)
      : undefined,
    form_class: rawUser.form_class ?? rawUser.class_teacher_of ?? null,
    photo_url: photoUrl,
    is_super_admin: Boolean(rawUser.is_super_admin ?? rawUser.isSuperAdmin),
    ce_grants: rawGrants ? rawGrants.map(normalizeCeGrant) : undefined,
    teachers_can_release_results: teacherRelease,
    teacher_student_registration_mode:
      rawRegMode !== undefined ? normalizeTeacherRegMode(rawRegMode) : undefined,
    academic_session: rawUser.academic_session ?? school.academic_session ?? undefined,
    current_term: rawUser.current_term ?? school.current_term ?? undefined,
    school_motto: rawUser.school_motto ?? school.school_motto ?? undefined,
    school_logo_url: rawUser.school_logo_url ?? school.school_logo_url ?? null,
  };
}

// Match the portal's normalizeSchoolCode so both CT12345 and 12345
// resolve to the same school as CT-12345.
function canonicalSchoolCode(value: string) {
  const clean = value.toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (clean.startsWith('CT-')) return clean;
  if (clean.startsWith('CT') && clean.length >= 6) return 'CT-' + clean.slice(2);
  return /^[A-Z0-9]{4,8}$/.test(clean) ? 'CT-' + clean : clean;
}

export async function resolveSchool(code: string): Promise<{ ok: boolean; school: SchoolSummary }> {
  const cleaned = canonicalSchoolCode(code);
  const data = await apiRequest<any>('/api/v1/portal/resolve', {
    method: 'GET',
    query: { code: cleaned },
    skipAuth: true,
  });
  const school = normalizeSchool(data);
  if (data?.ok !== true || !cleaned || school.school_code !== cleaned) {
    throw new ApiError('The portal did not confirm this school.', { status: 502, code: 'invalid_school' });
  }
  return { ok: true, school };
}

export async function recoverSchoolId(email: string): Promise<{ ok: boolean; message?: string }> {
  return apiRequest('/api/v1/portal/recover-school-id', {
    method: 'POST',
    body: { email: email.trim() },
    skipAuth: true,
  });
}

export async function loginWithAutoRole(params: {
  school_code: string;
  username: string;
  password: string;
}, stillCurrent: () => boolean = () => true, expected?: PortalUser): Promise<AuthSessionResponse> {
  const cleanedCode = canonicalSchoolCode(params.school_code);
  const raw = await apiRequest<any>('/api/v1/portal/auth/login', {
    method: 'POST',
    body: {
      school_code: cleanedCode,
      username: params.username.trim(),
      password: params.password,
      role: 'auto',
      auto_role: true,
    },
    skipAuth: true,
  });

  if (raw?.ok !== true || typeof raw.token !== 'string' || !raw.token.trim()) {
    throw new ApiError('The portal did not confirm sign-in.', { status: 502, code: 'invalid_session_payload' });
  }
  const normalizedSchool = normalizeSchool(raw.school);
  const normalizedUser = normalizeUser(raw.user ?? raw.session, {
    topLevelRole: raw.role,
    school: normalizedSchool,
    ce_grants: raw.ce_grants,
    teachers_can_release_results: raw.teachers_can_release_results,
    teacher_student_registration_mode: raw.teacher_student_registration_mode,
  });

  if (!normalizedUser?.username || !cleanedCode || normalizedSchool.school_code !== cleanedCode ||
      normalizedUser.school_code !== cleanedCode || normalizedUser.role !== raw.role) {
    throw new ApiError('The portal did not confirm this account and school.', {
      status: 502, code: 'invalid_session_payload',
    });
  }

  if (expected && (expected.id !== normalizedUser.id || expected.role !== normalizedUser.role ||
      expected.school_code !== normalizedUser.school_code || expected.username.toLowerCase() !== normalizedUser.username.toLowerCase())) {
    throw new ApiError('Sign in again to switch accounts.', { status: 401 });
  }
  if (!stillCurrent()) throw new ApiError('Sign-in cancelled.', { code: 'session_changed' });
  await setStoredToken(raw.token);

  return {
    ok: true,
    token: raw.token,
    user: normalizedUser,
    school: normalizedSchool,
    error: raw.error,
    school_notice: raw.school_notice ?? normalizedSchool?.school_notice,
  };
}

export async function fetchMe(timeoutMs?: number): Promise<{ ok: boolean; user: PortalUser; school?: SchoolSummary }> {
  const data = await apiRequest<any>('/api/v1/portal/auth/me', {
    method: 'GET', timeoutMs,
  });
  if (data?.ok === false || data?.authenticated === false) {
    throw new ApiError('Your session has expired. Please sign in again.', {
      status: 401,
      code: 'session_expired',
      data,
    });
  }
  if (data?.ok !== true || data.authenticated !== true) {
    throw new ApiError('The portal did not confirm this session.', { status: 502, code: 'unconfirmed_session' });
  }
  const normalizedSchool = normalizeSchool(data.school);
  const normalizedUser = normalizeUser(data.user ?? data.session, {
    topLevelRole: data.role ?? data.session?.role,
    school: normalizedSchool,
    ce_grants: data.ce_grants,
    teachers_can_release_results: data.teachers_can_release_results,
    teacher_student_registration_mode: data.teacher_student_registration_mode,
  });
  if (!normalizedUser?.username || !normalizedSchool.school_code ||
      normalizedUser.school_code !== normalizedSchool.school_code ||
      (data.session?.role && data.session.role !== normalizedUser.role) ||
      (data.session?.schoolCode && data.session.schoolCode !== normalizedSchool.school_code)) {
    throw new ApiError('Your session is invalid. Please sign in again.', {
      status: 401,
      code: 'invalid_session',
      data,
    });
  }
  return {
    ok: true,
    user: normalizedUser,
    school: normalizedSchool,
  };
}

export async function updateMyProfile(payload: {
  full_name?: string;
  photo?: string | null;
  current_password?: string;
  new_password?: string;
}): Promise<{ ok: boolean; user?: PortalUser; school?: SchoolSummary; token?: string; message?: string }> {
  const isPasswordUpdate = Boolean(payload.new_password || payload.current_password);
  const res = await apiRequest<any>('/api/v1/portal/auth/me', {
    method: 'PATCH',
    body: {
      action: isPasswordUpdate ? 'password' : 'profile',
      ...payload,
    },
  });
  if (res.token) {
    await setStoredToken(res.token);
  }
  const normalizedSchool = res.school ? normalizeSchool(res.school) : undefined;
  const normalizedUser = normalizeUser(res.user ?? res.session, { school: normalizedSchool });
  return {
    ok: Boolean(res.ok ?? true),
    user: normalizedUser ?? undefined,
    school: normalizedSchool,
    token: res.token,
    message: res.message,
  };
}

export async function logoutSession(): Promise<void> {
  const oldToken = getStoredToken();
  await setStoredToken(null);
  const token = await oldToken;
  if (!token) return;
  // A slow portal must never block local sign-out or revoke a later login.
  void apiRequest('/api/v1/portal/auth/logout', {
    method: 'POST', skipAuth: true, timeoutMs: 3500,
    headers: { Authorization: 'Bearer ' + token },
  }).catch(() => {});
}

export async function fetchRegistrationMeta(schoolCode: string): Promise<{
  classes: string[];
  specialisations: string[];
  allow_self_registration: boolean;
  username_available?: boolean;
}> {
  const data = await apiRequest<any>('/api/v1/portal/register', {
    method: 'GET',
    query: { school_code: schoolCode },
    skipAuth: true,
  });
  const rawClasses = Array.isArray(data?.school?.classes)
    ? data.school.classes
    : Array.isArray(data?.classes)
    ? data.classes
    : [];
  const rawSpecs = Array.isArray(data?.school?.specialisations)
    ? data.school.specialisations
    : Array.isArray(data?.specialisations)
    ? data.specialisations
    : [];
  return {
    classes: rawClasses.map(String).filter(Boolean),
    specialisations: rawSpecs.length ? rawSpecs.map(String).filter(Boolean) : ['General'],
    // GET /register returns school-level flags. "available" belongs to the
    // username check, not the school's registration policy.
    allow_self_registration: [
      data?.allow_self_registration,
      data?.school?.allow_student_self_registration,
      data?.school?.online_portal_enabled,
      data?.school?.online_students_enabled,
    ].every((flag) => flag !== false),
    username_available: data.username_available,
  };
}

export async function registerStudentAccount(payload: {
  school_code: string;
  full_name: string;
  username: string;
  class_name: string;
  specialisation?: string;
  password: string;
}): Promise<{ ok: boolean; status?: string; message?: string }> {
  return apiRequest('/api/v1/portal/register', {
    method: 'POST',
    body: {
      school_code: payload.school_code,
      full_name: payload.full_name.trim(),
      username: payload.username.trim(),
      student_class: payload.class_name,
      class_name: payload.class_name,
      specialisation: payload.specialisation,
      password: payload.password,
    },
    skipAuth: true,
  });
}
