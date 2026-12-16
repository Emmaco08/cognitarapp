import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSql } from "./db";

export const PORTAL_COOKIE_NAME = "ct_portal_session";
const PORTAL_SESSION_TTL_SECONDS = 12 * 3600; // 12 hours
const SCHOOL_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export type PortalRole = "student" | "teacher" | "admin";

export interface PortalSessionPayload {
  schoolId: string;
  schoolCode: string;
  role: PortalRole;
  localId: number;
  username: string;
  fullName: string;
  isSuperAdmin?: boolean;
  studentClass?: string;
  specialisation?: string;
  exp: number;
}

export interface PortalSchoolGate {
  id: string;
  school_code: string;
  school_name: string;
  status: string;
  online_portal_enabled: boolean;
  online_teachers_enabled: boolean;
  online_students_enabled: boolean;
  online_portal_notice: string;
  online_synced_at: string | null;
}

function getSigningSecret(): string {
  const s =
    (process.env.COGNITARA_AUTH_SECRET || "").trim() ||
    (process.env.NODE_ENV === "production" ? "" : "cognitara-portal-dev-secret-v25");
  if (!s) {
    throw new Error("COGNITARA_AUTH_SECRET must be set in production.");
  }
  return s;
}

export function normalizeSchoolCode(raw: string): string {
  const clean = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "");
  if (!clean) return "";
  if (clean.startsWith("CT-")) return clean;
  if (clean.startsWith("CT") && clean.length >= 6) return `CT-${clean.slice(2)}`;
  if (/^[A-Z0-9]{4,8}$/.test(clean)) return `CT-${clean}`;
  return clean;
}

export function generateSchoolCodeCandidate(): string {
  const bytes = crypto.randomBytes(5);
  let out = "CT-";
  for (let i = 0; i < 5; i++) {
    out += SCHOOL_CODE_ALPHABET[bytes[i] % SCHOOL_CODE_ALPHABET.length];
  }
  return out;
}

export async function generateUniqueSchoolCode(): Promise<string> {
  const sql = getSql();
  for (let attempt = 0; attempt < 12; attempt++) {
    const code = generateSchoolCodeCandidate();
    const exists = await sql`SELECT 1 FROM schools WHERE UPPER(school_code) = ${code} LIMIT 1`;
    if (!exists.length) return code;
  }
  return `CT-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

export async function ensureSchoolCode(schoolId: string): Promise<string> {
  const sql = getSql();
  const rows = await sql`SELECT school_code FROM schools WHERE id = ${schoolId}::uuid LIMIT 1`;
  const existing = rows[0]?.school_code ? String(rows[0].school_code).trim().toUpperCase() : "";
  if (existing) return existing;
  const code = await generateUniqueSchoolCode();
  await sql`UPDATE schools SET school_code = ${code}, updated_at = NOW() WHERE id = ${schoolId}::uuid`;
  return code;
}

export function signPortalSession(payload: Omit<PortalSessionPayload, "exp">, ttlSeconds = PORTAL_SESSION_TTL_SECONDS): string {
  const full: PortalSessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const body = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getSigningSecret()).update(`portal:${body}`).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyPortalSessionToken(token: string | null | undefined): PortalSessionPayload | null {
  if (!token) return null;
  const parts = String(token).trim().split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  try {
    const expected = crypto.createHmac("sha256", getSigningSecret()).update(`portal:${body}`).digest("base64url");
    const a = Buffer.from(sig, "utf8");
    const b = Buffer.from(expected, "utf8");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as PortalSessionPayload;
    if (!parsed || !parsed.schoolId || !parsed.role || !parsed.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getSharedCookieDomain(req?: NextRequest): string | undefined {
  if (process.env.NODE_ENV !== "production") return undefined;
  const host = String(req?.headers.get("x-forwarded-host") || req?.headers.get("host") || req?.nextUrl?.hostname || "")
    .toLowerCase()
    .split(":")[0];
  if (!host) return undefined;
  if (host === "cognitara.net" || host.endsWith(".cognitara.net")) {
    return ".cognitara.net";
  }
  return undefined;
}

export function attachPortalCookie(res: NextResponse, token: string, req?: NextRequest): void {
  const domain = getSharedCookieDomain(req);
  res.cookies.set(PORTAL_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: PORTAL_SESSION_TTL_SECONDS,
    ...(domain ? { domain } : {}),
  });
}

export function clearPortalCookie(res: NextResponse, req?: NextRequest): void {
  const domain = getSharedCookieDomain(req);
  res.cookies.set(PORTAL_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  if (domain) {
    res.headers.append(
      "Set-Cookie",
      `${PORTAL_COOKIE_NAME}=; Path=/; Domain=${domain}; Max-Age=0; HttpOnly; SameSite=Lax; Secure`
    );
  }
}

export function getPortalSessionFromRequest(req: NextRequest): PortalSessionPayload | null {
  const authHeader = req.headers.get("authorization") || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const bearerTok = authHeader.slice(7).trim();
    const parsed = verifyPortalSessionToken(bearerTok);
    if (parsed) return parsed;
  }
  const tok = req.cookies.get(PORTAL_COOKIE_NAME)?.value;
  return verifyPortalSessionToken(tok);
}

export async function loadSchoolGate(schoolId: string): Promise<PortalSchoolGate | null> {
  const sql = getSql();
  let rows: any[];
  try {
    rows = await sql`
      SELECT s.id, s.school_code,
             COALESCE(NULLIF(TRIM(ps.school_name), ''), s.school_name) AS school_name,
             s.status,
             s.online_portal_enabled, s.online_teachers_enabled, s.online_students_enabled,
             s.online_portal_notice, s.online_synced_at
      FROM schools s
      LEFT JOIN portal_school_settings ps ON ps.school_id = s.id
      WHERE s.id = ${schoolId}::uuid
      LIMIT 1
    `;
  } catch {
    rows = await sql`
      SELECT id, school_code, school_name, status,
             online_portal_enabled, online_teachers_enabled, online_students_enabled,
             online_portal_notice, online_synced_at
      FROM schools
      WHERE id = ${schoolId}::uuid
      LIMIT 1
    `;
  }
  if (!rows.length) return null;
  const r = rows[0] as Record<string, any>;
  return {
    id: String(r.id),
    school_code: String(r.school_code || ""),
    school_name: String(r.school_name || ""),
    status: String(r.status || "active"),
    online_portal_enabled: Boolean(r.online_portal_enabled),
    online_teachers_enabled: Boolean(r.online_teachers_enabled),
    online_students_enabled: Boolean(r.online_students_enabled),
    online_portal_notice: String(r.online_portal_notice || ""),
    online_synced_at: r.online_synced_at ? new Date(r.online_synced_at).toISOString() : null,
  };
}

/**
 * Verifies stateless HMAC session AND enforces the school's live Admin ON/OFF portal switches.
 * Admins are always permitted to access the portal so they can turn switches ON/OFF at any time.
 */
export async function requirePortalAccess(
  req: NextRequest,
  allowedRoles: PortalRole[]
): Promise<
  | { ok: true; session: PortalSessionPayload; school: PortalSchoolGate }
  | { ok: false; response: NextResponse }
> {
  const session = getPortalSessionFromRequest(req);
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "unauthorized", message: "Please sign in to your school online portal." },
        { status: 401 }
      ),
    };
  }
  if (!allowedRoles.includes(session.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "forbidden_role", message: "You do not have permission to access this area." },
        { status: 403 }
      ),
    };
  }
  const school = await loadSchoolGate(session.schoolId);
  if (!school || school.status !== "active") {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "school_inactive", message: "This school portal is currently unavailable." },
        { status: 403 }
      ),
    };
  }

  // Enforce ON/OFF switches strictly for teachers and students (admin always stays unlocked)
  if (session.role !== "admin") {
    if (!school.online_portal_enabled) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            ok: false,
            error: "portal_offline",
            message: "Online exam portal is currently switched OFF by your school administrator.",
            school_notice: school.online_portal_notice,
          },
          { status: 403 }
        ),
      };
    }
    if (session.role === "teacher" && !school.online_teachers_enabled) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            ok: false,
            error: "teachers_disabled",
            message: "Teacher online access is currently switched OFF by your school administrator.",
            school_notice: school.online_portal_notice,
          },
          { status: 403 }
        ),
      };
    }
    if (session.role === "student" && !school.online_students_enabled) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            ok: false,
            error: "students_disabled",
            message: "Student online exam access is currently switched OFF by your school administrator.",
            school_notice: school.online_portal_notice,
          },
          { status: 403 }
        ),
      };
    }
  }

  return { ok: true, session, school };
}

// ---------------------------------------------------------------------------
// Common Entrance Teacher Delegation & Exam Co-Teacher RBAC (v2.21.0)
// ---------------------------------------------------------------------------

export type CePermissionLevel = "questions_only" | "exam_manager" | "full_access";
export type ExamAccessRole = "owner" | "co_teacher" | "editor";

export const CE_TIER_RANK: Record<CePermissionLevel, number> = {
  questions_only: 1,
  exam_manager: 2,
  full_access: 3,
};

export const EXAM_ROLE_RANK: Record<ExamAccessRole, number> = {
  editor: 1,
  co_teacher: 2,
  owner: 3,
};

export interface PortalCeGrant {
  sync_uid: string;
  teacher_local_id: number;
  ce_exam_local_id: number | null;
  permission_level: CePermissionLevel;
  granted_by: string;
}

export async function getTeacherCeGrants(
  sql: ReturnType<typeof getSql>,
  schoolId: string,
  teacherLocalId: number
): Promise<PortalCeGrant[]> {
  try {
    const rows = await sql`
      SELECT sync_uid, teacher_local_id, ce_exam_local_id, permission_level, granted_by
      FROM portal_ce_teacher_permissions
      WHERE school_id = ${schoolId}::uuid
        AND teacher_local_id = ${teacherLocalId}
        AND deleted_at IS NULL
      ORDER BY CASE WHEN ce_exam_local_id IS NULL THEN 0 ELSE 1 END, updated_at DESC
    `;
    return (rows as Record<string, any>[]).map((r) => ({
      sync_uid: String(r.sync_uid),
      teacher_local_id: Number(r.teacher_local_id),
      ce_exam_local_id: r.ce_exam_local_id != null ? Number(r.ce_exam_local_id) : null,
      permission_level: (
        ["questions_only", "exam_manager", "full_access"].includes(String(r.permission_level))
          ? String(r.permission_level)
          : "questions_only"
      ) as CePermissionLevel,
      granted_by: String(r.granted_by || "admin"),
    }));
  } catch {
    return [];
  }
}

export async function resolvePortalCeAccess(
  sql: ReturnType<typeof getSql>,
  session: PortalSessionPayload,
  minLevel: CePermissionLevel,
  examLocalId?: number | null,
  requireGlobal = false
): Promise<{ allowed: boolean; effectiveLevel: CePermissionLevel | "admin" | null; grants: PortalCeGrant[] }> {
  if (session.role === "admin") {
    return { allowed: true, effectiveLevel: "admin", grants: [] };
  }
  if (session.role !== "teacher") {
    return { allowed: false, effectiveLevel: null, grants: [] };
  }

  const grants = await getTeacherCeGrants(sql, session.schoolId, session.localId);
  const needed = CE_TIER_RANK[minLevel];

  let bestRank = 0;
  let bestLevel: CePermissionLevel | null = null;
  for (const g of grants) {
    const matchesScope = requireGlobal
      ? g.ce_exam_local_id === null
      : examLocalId != null
      ? g.ce_exam_local_id === null || g.ce_exam_local_id === Number(examLocalId)
      : true;
    if (!matchesScope) continue;
    const rank = CE_TIER_RANK[g.permission_level] || 0;
    if (rank > bestRank) {
      bestRank = rank;
      bestLevel = g.permission_level;
    }
  }
  return { allowed: bestRank >= needed, effectiveLevel: bestLevel, grants };
}

export async function getTeacherExamAccess(
  sql: ReturnType<typeof getSql>,
  schoolId: string,
  teacherLocalId: number,
  examLocalId: number
): Promise<ExamAccessRole | null> {
  const rows = await sql`
    SELECT teacher_local_id
    FROM portal_exams
    WHERE school_id = ${schoolId}::uuid AND local_id = ${examLocalId}
    LIMIT 1
  `;
  if (!rows.length) return null;
  const ownerId = rows[0].teacher_local_id != null ? Number(rows[0].teacher_local_id) : null;
  if (ownerId !== null && ownerId === Number(teacherLocalId)) return "owner";

  try {
    const collab = await sql`
      SELECT access_role
      FROM portal_exam_collaborators
      WHERE school_id = ${schoolId}::uuid
        AND exam_local_id = ${examLocalId}
        AND teacher_local_id = ${teacherLocalId}
        AND deleted_at IS NULL
      LIMIT 1
    `;
    if (!collab.length) return null;
    const r = String(collab[0].access_role || "").trim().toLowerCase();
    if (r === "co_teacher" || r === "editor") return r;
  } catch {
    return null;
  }
  return null;
}

export function hasPortalExamRole(role: ExamAccessRole | null, minRole: ExamAccessRole): boolean {
  if (!role) return false;
  return EXAM_ROLE_RANK[role] >= EXAM_ROLE_RANK[minRole];
}

export async function getAccessiblePortalExamIds(
  sql: ReturnType<typeof getSql>,
  schoolId: string,
  teacherLocalId: number,
  minRole: ExamAccessRole = "editor"
): Promise<number[]> {
  const owned = await sql`
    SELECT local_id
    FROM portal_exams
    WHERE school_id = ${schoolId}::uuid AND teacher_local_id = ${teacherLocalId}
  `;
  const ids = new Set<number>(owned.map((r: any) => Number(r.local_id)));
  const needed = EXAM_ROLE_RANK[minRole];
  if (needed <= 2) {
    try {
      const roles = needed <= 1 ? ["co_teacher", "editor"] : ["co_teacher"];
      const collabs = await sql`
        SELECT exam_local_id
        FROM portal_exam_collaborators
        WHERE school_id = ${schoolId}::uuid
          AND teacher_local_id = ${teacherLocalId}
          AND deleted_at IS NULL
          AND access_role = ANY(${roles}::text[])
      `;
      for (const c of collabs as any[]) ids.add(Number(c.exam_local_id));
    } catch {}
  }
  return Array.from(ids);
}

