"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { CopilotEmblem } from "./CopilotEmblem";
import { useCopilot } from "./CopilotContext";
import { showCtToast } from "./OfflineShell";
import type { ParsedDocQuestion } from "@/lib/document-parser";
import type {
  AnswerLetter,
  CopilotOp,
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

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function countsSentence(c: { updated: number; removed: number; added: number }): string {
  const parts: string[] = [];
  if (c.updated) parts.push(`updated ${c.updated}`);
  if (c.removed) parts.push(`removed ${c.removed}`);
  if (c.added) parts.push(`added ${c.added}`);
  return parts.join(", ");
}

// ---------------------------------------------------------------------------
// 1. Staged Question Copilot Bar (Bridged to Unified GlobalCopilotDrawer)
// ---------------------------------------------------------------------------

interface StagedQuestionCopilotBarProps {
  questions: ParsedDocQuestion[];
  defaultSection: string;
  examName?: string;
  onApplyQuestions: (nextQuestions: ParsedDocQuestion[], verifications?: CopilotVerification[]) => void;
}

const STAGED_PROMPTS_WITH_QS = [
  { label: "Check answers", prompt: "Check if every answer key is correct" },
  { label: "Remove explanations", prompt: "Remove all explanations" },
  { label: "Polish wording", prompt: "Fix typos and tidy the wording and math" },
];

const STAGED_PROMPTS_EMPTY = [
  { label: "Draft 5 questions", prompt: "Draft 5 multiple-choice questions on linear equations" },
  { label: "Create math set", prompt: "Write 5 algebra questions with LaTeX formatting" },
];

export function StagedQuestionCopilotBar({
  questions,
  defaultSection,
  examName = "",
  onApplyQuestions,
}: StagedQuestionCopilotBarProps) {
  const bindingId = `staged-${useId()}`;
  const { registerPageBinding, clearPageBinding, openWithPrompt } = useCopilot();
  const [undoStack, setUndoStack] = useState<ParsedDocQuestion[][]>([]);

  const questionsRef = useRef(questions);
  const onApplyRef = useRef(onApplyQuestions);
  const undoRef = useRef(undoStack);
  questionsRef.current = questions;
  onApplyRef.current = onApplyQuestions;
  undoRef.current = undoStack;

  const sectionLabel = defaultSection || "Section A";

  useEffect(() => {
    registerPageBinding({
      id: bindingId,
      mode: "staged",
      examName,
      sectionName: sectionLabel,
      getStagedQuestions: () => questionsRef.current,
      applyStagedOps: (ops, selected, verifications) => {
        const cur = questionsRef.current;
        const snap = cur.map((q) => ({ ...q }));
        const { nextQuestions, counts } = applyCopilotOpsToStagedList(cur, ops, selected, sectionLabel);
        const nextStack = [...undoRef.current.slice(-9), snap];
        undoRef.current = nextStack;
        setUndoStack(nextStack);
        onApplyRef.current(nextQuestions, verifications || []);
        const sentence = countsSentence(counts);
        return {
          message: sentence ? `Done: ${sentence} in the preview.` : "Changes applied to the preview.",
          undoSnapshot: snap,
        };
      },
      undoStagedSnapshot: (snapshot) => {
        onApplyRef.current(snapshot, []);
        setUndoStack((prev) => prev.slice(0, -1));
        return "Undid the last Copilot change.";
      },
    });
  }, [bindingId, examName, sectionLabel, questions.length, registerPageBinding]);

  useEffect(() => {
    return () => clearPageBinding(bindingId);
  }, [bindingId, clearPageBinding]);

  const n = questions.length;
  const chips = n > 0 ? STAGED_PROMPTS_WITH_QS : STAGED_PROMPTS_EMPTY;

  return (
    <div className="ct-cop-launch">
      <div className="ct-cop-launch__row">
        <CopilotEmblem size="sm" state="idle" />
        <button
          type="button"
          className="ct-cop-launch__field"
          onClick={() => openWithPrompt()}
        >
          <span>
            {n > 0
              ? `Ask Copilot about these ${plural(n, "question", "questions")}...`
              : "Ask Copilot to write or check questions..."}
          </span>
          <svg
            className="ct-cop-ico ct-cop-ico--sm"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M5 12h14" />
            <polyline points="12 5 19 12 12 19" />
          </svg>
        </button>
      </div>
      <div className="ct-cop-launch__chips">
        {chips.map((c) => (
          <button
            key={c.label}
            type="button"
            className="ct-cop-pill"
            onClick={() => openWithPrompt(c.prompt)}
          >
            {c.label}
          </button>
        ))}
        {undoStack.length > 0 ? (
          <button
            type="button"
            className="ct-cop-pill"
            onClick={() => {
              const stack = undoRef.current;
              if (!stack.length) return;
              const prev = stack[stack.length - 1];
              const nextStack = stack.slice(0, -1);
              undoRef.current = nextStack;
              setUndoStack(nextStack);
              onApplyRef.current(prev, []);
              showCtToast("Undid the last Copilot change.", "ok");
            }}
          >
            Undo last change
          </button>
        ) : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Saved Section Copilot Bridge (Registers live section into Global Drawer)
// ---------------------------------------------------------------------------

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
  const bindingId = `saved-section-${examId}`;
  const copilot = useCopilot();
  const reloadRef = useRef(onReloadQuestions);
  const onCloseRef = useRef(onClose);
  const prevPropOpenRef = useRef(open);
  const prevCtxOpenRef = useRef(copilot.open);

  reloadRef.current = onReloadQuestions;
  onCloseRef.current = onClose;

  // Register live section context into GlobalCopilotDrawer so topbar button knows this section too
  useEffect(() => {
    copilot.registerPageBinding({
      id: bindingId,
      mode: "live",
      examId,
      sectionId,
      examName,
      sectionName: sectionName || examName || "Section A",
      onReloadQuestions: async () => {
        await reloadRef.current();
      },
    });
  }, [bindingId, examId, examName, sectionId, sectionName, questions.length, copilot.registerPageBinding]);

  useEffect(() => {
    return () => copilot.clearPageBinding(bindingId);
  }, [bindingId, copilot.clearPageBinding]);

  // Sync page-level "AI Copilot" button -> GlobalCopilotDrawer
  useEffect(() => {
    if (open && !prevPropOpenRef.current) {
      copilot.setOpen(true);
    } else if (!open && prevPropOpenRef.current && copilot.open) {
      copilot.setOpen(false);
    }
    prevPropOpenRef.current = open;
  }, [open, copilot.open, copilot.setOpen]);

  // Sync GlobalCopilotDrawer closing -> parent page state
  useEffect(() => {
    if (prevCtxOpenRef.current && !copilot.open && open) {
      onCloseRef.current();
    }
    prevCtxOpenRef.current = copilot.open;
  }, [copilot.open, open]);

  return null;
}

/** Alias kept for backwards compatibility. */
export const SavedSectionCopilotDrawer = SavedSectionCopilotModal;
