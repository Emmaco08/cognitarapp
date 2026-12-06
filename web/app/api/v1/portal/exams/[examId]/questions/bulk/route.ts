import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { getTeacherExamAccess, hasPortalExamRole, requirePortalAccess } from "@/lib/portal-auth";
import {
  ensurePortalAuthoringSchema,
  resolveCanonicalAnswer,
  sanitizePortalImageData,
} from "@/lib/portal-schema";
import { resolveStoredAnswerLetter } from "@/lib/ai-question-copilot";

export const dynamic = "force-dynamic";

async function verifyExamOwnership(schoolId: string, examLocalId: number, role: string, localId: number) {
  const sql = getSql();
  const rows = await sql`
    SELECT local_id, name, exam_class, teacher_local_id
    FROM portal_exams
    WHERE school_id = ${schoolId}::uuid AND local_id = ${examLocalId}
    LIMIT 1
  `;
  if (!rows.length) return { ok: false as const, status: 404, message: "Exam not found." };
  const exam = rows[0] as Record<string, any>;
  if (role === "teacher") {
    const access = await getTeacherExamAccess(sql, schoolId, localId, examLocalId);
    if (!hasPortalExamRole(access, "editor")) {
      return { ok: false as const, status: 403, message: "You do not have editing permission for this examination." };
    }
  }
  return { ok: true as const, exam };
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ examId: string }> }
) {
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;
  if (session.role === "admin") {
    return NextResponse.json(
      {
        ok: false,
        message:
          "Administrators cannot modify regular exam questions. Subject teachers manage regular exam questions; Administrators manage Common Entrance questions.",
      },
      { status: 403 }
    );
  }

  const { examId } = await context.params;
  const examLocalId = Number(examId);
  if (!Number.isInteger(examLocalId) || examLocalId <= 0) {
    return NextResponse.json({ ok: false, message: "Invalid exam ID." }, { status: 400 });
  }

  await ensurePortalAuthoringSchema();
  const check = await verifyExamOwnership(session.schoolId, examLocalId, session.role, session.localId);
  if (!check.ok) return NextResponse.json({ ok: false, message: check.message }, { status: check.status });

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ ok: false, message: "Invalid JSON body." }, { status: 400 });

  const sql = getSql();

  // Undo restore mode
  const undoRestore = body.undo_restore as
    | { restore_rows?: Array<Record<string, any>>; delete_ids?: number[] }
    | undefined;
  if (undoRestore && typeof undoRestore === "object") {
    const deleteIds = Array.isArray(undoRestore.delete_ids)
      ? undoRestore.delete_ids.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0)
      : [];
    const restoreRows = Array.isArray(undoRestore.restore_rows) ? undoRestore.restore_rows : [];

    for (const delId of deleteIds) {
      await sql`
        DELETE FROM portal_questions
        WHERE school_id = ${session.schoolId}::uuid
          AND exam_local_id = ${examLocalId}
          AND local_id = ${delId}
      `;
    }

    for (const row of restoreRows) {
      const qid = Number(row.local_id);
      if (!Number.isInteger(qid) || qid <= 0) continue;
      const existing = await sql`
        SELECT local_id FROM portal_questions
        WHERE school_id = ${session.schoolId}::uuid
          AND exam_local_id = ${examLocalId}
          AND local_id = ${qid}
        LIMIT 1
      `;
      const diffVal = ["easy", "medium", "hard"].includes(String(row.difficulty || "").trim().toLowerCase())
        ? String(row.difficulty).trim().toLowerCase()
        : "medium";
      if (existing.length) {
        await sql`
          UPDATE portal_questions
          SET question = ${String(row.question || "")},
              option1 = ${String(row.option1 || "")},
              option2 = ${String(row.option2 || "")},
              option3 = ${String(row.option3 || "")},
              option4 = ${String(row.option4 || "")},
              answer = ${String(row.answer || "")},
              explanation = ${String(row.explanation || "")},
              image_data = ${String(row.image_data || "")},
              mandatory = ${Boolean(row.mandatory)},
              difficulty = ${diffVal},
              display_order = ${Number(row.display_order || 0)},
              created_online = TRUE,
              updated_at = NOW()
          WHERE school_id = ${session.schoolId}::uuid
            AND exam_local_id = ${examLocalId}
            AND local_id = ${qid}
        `;
      } else {
        await sql`
          INSERT INTO portal_questions (
            school_id, local_id, exam_local_id, section_local_id, group_local_id,
            question, option1, option2, option3, option4,
            answer, explanation, image_data, display_order, mandatory, difficulty, created_online, updated_at
          )
          VALUES (
            ${session.schoolId}::uuid, ${qid}, ${examLocalId},
            ${row.section_local_id != null ? Number(row.section_local_id) : null},
            ${row.group_local_id != null ? Number(row.group_local_id) : null},
            ${String(row.question || "")},
            ${String(row.option1 || "")},
            ${String(row.option2 || "")},
            ${String(row.option3 || "")},
            ${String(row.option4 || "")},
            ${String(row.answer || "")},
            ${String(row.explanation || "")},
            ${String(row.image_data || "")},
            ${Number(row.display_order || 0)},
            ${Boolean(row.mandatory)},
            ${diffVal},
            TRUE, NOW()
          )
        `;
      }
    }

    await sql`
      UPDATE portal_exams SET created_online = TRUE, updated_at = NOW()
      WHERE school_id = ${session.schoolId}::uuid AND local_id = ${examLocalId}
    `;
    return NextResponse.json({ ok: true, undone: true, message: "Reverted last AI Copilot changes." });
  }

  const sectionLocalId = body.section_local_id ? Number(body.section_local_id) : null;
  const updates = Array.isArray(body.updates) ? (body.updates as Array<Record<string, any>>) : [];
  const removeIds = Array.isArray(body.remove_ids)
    ? body.remove_ids.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0)
    : [];
  const additions = Array.isArray(body.additions) ? (body.additions as Array<Record<string, any>>) : [];

  const existingRows = await sql`
    SELECT local_id, section_local_id, group_local_id, question, option1, option2, option3, option4,
           answer, explanation, image_data, display_order, mandatory, COALESCE(difficulty, 'medium') AS difficulty
    FROM portal_questions
    WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examLocalId}
  `;
  const byId = new Map<number, Record<string, any>>();
  for (const r of existingRows as Array<Record<string, any>>) {
    byId.set(Number(r.local_id), r);
  }

  const restoreRows: Array<Record<string, any>> = [];
  const captured = new Set<number>();
  const captureBefore = (qid: number) => {
    const r = byId.get(qid);
    if (r && !captured.has(qid)) {
      captured.add(qid);
      restoreRows.push({ ...r });
    }
  };

  let removedCount = 0;
  const removedSet = new Set<number>();
  for (const qid of removeIds) {
    if (byId.has(qid) && !removedSet.has(qid)) {
      captureBefore(qid);
      await sql`
        DELETE FROM portal_questions
        WHERE school_id = ${session.schoolId}::uuid
          AND exam_local_id = ${examLocalId}
          AND local_id = ${qid}
      `;
      removedSet.add(qid);
      removedCount++;
    }
  }

  const normDiff = (raw: unknown, fallback = "medium"): "easy" | "medium" | "hard" => {
    const v = String(raw || "").trim().toLowerCase();
    if (v === "easy" || v === "medium" || v === "hard") return v;
    const f = String(fallback || "medium").trim().toLowerCase();
    return f === "easy" || f === "hard" ? f : "medium";
  };

  let updatedCount = 0;
  for (const upd of updates) {
    const qid = Number(upd.local_id ?? upd.id);
    if (!Number.isInteger(qid) || !byId.has(qid) || removedSet.has(qid)) continue;
    const patch = (upd.patch && typeof upd.patch === "object" ? upd.patch : upd) as Record<string, any>;
    const row = byId.get(qid)!;
    captureBefore(qid);

    const oldO1 = String(row.option1 || "");
    const oldO2 = String(row.option2 || "");
    const oldO3 = String(row.option3 || "");
    const oldO4 = String(row.option4 || "");
    const oldLetter = resolveStoredAnswerLetter(row.answer, oldO1, oldO2, oldO3, oldO4);

    const newQ = "question" in patch && String(patch.question || "").trim() ? String(patch.question).trim() : String(row.question || "");
    const newO1 = "option1" in patch && String(patch.option1 || "").trim() ? String(patch.option1).trim() : oldO1;
    const newO2 = "option2" in patch && String(patch.option2 || "").trim() ? String(patch.option2).trim() : oldO2;
    const newO3 = "option3" in patch ? String(patch.option3 ?? "").trim() : oldO3;
    const newO4 = "option4" in patch ? String(patch.option4 ?? "").trim() : oldO4;
    const newExp = "explanation" in patch ? String(patch.explanation ?? "").trim() : String(row.explanation || "");
    const newMand = "mandatory" in patch ? Boolean(patch.mandatory) : Boolean(row.mandatory);
    const newDiff = "difficulty" in patch ? normDiff(patch.difficulty, String(row.difficulty || "medium")) : normDiff(row.difficulty, "medium");

    const targetLetter = "answer" in patch ? resolveStoredAnswerLetter(patch.answer, newO1, newO2, newO3, newO4) : oldLetter;
    const newAnsText = resolveCanonicalAnswer(targetLetter, newO1, newO2, newO3, newO4);

    // image_data is preserved untouched!
    await sql`
      UPDATE portal_questions
      SET question = ${newQ},
          option1 = ${newO1},
          option2 = ${newO2},
          option3 = ${newO3},
          option4 = ${newO4},
          answer = ${newAnsText},
          explanation = ${newExp},
          mandatory = ${newMand},
          difficulty = ${newDiff},
          created_online = TRUE,
          updated_at = NOW()
      WHERE school_id = ${session.schoolId}::uuid
        AND exam_local_id = ${examLocalId}
        AND local_id = ${qid}
    `;
    updatedCount++;
  }

  let fallbackSectionId = sectionLocalId;
  if (!fallbackSectionId && additions.length) {
    const firstSec = await sql`
      SELECT local_id FROM portal_exam_sections
      WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examLocalId}
      ORDER BY section_order ASC, local_id ASC
      LIMIT 1
    `;
    fallbackSectionId = firstSec.length ? Number(firstSec[0].local_id) : null;
  }

  const addedIds: number[] = [];
  if (additions.length) {
    const maxRows = await sql`
      SELECT GREATEST(500000, COALESCE(MAX(local_id), 500000))::int AS max_id,
             COALESCE(MAX(display_order), 0)::int AS max_order
      FROM portal_questions
      WHERE school_id = ${session.schoolId}::uuid
    `;
    let nextId = Number(maxRows[0]?.max_id || 500000);
    let nextOrder = Number(maxRows[0]?.max_order || 0);

    for (const item of additions) {
      const q = String(item.question || "").trim();
      const o1 = String(item.option1 || "").trim();
      const o2 = String(item.option2 || "").trim();
      const o3 = String(item.option3 || "").trim();
      const o4 = String(item.option4 || "").trim();
      if (!q || !o1 || !o2) continue;
      const ans = resolveCanonicalAnswer(item.answer, o1, o2, o3, o4);
      const exp = String(item.explanation || "").trim();
      const img = sanitizePortalImageData(item.image_data);
      const mand = Boolean(item.mandatory);
      const diff = normDiff(item.difficulty, "medium");
      nextId++;
      nextOrder++;
      await sql`
        INSERT INTO portal_questions (
          school_id, local_id, exam_local_id, section_local_id, group_local_id,
          question, option1, option2, option3, option4,
          answer, explanation, image_data, display_order, mandatory, difficulty, created_online, updated_at
        )
        VALUES (
          ${session.schoolId}::uuid, ${nextId}, ${examLocalId},
          ${item.section_local_id ? Number(item.section_local_id) : fallbackSectionId},
          NULL, ${q}, ${o1}, ${o2}, ${o3}, ${o4},
          ${ans}, ${exp}, ${img}, ${nextOrder}, ${mand}, ${diff}, TRUE, NOW()
        )
      `;
      addedIds.push(nextId);
    }
  }

  await sql`
    UPDATE portal_exams SET created_online = TRUE, updated_at = NOW()
    WHERE school_id = ${session.schoolId}::uuid AND local_id = ${examLocalId}
  `;

  return NextResponse.json({
    ok: true,
    updated: updatedCount,
    removed: removedCount,
    added: addedIds.length,
    added_ids: addedIds,
    undo_payload: {
      restore_rows: restoreRows,
      delete_ids: addedIds,
    },
    message: `Applied ${updatedCount} update${updatedCount === 1 ? "" : "s"}, ${removedCount} removal${removedCount === 1 ? "" : "s"}, ${addedIds.length} addition${addedIds.length === 1 ? "" : "s"}.`,
  });
}
