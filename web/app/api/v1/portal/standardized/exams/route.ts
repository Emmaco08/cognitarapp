import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { requirePortalAccess } from "@/lib/portal-auth";
import { ensurePortalAuthoringSchema } from "@/lib/portal-schema";
import {
  assembleStandardizedPaper,
  normalizeStandardizedConfig,
} from "@/lib/standardized-exam-engine";
import { triggerSilentBankSyncIfDue } from "@/lib/standardized-bank-sync";
import { recordPortalFeatureUsage } from "@/lib/usage-telemetry";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  try {
    await ensurePortalAuthoringSchema();
    const sql = getSql();
    const rows =
      session.role === "admin"
        ? await sql`
            SELECT e.local_id AS id, e.name, e.exam_class AS class, e.duration, e.active,
                   e.subject_tag, e.specialisation AS specialisation_tag, e.exam_body, e.std_config_json,
                   e.teacher_local_id,
                   COALESCE(t.full_name, t.username, 'Teacher') AS teacher_name,
                   (SELECT COUNT(*)::int FROM portal_attempts a WHERE a.school_id = e.school_id AND a.exam_local_id = e.local_id AND a.submitted = TRUE) AS completed_count,
                   (SELECT COUNT(*)::int FROM portal_attempts a WHERE a.school_id = e.school_id AND a.exam_local_id = e.local_id AND a.submitted = FALSE) AS live_count,
                   (SELECT ROUND(AVG(a.score)::numeric, 1) FROM portal_attempts a WHERE a.school_id = e.school_id AND a.exam_local_id = e.local_id AND a.submitted = TRUE) AS avg_score
            FROM portal_exams e
            LEFT JOIN portal_teachers t ON t.school_id = e.school_id AND t.local_id = e.teacher_local_id
            WHERE e.school_id = ${session.schoolId}::uuid
              AND LOWER(COALESCE(e.exam_body, '')) <> ''
              AND e.deactivated = FALSE
            ORDER BY e.local_id DESC
          `
        : await sql`
            SELECT e.local_id AS id, e.name, e.exam_class AS class, e.duration, e.active,
                   e.subject_tag, e.specialisation AS specialisation_tag, e.exam_body, e.std_config_json,
                   e.teacher_local_id,
                   COALESCE(t.full_name, t.username, 'Teacher') AS teacher_name,
                   (SELECT COUNT(*)::int FROM portal_attempts a WHERE a.school_id = e.school_id AND a.exam_local_id = e.local_id AND a.submitted = TRUE) AS completed_count,
                   (SELECT COUNT(*)::int FROM portal_attempts a WHERE a.school_id = e.school_id AND a.exam_local_id = e.local_id AND a.submitted = FALSE) AS live_count,
                   (SELECT ROUND(AVG(a.score)::numeric, 1) FROM portal_attempts a WHERE a.school_id = e.school_id AND a.exam_local_id = e.local_id AND a.submitted = TRUE) AS avg_score
            FROM portal_exams e
            LEFT JOIN portal_teachers t ON t.school_id = e.school_id AND t.local_id = e.teacher_local_id
            LEFT JOIN portal_exam_collaborators ec
              ON ec.school_id = e.school_id AND ec.exam_local_id = e.local_id
             AND ec.teacher_local_id = ${session.localId} AND ec.deleted_at IS NULL
            WHERE e.school_id = ${session.schoolId}::uuid
              AND LOWER(COALESCE(e.exam_body, '')) <> ''
              AND e.deactivated = FALSE
              AND (e.teacher_local_id = ${session.localId} OR ec.id IS NOT NULL)
            ORDER BY e.local_id DESC
          `;

    const exams = (rows as Array<Record<string, unknown>>).map((r) => {
      const rawCfg = (r.std_config_json && typeof r.std_config_json === "object"
        ? { ...(r.std_config_json as Record<string, unknown>) }
        : {}) as Record<string, unknown>;
      delete rawCfg._shared_paper;
      return {
        id: Number(r.id),
        name: String(r.name || ""),
        class: String(r.class || ""),
        duration: Number(r.duration || 120),
        active: Boolean(r.active),
        subject_tag: String(r.subject_tag || ""),
        specialisation_tag: String(r.specialisation_tag || "General"),
        exam_body: String(r.exam_body || "jamb"),
        teacher_name: String(r.teacher_name || "Teacher"),
        completed_count: Number(r.completed_count || 0),
        live_count: Number(r.live_count || 0),
        avg_score: r.avg_score != null ? Number(r.avg_score) : null,
        std_config: rawCfg,
      };
    });

    return NextResponse.json({ ok: true, exams });
  } catch (err) {
    console.error("[portal/standardized/exams GET] error:", err);
    return NextResponse.json({ ok: false, error: "Could not load JAMB CBT exams." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["teacher"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  triggerSilentBankSyncIfDue();

  try {
    await ensurePortalAuthoringSchema();
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const sql = getSql();

    // Verify teacher class assignment
    const tRows = await sql`
      SELECT classes_json FROM portal_teachers
      WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
      LIMIT 1
    `;
    const assignedClasses: string[] = Array.isArray((tRows[0] as { classes_json?: unknown } | undefined)?.classes_json)
      ? ((tRows[0] as { classes_json: unknown[] }).classes_json).map((c) => String(c || "").trim()).filter(Boolean)
      : [];

    const targetClass = String(body.target_class || body.class || assignedClasses[0] || "").trim();
    if (!targetClass) {
      return NextResponse.json({ ok: false, error: "Target class is required." }, { status: 400 });
    }
    if (assignedClasses.length > 0 && !assignedClasses.includes(targetClass)) {
      return NextResponse.json(
        { ok: false, error: `You are not assigned to class '${targetClass}'.` },
        { status: 403 }
      );
    }

    let cfg;
    try {
      cfg = await normalizeStandardizedConfig(body);
    } catch (ve) {
      return NextResponse.json(
        { ok: false, error: ve instanceof Error ? ve.message : "Invalid JAMB configuration." },
        { status: 400 }
      );
    }

    const modeLabels: Record<string, string> = {
      full_mock: "JAMB UTME Full Mock",
      subject: `JAMB ${cfg.subjects[0].name} Practice`,
      topic: `JAMB ${cfg.subjects[0].name} Topic Test`,
      custom: "JAMB Custom CBT",
    };
    const examName =
      String(body.name || "").trim() || `${modeLabels[cfg.mode] || "JAMB CBT"} (${targetClass})`;
    const subjectTag =
      cfg.subjects.length > 1 ? `JAMB UTME (${cfg.subjects.length} Subjects)` : cfg.subjects[0].name;
    const specialisation =
      String(body.specialisation_tag || body.specialisation || "General").trim().slice(0, 80) || "General";
    const active = body.active !== false;
    const maxWarnings = Math.max(1, Math.min(20, Number(body.max_warnings || 5)));
    const resultPolicy =
      String(body.result_release_policy || "immediate").toLowerCase() === "withheld"
        ? "withheld"
        : "immediate";
    const resultsReleased = resultPolicy === "immediate";

    let cfgToStore: Record<string, unknown> = { ...cfg };
    let sharedPaper = null;
    if (cfg.paper_mode === "shared") {
      sharedPaper = await assembleStandardizedPaper(cfg as unknown as Record<string, unknown>);
      if (!sharedPaper.total_questions) {
        return NextResponse.json(
          { ok: false, error: "No published JAMB questions matched this selection." },
          { status: 400 }
        );
      }
      cfgToStore = { ...cfg, _shared_paper: sharedPaper };
    } else {
      const probe = await assembleStandardizedPaper(cfg as unknown as Record<string, unknown>, "probe");
      if (!probe.total_questions) {
        return NextResponse.json(
          { ok: false, error: "No published JAMB questions matched this selection." },
          { status: 400 }
        );
      }
    }

    // Allocate next local_id cleanly (matching portal/exams convention >= 100000 for cloud-created exams)
    const maxRows = await sql`
      SELECT COALESCE(MAX(local_id), 0)::int AS mx FROM portal_exams
      WHERE school_id = ${session.schoolId}::uuid
    `;
    const nextExamId = Math.max(100001, Number((maxRows[0] as { mx?: number })?.mx || 0) + 1);

    await sql`
      INSERT INTO portal_exams (
        school_id, local_id, name, exam_class, duration, active, deactivated,
        teacher_local_id, subject_tag, specialisation, max_warnings, calculator_type,
        result_release_policy, results_released,
        difficulty_balance_mode, difficulty_mix_easy, difficulty_mix_medium, difficulty_mix_hard,
        exam_body, std_config_json, created_online, updated_at
      ) VALUES (
        ${session.schoolId}::uuid, ${nextExamId}, ${examName}, ${targetClass},
        ${cfg.duration_minutes}, ${active}, FALSE,
        ${session.localId}, ${subjectTag}, ${specialisation}, ${maxWarnings},
        ${cfg.allow_calculator ? "basic" : "none"},
        ${resultPolicy}, ${resultsReleased},
        ${cfg.difficulty_balance_mode}, ${cfg.difficulty_mix.easy}, ${cfg.difficulty_mix.medium}, ${cfg.difficulty_mix.hard},
        ${cfg.exam_body}, ${JSON.stringify(cfgToStore)}::jsonb, TRUE, NOW()
      )
    `;

    // Create matching subject sections for Exam Control Center clarity
    const maxSecRows = await sql`
      SELECT COALESCE(MAX(local_id), 0)::int AS mx FROM portal_exam_sections
      WHERE school_id = ${session.schoolId}::uuid
    `;
    let nextSecId = Math.max(100001, Number((maxSecRows[0] as { mx?: number })?.mx || 0) + 1);
    for (let i = 0; i < cfg.subjects.length; i++) {
      const s = cfg.subjects[i];
      await sql`
        INSERT INTO portal_exam_sections (
          school_id, local_id, exam_local_id, section_name, section_order,
          questions_to_show, randomize, active
        ) VALUES (
          ${session.schoolId}::uuid, ${nextSecId++}, ${nextExamId}, ${s.name}, ${i + 1},
          ${s.count}, ${cfg.paper_mode !== "shared"}, TRUE
        )
      `;
    }

    void recordPortalFeatureUsage({
      schoolId: session.schoolId,
      featureKey: "jamb_cbt_builder",
      role: "teacher",
      actorId: session.localId,
      userAgent: req.headers.get("user-agent"),
    });

    const totalQ = cfg.subjects.reduce((a, s) => a + s.count, 0);
    return NextResponse.json({
      ok: true,
      exam_id: nextExamId,
      name: examName,
      class: targetClass,
      duration: cfg.duration_minutes,
      total_questions: totalQ,
      score_scale: cfg.score_scale,
      mode: cfg.mode,
      paper_mode: cfg.paper_mode,
    });
  } catch (err) {
    console.error("[portal/standardized/exams POST] error:", err);
    return NextResponse.json({ ok: false, error: "Could not create JAMB CBT exam." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  try {
    await ensurePortalAuthoringSchema();
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const examId = Number(body.exam_id || 0);
    if (!Number.isInteger(examId) || examId <= 0) {
      return NextResponse.json({ ok: false, error: "Invalid exam_id." }, { status: 400 });
    }
    const sql = getSql();
    const rows = await sql`
      SELECT local_id, teacher_local_id, active
      FROM portal_exams
      WHERE school_id = ${session.schoolId}::uuid
        AND local_id = ${examId}
        AND LOWER(COALESCE(exam_body, '')) <> ''
      LIMIT 1
    `;
    if (!rows.length) {
      return NextResponse.json({ ok: false, error: "JAMB exam not found." }, { status: 404 });
    }
    const ex = rows[0] as { teacher_local_id?: number; active?: boolean };
    if (session.role === "teacher" && Number(ex.teacher_local_id) !== session.localId) {
      return NextResponse.json({ ok: false, error: "Only the assigned teacher or admin can toggle this exam." }, { status: 403 });
    }
    const nextActive = typeof body.active === "boolean" ? body.active : !Boolean(ex.active);
    await sql`
      UPDATE portal_exams
      SET active = ${nextActive}, updated_at = NOW()
      WHERE school_id = ${session.schoolId}::uuid AND local_id = ${examId}
    `;
    return NextResponse.json({ ok: true, exam_id: examId, active: nextActive });
  } catch (err) {
    console.error("[portal/standardized/exams PATCH] error:", err);
    return NextResponse.json({ ok: false, error: "Could not update JAMB CBT exam." }, { status: 500 });
  }
}
