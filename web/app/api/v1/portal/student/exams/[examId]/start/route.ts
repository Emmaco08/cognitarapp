import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { requirePortalAccess } from "@/lib/portal-auth";
import { finalizePortalAttempt } from "@/lib/portal-grading";
import { ensurePortalAuthoringSchema } from "@/lib/portal-schema";
import {
  normalizeBalanceMode,
  normalizeMix,
  selectBalancedSectionItems,
} from "@/lib/question-balancer";
import { recordPortalFeatureUsage } from "@/lib/usage-telemetry";
import {
  AssembledPaper,
  assembleStandardizedPaper,
  stripStandardizedPaperForStudent,
} from "@/lib/standardized-exam-engine";
import { triggerSilentBankSyncIfDue } from "@/lib/standardized-bank-sync";

export const dynamic = "force-dynamic";

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ examId: string }> }
) {
  const gate = await requirePortalAccess(req, ["student"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  void recordPortalFeatureUsage({
    schoolId: session.schoolId,
    featureKey: "student_exam_taking",
    role: "student",
    actorId: session.localId,
    userAgent: req.headers.get("user-agent"),
  });

  try {
    await ensurePortalAuthoringSchema();
    const { examId } = await context.params;
    const examLocalId = Number(examId);
    if (!Number.isInteger(examLocalId) || examLocalId <= 0) {
      return NextResponse.json({ ok: false, message: "Invalid exam ID." }, { status: 400 });
    }

    const sql = getSql();
    const [examRows, stuRows] = await Promise.all([
      sql`
        SELECT * FROM portal_exams
        WHERE school_id = ${session.schoolId}::uuid
          AND local_id = ${examLocalId}
          AND active = TRUE
          AND deactivated = FALSE
        LIMIT 1
      `,
      sql`
        SELECT student_class, specialisation, status
        FROM portal_students
        WHERE school_id = ${session.schoolId}::uuid
          AND local_id = ${session.localId}
        LIMIT 1
      `,
    ]);
    if (!examRows.length) {
      return NextResponse.json({ ok: false, message: "This exam is not currently active." }, { status: 404 });
    }
    if (!stuRows.length || String(stuRows[0].status || "").trim().toLowerCase() !== "approved") {
      return NextResponse.json(
        { ok: false, message: "Your student account is not approved to take examinations." },
        { status: 403 }
      );
    }
    const exam = examRows[0] as Record<string, any>;
    const liveClass = String(stuRows[0].student_class || "").trim().toLowerCase();
    const liveSpec = String(stuRows[0].specialisation || "").trim().toLowerCase();
    const examClass = String(exam.exam_class || "").trim().toLowerCase();
    const examSpec = String(exam.specialisation || "").trim().toLowerCase();
    if (examClass && examClass !== "general" && examClass !== "all" && liveClass && examClass !== liveClass) {
      return NextResponse.json(
        { ok: false, message: "This examination is not assigned to your class." },
        { status: 403 }
      );
    }
    if (examSpec && examSpec !== "general" && examSpec !== "all" && liveSpec !== examSpec) {
      return NextResponse.json(
        { ok: false, message: "This examination is restricted to a different specialisation track." },
        { status: 403 }
      );
    }
    const examBody = String(exam.exam_body || "").trim().toLowerCase();

    // Standardized Exam Body branch (JAMB UTME, future WAEC / NECO / JUPEB / BECE)
    if (examBody) {
      triggerSilentBankSyncIfDue();
      void recordPortalFeatureUsage({
        schoolId: session.schoolId,
        featureKey: "jamb_cbt_exam_room",
        role: "student",
        actorId: session.localId,
        userAgent: req.headers.get("user-agent"),
      });

      const existingStdAttempts = await sql`
        SELECT * FROM portal_attempts
        WHERE school_id = ${session.schoolId}::uuid
          AND student_local_id = ${session.localId}
          AND exam_local_id = ${examLocalId}
        LIMIT 1
      `;
      let attempt = existingStdAttempts[0] as Record<string, any> | undefined;

      if (attempt?.submitted) {
        let safeJambResult: Record<string, unknown> | null = null;
        if (attempt.results_released && attempt.std_result_json && typeof attempt.std_result_json === "object") {
          const { review: _omitted, ...rest } = attempt.std_result_json as Record<string, unknown>;
          safeJambResult = rest;
        }
        return NextResponse.json({
          ok: true,
          already_submitted: true,
          exam_body: examBody,
          student: {
            full_name: session.fullName,
            username: session.username,
            student_class: String(stuRows[0].student_class || session.studentClass || ""),
          },
          exam_name: String(exam.name),
          result: {
            attempt_id: String(attempt.id),
            score: attempt.results_released ? Number(attempt.score || 0) : null,
            total: attempt.results_released ? Number(attempt.total || 0) : null,
            percentage: attempt.results_released ? Number(attempt.percentage || 0) : null,
            grade_label: attempt.results_released ? String(attempt.grade_label || "") : null,
            grade_remark: attempt.results_released ? String(attempt.grade_remark || "") : null,
            results_released: Boolean(attempt.results_released),
            jamb_result: safeJambResult,
          },
        });
      }

      const nowMs = Date.now();
      const durationSec = Math.max(60, Number(exam.duration || 120) * 60);
      const rawCfg = (exam.std_config_json && typeof exam.std_config_json === "object"
        ? exam.std_config_json
        : {}) as Record<string, any>;

      let paper: AssembledPaper | null =
        attempt?.std_paper_json && typeof attempt.std_paper_json === "object" && Array.isArray(attempt.std_paper_json.questions)
          ? (attempt.std_paper_json as AssembledPaper)
          : null;

      if (!attempt || !paper || !paper.questions.length) {
        if (
          rawCfg._shared_paper &&
          typeof rawCfg._shared_paper === "object" &&
          Array.isArray(rawCfg._shared_paper.questions) &&
          rawCfg._shared_paper.questions.length > 0
        ) {
          paper = rawCfg._shared_paper as AssembledPaper;
        } else {
          paper = await assembleStandardizedPaper(rawCfg);
        }
        if (!paper || !paper.questions.length) {
          return NextResponse.json(
            { ok: false, message: "No published JAMB questions are currently available for this exam configuration." },
            { status: 400 }
          );
        }

        const totalScale = Number(paper.score_scale || 400);
        if (!attempt) {
          const deadlineIso = new Date(nowMs + durationSec * 1000).toISOString();
          const inserted = await sql`
            INSERT INTO portal_attempts (
              school_id, student_local_id, exam_local_id, total, status, submitted,
              started_at, authoritative_deadline, remaining_time, warnings_count,
              is_paused, force_submit, results_released, answers_json,
              question_order_json, option_shuffle_json, std_paper_json,
              origin, synced_to_desktop, updated_at
            ) VALUES (
              ${session.schoolId}::uuid,
              ${session.localId},
              ${examLocalId},
              ${totalScale},
              'in_progress',
              FALSE,
              NOW(),
              ${deadlineIso}::timestamptz,
              ${durationSec},
              0,
              FALSE,
              FALSE,
              ${String(exam.result_release_policy || "immediate") !== "withheld"},
              '{}'::jsonb,
              '[]'::jsonb,
              '{}'::jsonb,
              ${JSON.stringify(paper)}::jsonb,
              'online',
              FALSE,
              NOW()
            )
            ON CONFLICT (school_id, student_local_id, exam_local_id) DO NOTHING
            RETURNING *
          `;
          if (inserted.length) {
            attempt = inserted[0] as Record<string, any>;
          } else {
            const existingAfterRace = await sql`
              SELECT * FROM portal_attempts
              WHERE school_id = ${session.schoolId}::uuid
                AND student_local_id = ${session.localId}
                AND exam_local_id = ${examLocalId}
              LIMIT 1
            `;
            attempt = existingAfterRace[0] as Record<string, any>;
            if (attempt?.std_paper_json && typeof attempt.std_paper_json === "object" && Array.isArray(attempt.std_paper_json.questions)) {
              paper = attempt.std_paper_json as AssembledPaper;
            }
          }
        } else {
          await sql`
            UPDATE portal_attempts
            SET std_paper_json = ${JSON.stringify(paper)}::jsonb,
                total = ${totalScale},
                updated_at = NOW()
            WHERE id = ${attempt.id}::uuid AND school_id = ${session.schoolId}::uuid
          `;
        }
      }

      const deadlineMs = attempt.authoritative_deadline
        ? new Date(attempt.authoritative_deadline).getTime()
        : nowMs + durationSec * 1000;
      const isPaused = Boolean(exam.is_paused_all || attempt.is_paused);
      const remainingSec = isPaused
        ? Math.max(0, Number(attempt.remaining_time || 0))
        : Math.max(0, Math.floor((deadlineMs - nowMs) / 1000));

      if (!isPaused && (remainingSec <= 0 || Boolean(attempt.force_submit))) {
        const graded = await finalizePortalAttempt({
          schoolId: session.schoolId,
          attemptId: String(attempt.id),
          autoSubmitted: true,
        });
        return NextResponse.json({
          ok: true,
          already_submitted: true,
          time_expired: true,
          exam_body: examBody,
          student: {
            full_name: session.fullName,
            username: session.username,
            student_class: session.studentClass || "",
          },
          exam_name: String(exam.name),
          result: {
            attempt_id: graded.attempt_id,
            score: graded.results_released ? graded.score : null,
            total: graded.results_released ? graded.total : null,
            percentage: graded.results_released ? graded.percentage : null,
            grade_label: graded.results_released ? graded.grade_label : null,
            grade_remark: graded.results_released ? graded.grade_remark : null,
            results_released: graded.results_released,
            jamb_result: graded.results_released ? graded.jamb_result || null : null,
          },
        });
      }

      const studentPaper = stripStandardizedPaperForStudent(paper);
      return NextResponse.json({
        ok: true,
        already_submitted: false,
        exam_body: examBody,
        student: {
          full_name: session.fullName,
          username: session.username,
          student_class: session.studentClass || "",
        },
        attempt: {
          id: String(attempt.id),
          exam_local_id: examLocalId,
          exam_name: String(exam.name),
          exam_class: String(exam.exam_class || ""),
          exam_body: examBody,
          duration_minutes: Number(exam.duration || paper.duration_minutes || 120),
          calculator_type: paper.allow_calculator ? "basic" : "none",
          max_warnings: Number(exam.max_warnings || 5),
          anti_cheating_profile: String(exam.anti_cheating_profile || "medium"),
          warnings_count: Number(attempt.warnings_count || 0),
          remaining_seconds: remainingSec,
          authoritative_deadline: attempt.authoritative_deadline
            ? new Date(attempt.authoritative_deadline).toISOString()
            : new Date(nowMs + remainingSec * 1000).toISOString(),
          is_paused: isPaused,
          answers: attempt.answers_json && typeof attempt.answers_json === "object" ? attempt.answers_json : {},
        },
        std_paper: studentPaper,
        questions: [],
      });
    }

    // Load all questions, sections, and passage groups in one parallel round-trip
    // Note: `difficulty` is strictly internal for balanced paper assembly and NEVER serialized to students.
    const [allQuestions, sections, groups, existingAttempts] = await Promise.all([
      sql`
        SELECT local_id, section_local_id, group_local_id, question, option1, option2, option3, option4,
               image_data, display_order, mandatory, COALESCE(difficulty, 'medium') AS _internal_tier
        FROM portal_questions
        WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examLocalId}
        ORDER BY display_order ASC, local_id ASC
      `,
      sql`
        SELECT local_id, section_name, questions_to_show, randomize, section_order, active
        FROM portal_exam_sections
        WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examLocalId} AND active = TRUE
        ORDER BY section_order ASC, local_id ASC
      `,
      sql`
        SELECT local_id, section_local_id, group_name, group_type, group_content, instruction_text, group_image_data, display_order
        FROM portal_exam_groups
        WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examLocalId}
        ORDER BY display_order ASC, local_id ASC
      `,
      sql`
        SELECT * FROM portal_attempts
        WHERE school_id = ${session.schoolId}::uuid
          AND student_local_id = ${session.localId}
          AND exam_local_id = ${examLocalId}
        LIMIT 1
      `,
    ]);

    if (!allQuestions.length) {
      return NextResponse.json({ ok: false, message: "This exam has no questions yet." }, { status: 400 });
    }

    const qById = new Map<number, Record<string, any>>();
    for (const q of allQuestions as Record<string, any>[]) {
      qById.set(Number(q.local_id), q);
    }

    let attempt = existingAttempts[0] as Record<string, any> | undefined;

    // Already submitted? Return clean score state immediately
    if (attempt?.submitted) {
      return NextResponse.json({
        ok: true,
        already_submitted: true,
        result: {
          attempt_id: String(attempt.id),
          score: attempt.results_released ? Number(attempt.score || 0) : null,
          total: attempt.results_released ? Number(attempt.total || 0) : null,
          percentage: attempt.results_released ? Number(attempt.percentage || 0) : null,
          grade_label: attempt.results_released ? String(attempt.grade_label || "") : null,
          grade_remark: attempt.results_released ? String(attempt.grade_remark || "") : null,
          results_released: Boolean(attempt.results_released),
        },
      });
    }

    const nowMs = Date.now();
    const durationSec = Math.max(60, Number(exam.duration || 30) * 60);

    if (!attempt) {
      const balanceMode = normalizeBalanceMode(exam.difficulty_balance_mode);
      const balanceMix = normalizeMix(
        Number(exam.difficulty_mix_easy ?? 30),
        Number(exam.difficulty_mix_medium ?? 50),
        Number(exam.difficulty_mix_hard ?? 20)
      );
      const groupMetaById = new Map<number, Record<string, any>>();
      for (const g of groups as Record<string, any>[]) {
        groupMetaById.set(Number(g.local_id), g);
      }

      // Build equitable per-section question order honoring passages, mandatory flag, randomize & difficulty balance
      let selectedOrder: number[] = [];
      if (sections.length) {
        for (const sec of sections as Record<string, any>[]) {
          const secQs = (allQuestions as Record<string, any>[]).filter(
            (q) => Number(q.section_local_id) === Number(sec.local_id)
          );
          const limit = Number(sec.questions_to_show || 0);
          const groupBuckets = new Map<number, Record<string, any>[]>();
          const standaloneMand: Record<string, any>[] = [];
          const standaloneNorm: Record<string, any>[] = [];

          for (const q of secQs) {
            const gid = q.group_local_id != null ? Number(q.group_local_id) : null;
            const gInfo = gid != null ? groupMetaById.get(gid) : null;
            if (gid != null && gInfo && ["sequence", "comprehension"].includes(String(gInfo.group_type || ""))) {
              if (!groupBuckets.has(gid)) groupBuckets.set(gid, []);
              groupBuckets.get(gid)!.push(q);
            } else if (q.mandatory) {
              standaloneMand.push(q);
            } else {
              standaloneNorm.push(q);
            }
          }

          type Unit = { questions: Record<string, any>[]; groupType?: string };
          const mandUnits: Unit[] = [];
          const normUnits: Unit[] = [];

          for (const [gid, gQs] of groupBuckets.entries()) {
            const gType = String(groupMetaById.get(gid)?.group_type || "comprehension");
            const unit: Unit = {
              questions: gQs.map((q) => ({ ...q, difficulty: q._internal_tier })),
              groupType: gType,
            };
            if (gQs.some((q) => Boolean(q.mandatory))) mandUnits.push(unit);
            else normUnits.push(unit);
          }
          for (const q of standaloneMand) {
            mandUnits.push({ questions: [{ ...q, difficulty: q._internal_tier }] });
          }
          for (const q of standaloneNorm) {
            normUnits.push({ questions: [{ ...q, difficulty: q._internal_tier }] });
          }

          const { selected } = selectBalancedSectionItems({
            normalItems: normUnits,
            mandatoryItems: mandUnits,
            targetCount: limit > 0 ? limit : secQs.length,
            balanceMode,
            mix: balanceMix,
            randomize: Boolean(sec.randomize),
          });
          for (const unit of selected) {
            const qs =
              unit.groupType === "comprehension" && Boolean(sec.randomize)
                ? shuffle(unit.questions)
                : unit.questions;
            for (const q of qs) selectedOrder.push(Number(q.local_id));
          }
        }
        // Append any unsectioned questions cleanly if sections existed but left orphan questions
        const seen = new Set(selectedOrder);
        for (const q of allQuestions as Record<string, any>[]) {
          if (q.section_local_id == null && !seen.has(Number(q.local_id))) {
            selectedOrder.push(Number(q.local_id));
          }
        }
      }
      if (!selectedOrder.length) {
        const units = (allQuestions as Record<string, any>[]).map((q) => ({
          questions: [{ ...q, difficulty: q._internal_tier } as Record<string, any>],
          mandatory: Boolean(q.mandatory),
        }));
        const { selected } = selectBalancedSectionItems({
          normalItems: units.filter((u) => !u.mandatory),
          mandatoryItems: units.filter((u) => u.mandatory),
          targetCount: units.length,
          balanceMode,
          mix: balanceMix,
          randomize: Boolean(exam.randomize_questions),
        });
        selectedOrder = selected.map((u) => Number((u.questions[0] as Record<string, any>).local_id));
      }

      // Shuffle A-D options per question only when randomize_options is enabled
      const shouldShuffleOpts = exam.randomize_options !== false;
      const optionShuffle: Record<string, string[]> = {};
      for (const qid of selectedOrder) {
        const q = qById.get(qid);
        if (!q) continue;
        const opts = [q.option1, q.option2, q.option3, q.option4]
          .map((o) => String(o || ""))
          .filter((o) => o.trim() !== "");
        optionShuffle[String(qid)] = shouldShuffleOpts ? shuffle(opts) : opts;
      }

      const deadlineIso = new Date(nowMs + durationSec * 1000).toISOString();
      const inserted = await sql`
        INSERT INTO portal_attempts (
          school_id, student_local_id, exam_local_id, total, status, submitted,
          started_at, authoritative_deadline, remaining_time, warnings_count,
          is_paused, force_submit, results_released, answers_json,
          question_order_json, option_shuffle_json, origin, synced_to_desktop, updated_at
        ) VALUES (
          ${session.schoolId}::uuid,
          ${session.localId},
          ${examLocalId},
          ${selectedOrder.length},
          'in_progress',
          FALSE,
          NOW(),
          ${deadlineIso}::timestamptz,
          ${durationSec},
          0,
          FALSE,
          FALSE,
          ${String(exam.result_release_policy || "immediate") !== "withheld"},
          '{}'::jsonb,
          ${JSON.stringify(selectedOrder)}::jsonb,
          ${JSON.stringify(optionShuffle)}::jsonb,
          'online',
          FALSE,
          NOW()
        )
        ON CONFLICT (school_id, student_local_id, exam_local_id) DO NOTHING
        RETURNING *
      `;
      if (inserted.length) {
        attempt = inserted[0] as Record<string, any>;
      } else {
        const existingAfterRace = await sql`
          SELECT * FROM portal_attempts
          WHERE school_id = ${session.schoolId}::uuid
            AND student_local_id = ${session.localId}
            AND exam_local_id = ${examLocalId}
          LIMIT 1
        `;
        attempt = existingAfterRace[0] as Record<string, any>;
      }
    }

    // Check if deadline already expired while resuming -> auto-submit immediately!
    const deadlineMs = attempt.authoritative_deadline
      ? new Date(attempt.authoritative_deadline).getTime()
      : nowMs + durationSec * 1000;
    const isPaused = Boolean(exam.is_paused_all || attempt.is_paused);
    const remainingSec = isPaused
      ? Math.max(0, Number(attempt.remaining_time || 0))
      : Math.max(0, Math.floor((deadlineMs - nowMs) / 1000));

    if (!isPaused && (remainingSec <= 0 || Boolean(attempt.force_submit))) {
      const graded = await finalizePortalAttempt({
        schoolId: session.schoolId,
        attemptId: String(attempt.id),
        autoSubmitted: true,
      });
      return NextResponse.json({
        ok: true,
        already_submitted: true,
        time_expired: true,
        result: {
          attempt_id: graded.attempt_id,
          score: graded.results_released ? graded.score : null,
          total: graded.results_released ? graded.total : null,
          percentage: graded.results_released ? graded.percentage : null,
          grade_label: graded.results_released ? graded.grade_label : null,
          grade_remark: graded.results_released ? graded.grade_remark : null,
          results_released: graded.results_released,
        },
      });
    }

    const orderIds: number[] = Array.isArray(attempt.question_order_json) && attempt.question_order_json.length
      ? attempt.question_order_json.map((n: unknown) => Number(n))
      : (allQuestions as Record<string, any>[]).map((q) => Number(q.local_id));
    const optMap: Record<string, string[]> =
      attempt.option_shuffle_json && typeof attempt.option_shuffle_json === "object"
        ? attempt.option_shuffle_json
        : {};

    const groupById = new Map<number, Record<string, any>>();
    for (const g of groups as Record<string, any>[]) {
      groupById.set(Number(g.local_id), g);
    }
    const secById = new Map<number, string>();
    for (const s of sections as Record<string, any>[]) {
      secById.set(Number(s.local_id), String(s.section_name || ""));
    }

    const orderedQuestions = orderIds
      .map((qid) => qById.get(qid))
      .filter((q): q is Record<string, any> => Boolean(q))
      .map((q, idx) => {
        const defaultOpts = [q.option1, q.option2, q.option3, q.option4]
          .map((o) => String(o || ""))
          .filter((o) => o.trim() !== "");
        const opts = Array.isArray(optMap[String(q.local_id)]) && optMap[String(q.local_id)].length
          ? optMap[String(q.local_id)]
          : defaultOpts;
        const grp = q.group_local_id != null ? groupById.get(Number(q.group_local_id)) : null;
        return {
          index: idx,
          local_id: Number(q.local_id),
          section_name: q.section_local_id != null ? secById.get(Number(q.section_local_id)) || "" : "",
          passage: grp
            ? {
                name: String(grp.group_name || ""),
                content: String(grp.group_content || ""),
                instruction: String(grp.instruction_text || ""),
                image_data: String(grp.group_image_data || ""),
              }
            : null,
          question: String(q.question || ""),
          image_data: String(q.image_data || ""),
          options: opts,
        };
      });

    return NextResponse.json({
      ok: true,
      already_submitted: false,
      student: {
        full_name: session.fullName,
        username: session.username,
        student_class: session.studentClass || "",
      },
      attempt: {
        id: String(attempt.id),
        exam_local_id: examLocalId,
        exam_name: String(exam.name),
        exam_class: String(exam.exam_class || ""),
        duration_minutes: Number(exam.duration || 30),
        calculator_type: String(exam.calculator_type || "none"),
        max_warnings: Number(exam.max_warnings || 5),
        anti_cheating_profile: String(exam.anti_cheating_profile || "medium"),
        warnings_count: Number(attempt.warnings_count || 0),
        remaining_seconds: remainingSec,
        authoritative_deadline: attempt.authoritative_deadline
          ? new Date(attempt.authoritative_deadline).toISOString()
          : new Date(nowMs + remainingSec * 1000).toISOString(),
        is_paused: isPaused,
        answers: attempt.answers_json && typeof attempt.answers_json === "object" ? attempt.answers_json : {},
      },
      questions: orderedQuestions,
    });
  } catch (err) {
    console.error("Student start exam error:", err);
    return NextResponse.json({ ok: false, message: "Could not start examination." }, { status: 500 });
  }
}
