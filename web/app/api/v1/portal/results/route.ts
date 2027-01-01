import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { getTeacherExamAccess, hasPortalExamRole, requirePortalAccess } from "@/lib/portal-auth";
import { finalizePortalAttempt } from "@/lib/portal-grading";
import { recordPortalFeatureUsage } from "@/lib/usage-telemetry";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  void recordPortalFeatureUsage({
    schoolId: session.schoolId,
    featureKey: session.role === "admin" ? "results_export" : "teacher_analytics_progression",
    role: session.role,
    actorId: session.localId,
    userAgent: req.headers.get("user-agent"),
  });

  try {
    const examIdParam = req.nextUrl.searchParams.get("exam_id");
    const examLocalId = examIdParam ? Number(examIdParam) : null;
    const sql = getSql();

    const rows =
      session.role === "admin"
        ? examLocalId && Number.isInteger(examLocalId)
          ? await sql`
              SELECT a.id, a.exam_local_id, e.name AS exam_name, e.exam_class,
                     a.student_local_id, COALESCE(s.full_name, s.username, 'Student #' || a.student_local_id) AS student_name,
                     s.username AS student_username, s.student_class,
                     a.score, a.total, a.percentage, a.grade_label, a.grade_remark,
                     a.status, a.submitted, a.started_at, a.completed_at, a.warnings_count,
                     a.is_paused, a.results_released, a.origin, a.synced_to_desktop
              FROM portal_attempts a
              LEFT JOIN portal_exams e ON e.school_id = a.school_id AND e.local_id = a.exam_local_id
              LEFT JOIN portal_students s ON s.school_id = a.school_id AND s.local_id = a.student_local_id
              WHERE a.school_id = ${session.schoolId}::uuid AND a.exam_local_id = ${examLocalId}
              ORDER BY COALESCE(a.completed_at, a.started_at) DESC
              LIMIT 400
            `
          : await sql`
              SELECT a.id, a.exam_local_id, e.name AS exam_name, e.exam_class,
                     a.student_local_id, COALESCE(s.full_name, s.username, 'Student #' || a.student_local_id) AS student_name,
                     s.username AS student_username, s.student_class,
                     a.score, a.total, a.percentage, a.grade_label, a.grade_remark,
                     a.status, a.submitted, a.started_at, a.completed_at, a.warnings_count,
                     a.is_paused, a.results_released, a.origin, a.synced_to_desktop
              FROM portal_attempts a
              LEFT JOIN portal_exams e ON e.school_id = a.school_id AND e.local_id = a.exam_local_id
              LEFT JOIN portal_students s ON s.school_id = a.school_id AND s.local_id = a.student_local_id
              WHERE a.school_id = ${session.schoolId}::uuid
              ORDER BY COALESCE(a.completed_at, a.started_at) DESC
              LIMIT 400
            `
        : await (async () => {
            const { getAccessiblePortalExamIds } = await import("@/lib/portal-auth");
            const allowedIds = await getAccessiblePortalExamIds(sql, session.schoolId, session.localId, "co_teacher");
            if (!allowedIds.length) return [];
            return sql`
              SELECT a.id, a.exam_local_id, e.name AS exam_name, e.exam_class,
                     a.student_local_id, COALESCE(s.full_name, s.username, 'Student #' || a.student_local_id) AS student_name,
                     s.username AS student_username, s.student_class,
                     a.score, a.total, a.percentage, a.grade_label, a.grade_remark,
                     a.status, a.submitted, a.started_at, a.completed_at, a.warnings_count,
                     a.is_paused, a.results_released, a.origin, a.synced_to_desktop
              FROM portal_attempts a
              JOIN portal_exams e ON e.school_id = a.school_id AND e.local_id = a.exam_local_id
              LEFT JOIN portal_students s ON s.school_id = a.school_id AND s.local_id = a.student_local_id
              WHERE a.school_id = ${session.schoolId}::uuid
                AND e.local_id = ANY(${allowedIds}::int[])
                AND (${examLocalId && Number.isInteger(examLocalId) ? examLocalId : null}::int IS NULL OR a.exam_local_id = ${examLocalId && Number.isInteger(examLocalId) ? examLocalId : null}::int)
              ORDER BY COALESCE(a.completed_at, a.started_at) DESC
              LIMIT 400
            `;
          })();

    return NextResponse.json({ ok: true, results: rows });
  } catch (err) {
    console.error("Portal results GET error:", err);
    return NextResponse.json({ ok: false, message: "Could not load results." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const attemptId = String(body?.attempt_id || "").trim();
    const action = String(body?.action || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(attemptId)) {
      return NextResponse.json({ ok: false, message: "Invalid attempt ID." }, { status: 400 });
    }

    const sql = getSql();
    if (session.role === "teacher") {
      const attRows = (await sql`
        SELECT exam_local_id FROM portal_attempts
        WHERE id = ${attemptId}::uuid AND school_id = ${session.schoolId}::uuid
        LIMIT 1
      `) as Array<{ exam_local_id?: number | null }>;
      if (!attRows.length) {
        return NextResponse.json({ ok: false, message: "Attempt not found." }, { status: 404 });
      }
      const examRole = await getTeacherExamAccess(
        sql,
        session.schoolId,
        session.localId,
        Number(attRows[0].exam_local_id)
      );
      if (!hasPortalExamRole(examRole, "co_teacher")) {
        return NextResponse.json(
          { ok: false, message: "Only the exam owner, co-teacher, or administrator can perform this action." },
          { status: 403 }
        );
      }
    }
    if (action === "force_submit") {
      const graded = await finalizePortalAttempt({
        schoolId: session.schoolId,
        attemptId,
        autoSubmitted: true,
      });
      return NextResponse.json({ ok: true, graded, message: "Attempt force-submitted and graded." });
    }
    if (action === "toggle_release") {
      if (session.role === "teacher") {
        const stRows = await sql`
          SELECT allow_teacher_release FROM portal_school_settings
          WHERE school_id = ${session.schoolId}::uuid LIMIT 1
        `;
        if (stRows.length && stRows[0].allow_teacher_release === false) {
          return NextResponse.json(
            { ok: false, message: "School settings restrict result release changes to administrators." },
            { status: 403 }
          );
        }
      }
      const released = Boolean(body?.results_released);
      await sql`
        UPDATE portal_attempts
        SET results_released = ${released}, updated_at = NOW()
        WHERE id = ${attemptId}::uuid AND school_id = ${session.schoolId}::uuid
      `;
      return NextResponse.json({ ok: true, message: released ? "Score released to student." : "Score withheld." });
    }
    if (action === "reset_attempt") {
      const deleted = await sql`
        DELETE FROM portal_attempts
        WHERE id = ${attemptId}::uuid AND school_id = ${session.schoolId}::uuid
        RETURNING id
      `;
      if (!deleted.length) {
        return NextResponse.json({ ok: false, message: "Attempt not found." }, { status: 404 });
      }
      return NextResponse.json({ ok: true, message: "Attempt reset. The student can now retake this exam." });
    }
    if (action === "get_script") {
      const attRows = (await sql`
        SELECT a.id, a.exam_local_id, a.student_local_id, a.score, a.total, a.percentage,
               a.grade_label, a.grade_remark, a.answers_json, a.std_result_json, a.std_paper_json,
               a.question_order_json,
               a.submitted, a.completed_at, a.warnings_count, a.results_released,
               e.name AS exam_name, COALESCE(e.exam_body, '') AS exam_body,
               COALESCE(s.full_name, s.username, 'Student') AS student_name,
               s.student_class
        FROM portal_attempts a
        LEFT JOIN portal_exams e ON e.school_id = a.school_id AND e.local_id = a.exam_local_id
        LEFT JOIN portal_students s ON s.school_id = a.school_id AND s.local_id = a.student_local_id
        WHERE a.id = ${attemptId}::uuid AND a.school_id = ${session.schoolId}::uuid
        LIMIT 1
      `) as Array<Record<string, any>>;
      if (!attRows.length) {
        return NextResponse.json({ ok: false, message: "Attempt not found." }, { status: 404 });
      }
      const r = attRows[0];
      const answersMap: Record<string, string> =
        r.answers_json && typeof r.answers_json === "object" && !Array.isArray(r.answers_json)
          ? (r.answers_json as Record<string, string>)
          : {};
      const examBody = String(r.exam_body || "").trim().toLowerCase();
      let items: Array<{
        question_id: number | string;
        subject_name?: string;
        question_text: string;
        selected_option: string | null;
        correct_option: string;
        is_correct: boolean;
        explanation: string;
        options: Record<string, string>;
      }> = [];

      if (examBody && r.std_paper_json && Array.isArray(r.std_paper_json.questions)) {
        const stdQs = r.std_paper_json.questions as Array<Record<string, any>>;
        items = stdQs.map((q, idx) => {
          const qId = String(q.question_id ?? q.id ?? idx + 1);
          const optsObj: Record<string, string> = {};
          if (Array.isArray(q.options)) {
            for (const o of q.options) {
              const k = String(o?.key || "").trim().toUpperCase();
              if (k) optsObj[k] = String(o?.text ?? "");
            }
          }
          const sel = String(answersMap[qId] || "").trim().toUpperCase() || null;
          const cor = String(q.correct_option ?? q.answer ?? "A").trim().toUpperCase() || "A";
          return {
            question_id: qId,
            subject_name: String(q.subject_name || q.subject_code || "JAMB"),
            question_text: String(q.body ?? q.question_text ?? q.question ?? ""),
            selected_option: sel,
            correct_option: cor,
            is_correct: Boolean(sel && sel === cor),
            explanation: String(q.explanation || ""),
            options: optsObj,
          };
        });
      } else if (Number(r.exam_local_id) > 0) {
        const orderIds: number[] = Array.isArray(r.question_order_json)
          ? r.question_order_json.map((n: unknown) => Number(n)).filter((n: number) => Number.isFinite(n) && n > 0)
          : [];
        const qRows = (orderIds.length
          ? await sql`
              SELECT local_id, question, option1, option2, option3, option4, answer, explanation
              FROM portal_questions
              WHERE school_id = ${session.schoolId}::uuid
                AND exam_local_id = ${Number(r.exam_local_id)}
                AND local_id = ANY(${orderIds}::int[])
            `
          : await sql`
              SELECT local_id, question, option1, option2, option3, option4, answer, explanation
              FROM portal_questions
              WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${Number(r.exam_local_id)}
              ORDER BY COALESCE(section_local_id, 0) ASC, display_order ASC, local_id ASC
            `) as Array<Record<string, any>>;
        const orderedRows = orderIds.length
          ? orderIds
              .map((id) => qRows.find((q) => Number(q.local_id) === id))
              .filter((q): q is Record<string, any> => Boolean(q))
          : qRows;
        const resolveLetter = (val: string, opts: { A: string; B: string; C: string; D: string }): string | null => {
          const clean = String(val || "").trim();
          if (!clean) return null;
          for (const letter of ["A", "B", "C", "D"] as const) {
            if (opts[letter].trim() && opts[letter].trim().toLowerCase() === clean.toLowerCase()) return letter;
          }
          const upper = clean.toUpperCase();
          if (["A", "B", "C", "D"].includes(upper)) return upper;
          if (upper === "OPTION1") return "A";
          if (upper === "OPTION2") return "B";
          if (upper === "OPTION3") return "C";
          if (upper === "OPTION4") return "D";
          return null;
        };
        items = orderedRows.map((q) => {
          const opts = {
            A: String(q.option1 || ""),
            B: String(q.option2 || ""),
            C: String(q.option3 || ""),
            D: String(q.option4 || ""),
          };
          const selectedLetter = resolveLetter(answersMap[String(q.local_id)] ?? "", opts);
          const correctLetter = resolveLetter(String(q.answer || ""), opts) || "A";
          return {
            question_id: Number(q.local_id),
            question_text: String(q.question || ""),
            selected_option: selectedLetter,
            correct_option: correctLetter,
            is_correct: Boolean(selectedLetter && selectedLetter === correctLetter),
            explanation: String(q.explanation || ""),
            options: opts,
          };
        });
      }

      return NextResponse.json({
        ok: true,
        script: {
          attempt_id: String(r.id),
          exam_id: Number(r.exam_local_id || 0),
          exam_name: String(r.exam_name || "Examination"),
          exam_body: examBody,
          student_name: String(r.student_name || "Student"),
          student_class: String(r.student_class || ""),
          score: Number(r.score || 0),
          total: Number(r.total || items.length || 0),
          percentage: Number(r.percentage || 0),
          grade_label: String(r.grade_label || ""),
          warnings_count: Number(r.warnings_count || 0),
          jamb_result: r.std_result_json || null,
          items,
        },
      });
    }
    return NextResponse.json({ ok: false, message: "Unsupported action." }, { status: 400 });
  } catch (err) {
    console.error("Portal results POST error:", err);
    return NextResponse.json({ ok: false, message: "Action failed." }, { status: 500 });
  }
}
