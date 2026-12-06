import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { getPortalSessionFromRequest, getTeacherCeGrants, loadSchoolGate } from "@/lib/portal-auth";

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
  let ceGrantsCount = 0;
  try {
    const sql = getSql();
    const [setRows, grants] = await Promise.all([
      sql`
        SELECT COALESCE(teacher_student_registration_mode, 'disabled') AS mode
        FROM portal_school_settings
        WHERE school_id = ${session.schoolId}::uuid
        LIMIT 1
      `,
      session.role === "teacher"
        ? getTeacherCeGrants(sql, session.schoolId, session.localId)
        : Promise.resolve([]),
    ]);
    teacherStudentRegMode = String(setRows[0]?.mode || "disabled");
    ceGrantsCount = grants.length;
    teacherHasCeAccess = grants.length > 0;
  } catch {
    // non-fatal fallback if schema not yet initialized
  }
  return NextResponse.json({
    ok: true,
    authenticated: true,
    session,
    school,
    teacher_has_ce_access: teacherHasCeAccess,
    ce_grants_count: ceGrantsCount,
    teacher_student_registration_mode: teacherStudentRegMode,
  });
}
