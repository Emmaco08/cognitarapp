import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { extractBearerOrCookieToken, resolveAuthenticatedAccount } from "@/lib/auth";
import { ensureSchoolCode, getPortalSessionFromRequest, loadSchoolGate } from "@/lib/portal-auth";

export const dynamic = "force-dynamic";

async function resolveAdminSchoolId(req: NextRequest): Promise<{ schoolId: string; actor: string } | null> {
  // 1. Check CogniTara Cloud session (Web /dashboard or Desktop Bearer token)
  const cloudToken = extractBearerOrCookieToken(req);
  if (cloudToken) {
    const account = await resolveAuthenticatedAccount(cloudToken);
    if (account?.school?.id && account.school.status === "active") {
      return { schoolId: String(account.school.id), actor: String(account.user.email || "owner") };
    }
  }
  // 2. Check Portal Admin session (portal.cognitara.net/admin)
  const portalSess = getPortalSessionFromRequest(req);
  if (portalSess && portalSess.role === "admin") {
    const sql = getSql();
    const sRows = await sql`SELECT status FROM schools WHERE id = ${portalSess.schoolId}::uuid LIMIT 1`;
    if (sRows.length && String(sRows[0].status || "") === "active") {
      return { schoolId: portalSess.schoolId, actor: portalSess.username };
    }
  }
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const auth = await resolveAdminSchoolId(req);
    if (!auth) {
      return NextResponse.json({ ok: false, error: "unauthorized", message: "School admin sign-in required." }, { status: 401 });
    }

    const schoolId = auth.schoolId;
    const schoolCode = await ensureSchoolCode(schoolId);
    const school = await loadSchoolGate(schoolId);
    if (!school) {
      return NextResponse.json({ ok: false, message: "School not found." }, { status: 404 });
    }

    const sql = getSql();
    const syncedAtIso = school.online_synced_at ? new Date(school.online_synced_at).toISOString() : null;
    const [countsRows, recentOnlineExams, backupRows, settingsRows] = await Promise.all([
      sql`
        SELECT
          (SELECT COUNT(*)::int FROM portal_admins WHERE school_id = ${schoolId}::uuid) AS admins,
          (SELECT COUNT(*)::int FROM portal_teachers WHERE school_id = ${schoolId}::uuid) AS teachers,
          (SELECT COUNT(*)::int FROM portal_students WHERE school_id = ${schoolId}::uuid) AS students,
          (SELECT COUNT(*)::int FROM portal_students WHERE school_id = ${schoolId}::uuid AND status = 'pending') AS pending_students,
          (SELECT COUNT(*)::int FROM portal_exams WHERE school_id = ${schoolId}::uuid AND deactivated = FALSE) AS exams,
          (SELECT COUNT(*)::int FROM portal_exams WHERE school_id = ${schoolId}::uuid AND active = TRUE AND deactivated = FALSE) AS active_exams,
          (SELECT COUNT(*)::int FROM portal_attempts WHERE school_id = ${schoolId}::uuid AND submitted = FALSE) AS live_sittings,
          (SELECT COUNT(*)::int FROM portal_questions WHERE school_id = ${schoolId}::uuid) AS questions,
          (SELECT COUNT(*)::int FROM portal_attempts WHERE school_id = ${schoolId}::uuid AND origin = 'online' AND submitted = TRUE) AS online_submissions,
          (SELECT COUNT(*)::int FROM portal_attempts WHERE school_id = ${schoolId}::uuid AND origin = 'online' AND submitted = TRUE AND synced_to_desktop = FALSE) AS unsynced_submissions,
          (SELECT COUNT(*)::int FROM portal_exams WHERE school_id = ${schoolId}::uuid AND (created_online = TRUE OR (${syncedAtIso}::timestamptz IS NOT NULL AND updated_at > ${syncedAtIso}::timestamptz))) AS online_created_exams,
          (SELECT COUNT(*)::int FROM portal_questions WHERE school_id = ${schoolId}::uuid AND (created_online = TRUE OR (${syncedAtIso}::timestamptz IS NOT NULL AND updated_at > ${syncedAtIso}::timestamptz))) AS online_created_questions,
          (SELECT COUNT(*)::int FROM portal_teachers WHERE school_id = ${schoolId}::uuid AND (created_online = TRUE OR (${syncedAtIso}::timestamptz IS NOT NULL AND updated_at > ${syncedAtIso}::timestamptz))) AS online_created_teachers,
          (SELECT COUNT(*)::int FROM portal_students WHERE school_id = ${schoolId}::uuid AND (created_online = TRUE OR (${syncedAtIso}::timestamptz IS NOT NULL AND updated_at > ${syncedAtIso}::timestamptz))) AS online_created_students
      `,
      sql`
        SELECT
          e.local_id,
          e.name,
          e.exam_class,
          e.active,
          e.updated_at,
          (SELECT COUNT(*)::int FROM portal_questions q
           WHERE q.school_id = e.school_id AND q.exam_local_id = e.local_id
             AND (q.created_online = TRUE OR (${syncedAtIso}::timestamptz IS NOT NULL AND q.updated_at > ${syncedAtIso}::timestamptz))) AS online_questions_count,
          (SELECT COUNT(*)::int FROM portal_questions q
           WHERE q.school_id = e.school_id AND q.exam_local_id = e.local_id) AS total_questions_count
        FROM portal_exams e
        WHERE e.school_id = ${schoolId}::uuid
          AND (
            e.created_online = TRUE
            OR (${syncedAtIso}::timestamptz IS NOT NULL AND e.updated_at > ${syncedAtIso}::timestamptz)
            OR EXISTS (
              SELECT 1 FROM portal_questions q
              WHERE q.school_id = e.school_id AND q.exam_local_id = e.local_id
                AND (q.created_online = TRUE OR (${syncedAtIso}::timestamptz IS NOT NULL AND q.updated_at > ${syncedAtIso}::timestamptz))
            )
          )
        ORDER BY e.updated_at DESC
        LIMIT 6
      `,
      sql`
        SELECT id, filename, label, raw_size_bytes, compressed_bytes, created_at
        FROM cloud_exam_backups
        WHERE school_id = ${schoolId}::uuid
        ORDER BY created_at DESC
        LIMIT 5
      `,
      sql`
        SELECT school_name, school_motto, academic_session, current_term, classes_json
        FROM portal_school_settings
        WHERE school_id = ${schoolId}::uuid
        LIMIT 1
      `,
    ]);

    const c = (countsRows[0] || {}) as Record<string, number>;
    const pset = (settingsRows[0] || null) as Record<string, any> | null;
    const onlineExams = Number(c.online_created_exams || 0);
    const onlineQuestions = Number(c.online_created_questions || 0);
    const onlineTeachers = Number(c.online_created_teachers || 0);
    const onlineStudents = Number(c.online_created_students || 0);
    const unsyncedSubs = Number(c.unsynced_submissions || 0);

    return NextResponse.json({
      ok: true,
      school: {
        ...school,
        school_code: schoolCode,
        portal_school_name: pset?.school_name || school.school_name,
        school_motto: pset?.school_motto || "",
        academic_session: pset?.academic_session || "2026/2027",
        current_term: pset?.current_term || "First Term",
        classes: Array.isArray(pset?.classes_json) ? pset.classes_json : [],
      },
      portal_url: `https://portal.cognitara.net/s/${schoolCode}`,
      fallback_portal_url: `https://portal.cognitara.net/?school=${encodeURIComponent(schoolCode)}`,
      counts: {
        admins: Number(c.admins || 0),
        teachers: Number(c.teachers || 0),
        students: Number(c.students || 0),
        pending_students: Number(c.pending_students || 0),
        exams: Number(c.exams || 0),
        active_exams: Number(c.active_exams || 0),
        live_sittings: Number(c.live_sittings || 0),
        live_sittings_count: Number(c.live_sittings || 0),
        questions: Number(c.questions || 0),
        online_submissions: Number(c.online_submissions || 0),
        unsynced_submissions: unsyncedSubs,
        online_created_exams: onlineExams,
        online_created_questions: onlineQuestions,
        online_created_teachers: onlineTeachers,
        online_created_students: onlineStudents,
        pullable_total: onlineExams + onlineQuestions + onlineTeachers + onlineStudents + unsyncedSubs,
      },
      recent_changes: recentOnlineExams.map((row: Record<string, any>) => ({
        local_id: Number(row.local_id || 0),
        name: String(row.name || ""),
        exam_class: String(row.exam_class || ""),
        active: Boolean(row.active),
        online_questions_count: Number(row.online_questions_count || 0),
        total_questions_count: Number(row.total_questions_count || 0),
        updated_at: row.updated_at || null,
      })),
      backups: backupRows,
    });
  } catch (err) {
    console.error("Portal control GET error:", err);
    return NextResponse.json({ ok: false, message: "Could not load online portal status." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await resolveAdminSchoolId(req);
    if (!auth) {
      return NextResponse.json({ ok: false, error: "unauthorized", message: "School admin sign-in required." }, { status: 401 });
    }
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      return NextResponse.json({ ok: false, message: "Invalid JSON payload." }, { status: 400 });
    }

    const school = await loadSchoolGate(auth.schoolId);
    if (!school) {
      return NextResponse.json({ ok: false, message: "School not found." }, { status: 404 });
    }

    const rawPortal =
      typeof body.online_portal_enabled === "boolean"
        ? body.online_portal_enabled
        : typeof body.portal_enabled === "boolean"
        ? body.portal_enabled
        : undefined;
    const rawTeachers =
      typeof body.online_teachers_enabled === "boolean"
        ? body.online_teachers_enabled
        : typeof body.allow_teacher_login === "boolean"
        ? body.allow_teacher_login
        : undefined;
    const rawStudents =
      typeof body.online_students_enabled === "boolean"
        ? body.online_students_enabled
        : typeof body.allow_student_login === "boolean"
        ? body.allow_student_login
        : undefined;
    const rawNotice =
      typeof body.online_portal_notice === "string"
        ? body.online_portal_notice
        : typeof body.school_notice === "string"
        ? body.school_notice
        : undefined;

    const nextPortal = rawPortal !== undefined ? rawPortal : school.online_portal_enabled;
    let nextTeachers = rawTeachers !== undefined ? rawTeachers : school.online_teachers_enabled;
    let nextStudents = rawStudents !== undefined ? rawStudents : school.online_students_enabled;
    const nextNotice = rawNotice !== undefined ? rawNotice.trim().slice(0, 280) : school.online_portal_notice;

    // Smart convenience: when turning Master ON from OFF and both sub-toggles were OFF, enable teachers & students cleanly unless caller explicitly passed them
    if (
      rawPortal === true &&
      !school.online_portal_enabled &&
      rawTeachers === undefined &&
      rawStudents === undefined &&
      !nextTeachers &&
      !nextStudents
    ) {
      nextTeachers = true;
      nextStudents = true;
    }

    const sql = getSql();
    await sql`
      UPDATE schools
      SET online_portal_enabled = ${nextPortal},
          online_teachers_enabled = ${nextTeachers},
          online_students_enabled = ${nextStudents},
          online_portal_notice = ${nextNotice},
          updated_at = NOW()
      WHERE id = ${auth.schoolId}::uuid
    `;

    const updated = await loadSchoolGate(auth.schoolId);
    return NextResponse.json({
      ok: true,
      school: updated,
      message: nextPortal
        ? "Online Exam Portal settings updated."
        : "Online Exam Portal switched OFF.",
    });
  } catch (err) {
    console.error("Portal control PATCH error:", err);
    return NextResponse.json({ ok: false, message: "Could not update online portal controls." }, { status: 500 });
  }
}
