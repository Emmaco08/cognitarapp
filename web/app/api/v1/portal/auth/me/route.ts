import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/auth";
import {
  attachPortalCookie,
  getPortalSessionFromRequest,
  getTeacherCeGrants,
  loadSchoolGate,
  requirePortalAccess,
  signPortalSession,
} from "@/lib/portal-auth";
import { hashWerkzeugPassword, verifyWerkzeugPassword } from "@/lib/werkzeug-password";
import { logPortalAudit } from "@/lib/portal-audit";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = getPortalSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ ok: false, authenticated: false }, { status: 200 });
  }
  const school = await loadSchoolGate(session.schoolId);
  if (!school || school.status !== "active") {
    return NextResponse.json({ ok: false, authenticated: false }, { status: 200 });
  }
  let teacherHasCeAccess = false;
  let teacherStudentRegMode = "disabled";
  let teachersCanReleaseResults = false;
  let ceGrantsCount = 0;
  let ceGrants: Awaited<ReturnType<typeof getTeacherCeGrants>> = [];
  let academicSession = "2026/2027";
  let currentTerm = "First Term";
  let schoolMotto = "";
  try {
    const sql = getSql();
    const [setRows, grants] = await Promise.all([
      sql`
        SELECT COALESCE(teacher_student_registration_mode, 'disabled') AS mode,
               COALESCE(teachers_can_release_results, FALSE) AS teachers_can_release,
               COALESCE(academic_session, '2026/2027') AS academic_session,
               COALESCE(current_term, 'First Term') AS current_term,
               COALESCE(school_motto, '') AS school_motto
        FROM portal_school_settings
        WHERE school_id = ${session.schoolId}::uuid
        LIMIT 1
      `,
      session.role === "teacher"
        ? getTeacherCeGrants(sql, session.schoolId, session.localId)
        : Promise.resolve([]),
    ]);
    teacherStudentRegMode = String(setRows[0]?.mode || "disabled");
    teachersCanReleaseResults = Boolean(setRows[0]?.teachers_can_release);
    academicSession = String(setRows[0]?.academic_session || "2026/2027");
    currentTerm = String(setRows[0]?.current_term || "First Term");
    schoolMotto = String(setRows[0]?.school_motto || "");
    ceGrants = grants;
    ceGrantsCount = grants.length;
    teacherHasCeAccess = grants.length > 0;
  } catch {
    // non-fatal fallback if schema not yet initialized
  }
  return NextResponse.json({
    ok: true,
    authenticated: true,
    session,
    school: {
      ...school,
      academic_session: academicSession,
      current_term: currentTerm,
      school_motto: schoolMotto,
    },
    teacher_has_ce_access: teacherHasCeAccess,
    ce_grants_count: ceGrantsCount,
    ce_grants: ceGrants,
    teacher_student_registration_mode: teacherStudentRegMode,
    teachers_can_release_results: teachersCanReleaseResults,
  });
}

export async function PATCH(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["student", "teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      return NextResponse.json({ ok: false, message: "Invalid JSON body." }, { status: 400 });
    }

    const sql = getSql();
    const action = String(body.action || "profile").trim().toLowerCase();

    if (action === "password") {
      const currentPassword = String(body.current_password || "");
      const newPassword = String(body.new_password || "");
      if (!currentPassword || !newPassword) {
        return NextResponse.json({ ok: false, message: "Enter your current and new passwords." }, { status: 400 });
      }
      if (newPassword.length < 8) {
        return NextResponse.json({ ok: false, message: "New password must be at least 8 characters." }, { status: 400 });
      }

      if (session.role === "student") {
        const rows = await sql`
          SELECT password_hash FROM portal_students
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
          LIMIT 1
        `;
        if (!rows.length || !verifyWerkzeugPassword(currentPassword, String(rows[0].password_hash || ""))) {
          return NextResponse.json({ ok: false, message: "Current password is incorrect." }, { status: 401 });
        }
        const nextHash = hashWerkzeugPassword(newPassword);
        await sql`
          UPDATE portal_students
          SET password_hash = ${nextHash}, created_online = TRUE, updated_at = NOW()
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
        `;
      } else if (session.role === "teacher") {
        const rows = await sql`
          SELECT password_hash FROM portal_teachers
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
          LIMIT 1
        `;
        if (!rows.length || !verifyWerkzeugPassword(currentPassword, String(rows[0].password_hash || ""))) {
          return NextResponse.json({ ok: false, message: "Current password is incorrect." }, { status: 401 });
        }
        const nextHash = hashWerkzeugPassword(newPassword);
        await sql`
          UPDATE portal_teachers
          SET password_hash = ${nextHash}, created_online = TRUE, updated_at = NOW()
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
        `;
      } else if (session.localId > 0) {
        const rows = await sql`
          SELECT password_hash FROM portal_admins
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
          LIMIT 1
        `;
        if (!rows.length || !verifyWerkzeugPassword(currentPassword, String(rows[0].password_hash || ""))) {
          return NextResponse.json({ ok: false, message: "Current password is incorrect." }, { status: 401 });
        }
        const nextHash = hashWerkzeugPassword(newPassword);
        await sql`
          UPDATE portal_admins
          SET password_hash = ${nextHash}, updated_at = NOW()
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
        `;
      } else {
        const rows = await sql`
          SELECT id, password_hash FROM users_hq
          WHERE LOWER(email) = LOWER(${session.username})
          LIMIT 1
        `;
        if (!rows.length || !verifyPassword(currentPassword, String(rows[0].password_hash || ""))) {
          return NextResponse.json({ ok: false, message: "Current password is incorrect." }, { status: 401 });
        }
        const nextHash = hashPassword(newPassword);
        await sql`
          UPDATE users_hq SET password_hash = ${nextHash}, updated_at = NOW()
          WHERE id = ${String(rows[0].id)}::uuid
        `;
      }

      await logPortalAudit({
        schoolId: session.schoolId,
        actorRole: session.role,
        actorUsername: session.username,
        action: "Updated account password",
        details: "Changed via CogniTara Mobile",
      });

      return NextResponse.json({ ok: true, message: "Password updated." });
    }

    // Update display name
    const fullName = String(body.full_name || "").trim().slice(0, 140);
    if (fullName.length < 2) {
      return NextResponse.json({ ok: false, message: "Enter a display name of at least 2 characters." }, { status: 400 });
    }

    if (session.role === "student") {
      await sql`
        UPDATE portal_students
        SET full_name = ${fullName}, created_online = TRUE, updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
      `;
    } else if (session.role === "teacher") {
      await sql`
        UPDATE portal_teachers
        SET full_name = ${fullName}, created_online = TRUE, updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
      `;
    } else if (session.localId === 0) {
      await sql`
        UPDATE users_hq SET full_name = ${fullName}, updated_at = NOW()
        WHERE LOWER(email) = LOWER(${session.username})
      `;
    }

    const updatedPayload = {
      schoolId: session.schoolId,
      schoolCode: session.schoolCode,
      role: session.role,
      localId: session.localId,
      username: session.username,
      fullName,
      studentClass: session.studentClass,
      specialisation: session.specialisation,
    };
    const token = signPortalSession(updatedPayload);
    const res = NextResponse.json({
      ok: true,
      token,
      session: updatedPayload,
      message: "Profile updated.",
    });
    attachPortalCookie(res, token, req);
    return res;
  } catch (err) {
    console.error("Portal auth/me PATCH error:", err);
    return NextResponse.json({ ok: false, message: "Could not update account right now." }, { status: 500 });
  }
}
