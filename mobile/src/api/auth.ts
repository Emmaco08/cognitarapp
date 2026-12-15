import { apiRequest, setStoredToken } from './client';
import { AuthSessionResponse, PortalUser, SchoolSummary } from './types';

export async function resolveSchool(code: string): Promise<{ ok: boolean; school: SchoolSummary }> {
  const cleaned = code.trim().toUpperCase();
  const data = await apiRequest<any>('/api/v1/portal/resolve', {
    method: 'GET',
    query: { code: cleaned },
    skipAuth: true,
  });
  const s = data.school ?? data;
  return {
    ok: true,
    school: {
      school_code: s.school_code ?? cleaned,
      school_name: s.school_name ?? s.name ?? 'School Portal',
      school_logo_url: s.school_logo_url ?? null,
      school_motto: s.school_motto ?? null,
      portal_enabled: s.portal_enabled ?? true,
      allow_student_login: s.allow_student_login ?? true,
      allow_teacher_login: s.allow_teacher_login ?? true,
      allow_student_self_registration: s.allow_student_self_registration ?? true,
      teacher_student_registration_mode: s.teacher_student_registration_mode ?? 'approval',
      teachers_can_release_results: s.teachers_can_release_results ?? false,
      academic_session: s.academic_session ?? '2026/2027',
      current_term: s.current_term ?? 'First Term',
      school_notice: s.school_notice ?? '',
      classes: Array.isArray(s.classes) ? s.classes : undefined,
      specialisations: Array.isArray(s.specialisations) ? s.specialisations : undefined,
    },
  };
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
}): Promise<AuthSessionResponse> {
  const res = await apiRequest<AuthSessionResponse>('/api/v1/portal/auth/login', {
    method: 'POST',
    body: {
      school_code: params.school_code.trim().toUpperCase(),
      username: params.username.trim(),
      password: params.password,
      role: 'auto',
      auto_role: true,
    },
    skipAuth: true,
  });
  if (res.token) {
    await setStoredToken(res.token);
  }
  return res;
}

export async function fetchMe(): Promise<{ ok: boolean; user: PortalUser; school?: SchoolSummary }> {
  const data = await apiRequest<any>('/api/v1/portal/auth/me', {
    method: 'GET',
  });
  return {
    ok: Boolean(data.ok ?? true),
    user: data.user ?? data.session ?? data,
    school: data.school,
  };
}

export async function updateMyProfile(payload: {
  full_name?: string;
  current_password?: string;
  new_password?: string;
}): Promise<{ ok: boolean; user?: PortalUser; token?: string; message?: string }> {
  const res = await apiRequest<any>('/api/v1/portal/auth/me', {
    method: 'PATCH',
    body: payload,
  });
  if (res.token) {
    await setStoredToken(res.token);
  }
  return res;
}

export async function logoutSession(): Promise<void> {
  try {
    await apiRequest('/api/v1/portal/auth/logout', { method: 'POST' });
  } catch {
    // Clear local session even if server unreachable
  } finally {
    await setStoredToken(null);
  }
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
  return {
    classes: Array.isArray(data.classes) && data.classes.length ? data.classes : ['SS 3', 'SS 2', 'SS 1', 'JSS 3', 'JSS 2', 'JSS 1'],
    specialisations: Array.isArray(data.specialisations) && data.specialisations.length ? data.specialisations : ['Science', 'Arts', 'Commercial'],
    allow_self_registration: data.allow_self_registration ?? true,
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
