import {
  AiProviderId,
  AiProviderSpec,
  normalizeNvidiaModel,
  repairLatexJson,
  resolveAiAnswerLetter,
} from "./ai-question-parser";

export type AnswerLetter = "A" | "B" | "C" | "D";

export interface CopilotQuestionInput {
  index: number;
  id?: number | string | null;
  section: string;
  question: string;
  option1: string;
  option2: string;
  option3: string;
  option4: string;
  answer: AnswerLetter;
  explanation: string;
  mandatory: boolean;
  has_image?: boolean;
}

export interface CopilotQuestionPatch {
  section?: string;
  question?: string;
  option1?: string;
  option2?: string;
  option3?: string;
  option4?: string;
  answer?: AnswerLetter;
  explanation?: string;
  mandatory?: boolean;
}

export interface CopilotNewQuestion {
  section: string;
  question: string;
  option1: string;
  option2: string;
  option3: string;
  option4: string;
  answer: AnswerLetter;
  answer_detected: boolean;
  explanation: string;
  mandatory: boolean;
  image_data?: string | null;
}

export type CopilotOp =
  | {
      op: "update";
      index: number;
      id?: number | string | null;
      patch: CopilotQuestionPatch;
      reason: string;
      category: "answer_fix" | "edit" | "math" | "cleanup";
    }
  | {
      op: "remove";
      index: number;
      id?: number | string | null;
      reason: string;
      category: "remove";
    }
  | {
      op: "add";
      question: CopilotNewQuestion;
      reason: string;
      category: "add";
    };

export interface CopilotVerification {
  index: number;
  id?: number | string | null;
  status: "correct" | "wrong" | "ambiguous";
  current_answer: AnswerLetter;
  suggested_answer: AnswerLetter;
  note: string;
}

export interface CopilotStats {
  verified_correct: number;
  flagged_wrong: number;
  ambiguous: number;
  updates: number;
  removals: number;
  additions: number;
}

export interface CopilotResponsePayload {
  ok: boolean;
  mode: "local" | "ai";
  provider: string;
  provider_label: string;
  model: string;
  summary: string;
  ops: CopilotOp[];
  verifications: CopilotVerification[];
  stats: CopilotStats;
}

const LETTER_TO_FIELD: Record<AnswerLetter, "option1" | "option2" | "option3" | "option4"> = {
  A: "option1",
  B: "option2",
  C: "option3",
  D: "option4",
};
const LETTERS: AnswerLetter[] = ["A", "B", "C", "D"];

/**
 * Resolve a stored DB answer (which may hold numeric option text like "3") to A-D
 * by checking exact option-text equality FIRST before interpreting 1-4 as indices.
 */
export function resolveStoredAnswerLetter(
  rawAnswer: unknown,
  o1: string,
  o2: string,
  o3: string,
  o4: string
): AnswerLetter {
  const s = String(rawAnswer ?? "").trim();
  if (!s) return "A";
  const pairs: Array<[AnswerLetter, string]> = [
    ["A", o1],
    ["B", o2],
    ["C", o3],
    ["D", o4],
  ];
  for (const [letter, opt] of pairs) {
    if (opt && s === opt.trim()) return letter;
  }
  const low = s.toLowerCase();
  for (const [letter, opt] of pairs) {
    if (opt && low === opt.trim().toLowerCase()) return letter;
  }
  return resolveAiAnswerLetter(s, o1, o2, o3, o4);
}

function extractOpts(obj: Record<string, unknown>): [string, string, string, string] {
  let o1 = String(obj.option1 ?? obj.option_a ?? obj.a ?? obj.A ?? "").trim();
  let o2 = String(obj.option2 ?? obj.option_b ?? obj.b ?? obj.B ?? "").trim();
  let o3 = String(obj.option3 ?? obj.option_c ?? obj.c ?? obj.C ?? "").trim();
  let o4 = String(obj.option4 ?? obj.option_d ?? obj.d ?? obj.D ?? "").trim();
  const opts = obj.options;
  if (!o1 && !o2 && Array.isArray(opts)) {
    const clean = (v: unknown) =>
      String(v ?? "")
        .trim()
        .replace(/^\(?[A-Da-d]\)?[.):\-\s]+/, "")
        .trim();
    o1 = clean(opts[0]);
    o2 = clean(opts[1]);
    o3 = clean(opts[2]);
    o4 = clean(opts[3]);
  }
  return [o1, o2, o3, o4];
}

export function normalizeCopilotQuestions(
  rawQuestions: unknown[],
  defaultSection = "Section A"
): CopilotQuestionInput[] {
  const out: CopilotQuestionInput[] = [];
  for (let i = 0; i < (rawQuestions || []).length; i++) {
    const raw = rawQuestions[i] as Record<string, unknown> | null;
    if (!raw || typeof raw !== "object") continue;
    const [o1, o2, o3, o4] = extractOpts(raw);
    const question = String(raw.question ?? raw.text ?? "").trim();
    const ansRaw = raw.answer ?? raw.correct_answer ?? "";
    const answer = resolveStoredAnswerLetter(ansRaw, o1, o2, o3, o4);
    const idxNum = Number(raw.index);
    const index = Number.isInteger(idxNum) && idxNum >= 1 ? idxNum : i + 1;
    const idVal = raw.id !== undefined ? (raw.id as number | string | null) : (raw.local_id as number | string | null) ?? null;
    out.push({
      index,
      id: idVal,
      section: String(raw.section ?? raw.section_name ?? defaultSection).trim() || defaultSection,
      question,
      option1: o1,
      option2: o2,
      option3: o3,
      option4: o4,
      answer,
      explanation: String(raw.explanation ?? "").trim(),
      mandatory: Boolean(raw.mandatory),
      has_image: Boolean(raw.has_image || raw.image_data || raw.image),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Layer 1: Deterministic Zero-Quota Instant Local Copilot
// ---------------------------------------------------------------------------

const RE_SEMANTIC_AI_INTENT =
  /\b(check|verify|audit|validate|is\s+the\s+answer|are\s+the\s+answers|wrong\s+answer|solve|rewrite|rephrase|reword|paraphrase|improve|better|polish|simplify|simpler|easier|harder|tougher|challenging|translate|grammar|spelling|typo|proofread|katex|latex|formula|equation|format\s+math|generate|create|write\s+\d+|add\s+\d+|more\s+question|similar\s+question|new\s+question|add\s+(?:brief\s+|short\s+|detailed\s+)?explanation|explain|distractor|shorten|summarize|expand|wrong|incorrect|ambiguous|unclear|fix\s+(?:all|wrong|the|math|grammar|spelling|question|answer|option))\b/i;

function extractIndexRefs(clause: string, maxIdx: number): number[] {
  const found: number[] = [];
  const seen = new Set<number>();
  const add = (n: number) => {
    if (n >= 1 && n <= maxIdx && !seen.has(n)) {
      seen.add(n);
      found.push(n);
    }
  };

  const rangeRe = /(?:questions?|qs?|q|#)?\s*(\d{1,3})\s*(?:-|to|through)\s*(?:questions?|qs?|q|#)?\s*(\d{1,3})/gi;
  let m: RegExpExecArray | null;
  while ((m = rangeRe.exec(clause)) !== null) {
    const a = parseInt(m[1], 10);
    const b = parseInt(m[2], 10);
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    for (let n = lo; n <= hi; n++) add(n);
  }
  const scrubbed = clause.replace(rangeRe, " ");
  const singleRe = /(?:questions?|qs?|q|#|no\.?)?\s*(\d{1,3})\b/gi;
  while ((m = singleRe.exec(scrubbed)) !== null) {
    add(parseInt(m[1], 10));
  }
  return found;
}

function splitDeterministicClauses(prompt: string): string[] {
  const text = prompt.trim().replace(/\s+/g, " ");
  if (!text) return [];
  const parts = text.split(
    /\s*(?:;|\n|\bthen\b|(?:,|\band\b)\s+(?=(?:remove|delete|drop|clear|strip|erase|wipe|keep|set|change|make|mark|unmark|shuffle|randomize|swap|trim|clean|dedupe|deduplicate)\b))\s*/i
  );
  return parts.map((p) => p.replace(/^[\s,.;]+|[\s,.;]+$/g, "")).filter(Boolean);
}

function promptExplicitlyClearsExplanations(prompt: string): boolean {
  return /\b(?:remove|delete|clear|strip|erase|wipe|drop)\s+(?:all\s+)?(?:the\s+)?(?:explanations?|notes?|solutions?|rationales?)\b/i.test(
    prompt
  );
}

function normStemForDedupe(text: string): string {
  return text
    .replace(/^\s*(?:Q(?:uestion)?\s*)?\d+[.):]\s*/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function tryRunDeterministicCopilot(
  prompt: string,
  questions: CopilotQuestionInput[]
): CopilotResponsePayload | null {
  const cleanPrompt = prompt.trim();
  if (!cleanPrompt || !questions.length) return null;
  if (RE_SEMANTIC_AI_INTENT.test(cleanPrompt)) return null;

  const clauses = splitDeterministicClauses(cleanPrompt);
  if (!clauses.length) return null;

  const byIndex = new Map<number, CopilotQuestionInput>();
  let maxIdx = 0;
  for (const q of questions) {
    byIndex.set(q.index, q);
    if (q.index > maxIdx) maxIdx = q.index;
  }

  const updatesByIdx = new Map<number, CopilotQuestionPatch>();
  const updateReasons = new Map<number, string[]>();
  const updateCats = new Map<number, "answer_fix" | "edit" | "math" | "cleanup">();
  const removeReasons = new Map<number, string>();
  const summaries: string[] = [];

  const queuePatch = (
    idx: number,
    patch: CopilotQuestionPatch,
    reason: string,
    category: "answer_fix" | "edit" | "math" | "cleanup" = "edit"
  ) => {
    if (!byIndex.has(idx) || removeReasons.has(idx)) return;
    const prev = updatesByIdx.get(idx) || {};
    updatesByIdx.set(idx, { ...prev, ...patch });
    const rs = updateReasons.get(idx) || [];
    if (!rs.includes(reason)) rs.push(reason);
    updateReasons.set(idx, rs);
    if (!updateCats.has(idx)) updateCats.set(idx, category);
  };

  for (const clause of clauses) {
    let matched = false;

    // 1. Remove / clear explanations
    if (
      /^(?:please\s+)?(?:remove|delete|clear|strip|erase|wipe|drop)\s+(?:all\s+)?(?:the\s+)?(?:explanations?|notes?|solutions?|rationales?)(?:\s+(?:from|for|on|in|of)\s+.+)?$/i.test(
        clause
      )
    ) {
      matched = true;
      const targets = /\d/.test(clause) ? extractIndexRefs(clause, maxIdx) : Array.from(byIndex.keys());
      let cleared = 0;
      for (const idx of targets) {
        const q = byIndex.get(idx);
        if (q && q.explanation) {
          queuePatch(idx, { explanation: "" }, "Removed explanation.", "cleanup");
          cleared++;
        }
      }
      summaries.push(cleared ? `cleared explanations on ${cleared} question${cleared === 1 ? "" : "s"}` : "no explanations to remove");
    }
    // 2. Remove duplicate questions
    else if (
      /^(?:please\s+)?(?:remove|delete|drop|strip|clear)?\s*(?:all\s+)?(?:duplicate|duplicated|repeated)(?:\s+questions?)?$|^dedup(?:e|licate)(?:\s+questions?)?$/i.test(
        clause
      )
    ) {
      matched = true;
      const seen = new Map<string, number>();
      let dupes = 0;
      for (const q of questions) {
        if (removeReasons.has(q.index)) continue;
        const norm = normStemForDedupe(q.question);
        if (!norm) continue;
        const firstIdx = seen.get(norm);
        if (firstIdx !== undefined) {
          removeReasons.set(q.index, `Duplicate of Q${firstIdx}.`);
          updatesByIdx.delete(q.index);
          dupes++;
        } else {
          seen.set(norm, q.index);
        }
      }
      summaries.push(dupes ? `marked ${dupes} duplicate question${dupes === 1 ? "" : "s"} for removal` : "no duplicate questions found");
    }
    // 3. Keep only first N questions
    else if (/^(?:please\s+)?keep\s+(?:only\s+)?(?:the\s+)?(?:first\s+)?(\d{1,3})(?:\s+questions?)?$/i.test(clause)) {
      const m = clause.match(/^(?:please\s+)?keep\s+(?:only\s+)?(?:the\s+)?(?:first\s+)?(\d{1,3})(?:\s+questions?)?$/i);
      matched = true;
      const keepN = Math.max(1, parseInt(m![1], 10));
      let removed = 0;
      questions.forEach((q, pos) => {
        if (pos + 1 > keepN) {
          removeReasons.set(q.index, `Trimmed to keep first ${keepN} questions.`);
          updatesByIdx.delete(q.index);
          removed++;
        }
      });
      summaries.push(`keeping first ${keepN} (removing ${removed})`);
    }
    // 4. Remove last / first N questions
    else if (/^(?:please\s+)?(?:remove|delete|drop)\s+(?:the\s+)?(last|first)(?:\s+(\d{1,3}))?(?:\s+questions?)?$/i.test(clause)) {
      const m = clause.match(/^(?:please\s+)?(?:remove|delete|drop)\s+(?:the\s+)?(last|first)(?:\s+(\d{1,3}))?(?:\s+questions?)?$/i);
      matched = true;
      const side = m![1].toLowerCase();
      const count = Math.max(1, parseInt(m![2] || "1", 10));
      const active = questions.filter((q) => !removeReasons.has(q.index));
      const targets = side === "last" ? active.slice(-count) : active.slice(0, count);
      for (const q of targets) {
        removeReasons.set(q.index, `Removed (${side} ${count}).`);
        updatesByIdx.delete(q.index);
      }
      summaries.push(`removed ${side} ${targets.length} question${targets.length === 1 ? "" : "s"}`);
    }
    // 5. Remove specific question numbers / ranges ("remove question 10", "delete Q3-Q6")
    else if (
      /^(?:please\s+)?(?:remove|delete|drop)\s+(?:questions?|qs?|q|#|no\.?)?\s*\d[\d\s,\-a-z#]*$/i.test(clause) &&
      !/\b(?:explanation|note|mandatory|number|option|diagram|image)\b/i.test(clause)
    ) {
      matched = true;
      const indices = extractIndexRefs(clause, maxIdx);
      for (const idx of indices) {
        removeReasons.set(idx, `Removed Q${idx} as requested.`);
        updatesByIdx.delete(idx);
      }
      if (indices.length) {
        const lbl = indices.slice(0, 8).map((i) => `Q${i}`).join(", ") + (indices.length > 8 ? "..." : "");
        summaries.push(`marked ${lbl} for removal`);
      } else {
        summaries.push(`no matching question numbers found (1-${maxIdx})`);
      }
    }
    // 6. Set correct answer directly ("set Q4 answer to C")
    else if (
      /^(?:please\s+)?(?:set|change|make|update)\s+(?:the\s+)?(?:correct\s+)?(?:answer\s+(?:of|for|on)\s+)?(?:questions?|qs?|q|#)?\s*(\d{1,3})(?:'s)?\s*(?:correct\s+)?(?:answer|ans)?\s*(?:to|as|=|is)\s*(?:option\s*)?([A-Da-d])\b$/i.test(
        clause
      ) ||
      /^(?:questions?|qs?|q|#)\s*(\d{1,3})\s*(?:correct\s+)?(?:answer|ans)\s*(?:is|=|:|->|to)\s*(?:option\s*)?([A-Da-d])\b$/i.test(
        clause
      )
    ) {
      const m =
        clause.match(
          /^(?:please\s+)?(?:set|change|make|update)\s+(?:the\s+)?(?:correct\s+)?(?:answer\s+(?:of|for|on)\s+)?(?:questions?|qs?|q|#)?\s*(\d{1,3})(?:'s)?\s*(?:correct\s+)?(?:answer|ans)?\s*(?:to|as|=|is)\s*(?:option\s*)?([A-Da-d])\b$/i
        ) ||
        clause.match(/^(?:questions?|qs?|q|#)\s*(\d{1,3})\s*(?:correct\s+)?(?:answer|ans)\s*(?:is|=|:|->|to)\s*(?:option\s*)?([A-Da-d])\b$/i);
      matched = true;
      const idx = parseInt(m![1], 10);
      const letter = m![2].toUpperCase() as AnswerLetter;
      const q = byIndex.get(idx);
      if (q && q[LETTER_TO_FIELD[letter]]) {
        queuePatch(idx, { answer: letter }, `Set Q${idx} answer to ${letter}.`, "answer_fix");
        summaries.push(`set Q${idx} answer to ${letter}`);
      } else {
        summaries.push(`Q${idx} option ${letter} not found`);
      }
    }
    // 7. Mark / unmark mandatory
    else if (
      /^(?:please\s+)?(?:mark|make|set)\s+(?:all\s+)?(?:questions?\s+)?(?:[\d\s,\-q#to]+)?\s*(mandatory|required|optional|not\s+mandatory)$/i.test(
        clause
      ) ||
      /^(?:please\s+)?(?:remove|clear|unmark)\s+(?:all\s+)?mandatory(?:\s+(?:flags?|tags?|from|on|for)\s*.*)?$/i.test(clause)
    ) {
      matched = true;
      const makeMand =
        /\b(?:mandatory|required)\b/i.test(clause) &&
        !/\b(?:remove|clear|unmark|optional|not\s+mandatory)\b/i.test(clause);
      const targets = /\d/.test(clause) ? extractIndexRefs(clause, maxIdx) : Array.from(byIndex.keys());
      let changed = 0;
      for (const idx of targets) {
        const q = byIndex.get(idx);
        if (q && Boolean(q.mandatory) !== makeMand) {
          queuePatch(idx, { mandatory: makeMand }, makeMand ? "Marked mandatory." : "Marked optional.", "cleanup");
          changed++;
        }
      }
      summaries.push(`marked ${changed} question${changed === 1 ? "" : "s"} ${makeMand ? "mandatory" : "optional"}`);
    }
    // 8. Swap options A and B
    else if (
      /^(?:please\s+)?swap\s+(?:options?\s+)?([A-Da-d])\s+(?:and|with|&)\s+(?:option\s+)?([A-Da-d])(?:\s+(?:on|for|in)\s+.+)?$/i.test(
        clause
      )
    ) {
      const m = clause.match(
        /^(?:please\s+)?swap\s+(?:options?\s+)?([A-Da-d])\s+(?:and|with|&)\s+(?:option\s+)?([A-Da-d])(?:\s+(?:on|for|in)\s+.+)?$/i
      );
      matched = true;
      const la = m![1].toUpperCase() as AnswerLetter;
      const lb = m![2].toUpperCase() as AnswerLetter;
      if (la !== lb) {
        const targets = /\d/.test(clause) ? extractIndexRefs(clause, maxIdx) : Array.from(byIndex.keys());
        const fa = LETTER_TO_FIELD[la];
        const fb = LETTER_TO_FIELD[lb];
        let swapped = 0;
        for (const idx of targets) {
          const q = byIndex.get(idx);
          if (!q || removeReasons.has(idx)) continue;
          const prev = updatesByIdx.get(idx) || {};
          const va = prev[fa] ?? q[fa];
          const vb = prev[fb] ?? q[fb];
          if (!va || !vb) continue;
          const curAns = prev.answer ?? q.answer;
          const newAns: AnswerLetter = curAns === la ? lb : curAns === lb ? la : curAns;
          queuePatch(
            idx,
            { [fa]: vb, [fb]: va, answer: newAns },
            `Swapped options ${la} and ${lb} (answer now ${newAns}).`,
            "edit"
          );
          swapped++;
        }
        summaries.push(`swapped options ${la} & ${lb} on ${swapped} question${swapped === 1 ? "" : "s"}`);
      }
    }
    // 9. Shuffle options (tracking exact correct answer text!)
    else if (/^(?:please\s+)?(?:shuffle|randomize)\s+(?:all\s+)?options?(?:\s+(?:for|on|in)\s+.+)?$/i.test(clause)) {
      matched = true;
      const targets = /\d/.test(clause) ? extractIndexRefs(clause, maxIdx) : Array.from(byIndex.keys());
      let shuffled = 0;
      for (const idx of targets) {
        const q = byIndex.get(idx);
        if (!q || removeReasons.has(idx)) continue;
        const cur = { ...q, ...(updatesByIdx.get(idx) || {}) };
        const nonEmpty = LETTERS.map((l) => String(cur[LETTER_TO_FIELD[l]] || "").trim()).filter(Boolean);
        if (nonEmpty.length < 2) continue;
        const correctVal = String(cur[LETTER_TO_FIELD[cur.answer]] || "").trim();
        const vals = [...nonEmpty];
        const orig = [...vals];
        for (let attempt = 0; attempt < 4; attempt++) {
          for (let j = vals.length - 1; j > 0; j--) {
            const k = Math.floor(Math.random() * (j + 1));
            [vals[j], vals[k]] = [vals[k], vals[j]];
          }
          if (vals.some((v, pos) => v !== orig[pos])) break;
        }
        const patch: CopilotQuestionPatch = {};
        let newAns: AnswerLetter = "A";
        LETTERS.forEach((l, pos) => {
          const v = vals[pos] || "";
          patch[LETTER_TO_FIELD[l]] = v;
          if (v && v === correctVal) newAns = l;
        });
        patch.answer = newAns;
        queuePatch(idx, patch, `Shuffled options (answer tracked to ${newAns}).`, "edit");
        shuffled++;
      }
      summaries.push(`shuffled options on ${shuffled} question${shuffled === 1 ? "" : "s"}`);
    }
    // 10. Strip leading question/option numbering or clean whitespace
    else if (
      /^(?:please\s+)?(?:remove|strip|clean)\s+(?:leading\s+)?(?:question\s+)?(?:numbers?|numbering|prefixes?|extra\s+spaces?|whitespace)$/i.test(
        clause
      )
    ) {
      matched = true;
      let cleaned = 0;
      for (const q of questions) {
        if (removeReasons.has(q.index)) continue;
        const newQ = q.question.replace(/^\s*(?:Q(?:uestion)?\s*)?\d+[.):]\s*/i, "").replace(/\s{2,}/g, " ").trim();
        const patch: CopilotQuestionPatch = {};
        if (newQ && newQ !== q.question) patch.question = newQ;
        for (const l of LETTERS) {
          const f = LETTER_TO_FIELD[l];
          const orig = q[f];
          if (orig) {
            const st = orig.replace(/^\s*\(?[A-Da-d]\)?[.):]\s+/, "").replace(/\s{2,}/g, " ").trim();
            if (st !== orig) patch[f] = st;
          }
        }
        if (Object.keys(patch).length) {
          queuePatch(q.index, patch, "Cleaned numbering/whitespace.", "cleanup");
          cleaned++;
        }
      }
      summaries.push(`cleaned numbering/whitespace on ${cleaned} question${cleaned === 1 ? "" : "s"}`);
    }

    if (!matched) return null;
  }

  const ops: CopilotOp[] = [];
  for (const idx of Array.from(removeReasons.keys()).sort((a, b) => a - b)) {
    const q = byIndex.get(idx)!;
    ops.push({
      op: "remove",
      index: idx,
      id: q.id ?? null,
      reason: removeReasons.get(idx)!,
      category: "remove",
    });
  }
  for (const idx of Array.from(updatesByIdx.keys()).sort((a, b) => a - b)) {
    const q = byIndex.get(idx)!;
    ops.push({
      op: "update",
      index: idx,
      id: q.id ?? null,
      patch: updatesByIdx.get(idx)!,
      reason: (updateReasons.get(idx) || ["Updated."]).join(" "),
      category: updateCats.get(idx) || "edit",
    });
  }

  const joined = summaries.join("; ");
  const summary = ops.length
    ? `Instant local action: ${joined.charAt(0).toUpperCase() + joined.slice(1)}.`
    : `Instant local check: ${joined} (no changes needed).`;

  return {
    ok: true,
    mode: "local",
    provider: "local",
    provider_label: "Instant Local ($0)",
    model: "deterministic-v1",
    summary,
    ops,
    verifications: [],
    stats: {
      verified_correct: 0,
      flagged_wrong: 0,
      ambiguous: 0,
      updates: ops.filter((o) => o.op === "update").length,
      removals: ops.filter((o) => o.op === "remove").length,
      additions: 0,
    },
  };
}

// ---------------------------------------------------------------------------
// Layer 2: Structured AI Patch Engine
// ---------------------------------------------------------------------------

const AI_COPILOT_SYSTEM_PROMPT = [
  "You are CogniTara AI Question Copilot, an expert CBT exam editor and answer auditor for school teachers.",
  "Given a teacher's instruction and a JSON list of existing multiple-choice questions (numbered by 1-based `index`), return ONLY a valid JSON object (no markdown fences, no commentary outside JSON) with this exact schema:",
  "{",
  '  "summary": "Concise 1-sentence summary of what you audited or changed.",',
  '  "verifications": [',
  '    {"index": 1, "note": "Brief step-by-step check before answer", "current_answer": "A", "suggested_answer": "B", "status": "wrong"}',
  "  ],",
  '  "ops": [',
  '    {"op": "update", "index": 1, "patch": {"answer": "B", "explanation": "..."}, "reason": "Why changed", "category": "answer_fix"},',
  '    {"op": "remove", "index": 10, "reason": "Why removed"},',
  '    {"op": "add", "question": {"section": "Section A", "question": "...", "option1": "...", "option2": "...", "option3": "...", "option4": "...", "answer": "C", "explanation": "", "mandatory": false}, "reason": "Why added"}',
  "  ]",
  "}",
  "Strict Rules:",
  "1. Return ONLY targeted `ops` for questions that actually need changes. Do NOT emit no-op updates for untouched questions.",
  "2. Never invent or drop questions unless explicitly asked to add or remove them. Use the exact 1-based `index` provided.",
  "3. When verifying/checking answers, include an entry in `verifications` for EVERY checked question with `note` written BEFORE `suggested_answer` so your calculation is accurate. Set `status` strictly to 'correct', 'wrong', or 'ambiguous'. For every 'wrong' question, ALSO emit an `update` op with `patch.answer` set to the correct letter ('A', 'B', 'C', or 'D').",
  "4. Format math with KaTeX LaTeX inside $...$ (double-escape backslashes in JSON, e.g. $\\\\frac{3}{4}$, $x^2 + 5x + 6 = 0$) and chemistry with $\\\\ce{H2O}$.",
  "5. Keep `patch` minimal (only changed keys among: question, option1, option2, option3, option4, answer, explanation, mandatory, section). Never empty out `question`, `option1`, or `option2`.",
  '6. If the teacher asks to remove explanations, set `explanation` to "" in `patch` and leave `explanation` as "" on any added questions.',
  "7. Valid `category` values for `update`: 'answer_fix', 'edit', 'math', 'cleanup'.",
].join("\n");

function tryParseJsonObject(rawOutput: string): Record<string, unknown> | null {
  let text = String(rawOutput || "").trim();
  text = text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence && fence[1]) text = fence[1].trim();

  const candidates: string[] = [text];
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end > start) {
    const sliced = text.slice(start, end + 1);
    if (sliced !== text) candidates.push(sliced);
  }

  for (const cand of candidates) {
    // Try repairLatexJson FIRST so \frac, \times, \beta are not silently parsed as JSON \f, \t, \b control chars!
    for (const attempt of [repairLatexJson(cand), cand]) {
      try {
        const parsed = JSON.parse(attempt);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        // try next
      }
    }
  }
  return null;
}

export function parseCopilotAiResponse(
  rawOutput: string,
  questions: CopilotQuestionInput[],
  defaultSection = "Section A",
  prompt = ""
): {
  summary: string;
  ops: CopilotOp[];
  verifications: CopilotVerification[];
  stats: CopilotStats;
} {
  const parsed = tryParseJsonObject(rawOutput);
  if (!parsed) {
    throw new Error("AI returned an unreadable response. Please retry or simplify the prompt.");
  }

  const byIndex = new Map<number, CopilotQuestionInput>();
  for (const q of questions) byIndex.set(q.index, q);
  const clearExplanations = promptExplicitlyClearsExplanations(prompt);

  // 1. Validate verifications
  const verifications: CopilotVerification[] = [];
  const verSeen = new Set<number>();
  if (Array.isArray(parsed.verifications)) {
    for (const raw of parsed.verifications) {
      if (!raw || typeof raw !== "object") continue;
      const v = raw as Record<string, unknown>;
      const idx = Number(v.index);
      if (!Number.isInteger(idx) || !byIndex.has(idx) || verSeen.has(idx)) continue;
      const q = byIndex.get(idx)!;
      const curAns = q.answer;
      const sugg = resolveAiAnswerLetter(v.suggested_answer ?? v.answer ?? curAns, q.option1, q.option2, q.option3, q.option4);
      let status = String(v.status || "").trim().toLowerCase() as "correct" | "wrong" | "ambiguous";
      if (status !== "correct" && status !== "wrong" && status !== "ambiguous") {
        status = sugg !== curAns ? "wrong" : "correct";
      } else if (status === "correct" && sugg !== curAns) {
        status = "wrong";
      }
      verSeen.add(idx);
      verifications.push({
        index: idx,
        id: q.id ?? null,
        status,
        current_answer: curAns,
        suggested_answer: sugg,
        note: String(v.note ?? v.reason ?? "").trim().slice(0, 280),
      });
    }
  }

  // 2. Validate ops
  const ops: CopilotOp[] = [];
  const removedIndices = new Set<number>();
  const updatedMap = new Map<number, Extract<CopilotOp, { op: "update" }>>();

  if (Array.isArray(parsed.ops)) {
    for (const raw of parsed.ops) {
      if (!raw || typeof raw !== "object") continue;
      const o = raw as Record<string, unknown>;
      const kind = String(o.op ?? o.action ?? "").trim().toLowerCase();

      if (kind === "remove" || kind === "delete") {
        const idx = Number(o.index);
        if (!Number.isInteger(idx) || !byIndex.has(idx) || removedIndices.has(idx)) continue;
        removedIndices.add(idx);
        ops.push({
          op: "remove",
          index: idx,
          id: byIndex.get(idx)!.id ?? null,
          reason: String(o.reason || `Removed Q${idx}.`).trim().slice(0, 220),
          category: "remove",
        });
      } else if (kind === "update" || kind === "edit" || kind === "patch" || kind === "fix") {
        const idx = Number(o.index);
        if (!Number.isInteger(idx) || !byIndex.has(idx) || removedIndices.has(idx)) continue;
        const q = byIndex.get(idx)!;
        const rp = (o.patch && typeof o.patch === "object" ? o.patch : o) as Record<string, unknown>;
        const patch: CopilotQuestionPatch = {};

        if ("question" in rp) {
          const qv = String(rp.question || "").trim();
          if (qv && qv !== q.question) patch.question = qv;
        }

        const newOpts = [q.option1, q.option2, q.option3, q.option4];
        const optSpec: Array<["option1" | "option2" | "option3" | "option4", string[]]> = [
          ["option1", ["option1", "option_a"]],
          ["option2", ["option2", "option_b"]],
          ["option3", ["option3", "option_c"]],
          ["option4", ["option4", "option_d"]],
        ];
        optSpec.forEach(([fkey, aliases], pos) => {
          for (const ak of aliases) {
            if (ak in rp) {
              const val = String(rp[ak] ?? "").trim();
              if ((fkey === "option1" || fkey === "option2") && !val) break;
              if (val !== q[fkey]) {
                patch[fkey] = val;
                newOpts[pos] = val;
              }
              break;
            }
          }
        });

        if ("answer" in rp || "correct_answer" in rp) {
          const ansVal = resolveAiAnswerLetter(rp.answer ?? rp.correct_answer, newOpts[0], newOpts[1], newOpts[2], newOpts[3]);
          if (ansVal !== q.answer) patch.answer = ansVal;
        }

        if ("explanation" in rp) {
          const expVal = clearExplanations ? "" : String(rp.explanation ?? "").trim();
          if (expVal !== q.explanation) patch.explanation = expVal;
        }

        if ("mandatory" in rp && typeof rp.mandatory === "boolean" && rp.mandatory !== q.mandatory) {
          patch.mandatory = rp.mandatory;
        }

        if ("section" in rp) {
          const secVal = String(rp.section || "").trim();
          if (secVal && secVal !== q.section) patch.section = secVal;
        }

        if (!Object.keys(patch).length) continue;

        let cat = String(o.category || "").trim().toLowerCase() as "answer_fix" | "edit" | "math" | "cleanup";
        if (!["answer_fix", "edit", "math", "cleanup"].includes(cat)) {
          cat = patch.answer ? "answer_fix" : "edit";
        }

        const existing = updatedMap.get(idx);
        if (existing) {
          existing.patch = { ...existing.patch, ...patch };
          if (patch.answer) existing.category = "answer_fix";
        } else {
          const opObj: Extract<CopilotOp, { op: "update" }> = {
            op: "update",
            index: idx,
            id: q.id ?? null,
            patch,
            reason: String(o.reason || "Updated by AI Copilot.").trim().slice(0, 240),
            category: cat,
          };
          updatedMap.set(idx, opObj);
          ops.push(opObj);
        }
      } else if (kind === "add" || kind === "create" || kind === "insert") {
        const rq = (o.question && typeof o.question === "object" ? o.question : o) as Record<string, unknown>;
        const qTxt = String(rq.question ?? rq.text ?? "").trim();
        const [o1, o2, o3, o4] = extractOpts(rq);
        if (!qTxt || (!o1 && !o2)) continue;
        const ans = resolveAiAnswerLetter(rq.answer ?? rq.correct_answer, o1, o2, o3, o4);
        ops.push({
          op: "add",
          question: {
            section: String(rq.section ?? rq.section_name ?? defaultSection).trim() || defaultSection,
            question: qTxt,
            option1: o1,
            option2: o2,
            option3: o3,
            option4: o4,
            answer: ans,
            answer_detected: true,
            explanation: clearExplanations ? "" : String(rq.explanation ?? "").trim(),
            mandatory: Boolean(rq.mandatory),
            image_data: null,
          },
          reason: String(o.reason || "Generated by AI Copilot.").trim().slice(0, 220),
          category: "add",
        });
      }
    }
  }

  // 3. Auto-promote any 'wrong' verification into an answer_fix update op
  for (const v of verifications) {
    if (v.status === "wrong" && v.suggested_answer !== v.current_answer && !removedIndices.has(v.index)) {
      const existing = updatedMap.get(v.index);
      if (existing) {
        if (!existing.patch.answer) {
          existing.patch.answer = v.suggested_answer;
          existing.category = "answer_fix";
        }
      } else {
        const opObj: Extract<CopilotOp, { op: "update" }> = {
          op: "update",
          index: v.index,
          id: byIndex.get(v.index)!.id ?? null,
          patch: { answer: v.suggested_answer },
          reason: v.note || `AI verified answer should be ${v.suggested_answer} instead of ${v.current_answer}.`,
          category: "answer_fix",
        };
        updatedMap.set(v.index, opObj);
        ops.push(opObj);
      }
    }
  }

  // 4. Enforce explicit explanation clearing across remaining questions on hybrid prompts
  if (clearExplanations) {
    for (const q of questions) {
      if (removedIndices.has(q.index) || !q.explanation) continue;
      const existing = updatedMap.get(q.index);
      if (existing) {
        existing.patch.explanation = "";
      } else {
        const opObj: Extract<CopilotOp, { op: "update" }> = {
          op: "update",
          index: q.index,
          id: q.id ?? null,
          patch: { explanation: "" },
          reason: "Removed explanation as requested.",
          category: "cleanup",
        };
        updatedMap.set(q.index, opObj);
        ops.push(opObj);
      }
    }
  }

  const stats: CopilotStats = {
    verified_correct: verifications.filter((v) => v.status === "correct").length,
    flagged_wrong: verifications.filter((v) => v.status === "wrong").length,
    ambiguous: verifications.filter((v) => v.status === "ambiguous").length,
    updates: ops.filter((o) => o.op === "update").length,
    removals: ops.filter((o) => o.op === "remove").length,
    additions: ops.filter((o) => o.op === "add").length,
  };

  let summary = String(parsed.summary || "").trim();
  if (!summary) {
    const bits: string[] = [];
    if (verifications.length) {
      bits.push(`Checked ${verifications.length} questions (${stats.verified_correct} correct, ${stats.flagged_wrong} wrong)`);
    }
    if (stats.updates) bits.push(`${stats.updates} update${stats.updates === 1 ? "" : "s"}`);
    if (stats.removals) bits.push(`${stats.removals} removal${stats.removals === 1 ? "" : "s"}`);
    if (stats.additions) bits.push(`${stats.additions} new question${stats.additions === 1 ? "" : "s"}`);
    summary = bits.length ? bits.join(" · ") : "AI reviewed your questions (no changes required).";
  }

  return { summary, ops, verifications, stats };
}

async function fetchJsonWithTimeout(url: string, init: RequestInit, timeoutMs = 52000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    if (!res.ok) {
      const detail = json?.error?.message || json?.detail || json?.message || text.slice(0, 240) || res.statusText;
      const err = new Error(`HTTP ${res.status}: ${detail}`);
      (err as any).status = res.status;
      throw err;
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

function buildCopilotUserPrompt(
  prompt: string,
  batch: CopilotQuestionInput[],
  context?: { exam_name?: string; section_name?: string; default_section?: string }
): string {
  const compact = batch.map((q) => ({
    index: q.index,
    section: q.section,
    question: q.question,
    option1: q.option1,
    option2: q.option2,
    option3: q.option3,
    option4: q.option4,
    answer: q.answer,
    explanation: q.explanation,
    mandatory: q.mandatory,
    ...(q.has_image ? { has_image: true } : {}),
  }));
  const parts: string[] = [];
  if (context?.exam_name) parts.push(`Exam: ${context.exam_name}`);
  if (context?.section_name) parts.push(`Section: ${context.section_name}`);
  const ctxLine = parts.length ? `Context: ${parts.join(" | ")}\n` : "";
  return `${ctxLine}TEACHER INSTRUCTION:\n${prompt.trim()}\n\nCURRENT QUESTIONS (1-based \`index\`):\n${JSON.stringify(compact)}`;
}

async function callSingleCopilotProvider(params: {
  spec: AiProviderSpec;
  prompt: string;
  batch: CopilotQuestionInput[];
  defaultSection: string;
  context?: { exam_name?: string; section_name?: string; default_section?: string };
}): Promise<{
  provider: AiProviderId;
  providerLabel: string;
  model: string;
  summary: string;
  ops: CopilotOp[];
  verifications: CopilotVerification[];
  stats: CopilotStats;
}> {
  const { spec, prompt, batch, defaultSection, context } = params;
  const model = spec.id === "nvidia" ? normalizeNvidiaModel(spec.textModel, false) : spec.textModel;
  const userPrompt = buildCopilotUserPrompt(prompt, batch, context);

  if (spec.id === "gemini") {
    const candidateModels = Array.from(new Set([model, "gemini-2.5-flash", "gemini-2.5-flash-lite"].filter(Boolean)));
    let lastErr: Error | null = null;
    for (const m of candidateModels) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`;
        const json = await fetchJsonWithTimeout(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": spec.apiKey },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: AI_COPILOT_SYSTEM_PROMPT }] },
            contents: [{ role: "user", parts: [{ text: userPrompt }] }],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 4096,
              responseMimeType: "application/json",
            },
          }),
        });
        const cParts = json?.candidates?.[0]?.content?.parts || [];
        const rawText = cParts.map((p: any) => String(p?.text || "")).join("");
        const parsed = parseCopilotAiResponse(rawText, batch, defaultSection, prompt);
        return { provider: "gemini", providerLabel: spec.label, model: m, ...parsed };
      } catch (err: any) {
        lastErr = err;
        const st = Number(err?.status || 0);
        if (st === 401 || st === 403) throw err;
      }
    }
    throw lastErr || new Error("Gemini Copilot call failed.");
  }

  const endpointMap: Record<Exclude<AiProviderId, "gemini">, string> = {
    groq: "https://api.groq.com/openai/v1/chat/completions",
    nvidia: "https://integrate.api.nvidia.com/v1/chat/completions",
    openrouter: "https://openrouter.ai/api/v1/chat/completions",
  };
  const fallbackModels: Record<Exclude<AiProviderId, "gemini">, string[]> = {
    groq: [model, "meta-llama/llama-4-scout-17b-16e-instruct", "openai/gpt-oss-120b"],
    nvidia: [
      model,
      "nvidia/nemotron-3.5-lightning-30b-a3b",
      "nvidia/nemotron-3.5-super-vl-120b-a12b",
      "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
      "nvidia/nemotron-3.5-bolt-e4b",
    ],
    openrouter: [model, "openrouter/free"],
  };
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${spec.apiKey}`,
  };
  if (spec.id === "openrouter") {
    headers["HTTP-Referer"] = "https://cognitara.net";
    headers["X-Title"] = "CogniTara CBT AI Question Copilot";
  }

  const candidateModels = Array.from(new Set(fallbackModels[spec.id].filter(Boolean)));
  let lastErr: Error | null = null;
  for (const m of candidateModels) {
    try {
      const payload: Record<string, unknown> = {
        model: m,
        temperature: 0.1,
        max_tokens: 4096,
        messages: [
          { role: "system", content: AI_COPILOT_SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
      };
      if (spec.id === "nvidia" && m.toLowerCase().startsWith("nvidia/nemotron-")) {
        payload.chat_template_kwargs = { enable_thinking: false };
      }
      const json = await fetchJsonWithTimeout(endpointMap[spec.id], {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });
      const msg = json?.choices?.[0]?.message || {};
      const rawText = String(msg.content || msg.reasoning_content || "");
      const parsed = parseCopilotAiResponse(rawText, batch, defaultSection, prompt);
      return { provider: spec.id, providerLabel: spec.label, model: m, ...parsed };
    } catch (err: any) {
      lastErr = err;
      const st = Number(err?.status || 0);
      if (st === 401 || st === 403) throw err;
    }
  }
  throw lastErr || new Error(`${spec.label} Copilot call failed.`);
}

export async function runAiQuestionCopilotWaterfall(params: {
  pool: AiProviderSpec[];
  prompt: string;
  questions: CopilotQuestionInput[];
  context?: { exam_name?: string; section_name?: string; default_section?: string };
}): Promise<{ ok: true; data: CopilotResponsePayload } | { ok: false; errors: string[] }> {
  const { pool, prompt, questions, context } = params;
  const defaultSection = context?.default_section || context?.section_name || "Section A";
  const errors: string[] = [];

  if (!pool.length) {
    return {
      ok: false,
      errors: [
        "No free AI provider keys are configured yet. Add a free NVIDIA NIM, Gemini, Groq, or OpenRouter key in CogniTara HQ or School Settings.",
      ],
    };
  }

  const batchSize = 25;
  const isPureAdd =
    /^(?:please\s+)?(?:add|generate|create|write)\s+\d+\b/i.test(prompt.trim()) &&
    !/\b(?:check|verify|fix|remove|delete|update|all)\b/i.test(prompt);

  const batches: CopilotQuestionInput[][] = [];
  if (questions.length <= batchSize) {
    batches.push(questions);
  } else if (isPureAdd) {
    batches.push(questions.slice(0, 6));
  } else {
    const capped = questions.slice(0, 100);
    for (let i = 0; i < capped.length; i += batchSize) {
      batches.push(capped.slice(i, i + batchSize));
    }
  }

  for (const spec of pool) {
    try {
      const mergedOps: CopilotOp[] = [];
      const mergedVers: CopilotVerification[] = [];
      const summaries: string[] = [];
      let usedModel = spec.textModel;

      for (const batch of batches) {
        const res = await callSingleCopilotProvider({
          spec,
          prompt,
          batch,
          defaultSection,
          context,
        });
        usedModel = res.model;
        mergedOps.push(...res.ops);
        mergedVers.push(...res.verifications);
        if (res.summary) summaries.push(res.summary);
      }

      const stats: CopilotStats = {
        verified_correct: mergedVers.filter((v) => v.status === "correct").length,
        flagged_wrong: mergedVers.filter((v) => v.status === "wrong").length,
        ambiguous: mergedVers.filter((v) => v.status === "ambiguous").length,
        updates: mergedOps.filter((o) => o.op === "update").length,
        removals: mergedOps.filter((o) => o.op === "remove").length,
        additions: mergedOps.filter((o) => o.op === "add").length,
      };

      return {
        ok: true,
        data: {
          ok: true,
          mode: "ai",
          provider: spec.id,
          provider_label: spec.label,
          model: usedModel,
          summary:
            summaries.length === 1
              ? summaries[0]
              : `Processed ${questions.length} questions: ${stats.verified_correct} verified, ${stats.flagged_wrong} wrong flagged, ${stats.updates} updates, ${stats.removals} removals, ${stats.additions} additions.`,
          ops: mergedOps,
          verifications: mergedVers,
          stats,
        },
      };
    } catch (err: any) {
      errors.push(`${spec.label}: ${err?.message || "request failed"}`);
    }
  }

  return { ok: false, errors };
}
