import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { requirePortalAccess } from "@/lib/portal-auth";
import { ensurePortalAuthoringSchema } from "@/lib/portal-schema";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ attemptId: string }> }
) {
  const gate = await requirePortalAccess(req, ["student"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  const { attemptId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(attemptId)) {
    return NextResponse.json({ ok: false, message: "Invalid attempt ID." }, { status: 400 });
  }

  await ensurePortalAuthoringSchema();
  const sql = getSql();
  const [rows, sRows] = await Promise.all([
    sql`
      SELECT a.id, a.exam_local_id, a.score, a.total, a.percentage, a.grade_label, a.grade_remark,
             a.submitted, a.results_released, a.completed_at, a.std_result_json, a.answers_json,
             e.name AS exam_name, e.exam_body, e.result_release_policy, e.results_released AS exam_results_released
      FROM portal_attempts a
      LEFT JOIN portal_exams e ON e.school_id = a.school_id AND e.local_id = a.exam_local_id
      WHERE a.id = ${attemptId}::uuid
        AND a.school_id = ${session.schoolId}::uuid
        AND a.student_local_id = ${session.localId}
      LIMIT 1
    `,
    sql`
      SELECT school_name, current_term, academic_session, allow_student_review
      FROM portal_school_settings
      WHERE school_id = ${session.schoolId}::uuid
      LIMIT 1
    `,
  ]);

  if (!rows.length) {
    return NextResponse.json({ ok: false, message: "Result record not found." }, { status: 404 });
  }
  const r = rows[0] as Record<string, any>;
  const released = Boolean(r.results_released) && (r.result_release_policy !== "withheld" || Boolean(r.exam_results_released));
  const examBody = String(r.exam_body || "").trim().toLowerCase();
  const schoolAllowsReview = sRows[0]?.allow_student_review !== false;
  const allowReview = released && schoolAllowsReview && examBody !== "jamb";

  let reviewItems: Array<{
    question_id: number;
    question_text: string;
    selected_option: string | null;
    correct_option: string;
    is_correct: boolean;
    explanation: string;
    options: { A: string; B: string; C: string; D: string };
  }> = [];

  if (allowReview && Number(r.exam_local_id) > 0) {
    const qRows = (await sql`
      SELECT local_id, question, option1, option2, option3, option4, answer, explanation
      FROM portal_questions
      WHERE school_id = ${session.schoolId}::uuid
        AND exam_local_id = ${Number(r.exam_local_id)}
      ORDER BY COALESCE(section_local_id, 0) ASC, display_order ASC, local_id ASC
    `) as Array<Record<string, any>>;

    const answersMap: Record<string, string> =
      r.answers_json && typeof r.answers_json === "object" && !Array.isArray(r.answers_json)
        ? (r.answers_json as Record<string, string>)
        : {};

    const resolveLetter = (val: string, opts: { A: string; B: string; C: string; D: string }): string | null => {
      const clean = String(val || "").trim();
      if (!clean) return null;
      const upper = clean.toUpperCase();
      if (["A", "B", "C", "D"].includes(upper)) return upper;
      if (upper === "OPTION1") return "A";
      if (upper === "OPTION2") return "B";
      if (upper === "OPTION3") return "C";
      if (upper === "OPTION4") return "D";
      for (const letter of ["A", "B", "C", "D"] as const) {
        if (opts[letter].trim().toLowerCase() === clean.toLowerCase()) return letter;
      }
      return null;
    };

    reviewItems = qRows.map((q) => {
      const opts = {
        A: String(q.option1 || ""),
        B: String(q.option2 || ""),
        C: String(q.option3 || ""),
        D: String(q.option4 || ""),
      };
      const rawAns = answersMap[String(q.local_id)] ?? "";
      const selectedLetter = resolveLetter(rawAns, opts);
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
    student: {
      full_name: session.fullName,
      username: session.username,
      student_class: session.studentClass || "",
    },
    school: {
      school_name: String(sRows[0]?.school_name || "CogniTara School"),
      current_term: String(sRows[0]?.current_term || "First Term"),
      academic_session: String(sRows[0]?.academic_session || "2026/2027"),
    },
    result: {
      attempt_id: String(r.id),
      exam_name: String(r.exam_name || "Examination"),
      exam_body: examBody,
      results_released: released,
      allow_review: allowReview,
      review_items: reviewItems,
      score: released ? Number(r.score || 0) : null,
      total: released ? Number(r.total || 0) : null,
      percentage: released ? Number(r.percentage || 0) : null,
      grade_label: released ? String(r.grade_label || "") : null,
      grade_remark: released ? String(r.grade_remark || "") : null,
      jamb_result: released ? r.std_result_json || null : null,
      completed_at: r.completed_at,
    },
  });
}
