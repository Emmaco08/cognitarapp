/**
 * CogniTara Copilot v2.17.0 - Exam Integrity Forensics, Class Remediation Engine,
 * Student Exam Script Inspection & Principal Executive Digest (Online Cloud Portal).
 *
 * Mirrors `cognitara/services/copilot_forensics.py` 1-to-1.
 */

import { getSql } from "./db";
import type { PortalActor } from "./copilot-tools";

export function parseQidKey(qk: string): number {
  const cleaned = String(qk || "").trim().replace(/^q/i, "");
  const n = Number(cleaned);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

export function normLetter(raw: unknown, qRow?: Record<string, any> | null): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (qRow) {
    const sLow = s.toLowerCase().replace(/\s+/g, " ");
    const keys = ["option1", "option2", "option3", "option4"];
    for (let i = 0; i < keys.length; i++) {
      const opt = String(qRow[keys[i]] || "").trim().toLowerCase().replace(/\s+/g, " ");
      if (opt && opt === sLow) return ["A", "B", "C", "D"][i];
    }
  }
  const su = s.toUpperCase();
  if (su === "A" || su === "B" || su === "C" || su === "D") return su;
  if (su === "1" || su === "2" || su === "3" || su === "4") return ["A", "B", "C", "D"][Number(su) - 1];
  if (su.length >= 2 && "ABCD".includes(su[0]) && [".", ")", " ", ":"].includes(su[1])) return su[0];
  return "";
}

export function resolveCorrectLetter(q: Record<string, any>): string {
  const ans = String(q.answer || "").trim();
  if (!ans) return "A";
  const low = ans.toLowerCase().replace(/\s+/g, " ");
  const keys = ["option1", "option2", "option3", "option4"];
  for (let i = 0; i < keys.length; i++) {
    const opt = String(q[keys[i]] || "").trim().toLowerCase().replace(/\s+/g, " ");
    if (opt && opt === low) {
      return ["A", "B", "C", "D"][i];
    }
  }
  const l = normLetter(ans);
  return l || "A";
}

function optionText(q: Record<string, any>, letter: string): string {
  const map: Record<string, string> = { A: "option1", B: "option2", C: "option3", D: "option4" };
  const k = map[letter.toUpperCase()];
  return k ? String(q[k] || "").trim().slice(0, 140) : "";
}

export interface ForensicsAttemptInput {
  student_id: number;
  student_name: string;
  percentage: number;
  warnings_count: number;
  elapsed_seconds?: number | null;
  responses: Array<{
    question_id: number;
    user_answer: string;
    is_correct: boolean;
    time_spent?: number | null;
  }>;
}

export function computeForensicsFromAttempts(params: {
  examId?: number;
  examName: string;
  examClass: string;
  examDurationMin: number;
  attempts: ForensicsAttemptInput[];
  priorAvgs?: Record<number, { avg: number; count: number }>;
}): Record<string, any> {
  const { examId, examName, examClass, examDurationMin, attempts, priorAvgs = {} } = params;
  const cohortSize = attempts.length;
  const collusionPairs: Array<Record<string, any>> = [];
  let collusionSkippedReason = "";

  if (cohortSize < 3) {
    collusionSkippedReason =
      "Cohort has fewer than 3 submitted attempts; pairwise collusion scan skipped to avoid false positives.";
  } else {
    const capped = attempts.slice(0, 250);
    const wrongMaps = capped.map((att) => {
      const wmap = new Map<number, string>();
      for (const r of att.responses || []) {
        if (!r.is_correct) {
          const ua = normLetter(r.user_answer);
          const qid = Number(r.question_id || 0);
          if (qid > 0 && ua) wmap.set(qid, ua);
        }
      }
      return { att, wmap };
    });

    const rawPairs: Array<Record<string, any>> = [];
    for (let i = 0; i < wrongMaps.length; i++) {
      const a = wrongMaps[i];
      if (a.wmap.size < 3) continue;
      for (let j = i + 1; j < wrongMaps.length; j++) {
        const b = wrongMaps[j];
        if (b.wmap.size < 3) continue;
        let sharedWrong = 0;
        for (const [qid, ans] of a.wmap.entries()) {
          if (b.wmap.get(qid) === ans) sharedWrong += 1;
        }
        if (sharedWrong < 3) continue;
        const denom = Math.min(a.wmap.size, b.wmap.size);
        const overlapPct = denom > 0 ? Math.round((sharedWrong / denom) * 1000) / 10 : 0;
        if (overlapPct >= 60.0) {
          rawPairs.push({
            student_a_id: a.att.student_id,
            student_a: a.att.student_name,
            student_b_id: b.att.student_id,
            student_b: b.att.student_name,
            shared_wrong_count: sharedWrong,
            overlap_pct: overlapPct,
          });
        }
      }
    }
    rawPairs.sort((x, y) => y.overlap_pct - x.overlap_pct || y.shared_wrong_count - x.shared_wrong_count);
    collusionPairs.push(...rawPairs.slice(0, 10));
  }

  const collusionBySid = new Map<number, number>();
  for (const p of collusionPairs) {
    collusionBySid.set(p.student_a_id, Math.max(collusionBySid.get(p.student_a_id) || 0, p.overlap_pct));
    collusionBySid.set(p.student_b_id, Math.max(collusionBySid.get(p.student_b_id) || 0, p.overlap_pct));
  }

  const flaggedStudents: Array<Record<string, any>> = [];
  let rapidGuessCount = 0;
  let speedAnomalyCount = 0;
  let spikeCount = 0;
  let highWarningCount = 0;

  for (const att of attempts) {
    const sid = Number(att.student_id);
    const pct = Math.round(Number(att.percentage || 0) * 10) / 10;
    const warnings = Number(att.warnings_count || 0);
    const resps = att.responses || [];

    const flags: string[] = [];
    let risk = 0;
    let fastRatio = 0;
    let avgSecPerQ: number | null = null;

    const itemTimes = resps.map((r) => r.time_spent).filter((t): t is number => typeof t === "number" && t >= 0);
    if (itemTimes.length) {
      const fastCnt = itemTimes.filter((t) => t <= 3).length;
      fastRatio = fastCnt / itemTimes.length;
      avgSecPerQ = Math.round((itemTimes.reduce((a, b) => a + b, 0) / itemTimes.length) * 10) / 10;
    } else if (typeof att.elapsed_seconds === "number" && att.elapsed_seconds > 0 && examDurationMin > 0) {
      const durSec = Math.max(60, examDurationMin * 60);
      if (att.elapsed_seconds / durSec < 0.2) fastRatio = 0.8;
      if (resps.length > 0) avgSecPerQ = Math.round((att.elapsed_seconds / resps.length) * 10) / 10;
    }

    if (fastRatio >= 0.5) {
      if (pct < 40) {
        flags.push("Rapid guessing (fast responses with low accuracy)");
        risk += 35;
        rapidGuessCount += 1;
      } else if (pct >= 80) {
        flags.push("Speed anomaly (unusually fast with high score)");
        risk += 45;
        speedAnomalyCount += 1;
      }
    }

    const cov = collusionBySid.get(sid) || 0;
    if (cov >= 60) {
      flags.push(`Wrong-answer collusion overlap (${cov}%)`);
      risk += 40;
    }

    const prior = priorAvgs[sid];
    if (prior && prior.count >= 2 && pct - prior.avg >= 30) {
      const delta = Math.round((pct - prior.avg) * 10) / 10;
      flags.push(`Score spike (+${delta}% above prior ${prior.count}-exam avg of ${prior.avg}%)`);
      risk += 25;
      spikeCount += 1;
    }

    if (warnings >= 3) {
      flags.push(`High integrity warnings (${warnings})`);
      risk += Math.min(30, warnings * 6);
      highWarningCount += 1;
    }

    risk = Math.max(0, Math.min(100, Math.round(risk)));
    if (flags.length) {
      flaggedStudents.push({
        student_id: sid,
        student_name: att.student_name,
        percentage: pct,
        warnings_count: warnings,
        avg_seconds_per_question: avgSecPerQ,
        risk_score: risk,
        flags,
      });
    }
  }

  flaggedStudents.sort((a, b) => b.risk_score - a.risk_score || b.warnings_count - a.warnings_count);

  const visualBlocks: Array<Record<string, any>> = [
    {
      type: "kpi_strip",
      title: `${examName} Integrity Forensics`,
      items: [
        { label: "Reviewed", value: String(cohortSize) },
        { label: "Flagged", value: String(flaggedStudents.length) },
        { label: "Collusion Pairs", value: String(collusionPairs.length) },
        { label: "Timing Anomalies", value: String(rapidGuessCount + speedAnomalyCount) },
      ],
    },
  ];
  if (flaggedStudents.length) {
    visualBlocks.push({
      type: "bar_chart",
      title: "Top Integrity Risk Scores",
      unit: "/100",
      rows: flaggedStudents.slice(0, 6).map((f) => ({
        label: String(f.student_name).slice(0, 24),
        value: f.risk_score,
        max: 100,
      })),
    });
  }

  return {
    exam_id: examId,
    exam_name: examName,
    class: examClass,
    cohort_size: cohortSize,
    flagged_count: flaggedStudents.length,
    collusion_pairs: collusionPairs,
    collusion_skipped_reason: collusionSkippedReason,
    flagged_students: flaggedStudents.slice(0, 20),
    summary_counts: {
      rapid_guessing: rapidGuessCount,
      speed_anomalies: speedAnomalyCount,
      score_spikes: spikeCount,
      high_warnings: highWarningCount,
    },
    visual_blocks: visualBlocks,
  };
}

export async function runPortalExamIntegrityForensics(
  actor: PortalActor,
  examRow: Record<string, any>
): Promise<Record<string, any>> {
  const sql = getSql();
  const eid = Number(examRow.local_id);
  const ename = String(examRow.name || `Exam #${eid}`);
  const ecls = String(examRow.exam_class || "");
  const edur = Number(examRow.duration || 45);

  const [attRows, qRows] = await Promise.all([
    sql`
      SELECT a.student_local_id, a.score, a.total, a.percentage, a.warnings_count,
             a.started_at, a.completed_at, a.answers_json,
             COALESCE(s.full_name, s.username, 'Student') AS student_name
      FROM portal_attempts a
      LEFT JOIN portal_students s ON s.school_id = a.school_id AND s.local_id = a.student_local_id
      WHERE a.school_id = ${actor.schoolId}::uuid AND a.exam_local_id = ${eid} AND a.submitted = TRUE
      ORDER BY a.completed_at DESC NULLS LAST
      LIMIT 250
    `,
    sql`
      SELECT local_id, answer, option1, option2, option3, option4
      FROM portal_questions
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
    `,
  ]);

  const corrByQid = new Map<number, string>();
  const qById = new Map<number, Record<string, any>>();
  for (const q of qRows as Array<Record<string, any>>) {
    const lid = Number(q.local_id);
    qById.set(lid, q);
    corrByQid.set(lid, resolveCorrectLetter(q));
  }

  const sids = Array.from(
    new Set((attRows as Array<Record<string, any>>).map((r) => Number(r.student_local_id)).filter((n) => n > 0))
  );
  const priorAvgs: Record<number, { avg: number; count: number }> = {};
  if (sids.length) {
    const pRows = (await sql`
      SELECT student_local_id, AVG(percentage) AS avg_pct, COUNT(*)::int AS cnt
      FROM portal_attempts
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id != ${eid} AND submitted = TRUE
        AND student_local_id = ANY(${sids}::int[])
      GROUP BY student_local_id
    `) as Array<Record<string, any>>;
    for (const pr of pRows) {
      priorAvgs[Number(pr.student_local_id)] = {
        avg: Math.round(Number(pr.avg_pct || 0) * 10) / 10,
        count: Number(pr.cnt || 0),
      };
    }
  }

  const attempts: ForensicsAttemptInput[] = (attRows as Array<Record<string, any>>).map((r) => {
    const ansObj = r.answers_json && typeof r.answers_json === "object" ? (r.answers_json as Record<string, any>) : {};
    const responses: ForensicsAttemptInput["responses"] = [];
    for (const [qk, val] of Object.entries(ansObj)) {
      const qid = parseQidKey(qk);
      if (qid <= 0) continue;
      const ua = normLetter(
        typeof val === "object" && val ? (val as any).answer ?? (val as any).selected : val,
        qById.get(qid)
      );
      const corr = corrByQid.get(qid) || "";
      responses.push({
        question_id: qid,
        user_answer: ua,
        is_correct: Boolean(ua && corr && ua === corr),
      });
    }
    let elapsedSec: number | null = null;
    if (r.started_at && r.completed_at) {
      const diff = Math.floor((new Date(r.completed_at).getTime() - new Date(r.started_at).getTime()) / 1000);
      if (Number.isFinite(diff) && diff > 0) elapsedSec = diff;
    }
    return {
      student_id: Number(r.student_local_id),
      student_name: String(r.student_name || `Student #${r.student_local_id}`),
      percentage: Number(r.percentage || 0),
      warnings_count: Number(r.warnings_count || 0),
      elapsed_seconds: elapsedSec,
      responses,
    };
  });

  return computeForensicsFromAttempts({
    examId: eid,
    examName: ename,
    examClass: ecls,
    examDurationMin: edur,
    attempts,
    priorAvgs,
  });
}

export async function runPortalClassRemediationPlan(
  actor: PortalActor,
  examRow: Record<string, any>
): Promise<Record<string, any>> {
  const sql = getSql();
  const eid = Number(examRow.local_id);
  const ename = String(examRow.name || `Exam #${eid}`);
  const ecls = String(examRow.exam_class || "");

  const [attRows, qRows] = await Promise.all([
    sql`
      SELECT a.student_local_id, a.score, a.total, a.percentage, a.answers_json,
             COALESCE(s.full_name, s.username, 'Student') AS student_name
      FROM portal_attempts a
      LEFT JOIN portal_students s ON s.school_id = a.school_id AND s.local_id = a.student_local_id
      WHERE a.school_id = ${actor.schoolId}::uuid AND a.exam_local_id = ${eid} AND a.submitted = TRUE
      ORDER BY a.percentage ASC
      LIMIT 250
    `,
    sql`
      SELECT local_id, question, option1, option2, option3, option4, answer
      FROM portal_questions
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
      ORDER BY local_id ASC
    `,
  ]);

  const needsReteach: Array<Record<string, any>> = [];
  const borderline: Array<Record<string, any>> = [];
  const extension: Array<Record<string, any>> = [];

  const qMap = new Map<number, Record<string, any>>();
  for (const q of qRows as Array<Record<string, any>>) {
    qMap.set(Number(q.local_id), q);
  }
  const byQ = new Map<number, Array<{ ua: string; ok: boolean }>>();

  for (const r of attRows as Array<Record<string, any>>) {
    const pct = Math.round(Number(r.percentage || 0) * 10) / 10;
    const entry = {
      student_id: Number(r.student_local_id),
      student_name: String(r.student_name || ""),
      score: Number(r.score || 0),
      total: Number(r.total || 0),
      percentage: pct,
    };
    if (pct < 50) needsReteach.push(entry);
    else if (pct < 70) borderline.push(entry);
    else extension.push(entry);

    const ansObj = r.answers_json && typeof r.answers_json === "object" ? (r.answers_json as Record<string, any>) : {};
    for (const [qk, val] of Object.entries(ansObj)) {
      const qid = parseQidKey(qk);
      const qd = qMap.get(qid);
      if (!qd) continue;
      const ua = normLetter(
        typeof val === "object" && val ? (val as any).answer ?? (val as any).selected : val,
        qd
      );
      const corr = resolveCorrectLetter(qd);
      const arr = byQ.get(qid) || [];
      arr.push({ ua, ok: Boolean(ua && ua === corr) });
      byQ.set(qid, arr);
    }
  }

  const topMissed: Array<Record<string, any>> = [];
  for (const [qid, qd] of qMap.entries()) {
    const list = byQ.get(qid) || [];
    if (!list.length) continue;
    const wrong = list.filter((x) => !x.ok).map((x) => x.ua);
    if (!wrong.length) continue;
    const counts = new Map<string, number>();
    for (const w of wrong) {
      if (w) counts.set(w, (counts.get(w) || 0) + 1);
    }
    let domOpt = "";
    let domCnt = 0;
    for (const [opt, c] of counts.entries()) {
      if (c > domCnt) {
        domOpt = opt;
        domCnt = c;
      }
    }
    const corr = resolveCorrectLetter(qd);
    topMissed.push({
      question_id: qid,
      question: String(qd.question || "").trim().slice(0, 180),
      miss_rate_pct: Math.round((wrong.length / list.length) * 1000) / 10,
      wrong_count: wrong.length,
      attempts: list.length,
      correct_option: corr,
      correct_text: optionText(qd, corr),
      dominant_wrong_option: domOpt,
      dominant_wrong_text: optionText(qd, domOpt),
      dominant_wrong_count: domCnt,
    });
  }
  topMissed.sort((a, b) => b.miss_rate_pct - a.miss_rate_pct || b.wrong_count - a.wrong_count);
  const topMissedSlice = topMissed.slice(0, 8);
  const totalGraded = needsReteach.length + borderline.length + extension.length;

  const visualBlocks: Array<Record<string, any>> = [
    {
      type: "kpi_strip",
      title: `${ename} Mastery Tiers`,
      items: [
        { label: "Needs Reteach (<50%)", value: String(needsReteach.length) },
        { label: "Borderline (50-69%)", value: String(borderline.length) },
        { label: "Extension (70%+)", value: String(extension.length) },
        { label: "Missed Items", value: String(topMissedSlice.length) },
      ],
    },
  ];
  if (topMissedSlice.length) {
    visualBlocks.push({
      type: "bar_chart",
      title: "Most Missed Questions",
      unit: "% missed",
      rows: topMissedSlice.slice(0, 6).map((m, i) => ({
        label: `Q${i + 1}: ${String(m.question).slice(0, 20)}`,
        value: m.miss_rate_pct,
        max: 100,
      })),
    });
  }

  const printableCard = {
    kind: "reteach_sheet",
    title: `${ename} - Class Remediation & Reteach Sheet`,
    subtitle: `${ecls} | ${totalGraded} graded student(s)`,
    exam_id: eid,
    exam_name: ename,
    class_name: ecls,
    sections: [
      {
        name: "1. Student Mastery Grouping",
        items: [
          `Needs Reteach (<50%, ${needsReteach.length}): ${needsReteach.slice(0, 15).map((s) => s.student_name).join(", ") || "None"}`,
          `Borderline (50-69%, ${borderline.length}): ${borderline.slice(0, 15).map((s) => s.student_name).join(", ") || "None"}`,
          `Extension (70%+, ${extension.length}): ${extension.slice(0, 15).map((s) => s.student_name).join(", ") || "None"}`,
        ],
      },
      {
        name: "2. Priority Misconceptions to Reteach",
        items:
          topMissedSlice.length > 0
            ? topMissedSlice.slice(0, 6).map(
                (m) =>
                  `${m.question} | Missed by ${m.miss_rate_pct}% (Most chose ${m.dominant_wrong_option}: ${m.dominant_wrong_text}; Correct: ${m.correct_option}: ${m.correct_text})`
              )
            : ["No item-level response breakdown recorded for this exam yet."],
      },
    ],
    tiers: {
      needs_reteach: needsReteach.slice(0, 20),
      borderline: borderline.slice(0, 20),
      extension: extension.slice(0, 20),
    },
    top_missed_items: topMissedSlice.slice(0, 6),
  };

  return {
    exam_id: eid,
    exam_name: ename,
    class: ecls,
    total_graded: totalGraded,
    tiers: {
      needs_reteach: needsReteach.slice(0, 30),
      borderline: borderline.slice(0, 30),
      extension: extension.slice(0, 30),
    },
    top_missed_items: topMissedSlice,
    visual_blocks: visualBlocks,
    printable_card: printableCard,
  };
}

export async function runPortalStudentExamScript(
  actor: PortalActor,
  studentRow: Record<string, any>,
  examRow: Record<string, any>
): Promise<Record<string, any>> {
  const sql = getSql();
  const sid = Number(studentRow.local_id);
  const eid = Number(examRow.local_id);
  const ename = String(examRow.name || `Exam #${eid}`);

  const [attRows, qRows] = await Promise.all([
    sql`
      SELECT score, total, percentage, warnings_count, answers_json
      FROM portal_attempts
      WHERE school_id = ${actor.schoolId}::uuid AND student_local_id = ${sid} AND exam_local_id = ${eid}
      ORDER BY completed_at DESC NULLS LAST, started_at DESC
      LIMIT 1
    `,
    sql`
      SELECT local_id, question, option1, option2, option3, option4, answer
      FROM portal_questions
      WHERE school_id = ${actor.schoolId}::uuid AND exam_local_id = ${eid}
      ORDER BY local_id ASC
      LIMIT 40
    `,
  ]);

  const att = (attRows as Array<Record<string, any>>)[0] || null;
  const ansObj = att?.answers_json && typeof att.answers_json === "object" ? (att.answers_json as Record<string, any>) : {};

  const items: Array<Record<string, any>> = [];
  const missed: Array<Record<string, any>> = [];
  for (const q of qRows as Array<Record<string, any>>) {
    const qid = Number(q.local_id);
    const rawVal = ansObj[String(qid)] ?? ansObj[`q${qid}`] ?? ansObj[`Q${qid}`];
    const ua = normLetter(
      typeof rawVal === "object" && rawVal ? (rawVal as any).answer ?? (rawVal as any).selected : rawVal,
      q
    );
    const corr = resolveCorrectLetter(q);
    const okFlag = Boolean(ua && ua === corr);
    const rec = {
      question_id: qid,
      question: String(q.question || "").trim().slice(0, 180),
      user_answer: ua || "Skipped",
      user_answer_text: ua ? optionText(q, ua) : "Skipped",
      correct_answer: corr,
      correct_answer_text: optionText(q, corr),
      is_correct: okFlag,
    };
    items.push(rec);
    if (!okFlag) missed.push(rec);
  }

  return {
    student: {
      id: sid,
      full_name: String(studentRow.full_name || studentRow.username || ""),
      username: String(studentRow.username || ""),
      class: String(studentRow.student_class || ""),
    },
    exam_id: eid,
    exam_name: ename,
    score: Number(att?.score || 0),
    total: Number(att?.total || items.length),
    percentage: Math.round(Number(att?.percentage || 0) * 10) / 10,
    warnings_count: Number(att?.warnings_count || 0),
    responses_recorded: items.length,
    missed_count: missed.length,
    missed_questions: missed.slice(0, 20),
    script_items: items.slice(0, 40),
  };
}

export async function runPortalPrincipalExecutiveDigest(actor: PortalActor): Promise<Record<string, any>> {
  const sql = getSql();
  const [stuRows, examRows, rankRows, warnRows] = await Promise.all([
    sql`
      SELECT
        COUNT(*) FILTER (WHERE COALESCE(status, 'approved') = 'approved')::int AS approved_cnt,
        COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_cnt
      FROM portal_students WHERE school_id = ${actor.schoolId}::uuid
    `,
    sql`
      SELECT
        COUNT(*) FILTER (WHERE COALESCE(deactivated, FALSE) = FALSE)::int AS total_cnt,
        COUNT(*) FILTER (WHERE active = TRUE AND COALESCE(deactivated, FALSE) = FALSE)::int AS active_cnt
      FROM portal_exams WHERE school_id = ${actor.schoolId}::uuid
    `,
    sql`
      SELECT COALESCE(e.exam_class, 'Unassigned') AS class_name,
             COUNT(*)::int AS attempts,
             ROUND(AVG(a.percentage)::numeric, 1) AS avg_pct,
             COUNT(*) FILTER (WHERE a.percentage >= 50)::int AS passed
      FROM portal_attempts a
      JOIN portal_exams e ON e.school_id = a.school_id AND e.local_id = a.exam_local_id
      WHERE a.school_id = ${actor.schoolId}::uuid AND a.submitted = TRUE
      GROUP BY e.exam_class
      ORDER BY avg_pct DESC NULLS LAST
      LIMIT 15
    `,
    sql`SELECT COUNT(*)::int AS cnt FROM portal_warning_logs WHERE school_id = ${actor.schoolId}::uuid`,
  ]);

  const totalStudents = Number((stuRows as any[])[0]?.approved_cnt || 0);
  const pendingApprovals = Number((stuRows as any[])[0]?.pending_cnt || 0);
  const totalExams = Number((examRows as any[])[0]?.total_cnt || 0);
  const activeExams = Number((examRows as any[])[0]?.active_cnt || 0);
  const totalWarnings = Number((warnRows as any[])[0]?.cnt || 0);

  const classRankings = (rankRows as Array<Record<string, any>>).map((r) => {
    const att = Number(r.attempts || 0);
    return {
      class: String(r.class_name || "Unassigned"),
      attempts: att,
      average_percentage: Number(r.avg_pct || 0),
      pass_rate_pct: att > 0 ? Math.round((Number(r.passed || 0) / att) * 1000) / 10 : 0,
    };
  });

  const visualBlocks: Array<Record<string, any>> = [
    {
      type: "kpi_strip",
      title: "Principal Executive Digest",
      items: [
        { label: "Students", value: String(totalStudents) },
        { label: "Pending", value: String(pendingApprovals) },
        { label: "Active Exams", value: `${activeExams}/${totalExams}` },
        { label: "Warnings", value: String(totalWarnings) },
      ],
    },
  ];
  if (classRankings.length) {
    visualBlocks.push({
      type: "bar_chart",
      title: "Class Average Rankings",
      unit: "%",
      rows: classRankings.slice(0, 6).map((c) => ({
        label: c.class.slice(0, 24),
        value: c.average_percentage,
        max: 100,
      })),
    });
  }

  return {
    total_students: totalStudents,
    pending_approvals: pendingApprovals,
    total_exams: totalExams,
    active_exams: activeExams,
    total_warnings: totalWarnings,
    class_rankings: classRankings,
    visual_blocks: visualBlocks,
  };
}
