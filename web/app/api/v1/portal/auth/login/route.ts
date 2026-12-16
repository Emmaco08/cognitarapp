import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { verifyPassword } from "@/lib/auth";
import {
  attachPortalCookie,
  normalizeSchoolCode,
  PortalRole,
  signPortalSession,
} from "@/lib/portal-auth";
import { ensurePortalAuthoringSchema } from "@/lib/portal-schema";
import { verifyWerkzeugPassword } from "@/lib/werkzeug-password";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

function normalizeAvatarUrl(raw: unknown): string | null {
  const s = String(raw || "").trim();
  if (!s || s === "default.png" || s === "None" || s === "null") return null;
  return s;
}

function checkSchoolSwitchGate(role: PortalRole, school: Record<string, any>): NextResponse | null {
  if (role === "admin") return null;
  const notice = String(school.online_portal_notice || "");
  if (!school.online_portal_enabled) {
    return NextResponse.json(
      {
        ok: false,
        error: "portal_offline",
        message: "This school's Online Exam Portal is currently switched OFF by the administrator.",
        school_notice: notice,
      },
      { status: 403 }
    );
  }
  if (role === "teacher" && !school.online_teachers_enabled) {
    return NextResponse.json(
      {
        ok: false,
        error: "teachers_disabled",
        message: "Teacher online access is currently switched OFF by your school administrator.",
        school_notice: notice,
      },
      { status: 403 }
    );
  }
  if (role === "student" && !school.online_students_enabled) {
    return NextResponse.json(
      {
        ok: false,
        error: "students_disabled",
        message: "Student online exam access is currently switched OFF by your school administrator.",
        school_notice: notice,
      },
      { status: 403 }
    );
  }
  if (!school.online_synced_at) {
    return NextResponse.json(
      {
        ok: false,
        error: "not_synced",
        message: "Your school has not synced its exam database to the online portal yet.",
        school_notice: notice,
      },
      { status: 409 }
    );
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`portal-login:${ip}`, 25, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: "rate_limited", message: `Too many login attempts. Retry in ${rl.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      return NextResponse.json({ ok: false, message: "Invalid JSON body." }, { status: 400 });
    }

    const schoolCode = normalizeSchoolCode(String(body.school_code || ""));
    const roleRaw = String(body.role || "").trim().toLowerCase();
    const isAutoRole = roleRaw === "auto" || body.auto_role === true;
    const explicitRole: PortalRole = roleRaw === "admin" ? "admin" : roleRaw === "teacher" ? "teacher" : "student";
    const username = String(body.username || "").trim();
    const password = String(body.password || "");

    if (!schoolCode) {
      return NextResponse.json({ ok: false, message: "Enter your School ID first." }, { status: 400 });
    }
    if (!username || !password) {
      return NextResponse.json({ ok: false, message: "Enter both your username and password." }, { status: 400 });
    }

    await ensurePortalAuthoringSchema();
    const sql = getSql();
    const schoolRows = await sql`
      SELECT s.id, s.owner_user_id, s.school_code, s.school_name,
             COALESCE(s.admin_username, '') AS admin_username,
             s.status,
             s.online_portal_enabled, s.online_teachers_enabled, s.online_students_enabled,
             s.online_portal_notice, s.online_synced_at,
             COALESCE(NULLIF(TRIM(ps.school_name), ''), s.school_name) AS live_school_name
      FROM schools s
      LEFT JOIN portal_school_settings ps ON ps.school_id = s.id
      WHERE UPPER(s.school_code) = ${schoolCode}
      LIMIT 1
    `;
    if (!schoolRows.length) {
      return NextResponse.json({ ok: false, error: "school_not_found", message: "School ID not found." }, { status: 404 });
    }
    const school = schoolRows[0] as Record<string, any>;
    if (school.status !== "active") {
      return NextResponse.json({ ok: false, error: "school_suspended", message: "This school portal is currently unavailable." }, { status: 403 });
    }

    const schoolId = String(school.id);
    const liveSchoolName = String(school.live_school_name || school.school_name || "CogniTara School");
    const schoolAdminUsername = String(school.admin_username || "").trim();

    const buildSchoolPayload = () => ({
      school_code: String(school.school_code),
      school_name: liveSchoolName,
      online_portal_enabled: Boolean(school.online_portal_enabled),
      online_students_enabled: Boolean(school.online_students_enabled),
      online_teachers_enabled: Boolean(school.online_teachers_enabled),
      online_portal_notice: String(school.online_portal_notice || ""),
      portal_enabled: Boolean(school.online_portal_enabled),
      allow_student_login: Boolean(school.online_students_enabled),
      allow_teacher_login: Boolean(school.online_teachers_enabled),
      school_notice: String(school.online_portal_notice || ""),
    });

    // Role-less mobile sign-in: check credentials first across all school roles, then check school switches.
    if (isAutoRole) {
      // 1. Check offline portal admin or Cloud school owner
      const adminRows = await sql`
        SELECT local_id, username, full_name, is_superadmin, photo, password_hash
        FROM portal_admins
        WHERE school_id = ${schoolId}::uuid AND LOWER(username) = LOWER(${username})
        LIMIT 1
      `;
      let authedAdmin: {
        localId: number;
        username: string;
        fullName: string;
        isSuper: boolean;
        photoUrl: string | null;
      } | null = null;
      if (adminRows.length) {
        const ad = adminRows[0] as Record<string, any>;
        if (verifyWerkzeugPassword(password, String(ad.password_hash || ""))) {
          const isSuper =
            Boolean(ad.is_superadmin) ||
            Boolean(schoolAdminUsername && String(ad.username || "").toLowerCase() === schoolAdminUsername.toLowerCase());
          const fullName = isSuper
            ? liveSchoolName
            : String(ad.full_name || "").trim() || String(ad.username);
          authedAdmin = {
            localId: Number(ad.local_id),
            username: String(ad.username),
            fullName,
            isSuper,
            photoUrl: normalizeAvatarUrl(ad.photo),
          };
        }
      }
      if (!authedAdmin) {
        const ownerRows = await sql`
          SELECT id, email, password_hash, full_name, status
          FROM users_hq
          WHERE id = ${String(school.owner_user_id)}::uuid AND LOWER(email) = LOWER(${username})
          LIMIT 1
        `;
        if (ownerRows.length) {
          const ow = ownerRows[0] as Record<string, any>;
          if (ow.status === "active" && verifyPassword(password, String(ow.password_hash || ""))) {
            authedAdmin = {
              localId: 0,
              username: String(ow.email),
              fullName: liveSchoolName,
              isSuper: true,
              photoUrl: null,
            };
          }
        }
      }
      if (authedAdmin) {
        const token = signPortalSession({
          schoolId,
          schoolCode: String(school.school_code),
          role: "admin",
          localId: authedAdmin.localId,
          username: authedAdmin.username,
          fullName: authedAdmin.fullName,
          isSuperAdmin: authedAdmin.isSuper,
        });
        const res = NextResponse.json({
          ok: true,
          role: "admin",
          redirect: "/admin",
          token,
          user: {
            id: authedAdmin.localId,
            local_id: authedAdmin.localId,
            role: "admin",
            username: authedAdmin.username,
            full_name: authedAdmin.fullName,
            is_super_admin: authedAdmin.isSuper,
            photo_url: authedAdmin.photoUrl,
            school_code: String(school.school_code),
            school_name: liveSchoolName,
          },
          school: buildSchoolPayload(),
        });
        attachPortalCookie(res, token, req);
        return res;
      }

      // 2. Check teacher credentials
      const teacherRows = await sql`
        SELECT local_id, username, password_hash, full_name, primary_class, classes_json, specialisations_json, photo
        FROM portal_teachers
        WHERE school_id = ${schoolId}::uuid AND LOWER(username) = LOWER(${username})
        LIMIT 1
      `;
      if (teacherRows.length) {
        const tc = teacherRows[0] as Record<string, any>;
        if (verifyWerkzeugPassword(password, String(tc.password_hash || ""))) {
          const blocked = checkSchoolSwitchGate("teacher", school);
          if (blocked) return blocked;
          const token = signPortalSession({
            schoolId,
            schoolCode: String(school.school_code),
            role: "teacher",
            localId: Number(tc.local_id),
            username: String(tc.username),
            fullName: String(tc.full_name || tc.username),
          });
          const res = NextResponse.json({
            ok: true,
            role: "teacher",
            redirect: "/teacher",
            token,
            user: {
              id: Number(tc.local_id),
              local_id: Number(tc.local_id),
              role: "teacher",
              username: String(tc.username),
              full_name: String(tc.full_name || tc.username),
              is_super_admin: false,
              photo_url: normalizeAvatarUrl(tc.photo),
              primary_class: String(tc.primary_class || ""),
              assigned_classes: Array.isArray(tc.classes_json) ? tc.classes_json : [],
              school_code: String(school.school_code),
              school_name: liveSchoolName,
            },
            school: buildSchoolPayload(),
          });
          attachPortalCookie(res, token, req);
          return res;
        }
      }

      // 3. Check student credentials
      const studentRows = await sql`
        SELECT local_id, username, password_hash, full_name, student_class, specialisation, status, photo
        FROM portal_students
        WHERE school_id = ${schoolId}::uuid AND LOWER(username) = LOWER(${username})
        LIMIT 1
      `;
      if (studentRows.length) {
        const st = studentRows[0] as Record<string, any>;
        if (verifyWerkzeugPassword(password, String(st.password_hash || ""))) {
          if (String(st.status || "approved").toLowerCase() !== "approved") {
            return NextResponse.json(
              { ok: false, error: "pending_approval", message: "Your student account is still awaiting administrator approval." },
              { status: 403 }
            );
          }
          const blocked = checkSchoolSwitchGate("student", school);
          if (blocked) return blocked;
          const token = signPortalSession({
            schoolId,
            schoolCode: String(school.school_code),
            role: "student",
            localId: Number(st.local_id),
            username: String(st.username),
            fullName: String(st.full_name || st.username),
            studentClass: String(st.student_class || ""),
            specialisation: String(st.specialisation || ""),
          });
          const res = NextResponse.json({
            ok: true,
            role: "student",
            redirect: "/student",
            token,
            user: {
              id: Number(st.local_id),
              local_id: Number(st.local_id),
              role: "student",
              username: String(st.username),
              full_name: String(st.full_name || st.username),
              is_super_admin: false,
              photo_url: normalizeAvatarUrl(st.photo),
              class_name: String(st.student_class || ""),
              student_class: String(st.student_class || ""),
              specialisation: String(st.specialisation || ""),
              school_code: String(school.school_code),
              school_name: liveSchoolName,
            },
            school: buildSchoolPayload(),
          });
          attachPortalCookie(res, token, req);
          return res;
        }
      }

      // Uniform error message regardless of whether username or password failed
      return NextResponse.json(
        { ok: false, error: "invalid_credentials", message: "Invalid username or password." },
        { status: 401 }
      );
    }

    // Legacy explicit-role path for web portal callers
    const gateBlocked = checkSchoolSwitchGate(explicitRole, school);
    if (gateBlocked) return gateBlocked;

    const legacySchoolPayload = buildSchoolPayload();

    if (explicitRole === "student") {
      const rows = await sql`
        SELECT local_id, username, password_hash, full_name, student_class, specialisation, status, photo
        FROM portal_students
        WHERE school_id = ${schoolId}::uuid AND LOWER(username) = LOWER(${username})
        LIMIT 1
      `;
      if (!rows.length) {
        return NextResponse.json({ ok: false, message: "Invalid username or password." }, { status: 401 });
      }
      const st = rows[0] as Record<string, any>;
      if (!verifyWerkzeugPassword(password, String(st.password_hash || ""))) {
        return NextResponse.json({ ok: false, message: "Invalid username or password." }, { status: 401 });
      }
      if (String(st.status || "approved").toLowerCase() !== "approved") {
        return NextResponse.json(
          { ok: false, error: "pending_approval", message: "Your student account is still awaiting administrator approval." },
          { status: 403 }
        );
      }

      const token = signPortalSession({
        schoolId,
        schoolCode: String(school.school_code),
        role: "student",
        localId: Number(st.local_id),
        username: String(st.username),
        fullName: String(st.full_name || st.username),
        studentClass: String(st.student_class || ""),
        specialisation: String(st.specialisation || ""),
      });
      const res = NextResponse.json({
        ok: true,
        role: "student",
        redirect: "/student",
        token,
        user: {
          id: Number(st.local_id),
          local_id: Number(st.local_id),
          role: "student",
          username: String(st.username),
          full_name: String(st.full_name || st.username),
          is_super_admin: false,
          photo_url: normalizeAvatarUrl(st.photo),
          class_name: String(st.student_class || ""),
          student_class: String(st.student_class || ""),
          specialisation: String(st.specialisation || ""),
          school_code: String(school.school_code),
          school_name: liveSchoolName,
        },
        school: legacySchoolPayload,
      });
      attachPortalCookie(res, token, req);
      return res;
    }

    if (explicitRole === "teacher") {
      const rows = await sql`
        SELECT local_id, username, password_hash, full_name, primary_class, classes_json, specialisations_json, photo
        FROM portal_teachers
        WHERE school_id = ${schoolId}::uuid AND LOWER(username) = LOWER(${username})
        LIMIT 1
      `;
      if (!rows.length) {
        return NextResponse.json({ ok: false, message: "Invalid teacher username or password." }, { status: 401 });
      }
      const tc = rows[0] as Record<string, any>;
      if (!verifyWerkzeugPassword(password, String(tc.password_hash || ""))) {
        return NextResponse.json({ ok: false, message: "Invalid teacher username or password." }, { status: 401 });
      }
      const token = signPortalSession({
        schoolId,
        schoolCode: String(school.school_code),
        role: "teacher",
        localId: Number(tc.local_id),
        username: String(tc.username),
        fullName: String(tc.full_name || tc.username),
      });
      const res = NextResponse.json({
        ok: true,
        role: "teacher",
        redirect: "/teacher",
        token,
        user: {
          id: Number(tc.local_id),
          local_id: Number(tc.local_id),
          role: "teacher",
          username: String(tc.username),
          full_name: String(tc.full_name || tc.username),
          is_super_admin: false,
          photo_url: normalizeAvatarUrl(tc.photo),
          primary_class: String(tc.primary_class || ""),
          assigned_classes: Array.isArray(tc.classes_json) ? tc.classes_json : [],
          school_code: String(school.school_code),
          school_name: liveSchoolName,
        },
        school: legacySchoolPayload,
      });
      attachPortalCookie(res, token, req);
      return res;
    }

    // Role === "admin": match offline exam.db admin username/password OR CogniTara Cloud school owner email/password
    const adminRows = await sql`
      SELECT local_id, username, full_name, is_superadmin, photo, password_hash
      FROM portal_admins
      WHERE school_id = ${schoolId}::uuid AND LOWER(username) = LOWER(${username})
      LIMIT 1
    `;
    let authedAdmin: {
      localId: number;
      username: string;
      fullName: string;
      isSuper: boolean;
      photoUrl: string | null;
    } | null = null;
    if (adminRows.length) {
      const ad = adminRows[0] as Record<string, any>;
      if (verifyWerkzeugPassword(password, String(ad.password_hash || ""))) {
        const isSuper =
          Boolean(ad.is_superadmin) ||
          Boolean(schoolAdminUsername && String(ad.username || "").toLowerCase() === schoolAdminUsername.toLowerCase());
        const fullName = isSuper
          ? liveSchoolName
          : String(ad.full_name || "").trim() || String(ad.username);
        authedAdmin = {
          localId: Number(ad.local_id),
          username: String(ad.username),
          fullName,
          isSuper,
          photoUrl: normalizeAvatarUrl(ad.photo),
        };
      }
    }

    if (!authedAdmin) {
      const ownerRows = await sql`
        SELECT id, email, password_hash, full_name, status
        FROM users_hq
        WHERE id = ${String(school.owner_user_id)}::uuid AND LOWER(email) = LOWER(${username})
        LIMIT 1
      `;
      if (ownerRows.length) {
        const ow = ownerRows[0] as Record<string, any>;
        if (ow.status === "active" && verifyPassword(password, String(ow.password_hash || ""))) {
          authedAdmin = {
            localId: 0,
            username: String(ow.email),
            fullName: liveSchoolName,
            isSuper: true,
            photoUrl: null,
          };
        }
      }
    }

    if (!authedAdmin) {
      return NextResponse.json(
        { ok: false, message: "Invalid admin credentials. Use your offline portal admin username/password or your CogniTara Cloud owner email/password." },
        { status: 401 }
      );
    }

    const token = signPortalSession({
      schoolId,
      schoolCode: String(school.school_code),
      role: "admin",
      localId: authedAdmin.localId,
      username: authedAdmin.username,
      fullName: authedAdmin.fullName,
      isSuperAdmin: authedAdmin.isSuper,
    });
    const res = NextResponse.json({
      ok: true,
      role: "admin",
      redirect: "/admin",
      token,
      user: {
        id: authedAdmin.localId,
        local_id: authedAdmin.localId,
        role: "admin",
        username: authedAdmin.username,
        full_name: authedAdmin.fullName,
        is_super_admin: authedAdmin.isSuper,
        photo_url: authedAdmin.photoUrl,
        school_code: String(school.school_code),
        school_name: liveSchoolName,
      },
      school: legacySchoolPayload,
    });
    attachPortalCookie(res, token, req);
    return res;
  } catch (err) {
    console.error("Portal login error:", err);
    return NextResponse.json({ ok: false, message: "Sign in failed. Please try again." }, { status: 500 });
  }
}
