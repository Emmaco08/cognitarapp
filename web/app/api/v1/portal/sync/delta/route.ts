import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { extractBearerOrCookieToken, resolveAuthenticatedAccount } from "@/lib/auth";
import { getPortalSessionFromRequest } from "@/lib/portal-auth";
import { exportOnlinePortalDelta } from "@/lib/portal-sync";
import { ensurePortalAuthoringSchema, ensurePortalCeSchema } from "@/lib/portal-schema";

export const dynamic = "force-dynamic";

async function resolveAdminSchoolId(req: NextRequest): Promise<string | null> {
  const cloudToken = extractBearerOrCookieToken(req);
  if (cloudToken) {
    const account = await resolveAuthenticatedAccount(cloudToken);
    if (account?.school?.id && account.school.status === "active") {
      return String(account.school.id);
    }
  }
  const portalSess = getPortalSessionFromRequest(req);
  if (portalSess && portalSess.role === "admin") {
    const sql = getSql();
    const sRows = await sql`SELECT status FROM schools WHERE id = ${portalSess.schoolId}::uuid LIMIT 1`;
    if (sRows.length && String(sRows[0].status || "") === "active") {
      return portalSess.schoolId;
    }
  }
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const schoolId = await resolveAdminSchoolId(req);
    if (!schoolId) {
      return NextResponse.json({ ok: false, message: "School admin sign-in required." }, { status: 401 });
    }
    const sql = getSql();
    const [clockRows, delta] = await Promise.all([
      sql`SELECT NOW() AS server_now`,
      exportOnlinePortalDelta(schoolId),
    ]);
    const exportedAt = clockRows[0]?.server_now
      ? new Date(clockRows[0].server_now).toISOString()
      : new Date().toISOString();
    return NextResponse.json({
      ok: true,
      exported_at: exportedAt,
      delta,
    });
  } catch (err) {
    console.error("Portal delta export error:", err);
    return NextResponse.json({ ok: false, message: "Could not export online portal changes." }, { status: 500 });
  }
}

function parseLocalIds(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const out: number[] = [];
  for (const item of raw) {
    const n = Number(item);
    if (Number.isInteger(n) && n > 0) out.push(n);
  }
  return Array.from(new Set(out));
}

export async function POST(req: NextRequest) {
  try {
    const schoolId = await resolveAdminSchoolId(req);
    if (!schoolId) {
      return NextResponse.json({ ok: false, message: "School admin sign-in required." }, { status: 401 });
    }
    await Promise.all([ensurePortalAuthoringSchema(), ensurePortalCeSchema()]);
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const attemptIds = Array.isArray(body?.attempt_ids)
      ? body.attempt_ids.map((x) => String(x || "").trim()).filter((x) => /^[0-9a-f-]{36}$/i.test(x))
      : [];
    const ceAttemptIds = Array.isArray(body?.ce_attempt_ids)
      ? body.ce_attempt_ids.map((x) => String(x || "").trim()).filter((x) => /^[0-9a-f-]{36}$/i.test(x))
      : [];
    const adminIds = parseLocalIds(body?.admin_local_ids);
    const examIds = parseLocalIds(body?.exam_local_ids);
    const questionIds = parseLocalIds(body?.question_local_ids);
    const teacherIds = parseLocalIds(body?.teacher_local_ids);
    const studentIds = parseLocalIds(body?.student_local_ids);
    const ceExamIds = parseLocalIds(body?.ce_exam_local_ids);
    const ceQuestionIds = parseLocalIds(body?.ce_question_local_ids);
    const ceStudentIds = parseLocalIds(body?.ce_student_local_ids);
    const markAllDelta = body?.mark_all_delta === true || body?.mark_all === true;

    const sql = getSql();
    let cutoffIso: string | null = null;
    if (typeof body?.exported_at === "string" && body.exported_at.trim()) {
      const parsedDate = new Date(body.exported_at.trim());
      if (!Number.isNaN(parsedDate.getTime())) {
        cutoffIso = parsedDate.toISOString();
      }
    }
    if (!cutoffIso) {
      const nowRows = await sql`SELECT NOW() AS server_now`;
      cutoffIso = nowRows[0]?.server_now
        ? new Date(nowRows[0].server_now).toISOString()
        : new Date().toISOString();
    }

    // 1. Acknowledge synced student exam attempts + Common Entrance attempts
    if (attemptIds.length > 0) {
      await sql`
        UPDATE portal_attempts
        SET synced_to_desktop = TRUE, updated_at = NOW()
        WHERE school_id = ${schoolId}::uuid AND id = ANY(${attemptIds}::uuid[])
      `;
    } else if (markAllDelta) {
      await sql`
        UPDATE portal_attempts
        SET synced_to_desktop = TRUE, updated_at = NOW()
        WHERE school_id = ${schoolId}::uuid
          AND origin = 'online'
          AND submitted = TRUE
          AND synced_to_desktop = FALSE
          AND COALESCE(completed_at, updated_at) <= ${cutoffIso}::timestamptz
      `;
    }

    if (ceAttemptIds.length > 0) {
      await sql`
        UPDATE portal_ce_attempts
        SET synced_to_desktop = TRUE, updated_at = NOW()
        WHERE school_id = ${schoolId}::uuid AND id = ANY(${ceAttemptIds}::uuid[])
      `;
    } else if (markAllDelta) {
      await sql`
        UPDATE portal_ce_attempts
        SET synced_to_desktop = TRUE, updated_at = NOW()
        WHERE school_id = ${schoolId}::uuid
          AND origin = 'online'
          AND synced_to_desktop = FALSE
          AND COALESCE(completed_at, updated_at) <= ${cutoffIso}::timestamptz
      `;
    }

    // 2. Clear created_online flags on acknowledged rows WITHOUT bumping updated_at
    if (adminIds.length > 0) {
      await sql`
        UPDATE portal_admins
        SET created_online = FALSE
        WHERE school_id = ${schoolId}::uuid
          AND local_id = ANY(${adminIds}::int[])
          AND updated_at <= ${cutoffIso}::timestamptz
      `;
    }
    if (examIds.length > 0) {
      await sql`
        UPDATE portal_exams
        SET created_online = FALSE
        WHERE school_id = ${schoolId}::uuid
          AND local_id = ANY(${examIds}::int[])
          AND updated_at <= ${cutoffIso}::timestamptz
      `;
    }
    if (questionIds.length > 0) {
      await sql`
        UPDATE portal_questions
        SET created_online = FALSE
        WHERE school_id = ${schoolId}::uuid
          AND local_id = ANY(${questionIds}::int[])
          AND updated_at <= ${cutoffIso}::timestamptz
      `;
    }
    if (teacherIds.length > 0) {
      await sql`
        UPDATE portal_teachers
        SET created_online = FALSE
        WHERE school_id = ${schoolId}::uuid
          AND local_id = ANY(${teacherIds}::int[])
          AND updated_at <= ${cutoffIso}::timestamptz
      `;
    }
    if (studentIds.length > 0) {
      await sql`
        UPDATE portal_students
        SET created_online = FALSE
        WHERE school_id = ${schoolId}::uuid
          AND local_id = ANY(${studentIds}::int[])
          AND updated_at <= ${cutoffIso}::timestamptz
      `;
    }
    if (ceExamIds.length > 0) {
      await sql`
        UPDATE portal_ce_exams
        SET created_online = FALSE
        WHERE school_id = ${schoolId}::uuid
          AND local_id = ANY(${ceExamIds}::int[])
          AND updated_at <= ${cutoffIso}::timestamptz
      `;
    }
    if (ceQuestionIds.length > 0) {
      await sql`
        UPDATE portal_ce_questions
        SET created_online = FALSE
        WHERE school_id = ${schoolId}::uuid
          AND local_id = ANY(${ceQuestionIds}::int[])
          AND updated_at <= ${cutoffIso}::timestamptz
      `;
    }
    if (ceStudentIds.length > 0) {
      await sql`
        UPDATE portal_ce_students
        SET created_online = FALSE
        WHERE school_id = ${schoolId}::uuid
          AND local_id = ANY(${ceStudentIds}::int[])
          AND updated_at <= ${cutoffIso}::timestamptz
      `;
    }

    if (markAllDelta) {
      await Promise.all([
        sql`
          UPDATE portal_admins
          SET created_online = FALSE
          WHERE school_id = ${schoolId}::uuid
            AND created_online = TRUE
            AND updated_at <= ${cutoffIso}::timestamptz
        `,
        sql`
          UPDATE portal_exams
          SET created_online = FALSE
          WHERE school_id = ${schoolId}::uuid
            AND created_online = TRUE
            AND updated_at <= ${cutoffIso}::timestamptz
        `,
        sql`
          UPDATE portal_questions
          SET created_online = FALSE
          WHERE school_id = ${schoolId}::uuid
            AND created_online = TRUE
            AND updated_at <= ${cutoffIso}::timestamptz
        `,
        sql`
          UPDATE portal_teachers
          SET created_online = FALSE
          WHERE school_id = ${schoolId}::uuid
            AND created_online = TRUE
            AND updated_at <= ${cutoffIso}::timestamptz
        `,
        sql`
          UPDATE portal_students
          SET created_online = FALSE
          WHERE school_id = ${schoolId}::uuid
            AND created_online = TRUE
            AND updated_at <= ${cutoffIso}::timestamptz
        `,
        sql`
          UPDATE portal_ce_exams
          SET created_online = FALSE
          WHERE school_id = ${schoolId}::uuid
            AND created_online = TRUE
            AND updated_at <= ${cutoffIso}::timestamptz
        `,
        sql`
          UPDATE portal_ce_sections
          SET created_online = FALSE
          WHERE school_id = ${schoolId}::uuid
            AND created_online = TRUE
            AND updated_at <= ${cutoffIso}::timestamptz
        `,
        sql`
          UPDATE portal_ce_question_groups
          SET created_online = FALSE
          WHERE school_id = ${schoolId}::uuid
            AND created_online = TRUE
            AND updated_at <= ${cutoffIso}::timestamptz
        `,
        sql`
          UPDATE portal_ce_questions
          SET created_online = FALSE
          WHERE school_id = ${schoolId}::uuid
            AND created_online = TRUE
            AND updated_at <= ${cutoffIso}::timestamptz
        `,
        sql`
          UPDATE portal_ce_students
          SET created_online = FALSE
          WHERE school_id = ${schoolId}::uuid
            AND created_online = TRUE
            AND updated_at <= ${cutoffIso}::timestamptz
        `,
      ]);
    }

    // 3. Advance schools.online_synced_at watermark to cutoffIso
    await sql`
      UPDATE schools
      SET online_synced_at = GREATEST(
        COALESCE(online_synced_at, '1970-01-01T00:00:00Z'::timestamptz),
        ${cutoffIso}::timestamptz
      )
      WHERE id = ${schoolId}::uuid
    `;

    return NextResponse.json({
      ok: true,
      synced_at: cutoffIso,
      marked: {
        attempts: attemptIds.length,
        ce_attempts: ceAttemptIds.length,
        admins: adminIds.length,
        exams: examIds.length,
        questions: questionIds.length,
        teachers: teacherIds.length,
        students: studentIds.length,
        ce_exams: ceExamIds.length,
        ce_questions: ceQuestionIds.length,
        ce_students: ceStudentIds.length,
        mark_all_delta: markAllDelta,
      },
    });
  } catch (err) {
    console.error("Portal delta mark synced error:", err);
    return NextResponse.json({ ok: false, message: "Could not acknowledge desktop sync." }, { status: 500 });
  }
}
