/**
 * CogniTara Copilot v2.16.0 EdTech Superpowers (Online Cloud Portal / Neon Postgres).
 *
 * Mirrors Offline Studio (`cognitara/services/copilot_edtech.py`) 1-to-1:
 *  - Pure & Postgres Psychometric Item & Distractor Doctor (`computePortalExamItemDoctor` / `runPortalExamItemDoctor`)
 *  - Printable Exam Paper & Marking Scheme (`runPortalExportExamPaper`)
 *  - Monochrome Generative UI `visual_blocks` synthesizer (`buildPortalVisualBlocksFromObservations`)
 */

import { getSql } from "./db";
import { isStudentAnswerCorrect } from "./portal-grading";
import { resolveStoredAnswerLetter } from "./ai-question-copilot";
import type { PortalActor } from "./copilot-tools";
import type { PortalV2Helpers } from "./copilot-tools-v2";

function matchChoiceLetter(rawAnswer: string, o1: string, o2: string, o3: string, o4: string): string {
  const txt = String(rawAnswer || "").trim();
  if (!txt) return "";
  const up = txt.toUpperCase();
  if (up === "A" || up === "B" || up === "C" || up === "D") return up;
  const low = txt.toLowerCase();
  const pairs: Array<[string, string]> = [
    ["A", o1],
    ["B", o2],
    ["C", o3],
    ["D", o4],
  ];
  for (const [letter, opt] of pairs) {
    if (opt && opt.trim().toLowerCase() === low) return letter;
  }
  return "";
}

export interface ItemDoctorQuestionInput {
  local_id: number;
  section_local_id?: number | null;
  question: string;
  option1?: string;
  option2?: string;
  option3?: string;
  option4?: string;
  answer: string;
}

export interface ItemDoctorAttemptInput {
  id?: string | number;
  answers_json?: Record<string, unknown> | null;
  percentage?: number | string | null;
}

export function computePortalExamItemDoctor(params: {
  examId: number;
  examName: string;
  examClass: string;
  questions: ItemDoctorQuestionInput[];
  attempts: ItemDoctorAttemptInput[];
}): Record<string, unknown> {
  const sortedAttempts = [...(params.attempts || [])]
    .map((a, idx) => ({
      key: String(a.id ?? idx),
      pct: Number(a.percentage || 0),
      answers:
        a.answers_json && typeof a.answers_json === "object" && !Array.isArray(a.answers_json)
          ? (a.answers_json as Record<string, unknown>)
          : null,
    }))
    .sort((a, b) => a.pct - b.pct);

  const completedAttempts = sortedAttempts.length;
  const lowSample = completedAttempts < 5;

  const topKeys = new Set<string>();
  const bottomKeys = new Set<string>();
  if (completedAttempts >= 5) {
    const qSize = Math.max(1, Math.round(completedAttempts * 0.27));
    for (const a of sortedAttempts.slice(0, qSize)) bottomKeys.add(a.key);
    for (const a of sortedAttempts.slice(-qSize)) topKeys.add(a.key);
  }

  const items: Array<Record<string, unknown>> = [];
  let brokenCnt = 0;
  let deadCnt = 0;
  let giveawayCnt = 0;
  const accValues: number[] = [];

  params.questions.forEach((q, i) => {
    const qid = Number(q.local_id);
    const o1 = String(q.option1 || "");
    const o2 = String(q.option2 || "");
    const o3 = String(q.option3 || "");
    const o4 = String(q.option4 || "");
    const correctText = String(q.answer || "").trim();
    const ansLetter = resolveStoredAnswerLetter(correctText, o1, o2, o3, o4);

    let attCnt = 0;
    let correctCnt = 0;
    let topTotal = 0;
    let topRight = 0;
    let botTotal = 0;
    let botRight = 0;
    const dist: Record<string, number> = { A: 0, B: 0, C: 0, D: 0 };

    for (const att of sortedAttempts) {
      if (!att.answers) continue;
      const rawGiven = att.answers[String(qid)];
      if (rawGiven === undefined || rawGiven === null) continue;
      const given = String(rawGiven).trim();
      const isRight =
        Boolean(given) &&
        (isStudentAnswerCorrect(given, {
          answer: correctText,
          option1: o1,
          option2: o2,
          option3: o3,
          option4: o4,
        }) ||
          given.toUpperCase() === ansLetter);

      attCnt += 1;
      if (isRight) correctCnt += 1;
      if (topKeys.has(att.key)) {
        topTotal += 1;
        if (isRight) topRight += 1;
      }
      if (bottomKeys.has(att.key)) {
        botTotal += 1;
        if (isRight) botRight += 1;
      }
      const ch = matchChoiceLetter(given, o1, o2, o3, o4);
      if (ch && ch in dist) dist[ch] += 1;
    }

    if (attCnt === 0) return;

    const accPct = Math.round((correctCnt / attCnt) * 1000) / 10;
    accValues.push(accPct);

    const discIndex =
      !lowSample && topTotal > 0 && botTotal > 0
        ? Math.round((topRight / topTotal - botRight / botTotal) * 100) / 100
        : null;

    const deadDistractors: string[] = [];
    const flags: string[] = [];
    if (!lowSample && attCnt >= 5) {
      const optPairs: Array<[string, string]> = [
        ["A", o1],
        ["B", o2],
        ["C", o3],
        ["D", o4],
      ];
      for (const [letter, opt] of optPairs) {
        if (opt.trim() && letter !== ansLetter && dist[letter] === 0) {
          deadDistractors.push(letter);
        }
      }
      if (accPct < 25 || (discIndex !== null && discIndex < 0)) {
        flags.push("broken_or_miskeyed");
        brokenCnt += 1;
      }
      if (accPct > 95) {
        flags.push("giveaway");
        giveawayCnt += 1;
      }
      if (deadDistractors.length) {
        flags.push("dead_distractor");
        deadCnt += 1;
      }
    }

    items.push({
      question_index: i + 1,
      question_id: qid,
      question_text: String(q.question || "").slice(0, 200),
      correct_answer: ansLetter,
      attempts: attCnt,
      accuracy_pct: accPct,
      discrimination_index: discIndex,
      option_distribution: dist,
      dead_distractors: deadDistractors,
      flags,
    });
  });

  items.sort((a, b) => {
    const aBroken = (a.flags as string[]).includes("broken_or_miskeyed") ? 0 : 1;
    const bBroken = (b.flags as string[]).includes("broken_or_miskeyed") ? 0 : 1;
    if (aBroken !== bBroken) return aBroken - bBroken;
    if (Number(a.accuracy_pct) !== Number(b.accuracy_pct)) return Number(a.accuracy_pct) - Number(b.accuracy_pct);
    return Number(a.question_index) - Number(b.question_index);
  });

  const avgAcc = accValues.length
    ? Math.round((accValues.reduce((s, v) => s + v, 0) / accValues.length) * 10) / 10
    : 0;

  const visualBlocks: Array<Record<string, unknown>> = [
    {
      type: "kpi_strip",
      title: `${params.examName} Item Health`,
      items: [
        { label: "Attempts", value: String(completedAttempts) },
        { label: "Avg Accuracy", value: `${avgAcc}%` },
        { label: "Flagged", value: String(brokenCnt) },
        { label: "Dead Distractors", value: String(deadCnt) },
      ],
    },
  ];

  if (items.length) {
    visualBlocks.push({
      type: "bar_chart",
      title: "Lowest Accuracy Items",
      unit: "%",
      rows: items.slice(0, 6).map((it) => ({
        label: `Q${it.question_index}`,
        value: it.accuracy_pct,
        max: 100,
        hint: (it.flags as string[]).length ? (it.flags as string[]).join(", ") : "healthy",
      })),
    });
  }

  const out: Record<string, unknown> = {
    ok: true,
    exam_id: params.examId,
    exam_name: params.examName,
    class_name: params.examClass,
    completed_attempts: completedAttempts,
    low_sample: lowSample,
    summary: {
      items_analyzed: items.length,
      average_accuracy_pct: avgAcc,
      broken_items: brokenCnt,
      dead_distractor_items: deadCnt,
      giveaway_items: giveawayCnt,
    },
    items: items.slice(0, 25),
    visual_blocks: visualBlocks,
  };
  if (lowSample) {
    out.sample_note = `Only ${completedAttempts} completed attempt(s) recorded. Dead-distractor warnings require at least 5 attempts.`;
  }
  if (!items.length) {
    out.item_data_unavailable_reason = "No per-question response logs are recorded for this exam yet.";
  }
  return out;
}

export async function runPortalExamItemDoctor(
  actor: PortalActor,
  args: Record<string, unknown>,
  h: PortalV2Helpers
): Promise<Record<string, unknown>> {
  const sql = getSql();
  const exam = await h.resolvePortalExamForActor(actor, args.exam_id, args.exam_name, "co_teacher");
  const eid = Number(exam.local_id);
  const [qRows, attRows] = await Promise.all([
    sql`
      SELECT local_id, section_local_id, question, option1, option2, option3, option4, answer
      FROM portal_questions
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
      ORDER BY COALESCE(section_local_id, 0) ASC, display_order ASC, local_id ASC
    `,
    sql`
      SELECT id, answers_json, percentage
      FROM portal_attempts
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid} AND submitted = TRUE
    `,
  ]);
  return computePortalExamItemDoctor({
    examId: eid,
    examName: String(exam.name || `Exam #${eid}`),
    examClass: String(exam.exam_class || ""),
    questions: qRows as ItemDoctorQuestionInput[],
    attempts: attRows as ItemDoctorAttemptInput[],
  });
}

export async function runPortalExportExamPaper(
  actor: PortalActor,
  args: Record<string, unknown>,
  h: PortalV2Helpers
): Promise<Record<string, unknown>> {
  const sql = getSql();
  const exam = await h.resolvePortalExamForActor(actor, args.exam_id, args.exam_name);
  const eid = Number(exam.local_id);
  const examName = String(exam.name || `Exam #${eid}`);
  const includeAnswers = Boolean(args.include_answers);

  const [secRows, qRows] = await Promise.all([
    sql`
      SELECT local_id, section_name, section_order
      FROM portal_exam_sections
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
      ORDER BY section_order ASC, local_id ASC
    `,
    sql`
      SELECT local_id, section_local_id, question, option1, option2, option3, option4, answer, explanation
      FROM portal_questions
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
      ORDER BY COALESCE(section_local_id, 0) ASC, display_order ASC, local_id ASC
    `,
  ]);

  const secs = secRows as Array<Record<string, any>>;
  const qsAll = qRows as Array<Record<string, any>>;
  const sectionsOut: Array<Record<string, unknown>> = [];
  let qCounter = 0;

  const formatQ = (r: Record<string, any>) => {
    qCounter += 1;
    const o1 = String(r.option1 || "");
    const o2 = String(r.option2 || "");
    const o3 = String(r.option3 || "");
    const o4 = String(r.option4 || "");
    return {
      index: qCounter,
      question: String(r.question || ""),
      option1: o1,
      option2: o2,
      option3: o3,
      option4: o4,
      answer_letter: resolveStoredAnswerLetter(String(r.answer || ""), o1, o2, o3, o4),
      answer_text: String(r.answer || ""),
      explanation: String(r.explanation || ""),
    };
  };

  if (secs.length) {
    for (const s of secs) {
      const sid = Number(s.local_id);
      const secQs = qsAll.filter((q) => Number(q.section_local_id) === sid).map(formatQ);
      sectionsOut.push({ section_id: sid, section_name: String(s.section_name || "Section A"), questions: secQs });
    }
  } else {
    sectionsOut.push({ section_id: null, section_name: "Section A", questions: qsAll.map(formatQ) });
  }

  const printableCard = {
    exam_id: eid,
    exam_name: examName,
    class_name: String(exam.exam_class || ""),
    subject: String(exam.subject_tag || ""),
    duration: Number(exam.duration || 45),
    passing_score: Number(exam.passing_score || 50),
    total_questions: qCounter,
    include_answers_default: includeAnswers,
    sections: sectionsOut,
  };

  return {
    ok: true,
    exam_id: eid,
    exam_name: examName,
    total_questions: qCounter,
    printable_card: printableCard,
  };
}

export function buildPortalVisualBlocksFromObservations(
  observations: Array<{ tool: string; result?: unknown; error?: string }>,
  questionPatch?: Record<string, unknown> | null
): Array<Record<string, unknown>> {
  const blocks: Array<Record<string, unknown>> = [];
  const seen = new Set<string>();

  const push = (block: Record<string, unknown>) => {
    if (blocks.length >= 2) return;
    const btype = String(block.type || "");
    const btitle = String(block.title || "").trim().toLowerCase();
    const key = `${btype}:${btitle}`;
    if (!btype || seen.has(key)) return;
    seen.add(key);
    blocks.push(block);
  };

  const cleanObs = (observations || []).filter(
    (o) =>
      o &&
      !o.error &&
      o.result &&
      typeof o.result === "object" &&
      !(o.result as Record<string, unknown>).already_fetched
  );
  const hasStudentFocus = cleanObs.some((o) =>
    ["get_student_performance", "get_student_progression", "get_student_exam_script"].includes(String(o.tool || ""))
  );

  // Merge web_search and read_webpage citations into one clean deduplicated Web Sources card
  const mergedWebItems: Array<Record<string, unknown>> = [];
  const seenWebUrls = new Set<string>();
  let webQuery = "";
  for (const obs of [...cleanObs].reverse()) {
    const tool = String(obs.tool || "");
    if (tool !== "web_search" && tool !== "read_webpage") continue;
    const res = obs.result as Record<string, any>;
    if (!webQuery && res.query) webQuery = String(res.query);
    if (Array.isArray(res.visual_blocks)) {
      for (const b of res.visual_blocks) {
        if (b && typeof b === "object" && (b as any).type === "web_sources" && Array.isArray((b as any).items)) {
          for (const it of (b as any).items) {
            const u = String(it?.url || "").trim();
            const key = u.replace(/\/+$/, "").toLowerCase();
            if (!u || seenWebUrls.has(key)) continue;
            seenWebUrls.add(key);
            mergedWebItems.push(it);
            if (mergedWebItems.length >= 5) break;
          }
        }
      }
    }
  }
  if (mergedWebItems.length) {
    push({
      type: "web_sources",
      title: "Web Sources",
      query: webQuery,
      items: mergedWebItems.slice(0, 5),
    });
  }

  for (const obs of [...cleanObs].reverse()) {
    const res = obs.result as Record<string, any>;
    const tool = String(obs.tool || "");

    if (tool === "web_search" || tool === "read_webpage") continue;

    if (
      [
        "get_exam_item_doctor",
        "get_exam_integrity_forensics",
        "get_class_remediation_plan",
        "get_principal_executive_digest",
        "analyze_syllabus_coverage",
        "generate_stem_diagram",
      ].includes(tool) &&
      Array.isArray(res.visual_blocks)
    ) {
      for (const b of res.visual_blocks) {
        if (b && typeof b === "object") push(b as Record<string, unknown>);
      }
      continue;
    }

    if (tool === "run_school_operations_audit") {
      const score = Math.max(0, Math.min(100, Math.round(Number(res.health_score ?? res.score ?? 100))));
      const checks = Array.isArray(res.checks)
        ? res.checks.slice(0, 6).map((c: any) => ({ ok: Boolean(c?.ok), label: String(c?.label || "").slice(0, 95) }))
        : [];
      push({
        type: "readiness_ring",
        title: "School Operations Health",
        score,
        ready: Boolean(res.ready ?? score >= 75),
        checks,
      });
      if (Array.isArray(res.kpis) && res.kpis.length) {
        push({
          type: "kpi_strip",
          title: "Operational Summary",
          items: res.kpis.slice(0, 4),
        });
      }
      continue;
    }

    if (tool === "simulate_ce_admissions") {
      const cutoff = res.cutoff_pct ?? 50;
      push({
        type: "kpi_strip",
        title: `${res.ce_exam_name || "Common Entrance"} (${cutoff}% Cutoff)`,
        items: [
          { label: "Completed", value: String(res.total_completed ?? 0) },
          { label: "Qualified", value: String(res.qualified_count ?? 0) },
          { label: "Pass Rate", value: `${res.pass_rate_pct ?? 0}%` },
          { label: "Borderline", value: String(res.borderline_count ?? 0) },
        ],
      });
      const cmp = Array.isArray(res.cutoff_comparison) ? res.cutoff_comparison : [];
      if (cmp.length) {
        const maxVal = Math.max(1, Number(res.total_completed || 1));
        push({
          type: "bar_chart",
          title: "Cutoff Comparison",
          unit: " qualified",
          rows: cmp.slice(0, 6).map((c: any) => ({
            label: `${c.cutoff_pct}% Cutoff`,
            value: Number(c.qualified_count || 0),
            max: maxVal,
          })),
        });
      }
      continue;
    }

    if (tool === "get_curriculum_coverage_matrix") {
      const summary = (res.summary || {}) as Record<string, any>;
      push({
        type: "kpi_strip",
        title: "Curriculum & Teacher Coverage",
        items: [
          { label: "Classes", value: String(summary.total_classes ?? 0) },
          { label: "Full Form Teachers", value: String(summary.classes_with_form_teacher ?? 0) },
          { label: "Classes With Gaps", value: String(summary.classes_with_gaps ?? 0) },
          { label: "Unassigned Teachers", value: String(summary.unassigned_teachers_count ?? 0) },
        ],
      });
      continue;
    }

    if (tool === "get_exam_readiness_audit") {
      const score = Math.max(0, Math.min(100, Math.round(Number(res.score || 0))));
      const checks = Array.isArray(res.checks)
        ? res.checks.slice(0, 5).map((c: any) => ({ ok: Boolean(c?.ok), label: String(c?.label || "").slice(0, 90) }))
        : [];
      push({
        type: "readiness_ring",
        title: `${res.exam_name || "Exam"} Readiness`,
        score,
        ready: Boolean(res.ready),
        checks,
      });
      continue;
    }

    if (tool === "get_exam_results_summary") {
      if (hasStudentFocus) continue;
      const att = Number(res.completed_attempts ?? res.total_attempts ?? 0);
      const avg = res.average_percentage ?? res.avg_percentage ?? 0;
      const pr = res.pass_rate_pct ?? res.pass_rate ?? 0;
      const hi = res.highest_percentage ?? res.highest_score ?? 0;
      push({
        type: "kpi_strip",
        title: `${res.exam_name || "Exam"} Results`,
        items: [
          { label: "Attempts", value: String(att) },
          { label: "Average", value: `${avg}%` },
          { label: "Pass Rate", value: `${pr}%` },
          { label: "Highest", value: `${hi}%` },
        ],
      });
      continue;
    }

    if (tool === "get_daily_briefing" || tool === "get_school_overview") {
      if (hasStudentFocus) continue;
      const students = Number(res.approved_students ?? res.total_students ?? res.students_in_scope ?? 0);
      const activeEx = Number(res.active_exams ?? res.active_exams_count ?? 0);
      const liveAtt = Number(res.live_in_progress_attempts ?? res.live_attempts_count ?? 0);
      const compAtt = Number(res.completed_attempts ?? res.unreleased_exams_count ?? res.unreleased_graded_exams ?? 0);
      push({
        type: "kpi_strip",
        title: "Workspace Snapshot",
        items: [
          { label: "Students", value: String(students) },
          { label: "Active Exams", value: String(activeEx) },
          { label: "Live Now", value: String(liveAtt) },
          { label: "completed_attempts" in res ? "Completed" : "Unreleased", value: String(compAtt) },
        ],
      });
      continue;
    }

    if (tool === "compare_classes" || tool === "get_class_analytics") {
      const rowsRaw = Array.isArray(res.classes) ? res.classes : Array.isArray(res.exams) ? res.exams : [];
      const barRows = rowsRaw
        .slice(0, 6)
        .map((r: any) => ({
          label: String(r?.class || r?.class_name || r?.exam_name || r?.name || "").trim().slice(0, 26),
          value: Math.round(Number(r?.average_percentage ?? r?.avg_percentage ?? r?.avg_score ?? 0) * 10) / 10,
          max: 100,
        }))
        .filter((r: any) => Boolean(r.label));
      if (barRows.length) {
        push({ type: "bar_chart", title: "Performance Comparison", unit: "%", rows: barRows });
      }
      continue;
    }

    if (tool === "analyze_syllabus_coverage") {
      const tRows = Array.isArray(res.topics) ? (res.topics as Array<Record<string, any>>) : [];
      const maxCnt = Math.max(1, ...tRows.map((r) => Number(r?.count || 0)));
      const barRows = tRows
        .slice(0, 12)
        .map((r) => ({
          label: String(r?.topic || "").trim().slice(0, 28),
          value: Number(r?.count || 0),
          max: maxCnt,
        }))
        .filter((r) => Boolean(r.label));
      if (barRows.length) {
        push({
          type: "bar_chart",
          title: `Syllabus Coverage (${Number(res.coverage_pct ?? 0)}%)`,
          unit: " Qs",
          rows: barRows,
        });
      }
    }
  }

  if (questionPatch && Array.isArray(questionPatch.ops)) {
    const counts: Record<string, number> = { Remember: 0, Understand: 0, Apply: 0, Analyze: 0 };
    for (const op of questionPatch.ops as Array<Record<string, any>>) {
      const blRaw = String(op?.question?.bloom_level || "").trim();
      const bl = blRaw ? blRaw.charAt(0).toUpperCase() + blRaw.slice(1).toLowerCase() : "";
      if (bl in counts) counts[bl] += 1;
    }
    const entries = Object.entries(counts).filter(([, cnt]) => cnt > 0);
    const total = entries.reduce((a, [, cnt]) => a + cnt, 0);
    const maxCnt = Math.max(1, ...entries.map(([, cnt]) => cnt));
    if (total > 0) {
      push({
        type: "bar_chart",
        title: `Bloom's Taxonomy Balance (${total} Qs)`,
        unit: " Qs",
        rows: entries.map(([lvl, cnt]) => ({ label: lvl, value: cnt, max: maxCnt })),
      });
    }
  }

  return blocks.slice(0, 2);
}
