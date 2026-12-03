"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CtIco } from "./CtIco";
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

interface QuickChip {
  label: string;
  prompt: string;
}

const CHIPS_WITH_QUESTIONS: QuickChip[] = [
  { label: "Check all answers", prompt: "Check if every answer is correct and fix any wrong answers" },
  { label: "Remove explanations", prompt: "Remove all explanations" },
  { label: "Fix math / LaTeX", prompt: "Format all math and science formulas using clean KaTeX LaTeX" },
  { label: "Improve options", prompt: "Improve weak distractors and polish question wording" },
  { label: "+3 similar questions", prompt: "Add 3 similar multiple-choice questions matching this exam topic and difficulty" },
  { label: "Shuffle options", prompt: "Shuffle options" },
];

const CHIPS_EMPTY: QuickChip[] = [
  { label: "Generate 5 Math Qs", prompt: "Add 5 multiple-choice Mathematics questions with KaTeX formulas and brief explanations" },
  { label: "Generate 5 Science Qs", prompt: "Add 5 multiple-choice Science questions with clear options and correct answers" },
  { label: "Generate 5 English Qs", prompt: "Add 5 multiple-choice English Grammar questions with clear options and correct answers" },
];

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

function getOptionByLetter(q: CopilotQuestionInput | undefined, letter: AnswerLetter): string {
  if (!q) return "";
  if (letter === "A") return q.option1;
  if (letter === "B") return q.option2;
  if (letter === "C") return q.option3;
  return q.option4;
}

function categoryMeta(category: CopilotOp["category"]): { label: string; cls: string } {
  switch (category) {
    case "answer_fix":
      return { label: "Answer Fix", cls: "ct-cop-badge ct-cop-badge--solid" };
    case "remove":
      return { label: "Remove", cls: "ct-cop-badge ct-cop-badge--bad" };
    case "add":
      return { label: "New Question", cls: "ct-cop-badge ct-cop-badge--ok" };
    case "math":
      return { label: "KaTeX Math", cls: "ct-cop-badge" };
    case "cleanup":
      return { label: "Cleanup", cls: "ct-cop-badge" };
    default:
      return { label: "Edit", cls: "ct-cop-badge" };
  }
}

function truncateText(val: string, max = 140): string {
  const s = String(val || "").trim();
  if (s.length <= max) return s;
  return s.slice(0, max - 1).trimEnd() + "...";
}

interface CopilotReviewBoxProps {
  response: CopilotResponsePayload;
  normalizedQuestions: CopilotQuestionInput[];
  selectedOps: Set<number>;
  applying: boolean;
  onToggleOp: (pos: number) => void;
  onSelectAll: () => void;
  onSelectNone: () => void;
  onDismiss: () => void;
  onApply: () => void;
}

function CopilotReviewBox({
  response,
  normalizedQuestions,
  selectedOps,
  applying,
  onToggleOp,
  onSelectAll,
  onSelectNone,
  onDismiss,
  onApply,
}: CopilotReviewBoxProps) {
  const qByIndex = useMemo(() => {
    const m = new Map<number, CopilotQuestionInput>();
    normalizedQuestions.forEach((q) => m.set(q.index, q));
    return m;
  }, [normalizedQuestions]);

  const ops = response.ops || [];
  const verifications = response.verifications || [];
  const selectedCount = selectedOps.size;

  return (
    <div className="ct-cop-review" role="region" aria-label="AI Copilot review">
      <div className="ct-cop-review__head">
        <div style={{ minWidth: 0, flex: "1 1 260px" }}>
          <div className="ct-cop-review__summary">{response.summary}</div>
          <div className="ct-cop-review__meta">
            <span className="ct-cop-badge">
              {response.mode === "local"
                ? "Instant Local ($0)"
                : response.provider_label || response.provider || "Free AI"}
            </span>
            {response.stats.verified_correct > 0 && (
              <span className="ct-cop-badge ct-cop-badge--ok">
                Verified: {response.stats.verified_correct}
              </span>
            )}
            {response.stats.flagged_wrong > 0 && (
              <span className="ct-cop-badge ct-cop-badge--bad">
                Wrong: {response.stats.flagged_wrong}
              </span>
            )}
            {response.stats.ambiguous > 0 && (
              <span className="ct-cop-badge ct-cop-badge--warn">
                Ambiguous: {response.stats.ambiguous}
              </span>
            )}
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {ops.length > 1 && (
            <>
              <button type="button" className="ct-cop-mini-btn" onClick={onSelectAll} disabled={applying}>
                All
              </button>
              <button type="button" className="ct-cop-mini-btn" onClick={onSelectNone} disabled={applying}>
                None
              </button>
            </>
          )}
          <button type="button" className="ct-cop-mini-btn" onClick={onDismiss} disabled={applying}>
            Dismiss
          </button>
        </div>
      </div>

      {ops.length > 0 && (
        <div className="ct-cop-list">
          {ops.map((op, pos) => {
            const checked = selectedOps.has(pos);
            const tag = categoryMeta(op.category);

            if (op.op === "remove") {
              const target = qByIndex.get(op.index);
              return (
                <label key={`rm-${op.index}-${pos}`} className="ct-cop-op">
                  <input
                    type="checkbox"
                    className="ct-cop-op__check"
                    checked={checked}
                    disabled={applying}
                    onChange={() => onToggleOp(pos)}
                  />
                  <div className="ct-cop-op__body">
                    <div className="ct-cop-op__top">
                      <span className="ct-cop-op__qnum">Q{op.index}</span>
                      <span className={tag.cls}>{tag.label}</span>
                      <span>{op.reason}</span>
                    </div>
                    {target && (
                      <div className="ct-cop-diff">
                        <div className="ct-cop-diff__old">
                          <MathText text={truncateText(target.question, 160)} />
                        </div>
                      </div>
                    )}
                  </div>
                </label>
              );
            }

            if (op.op === "add") {
              const nq = op.question;
              const opts: Array<[AnswerLetter, string]> = [
                ["A", nq.option1],
                ["B", nq.option2],
                ["C", nq.option3],
                ["D", nq.option4],
              ];
              return (
                <label key={`add-${pos}`} className="ct-cop-op">
                  <input
                    type="checkbox"
                    className="ct-cop-op__check"
                    checked={checked}
                    disabled={applying}
                    onChange={() => onToggleOp(pos)}
                  />
                  <div className="ct-cop-op__body">
                    <div className="ct-cop-op__top">
                      <span className={tag.cls}>{tag.label}</span>
                      <span>{op.reason}</span>
                      <span className="ct-cop-badge">Ans: {nq.answer}</span>
                    </div>
                    <div className="ct-cop-diff">
                      <div className="ct-cop-diff__new">
                        <MathText text={nq.question} />
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 4 }}>
                        {opts
                          .filter(([, val]) => Boolean(val))
                          .map(([letter, val]) => (
                            <div
                              key={letter}
                              style={{
                                fontSize: 11.5,
                                fontWeight: nq.answer === letter ? 700 : 450,
                                color: nq.answer === letter ? "var(--tc-ink, var(--ct-ink))" : "var(--tc-ink-2, var(--ct-ink-2))",
                              }}
                            >
                              <strong>{letter}.</strong> <MathText text={val} />
                            </div>
                          ))}
                      </div>
                      {nq.explanation ? (
                        <div style={{ fontSize: 11.5, color: "var(--tc-ink-3, var(--ct-ink-3))" }}>
                          <strong>Note:</strong> <MathText text={nq.explanation} />
                        </div>
                      ) : null}
                    </div>
                  </div>
                </label>
              );
            }

            const target = qByIndex.get(op.index);
            const p = op.patch || {};
            const hasOptionChange =
              p.option1 !== undefined || p.option2 !== undefined || p.option3 !== undefined || p.option4 !== undefined;

            return (
              <label key={`upd-${op.index}-${pos}`} className="ct-cop-op">
                <input
                  type="checkbox"
                  className="ct-cop-op__check"
                  checked={checked}
                  disabled={applying}
                  onChange={() => onToggleOp(pos)}
                />
                <div className="ct-cop-op__body">
                  <div className="ct-cop-op__top">
                    <span className="ct-cop-op__qnum">Q{op.index}</span>
                    <span className={tag.cls}>{tag.label}</span>
                    <span>{op.reason}</span>
                  </div>
                  <div className="ct-cop-diff">
                    {p.answer && target && p.answer !== target.answer && (
                      <div>
                        <strong>Answer: </strong>
                        <span className="ct-cop-diff__old">
                          {target.answer} ({truncateText(getOptionByLetter(target, target.answer), 45)})
                        </span>
                        {" -> "}
                        <span className="ct-cop-diff__new">
                          {p.answer} (
                          {truncateText(
                            (p.answer === "A"
                              ? p.option1
                              : p.answer === "B"
                                ? p.option2
                                : p.answer === "C"
                                  ? p.option3
                                  : p.option4) ?? getOptionByLetter(target, p.answer),
                            45
                          )}
                          )
                        </span>
                      </div>
                    )}
                    {p.question && (!target || p.question !== target.question) && (
                      <div>
                        {target && (
                          <div className="ct-cop-diff__old">
                            <MathText text={truncateText(target.question, 140)} />
                          </div>
                        )}
                        <div className="ct-cop-diff__new">
                          <MathText text={p.question} />
                        </div>
                      </div>
                    )}
                    {hasOptionChange && (
                      <div style={{ display: "grid", gap: 2, fontSize: 11.5 }}>
                        {(["option1", "option2", "option3", "option4"] as const).map((field, fIdx) => {
                          const letter = (["A", "B", "C", "D"] as const)[fIdx];
                          const nextVal = p[field];
                          if (nextVal === undefined) return null;
                          const prevVal = target ? target[field] : "";
                          if (nextVal === prevVal) return null;
                          return (
                            <div key={field}>
                              <strong>{letter}.</strong> <MathText text={nextVal || "(empty)"} />
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {p.explanation !== undefined && (
                      <div style={{ fontSize: 11.5, color: "var(--tc-ink-2, var(--ct-ink-2))" }}>
                        <strong>Explanation: </strong>
                        {p.explanation ? <MathText text={truncateText(p.explanation, 150)} /> : <em>Cleared</em>}
                      </div>
                    )}
                    {p.mandatory !== undefined && (
                      <div style={{ fontSize: 11.5, color: "var(--tc-ink-2, var(--ct-ink-2))" }}>
                        <strong>Mandatory: </strong>
                        {p.mandatory ? "Yes" : "No"}
                      </div>
                    )}
                  </div>
                </div>
              </label>
            );
          })}
        </div>
      )}

      {verifications.length > 0 && (
        <div className="ct-cop-verif-list">
          <div style={{ fontSize: 11, fontFamily: "var(--ct-mono)", fontWeight: 700, color: "var(--tc-ink-3, var(--ct-ink-3))", textTransform: "uppercase", letterSpacing: "0.06em" }}>
            Answer Verification Report ({verifications.length})
          </div>
          {verifications.map((v, vIdx) => {
            const cls =
              v.status === "correct"
                ? "ct-cop-badge ct-cop-badge--ok"
                : v.status === "wrong"
                  ? "ct-cop-badge ct-cop-badge--bad"
                  : "ct-cop-badge ct-cop-badge--warn";
            const statusText =
              v.status === "correct"
                ? `Verified (${v.current_answer})`
                : v.status === "wrong"
                  ? `Wrong: ${v.current_answer} -> ${v.suggested_answer}`
                  : `Check (${v.current_answer})`;
            return (
              <div key={`v-${v.index}-${vIdx}`} className="ct-cop-verif-item">
                <span className="ct-cop-op__qnum">Q{v.index}</span>
                <span className={cls}>{statusText}</span>
                <span>
                  <MathText text={v.note || ""} />
                </span>
              </div>
            );
          })}
        </div>
      )}

      {ops.length > 0 && (
        <div className="ct-cop-review__foot">
          <span style={{ fontSize: 12, color: "var(--tc-ink-3, var(--ct-ink-3))" }}>
            {selectedCount} of {ops.length} change{ops.length === 1 ? "" : "s"} selected
          </span>
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" className="ct-cop-mini-btn" onClick={onDismiss} disabled={applying}>
              Cancel
            </button>
            <button
              type="button"
              className="ct-cop-mini-btn ct-cop-mini-btn--primary"
              disabled={selectedCount === 0 || applying}
              onClick={onApply}
            >
              <CtIco name="i-check" className="ct-ico--xs" />
              {applying ? "Applying..." : `Apply Selected (${selectedCount})`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 1. Staged Question Copilot Bar (Smart Document Import Modal & Bulk Import)
// ---------------------------------------------------------------------------

interface StagedQuestionCopilotBarProps {
  questions: ParsedDocQuestion[];
  defaultSection: string;
  examName?: string;
  onApplyQuestions: (nextQuestions: ParsedDocQuestion[], verifications?: CopilotVerification[]) => void;
}

export function StagedQuestionCopilotBar({
  questions,
  defaultSection,
  examName = "",
  onApplyQuestions,
}: StagedQuestionCopilotBarProps) {
  const [prompt, setPrompt] = useState("");
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [response, setResponse] = useState<CopilotResponsePayload | null>(null);
  const [selectedOps, setSelectedOps] = useState<Set<number>>(new Set());
  const [undoStack, setUndoStack] = useState<ParsedDocQuestion[][]>([]);

  const normalizedQuestions = useMemo<CopilotQuestionInput[]>(
    () =>
      questions.map((q, idx) => ({
        index: idx + 1,
        section: q.section || defaultSection || "Section A",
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
    [questions, defaultSection]
  );

  async function runCopilot(overridePrompt?: string) {
    const cleanPrompt = (overridePrompt !== undefined ? overridePrompt : prompt).trim();
    if (!cleanPrompt || running) return;
    if (overridePrompt !== undefined) setPrompt(cleanPrompt);
    setRunning(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/v1/ai/copilot-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          prompt: cleanPrompt,
          questions: normalizedQuestions,
          context: {
            exam_name: examName,
            section_name: defaultSection,
            default_section: defaultSection || "Section A",
          },
        }),
      });
      const json = (await res.json().catch(() => null)) as (CopilotResponsePayload & { message?: string }) | null;
      if (!res.ok || !json?.ok) {
        setErrorMsg(json?.message || "Could not run AI Copilot right now. Please try again.");
        setResponse(null);
        return;
      }
      setResponse(json);
      const initialSelected = new Set<number>();
      (json.ops || []).forEach((_, idx) => initialSelected.add(idx));
      setSelectedOps(initialSelected);
    } catch {
      setErrorMsg("Network error while reaching AI Copilot.");
      setResponse(null);
    } finally {
      setRunning(false);
    }
  }

  function handleApplySelected() {
    if (!response) return;
    const prevSnapshot = questions.map((q) => ({ ...q }));
    const { nextQuestions, counts } = applyCopilotOpsToStagedList(
      questions,
      response.ops || [],
      selectedOps,
      defaultSection || "Section A"
    );
    setUndoStack((stack) => [...stack.slice(-9), prevSnapshot]);
    onApplyQuestions(nextQuestions, response.verifications || []);
    setResponse(null);
    setSelectedOps(new Set());
    setPrompt("");
    const parts: string[] = [];
    if (counts.updated) parts.push(`${counts.updated} updated`);
    if (counts.removed) parts.push(`${counts.removed} removed`);
    if (counts.added) parts.push(`${counts.added} added`);
    showCtToast(parts.length ? `Applied Copilot changes (${parts.join(", ")}).` : "Copilot changes applied.", "ok");
  }

  function handleUndo() {
    if (!undoStack.length) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((stack) => stack.slice(0, -1));
    onApplyQuestions(prev, []);
    setResponse(null);
    showCtToast("Undid last Copilot change.", "ok");
  }

  const chips = questions.length > 0 ? CHIPS_WITH_QUESTIONS : CHIPS_EMPTY;

  return (
    <div className="ct-cop-box">
      <div className="ct-cop-head">
        <div className="ct-cop-title">
          <CtIco name="i-sparkle" className="ct-ico--xs" />
          <span>AI Question Copilot</span>
          <span className="ct-cop-sub">
            {questions.length > 0 ? `${questions.length} staged · instant local + free AI` : "generate or edit with natural prompts"}
          </span>
        </div>
        {undoStack.length > 0 && (
          <button type="button" className="ct-cop-mini-btn" onClick={handleUndo}>
            <CtIco name="i-undo" className="ct-ico--xs" />
            Undo{undoStack.length > 1 ? ` (${undoStack.length})` : ""}
          </button>
        )}
      </div>

      <div className="ct-cop-input-row">
        <input
          type="text"
          className="ct-cop-input"
          value={prompt}
          disabled={running}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              void runCopilot();
            }
          }}
          placeholder={
            questions.length > 0
              ? 'Ask Copilot... e.g. "Check all answers", "Remove Q10", "Remove explanations", "Add 3 similar questions"'
              : 'Ask Copilot... e.g. "Add 5 multiple-choice questions on SS2 Algebra with answers"'
          }
        />
        <button
          type="button"
          className="ct-cop-run"
          disabled={running || !prompt.trim()}
          onClick={() => void runCopilot()}
        >
          <CtIco name="i-sparkle" className="ct-ico--xs" />
          {running ? "Thinking..." : "Run"}
        </button>
      </div>

      <div className="ct-cop-chips">
        {chips.map((c) => (
          <button
            key={c.label}
            type="button"
            className="ct-cop-chip"
            disabled={running}
            onClick={() => void runCopilot(c.prompt)}
          >
            {c.label}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="ct-cop-banner ct-cop-banner--err" role="alert">
          <span>{errorMsg}</span>
          <button type="button" className="ct-cop-mini-btn" onClick={() => setErrorMsg("")}>
            Close
          </button>
        </div>
      )}

      {response && (
        <CopilotReviewBox
          response={response}
          normalizedQuestions={normalizedQuestions}
          selectedOps={selectedOps}
          applying={false}
          onToggleOp={(pos) =>
            setSelectedOps((prev) => {
              const next = new Set(prev);
              if (next.has(pos)) next.delete(pos);
              else next.add(pos);
              return next;
            })
          }
          onSelectAll={() => setSelectedOps(new Set((response.ops || []).map((_, i) => i)))}
          onSelectNone={() => setSelectedOps(new Set())}
          onDismiss={() => setResponse(null)}
          onApply={handleApplySelected}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Saved Section Copilot Modal (Live Exam Questions Page)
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
  const [prompt, setPrompt] = useState("");
  const [running, setRunning] = useState(false);
  const [applying, setApplying] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [appliedBanner, setAppliedBanner] = useState("");
  const [response, setResponse] = useState<CopilotResponsePayload | null>(null);
  const [selectedOps, setSelectedOps] = useState<Set<number>>(new Set());
  const [undoStack, setUndoStack] = useState<SavedUndoPayload[]>([]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !running && !applying && !undoing) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, running, applying, undoing, onClose]);

  const normalizedQuestions = useMemo<CopilotQuestionInput[]>(
    () =>
      questions.map((q, idx) => ({
        index: idx + 1,
        id: q.local_id,
        section: sectionName || "Section A",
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
    [questions, sectionName]
  );

  if (!open) return null;

  async function runCopilot(overridePrompt?: string) {
    const cleanPrompt = (overridePrompt !== undefined ? overridePrompt : prompt).trim();
    if (!cleanPrompt || running || applying) return;
    if (overridePrompt !== undefined) setPrompt(cleanPrompt);
    setRunning(true);
    setErrorMsg("");
    setAppliedBanner("");
    try {
      const res = await fetch("/api/v1/ai/copilot-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          prompt: cleanPrompt,
          questions: normalizedQuestions,
          context: {
            exam_name: examName,
            section_name: sectionName,
            default_section: sectionName || "Section A",
          },
        }),
      });
      const json = (await res.json().catch(() => null)) as (CopilotResponsePayload & { message?: string }) | null;
      if (!res.ok || !json?.ok) {
        setErrorMsg(json?.message || "Could not run AI Copilot right now. Please try again.");
        setResponse(null);
        return;
      }
      setResponse(json);
      const init = new Set<number>();
      (json.ops || []).forEach((_, i) => init.add(i));
      setSelectedOps(init);
    } catch {
      setErrorMsg("Network error while reaching AI Copilot.");
      setResponse(null);
    } finally {
      setRunning(false);
    }
  }

  async function handleApplySelected() {
    if (!response || applying) return;
    const ops = response.ops || [];
    const updates: Array<{ local_id: number; patch: Record<string, unknown> }> = [];
    const removeIds: number[] = [];
    const additions: Array<Record<string, unknown>> = [];

    ops.forEach((op, pos) => {
      if (!selectedOps.has(pos)) return;
      if (op.op === "update") {
        const qRow = questions[op.index - 1];
        const qid = Number(op.id ?? qRow?.local_id);
        if (Number.isInteger(qid) && qid > 0) {
          updates.push({ local_id: qid, patch: op.patch as Record<string, unknown> });
        }
      } else if (op.op === "remove") {
        const qRow = questions[op.index - 1];
        const qid = Number(op.id ?? qRow?.local_id);
        if (Number.isInteger(qid) && qid > 0) {
          removeIds.push(qid);
        }
      } else if (op.op === "add" && op.question) {
        additions.push({
          ...op.question,
          section_local_id: sectionId,
        });
      }
    });

    if (!updates.length && !removeIds.length && !additions.length) {
      setErrorMsg("Select at least one change to apply.");
      return;
    }

    setApplying(true);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/v1/portal/exams/${examId}/questions/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          section_local_id: sectionId,
          updates,
          remove_ids: removeIds,
          additions,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setErrorMsg(json?.message || "Could not save Copilot changes.");
        return;
      }
      if (json.undo_payload) {
        setUndoStack((prev) => [...prev.slice(-9), json.undo_payload as SavedUndoPayload]);
      }
      await onReloadQuestions();
      setResponse(null);
      setSelectedOps(new Set());
      setPrompt("");
      const msg = json.message || "Applied AI Copilot changes to this section.";
      setAppliedBanner(msg);
      showCtToast(msg, "ok");
    } catch {
      setErrorMsg("Network error while saving changes.");
    } finally {
      setApplying(false);
    }
  }

  async function handleUndoLastApply() {
    if (!undoStack.length || undoing || applying) return;
    const last = undoStack[undoStack.length - 1];
    setUndoing(true);
    setErrorMsg("");
    try {
      const res = await fetch(`/api/v1/portal/exams/${examId}/questions/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ undo_restore: last }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setErrorMsg(json?.message || "Could not undo the last apply.");
        return;
      }
      setUndoStack((prev) => prev.slice(0, -1));
      await onReloadQuestions();
      setAppliedBanner("Reverted the last AI Copilot changes.");
      showCtToast("Reverted last AI Copilot changes.", "ok");
    } catch {
      setErrorMsg("Network error while undoing changes.");
    } finally {
      setUndoing(false);
    }
  }

  const chips = questions.length > 0 ? CHIPS_WITH_QUESTIONS : CHIPS_EMPTY;

  return (
    <div
      className="ct-cop-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="savedCopilotTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !running && !applying && !undoing) onClose();
      }}
    >
      <div className="ct-cop-modal">
        <div className="ct-cop-modal__head">
          <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
            <div className="es-modal__ico">
              <CtIco name="i-sparkle" className="ct-ico--sm" />
            </div>
            <div style={{ minWidth: 0 }}>
              <h3 id="savedCopilotTitle">AI Question Copilot</h3>
              <p>
                {sectionName || examName} · {questions.length} saved question{questions.length === 1 ? "" : "s"} · diagrams preserved automatically
              </p>
            </div>
          </div>
          <button
            type="button"
            className="es-modal__close"
            onClick={onClose}
            disabled={running || applying || undoing}
            aria-label="Close AI Copilot"
          >
            <CtIco name="i-x" className="ct-ico--sm" />
          </button>
        </div>

        <div className="ct-cop-modal__body">
          <div className="ct-cop-box">
            <div className="ct-cop-head">
              <span className="ct-cop-title">
                <CtIco name="i-command" className="ct-ico--xs" />
                <span>Prompt your question bank</span>
              </span>
              <span className="ct-cop-sub">Simple edits run instantly ($0) · Audits use free AI</span>
            </div>

            <div className="ct-cop-input-row">
              <input
                type="text"
                className="ct-cop-input"
                value={prompt}
                disabled={running || applying || undoing}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void runCopilot();
                  }
                }}
                placeholder={
                  questions.length > 0
                    ? 'e.g. "Check if all answers are correct", "Remove question 10", "Remove explanations", "Rewrite Q4"'
                    : 'e.g. "Generate 5 multiple-choice questions on Quadratic Equations with KaTeX math"'
                }
                autoFocus
              />
              <button
                type="button"
                className="ct-cop-run"
                disabled={running || applying || undoing || !prompt.trim()}
                onClick={() => void runCopilot()}
              >
                <CtIco name="i-sparkle" className="ct-ico--xs" />
                {running ? "Thinking..." : "Run"}
              </button>
            </div>

            <div className="ct-cop-chips">
              {chips.map((c) => (
                <button
                  key={c.label}
                  type="button"
                  className="ct-cop-chip"
                  disabled={running || applying || undoing}
                  onClick={() => void runCopilot(c.prompt)}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          {appliedBanner && (
            <div className="ct-cop-banner" role="status">
              <span style={{ fontWeight: 600, color: "var(--tc-ink, var(--ct-ink))" }}>{appliedBanner}</span>
              {undoStack.length > 0 && (
                <button
                  type="button"
                  className="ct-cop-mini-btn"
                  disabled={undoing || applying}
                  onClick={() => void handleUndoLastApply()}
                >
                  <CtIco name="i-undo" className="ct-ico--xs" />
                  {undoing ? "Undoing..." : "Undo Last Apply"}
                </button>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="ct-cop-banner ct-cop-banner--err" role="alert">
              <span>{errorMsg}</span>
              <button type="button" className="ct-cop-mini-btn" onClick={() => setErrorMsg("")}>
                Dismiss
              </button>
            </div>
          )}

          {response ? (
            <CopilotReviewBox
              response={response}
              normalizedQuestions={normalizedQuestions}
              selectedOps={selectedOps}
              applying={applying}
              onToggleOp={(pos) =>
                setSelectedOps((prev) => {
                  const next = new Set(prev);
                  if (next.has(pos)) next.delete(pos);
                  else next.add(pos);
                  return next;
                })
              }
              onSelectAll={() => setSelectedOps(new Set((response.ops || []).map((_, i) => i)))}
              onSelectNone={() => setSelectedOps(new Set())}
              onDismiss={() => setResponse(null)}
              onApply={() => void handleApplySelected()}
            />
          ) : (
            <div
              style={{
                padding: "12px 14px",
                borderRadius: 10,
                border: "1px dashed var(--tc-line-2, var(--ct-line-2))",
                fontSize: 12.5,
                color: "var(--tc-ink-3, var(--ct-ink-3))",
                lineHeight: 1.55,
              }}
            >
              Try natural instructions like <strong>&quot;Check if all answers are correct&quot;</strong>,{" "}
              <strong>&quot;Remove explanations and delete Q10&quot;</strong>,{" "}
              <strong>&quot;Format all math in KaTeX&quot;</strong>,{" "}
              <strong>&quot;Set Q3 answer to B&quot;</strong>, or{" "}
              <strong>&quot;Add 3 similar questions&quot;</strong>. Every change is shown in a diff preview with checkboxes before saving.
            </div>
          )}
        </div>

        <div className="ct-cop-modal__foot">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {undoStack.length > 0 && (
              <button
                type="button"
                className="ct-cop-mini-btn"
                disabled={undoing || applying || running}
                onClick={() => void handleUndoLastApply()}
              >
                <CtIco name="i-undo" className="ct-ico--xs" />
                {undoing ? "Undoing..." : `Undo Last Apply (${undoStack.length})`}
              </button>
            )}
          </div>
          <button
            type="button"
            className="es-btn es-btn--secondary"
            disabled={running || applying || undoing}
            onClick={onClose}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
