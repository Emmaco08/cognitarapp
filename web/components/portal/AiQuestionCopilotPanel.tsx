"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MathText } from "./MathText";
import { showCtToast } from "./OfflineShell";
import type { ParsedDocQuestion } from "@/lib/document-parser";
import type {
  AnswerLetter,
  CopilotOp,
  CopilotQuestionInput,
  CopilotResponsePayload,
  CopilotVerification,
} from "@/lib/ai-question-copilot";

export interface SavedCopilotQuestionRow {
  local_id: number;
  section_local_id: number | null;
  question: string;
  option1: string;
  option2: string;
  option3: string;
  option4: string;
  answer: string;
  explanation?: string;
  image_data?: string;
  mandatory?: boolean;
}

export function resolveClientAnswerLetter(
  rawAnswer: string | undefined | null,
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
  const up = s.toUpperCase().replace(/^(?:OPTION|OPT)\s+/, "").trim();
  if (up === "A" || up === "B" || up === "C" || up === "D") return up;
  if (up === "1") return "A";
  if (up === "2") return "B";
  if (up === "3") return "C";
  if (up === "4") return "D";
  return "A";
}

export function applyCopilotOpsToStagedList(
  current: ParsedDocQuestion[],
  ops: CopilotOp[],
  selectedIndices: Set<number>,
  defaultSection: string
): {
  nextQuestions: ParsedDocQuestion[];
  counts: { updated: number; removed: number; added: number };
} {
  const next = current.map((q) => ({ ...q }));
  const removedIdx = new Set<number>();
  const additions: ParsedDocQuestion[] = [];
  let updated = 0;

  ops.forEach((op, opPos) => {
    if (!selectedIndices.has(opPos)) return;
    if (op.op === "remove") {
      const idx = op.index - 1;
      if (idx >= 0 && idx < next.length) {
        removedIdx.add(idx);
      }
    } else if (op.op === "update") {
      const idx = op.index - 1;
      if (idx < 0 || idx >= next.length || removedIdx.has(idx)) return;
      const target = { ...next[idx] };
      const p = op.patch || {};
      if (typeof p.section === "string" && p.section.trim()) target.section = p.section.trim();
      if (typeof p.question === "string" && p.question.trim()) target.question = p.question.trim();
      if (typeof p.option1 === "string" && p.option1.trim()) target.option1 = p.option1.trim();
      if (typeof p.option2 === "string" && p.option2.trim()) target.option2 = p.option2.trim();
      if (p.option3 !== undefined) target.option3 = String(p.option3).trim();
      if (p.option4 !== undefined) target.option4 = String(p.option4).trim();
      if (p.answer === "A" || p.answer === "B" || p.answer === "C" || p.answer === "D") {
        target.answer = p.answer;
        target.answer_detected = true;
      }
      if (p.explanation !== undefined) target.explanation = String(p.explanation).trim();
      if (p.mandatory !== undefined) target.mandatory = Boolean(p.mandatory);
      // Diagram image_data is always preserved untouched.
      next[idx] = target;
      updated++;
    } else if (op.op === "add" && op.question) {
      const nq = op.question;
      if (nq.question && nq.option1 && nq.option2) {
        additions.push({
          section: (nq.section || defaultSection || "Section A").trim() || "Section A",
          question: nq.question.trim(),
          option1: nq.option1.trim(),
          option2: nq.option2.trim(),
          option3: (nq.option3 || "").trim(),
          option4: (nq.option4 || "").trim(),
          answer: nq.answer || "A",
          answer_detected: true,
          explanation: (nq.explanation || "").trim(),
          mandatory: Boolean(nq.mandatory),
          image_data: null,
        });
      }
    }
  });

  const filtered = next.filter((_, i) => !removedIdx.has(i));
  return {
    nextQuestions: [...filtered, ...additions],
    counts: {
      updated,
      removed: removedIdx.size,
      added: additions.length,
    },
  };
}

// ---------------------------------------------------------------------------
// Copilot v2: Microsoft Copilot style companion pane (pixel parity with the
// Offline Studio static/js/cognitara-ai-copilot.js, same .ct-cop-* classes).
// ---------------------------------------------------------------------------

const ICON_PATHS: Record<string, React.ReactNode> = {
  sparkle: (
    <>
      <path d="M12 3l1.9 5.3L19 10.2l-5.1 1.9L12 17.4l-1.9-5.3L5 10.2l5.1-1.9L12 3z" />
      <path d="M19 3l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2z" />
    </>
  ),
  arrowUp: (
    <>
      <path d="M12 19V5" />
      <path d="M5 12l7-7 7 7" />
    </>
  ),
  arrowRight: (
    <>
      <path d="M5 12h14" />
      <path d="M13 6l6 6-6 6" />
    </>
  ),
  stop: <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none" />,
  x: (
    <>
      <path d="M18 6L6 18" />
      <path d="M6 6l12 12" />
    </>
  ),
  compose: (
    <>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
    </>
  ),
  undo: (
    <>
      <path d="M3 7v6h6" />
      <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
    </>
  ),
  check: <path d="M20 6L9 17l-5-5" />,
  checkCircle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 12.5l2.5 2.5 5-5" />
    </>
  ),
  xCircle: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M15 9l-6 6" />
      <path d="M9 9l6 6" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.6 9.2a2.5 2.5 0 0 1 4.9.6c0 1.7-2.5 2.2-2.5 3.7" />
      <path d="M12 17h.01" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z" />
      <path d="M9 12l2 2 4-4" />
    </>
  ),
  eraser: (
    <>
      <path d="M4 6h16" />
      <path d="M4 12h10" />
      <path d="M4 18h7" />
      <path d="M15.5 16.5l4 4" />
      <path d="M19.5 16.5l-4 4" />
    </>
  ),
  sigma: <path d="M18 5H6l6 7-6 7h12" />,
  plusSquare: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
      <path d="M12 8v8" />
      <path d="M8 12h8" />
    </>
  ),
  wand: (
    <>
      <path d="M15 4V2" />
      <path d="M15 10V8" />
      <path d="M11 6h2" />
      <path d="M17 6h2" />
      <path d="M3 21l11-11" />
    </>
  ),
  shuffle: (
    <>
      <path d="M16 3h5v5" />
      <path d="M4 20L21 3" />
      <path d="M21 16v5h-5" />
      <path d="M15 15l6 6" />
      <path d="M4 4l5 5" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
      <path d="M6 7l1 13h10l1-13" />
      <path d="M9 7V4h6v3" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l9-9" />
      <path d="M17 6l3 3" />
    </>
  ),
  book: (
    <>
      <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5z" />
      <path d="M8 7h7" />
    </>
  ),
  flask: (
    <>
      <path d="M9 3h6" />
      <path d="M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3" />
      <path d="M7 15h10" />
    </>
  ),
  type: (
    <>
      <path d="M4 7V5h16v2" />
      <path d="M12 5v14" />
      <path d="M9 19h6" />
    </>
  ),
  list: (
    <>
      <path d="M9 6h11" />
      <path d="M9 12h11" />
      <path d="M9 18h11" />
      <path d="M4 6h.01" />
      <path d="M4 12h.01" />
      <path d="M4 18h.01" />
    </>
  ),
  chevDown: <path d="M6 9l6 6 6-6" />,
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
};

function CopIco({ name, size }: { name: string; size?: "sm" | "lg" }) {
  return (
    <svg
      className={`ct-cop-ico${size ? ` ct-cop-ico--${size}` : ""}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICON_PATHS[name] || ICON_PATHS.sparkle}
    </svg>
  );
}

interface Starter {
  icon: string;
  title: string;
  sub: string;
  prompt?: string;
  template?: string;
}

interface MenuItem {
  icon: string;
  label: string;
  prompt?: string;
  template?: string;
  hint: string;
}

const STARTERS_WITH_QUESTIONS: Starter[] = [
  { icon: "shield", title: "Check every answer", sub: "Find and fix wrong answer keys", prompt: "Check if every answer is correct and fix any wrong answers" },
  { icon: "eraser", title: "Remove all explanations", sub: "Instant, no internet needed", prompt: "Remove all explanations" },
  { icon: "sigma", title: "Tidy up the math", sub: "Clean KaTeX for every formula", prompt: "Format all math and science formulas using clean KaTeX LaTeX" },
  { icon: "plusSquare", title: "Write 3 more like these", sub: "Same topic and difficulty", prompt: "Add 3 similar multiple-choice questions matching this exam topic and difficulty" },
];

const STARTERS_EMPTY: Starter[] = [
  { icon: "sigma", title: "5 Mathematics questions", sub: "With KaTeX formulas and explanations", prompt: "Add 5 multiple-choice Mathematics questions with KaTeX formulas and brief explanations" },
  { icon: "flask", title: "5 Science questions", sub: "Clear options and correct answers", prompt: "Add 5 multiple-choice Science questions with clear options and correct answers" },
  { icon: "book", title: "5 English questions", sub: "Grammar with clear options", prompt: "Add 5 multiple-choice English Grammar questions with clear options and correct answers" },
  { icon: "type", title: "Questions on any topic", sub: "Type the topic and class level", template: "Write 5 multiple-choice questions on " },
];

const MENU_WITH_QUESTIONS: MenuItem[] = [
  { icon: "shield", label: "Check every answer", prompt: "Check if every answer is correct and fix any wrong answers", hint: "Free AI" },
  { icon: "eraser", label: "Remove all explanations", prompt: "Remove all explanations", hint: "Instant" },
  { icon: "sigma", label: "Tidy up the math", prompt: "Format all math and science formulas using clean KaTeX LaTeX", hint: "Free AI" },
  { icon: "wand", label: "Improve weak options", prompt: "Improve weak distractors and polish question wording", hint: "Free AI" },
  { icon: "shuffle", label: "Shuffle options", prompt: "Shuffle options", hint: "Instant" },
  { icon: "plusSquare", label: "Write 3 more like these", prompt: "Add 3 similar multiple-choice questions matching this exam topic and difficulty", hint: "Free AI" },
  { icon: "trash", label: "Remove a question...", template: "Remove question ", hint: "Type number" },
  { icon: "key", label: "Change an answer...", template: "Set question 1 answer to ", hint: "Type letter" },
];

const FOLLOWUPS: Array<{ label: string; prompt: string }> = [
  { label: "Check every answer", prompt: "Check if every answer is correct and fix any wrong answers" },
  { label: "Remove explanations", prompt: "Remove all explanations" },
  { label: "Tidy up the math", prompt: "Format all math and science formulas using clean KaTeX LaTeX" },
  { label: "Write 3 more", prompt: "Add 3 similar multiple-choice questions matching this exam topic and difficulty" },
  { label: "Shuffle options", prompt: "Shuffle options" },
];

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function truncateText(val: string, max = 140): string {
  const s = String(val ?? "").trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1).trim()}...`;
}

function getOptionByLetter(q: CopilotQuestionInput | undefined, letter: AnswerLetter): string {
  if (!q) return "";
  if (letter === "A") return q.option1 || "";
  if (letter === "B") return q.option2 || "";
  if (letter === "C") return q.option3 || "";
  return q.option4 || "";
}

function kindMeta(op: CopilotOp): { label: string; kind: string } {
  if (op.op === "remove") return { label: "Remove", kind: "remove" };
  if (op.op === "add") return { label: "New question", kind: "add" };
  if (op.category === "answer_fix") return { label: "Answer fix", kind: "answer" };
  if (op.category === "math") return { label: "Math", kind: "math" };
  if (op.category === "cleanup") return { label: "Cleanup", kind: "cleanup" };
  return { label: "Edit", kind: "edit" };
}

function countsSentence(counts: { updated: number; removed: number; added: number }): string {
  const parts: string[] = [];
  if (counts.updated) parts.push(`${counts.updated} updated`);
  if (counts.removed) parts.push(`${counts.removed} removed`);
  if (counts.added) parts.push(`${counts.added} added`);
  return parts.join(", ");
}

function engineLabel(r: CopilotResponsePayload | undefined): string {
  if (!r) return "";
  if (r.mode === "local") return "Instant \u00b7 free";
  return r.provider_label || r.provider || "Free AI";
}

type TurnStatus = "thinking" | "ready" | "applying" | "applied" | "undone" | "discarded" | "stale" | "error" | "stopped";

interface CopilotTurn {
  id: number;
  prompt: string;
  status: TurnStatus;
  phase?: string;
  response?: CopilotResponsePayload;
  selected: boolean[];
  normalized?: CopilotQuestionInput[];
  error?: string;
  doneMsg?: string;
  undoDepth?: number;
  undoing?: boolean;
}

interface PaneApplyResult {
  message: string;
  depth: number;
}

interface CopilotPaneAdapter {
  mode: "staged" | "saved";
  scope: string;
  count: number;
  loading?: boolean;
  noun: string;
  undoDepth: number;
  getNormalized: () => CopilotQuestionInput[];
  getContext: () => { exam_name: string; section_name: string; default_section: string };
  apply: (turn: CopilotTurn) => Promise<PaneApplyResult>;
  undo: () => Promise<{ message: string }>;
}

function CopilotAudit({ turn }: { turn: CopilotTurn }) {
  const r = turn.response;
  const verifs: CopilotVerification[] = r?.verifications || [];
  if (!r || !verifs.length) return null;
  const stats = r.stats || ({} as CopilotResponsePayload["stats"]);
  const correct = verifs.filter((v) => v.status === "correct");
  const wrong = verifs.filter((v) => v.status === "wrong");
  const unclear = verifs.filter((v) => v.status !== "correct" && v.status !== "wrong");
  const nCorrect = stats.verified_correct ?? correct.length;
  const nWrong = stats.flagged_wrong ?? wrong.length;
  const nUnclear = stats.ambiguous ?? unclear.length;
  const stat = (tone: string, n: number, label: string, icon: string) => (
    <div className="ct-cop-audit__stat" data-tone={tone} data-zero={n ? "false" : "true"}>
      <span className="ct-cop-audit__num">
        <CopIco name={icon} size="sm" />
        {n}
      </span>
      <span className="ct-cop-audit__label">{label}</span>
    </div>
  );
  const flagged = [...wrong, ...unclear];
  return (
    <>
      <div className="ct-cop-audit">
        {stat("correct", nCorrect, "Correct", "checkCircle")}
        {stat("wrong", nWrong, "Wrong", "xCircle")}
        {stat("unclear", nUnclear, "Unclear", "help")}
      </div>
      {flagged.length > 0 ? (
        <div className="ct-cop-flags">
          {flagged.map((v) => {
            const isWrong = v.status === "wrong";
            return (
              <div key={`f-${v.index}`} className="ct-cop-flag" data-status={isWrong ? "wrong" : "unclear"}>
                <CopIco name={isWrong ? "xCircle" : "help"} />
                <div>
                  <div className="ct-cop-flag__top">
                    <span className="ct-cop-qtag">Q{v.index}</span>
                    {isWrong ? `Marked ${v.current_answer}, should be ${v.suggested_answer}` : `Please double check (${v.current_answer})`}
                  </div>
                  {v.note ? (
                    <div>
                      <MathText text={v.note} />
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
      {correct.length > 0 ? (
        <details className="ct-cop-verified">
          <summary>
            <CopIco name="checkCircle" size="sm" />
            Verified correct ({correct.length})
            <svg className="ct-cop-ico ct-cop-ico--sm ct-cop-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {ICON_PATHS.chevDown}
            </svg>
          </summary>
          <div className="ct-cop-verified__list">
            {correct.map((v) => (
              <div key={`v-${v.index}`} className="ct-cop-verified__row">
                <span className="ct-cop-qtag">Q{v.index}</span>
                <span>
                  <MathText text={v.note || `Answer ${v.current_answer} is correct`} />
                </span>
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </>
  );
}

function DeltaRow({ kind, label, children }: { kind?: "before" | "after"; label: string; children: React.ReactNode }) {
  return (
    <div className="ct-cop-delta__row" data-kind={kind}>
      <span className="ct-cop-delta__label">{label}</span>
      <span className="ct-cop-delta__val">{children}</span>
    </div>
  );
}

function CopilotChange({
  op,
  on,
  locked,
  byIdx,
  onToggle,
}: {
  op: CopilotOp;
  on: boolean;
  locked: boolean;
  byIdx: Record<number, CopilotQuestionInput>;
  onToggle: (checked: boolean) => void;
}) {
  const meta = kindMeta(op);
  let delta: React.ReactNode = null;

  if (op.op === "remove") {
    const t = byIdx[op.index];
    if (t) {
      delta = (
        <div className="ct-cop-delta">
          <DeltaRow kind="before" label="Delete">
            <MathText text={truncateText(t.question, 170)} />
          </DeltaRow>
        </div>
      );
    }
  } else if (op.op === "add") {
    const nq = op.question;
    const opts: Array<[AnswerLetter, string]> = [
      ["A", nq.option1],
      ["B", nq.option2],
      ["C", nq.option3],
      ["D", nq.option4],
    ];
    delta = (
      <div className="ct-cop-delta">
        <DeltaRow kind="after" label="New">
          <MathText text={nq.question} />
        </DeltaRow>
        <div className="ct-cop-optgrid">
          {opts
            .filter(([, txt]) => Boolean(txt))
            .map(([letter, txt]) => (
              <div key={letter} className="ct-cop-optgrid__row" data-correct={nq.answer === letter ? "true" : "false"}>
                <b>{letter}</b>
                <span>
                  <MathText text={txt} />
                </span>
                {nq.answer === letter ? <CopIco name="check" size="sm" /> : null}
              </div>
            ))}
        </div>
        {nq.explanation ? (
          <div className="ct-cop-ai__hint">
            <MathText text={truncateText(nq.explanation, 220)} />
          </div>
        ) : null}
      </div>
    );
  } else {
    const t = byIdx[op.index];
    const p = op.patch || {};
    const rows: React.ReactNode[] = [];
    if (p.answer && t && p.answer !== t.answer) {
      const nextTxt =
        (p.answer === "A" ? p.option1 : p.answer === "B" ? p.option2 : p.answer === "C" ? p.option3 : p.option4) ||
        getOptionByLetter(t, p.answer);
      rows.push(
        <div key="ans" className="ct-cop-delta__row">
          <span className="ct-cop-delta__label">Answer</span>
          <span className="ct-cop-ans">
            <span className="ct-cop-ans__opt" data-kind="before">
              <b>{t.answer}</b>
              <MathText text={truncateText(getOptionByLetter(t, t.answer), 40)} />
            </span>
            <CopIco name="arrowRight" size="sm" />
            <span className="ct-cop-ans__opt" data-kind="after">
              <b>{p.answer}</b>
              <MathText text={truncateText(nextTxt || "", 40)} />
            </span>
          </span>
        </div>
      );
    }
    if (p.question && (!t || p.question !== t.question)) {
      if (t) {
        rows.push(
          <DeltaRow key="qb" kind="before" label="Before">
            <MathText text={truncateText(t.question, 150)} />
          </DeltaRow>
        );
      }
      rows.push(
        <DeltaRow key="qa" kind="after" label="After">
          <MathText text={p.question} />
        </DeltaRow>
      );
    }
    (["option1", "option2", "option3", "option4"] as const).forEach((fld, fIdx) => {
      if (p[fld] !== undefined && (!t || p[fld] !== t[fld])) {
        rows.push(
          <DeltaRow key={fld} kind="after" label={`Opt ${["A", "B", "C", "D"][fIdx]}`}>
            <MathText text={p[fld] || "(empty)"} />
          </DeltaRow>
        );
      }
    });
    if (p.explanation !== undefined) {
      rows.push(
        p.explanation ? (
          <DeltaRow key="ex" kind="after" label="Note">
            <MathText text={truncateText(p.explanation, 160)} />
          </DeltaRow>
        ) : (
          <DeltaRow key="ex" kind="before" label="Note">
            <MathText text={truncateText(t?.explanation || "Explanation", 90)} />
          </DeltaRow>
        )
      );
    }
    if (p.mandatory !== undefined) {
      rows.push(
        <DeltaRow key="mand" kind="after" label="Must">
          {p.mandatory ? "Mandatory" : "Optional"}
        </DeltaRow>
      );
    }
    if (rows.length) delta = <div className="ct-cop-delta">{rows}</div>;
  }

  return (
    <label className="ct-cop-change" data-on={on ? "true" : "false"}>
      <input
        type="checkbox"
        className="ct-cop-check"
        checked={on}
        disabled={locked}
        aria-label="Include this change"
        onChange={(e) => onToggle(e.target.checked)}
      />
      <div className="ct-cop-change__body">
        <div className="ct-cop-change__meta">
          {op.op !== "add" ? <span className="ct-cop-qtag">Q{op.index}</span> : null}
          <span className="ct-cop-kind" data-kind={meta.kind}>
            {meta.label}
          </span>
        </div>
        {op.reason ? (
          <div className="ct-cop-change__reason">
            <MathText text={op.reason} />
          </div>
        ) : null}
        {delta}
      </div>
    </label>
  );
}

function CopilotPane({
  open,
  onClose,
  adapter,
  pendingPrompt,
  onPendingConsumed,
  resetKey,
}: {
  open: boolean;
  onClose: () => void;
  adapter: CopilotPaneAdapter;
  pendingPrompt?: string | null;
  onPendingConsumed?: () => void;
  resetKey?: string | number;
}) {
  const [mounted, setMounted] = useState(false);
  const [turns, setTurns] = useState<CopilotTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [input, setInput] = useState("");
  const seqRef = useRef(0);
  const adapterRef = useRef(adapter);
  const turnsRef = useRef<CopilotTurn[]>([]);
  const busyRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const phaseTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const threadRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const scrollReqRef = useRef<{ to: "bottom" | "turn"; id?: number } | null>(null);
  const onCloseRef = useRef(onClose);

  adapterRef.current = adapter;
  onCloseRef.current = onClose;
  turnsRef.current = turns;
  busyRef.current = busy;

  useEffect(() => setMounted(true), []);

  const updateTurns = useCallback((fn: (prev: CopilotTurn[]) => CopilotTurn[]) => {
    setTurns((prev) => {
      const next = fn(prev);
      turnsRef.current = next;
      return next;
    });
  }, []);

  const patchTurn = useCallback(
    (id: number, patch: Partial<CopilotTurn>) => {
      updateTurns((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
    },
    [updateTurns]
  );

  const stopPhases = useCallback(() => {
    if (phaseTimerRef.current) clearInterval(phaseTimerRef.current);
    phaseTimerRef.current = null;
  }, []);

  // Reset conversation when the target section changes.
  useEffect(() => {
    if (abortRef.current) abortRef.current.abort();
    stopPhases();
    updateTurns(() => []);
    setBusy(false);
    busyRef.current = false;
  }, [resetKey, stopPhases, updateTurns]);

  // Docked push layout on the body.
  useEffect(() => {
    if (!mounted) return;
    if (open) document.body.classList.add("ct-cop-docked");
    else document.body.classList.remove("ct-cop-docked");
    return () => {
      document.body.classList.remove("ct-cop-docked");
    };
  }, [open, mounted]);

  // Esc closes the pane when focus is inside it or on the page body.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const active = document.activeElement;
      if (active && active !== document.body && !(rootRef.current && rootRef.current.contains(active))) return;
      e.stopPropagation();
      e.preventDefault();
      if (menuOpenRef.current) {
        setMenuOpen(false);
        menuBtnRef.current?.focus();
        return;
      }
      if (abortRef.current) abortRef.current.abort();
      onCloseRef.current();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open]);

  const menuOpenRef = useRef(false);
  menuOpenRef.current = menuOpen;

  // Focus composer on open.
  useEffect(() => {
    if (!open) {
      setMenuOpen(false);
      return;
    }
    const t = setTimeout(() => {
      try {
        inputRef.current?.focus({ preventScroll: true });
      } catch {
        /* ignore */
      }
    }, 60);
    return () => clearTimeout(t);
  }, [open]);

  // External edits make pending suggestions stale.
  useEffect(() => {
    if (busyRef.current) return;
    updateTurns((prev) => {
      let changed = false;
      const next = prev.map((t) => {
        if (t.status === "ready" && t.normalized && t.normalized.length !== adapter.count) {
          changed = true;
          return { ...t, status: "stale" as TurnStatus };
        }
        return t;
      });
      return changed ? next : prev;
    });
  }, [adapter.count, updateTurns]);

  // Scroll management after renders.
  useEffect(() => {
    const req = scrollReqRef.current;
    const el = threadRef.current;
    if (!req || !el) return;
    scrollReqRef.current = null;
    if (req.to === "bottom") {
      el.scrollTop = el.scrollHeight;
    } else if (req.id != null) {
      const node = el.querySelector<HTMLElement>(`[data-turn-id="${req.id}"]`);
      if (node) el.scrollTop = Math.max(0, node.offsetTop - 12);
    }
  });

  // Autosize textarea.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [input, open]);

  useEffect(() => () => stopPhases(), [stopPhases]);

  const send = useCallback(
    async (promptText?: string) => {
      const a = adapterRef.current;
      const clean = String(promptText ?? inputRef.current?.value ?? "").trim();
      if (!clean || busyRef.current || a.loading) return;
      setMenuOpen(false);
      setInput("");
      const id = ++seqRef.current;
      const n = a.count;
      const phases =
        n > 0
          ? [`Reading your ${plural(n, "question", "questions")}`, "Working through each one", "Getting the changes ready for you"]
          : ["Understanding your request", "Writing questions", "Checking answers and options"];
      const normalized = a.getNormalized();
      updateTurns((prev) => [...prev, { id, prompt: clean, status: "thinking", phase: phases[0], selected: [], normalized }]);
      busyRef.current = true;
      setBusy(true);
      scrollReqRef.current = { to: "bottom" };
      stopPhases();
      let k = 0;
      phaseTimerRef.current = setInterval(() => {
        k = Math.min(k + 1, phases.length - 1);
        patchTurn(id, { phase: phases[k] });
      }, 1600);
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      abortRef.current = controller;
      try {
        const ctx = a.getContext();
        const res = await fetch("/api/v1/ai/copilot-questions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          signal: controller?.signal,
          body: JSON.stringify({ prompt: clean, questions: normalized, context: ctx }),
        });
        const json = (await res.json().catch(() => null)) as (CopilotResponsePayload & { message?: string }) | null;
        if (!res.ok || !json?.ok) {
          throw new Error(json?.message || "Could not run AI Copilot right now. Please try again.");
        }
        patchTurn(id, { status: "ready", response: json, selected: (json.ops || []).map(() => true) });
      } catch (err) {
        const e = err as Error;
        if (e && e.name === "AbortError") patchTurn(id, { status: "stopped" });
        else patchTurn(id, { status: "error", error: e?.message || "Could not run AI Copilot." });
      } finally {
        stopPhases();
        abortRef.current = null;
        busyRef.current = false;
        setBusy(false);
        scrollReqRef.current = { to: "turn", id };
        try {
          inputRef.current?.focus({ preventScroll: true });
        } catch {
          /* ignore */
        }
      }
    },
    [patchTurn, stopPhases, updateTurns]
  );

  // Initial prompt from launcher chips.
  useEffect(() => {
    if (!open || !pendingPrompt || adapter.loading || busyRef.current) return;
    const p = pendingPrompt;
    onPendingConsumed?.();
    void send(p);
  }, [open, pendingPrompt, adapter.loading, send, onPendingConsumed]);

  async function applyTurn(turn: CopilotTurn) {
    if (busyRef.current || !turn.response) return;
    if (!turn.selected.some(Boolean)) return;
    busyRef.current = true;
    setBusy(true);
    patchTurn(turn.id, { status: "applying" });
    try {
      const out = await adapterRef.current.apply(turn);
      updateTurns((prev) =>
        prev.map((t) => {
          if (t.id === turn.id) return { ...t, status: "applied", undoDepth: out.depth, doneMsg: out.message };
          if (t.status === "ready" && (t.response?.ops || []).length) return { ...t, status: "stale" };
          return t;
        })
      );
      showCtToast(out.message, "ok");
    } catch (err) {
      const msg = (err as Error)?.message || "Could not apply changes.";
      patchTurn(turn.id, { status: "ready" });
      showCtToast(msg, "bad");
      const eid = ++seqRef.current;
      updateTurns((prev) => [...prev, { id: eid, prompt: turn.prompt, status: "error", error: msg, selected: [] }]);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function undoTurn(turn: CopilotTurn) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    patchTurn(turn.id, { undoing: true });
    try {
      const out = await adapterRef.current.undo();
      updateTurns((prev) =>
        prev.map((t) => {
          if (t.id === turn.id) return { ...t, status: "undone", undoing: false };
          if (t.status === "ready" && (t.response?.ops || []).length) return { ...t, status: "stale" };
          return t;
        })
      );
      showCtToast(out.message || "Undid the last Copilot change.", "ok");
    } catch (err) {
      patchTurn(turn.id, { undoing: false });
      showCtToast((err as Error)?.message || "Could not undo.", "bad");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function useStarter(s: { prompt?: string; template?: string } | undefined) {
    if (!s) return;
    if (s.template) {
      setInput(s.template);
      setTimeout(() => {
        const el = inputRef.current;
        if (!el) return;
        el.focus();
        try {
          el.setSelectionRange(el.value.length, el.value.length);
        } catch {
          /* ignore */
        }
      }, 0);
      return;
    }
    if (s.prompt) void send(s.prompt);
  }

  function closePane() {
    if (abortRef.current) abortRef.current.abort();
    setMenuOpen(false);
    onClose();
  }

  const a = adapter;
  const running = turns.some((t) => t.status === "thinking");
  const starters = a.count > 0 ? STARTERS_WITH_QUESTIONS : STARTERS_EMPTY;
  const menuItems: MenuItem[] =
    a.count > 0
      ? MENU_WITH_QUESTIONS
      : STARTERS_EMPTY.map((s) => ({ icon: s.icon, label: s.title, prompt: s.prompt, template: s.template, hint: "Free AI" }));
  const lastTurn = turns[turns.length - 1];
  const pendingReview = turns.some((t) => t.status === "ready" && (t.response?.ops || []).length);
  const followups =
    lastTurn && !busy && !pendingReview && a.count > 0 ? FOLLOWUPS.filter((f) => f.prompt !== lastTurn.prompt).slice(0, 3) : [];

  let welcomeTitle: string;
  let welcomeSub: string;
  if (a.mode === "staged") {
    welcomeTitle = a.count > 0 ? "What should we fix before you import?" : "Let's write some questions";
    welcomeSub =
      a.count > 0
        ? `I'm looking at the ${plural(a.count, "question", "questions")} from your document. You review every change before it touches the preview.`
        : "Describe what you need and I'll draft multiple-choice questions you can review first.";
  } else {
    welcomeTitle = a.count > 0 ? `Hi! What should we improve in ${a.scope}?` : `Let's write questions for ${a.scope}`;
    welcomeSub =
      a.count > 0
        ? "I can check answers, clean up wording and math, remove questions or write new ones. Nothing is saved until you review it and press Apply."
        : "Tell me the topic and class level. You review every question before it is added.";
  }

  function renderTurnBody(turn: CopilotTurn) {
    if (turn.status === "thinking") {
      return (
        <div className="ct-cop-thinking">
          <div className="ct-cop-shimmer">{turn.phase || "Reading your questions"}</div>
          <div className="ct-cop-skel">
            <span />
            <span />
            <span />
          </div>
        </div>
      );
    }
    if (turn.status === "error" || turn.status === "stopped") {
      return (
        <div className="ct-cop-note">
          <CopIco name={turn.status === "stopped" ? "stop" : "help"} />
          <div className="ct-cop-note__text">{turn.status === "stopped" ? "Stopped. Ask again whenever you are ready." : turn.error}</div>
          <button type="button" className="ct-cop-btn ct-cop-btn--sm" disabled={busy} onClick={() => void send(turn.prompt)}>
            Try again
          </button>
        </div>
      );
    }
    const r = turn.response;
    if (!r) return null;
    const ops = r.ops || [];
    const byIdx: Record<number, CopilotQuestionInput> = {};
    (turn.normalized || []).forEach((q) => {
      byIdx[q.index] = q;
    });
    const sel = turn.selected.filter(Boolean).length;
    const allOn = sel === ops.length;
    const canUndo = turn.undoDepth != null && turn.undoDepth === a.undoDepth;

    return (
      <>
        <div className="ct-cop-ai__text">
          <MathText text={r.summary || "Here is what I found."} />
        </div>
        <CopilotAudit turn={turn} />
        {(turn.status === "ready" || turn.status === "applying") && ops.length > 0 ? (
          <div className="ct-cop-card" role="group" aria-label="Proposed changes">
            <div className="ct-cop-card__head">
              <span className="ct-cop-card__title">{plural(ops.length, "proposed change", "proposed changes")}</span>
              {ops.length > 1 ? (
                <button
                  type="button"
                  className="ct-cop-card__toggle"
                  disabled={busy}
                  onClick={() => patchTurn(turn.id, { selected: ops.map(() => !allOn) })}
                >
                  {allOn ? "Clear all" : "Select all"}
                </button>
              ) : null}
            </div>
            <div className="ct-cop-changes">
              {ops.map((op, pos) => (
                <CopilotChange
                  key={pos}
                  op={op}
                  on={Boolean(turn.selected[pos])}
                  locked={busy}
                  byIdx={byIdx}
                  onToggle={(checked) => {
                    const next = [...turn.selected];
                    next[pos] = checked;
                    patchTurn(turn.id, { selected: next });
                  }}
                />
              ))}
            </div>
            <div className="ct-cop-card__foot">
              <span className="ct-cop-card__count">
                {sel} of {ops.length} selected
              </span>
              <div className="ct-cop-card__actions">
                <button type="button" className="ct-cop-btn ct-cop-btn--ghost ct-cop-btn--sm" disabled={busy} onClick={() => patchTurn(turn.id, { status: "discarded" })}>
                  Discard
                </button>
                <button type="button" className="ct-cop-btn ct-cop-btn--primary ct-cop-btn--sm" disabled={busy || !sel} onClick={() => void applyTurn(turn)}>
                  <CopIco name="check" size="sm" />
                  {turn.status === "applying" ? "Applying..." : `Apply ${plural(sel, "change", "changes")}`}
                </button>
              </div>
            </div>
          </div>
        ) : null}
        {turn.status === "ready" && !ops.length && !(r.verifications || []).length ? (
          <div className="ct-cop-ai__hint">Try something like &quot;Remove question 3&quot;, &quot;Set Q2 answer to C&quot; or &quot;Check every answer&quot;.</div>
        ) : null}
        {turn.status === "applied" ? (
          <div className="ct-cop-done">
            <span className="ct-cop-done__ico">
              <CopIco name="check" />
            </span>
            <span className="ct-cop-done__text">{turn.doneMsg || "Changes applied."}</span>
            {canUndo ? (
              <button type="button" className="ct-cop-btn ct-cop-btn--sm" disabled={busy} onClick={() => void undoTurn(turn)}>
                <CopIco name="undo" size="sm" />
                {turn.undoing ? "Undoing..." : "Undo"}
              </button>
            ) : null}
          </div>
        ) : null}
        {turn.status === "undone" ? (
          <div className="ct-cop-done" data-tone="muted">
            <span className="ct-cop-done__ico">
              <CopIco name="undo" />
            </span>
            <span className="ct-cop-done__text">Undone. Your questions are back to how they were.</span>
          </div>
        ) : null}
        {turn.status === "discarded" ? (
          <div className="ct-cop-done" data-tone="muted">
            <span className="ct-cop-done__ico">
              <CopIco name="x" />
            </span>
            <span className="ct-cop-done__text">Discarded. Nothing was changed.</span>
          </div>
        ) : null}
        {turn.status === "stale" ? (
          <div className="ct-cop-note">
            <CopIco name="help" />
            <div className="ct-cop-note__text">The questions changed since this answer, so these suggestions are out of date.</div>
            <button type="button" className="ct-cop-btn ct-cop-btn--sm" disabled={busy} onClick={() => void send(turn.prompt)}>
              Ask again
            </button>
          </div>
        ) : null}
      </>
    );
  }

  if (!mounted) return null;

  const pane = (
    <div
      ref={rootRef}
      className="ct-cop-root"
      data-open={open ? "true" : "false"}
      data-docked="true"
      onMouseDown={(e) => {
        if (!menuOpen) return;
        const target = e.target as HTMLElement;
        if (!target.closest(".ct-cop-prompts") && !target.closest('[data-cop-act="menu"]')) setMenuOpen(false);
      }}
    >
      <div className="ct-cop-scrim" onClick={closePane} />
      <aside className="ct-cop-drawer" role="dialog" aria-modal="false" aria-label="AI Question Copilot">
        <header className="ct-cop-dhead">
          <span className="ct-cop-mark">
            <CopIco name="sparkle" />
          </span>
          <div className="ct-cop-dhead__copy">
            <h2 className="ct-cop-dhead__title">Copilot</h2>
            <div className="ct-cop-dhead__ctx">
              {a.loading ? "Loading questions..." : `${a.scope} \u00b7 ${plural(a.count, a.noun, `${a.noun}s`)}`}
            </div>
          </div>
          <button
            type="button"
            className="ct-cop-iconbtn"
            title="New conversation"
            aria-label="New conversation"
            onClick={() => {
              if (busyRef.current) return;
              updateTurns(() => []);
              inputRef.current?.focus();
            }}
          >
            <CopIco name="compose" />
          </button>
          <button type="button" className="ct-cop-iconbtn" title="Close (Esc)" aria-label="Close Copilot" onClick={closePane}>
            <CopIco name="x" />
          </button>
        </header>

        <div className="ct-cop-thread" ref={threadRef} aria-live="polite">
          {turns.length === 0 ? (
            <div className="ct-cop-welcome">
              <span className="ct-cop-mark ct-cop-mark--xl">
                <CopIco name="sparkle" />
              </span>
              <h3 className="ct-cop-welcome__title">{a.loading ? "Getting your questions ready..." : welcomeTitle}</h3>
              <p className="ct-cop-welcome__sub">{welcomeSub}</p>
              <div className="ct-cop-starters">
                {starters.map((s) => (
                  <button key={s.title} type="button" className="ct-cop-starter" disabled={a.loading || busy} onClick={() => useStarter(s)}>
                    <span className="ct-cop-starter__ico">
                      <CopIco name={s.icon} />
                    </span>
                    <span className="ct-cop-starter__copy">
                      <span className="ct-cop-starter__title">{s.title}</span>
                      <span className="ct-cop-starter__sub">{s.sub}</span>
                    </span>
                  </button>
                ))}
              </div>
              <div className="ct-cop-welcome__safe">
                <CopIco name="lock" size="sm" />
                Diagrams are always kept. Every change can be undone.
              </div>
            </div>
          ) : (
            turns.map((turn) => (
              <div key={turn.id} className="ct-cop-turn" data-turn-id={turn.id}>
                <div className="ct-cop-user">{turn.prompt}</div>
                <div className="ct-cop-ai">
                  <div className="ct-cop-ai__head">
                    <span className="ct-cop-mark ct-cop-mark--sm">
                      <CopIco name="sparkle" />
                    </span>
                    Copilot
                    {turn.response ? <span className="ct-cop-engine">{engineLabel(turn.response)}</span> : null}
                  </div>
                  {renderTurnBody(turn)}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="ct-cop-followups" style={followups.length ? undefined : { display: "none" }}>
          {followups.map((f) => (
            <button key={f.label} type="button" className="ct-cop-pill" onClick={() => void send(f.prompt)}>
              {f.label}
            </button>
          ))}
        </div>

        <div className="ct-cop-dfoot">
          {menuOpen ? (
            <div className="ct-cop-prompts" role="menu">
              <div className="ct-cop-prompts__label">Prompt ideas</div>
              {menuItems.map((it) => (
                <button
                  key={it.label}
                  type="button"
                  className="ct-cop-prompts__item"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    useStarter(it);
                  }}
                >
                  <CopIco name={it.icon} />
                  <span>{it.label}</span>
                  <small>{it.hint}</small>
                </button>
              ))}
            </div>
          ) : null}
          <div className="ct-cop-composer">
            <textarea
              ref={inputRef}
              className="ct-cop-composer__input"
              rows={1}
              aria-label="Message Copilot"
              value={input}
              placeholder={a.count > 0 ? "Message Copilot, e.g. remove question 10" : "Describe the questions you want"}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  e.stopPropagation();
                  void send();
                }
              }}
            />
            <div className="ct-cop-composer__bar">
              <button
                ref={menuBtnRef}
                type="button"
                className="ct-cop-iconbtn"
                data-cop-act="menu"
                title="Prompt ideas"
                aria-label="Prompt ideas"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
              >
                <CopIco name="list" />
              </button>
              <span
                className="ct-cop-ctx"
                title={a.mode === "staged" ? "Copilot edits the imported preview" : "Copilot edits the saved questions in this section"}
              >
                <CopIco name={a.mode === "staged" ? "list" : "lock"} size="sm" />
                {a.loading ? "Loading" : plural(a.count, "question", "questions")}
              </span>
              <span className="ct-cop-composer__spacer" />
              {running ? (
                <button type="button" className="ct-cop-send" aria-label="Stop" onClick={() => abortRef.current?.abort()}>
                  <CopIco name="stop" />
                </button>
              ) : (
                <button type="button" className="ct-cop-send" aria-label="Send" disabled={busy || Boolean(a.loading) || !input.trim()} onClick={() => void send()}>
                  <CopIco name="arrowUp" />
                </button>
              )}
            </div>
          </div>
          <div className="ct-cop-disclaimer">Copilot can make mistakes. Nothing is saved until you press Apply.</div>
        </div>
      </aside>
    </div>
  );

  return createPortal(pane, document.body);
}

// ---------------------------------------------------------------------------
// 1. Staged Question Copilot (Smart Document Import Modal & Bulk Import)
// ---------------------------------------------------------------------------

interface StagedQuestionCopilotBarProps {
  questions: ParsedDocQuestion[];
  defaultSection: string;
  examName?: string;
  onApplyQuestions: (nextQuestions: ParsedDocQuestion[], verifications?: CopilotVerification[]) => void;
}

export function StagedQuestionCopilotBar({ questions, defaultSection, examName = "", onApplyQuestions }: StagedQuestionCopilotBarProps) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<ParsedDocQuestion[][]>([]);
  const questionsRef = useRef(questions);
  const undoRef = useRef(undoStack);
  const onApplyRef = useRef(onApplyQuestions);
  questionsRef.current = questions;
  undoRef.current = undoStack;
  onApplyRef.current = onApplyQuestions;
  const sectionLabel = defaultSection || "Section A";

  const adapter: CopilotPaneAdapter = {
    mode: "staged",
    scope: "Import preview",
    count: questions.length,
    noun: "question",
    undoDepth: undoStack.length,
    getNormalized: () =>
      questionsRef.current.map((q, idx) => ({
        index: idx + 1,
        section: q.section || sectionLabel,
        question: q.question,
        option1: q.option1,
        option2: q.option2,
        option3: q.option3,
        option4: q.option4,
        answer: resolveClientAnswerLetter(q.answer, q.option1, q.option2, q.option3, q.option4),
        explanation: q.explanation || "",
        mandatory: Boolean(q.mandatory),
        has_image: Boolean(q.image_data),
      })),
    getContext: () => ({ exam_name: examName, section_name: sectionLabel, default_section: sectionLabel }),
    apply: async (turn) => {
      const cur = questionsRef.current;
      const snap = cur.map((q) => ({ ...q }));
      const selected = new Set<number>();
      turn.selected.forEach((on, i) => {
        if (on) selected.add(i);
      });
      const { nextQuestions, counts } = applyCopilotOpsToStagedList(cur, turn.response?.ops || [], selected, sectionLabel);
      const nextStack = [...undoRef.current.slice(-9), snap];
      undoRef.current = nextStack;
      setUndoStack(nextStack);
      onApplyRef.current(nextQuestions, turn.response?.verifications || []);
      const sentence = countsSentence(counts);
      return { message: sentence ? `Done: ${sentence} in the preview.` : "Changes applied to the preview.", depth: nextStack.length };
    },
    undo: async () => {
      const stack = undoRef.current;
      if (!stack.length) throw new Error("Nothing to undo.");
      const prev = stack[stack.length - 1];
      const nextStack = stack.slice(0, -1);
      undoRef.current = nextStack;
      setUndoStack(nextStack);
      onApplyRef.current(prev, []);
      return { message: "Undid the last Copilot change." };
    },
  };

  const n = questions.length;
  const chips = n > 0 ? STARTERS_WITH_QUESTIONS.slice(0, 3) : STARTERS_EMPTY.slice(0, 3);

  return (
    <>
      <div className="ct-cop-launch">
        <div className="ct-cop-launch__row">
          <span className="ct-cop-mark">
            <CopIco name="sparkle" />
          </span>
          <button type="button" className="ct-cop-launch__field" onClick={() => setOpen(true)}>
            <span className="ct-cop-launch__text">
              {n > 0 ? `Ask Copilot about these ${plural(n, "question", "questions")}...` : "Ask Copilot to write questions for you..."}
            </span>
            <span className="ct-cop-launch__go">
              <CopIco name="arrowUp" size="sm" />
            </span>
          </button>
        </div>
        <div className="ct-cop-launch__chips">
          {chips.map((c) => (
            <button
              key={c.title}
              type="button"
              className="ct-cop-pill"
              onClick={() => {
                setOpen(true);
                if (c.prompt) setPending(c.prompt);
              }}
            >
              <CopIco name={c.icon} size="sm" />
              {c.title}
            </button>
          ))}
          {undoStack.length > 0 ? (
            <button
              type="button"
              className="ct-cop-pill ct-cop-launch__undo"
              onClick={() => {
                void adapter.undo().then((out) => showCtToast(out.message, "ok"));
              }}
            >
              <CopIco name="undo" size="sm" />
              Undo last change
            </button>
          ) : null}
        </div>
      </div>
      <CopilotPane
        open={open}
        onClose={() => setOpen(false)}
        adapter={adapter}
        pendingPrompt={pending}
        onPendingConsumed={() => setPending(null)}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// 2. Saved Section Copilot (Live Exam Questions page, docked companion pane)
// ---------------------------------------------------------------------------

interface SavedUndoPayload {
  restore_rows: Array<Record<string, unknown>>;
  delete_ids: number[];
}

interface SavedSectionCopilotModalProps {
  open: boolean;
  onClose: () => void;
  examId: number;
  examName: string;
  sectionId: number | null;
  sectionName: string;
  questions: SavedCopilotQuestionRow[];
  onReloadQuestions: () => Promise<void>;
}

export function SavedSectionCopilotModal({
  open,
  onClose,
  examId,
  examName,
  sectionId,
  sectionName,
  questions,
  onReloadQuestions,
}: SavedSectionCopilotModalProps) {
  const [undoStack, setUndoStack] = useState<SavedUndoPayload[]>([]);
  const undoRef = useRef(undoStack);
  const questionsRef = useRef(questions);
  const reloadRef = useRef(onReloadQuestions);
  undoRef.current = undoStack;
  questionsRef.current = questions;
  reloadRef.current = onReloadQuestions;
  const scope = sectionName || examName || "Section A";

  useEffect(() => {
    setUndoStack([]);
    undoRef.current = [];
  }, [sectionId]);

  async function postBulk(body: Record<string, unknown>) {
    const res = await fetch(`/api/v1/portal/exams/${examId}/questions/bulk`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) throw new Error(json?.message || "Could not save Copilot changes.");
    return json as { ok: true; message?: string; undo_payload?: SavedUndoPayload };
  }

  const adapter: CopilotPaneAdapter = {
    mode: "saved",
    scope,
    count: questions.length,
    noun: "saved question",
    undoDepth: undoStack.length,
    getNormalized: () =>
      questionsRef.current.map((q, idx) => ({
        index: idx + 1,
        id: q.local_id,
        section: scope,
        question: q.question,
        option1: q.option1,
        option2: q.option2,
        option3: q.option3,
        option4: q.option4,
        answer: resolveClientAnswerLetter(q.answer, q.option1, q.option2, q.option3, q.option4),
        explanation: q.explanation || "",
        mandatory: Boolean(q.mandatory),
        has_image: Boolean(q.image_data),
      })),
    getContext: () => ({ exam_name: examName, section_name: scope, default_section: scope }),
    apply: async (turn) => {
      const ops = turn.response?.ops || [];
      const rows = turn.normalized || [];
      const updates: Array<{ local_id: number; patch: Record<string, unknown> }> = [];
      const removeIds: number[] = [];
      const additions: Array<Record<string, unknown>> = [];
      ops.forEach((op, pos) => {
        if (!turn.selected[pos]) return;
        if (op.op === "update") {
          const qid = Number(op.id ?? rows[op.index - 1]?.id);
          if (Number.isInteger(qid) && qid > 0) updates.push({ local_id: qid, patch: op.patch as Record<string, unknown> });
        } else if (op.op === "remove") {
          const qid = Number(op.id ?? rows[op.index - 1]?.id);
          if (Number.isInteger(qid) && qid > 0) removeIds.push(qid);
        } else if (op.op === "add" && op.question) {
          additions.push({ ...op.question, section_local_id: sectionId });
        }
      });
      if (!updates.length && !removeIds.length && !additions.length) throw new Error("Select at least one change to apply.");
      const json = await postBulk({ section_local_id: sectionId, updates, remove_ids: removeIds, additions });
      let depth = undoRef.current.length;
      if (json.undo_payload) {
        const nextStack = [...undoRef.current.slice(-9), json.undo_payload];
        undoRef.current = nextStack;
        setUndoStack(nextStack);
        depth = nextStack.length;
      }
      await reloadRef.current();
      const sentence = countsSentence({ updated: updates.length, removed: removeIds.length, added: additions.length });
      return { message: sentence ? `Saved: ${sentence}.` : json.message || "Applied AI Copilot changes.", depth };
    },
    undo: async () => {
      const stack = undoRef.current;
      if (!stack.length) throw new Error("Nothing to undo.");
      await postBulk({ undo_restore: stack[stack.length - 1] });
      const nextStack = stack.slice(0, -1);
      undoRef.current = nextStack;
      setUndoStack(nextStack);
      await reloadRef.current();
      return { message: "Reverted the last AI Copilot changes." };
    },
  };

  return <CopilotPane open={open} onClose={onClose} adapter={adapter} resetKey={sectionId ?? "none"} />;
}

/** Alias: the saved section Copilot is now a docked companion pane. */
export const SavedSectionCopilotDrawer = SavedSectionCopilotModal;
