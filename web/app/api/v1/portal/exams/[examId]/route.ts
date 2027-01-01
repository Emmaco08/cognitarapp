import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import {
  ExamAccessRole,
  getTeacherExamAccess,
  hasPortalExamRole,
  requirePortalAccess,
} from "@/lib/portal-auth";
import { logPortalAudit } from "@/lib/portal-audit";
import { isStudentAnswerCorrect } from "@/lib/portal-grading";
import {
  buildSpecialisationsByClass,
  ensurePortalAuthoringSchema,
  normalizeCalculatorType,
  sanitizePortalImageData,
} from "@/lib/portal-schema";
import { normalizeMix } from "@/lib/question-balancer";

export const dynamic = "force-dynamic";

async function loadOwnedExam(
  schoolId: string,
  examLocalId: number,
  role: string,
  localId: number,
  minRole: ExamAccessRole = "editor"
) {
  const sql = getSql();
  const rows = await sql`
    SELECT e.*, t.full_name AS teacher_name
    FROM portal_exams e
    LEFT JOIN portal_teachers t ON t.school_id = e.school_id AND t.local_id = e.teacher_local_id
    WHERE e.school_id = ${schoolId}::uuid AND e.local_id = ${examLocalId}
    LIMIT 1
  `;
  if (!rows.length) return { ok: false as const, status: 404, message: "Examination not found." };
  const exam = rows[0] as Record<string, any>;
  if (role === "admin") {
    return { ok: true as const, exam, accessRole: "admin" as const };
  }
  const accessRole = await getTeacherExamAccess(sql, schoolId, localId, examLocalId);
  if (!hasPortalExamRole(accessRole, minRole)) {
    return {
      ok: false as const,
      status: 403,
      message: "You do not have permission to manage this examination.",
    };
  }
  return { ok: true as const, exam, accessRole: accessRole! };
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ examId: string }> }
) {
  const gate = await requirePortalAccess(req, ["admin", "teacher"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  const { examId } = await context.params;
  const examLocalId = Number(examId);
  if (!Number.isInteger(examLocalId)) {
    return NextResponse.json({ ok: false, message: "Invalid exam ID." }, { status: 400 });
  }

  await ensurePortalAuthoringSchema();
  const check = await loadOwnedExam(session.schoolId, examLocalId, session.role, session.localId, "editor");
  if (!check.ok) return NextResponse.json({ ok: false, message: check.message }, { status: check.status });
  const isEditorOnly = check.accessRole === "editor";

  const sql = getSql();
  const [rawSections, groups, questions, rawAttempts, settingsRows, teacherRows, studentSpecRows, collaborators] = await Promise.all([
    sql`
      SELECT local_id, section_name, questions_to_show, randomize, section_order, active
      FROM portal_exam_sections
      WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examLocalId}
      ORDER BY section_order ASC, local_id ASC
    `,
    sql`
      SELECT local_id, section_local_id, group_name, group_type, group_content, instruction_text, group_image_data, display_order
      FROM portal_exam_groups
      WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examLocalId}
      ORDER BY display_order ASC, local_id ASC
    `,
    sql`
      SELECT local_id, section_local_id, group_local_id, question, option1, option2, option3, option4,
             answer, explanation, image_data, display_order, mandatory, COALESCE(difficulty, 'medium') AS difficulty
      FROM portal_questions
      WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examLocalId}
      ORDER BY display_order ASC, local_id ASC
    `,
    isEditorOnly
      ? Promise.resolve([])
      : sql`
          SELECT a.id, a.student_local_id, a.score, a.total, a.percentage, a.grade_label, a.grade_remark,
                 a.status, a.submitted, a.started_at, a.completed_at, a.warnings_count,
                 a.is_paused, a.results_released, a.answers_json, a.time_spent_seconds,
                 s.full_name AS student_name, s.username AS student_username, s.student_class
          FROM portal_attempts a
          LEFT JOIN portal_students s ON s.school_id = a.school_id AND s.local_id = a.student_local_id
          WHERE a.school_id = ${session.schoolId}::uuid AND a.exam_local_id = ${examLocalId}
          ORDER BY a.submitted DESC, a.percentage DESC, a.started_at DESC
        `,
    sql`SELECT classes_json, anti_cheating_profile, max_warnings FROM portal_school_settings WHERE school_id = ${session.schoolId}::uuid LIMIT 1`,
    session.role === "teacher"
      ? sql`
          SELECT local_id, classes_json, specialisations_json, specialisations_by_class_json
          FROM portal_teachers
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
          LIMIT 1
        `
      : Promise.resolve([]),
    sql`
      SELECT DISTINCT student_class, specialisation
      FROM portal_students
      WHERE school_id = ${session.schoolId}::uuid AND status = 'approved' AND specialisation <> ''
    `,
    sql`
      SELECT c.sync_uid, c.exam_local_id, c.teacher_local_id, c.access_role, c.granted_by, c.updated_at,
             t.full_name AS teacher_name, t.username AS teacher_username
      FROM portal_exam_collaborators c
      LEFT JOIN portal_teachers t ON t.school_id = c.school_id AND t.local_id = c.teacher_local_id
      WHERE c.school_id = ${session.schoolId}::uuid
        AND c.exam_local_id = ${examLocalId}
        AND c.deleted_at IS NULL
      ORDER BY c.updated_at DESC
    `,
  ]);
  const attempts = rawAttempts;

  // Exact offline parity: if an older exam has 0 sections, auto-create its ready default section
  let sections = rawSections as Record<string, any>[];
  if (sections.length === 0) {
    const maxSecRows = await sql`
      SELECT GREATEST(300000, COALESCE(MAX(local_id), 300000))::int AS max_id
      FROM portal_exam_sections WHERE school_id = ${session.schoolId}::uuid
    `;
    const newSecId = Number(maxSecRows[0]?.max_id || 300000) + 1;
    const defaultSecName = `${String(check.exam.subject_tag || "General").trim() || "General"} Questions`;
    await sql`
      INSERT INTO portal_exam_sections (
        school_id, local_id, exam_local_id, section_name, questions_to_show, randomize, section_order, active
      ) VALUES (
        ${session.schoolId}::uuid, ${newSecId}, ${examLocalId}, ${defaultSecName}, 0, TRUE, 1, TRUE
      )
    `;
    if ((questions as Record<string, any>[]).some((q) => q.section_local_id == null)) {
      await sql`
        UPDATE portal_questions
        SET section_local_id = ${newSecId}
        WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examLocalId} AND section_local_id IS NULL
      `;
      for (const q of questions as Record<string, any>[]) {
        if (q.section_local_id == null) q.section_local_id = newSecId;
      }
    }
    sections = [
      {
        local_id: newSecId,
        section_name: defaultSecName,
        questions_to_show: 0,
        randomize: true,
        section_order: 1,
        active: true,
      },
    ];
  }

  // Enrich each section with live question_count and group_count (exact match to offline teacher_exam_settings)
  const qCountBySec = new Map<number, number>();
  for (const q of questions as Record<string, any>[]) {
    if (q.section_local_id != null) {
      const sid = Number(q.section_local_id);
      qCountBySec.set(sid, (qCountBySec.get(sid) || 0) + 1);
    }
  }
  const gCountBySec = new Map<number, number>();
  for (const g of groups as Record<string, any>[]) {
    if (g.section_local_id != null) {
      const sid = Number(g.section_local_id);
      gCountBySec.set(sid, (gCountBySec.get(sid) || 0) + 1);
    }
  }
  const enrichedSections = (sections as Record<string, any>[]).map((s) => ({
    ...s,
    local_id: Number(s.local_id),
    section_name: String(s.section_name || "Section"),
    questions_to_show: Number(s.questions_to_show || 0),
    randomize: Boolean(s.randomize),
    active: s.active !== false,
    question_count: qCountBySec.get(Number(s.local_id)) || 0,
    group_count: gCountBySec.get(Number(s.local_id)) || 0,
  }));

  const completed = (attempts as Record<string, any>[]).filter((a) => a.submitted);
  const activeNow = (attempts as Record<string, any>[]).filter((a) => !a.submitted);

  // Per-question difficulty & section accuracy
  const sectionMap = new Map<number, string>();
  for (const s of enrichedSections) {
    sectionMap.set(Number(s.local_id), String(s.section_name || "Section"));
  }

  const questionStats = (questions as Record<string, any>[]).map((q) => {
    let answered = 0;
    let wrong = 0;
    for (const att of completed) {
      const ansObj = att.answers_json && typeof att.answers_json === "object" ? att.answers_json : {};
      const given = ansObj[String(q.local_id)];
      if (given !== undefined && given !== null && String(given).trim() !== "") {
        answered++;
        if (
          !isStudentAnswerCorrect(String(given), {
            answer: String(q.answer || ""),
            option1: String(q.option1 || ""),
            option2: String(q.option2 || ""),
            option3: String(q.option3 || ""),
            option4: String(q.option4 || ""),
          })
        ) {
          wrong++;
        }
      }
    }
    const errorRate = answered > 0 ? Math.round((wrong / answered) * 100) : 0;
    return {
      local_id: Number(q.local_id),
      question: String(q.question || ""),
      section_name: q.section_local_id ? sectionMap.get(Number(q.section_local_id)) || "General" : "General",
      answered_count: answered,
      error_rate: errorRate,
      difficulty: errorRate >= 60 ? "Very Hard" : errorRate >= 35 ? "Moderate" : "Accessible",
    };
  });

  // Grade buckets
  const gradeBuckets: Record<string, number> = { A: 0, B: 0, C: 0, D: 0, F: 0 };
  for (const a of completed) {
    const pct = Number(a.percentage || 0);
    const g = String(a.grade_label || "").trim().toUpperCase()[0];
    if (g && gradeBuckets[g] !== undefined) gradeBuckets[g]++;
    else if (pct >= 75) gradeBuckets.A++;
    else if (pct >= 65) gradeBuckets.B++;
    else if (pct >= 55) gradeBuckets.C++;
    else if (pct >= 45) gradeBuckets.D++;
    else gradeBuckets.F++;
  }

  // Section accuracy
  const secStatsMap = new Map<string, { name: string; total: number; wrong: number; qCount: number }>();
  for (const qs of questionStats) {
    const cur = secStatsMap.get(qs.section_name) || { name: qs.section_name, total: 0, wrong: 0, qCount: 0 };
    cur.qCount++;
    cur.total += qs.answered_count;
    cur.wrong += Math.round((qs.error_rate / 100) * qs.answered_count);
    secStatsMap.set(qs.section_name, cur);
  }
  const sectionAccuracy = Array.from(secStatsMap.values()).map((s) => ({
    name: s.name,
    questions: s.qCount,
    accuracy: s.total > 0 ? Math.round(((s.total - s.wrong) / s.total) * 100) : 0,
  }));

  const scores = completed.map((a) => Number(a.percentage || 0));
  const avgScore = scores.length ? Math.round((scores.reduce((x, y) => x + y, 0) / scores.length) * 10) / 10 : 0;
  const passCount = scores.filter((s) => s >= 50).length;
  const passRate = scores.length ? Math.round((passCount / scores.length) * 1000) / 10 : 0;
  const minScore = scores.length ? Math.min(...scores) : 0;
  const maxScore = scores.length ? Math.max(...scores) : 0;

  const schoolClasses: string[] =
    Array.isArray(settingsRows[0]?.classes_json) && settingsRows[0].classes_json.length
      ? settingsRows[0].classes_json
      : ["JSS 1", "JSS 2", "JSS 3", "SS 1", "SS 2", "SS 3"];
  const tc = (teacherRows[0] || null) as Record<string, any> | null;
  const teacherClasses: string[] =
    tc && Array.isArray(tc.classes_json) && tc.classes_json.length ? tc.classes_json : schoolClasses;
  const effectiveClasses = session.role === "teacher" ? teacherClasses : schoolClasses;
  if (check.exam.exam_class && !effectiveClasses.includes(String(check.exam.exam_class))) {
    effectiveClasses.unshift(String(check.exam.exam_class));
  }
  const specialisationsByClass = buildSpecialisationsByClass({
    classes: effectiveClasses,
    teacherSpecByClass:
      tc && tc.specialisations_by_class_json && typeof tc.specialisations_by_class_json === "object"
        ? tc.specialisations_by_class_json
        : null,
    teacherSpecs: tc && Array.isArray(tc.specialisations_json) ? tc.specialisations_json : [],
    studentSpecsByClass: studentSpecRows as Array<{ student_class?: string; specialisation?: string }>,
  });
  if (check.exam.exam_class && check.exam.specialisation) {
    const clsKey = String(check.exam.exam_class);
    const spVal = String(check.exam.specialisation);
    if (!specialisationsByClass[clsKey]) specialisationsByClass[clsKey] = [spVal];
    else if (!specialisationsByClass[clsKey].includes(spVal)) specialisationsByClass[clsKey].push(spVal);
  }

  const { listPortalSubjects } = await import("@/lib/subject-catalog");
  const allPortalSubjects = await listPortalSubjects(session.schoolId, true, false);
  const activeSubjects = allPortalSubjects.filter((s) => s.active);
  const examSubjLid = check.exam.subject_local_id != null ? Number(check.exam.subject_local_id) : null;
  const currentArchivedSubject =
    examSubjLid && !activeSubjects.some((s) => s.local_id === examSubjLid)
      ? allPortalSubjects.find((s) => s.local_id === examSubjLid) || null
      : null;

  return NextResponse.json({
    ok: true,
    access_role: check.accessRole,
    exam: {
      ...check.exam,
      access_role: check.accessRole,
      calculator_type: normalizeCalculatorType(check.exam.calculator_type),
    },
    collaborators,
    sections: enrichedSections,
    groups,
    questions,
    attempts,
    active_count: activeNow.length,
    classes: effectiveClasses,
    specialisations_by_class: specialisationsByClass,
    subjects: activeSubjects,
    current_archived_subject: currentArchivedSubject,
    school_policy: {
      anti_cheating_profile: String(settingsRows[0]?.anti_cheating_profile || "medium"),
      max_warnings: Number(settingsRows[0]?.max_warnings || 5),
    },
    analytics: {
      completed_count: completed.length,
      average_score: avgScore,
      pass_rate: passRate,
      min_score: Math.round(minScore),
      max_score: Math.round(maxScore),
      grade_buckets: gradeBuckets,
      section_accuracy: sectionAccuracy,
      challenging_questions: [...questionStats].sort((a, b) => b.error_rate - a.error_rate).slice(0, 10),
      rankings: completed.slice(0, 25),
      fastest: [...completed]
        .filter((a) => Number(a.time_spent_seconds || 0) > 0 || (a.started_at && a.completed_at))
        .map((a) => {
          const secs =
            Number(a.time_spent_seconds || 0) > 0
              ? Number(a.time_spent_seconds)
              : a.started_at && a.completed_at
              ? Math.max(10, Math.floor((new Date(a.completed_at).getTime() - new Date(a.started_at).getTime()) / 1000))
              : 0;
          return { ...a, duration_seconds: secs };
        })
        .sort((a, b) => a.duration_seconds - b.duration_seconds)
        .slice(0, 15),
    },
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ examId: string }> }
) {
  const gate = await requirePortalAccess(req, ["admin", "teacher"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  await ensurePortalAuthoringSchema();
  const { examId } = await context.params;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ ok: false, message: "Invalid request." }, { status: 400 });

  const sql = getSql();
  const action = String(body.action || "update_settings");

  // Bulk exam actions (when examId === "bulk")
  if (examId === "bulk") {
    if (session.role !== "admin") {
      return NextResponse.json({ ok: false, message: "Admin privileges required for bulk actions." }, { status: 403 });
    }

    if (action === "handover_teacher_exams") {
      const fromId = Number(body.from_teacher_local_id);
      const toId = Number(body.to_teacher_local_id);
      const mode = String(body.mode || "transfer").trim().toLowerCase() === "co_teacher" ? "co_teacher" : "transfer";
      if (!Number.isInteger(fromId) || !Number.isInteger(toId) || fromId <= 0 || toId <= 0 || fromId === toId) {
        return NextResponse.json({ ok: false, message: "Select two distinct teachers for handover." }, { status: 400 });
      }
      const [fromRows, toRows, ownedExams] = await Promise.all([
        sql`SELECT local_id, full_name FROM portal_teachers WHERE school_id = ${session.schoolId}::uuid AND local_id = ${fromId} LIMIT 1`,
        sql`SELECT local_id, full_name FROM portal_teachers WHERE school_id = ${session.schoolId}::uuid AND local_id = ${toId} LIMIT 1`,
        sql`SELECT local_id, name FROM portal_exams WHERE school_id = ${session.schoolId}::uuid AND teacher_local_id = ${fromId}`,
      ]);
      if (!fromRows.length || !toRows.length) {
        return NextResponse.json({ ok: false, message: "Source or destination teacher not found." }, { status: 404 });
      }
      const examIds = (ownedExams as Record<string, any>[]).map((e) => Number(e.local_id));
      if (mode === "transfer") {
        await sql`
          UPDATE portal_exams
          SET teacher_local_id = ${toId}, created_online = TRUE, updated_at = NOW()
          WHERE school_id = ${session.schoolId}::uuid AND teacher_local_id = ${fromId}
        `;
        if (examIds.length) {
          await sql`
            UPDATE portal_exam_collaborators
            SET deleted_at = NOW(), updated_at = NOW()
            WHERE school_id = ${session.schoolId}::uuid
              AND teacher_local_id = ${toId}
              AND exam_local_id = ANY(${examIds}::int[])
              AND deleted_at IS NULL
          `;
        }
      } else {
        for (const eid of examIds) {
          const syncUid = `collab:e${eid}:t${toId}`;
          await sql`
            INSERT INTO portal_exam_collaborators (
              school_id, sync_uid, exam_local_id, teacher_local_id, access_role, granted_by, updated_at, deleted_at
            ) VALUES (
              ${session.schoolId}::uuid, ${syncUid}, ${eid}, ${toId}, 'co_teacher', ${session.username}, NOW(), NULL
            )
            ON CONFLICT (school_id, exam_local_id, teacher_local_id) DO UPDATE SET
              sync_uid = EXCLUDED.sync_uid,
              access_role = 'co_teacher',
              granted_by = EXCLUDED.granted_by,
              deleted_at = NULL,
              updated_at = NOW()
          `;
        }
      }
      await logPortalAudit({
        schoolId: session.schoolId,
        actorRole: "admin",
        actorUsername: session.username,
        action: mode === "transfer" ? "Handover exams (transfer)" : "Handover exams (co-teacher)",
        details: `${examIds.length} exam(s) from ${fromRows[0].full_name} to ${toRows[0].full_name}`,
      });
      return NextResponse.json({
        ok: true,
        transferred_count: examIds.length,
        exam_ids: examIds,
        mode,
        message:
          mode === "transfer"
            ? `Transferred ${examIds.length} examination(s) from ${fromRows[0].full_name} to ${toRows[0].full_name}.`
            : `Assigned ${toRows[0].full_name} as co-teacher on ${examIds.length} examination(s) from ${fromRows[0].full_name}.`,
      });
    }

    const ids = Array.isArray(body.exam_ids) ? body.exam_ids.map(Number).filter(Number.isInteger) : [];
    if (!ids.length) return NextResponse.json({ ok: false, message: "Select at least one examination." }, { status: 400 });

    for (const id of ids) {
      if (action === "bulk_start") {
        await sql`UPDATE portal_exams SET active = TRUE, deactivated = FALSE, updated_at = NOW() WHERE school_id = ${session.schoolId}::uuid AND local_id = ${id}`;
      } else if (action === "bulk_stop") {
        await sql`UPDATE portal_exams SET active = FALSE, updated_at = NOW() WHERE school_id = ${session.schoolId}::uuid AND local_id = ${id}`;
      } else if (action === "bulk_deactivate") {
        await sql`UPDATE portal_exams SET active = FALSE, deactivated = TRUE, deactivated_at = NOW(), deactivation_note = ${String(body.note || "")}, updated_at = NOW() WHERE school_id = ${session.schoolId}::uuid AND local_id = ${id}`;
      } else if (action === "bulk_reactivate") {
        await sql`UPDATE portal_exams SET deactivated = FALSE, deactivation_note = '', updated_at = NOW() WHERE school_id = ${session.schoolId}::uuid AND local_id = ${id}`;
      } else if (action === "bulk_delete") {
        await sql`DELETE FROM portal_questions WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${id}`;
        await sql`DELETE FROM portal_exam_groups WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${id}`;
        await sql`DELETE FROM portal_exam_sections WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${id}`;
        await sql`DELETE FROM portal_exam_collaborators WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${id}`;
        await sql`DELETE FROM portal_attempts WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${id}`;
        await sql`DELETE FROM portal_exams WHERE school_id = ${session.schoolId}::uuid AND local_id = ${id}`;
      }
    }
    await logPortalAudit({
      schoolId: session.schoolId,
      actorRole: "admin",
      actorUsername: session.username,
      action: `Bulk exam action (${action})`,
      details: `${ids.length} examination(s)`,
    });
    return NextResponse.json({ ok: true, message: `Updated ${ids.length} examination(s).` });
  }

  const examLocalId = Number(examId);
  if (!Number.isInteger(examLocalId)) {
    return NextResponse.json({ ok: false, message: "Invalid exam ID." }, { status: 400 });
  }

  // Admin-only ownership transfer & collaborator delegation actions
  if (
    action === "transfer_exam" ||
    action === "list_collaborators" ||
    action === "add_collaborator" ||
    action === "remove_collaborator"
  ) {
    if (session.role !== "admin") {
      return NextResponse.json(
        { ok: false, message: "Only school administrators can transfer exams or manage co-teachers." },
        { status: 403 }
      );
    }
    const examCheck = await loadOwnedExam(session.schoolId, examLocalId, session.role, session.localId);
    if (!examCheck.ok) {
      return NextResponse.json({ ok: false, message: examCheck.message }, { status: examCheck.status });
    }

    if (action === "list_collaborators") {
      const rows = await sql`
        SELECT c.sync_uid, c.exam_local_id, c.teacher_local_id, c.access_role, c.granted_by, c.updated_at,
               t.full_name AS teacher_name, t.username AS teacher_username
        FROM portal_exam_collaborators c
        LEFT JOIN portal_teachers t ON t.school_id = c.school_id AND t.local_id = c.teacher_local_id
        WHERE c.school_id = ${session.schoolId}::uuid
          AND c.exam_local_id = ${examLocalId}
          AND c.deleted_at IS NULL
        ORDER BY c.updated_at DESC
      `;
      return NextResponse.json({ ok: true, collaborators: rows });
    }

    if (action === "transfer_exam") {
      const toTeacherId = Number(body.to_teacher_local_id);
      const keepOldAsCoTeacher = Boolean(body.keep_old_as_co_teacher);
      if (!Number.isInteger(toTeacherId) || toTeacherId <= 0) {
        return NextResponse.json({ ok: false, message: "Select a valid target teacher." }, { status: 400 });
      }
      const targetRows = await sql`
        SELECT local_id, full_name, username FROM portal_teachers
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${toTeacherId}
        LIMIT 1
      `;
      if (!targetRows.length) {
        return NextResponse.json({ ok: false, message: "Target teacher not found." }, { status: 404 });
      }
      const prevOwnerId = examCheck.exam.teacher_local_id != null ? Number(examCheck.exam.teacher_local_id) : null;
      await sql`
        UPDATE portal_exams
        SET teacher_local_id = ${toTeacherId}, created_online = TRUE, updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${examLocalId}
      `;
      await sql`
        UPDATE portal_exam_collaborators
        SET deleted_at = NOW(), updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid
          AND exam_local_id = ${examLocalId}
          AND teacher_local_id = ${toTeacherId}
          AND deleted_at IS NULL
      `;
      if (keepOldAsCoTeacher && prevOwnerId && prevOwnerId !== toTeacherId) {
        await sql`
          INSERT INTO portal_exam_collaborators (
            school_id, sync_uid, exam_local_id, teacher_local_id, access_role, granted_by, updated_at, deleted_at
          ) VALUES (
            ${session.schoolId}::uuid, ${`collab:e${examLocalId}:t${prevOwnerId}`}, ${examLocalId}, ${prevOwnerId},
            'co_teacher', ${session.username}, NOW(), NULL
          )
          ON CONFLICT (school_id, exam_local_id, teacher_local_id) DO UPDATE SET
            sync_uid = EXCLUDED.sync_uid,
            access_role = 'co_teacher',
            granted_by = EXCLUDED.granted_by,
            deleted_at = NULL,
            updated_at = NOW()
        `;
      }
      await logPortalAudit({
        schoolId: session.schoolId,
        actorRole: "admin",
        actorUsername: session.username,
        action: `Transferred exam "${examCheck.exam.name}"`,
        details: `New owner: ${targetRows[0].full_name}${keepOldAsCoTeacher ? " (previous owner kept as Co-Teacher)" : ""}`,
      });
      return NextResponse.json({
        ok: true,
        teacher_local_id: toTeacherId,
        teacher_name: String(targetRows[0].full_name || targetRows[0].username),
        message: `Transferred "${examCheck.exam.name}" to ${targetRows[0].full_name}.`,
      });
    }

    if (action === "add_collaborator") {
      const teacherId = Number(body.teacher_local_id);
      const accessRole = String(body.access_role || "co_teacher").trim().toLowerCase();
      if (!Number.isInteger(teacherId) || teacherId <= 0) {
        return NextResponse.json({ ok: false, message: "Select a valid teacher." }, { status: 400 });
      }
      if (!["co_teacher", "editor"].includes(accessRole)) {
        return NextResponse.json({ ok: false, message: "Role must be co_teacher or editor." }, { status: 400 });
      }
      if (examCheck.exam.teacher_local_id != null && Number(examCheck.exam.teacher_local_id) === teacherId) {
        return NextResponse.json({ ok: false, message: "That teacher already owns this examination." }, { status: 400 });
      }
      const tRows = await sql`
        SELECT local_id, full_name, username FROM portal_teachers
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${teacherId}
        LIMIT 1
      `;
      if (!tRows.length) return NextResponse.json({ ok: false, message: "Teacher not found." }, { status: 404 });
      await sql`
        INSERT INTO portal_exam_collaborators (
          school_id, sync_uid, exam_local_id, teacher_local_id, access_role, granted_by, updated_at, deleted_at
        ) VALUES (
          ${session.schoolId}::uuid, ${`collab:e${examLocalId}:t${teacherId}`}, ${examLocalId}, ${teacherId},
          ${accessRole}, ${session.username}, NOW(), NULL
        )
        ON CONFLICT (school_id, exam_local_id, teacher_local_id) DO UPDATE SET
          sync_uid = EXCLUDED.sync_uid,
          access_role = EXCLUDED.access_role,
          granted_by = EXCLUDED.granted_by,
          deleted_at = NULL,
          updated_at = NOW()
      `;
      await logPortalAudit({
        schoolId: session.schoolId,
        actorRole: "admin",
        actorUsername: session.username,
        action: `Shared exam "${examCheck.exam.name}"`,
        details: `${tRows[0].full_name} added as ${accessRole}`,
      });
      return NextResponse.json({
        ok: true,
        message: `Assigned ${tRows[0].full_name} as ${accessRole === "co_teacher" ? "Co-Teacher" : "Question Editor"}.`,
      });
    }

    if (action === "remove_collaborator") {
      const teacherId = Number(body.teacher_local_id);
      if (!Number.isInteger(teacherId) || teacherId <= 0) {
        return NextResponse.json({ ok: false, message: "Invalid teacher ID." }, { status: 400 });
      }
      await sql`
        UPDATE portal_exam_collaborators
        SET deleted_at = NOW(), updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid
          AND exam_local_id = ${examLocalId}
          AND teacher_local_id = ${teacherId}
          AND deleted_at IS NULL
      `;
      await logPortalAudit({
        schoolId: session.schoolId,
        actorRole: "admin",
        actorUsername: session.username,
        action: `Removed collaborator on "${examCheck.exam.name}"`,
        details: `Teacher local_id ${teacherId}`,
      });
      return NextResponse.json({ ok: true, message: "Collaborator removed." });
    }
  }

  const check = await loadOwnedExam(session.schoolId, examLocalId, session.role, session.localId, "editor");
  if (!check.ok) return NextResponse.json({ ok: false, message: check.message }, { status: check.status });

  const touchParentExam = () =>
    sql`UPDATE portal_exams SET created_online = TRUE, updated_at = NOW() WHERE school_id = ${session.schoolId}::uuid AND local_id = ${examLocalId}`;

  // Section management (exact offline parity)
  if (action === "add_section") {
    const secName = String(body.section_name || "").trim().slice(0, 120);
    if (!secName) return NextResponse.json({ ok: false, message: "Section name required." }, { status: 400 });
    const qToShow = Math.max(0, Math.floor(Number(body.questions_to_show || 0)));
    const randomize = body.randomize !== undefined ? Boolean(body.randomize) : true;
    const maxRows = await sql`
      SELECT GREATEST(300000, COALESCE(MAX(local_id), 300000))::int AS max_id,
             COALESCE(MAX(section_order), 0)::int AS max_ord
      FROM portal_exam_sections WHERE school_id = ${session.schoolId}::uuid
    `;
    const nextId = Number(maxRows[0]?.max_id || 300000) + 1;
    const nextOrd = Number(maxRows[0]?.max_ord || 0) + 1;
    await sql`
      INSERT INTO portal_exam_sections (school_id, local_id, exam_local_id, section_name, questions_to_show, randomize, section_order, active)
      VALUES (${session.schoolId}::uuid, ${nextId}, ${examLocalId}, ${secName}, ${qToShow}, ${randomize}, ${nextOrd}, TRUE)
    `;
    await touchParentExam();
    return NextResponse.json({
      ok: true,
      section_local_id: nextId,
      section: {
        local_id: nextId,
        section_name: secName,
        questions_to_show: qToShow,
        randomize,
        section_order: nextOrd,
        active: true,
        question_count: 0,
        group_count: 0,
      },
      message: `Section "${secName}" added.`,
    });
  }

  if (action === "update_section") {
    const secId = Number(body.section_local_id);
    if (!Number.isInteger(secId)) return NextResponse.json({ ok: false, message: "Invalid section ID." }, { status: 400 });
    const nextSecName = String(body.section_name || "").trim().slice(0, 120);
    const nextQShow = Math.max(0, Math.floor(Number(body.questions_to_show ?? 0)));
    const nextRand = Boolean(body.randomize);
    const updatedRows = await sql`
      UPDATE portal_exam_sections
      SET section_name = COALESCE(NULLIF(${nextSecName}, ''), section_name),
          questions_to_show = ${nextQShow},
          randomize = ${nextRand},
          active = CASE WHEN ${body.active !== undefined} THEN ${Boolean(body.active)} ELSE active END
      WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examLocalId} AND local_id = ${secId}
      RETURNING local_id, section_name, questions_to_show, randomize, section_order, active
    `;
    await touchParentExam();
    return NextResponse.json({ ok: true, section: updatedRows[0] || null, message: "Section updated." });
  }

  if (action === "toggle_section_active") {
    const secId = Number(body.section_local_id);
    if (!Number.isInteger(secId)) return NextResponse.json({ ok: false, message: "Invalid section ID." }, { status: 400 });
    const rows = await sql`
      UPDATE portal_exam_sections
      SET active = NOT COALESCE(active, TRUE)
      WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examLocalId} AND local_id = ${secId}
      RETURNING local_id, section_name, active
    `;
    if (!rows.length) return NextResponse.json({ ok: false, message: "Section not found." }, { status: 404 });
    await touchParentExam();
    const isNowActive = Boolean(rows[0].active);
    return NextResponse.json({
      ok: true,
      active: isNowActive,
      message: isNowActive
        ? `Section "${rows[0].section_name}" activated.`
        : `Section "${rows[0].section_name}" deactivated.`,
    });
  }

  if (action === "delete_section") {
    const secId = Number(body.section_local_id);
    await sql`DELETE FROM portal_questions WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examLocalId} AND section_local_id = ${secId}`;
    await sql`DELETE FROM portal_exam_groups WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examLocalId} AND section_local_id = ${secId}`;
    await sql`DELETE FROM portal_exam_sections WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examLocalId} AND local_id = ${secId}`;
    await touchParentExam();
    return NextResponse.json({ ok: true, message: "Section deleted." });
  }

  if (action === "add_group") {
    const groupName = String(body.group_name || "").trim().slice(0, 140);
    const sectionLocalId = body.section_local_id ? Number(body.section_local_id) : null;
    if (!groupName) return NextResponse.json({ ok: false, message: "Group title required." }, { status: 400 });
    const groupType = ["normal", "comprehension", "sequence", "passage"].includes(String(body.group_type || "comprehension"))
      ? String(body.group_type || "comprehension")
      : "comprehension";
    const groupImageData = sanitizePortalImageData(body.group_image_data);
    const maxRows = await sql`
      SELECT GREATEST(200000, COALESCE(MAX(local_id), 200000))::int AS max_id,
             COALESCE(MAX(display_order), 0)::int AS max_ord
      FROM portal_exam_groups WHERE school_id = ${session.schoolId}::uuid
    `;
    const nextId = Number(maxRows[0]?.max_id || 200000) + 1;
    const nextOrd = Number(maxRows[0]?.max_ord || 0) + 1;
    const insertedGroup = await sql`
      INSERT INTO portal_exam_groups (
        school_id, local_id, exam_local_id, section_local_id, group_name, group_type,
        group_content, instruction_text, group_image_data, display_order
      )
      VALUES (
        ${session.schoolId}::uuid, ${nextId}, ${examLocalId}, ${sectionLocalId},
        ${groupName}, ${groupType},
        ${String(body.group_content || "")}, ${String(body.instruction_text || "")},
        ${groupImageData}, ${nextOrd}
      )
      RETURNING local_id, section_local_id, group_name, group_type, group_content, instruction_text, group_image_data, display_order
    `;
    await touchParentExam();
    return NextResponse.json({
      ok: true,
      group_local_id: nextId,
      group: insertedGroup[0] || null,
      message: `Group "${groupName}" created.`,
    });
  }

  if (action === "update_group") {
    const gid = Number(body.group_local_id);
    if (!Number.isInteger(gid)) return NextResponse.json({ ok: false, message: "Invalid group ID." }, { status: 400 });
    const groupName = String(body.group_name || "").trim().slice(0, 140);
    const groupType = ["normal", "comprehension", "sequence", "passage"].includes(String(body.group_type || "comprehension"))
      ? String(body.group_type || "comprehension")
      : "comprehension";
    const removeImg = Boolean(body.remove_image);
    const nextImg = body.group_image_data !== undefined ? sanitizePortalImageData(body.group_image_data) : null;
    const updatedRows = await sql`
      UPDATE portal_exam_groups
      SET group_name = COALESCE(NULLIF(${groupName}, ''), group_name),
          group_type = ${groupType},
          instruction_text = ${String(body.instruction_text ?? "")},
          group_content = ${String(body.group_content ?? "")},
          group_image_data = CASE
            WHEN ${removeImg} THEN ''
            WHEN ${nextImg !== null} THEN ${nextImg || ""}
            ELSE group_image_data
          END
      WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examLocalId} AND local_id = ${gid}
      RETURNING local_id, section_local_id, group_name, group_type, group_content, instruction_text, group_image_data, display_order
    `;
    await touchParentExam();
    return NextResponse.json({ ok: true, group: updatedRows[0] || null, message: "Question group updated." });
  }

  if (action === "delete_group") {
    const gid = Number(body.group_local_id);
    await sql`UPDATE portal_questions SET group_local_id = NULL WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examLocalId} AND group_local_id = ${gid}`;
    await sql`DELETE FROM portal_exam_groups WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examLocalId} AND local_id = ${gid}`;
    await touchParentExam();
    return NextResponse.json({ ok: true, message: "Question group removed." });
  }

  if (action === "remove_question_from_group") {
    const qid = Number(body.question_local_id);
    await sql`UPDATE portal_questions SET group_local_id = NULL, created_online = TRUE, updated_at = NOW() WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examLocalId} AND local_id = ${qid}`;
    await touchParentExam();
    return NextResponse.json({ ok: true, message: "Question detached from group." });
  }

  if (action === "deactivate") {
    if (check.accessRole === "editor") {
      return NextResponse.json(
        { ok: false, message: "Editors cannot deactivate examinations." },
        { status: 403 }
      );
    }
    const note = String(body.deactivation_note || "").trim().slice(0, 400);
    await sql`
      UPDATE portal_exams
      SET active = FALSE, deactivated = TRUE, deactivated_at = NOW(), deactivation_note = ${note}, updated_at = NOW()
      WHERE school_id = ${session.schoolId}::uuid AND local_id = ${examLocalId}
    `;
    await logPortalAudit({ schoolId: session.schoolId, actorRole: session.role, actorUsername: session.username, action: `Deactivated exam "${check.exam.name}"`, details: note });
    return NextResponse.json({ ok: true, message: "Examination deactivated." });
  }

  if (action === "reactivate") {
    if (check.accessRole === "editor") {
      return NextResponse.json(
        { ok: false, message: "Editors cannot reactivate examinations." },
        { status: 403 }
      );
    }
    await sql`
      UPDATE portal_exams
      SET deactivated = FALSE, deactivation_note = '', updated_at = NOW()
      WHERE school_id = ${session.schoolId}::uuid AND local_id = ${examLocalId}
    `;
    await logPortalAudit({ schoolId: session.schoolId, actorRole: session.role, actorUsername: session.username, action: `Restored exam "${check.exam.name}"` });
    return NextResponse.json({ ok: true, message: "Examination restored." });
  }

  // Default: Update full exam settings
  const name = body.name !== undefined ? String(body.name || "").trim().slice(0, 160) : null;
  const examClass =
    body.exam_class !== undefined
      ? String(body.exam_class || "").trim().slice(0, 60)
      : body.target_class !== undefined
      ? String(body.target_class || "").trim().slice(0, 60)
      : null;
  const specialisation =
    body.specialisation !== undefined
      ? String(body.specialisation || "").trim().slice(0, 60)
      : body.specialisation_tag !== undefined
      ? String(body.specialisation_tag || "").trim().slice(0, 60)
      : null;
  let subjectTag: string | null = body.subject_tag !== undefined ? String(body.subject_tag || "").trim().slice(0, 80) : null;
  let subjectLocalId: number | null =
    body.subject_local_id !== undefined && body.subject_local_id !== null && Number.isInteger(Number(body.subject_local_id))
      ? Number(body.subject_local_id)
      : null;
  if (subjectTag !== null || subjectLocalId !== null) {
    const { listPortalSubjects, resolvePortalSubject } = await import("@/lib/subject-catalog");
    const activeCatalog = await listPortalSubjects(session.schoolId, false, false);
    const existingSubjLid = check.exam.subject_local_id != null ? Number(check.exam.subject_local_id) : null;
    const resolved = await resolvePortalSubject(session.schoolId, subjectTag ?? check.exam.subject_tag ?? "General", {
      subjectLocalId,
      allowArchivedLocalId: existingSubjLid,
    });
    if (activeCatalog.length > 0 && !resolved) {
      return NextResponse.json(
        {
          ok: false,
          message:
            "Subject must be picked from the school's registered course catalog. Ask your Admin to register it in School Settings.",
        },
        { status: 400 }
      );
    }
    if (resolved) {
      subjectTag = resolved.name;
      subjectLocalId = resolved.local_id;
    }
  }
  const duration = body.duration !== undefined ? Math.max(1, Math.min(360, Math.floor(Number(body.duration || 60)))) : null;
  const calcType = body.calculator_type !== undefined ? normalizeCalculatorType(body.calculator_type) : null;
  const active = body.active !== undefined ? Boolean(body.active) : null;
  const resultsReleased = body.results_released !== undefined ? Boolean(body.results_released) : null;
  if (
    check.accessRole === "editor" &&
    ((active !== null && active !== Boolean(check.exam.active)) ||
      (resultsReleased !== null && resultsReleased !== Boolean(check.exam.results_released)))
  ) {
    return NextResponse.json(
      {
        ok: false,
        message: "Editors cannot change exam activation or result release status.",
      },
      { status: 403 }
    );
  }
  if (
    session.role === "teacher" &&
    resultsReleased !== null &&
    resultsReleased !== Boolean(check.exam.results_released)
  ) {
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
  const diffMode =
    body.difficulty_balance_mode !== undefined &&
    ["balanced_auto", "custom_mix", "off"].includes(String(body.difficulty_balance_mode).trim().toLowerCase())
      ? String(body.difficulty_balance_mode).trim().toLowerCase()
      : null;
  const hasAnyMix =
    body.difficulty_mix_easy !== undefined ||
    body.difficulty_mix_medium !== undefined ||
    body.difficulty_mix_hard !== undefined;
  let diffEasy: number | null = null;
  let diffMed: number | null = null;
  let diffHard: number | null = null;
  if (hasAnyMix) {
    const rawE = body.difficulty_mix_easy !== undefined ? Number(body.difficulty_mix_easy) : Number(check.exam.difficulty_mix_easy ?? 30);
    const rawM = body.difficulty_mix_medium !== undefined ? Number(body.difficulty_mix_medium) : Number(check.exam.difficulty_mix_medium ?? 50);
    const rawH = body.difficulty_mix_hard !== undefined ? Number(body.difficulty_mix_hard) : Number(check.exam.difficulty_mix_hard ?? 20);
    if (!Number.isFinite(rawE) || !Number.isFinite(rawM) || !Number.isFinite(rawH)) {
      return NextResponse.json({ ok: false, message: "Difficulty mix percentages must be valid numbers." }, { status: 400 });
    }
    const [ne, nm, nh] = normalizeMix(rawE, rawM, rawH);
    diffEasy = ne;
    diffMed = nm;
    diffHard = nh;
  }

  await sql`
    UPDATE portal_exams
    SET name = COALESCE(NULLIF(${name || ""}, ''), name),
        exam_class = CASE WHEN ${examClass !== null} THEN ${examClass || ""} ELSE exam_class END,
        specialisation = CASE WHEN ${specialisation !== null} THEN ${specialisation || ""} ELSE specialisation END,
        subject_tag = CASE WHEN ${subjectTag !== null} THEN ${subjectTag || ""} ELSE subject_tag END,
        subject_local_id = CASE WHEN ${subjectLocalId !== null} THEN ${subjectLocalId} ELSE subject_local_id END,
        duration = CASE WHEN ${duration !== null} THEN ${duration || 60} ELSE duration END,
        calculator_type = CASE WHEN ${calcType !== null} THEN ${calcType || "none"} ELSE calculator_type END,
        active = CASE WHEN ${active !== null} THEN ${Boolean(active)} ELSE active END,
        results_released = CASE WHEN ${resultsReleased !== null} THEN ${Boolean(resultsReleased)} ELSE results_released END,
        difficulty_balance_mode = CASE WHEN ${diffMode !== null} THEN ${diffMode || "balanced_auto"} ELSE difficulty_balance_mode END,
        difficulty_mix_easy = CASE WHEN ${diffEasy !== null} THEN ${diffEasy ?? 30} ELSE difficulty_mix_easy END,
        difficulty_mix_medium = CASE WHEN ${diffMed !== null} THEN ${diffMed ?? 50} ELSE difficulty_mix_medium END,
        difficulty_mix_hard = CASE WHEN ${diffHard !== null} THEN ${diffHard ?? 20} ELSE difficulty_mix_hard END,
        created_online = TRUE,
        updated_at = NOW()
    WHERE school_id = ${session.schoolId}::uuid AND local_id = ${examLocalId}
  `;

  if (resultsReleased !== null && check.accessRole !== "editor") {
    await sql`
      UPDATE portal_attempts
      SET results_released = ${Boolean(resultsReleased)}, updated_at = NOW()
      WHERE school_id = ${session.schoolId}::uuid
        AND exam_local_id = ${examLocalId}
        AND submitted = TRUE
    `;
  }

  await logPortalAudit({
    schoolId: session.schoolId,
    actorRole: session.role,
    actorUsername: session.username,
    action: `Updated settings for "${name || check.exam.name}"`,
  });
  return NextResponse.json({ ok: true, message: "Exam settings saved." });
}
