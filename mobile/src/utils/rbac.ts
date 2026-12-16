import { PortalUser, SchoolSummary, UserRole } from '../api/types';

export function scopedPrefKey(
  kind: string,
  schoolCode?: string | null,
  role?: UserRole | null,
  username?: string | null
): string {
  const s = (schoolCode || 'none').trim().toUpperCase();
  const r = role || 'guest';
  const u = (username || 'anon').trim().toLowerCase();
  return `ct-v11-${kind}-${s}-${r}-${u}`;
}

export function canAccessCopilot(role?: UserRole | null): boolean {
  return role === 'teacher' || role === 'admin';
}

export function canAuthorRegularOrJamb(role?: UserRole | null): boolean {
  return role === 'teacher';
}

export function canAuthorCommonEntrance(user?: PortalUser | null): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'teacher' && Array.isArray(user.ce_grants)) {
    return user.ce_grants.some(
      (g) => g.access_level === 'editor' || g.access_level === 'manager' || g.can_manage_questions
    );
  }
  return false;
}

export function hasTeacherCommonEntranceAccess(user?: PortalUser | null): boolean {
  if (!user || user.role !== 'teacher') return false;
  return Array.isArray(user.ce_grants) && user.ce_grants.length > 0;
}

export function canTeacherRegisterStudent(user?: PortalUser | null, school?: SchoolSummary | null): boolean {
  if (!user || user.role !== 'teacher') return false;
  const mode = user.teacher_student_registration_mode ?? school?.teacher_student_registration_mode ?? 'approval';
  return mode !== 'disabled';
}

export function canReleaseResults(user?: PortalUser | null, school?: SchoolSummary | null): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'teacher') {
    return Boolean(user.teachers_can_release_results ?? school?.teachers_can_release_results);
  }
  return false;
}

export function canAdminAccessRoute(routePath: string): boolean {
  // Strictly block regular/JAMB creation & question authoring for admins
  const blockedPatterns = [
    '/create',
    '/jamb',
    '/import',
    '/(teacher)/',
    '/(student)/',
  ];
  return !blockedPatterns.some((p) => routePath.includes(p));
}

export function canRoleVisitPath(role: UserRole | null | undefined, routePath: string): boolean {
  if (!role) {
    return routePath.startsWith('/(auth)') || routePath === '/' || routePath.includes('intro') || routePath.includes('school') || routePath.includes('login') || routePath.includes('register') || routePath.includes('pending');
  }
  if (role === 'student') {
    if (routePath.includes('copilot')) return false;
    if (routePath.includes('/(teacher)') || routePath.includes('/(admin)')) return false;
    return true;
  }
  if (role === 'teacher') {
    if (routePath.includes('/(student)') || routePath.includes('/(admin)')) return false;
    return true;
  }
  if (role === 'admin') {
    if (routePath.includes('/(student)') || routePath.includes('/(teacher)')) return false;
    // Admin may only compose/edit Common Entrance papers, never regular/JAMB creation
    if (routePath.endsWith('/create') || routePath.endsWith('/jamb') || routePath.endsWith('/import')) return false;
    return true;
  }
  return false;
}

export function getInitials(fullName?: string | null): string {
  const clean = (fullName || 'CT').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

const HONORIFIC_PREFIX_RE =
  /^(?:mr|mrs|ms|miss|dr|prof|engr|mallam|alhaji|alhaja|chief|pastor|rev|sir|madam)\.?$/i;

export function formatGreetingName(fullName?: string | null, role?: UserRole | null): string {
  const clean = String(fullName || '').replace(/\s+/g, ' ').trim();
  const fallback = role === 'admin' ? 'Admin' : role === 'student' ? 'Student' : 'there';
  if (!clean) return fallback;
  const parts = clean.split(/\s+/).filter(Boolean);
  if (!parts.length) return fallback;
  if (HONORIFIC_PREFIX_RE.test(parts[0])) {
    if (parts.length >= 2) {
      const title = parts[0].endsWith('.') || parts[0].length > 4 ? parts[0] : `${parts[0]}.`;
      return `${title} ${parts[1]}`;
    }
    return fallback;
  }
  if (parts[0].toLowerCase() === 'super' && parts[1]?.toLowerCase() === 'admin') {
    return 'Super Admin';
  }
  return parts[0];
}

export function getTimeGreeting(hour: number = new Date().getHours()): 'morning' | 'afternoon' | 'evening' {
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}

export function formatReadableDate(date: Date = new Date()): string {
  try {
    return date.toLocaleDateString('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
  } catch {
    return 'Today';
  }
}
