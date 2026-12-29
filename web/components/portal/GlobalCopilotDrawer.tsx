"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CopilotEmblem, CopilotHeroOrb } from "./CopilotEmblem";
import { useCopilot } from "./CopilotContext";
import { MathText } from "./MathText";
import { showCtToast } from "./OfflineShell";
import type { CopilotOp, CopilotResponsePayload, CopilotVerification } from "@/lib/ai-question-copilot";
import { parseTeacherDocumentInBrowser, type ParsedDocQuestion } from "@/lib/document-parser";

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

interface ToolTraceItem {
  tool: string;
  label?: string;
}

interface ActionItem {
  action_type: string;
  title: string;
  details?: string[];
  cautionary?: boolean;
  reversible?: boolean;
  params?: Record<string, unknown>;
  state: "pending" | "running" | "done" | "applied" | "undone" | "cancelled" | "readonly";
  resultMsg?: string;
  resultMeta?: Record<string, unknown> | null;
  errorMsg?: string;
  href?: string;
  undo_payload?: Record<string, unknown> | null;
}

interface PassageGroupData {
  group_name?: string;
  group_content?: string;
  instruction_text?: string;
  title?: string;
  passage?: string;
  content?: string;
  group_type?: string;
}

interface QuestionPatchData extends CopilotResponsePayload {
  target_mode?: "staged" | "live";
  target_exam_kind?: "exam" | "ce_exam";
  source_mode?: string;
  target_exam_id?: number | null;
  target_section_id?: number | null;
  exam_name?: string;
  section_name?: string;
  class_name?: string;
  default_target?: string;
  requested_new_name?: string;
  passage_group?: PassageGroupData | null;
  persisted_state?: string;
  persisted_message?: string;
}

interface PlanCardStep {
  action_type: string;
  title?: string;
  label?: string;
  summary?: string;
  details?: string[];
  params?: Record<string, unknown>;
}

interface PlanCardData {
  title: string;
  subtitle?: string;
  steps: PlanCardStep[];
  persisted_state?: string;
  persisted_message?: string;
}

interface FollowupItem {
  label: string;
  prompt: string;
}

type FollowupMode = "cards" | "yes_no" | "none";

interface WelcomeStarter {
  icon: string;
  label: string;
  prompt: string;
}

interface WelcomeData {
  greeting_lead: string;
  greeting_name: string;
  starters: WelcomeStarter[];
  source: string;
}

interface LiveUndoPayload {
  restore_rows: Array<Record<string, unknown>>;
  delete_ids: number[];
}

interface TargetChoice {
  examId: string;
  sectionId: string;
  newName: string;
  newClass: string;
  newDuration: string;
  newSubject: string;
  newPassMark?: string;
  userEdited?: boolean;
}

interface PendingAttachment {
  kind: "image" | "document" | "pdf";
  filename: string;
  size_bytes: number;
  extracted_text: string;
  images: string[];
  local_questions: Array<Record<string, unknown>>;
  needs_ai_rescue: boolean;
}

interface AttachmentMeta {
  kind: string;
  filename: string;
}

interface AccessibleExamSummary {
  id: number;
  name: string;
  class_name?: string;
  target_class?: string;
  subject_tag?: string;
  passing_score?: number;
  active: boolean;
  sections: Array<{ id: number; name: string }>;
}

interface ActorProfile {
  display_name: string;
  username: string;
  role: "admin" | "teacher";
  school_name: string;
  current_term: string;
  academic_session: string;
  assigned_classes: string[];
  available_classes?: string[];
  form_class: string;
  subjects: string[];
  exam_count: number;
  ce_exam_count?: number;
  active_exam_count: number;
  pending_approvals_count: number;
  accessible_exams: AccessibleExamSummary[];
  accessible_ce_exams?: AccessibleExamSummary[];
}

interface HistoryThreadItem {
  id: string;
  title: string;
  pinned: boolean;
  message_count?: number;
  preview?: string;
  created_at: string;
  updated_at: string;
}

interface InputCardField {
  name: string;
  label: string;
  type: "text" | "number" | "select";
  required?: boolean;
  placeholder?: string;
  value?: string | number;
  options?: Array<string | { value: string; label: string }>;
  min?: number;
  max?: number;
}

interface InputCardData {
  action_type: string;
  title: string;
  subtitle?: string;
  submit_label?: string;
  preset_params?: Record<string, unknown>;
  fields: InputCardField[];
  persisted_state?: string;
  persisted_message?: string;
}

interface VisualBlockData {
  type: "kpi_strip" | "bar_chart" | "readiness_ring" | "diagram_preview" | "web_sources";
  title?: string;
  query?: string;
  items?: Array<{
    label?: string;
    value?: string | number;
    title?: string;
    url?: string;
    domain?: string;
    snippet?: string;
  }>;
  unit?: string;
  rows?: Array<{ label: string; value: number; max?: number }>;
  score?: number;
  ready?: boolean;
  checks?: Array<{ ok: boolean; label: string }>;
  svg?: string;
  caption?: string;
}

interface PrintableQuestionItem {
  index?: number;
  question: string;
  option1?: string;
  option2?: string;
  option3?: string;
  option4?: string;
  answer_letter?: string;
  answer_text?: string;
  explanation?: string;
}

interface PrintableCardData {
  kind?: string;
  report_type?: string;
  school_name?: string;
  school_motto?: string;
  academic_session?: string;
  current_term?: string;
  generated_at?: string;
  title?: string;
  subtitle?: string;
  exam_id?: number;
  exam_name?: string;
  class_name?: string;
  subject?: string;
  duration?: number;
  passing_score?: number;
  total_questions?: number;
  include_answers_default?: boolean;
  kpis?: Array<{ label: string; value: string | number }>;
  columns?: string[];
  rows?: Array<string[] | { cells?: string[]; class_name?: string }>;
  notes?: string[];
  footer_note?: string;
  sections?: Array<{
    section_id?: number | null;
    section_name?: string;
    name?: string;
    questions?: PrintableQuestionItem[];
    items?: string[];
  }>;
  tiers?:
    | Array<{
        label: string;
        students: Array<string | { student_name?: string; name?: string; label?: string; score_pct?: number }>;
      }>
    | {
        needs_reteach?: Array<string | { student_name?: string; name?: string; label?: string; score_pct?: number }>;
        borderline?: Array<string | { student_name?: string; name?: string; label?: string; score_pct?: number }>;
        extension?: Array<string | { student_name?: string; name?: string; label?: string; score_pct?: number }>;
      };
  focus_items?: Array<{
    index?: number;
    question: string;
    accuracy_pct?: number;
    miss_rate_pct?: number;
    answer_letter?: string;
    answer_text?: string;
    correct_option?: string;
    correct_text?: string;
    dominant_wrong_option?: string;
    dominant_wrong_text?: string;
  }>;
  top_missed_items?: Array<{
    index?: number;
    question: string;
    accuracy_pct?: number;
    miss_rate_pct?: number;
    answer_letter?: string;
    answer_text?: string;
    correct_option?: string;
    correct_text?: string;
    dominant_wrong_option?: string;
    dominant_wrong_text?: string;
  }>;
  remediation_items?: Array<{
    index?: number;
    question: string;
    accuracy_pct?: number;
    miss_rate_pct?: number;
    answer_letter?: string;
    answer_text?: string;
    correct_option?: string;
    correct_text?: string;
    dominant_wrong_option?: string;
    dominant_wrong_text?: string;
  }>;
  worked_plan?: string[];
}

interface MemoryEventItem {
  type: "saved" | "deleted";
  memory_id?: string;
  category?: string;
  content: string;
  undone?: boolean;
}

interface UserMemoryItem {
  id: string;
  category: string;
  content: string;
  source?: string;
  active?: boolean;
}

interface SchoolPlaybookItem {
  id: string;
  category: string;
  content: string;
  active?: boolean;
}

interface SavedPromptItem {
  id: string;
  title: string;
  prompt: string;
}

interface CopilotTurn {
  id: number;
  messageId?: string | null;
  prompt: string;
  attachmentsMeta?: AttachmentMeta[];
  status: "thinking" | "ready" | "stopped" | "error";
  statusLabel?: string;
  steps?: string[];
  reply_markdown: string;
  visibleMd?: string;
  streaming?: boolean;
  closing_question?: string;
  tool_trace: ToolTraceItem[];
  question_patch?: QuestionPatchData | null;
  patchState?: "pending" | "applying" | "applied" | "undone" | "discarded" | "cancelled" | "readonly";
  patchHref?: string;
  selected?: boolean[];
  targetChoice?: TargetChoice | null;
  patchUndo?:
    | { mode: "live"; examId: number; payload: LiveUndoPayload }
    | { mode: "ce_live"; payload: Record<string, unknown> }
    | { mode: "insert"; actionType?: string; payload: Record<string, unknown> }
    | { mode: "staged"; snapshot: ParsedDocQuestion[] }
    | null;
  doneMsg?: string;
  actions: ActionItem[];
  input_card?: InputCardData | null;
  inputValues?: Record<string, string>;
  inputCardState?: "pending" | "running" | "done" | "applied" | "undone" | "cancelled" | "readonly";
  inputCardMsg?: string;
  inputCardError?: string;
  inputCardHref?: string;
  inputCardUndo?: Record<string, unknown> | null;
  plan_card?: PlanCardData | null;
  planState?: "pending" | "running" | "done" | "applied" | "undone" | "cancelled" | "readonly";
  planMsg?: string;
  planError?: string;
  planHref?: string;
  planUndo?: Record<string, unknown> | null;
  visual_blocks?: VisualBlockData[];
  printable_card?: PrintableCardData | null;
  memory_events?: MemoryEventItem[];
  post_followups?: FollowupItem[];
  followup_mode?: FollowupMode;
  followups: FollowupItem[];
  feedback?: "" | "up" | "down";
  feedbackReasons?: string[];
  feedbackComment?: string;
  fbFormOpen?: boolean;
  fbSubmitted?: boolean;
  fbSending?: boolean;
  historical?: boolean;
  error?: string;
}

/* -------------------------------------------------------------------------- */
/* Icons (exact monochrome stroke match with Offline Studio)                  */
/* -------------------------------------------------------------------------- */

const ICONS: Record<string, React.ReactNode> = {
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  send: (
    <>
      <path d="M12 19V5" />
      <path d="M5 12l7-7 7 7" />
    </>
  ),
  stop: <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none" />,
  close: (
    <>
      <path d="M18 6L6 18" />
      <path d="M6 6l12 12" />
    </>
  ),
  menu: (
    <>
      <line x1="4" y1="7" x2="20" y2="7" />
      <line x1="4" y1="12" x2="16" y2="12" />
      <line x1="4" y1="17" x2="20" y2="17" />
    </>
  ),
  newChat: (
    <>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </>
  ),
  expand: (
    <>
      <polyline points="15 3 21 3 21 9" />
      <polyline points="9 21 3 21 3 15" />
      <line x1="21" y1="3" x2="14" y2="10" />
      <line x1="3" y1="21" x2="10" y2="14" />
    </>
  ),
  compact: (
    <>
      <polyline points="4 14 10 14 10 20" />
      <polyline points="20 10 14 10 14 4" />
      <line x1="14" y1="10" x2="21" y2="3" />
      <line x1="3" y1="21" x2="10" y2="14" />
    </>
  ),
  check: <polyline points="20 6 9 17 4 12" />,
  undo: (
    <>
      <path d="M3 7v6h6" />
      <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
    </>
  ),
  shield: (
    <>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="M9 12l2 2 4-4" />
    </>
  ),
  chart: (
    <>
      <line x1="18" y1="20" x2="18" y2="10" />
      <line x1="12" y1="20" x2="12" y2="4" />
      <line x1="6" y1="20" x2="6" y2="14" />
    </>
  ),
  users: (
    <>
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
    </>
  ),
  edit: (
    <>
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
    </>
  ),
  alert: (
    <>
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </>
  ),
  arrowRight: (
    <>
      <line x1="5" y1="12" x2="19" y2="12" />
      <polyline points="12 5 19 12 12 19" />
    </>
  ),
  spark: <path d="M12 3l1.9 5.3L19 10.2l-5.1 1.9L12 17.4l-1.9-5.3L5 10.2l5.1-1.9L12 3z" />,
  photo: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="8.5" cy="10.5" r="1.5" />
      <path d="M21 15l-5-5L5 19" />
    </>
  ),
  file: (
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="8" y1="13" x2="16" y2="13" />
      <line x1="8" y1="17" x2="13" y2="17" />
    </>
  ),
  thumbUp: (
    <path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3" />
  ),
  thumbUpFill: (
    <path
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="1.2"
      d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"
    />
  ),
  thumbDown: (
    <path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3zm7-13h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17" />
  ),
  thumbDownFill: (
    <path
      fill="currentColor"
      stroke="currentColor"
      strokeWidth="1.2"
      d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3zm7-13h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17"
    />
  ),
  returnArrow: (
    <>
      <polyline points="15 10 20 15 15 20" />
      <path d="M4 4v7a4 4 0 0 0 4 4h12" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <polyline points="12 7 12 12 15 14" />
    </>
  ),
  bolt: <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />,
  layers: (
    <>
      <polygon points="12 2 2 7 12 12 22 7 12 2" />
      <polyline points="2 17 12 22 22 17" />
      <polyline points="2 12 12 17 22 12" />
    </>
  ),
  regen: (
    <>
      <polyline points="23 4 23 10 17 10" />
      <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
    </>
  ),
  copy: (
    <>
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </>
  ),
  download: (
    <>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </>
  ),
  volume: (
    <>
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
    </>
  ),
  pin: (
    <>
      <path d="M12 17v5" />
      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
    </>
  ),
  trash: (
    <>
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </>
  ),
  memory: (
    <>
      <path d="M12 2a7 7 0 0 0-7 7c0 2.7 1.5 5 3.7 6.2L9 19h6l.3-3.8C17.5 14 19 11.7 19 9a7 7 0 0 0-7-7z" />
      <line x1="9" y1="22" x2="15" y2="22" />
    </>
  ),
  print: (
    <>
      <polyline points="6 9 6 2 18 2 18 9" />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <rect x="6" y="14" width="12" height="8" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <line x1="3" y1="12" x2="21" y2="12" />
      <path d="M12 3a14.5 14.5 0 0 1 0 18 14.5 14.5 0 0 1 0-18z" />
    </>
  ),
  external: (
    <>
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      <polyline points="15 3 21 3 21 9" />
      <line x1="10" y1="14" x2="21" y2="3" />
    </>
  ),
};

const DISLIKE_REASONS: Array<{ id: string; label: string }> = [
  { id: "wrong_answer", label: "Wrong or inaccurate" },
  { id: "ignored_instructions", label: "Didn't follow instructions" },
  { id: "forgot_context", label: "Forgot earlier chat" },
  { id: "tool_action_issue", label: "Wrong exam or action" },
  { id: "incomplete", label: "Incomplete or cut off" },
  { id: "formatting_math", label: "Formatting / math issue" },
];

const LOCAL_TIME_GREETINGS: Record<string, string[]> = {
  early_bird: ["Early bird mode,", "Fresh morning start,", "Up before the bell,", "Good morning,"],
  morning: ["Good morning,", "Morning focus,", "Ready for today,", "What can I help with,"],
  afternoon: ["Good afternoon,", "Afternoon check-in,", "How can I help,", "Midday momentum,"],
  evening: ["Good evening,", "Evening prep,", "Wrapping up today,", "Planning ahead,"],
  late_night: ["Burning the midnight oil,", "Late-night prep,", "Quiet hours focus,", "Still at it,"],
};

function getLocalGreetingLead(rotIdx = 0): string {
  const h = new Date().getHours();
  const bucket =
    h >= 4 && h <= 7
      ? "early_bird"
      : h >= 8 && h <= 11
      ? "morning"
      : h >= 12 && h <= 16
      ? "afternoon"
      : h >= 17 && h <= 20
      ? "evening"
      : "late_night";
  const list = LOCAL_TIME_GREETINGS[bucket] || LOCAL_TIME_GREETINGS.morning;
  return list[Math.abs(Math.floor(rotIdx)) % list.length];
}

function greetingEndPunct(lead: string): string {
  return /^(what|how|ready|need|where|which|shall|want)\b/i.test(String(lead || "").trim()) ? "?" : "";
}

function normalizeTurnFollowups(rawFollowups: unknown, rawMode?: unknown): { mode: FollowupMode; items: FollowupItem[] } {
  const list = Array.isArray(rawFollowups) ? rawFollowups : [];
  const items: FollowupItem[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    let label = "";
    let prompt = "";
    if (item && typeof item === "object") {
      const o = item as Record<string, unknown>;
      label = String(o.label || o.text || o.prompt || "").trim();
      prompt = String(o.prompt || o.label || "").trim();
    } else {
      label = String(item || "").trim();
      prompt = label;
    }
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ label, prompt: prompt || label });
    if (items.length >= 2) break;
  }
  const mRaw = String(rawMode || "").trim().toLowerCase();
  let mode: FollowupMode =
    mRaw === "cards" || mRaw === "yes_no" || mRaw === "none" ? (mRaw as FollowupMode) : items.length ? "cards" : "none";
  if (!items.length) mode = "none";
  if (mode === "yes_no" && items.length > 1) {
    return { mode, items: items.slice(0, 1) };
  }
  return { mode, items };
}

function CopIcon({ name, sm }: { name: string; sm?: boolean }) {
  const body = ICONS[name] || ICONS.spark;
  return (
    <svg
      className={sm ? "ct-cop-ico ct-cop-ico--sm" : "ct-cop-ico"}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {body}
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Helpers: Personalization, History Grouping, Uploads, Export, Speech, MD    */
/* -------------------------------------------------------------------------- */

const HONORIFIC_RE = /^(dr|mr|mrs|ms|miss|prof|rev|engr|chief|pastor|alhaji|alhaja|mallam|sir|lady)\.?$/i;
const MAX_ONLINE_ATTACHMENTS_BYTES = 3_400_000;

function extractGreetingName(raw: string, fallback: string): string {
  const parts = String(raw || fallback || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length >= 2 && HONORIFIC_RE.test(parts[0])) {
    return `${parts[0]} ${parts[1]}`;
  }
  return parts[0] || fallback || "there";
}

function escapeHtml(raw: string): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeRelativeHref(raw: unknown): string | null {
  const s = String(raw || "").trim();
  if (!s || !/^\/(?![\/\\])[^\x00-\x1f\x7f]*$/.test(s)) return null;
  return s;
}

function safeExternalHttpUrl(raw: unknown): string | null {
  const s = String(raw || "").trim();
  if (!s || !/^https?:\/\/[^\s<>"'`\x00-\x1f\x7f]+$/i.test(s)) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.href;
  } catch {
    return null;
  }
}

function isClosingQDuplicate(replyMd: string, closingQ: string): boolean {
  const cq = String(closingQ || "").replace(/\s+/g, " ").trim().toLowerCase();
  if (!cq) return false;
  const md = String(replyMd || "").replace(/\s+/g, " ").trim().toLowerCase();
  if (!md) return false;
  return md.slice(-Math.max(cq.length + 40, 220)).includes(cq);
}

function prefersReducedMotion(): boolean {
  try {
    return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function hasSpeechSupport(): boolean {
  try {
    return typeof window !== "undefined" && typeof window.speechSynthesis !== "undefined" && typeof window.SpeechSynthesisUtterance !== "undefined";
  } catch {
    return false;
  }
}

function extractMarkdownTablesCsv(md: string): string {
  const lines = String(md || "")
    .replace(/\r\n/g, "\n")
    .split("\n");
  const csvRows: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      const parseRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => {
            const v = c.trim().replace(/\*\*/g, "");
            return `"${v.replace(/"/g, '""')}"`;
          })
          .join(",");
      csvRows.push(parseRow(lines[i]));
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        csvRows.push(parseRow(lines[i]));
        i++;
      }
      break;
    }
  }
  return csvRows.join("\n");
}

function stripMarkdownForSpeech(md: string): string {
  return String(md || "")
    .replace(/```[\s\S]*?```/g, " code block ")
    .replace(/\$\$?([^$]+)\$\$?/g, " $1 ")
    .replace(/[#>*_`~|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function downloadBlob(filename: string, content: string, mime = "text/plain;charset=utf-8"): void {
  try {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    // ignore
  }
}

async function copyTextToClipboard(text: string): Promise<void> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
  } catch {
    // ignore
  }
}

/**
 * Re-encodes any browser-loaded raster image onto a clean white canvas so EXIF
 * metadata is stripped and magic bytes are strictly PNG/JPEG before upload.
 */
async function reencodeImageFileToDataUrl(file: File, maxDim = 1400, quality = 0.84): Promise<string> {
  const lower = (file.name || "").toLowerCase();
  if (lower.endsWith(".svg") || file.type === "image/svg+xml") {
    throw new Error("SVG files are not supported. Upload a PNG, JPG, or WEBP photo.");
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        URL.revokeObjectURL(url);
        let w = img.naturalWidth || 1;
        let h = img.naturalHeight || 1;
        if (Math.max(w, h) > maxDim) {
          const scale = maxDim / Math.max(w, h);
          w = Math.max(1, Math.round(w * scale));
          h = Math.max(1, Math.round(h * scale));
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas image processing unavailable."));
          return;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", quality));
      } catch {
        reject(new Error("Could not process image file."));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Invalid or unreadable image file. Upload PNG, JPG, or WEBP."));
    };
    img.src = url;
  });
}

async function parseFileForCopilotOnline(file: File): Promise<PendingAttachment> {
  const name = file.name || "upload";
  const lower = name.toLowerCase();
  if (file.size > 10 * 1024 * 1024) {
    throw new Error(`"${name}" is over 10 MB. Please upload a smaller file.`);
  }
  if (lower.endsWith(".svg") || file.type === "image/svg+xml") {
    throw new Error("SVG files are blocked for security. Upload a PNG, JPG, or WEBP photo.");
  }

  const isImg = /\.(png|jpe?g|webp)$/i.test(lower) || (file.type.startsWith("image/") && !file.type.includes("svg"));
  if (isImg) {
    const dataUrl = await reencodeImageFileToDataUrl(file, 1400, 0.84);
    return {
      kind: "image",
      filename: name,
      size_bytes: file.size || dataUrl.length,
      extracted_text: "",
      images: [dataUrl],
      local_questions: [],
      needs_ai_rescue: true,
    };
  }

  const allowedExt = /\.(pdf|docx|xlsx|csv|txt|json)$/i.test(lower);
  if (!allowedExt) {
    throw new Error(`Unsupported file "${name}". Use PNG, JPG, WEBP, PDF, DOCX, XLSX, CSV, JSON, or TXT.`);
  }
  if (lower.endsWith(".json")) {
    const jsonText = await file.text();
    return {
      kind: "document",
      filename: name,
      size_bytes: file.size || jsonText.length,
      extracted_text: jsonText.slice(0, 24000),
      images: [],
      local_questions: [],
      needs_ai_rescue: false,
    };
  }

  const parsed = await parseTeacherDocumentInBrowser(file, { skipAiRescue: true });
  const kind: "pdf" | "document" = lower.endsWith(".pdf") ? "pdf" : "document";
  return {
    kind,
    filename: name,
    size_bytes: file.size || parsed.rawText.length,
    extracted_text: (parsed.rawText || "").slice(0, 24000),
    images: (parsed.imagesForAi || []).slice(0, 5),
    local_questions: (parsed.questions || []).slice(0, 100).map((q) => ({
      section: q.section || "Section A",
      question: q.question,
      option1: q.option1,
      option2: q.option2,
      option3: q.option3 || "",
      option4: q.option4 || "",
      answer: q.answer || "A",
      explanation: q.explanation || "",
      mandatory: Boolean(q.mandatory),
    })),
    needs_ai_rescue: Boolean(parsed.needsAiRescue),
  };
}

function groupThreadsByDate(threads: HistoryThreadItem[]): Array<{ label: string; items: HistoryThreadItem[] }> {
  const pinned: HistoryThreadItem[] = [];
  const today: HistoryThreadItem[] = [];
  const week: HistoryThreadItem[] = [];
  const older: HistoryThreadItem[] = [];
  const nowMs = Date.now();
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();
  const weekMs = nowMs - 7 * 86400 * 1000;

  for (const th of threads || []) {
    if (th.pinned) {
      pinned.push(th);
      continue;
    }
    const ts = Date.parse(th.updated_at || th.created_at || "");
    if (!Number.isNaN(ts) && ts >= todayMs) today.push(th);
    else if (!Number.isNaN(ts) && ts >= weekMs) week.push(th);
    else older.push(th);
  }
  const groups: Array<{ label: string; items: HistoryThreadItem[] }> = [];
  if (pinned.length) groups.push({ label: "Pinned", items: pinned });
  if (today.length) groups.push({ label: "Today", items: today });
  if (week.length) groups.push({ label: "Previous 7 days", items: week });
  if (older.length) groups.push({ label: "Older", items: older });
  return groups;
}

function isUploadAddPatch(qp?: QuestionPatchData | null): boolean {
  if (!qp || !Array.isArray(qp.ops) || !qp.ops.length) return false;
  if (qp.target_mode === "staged") return false;
  return (
    qp.source_mode === "upload" ||
    qp.source_mode === "generated" ||
    qp.ops.every((op) => op.op === "add")
  );
}

function isCeExamPatch(qp?: QuestionPatchData | null, profile?: ActorProfile | null, fallbackRole?: string): boolean {
  if (qp?.target_exam_kind === "ce_exam") return true;
  const r = profile?.role || fallbackRole || "";
  return r === "admin";
}

function getTargetExamOptionsForPatch(
  qp: QuestionPatchData | null | undefined,
  profile: ActorProfile | null,
  fallbackRole?: string
): AccessibleExamSummary[] {
  const isCe = isCeExamPatch(qp, profile, fallbackRole);
  const rawList = isCe ? profile?.accessible_ce_exams || [] : profile?.accessible_exams || [];
  const exams: AccessibleExamSummary[] = [...rawList];
  if (qp && qp.target_exam_id) {
    const hasTgt = exams.some((e) => String(e.id) === String(qp.target_exam_id));
    if (!hasTgt) {
      exams.unshift({
        id: Number(qp.target_exam_id),
        name: qp.exam_name || (isCe ? `Common Entrance #${qp.target_exam_id}` : `Exam #${qp.target_exam_id}`),
        class_name: qp.class_name || "",
        target_class: qp.class_name || "",
        subject_tag: "",
        active: true,
        sections: qp.target_section_id
          ? [{ id: Number(qp.target_section_id), name: qp.section_name || "Section A" }]
          : [{ id: 0, name: qp.section_name || "Section A" }],
      });
    }
  }
  return exams;
}

function buildDefaultTargetChoice(
  qp: QuestionPatchData | null | undefined,
  profile: ActorProfile | null,
  fallbackRole?: string
): TargetChoice {
  const isCe = isCeExamPatch(qp, profile, fallbackRole);
  const exams = getTargetExamOptionsForPatch(qp, profile, fallbackRole);
  const defaultClass = isCe
    ? profile?.available_classes?.[0] || profile?.assigned_classes?.[0] || "JSS 1"
    : profile?.assigned_classes?.[0] || "SS 1";
  const defaultSubj = profile?.subjects?.[0] || "General";
  const defaultDur = isCe ? "60" : "45";
  if (qp?.default_target === "__new__") {
    return {
      examId: "__new__",
      sectionId: "",
      newName: String(qp.requested_new_name || "").trim(),
      newClass: defaultClass,
      newDuration: defaultDur,
      newSubject: defaultSubj,
      newPassMark: "50",
      userEdited: false,
    };
  }
  const defaultExamId = qp?.target_exam_id ? String(qp.target_exam_id) : exams[0] ? String(exams[0].id) : "__new__";
  const foundEx = exams.find((e) => String(e.id) === defaultExamId);
  const defaultSecId = qp?.target_section_id
    ? String(qp.target_section_id)
    : foundEx?.sections?.[0] && foundEx.sections[0].id
    ? String(foundEx.sections[0].id)
    : "";
  return {
    examId: foundEx ? String(foundEx.id) : qp?.target_exam_id ? String(qp.target_exam_id) : "__new__",
    sectionId: defaultSecId,
    newName: String(qp?.requested_new_name || "").trim(),
    newClass: defaultClass,
    newDuration: defaultDur,
    newSubject: defaultSubj,
    newPassMark: "50",
    userEdited: false,
  };
}

function normalizePortalPath(pathname: string): string {
  return (pathname || "/").replace(/^\/p-host(?=\/|$)/, "") || "/";
}

function inferRouteContext(pathname: string) {
  const path = normalizePortalPath(pathname);
  const ctx: {
    platform: "online";
    route: string;
    page_type: string;
    exam_id: number | null;
    section_id: number | null;
    student_id: number | null;
    class_name: string;
  } = {
    platform: "online",
    route: path,
    page_type: "general",
    exam_id: null,
    section_id: null,
    student_id: null,
    class_name: "",
  };

  const mExQ = path.match(/\/(?:teacher|admin)\/exam(?:s)?\/(\d+)\/questions/);
  if (mExQ) {
    ctx.page_type = "exam_questions";
    ctx.exam_id = Number(mExQ[1]);
  }
  const mExAn = path.match(/\/(?:teacher|admin)\/exam(?:s)?\/(\d+)\/analytics/);
  if (mExAn) {
    ctx.page_type = "exam_analytics";
    ctx.exam_id = Number(mExAn[1]);
  }
  const mExRes = path.match(/\/(?:teacher|admin)\/exam(?:s)?\/(\d+)\/results/);
  if (mExRes) {
    ctx.page_type = "exam_results";
    ctx.exam_id = Number(mExRes[1]);
  }
  const mExSet = path.match(/\/(?:teacher|admin)\/exam(?:s)?\/(\d+)\/(?:settings|edit)/);
  if (mExSet) {
    ctx.page_type = "exam_settings";
    ctx.exam_id = Number(mExSet[1]);
  }
  const mEx = path.match(/\/(?:teacher|admin)\/exam(?:s)?\/(\d+)/);
  if (mEx && !ctx.exam_id) {
    ctx.exam_id = Number(mEx[1]);
    if (ctx.page_type === "general") ctx.page_type = path.includes("preview") ? "exam_preview" : "exam_settings";
  }
  const mStu = path.match(/\/(?:teacher|admin)\/student(?:s)?\/(\d+)/);
  if (mStu) {
    ctx.page_type = "student_profile";
    ctx.student_id = Number(mStu[1]);
  }

  const low = path.toLowerCase();
  if (ctx.page_type === "general") {
    if (low.includes("common-entrance") || low.includes("common_entrance")) ctx.page_type = "common_entrance";
    else if (low.includes("pending-students") || low.includes("pending_students")) ctx.page_type = "approvals";
    else if (low.includes("technical-support") || low.includes("live-support") || low.includes("support")) ctx.page_type = "live_support";
    else if (low.includes("import-exam") || low.includes("import_exam")) ctx.page_type = "import_exam";
    else if (low.includes("create-exam") || low.includes("add-exam")) ctx.page_type = "create_exam";
    else if (low.includes("exams-management") || low.includes("exam-control")) ctx.page_type = "exam_control";
    else if (low.includes("class-analytics") || low.includes("class_analytics")) ctx.page_type = "class_analytics";
    else if (low.includes("school-analytics") || low.includes("school_analytics")) ctx.page_type = "school_analytics";
    else if (low.includes("school-settings") || low.includes("settings")) ctx.page_type = "school_settings";
    else if (low.includes("warning-logs") || low.includes("audit-logs") || low.includes("logs")) ctx.page_type = "logs";
    else if (low.includes("teachers")) ctx.page_type = "teachers";
    else if (low.includes("students") || low.includes("progression") || low.includes("promot")) ctx.page_type = "students";
    else if (low.includes("analytics")) ctx.page_type = "exam_analytics";
    else if (low.includes("results")) ctx.page_type = "results";
    else if (low === "/admin" || low === "/admin/" || low === "/teacher" || low === "/teacher/" || low.includes("dashboard")) {
      ctx.page_type = "dashboard";
    }
  }

  return ctx;
}

interface SlashCommandItem {
  cmd: string;
  title: string;
  desc: string;
  mode: "send" | "fill";
  prompt?: string;
  template?: string;
  roles: Array<"admin" | "teacher">;
  ico: keyof typeof ICONS;
}

const MAX_ATTACHMENTS = 5;
const ANSWER_LETTERS = ["A", "B", "C", "D"] as const;

function resolveAnswerLetter(
  rawAns: unknown,
  o1?: unknown,
  o2?: unknown,
  o3?: unknown,
  o4?: unknown
): "A" | "B" | "C" | "D" {
  const s = String(rawAns || "").trim();
  const up = s.toUpperCase();
  if (up === "A" || up === "B" || up === "C" || up === "D") return up;
  const m = up.match(/^(?:OPTION\s*)?([ABCD])(?:[\).:\s]|$)/);
  if (m) return m[1] as "A" | "B" | "C" | "D";
  const opts = [o1, o2, o3, o4].map((x) => String(x || "").trim().toLowerCase());
  const low = s.toLowerCase();
  const idx = low ? opts.indexOf(low) : -1;
  if (idx >= 0 && idx < 4) return ANSWER_LETTERS[idx];
  return "A";
}

function markdownToPlainText(md: string): string {
  let s = String(md || "").replace(/\r\n/g, "\n");
  s = s.replace(/```[\w-]*\n([\s\S]*?)```/g, "$1");
  s = s.replace(/^\s*[-*_]{3,}\s*$/gm, "");
  s = s.replace(/^\s*#{1,6}\s+/gm, "");
  s = s.replace(/^\s*>\s?/gm, "");
  s = s.replace(/^\s*[-*+]\s+/gm, "");
  s = s.replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1");
  s = s.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  s = s.replace(/\*\*([^*]+)\*\*/g, "$1");
  s = s.replace(/__([^_]+)__/g, "$1");
  s = s.replace(/`([^`]+)`/g, "$1");
  s = s.replace(/\*([^*\n]+)\*/g, "$1");
  s = s.replace(/_([^_\n]+)_/g, "$1");
  s = s.replace(/[ \t]{2,}/g, " ");
  s = s.replace(/\n{3,}/g, "\n\n");
  return s.trim();
}

const SAFE_SVG_TAGS = new Set([
  "svg",
  "g",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "path",
  "text",
  "tspan",
  "title",
]);

const SAFE_SVG_ATTRS = new Set([
  "xmlns",
  "viewbox",
  "width",
  "height",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "d",
  "points",
  "fill",
  "stroke",
  "stroke-width",
  "stroke-dasharray",
  "stroke-linecap",
  "stroke-linejoin",
  "opacity",
  "fill-opacity",
  "stroke-opacity",
  "font-family",
  "font-size",
  "font-weight",
  "text-anchor",
  "dominant-baseline",
  "dx",
  "dy",
  "transform",
  "role",
  "aria-label",
  "class",
]);

function sanitizeDiagramSvg(svgStr: string): string {
  const s = String(svgStr || "").trim();
  if (!s || !/^<svg\b/i.test(s) || typeof window === "undefined" || typeof window.DOMParser === "undefined") {
    return "";
  }
  try {
    const parser = new window.DOMParser();
    const doc = parser.parseFromString(s, "image/svg+xml");
    if (!doc || doc.getElementsByTagName("parsererror").length > 0) return "";
    const root = doc.documentElement;
    if (!root || String(root.localName || root.tagName || "").toLowerCase() !== "svg") return "";

    const stripUnsafeAttrs = (el: Element) => {
      const attrs = Array.from(el.attributes || []);
      for (const attr of attrs) {
        const aname = String(attr.name || "").toLowerCase();
        const aval = String(attr.value || "");
        if (!SAFE_SVG_ATTRS.has(aname) || /(?:javascript|vbscript|data):/i.test(aval) || /expression\s*\(/i.test(aval)) {
          el.removeAttribute(attr.name);
        }
      }
    };

    const cleanNode = (node: Node) => {
      const children = Array.from(node.childNodes || []);
      for (const ch of children) {
        if (ch.nodeType === 1) {
          const el = ch as Element;
          const tag = String(el.localName || el.tagName || "").toLowerCase();
          if (!SAFE_SVG_TAGS.has(tag)) {
            node.removeChild(ch);
            continue;
          }
          stripUnsafeAttrs(el);
          cleanNode(el);
        } else if (ch.nodeType !== 3) {
          node.removeChild(ch);
        }
      }
    };

    stripUnsafeAttrs(root);
    if (!root.getAttribute("xmlns")) root.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    cleanNode(root);
    return new window.XMLSerializer().serializeToString(root);
  } catch {
    return "";
  }
}

function rasterizeSvgToPngDataUri(svgStr: string): Promise<string> {
  const safeSvg = sanitizeDiagramSvg(svgStr);
  if (!safeSvg || typeof document === "undefined" || typeof window === "undefined") {
    return Promise.resolve("");
  }
  return new Promise((resolve) => {
    try {
      const img = new window.Image();
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = 720;
          canvas.height = 440;
          const ctx2d = canvas.getContext("2d");
          if (!ctx2d) {
            resolve("");
            return;
          }
          ctx2d.fillStyle = "#ffffff";
          ctx2d.fillRect(0, 0, 720, 440);
          ctx2d.drawImage(img, 0, 0, 720, 440);
          resolve(canvas.toDataURL("image/png"));
        } catch {
          resolve("");
        }
      };
      img.onerror = () => resolve("");
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(safeSvg);
    } catch {
      resolve("");
    }
  });
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  { cmd: "/web", title: "Search the web", desc: "Search live internet sources, curricula, and policy references", mode: "fill", template: "Search the web for ", roles: ["admin", "teacher"], ico: "globe" },
  { cmd: "/brief", title: "Daily briefing", desc: "Active exams, live attempts, alerts, and priorities", mode: "send", prompt: "Give me a daily briefing", roles: ["admin", "teacher"], ico: "spark" },
  { cmd: "/audit-school", title: "360 school operations audit", desc: "Whole-school readiness score, coverage gaps, and pending queues", mode: "send", prompt: "Run a full 360 school operations audit", roles: ["admin"], ico: "shield" },
  { cmd: "/principal", title: "Principal board report", desc: "Export printable Principal & Board Executive Operations Report", mode: "send", prompt: "Export the printable Principal Executive Board Report", roles: ["admin"], ico: "spark" },
  { cmd: "/ce", title: "Create Common Entrance", desc: "Create a new Common Entrance admissions exam", mode: "fill", template: "Create a Common Entrance exam for ", roles: ["admin"], ico: "layers" },
  { cmd: "/ce-questions", title: "Generate Entrance questions", desc: "Draft Common Entrance multiple-choice questions", mode: "fill", template: "Generate 10 Common Entrance multiple-choice questions on ", roles: ["admin"], ico: "edit" },
  { cmd: "/cutoff", title: "Admissions cutoff simulator", desc: "Simulate Common Entrance pass rates and merit cutoffs", mode: "fill", template: "Simulate Common Entrance admissions cutoff at 60% for ", roles: ["admin"], ico: "chart" },
  { cmd: "/new-term", title: "New term rollover plan", desc: "Stage a safe end-of-term rollover plan with Undo support", mode: "fill", template: "Prepare a new term rollover plan for ", roles: ["admin"], ico: "arrowRight" },
  { cmd: "/coverage", title: "Curriculum & teacher matrix", desc: "Audit class form teachers, subjects covered, and exam gaps", mode: "send", prompt: "Show the school curriculum and teacher coverage matrix", roles: ["admin"], ico: "layers" },
  { cmd: "/broadsheet", title: "Class master broadsheet", desc: "Export printable A4 Class Master Broadsheet for any class", mode: "fill", template: "Export the printable Class Master Broadsheet for ", roles: ["admin"], ico: "chart" },
  { cmd: "/approvals", title: "Pending student approvals", desc: "Review students waiting for registration approval", mode: "send", prompt: "Show all pending student approvals", roles: ["admin"], ico: "users" },
  { cmd: "/teachers", title: "Teacher workload & staffing", desc: "Inspect teacher assignments, form classes, and exam counts", mode: "send", prompt: "Show teacher workload and class assignments", roles: ["admin"], ico: "users" },
  { cmd: "/students", title: "Bulk student onboarding", desc: "Register or manage students across classes", mode: "fill", template: "Bulk register students into ", roles: ["admin"], ico: "users" },
  { cmd: "/classes", title: "Academic class presets", desc: "Manage school classes or apply JSS/SS/Primary presets", mode: "fill", template: "Apply academic class preset ", roles: ["admin"], ico: "layers" },
  { cmd: "/admins", title: "Co-administrator accounts", desc: "View or manage school administrator accounts", mode: "send", prompt: "List all school administrator accounts", roles: ["admin"], ico: "shield" },
  { cmd: "/usage-insights", title: "Feature usage insights", desc: "Automatic report on adoption score, most used, and unused features", mode: "send", prompt: "Show our automatic school feature usage insights for the last 30 days", roles: ["admin"], ico: "chart" },
  { cmd: "/subjects", title: "Subject catalog registry", desc: "Inspect, add, rename, merge, or seed official school subjects", mode: "send", prompt: "List all registered school subjects in our catalog", roles: ["admin"], ico: "layers" },
  { cmd: "/ce-staff", title: "Common Entrance staff delegation", desc: "Grant or revoke tiered Common Entrance access for teachers", mode: "send", prompt: "List all teachers with delegated Common Entrance permissions", roles: ["admin"], ico: "users" },
  { cmd: "/handover", title: "Exam handover & co-teachers", desc: "Transfer exam ownership or assign co-teachers and editors", mode: "fill", template: "Transfer exams or manage co-teachers for ", roles: ["admin"], ico: "arrowRight" },
  { cmd: "/settings", title: "School & portal settings", desc: "Inspect or update school calendar, anti-cheating, and portal config", mode: "send", prompt: "Show current school and online portal settings", roles: ["admin"], ico: "shield" },
  { cmd: "/logs", title: "Security & audit logs", desc: "Review live proctoring warnings and administrative audit trail", mode: "send", prompt: "Show recent security warnings and audit logs", roles: ["admin"], ico: "alert" },
  { cmd: "/blueprint", title: "Exam blueprint builder", desc: "Generate a Bloom's-balanced multi-section MCQ exam", mode: "fill", template: "Build an exam blueprint with Bloom's balance for ", roles: ["teacher"], ico: "layers" },
  { cmd: "/forms", title: "Generate Form B", desc: "Create an isomorphic parallel version of an exam", mode: "fill", template: "Generate an isomorphic Form B version of ", roles: ["teacher"], ico: "layers" },
  { cmd: "/remediate", title: "Class remediation plan", desc: "Build tiered student groups and a printable reteach sheet", mode: "fill", template: "Build a tiered remediation plan and reteach sheet for ", roles: ["teacher"], ico: "chart" },
  { cmd: "/brief-parent", title: "Parent progress summary", desc: "Draft a clear, constructive update for a student's parents", mode: "fill", template: "Draft a parent progress summary for ", roles: ["teacher"], ico: "users" },
  { cmd: "/remarks", title: "Report card remarks", desc: "Draft concise report card remarks for a student or class", mode: "fill", template: "Draft report card remarks for ", roles: ["teacher"], ico: "edit" },
  { cmd: "/generate", title: "Generate MCQ questions", desc: "Draft exam-ready multiple-choice questions on any topic", mode: "fill", template: "Generate 5 multiple-choice questions on ", roles: ["teacher"], ico: "edit" },
  { cmd: "/doctor", title: "Item & distractor doctor", desc: "Analyze item accuracy, discrimination, and dead distractors", mode: "fill", template: "Run the item and distractor doctor on ", roles: ["admin", "teacher"], ico: "shield" },
  { cmd: "/forensics", title: "Exam integrity forensics", desc: "Detect rapid guessing, collusion pairs, and answer anomalies", mode: "fill", template: "Run exam integrity forensics on ", roles: ["admin", "teacher"], ico: "shield" },
  { cmd: "/readiness", title: "Exam readiness check", desc: "Audit question quality, answer keys, duplicates, and pacing", mode: "fill", template: "Run a readiness check on ", roles: ["admin", "teacher"], ico: "shield" },
  { cmd: "/at-risk", title: "At-risk students", desc: "Find struggling students below the pass threshold", mode: "send", prompt: "Which students are currently at risk and need extra help?", roles: ["admin", "teacher"], ico: "users" },
  { cmd: "/invigilate", title: "Live invigilation", desc: "Check live exam sessions, resume requests, and warnings", mode: "send", prompt: "How many students are taking exams right now and are there any resume requests or warnings?", roles: ["admin", "teacher"], ico: "alert" },
  { cmd: "/compare", title: "Compare classes", desc: "Side-by-side class performance and average scores", mode: "send", prompt: "Compare performance across classes", roles: ["admin", "teacher"], ico: "chart" },
  { cmd: "/promote", title: "Promote class students", desc: "Stage a student or Form Class promotion with Undo support", mode: "fill", template: "Promote students in ", roles: ["admin", "teacher"], ico: "arrowRight" },
];

function getSlashCommandsForRole(role: "admin" | "teacher", queryText: string): SlashCommandItem[] {
  const q = String(queryText || "").trim().toLowerCase();
  return SLASH_COMMANDS.filter((item) => {
    if (!item.roles.includes(role)) return false;
    if (!q || q === "/") return true;
    const needle = q.startsWith("/") ? q : `/${q}`;
    return item.cmd.startsWith(needle) || item.title.toLowerCase().includes(q.replace(/^\//, ""));
  });
}

interface SmartWorkflowItem {
  ico: keyof typeof ICONS;
  label: string;
  mode: "send" | "fill";
  value: string;
}

function getSmartWorkflowsForRole(role: "admin" | "teacher"): SmartWorkflowItem[] {
  if (role === "admin") {
    return [
      { ico: "globe", label: "Search the web", mode: "fill", value: "Search the web for " },
      { ico: "shield", label: "360 School Operations Audit", mode: "send", value: "Run a full 360 school operations audit" },
      { ico: "chart", label: "Feature Usage Insights", mode: "send", value: "Show our automatic school feature usage insights for the last 30 days" },
      { ico: "layers", label: "School Subject Catalog", mode: "send", value: "List all registered school subjects in our catalog" },
      { ico: "users", label: "CE Staff Permissions", mode: "send", value: "List all teachers with delegated Common Entrance permissions" },
      { ico: "arrowRight", label: "Exam Handover & Co-Teachers", mode: "fill", value: "Transfer exams or manage co-teachers for " },
      { ico: "spark", label: "Principal Board Report (PDF)", mode: "send", value: "Export the printable Principal Executive Board Report" },
      { ico: "layers", label: "Create Common Entrance exam", mode: "fill", value: "Create a Common Entrance exam for " },
      { ico: "edit", label: "Generate Entrance questions", mode: "fill", value: "Generate 10 Common Entrance multiple-choice questions on " },
      { ico: "chart", label: "Admissions Cutoff Simulator", mode: "fill", value: "Simulate Common Entrance admissions cutoff at 60% for " },
      { ico: "chart", label: "Class Master Broadsheet (PDF)", mode: "fill", value: "Export the printable Class Master Broadsheet for " },
      { ico: "users", label: "Pending student approvals", mode: "send", value: "Show all pending student approvals" },
      { ico: "shield", label: "Exam integrity forensics", mode: "fill", value: "Run exam integrity forensics on " },
    ];
  }
  return [
    { ico: "globe", label: "Search the web", mode: "fill", value: "Search the web for " },
    { ico: "spark", label: "Daily briefing", mode: "send", value: "Give me a daily briefing" },
    { ico: "layers", label: "Exam blueprint builder", mode: "fill", value: "Build an exam blueprint with Bloom's balance for " },
    { ico: "shield", label: "Exam integrity forensics", mode: "fill", value: "Run exam integrity forensics on " },
    { ico: "chart", label: "Class remediation & reteach sheet", mode: "fill", value: "Build a tiered remediation plan and reteach sheet for " },
    { ico: "edit", label: "Draft report card remarks", mode: "fill", value: "Draft report card remarks for " },
    { ico: "users", label: "Find at-risk students", mode: "send", value: "Which students are currently at risk and need extra help?" },
  ];
}

function expandSlashPrompt(rawText: string): string {
  const t = String(rawText || "").trim();
  if (!t.startsWith("/")) return t;
  const parts = t.split(/\s+/);
  const head = parts[0].toLowerCase();
  const rest = parts.slice(1).join(" ").trim();
  const found = SLASH_COMMANDS.find((item) => item.cmd === head);
  if (!found) return t;
  if (found.mode === "send") {
    return rest ? `${found.prompt || t} (${rest})` : found.prompt || t;
  }
  return rest ? `${found.template || ""}${rest}` : (found.template || t).trim();
}

interface StarterItem {
  ico: keyof typeof ICONS;
  label: string;
  prompt: string;
}

function getContextStarters(
  role: "admin" | "teacher",
  pageType: string,
  hasQuestions: boolean,
  profile: ActorProfile | null
): StarterItem[] {
  if (role === "admin") {
    const pendTxt =
      profile && profile.pending_approvals_count > 0
        ? `Review ${profile.pending_approvals_count} pending student ${profile.pending_approvals_count === 1 ? "approval" : "approvals"}`
        : "Show pending student approvals";
    if (pageType === "common_entrance") {
      return [
        { ico: "layers", label: "Create a new Common Entrance exam", prompt: "Create a Common Entrance exam for JSS 1 Admissions" },
        { ico: "edit", label: "Generate 10 Entrance MCQ questions", prompt: "Generate 10 Common Entrance multiple-choice questions on Quantitative Reasoning" },
        { ico: "chart", label: "Simulate admissions cutoff at 60%", prompt: "Simulate Common Entrance admissions cutoff at 60%" },
        { ico: "spark", label: "Export Common Entrance Merit List", prompt: "Export the printable Common Entrance Merit List" },
      ];
    }
    if (
      pageType === "results" ||
      pageType === "exam_results" ||
      pageType === "exam_analytics" ||
      pageType === "school_analytics" ||
      pageType === "class_analytics"
    ) {
      return [
        { ico: "shield", label: "Run exam integrity forensics", prompt: "Run exam integrity forensics on recent exams" },
        { ico: "chart", label: "Compare performance across all classes", prompt: "Compare performance across all classes" },
        { ico: "spark", label: "Export Class Master Broadsheet", prompt: "Export the printable Class Master Broadsheet" },
        { ico: "users", label: "Find at-risk students across the school", prompt: "Which students are currently at risk across the school?" },
      ];
    }
    if (pageType === "exam_control" || pageType === "exam_settings" || pageType === "exam_preview") {
      return [
        { ico: "shield", label: "Audit readiness across school exams", prompt: "Run a full 360 school operations audit" },
        { ico: "alert", label: "Check live invigilation & warnings", prompt: "How many students are taking exams right now and are there any resume requests or warnings?" },
        { ico: "layers", label: "Show curriculum & teacher coverage matrix", prompt: "Show the school curriculum and teacher coverage matrix" },
        { ico: "layers", label: "Open Common Entrance admissions studio", prompt: "List all Common Entrance exams and candidate counts" },
      ];
    }
    return [
      { ico: "shield", label: "Run a 360 school operations audit", prompt: "Run a full 360 school operations audit" },
      { ico: "users", label: pendTxt, prompt: pendTxt },
      { ico: "layers", label: "Manage Common Entrance admissions", prompt: "List all Common Entrance exams and candidate counts" },
      { ico: "spark", label: "Export Principal Executive Board Report", prompt: "Export the printable Principal Executive Board Report" },
    ];
  }
  if (hasQuestions || pageType === "exam_questions" || pageType === "import_exam") {
    return [
      { ico: "shield", label: "Check if every answer key is correct", prompt: "Check if every answer key is correct" },
      { ico: "chart", label: "Which question is the hardest or unclear?", prompt: "Which question is the hardest or unclear?" },
      { ico: "edit", label: "Generate 5 more questions matching this exam", prompt: "Generate 5 more multiple-choice questions matching this exam" },
      { ico: "spark", label: "Remove all explanations", prompt: "Remove all explanations" },
    ];
  }
  if (pageType === "results" || pageType === "exam_results" || pageType === "exam_analytics") {
    return [
      { ico: "shield", label: "Run item & distractor doctor on this exam", prompt: "Run the item and distractor doctor on this exam" },
      { ico: "edit", label: "Draft report card remarks for this class", prompt: "Draft report card remarks for this class" },
      { ico: "users", label: "Find at-risk students who need extra help", prompt: "Which students are currently at risk and need extra help?" },
      { ico: "chart", label: "Compare performance across classes", prompt: "Compare performance across classes" },
    ];
  }
  const firstClass = profile?.assigned_classes?.[0] || "";
  const firstSubj = profile?.subjects?.[0] || "";
  const genLbl =
    firstClass && firstSubj
      ? `Generate 5 ${firstClass} ${firstSubj} MCQ questions`
      : "Generate 5 practice MCQ questions on linear equations";
  return [
    { ico: "spark", label: "Give me my daily briefing", prompt: "Give me a daily briefing" },
    { ico: "shield", label: "Check readiness of my exams", prompt: "Run a readiness check on my exams" },
    {
      ico: "users",
      label: firstClass ? `Find at-risk students in ${firstClass}` : "Find at-risk students in my classes",
      prompt: firstClass ? `Which students are currently at risk in ${firstClass}?` : "Which students are currently at risk and need extra help?",
    },
    { ico: "edit", label: genLbl, prompt: genLbl },
  ];
}

function hasPendingInteractiveCard(t: CopilotTurn): boolean {
  if (!t || t.historical) return false;
  if (
    t.input_card &&
    t.inputCardState !== "done" &&
    t.inputCardState !== "applied" &&
    t.inputCardState !== "cancelled" &&
    t.inputCardState !== "undone" &&
    t.inputCardState !== "readonly"
  ) {
    return true;
  }
  if (
    t.plan_card &&
    Array.isArray(t.plan_card.steps) &&
    t.plan_card.steps.length > 0 &&
    (t.planState === "pending" || t.planState === "running")
  ) {
    return true;
  }
  if (
    t.question_patch &&
    Array.isArray(t.question_patch.ops) &&
    t.question_patch.ops.length > 0 &&
    (t.patchState === "pending" || t.patchState === "applying")
  ) {
    return true;
  }
  for (const a of t.actions || []) {
    if (a && a.action_type !== "navigate" && (a.state === "pending" || a.state === "running")) {
      return true;
    }
  }
  return false;
}

function normalizeReteachTiers(
  rawTiers: PrintableCardData["tiers"]
): Array<{
  label: string;
  students: Array<string | { student_name?: string; name?: string; label?: string; score_pct?: number }>;
}> {
  if (Array.isArray(rawTiers)) return rawTiers;
  if (rawTiers && typeof rawTiers === "object") {
    return [
      { label: "Needs Reteach (<50%)", students: Array.isArray(rawTiers.needs_reteach) ? rawTiers.needs_reteach : [] },
      { label: "Borderline (50-69%)", students: Array.isArray(rawTiers.borderline) ? rawTiers.borderline : [] },
      { label: "Extension (70%+)", students: Array.isArray(rawTiers.extension) ? rawTiers.extension : [] },
    ];
  }
  return [];
}

function normalizeReteachItems(card?: PrintableCardData | null) {
  if (!card) return [];
  if (Array.isArray(card.top_missed_items) && card.top_missed_items.length) return card.top_missed_items;
  if (Array.isArray(card.remediation_items) && card.remediation_items.length) return card.remediation_items;
  if (Array.isArray(card.focus_items) && card.focus_items.length) return card.focus_items;
  return [];
}

function buildPrintableExamHtml(card: PrintableCardData, includeAnswers: boolean): string {
  if (card?.kind === "executive_report") {
    const repTitle = String(card.title || "Executive School Report");
    const schoolHdr = String(card.school_name || "CogniTara Institution");
    const subLine = String(
      card.subtitle || [card.current_term, card.academic_session].filter(Boolean).join(" ") || "Official Administrative Report"
    );
    const kpisHtml = (Array.isArray(card.kpis) ? card.kpis : [])
      .map(
        (k) =>
          `<div class="kpi"><div class="kpi-v">${escapeHtml(String(k?.value ?? ""))}</div><div class="kpi-l">${escapeHtml(
            String(k?.label || "")
          )}</div></div>`
      )
      .join("");
    const cols = Array.isArray(card.columns) ? card.columns : [];
    const theadHtml = cols.length
      ? `<thead><tr>${cols.map((col) => `<th>${escapeHtml(String(col))}</th>`).join("")}</tr></thead>`
      : "";
    const rawRows = Array.isArray(card.rows) ? card.rows : [];
    const tbodyHtml = rawRows.length
      ? `<tbody>${rawRows
          .map((r) => {
            const cells = Array.isArray(r) ? r : r && Array.isArray(r.cells) ? r.cells : [];
            return `<tr>${cells.map((cell) => `<td>${escapeHtml(String(cell ?? ""))}</td>`).join("")}</tr>`;
          })
          .join("")}</tbody>`
      : `<tbody><tr><td colspan="${Math.max(cols.length, 1)}" class="muted">No records available for this report.</td></tr></tbody>`;
    const notesArr = Array.isArray(card.notes) ? card.notes.filter(Boolean) : [];
    const notesHtml = notesArr.length
      ? `<section class="sec"><h2 class="sec-h">Audit & Readiness Notes</h2><ul class="notes-list">${notesArr
          .map((n) => `<li>${escapeHtml(String(n))}</li>`)
          .join("")}</ul></section>`
      : "";
    const footerTxt = String(card.footer_note || (card.generated_at ? `Generated: ${card.generated_at}` : ""));
    return (
      `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
      `<title>${escapeHtml(repTitle)}</title>` +
      `<style>` +
      `@page { margin: 15mm; }` +
      `body { font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #111; background: #fff; margin: 0; padding: 24px; line-height: 1.45; }` +
      `.paper { max-width: 880px; margin: 0 auto; }` +
      `.noprint { display: flex; justify-content: flex-end; gap: 8px; margin-bottom: 16px; }` +
      `.noprint button { border: 1px solid #111; background: #111; color: #fff; padding: 8px 14px; border-radius: 8px; font-weight: 600; cursor: pointer; }` +
      `@media print { .noprint { display: none !important; } body { padding: 0; } }` +
      `.hdr { border-bottom: 2px solid #111; padding-bottom: 12px; margin-bottom: 16px; }` +
      `.eyebrow { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #444; margin-bottom: 4px; }` +
      `.hdr h1 { margin: 0 0 4px; font-size: 20px; }` +
      `.hdr .meta { font-size: 13px; color: #444; }` +
      `.kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-bottom: 18px; }` +
      `.kpi { border: 1px solid #bbb; border-radius: 8px; padding: 10px 12px; page-break-inside: avoid; }` +
      `.kpi-v { font-size: 19px; font-weight: 700; color: #111; }` +
      `.kpi-l { font-size: 11.5px; color: #555; text-transform: uppercase; letter-spacing: 0.04em; margin-top: 2px; }` +
      `table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 12.8px; }` +
      `th, td { border: 1px solid #ccc; padding: 7px 9px; text-align: left; vertical-align: top; }` +
      `th { background: #f4f4f5; font-weight: 700; font-size: 11.8px; text-transform: uppercase; letter-spacing: 0.03em; }` +
      `.sec { margin-bottom: 16px; page-break-inside: avoid; }` +
      `.sec-h { font-size: 14px; border-bottom: 1px solid #ddd; padding-bottom: 4px; margin: 0 0 8px; }` +
      `.notes-list { margin: 0; padding-left: 18px; font-size: 12.8px; }` +
      `.sigs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; margin-top: 32px; page-break-inside: avoid; font-size: 12.5px; }` +
      `.sig-line { border-top: 1px solid #111; padding-top: 6px; color: #333; }` +
      `.foot { margin-top: 16px; font-size: 11.5px; color: #666; }` +
      `.muted { color: #666; }` +
      `</style></head><body><div class="paper">` +
      `<div class="noprint"><button type="button" onclick="window.print()">Print / Save PDF</button></div>` +
      `<header class="hdr"><div class="eyebrow">${escapeHtml(schoolHdr)}${
        card.school_motto ? ` · ${escapeHtml(card.school_motto)}` : ""
      }</div><h1>${escapeHtml(repTitle)}</h1><div class="meta">${escapeHtml(subLine)}</div></header>` +
      (kpisHtml ? `<div class="kpis">${kpisHtml}</div>` : "") +
      `<table>${theadHtml}${tbodyHtml}</table>` +
      notesHtml +
      `<div class="sigs"><div class="sig-line">Principal / Head of School</div><div class="sig-line">Official School Stamp</div><div class="sig-line">Date</div></div>` +
      (footerTxt ? `<div class="foot">${escapeHtml(footerTxt)}</div>` : "") +
      `</div></body></html>`
    );
  }
  if (card?.kind === "reteach_sheet") {
    const rtTitle = String(card.title || `${card.exam_name || "Class"} Reteach Sheet`);
    const rtMeta: string[] = [];
    if (card.exam_name) rtMeta.push(`Exam: ${card.exam_name}`);
    if (card.class_name) rtMeta.push(`Class: ${card.class_name}`);
    if (card.subtitle && !rtMeta.length) rtMeta.push(card.subtitle);
    const normTiers = normalizeReteachTiers(card.tiers);
    const tiersHtml = normTiers
      .map((tier) => {
        const stus = Array.isArray(tier.students) ? tier.students : [];
        return (
          `<div class="tier"><h3>${escapeHtml(tier.label || "Group")} (${stus.length})</h3>` +
          (stus.length
            ? `<ul class="stu-list">${stus
                .map((s) => {
                  if (typeof s === "object" && s) {
                    const sName = String(s.student_name || s.name || s.label || "");
                    const sScore = s.score_pct != null ? ` (${s.score_pct}%)` : "";
                    return `<li>${escapeHtml(sName + sScore)}</li>`;
                  }
                  return `<li>${escapeHtml(String(s || ""))}</li>`;
                })
                .join("")}</ul>`
            : `<p class="muted">No students in this tier.</p>`) +
          `</div>`
        );
      })
      .join("");
    const normItems = normalizeReteachItems(card);
    const focusHtml = normItems
      .map((it, idx) => {
        const qNum = it.index != null ? it.index : idx + 1;
        const rateTxt =
          it.miss_rate_pct != null
            ? ` (Missed by ${escapeHtml(String(it.miss_rate_pct))}%)`
            : it.accuracy_pct != null
            ? ` (${escapeHtml(String(it.accuracy_pct))}% accuracy)`
            : "";
        const ansLet = it.correct_option || it.answer_letter || "";
        const ansTxt = it.correct_text || it.answer_text || "";
        const trapTxt = it.dominant_wrong_option
          ? ` | Common distractor: ${escapeHtml(it.dominant_wrong_option)}${
              it.dominant_wrong_text ? ` (${escapeHtml(it.dominant_wrong_text)})` : ""
            }`
          : "";
        return (
          `<div class="q">` +
          `<div class="q-stem"><strong>Q${escapeHtml(String(qNum))}.</strong> ${escapeHtml(it.question || "")}<span class="muted">${rateTxt}</span></div>` +
          (ansLet || ansTxt || trapTxt
            ? `<div class="ans"><strong>Correct Answer: ${escapeHtml(ansLet)}</strong>${ansTxt ? ` ${escapeHtml(ansTxt)}` : ""}${trapTxt ? `<span class="muted">${trapTxt}</span>` : ""}</div>`
            : "") +
          `</div>`
        );
      })
      .join("");
    const planHtml = (Array.isArray(card.worked_plan) ? card.worked_plan : [])
      .map((step) => `<li>${escapeHtml(step)}</li>`)
      .join("");
    return (
      `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
      `<title>${escapeHtml(rtTitle)}</title>` +
      `<link rel="stylesheet" href="/katex/katex.min.css">` +
      `<style>` +
      `@page { margin: 16mm; }` +
      `body { font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #111; background: #fff; margin: 0; padding: 24px; line-height: 1.5; }` +
      `.paper { max-width: 820px; margin: 0 auto; }` +
      `.noprint { display: flex; justify-content: flex-end; gap: 8px; margin-bottom: 16px; }` +
      `.noprint button { border: 1px solid #111; background: #111; color: #fff; padding: 8px 14px; border-radius: 8px; font-weight: 600; cursor: pointer; }` +
      `@media print { .noprint { display: none !important; } body { padding: 0; } }` +
      `.hdr { border-bottom: 2px solid #111; padding-bottom: 10px; margin-bottom: 16px; }` +
      `.hdr h1 { margin: 0 0 4px; font-size: 20px; }` +
      `.hdr .meta { font-size: 13px; color: #444; }` +
      `.sec { margin-bottom: 18px; }` +
      `.sec-h { font-size: 15px; border-bottom: 1px solid #ddd; padding-bottom: 4px; margin: 0 0 10px; }` +
      `.tiers { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; margin-bottom: 16px; }` +
      `.tier { border: 1px solid #bbb; border-radius: 8px; padding: 10px 12px; page-break-inside: avoid; }` +
      `.tier h3 { margin: 0 0 6px; font-size: 13.5px; }` +
      `.stu-list { margin: 0; padding-left: 16px; font-size: 12.8px; }` +
      `.q { margin-bottom: 12px; page-break-inside: avoid; }` +
      `.q-stem { margin-bottom: 4px; font-size: 13.8px; }` +
      `.ans { margin-top: 4px; padding: 5px 9px; background: #f4f4f5; border-left: 3px solid #111; font-size: 12.8px; }` +
      `.muted { color: #555; font-size: 12.5px; }` +
      `.plan-list { margin: 0; padding-left: 18px; font-size: 13.5px; }` +
      `</style></head><body><div class="paper">` +
      `<div class="noprint"><button type="button" onclick="window.print()">Print / Save PDF</button></div>` +
      `<header class="hdr"><h1>${escapeHtml(rtTitle)}</h1><div class="meta">${escapeHtml(rtMeta.join(" · "))}</div></header>` +
      (tiersHtml ? `<section class="sec"><h2 class="sec-h">Tiered Student Groups</h2><div class="tiers">${tiersHtml}</div></section>` : "") +
      (focusHtml ? `<section class="sec"><h2 class="sec-h">Priority Misconceptions to Reteach</h2>${focusHtml}</section>` : "") +
      (planHtml ? `<section class="sec"><h2 class="sec-h">Worked Reteach Lesson Steps</h2><ol class="plan-list">${planHtml}</ol></section>` : "") +
      `</div>` +
      `<script src="/katex/katex.min.js"></script>` +
      `<script src="/katex/contrib/auto-render.min.js"></script>` +
      `<script>(function(){try{if(window.renderMathInElement){window.renderMathInElement(document.body,{delimiters:[{left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false}],throwOnError:false,trust: false});}}catch(e){}})();</script>` +
      `</body></html>`
    );
  }

  const title = String(card?.exam_name || "Examination Paper");
  const modeTitle = includeAnswers ? `${title} - Marking Scheme` : title;
  const metaBits: string[] = [];
  if (card?.class_name) metaBits.push(`Class: ${card.class_name}`);
  if (card?.subject) metaBits.push(`Subject: ${card.subject}`);
  if (card?.duration) metaBits.push(`Duration: ${card.duration} min`);
  if (card?.total_questions != null) metaBits.push(`${card.total_questions} Questions`);

  const sectionsHtml = (Array.isArray(card?.sections) ? card.sections : [])
    .map((sec) => {
      const qsHtml = (Array.isArray(sec.questions) ? sec.questions : [])
        .map((q, qi) => {
          const num = q.index != null ? q.index : qi + 1;
          const opts: Array<[string, string]> = [
            ["A", String(q.option1 || "")],
            ["B", String(q.option2 || "")],
            ["C", String(q.option3 || "")],
            ["D", String(q.option4 || "")],
          ].filter((pair) => pair[1].trim() !== "") as Array<[string, string]>;
          const ansBlock = includeAnswers
            ? `<div class="ans"><strong>Answer: ${escapeHtml(q.answer_letter || "A")}</strong>${
                q.explanation ? ` <span class="exp">(${escapeHtml(q.explanation)})</span>` : ""
              }</div>`
            : "";
          return (
            `<div class="q">` +
            `<div class="q-stem"><strong>${escapeHtml(String(num))}.</strong> ${escapeHtml(q.question || "")}</div>` +
            `<ol class="opts">` +
            opts
              .map(([letter, val]) => `<li><span class="opt-l">${escapeHtml(letter)}.</span> ${escapeHtml(val)}</li>`)
              .join("") +
            `</ol>` +
            ansBlock +
            `</div>`
          );
        })
        .join("");
      return `<section class="sec"><h2 class="sec-h">${escapeHtml(sec.section_name || "Section A")}</h2>${qsHtml}</section>`;
    })
    .join("");

  const studentMeta = includeAnswers
    ? `<div class="key-banner">OFFICIAL MARKING SCHEME - FOR STAFF USE ONLY</div>`
    : `<div class="stu-box"><span>Student Name: ______________________________</span><span>Date: _______________</span></div>`;

  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
    `<title>${escapeHtml(modeTitle)}</title>` +
    `<link rel="stylesheet" href="/katex/katex.min.css">` +
    `<style>` +
    `@page { margin: 18mm; }` +
    `body { font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color: #111; background: #fff; margin: 0; padding: 24px; line-height: 1.5; }` +
    `.paper { max-width: 820px; margin: 0 auto; }` +
    `.noprint { display: flex; justify-content: flex-end; gap: 8px; margin-bottom: 16px; }` +
    `.noprint button { border: 1px solid #111; background: #111; color: #fff; padding: 8px 14px; border-radius: 8px; font-weight: 600; cursor: pointer; }` +
    `@media print { .noprint { display: none !important; } body { padding: 0; } }` +
    `.hdr { border-bottom: 2px solid #111; padding-bottom: 10px; margin-bottom: 14px; }` +
    `.hdr h1 { margin: 0 0 4px; font-size: 20px; }` +
    `.hdr .meta { font-size: 13px; color: #444; }` +
    `.stu-box { display: flex; justify-content: space-between; gap: 16px; border: 1px solid #bbb; border-radius: 8px; padding: 10px 12px; margin-bottom: 16px; font-size: 13px; }` +
    `.key-banner { border: 1px solid #111; background: #f4f4f5; padding: 8px 12px; border-radius: 8px; font-size: 12px; font-weight: 700; letter-spacing: 0.04em; margin-bottom: 16px; }` +
    `.sec { margin-bottom: 18px; }` +
    `.sec-h { font-size: 15px; border-bottom: 1px solid #ddd; padding-bottom: 4px; margin: 0 0 10px; }` +
    `.q { margin-bottom: 14px; page-break-inside: avoid; }` +
    `.q-stem { margin-bottom: 6px; font-size: 14px; }` +
    `.opts { list-style: none; padding: 0 0 0 18px; margin: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 16px; font-size: 13.5px; }` +
    `.opt-l { font-weight: 600; }` +
    `.ans { margin-top: 6px; padding: 6px 10px; background: #f4f4f5; border-left: 3px solid #111; font-size: 13px; }` +
    `.exp { color: #444; }` +
    `</style></head><body><div class="paper">` +
    `<div class="noprint"><button type="button" onclick="window.print()">Print / Save PDF</button></div>` +
    `<header class="hdr"><h1>${escapeHtml(modeTitle)}</h1><div class="meta">${escapeHtml(metaBits.join(" · "))}</div></header>` +
    studentMeta +
    sectionsHtml +
    `</div>` +
    `<script src="/katex/katex.min.js"></script>` +
    `<script src="/katex/contrib/auto-render.min.js"></script>` +
    `<script>(function(){try{if(window.renderMathInElement){window.renderMathInElement(document.body,{delimiters:[{left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false}],throwOnError:false,trust: false});}}catch(e){}})();</script>` +
    `</body></html>`
  );
}

function openPrintableExamWindow(card: PrintableCardData, includeAnswers: boolean): void {
  const html = buildPrintableExamHtml(card, includeAnswers);
  const win = window.open("", "_blank");
  if (!win) {
    showCtToast("Pop-up blocked. Allow pop-ups to print this exam paper.", "bad");
    return;
  }
  try {
    win.opener = null;
  } catch {
    // ignore
  }
  try {
    win.document.open();
    win.document.write(html);
    win.document.close();
  } catch {
    // ignore
  }
}

function renderInlineNodes(
  text: string,
  keyPrefix: string,
  onNavigate?: (href: string) => void
): React.ReactNode[] {
  // Auto-repair malformed relative/external links like "[Exam Control] (/admin/exams-management)"
  const repaired = String(text || "")
    .replace(/\[([^\]\n]{1,120})\]\s+\((\/[A-Za-z0-9_\-\/?=&.%#]+|https?:\/\/[^\s)\n]+)\)/g, "[$1]($2)")
    .replace(/\[([^\]\n]{1,120})\]\s+(\/[A-Za-z0-9_\-\/?=&.%#]+)/g, "[$1]($2)");
  const tokenRe =
    /(`[^`\n]+`|\$\$[\s\S]+?\$\$|\$[^\n$]+\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]|\[[^\]\n]{1,120}\]\([^)\s\n]+\)|\*\*[^*\n]+\*\*|__[^_\n]+__|(?<!\*)\*[^*\n]+\*(?!\*))/g;
  const parts: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let idx = 0;

  while ((m = tokenRe.exec(repaired)) !== null) {
    if (m.index > last) {
      parts.push(<React.Fragment key={`${keyPrefix}-t${idx++}`}>{repaired.slice(last, m.index)}</React.Fragment>);
    }
    const tok = m[0];
    if (tok.startsWith("`") && tok.endsWith("`")) {
      parts.push(<code key={`${keyPrefix}-c${idx++}`}>{tok.slice(1, -1)}</code>);
    } else if (tok.startsWith("$") || tok.startsWith("\\(") || tok.startsWith("\\[")) {
      parts.push(<MathText key={`${keyPrefix}-m${idx++}`} text={escapeHtml(tok)} />);
    } else if (tok.startsWith("[") && tok.includes("](") && tok.endsWith(")")) {
      const lm = tok.match(/^\[([^\]\n]{1,120})\]\(([^)\s\n]+)\)$/);
      if (lm) {
        const labelTxt = lm[1];
        const safe = safeRelativeHref(lm[2]);
        const ext = safe ? null : safeExternalHttpUrl(lm[2]);
        if (safe) {
          parts.push(
            <a
              key={`${keyPrefix}-a${idx++}`}
              className="ct-cop-md__link"
              href={safe}
              data-cop-nav={safe}
              onClick={(e) => {
                if (onNavigate) {
                  e.preventDefault();
                  onNavigate(safe);
                }
              }}
            >
              {labelTxt}
            </a>
          );
        } else if (ext) {
          parts.push(
            <a
              key={`${keyPrefix}-ext${idx++}`}
              className="ct-cop-md__link ct-cop-md__link--ext"
              href={ext}
              target="_blank"
              rel="noopener noreferrer"
            >
              {labelTxt}
            </a>
          );
        } else {
          parts.push(<React.Fragment key={`${keyPrefix}-al${idx++}`}>{labelTxt}</React.Fragment>);
        }
      } else {
        parts.push(<React.Fragment key={`${keyPrefix}-r${idx++}`}>{tok}</React.Fragment>);
      }
    } else if ((tok.startsWith("**") && tok.endsWith("**")) || (tok.startsWith("__") && tok.endsWith("__"))) {
      parts.push(
        <strong key={`${keyPrefix}-b${idx++}`}>
          {renderInlineNodes(tok.slice(2, -2), `${keyPrefix}-b${idx}`, onNavigate)}
        </strong>
      );
    } else if (tok.startsWith("*") && tok.endsWith("*")) {
      parts.push(
        <em key={`${keyPrefix}-i${idx++}`}>
          {renderInlineNodes(tok.slice(1, -1), `${keyPrefix}-i${idx}`, onNavigate)}
        </em>
      );
    } else {
      parts.push(<React.Fragment key={`${keyPrefix}-r${idx++}`}>{tok}</React.Fragment>);
    }
    last = m.index + tok.length;
  }

  if (last < repaired.length) {
    parts.push(<React.Fragment key={`${keyPrefix}-e${idx++}`}>{repaired.slice(last)}</React.Fragment>);
  }
  return parts;
}

/* Table cell enrichment (mirrors classifyCell() in cognitara-ai-copilot.js) */
const CELL_ON_RE = /^(\u2705|\u2714\uFE0F?|\u2611\uFE0F?|\u2713)$/;
const CELL_OFF_RE = /^(\u274C|\u274E|\u2716\uFE0F?|\u2717|\u2718)$/;
const CELL_WORD_RE = /^(yes|no|true|false|active|inactive|published|draft|open|closed)$/i;
const CELL_WORD_ON_RE = /^(yes|true|active|published|open)$/i;
const CELL_BLANK_RE = /^(\u2014|\u2013|-|n\/a|none|null)$/i;
const CELL_NUM_RE = /^[-+]?\d[\d,]*(\.\d+)?\s*(%|min|mins|s|pts)?$/i;

function CopTableCell({
  raw,
  keyPrefix,
  onNavigate,
}: {
  raw: string;
  keyPrefix: string;
  onNavigate?: (href: string) => void;
}) {
  const t = String(raw ?? "").trim();
  let pill: { tone: "on" | "off"; label: string } | null = null;
  if (CELL_ON_RE.test(t)) pill = { tone: "on", label: "Yes" };
  else if (CELL_OFF_RE.test(t)) pill = { tone: "off", label: "No" };
  else if (CELL_WORD_RE.test(t))
    pill = {
      tone: CELL_WORD_ON_RE.test(t) ? "on" : "off",
      label: t.charAt(0).toUpperCase() + t.slice(1).toLowerCase(),
    };
  if (pill) {
    return (
      <td>
        <span className="ct-cop-pill" data-tone={pill.tone}>
          <CopIcon name={pill.tone === "on" ? "check" : "close"} sm />
          {pill.label}
        </span>
      </td>
    );
  }
  if (!t || CELL_BLANK_RE.test(t)) {
    return (
      <td>
        <span className="ct-cop-muted">-</span>
      </td>
    );
  }
  if (CELL_NUM_RE.test(t)) return <td className="is-num">{t}</td>;
  return (
    <td>
      <div className="ct-cop-cell">{renderInlineNodes(t, keyPrefix, onNavigate)}</div>
    </td>
  );
}

function CopilotMarkdown({
  content,
  streaming,
  onClick,
  onNavigate,
}: {
  content: string;
  streaming?: boolean;
  onClick?: () => void;
  onNavigate?: (href: string) => void;
}) {
  const nodes = useMemo(() => {
    const src = String(content || "").replace(/\r\n/g, "\n");
    const blocks: string[] = [];
    const tokenized = src.replace(/```[^\n]*\n([\s\S]*?)```/g, (_, code: string) => {
      const id = blocks.length;
      blocks.push(code.replace(/\n$/, ""));
      return `\n\u0000CODEBLK${id}\u0000\n`;
    });

    const lines = tokenized.split("\n");
    const out: React.ReactNode[] = [];
    let i = 0;
    let k = 0;

    while (i < lines.length) {
      const trimmed = lines[i].trim();
      if (!trimmed) {
        i++;
        continue;
      }

      const codeMatch = trimmed.match(/^\u0000CODEBLK(\d+)\u0000$/);
      if (codeMatch) {
        out.push(
          <pre key={`pre-${k++}`}>
            <code>{blocks[Number(codeMatch[1])]}</code>
          </pre>
        );
        i++;
        continue;
      }

      if (/^(\-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        out.push(<hr className="ct-cop-md__hr" key={`hr-${k++}`} />);
        i++;
        continue;
      }

      const hMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
      if (hMatch) {
        const lvl = hMatch[1].length;
        const inner = renderInlineNodes(hMatch[2], `h-${k}`, onNavigate);
        if (lvl === 1) out.push(<h1 key={`h-${k++}`}>{inner}</h1>);
        else if (lvl === 2) out.push(<h2 key={`h-${k++}`}>{inner}</h2>);
        else if (lvl === 3) out.push(<h3 key={`h-${k++}`}>{inner}</h3>);
        else if (lvl === 4) out.push(<h4 key={`h-${k++}`}>{inner}</h4>);
        else if (lvl === 5) out.push(<h5 key={`h-${k++}`}>{inner}</h5>);
        else out.push(<h6 key={`h-${k++}`}>{inner}</h6>);
        i++;
        continue;
      }

      if (trimmed.startsWith("> ") || trimmed === ">") {
        const qLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith(">")) {
          qLines.push(lines[i].trim().replace(/^>\s?/, ""));
          i++;
        }
        out.push(
          <blockquote key={`bq-${k++}`}>
            {qLines.map((ql, qi) => (
              <React.Fragment key={qi}>
                {qi > 0 ? <br /> : null}
                {renderInlineNodes(ql, `bq-${k}-${qi}`, onNavigate)}
              </React.Fragment>
            ))}
          </blockquote>
        );
        continue;
      }

      if (trimmed.includes("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
        const splitRow = (r: string) =>
          r
            .trim()
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map((c) => c.trim());
        const headers = splitRow(lines[i]);
        i += 2;
        const bodyRows: string[][] = [];
        while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
          bodyRows.push(splitRow(lines[i]));
          i++;
        }
        out.push(
          <div className="ct-cop-md__tablewrap" key={`tbl-${k++}`}>
            <table>
              <thead>
                <tr>
                  {headers.map((h, hi) => (
                    <th key={hi}>{renderInlineNodes(h, `th-${k}-${hi}`, onNavigate)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bodyRows.map((row, ri) => (
                  <tr key={ri}>
                    {headers.map((_, ci) => (
                      <CopTableCell
                        key={ci}
                        raw={row[ci] ?? ""}
                        keyPrefix={`td-${k}-${ri}-${ci}`}
                        onNavigate={onNavigate}
                      />
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }

      if (/^[-*+]\s+/.test(trimmed)) {
        const items: string[] = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          items.push(lines[i].trim().replace(/^[-*+]\s+/, ""));
          i++;
        }
        out.push(
          <ul key={`ul-${k++}`}>
            {items.map((it, ii) => (
              <li key={ii}>{renderInlineNodes(it, `ul-${k}-${ii}`, onNavigate)}</li>
            ))}
          </ul>
        );
        continue;
      }

      if (/^\d+\.\s+/.test(trimmed)) {
        const items: string[] = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
          i++;
        }
        out.push(
          <ol key={`ol-${k++}`}>
            {items.map((it, ii) => (
              <li key={ii}>{renderInlineNodes(it, `ol-${k}-${ii}`, onNavigate)}</li>
            ))}
          </ol>
        );
        continue;
      }

      const para: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,6})\s+/.test(lines[i].trim()) &&
        !/^(\-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim()) &&
        !/^[-*+]\s+/.test(lines[i].trim()) &&
        !/^\d+\.\s+/.test(lines[i].trim()) &&
        !lines[i].trim().startsWith(">") &&
        !/^\u0000CODEBLK\d+\u0000$/.test(lines[i].trim()) &&
        !(lines[i].includes("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1]))
      ) {
        para.push(lines[i].trim());
        i++;
      }
      out.push(
        <p key={`p-${k++}`}>
          {para.map((pl, pi) => (
            <React.Fragment key={pi}>
              {pi > 0 ? <br /> : null}
              {renderInlineNodes(pl, `p-${k}-${pi}`, onNavigate)}
            </React.Fragment>
          ))}
        </p>
      );
    }

    return out;
  }, [content, onNavigate]);

  return (
    <div className="ct-cop-md" data-streaming={streaming ? "true" : "false"} onClick={onClick}>
      {nodes}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Main Global Drawer                                                         */
/* -------------------------------------------------------------------------- */

export function GlobalCopilotDrawer() {
  const {
    open,
    setOpen,
    toggle,
    wide,
    setWide,
    toggleWide,
    busy,
    setBusy,
    emblemState,
    setEmblemState,
    shellMeta,
    pageBinding,
    pendingPrompt,
    consumePendingPrompt,
  } = useCopilot();

  const pathname = usePathname() || "/";
  const router = useRouter();

  const [mounted, setMounted] = useState(false);
  const [turns, setTurns] = useState<CopilotTurn[]>([]);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [threads, setThreads] = useState<HistoryThreadItem[]>([]);
  const [profile, setProfile] = useState<ActorProfile | null>(null);
  const [profileLoadedKey, setProfileLoadedKey] = useState<string | null>(null);
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);
  const [welcome, setWelcome] = useState<WelcomeData | null>(null);
  const [welcomeRot, setWelcomeRot] = useState(0);
  const [input, setInput] = useState("");
  const [popOpen, setPopOpen] = useState(false);
  const [slashDismissed, setSlashDismissed] = useState(false);
  const [slashIndex, setSlashIndex] = useState(0);
  const [histOpen, setHistOpen] = useState(false);
  const [histLoading, setHistLoading] = useState(false);
  const [histQuery, setHistQuery] = useState("");
  const [memOpen, setMemOpen] = useState(false);
  const [memTab, setMemTab] = useState<"personal" | "playbook">("personal");
  const [memLoading, setMemLoading] = useState(false);
  const [memEnabled, setMemEnabled] = useState(true);
  const [memories, setMemories] = useState<UserMemoryItem[]>([]);
  const [memError, setMemError] = useState("");
  const [memDraftCat, setMemDraftCat] = useState("general");
  const [memDraftText, setMemDraftText] = useState("");
  const [playbooks, setPlaybooks] = useState<SchoolPlaybookItem[]>([]);
  const [playbooksLoading, setPlaybooksLoading] = useState(false);
  const [playbooksError, setPlaybooksError] = useState("");
  const [playbookDraftCat, setPlaybookDraftCat] = useState("question_style");
  const [playbookDraftText, setPlaybookDraftText] = useState("");
  const [savedPrompts, setSavedPrompts] = useState<SavedPromptItem[]>([]);
  const [savedPromptsLoaded, setSavedPromptsLoaded] = useState(false);
  const [savedPromptsLoading, setSavedPromptsLoading] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [copiedTurnId, setCopiedTurnId] = useState<number | null>(null);
  const [exportTurnId, setExportTurnId] = useState<number | null>(null);
  const [speakingTurnId, setSpeakingTurnId] = useState<number | null>(null);
  const [openCount, setOpenCount] = useState(0);

  const slashItems = useMemo(() => {
    if (!shellMeta || slashDismissed || !/^\/[^\s]*$/.test(input)) return [];
    return getSlashCommandsForRole(shellMeta.role, input);
  }, [shellMeta, slashDismissed, input]);
  const slashOpen = slashItems.length > 0;

  const seqRef = useRef(0);
  const busyRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const footRef = useRef<HTMLDivElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const streamTimersRef = useRef<Record<number, number>>({});
  const histSearchTimerRef = useRef<number | null>(null);
  const threadIdRef = useRef<string | null>(null);
  const turnsRef = useRef<CopilotTurn[]>([]);
  const profileRef = useRef<ActorProfile | null>(null);
  const pendingAttsRef = useRef<PendingAttachment[]>([]);
  const welcomeRef = useRef<WelcomeData | null>(null);
  const welcomePageKeyRef = useRef<string>("");
  const welcomeLoadingRef = useRef<boolean>(false);
  turnsRef.current = turns;
  threadIdRef.current = threadId;
  profileRef.current = profile;
  pendingAttsRef.current = pendingAttachments;
  welcomeRef.current = welcome;

  useEffect(() => {
    setMounted(true);
    return () => {
      Object.values(streamTimersRef.current).forEach((id) => window.clearInterval(id));
      streamTimersRef.current = {};
      if (histSearchTimerRef.current) window.clearTimeout(histSearchTimerRef.current);
      if (hasSpeechSupport()) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const storageKey = shellMeta ? `ct-copilot-v5:${shellMeta.role}:${shellMeta.username}` : null;

  const stopSpeaking = useCallback(() => {
    if (hasSpeechSupport()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setSpeakingTurnId(null);
  }, []);

  const clearAllStreamTimers = useCallback(() => {
    Object.values(streamTimersRef.current).forEach((id) => window.clearInterval(id));
    streamTimersRef.current = {};
  }, []);

  // Replay kinetic empty state intro when opening; stop TTS on close
  useEffect(() => {
    if (open) {
      setOpenCount((c) => c + 1);
    } else {
      stopSpeaking();
      setPopOpen(false);
      setHistOpen(false);
      setMemOpen(false);
      setExportTurnId(null);
    }
  }, [open, stopSpeaking]);

  // Mobile-aware navigation helper: closes Copilot synchronously on mobile (<= 900px) before routing
  const navigateFromCopilot = useCallback(
    (rawHref: string) => {
      const safe = safeRelativeHref(rawHref);
      if (!safe) return;
      const isMobile = typeof window !== "undefined" && window.innerWidth <= 900;
      if (isMobile) {
        setOpen(false);
        setHistOpen(false);
        setMemOpen(false);
        setPopOpen(false);
        if (storageKey) {
          try {
            window.sessionStorage.setItem(
              storageKey,
              JSON.stringify({ open: false, wide, threadId: threadIdRef.current || null })
            );
          } catch {
            // ignore quota errors
          }
        }
      }
      router.push(safe);
    },
    [router, setOpen, storageKey, wide]
  );

  // Hydrate compact session state per actor (wide preference + active threadId)
  useEffect(() => {
    if (!mounted) return;
    clearAllStreamTimers();
    stopSpeaking();
    setWelcome(null);
    welcomePageKeyRef.current = "";
    welcomeLoadingRef.current = false;
    if (!storageKey) {
      setTurns([]);
      setThreadId(null);
      setThreads([]);
      setProfile(null);
      setProfileLoadedKey(null);
      setPendingAttachments([]);
      setHydratedKey(null);
      seqRef.current = 0;
      return;
    }
    setTurns([]);
    setThreads([]);
    setProfile(null);
    setProfileLoadedKey(null);
    setPendingAttachments([]);
    seqRef.current = 0;
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      if (raw) {
        const data = JSON.parse(raw);
        if (data && typeof data === "object") {
          if (typeof data.wide === "boolean") setWide(data.wide);
          if (data.open === false) setOpen(false);
          setThreadId(data.threadId ? String(data.threadId) : null);
        } else {
          setThreadId(null);
        }
      } else {
        setThreadId(null);
      }
    } catch {
      setThreadId(null);
    }
    setHydratedKey(storageKey);
  }, [mounted, storageKey, setWide, setOpen, clearAllStreamTimers, stopSpeaking]);

  // Persist wide + threadId + open once hydrated
  useEffect(() => {
    if (!mounted || !storageKey || hydratedKey !== storageKey) return;
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify({ open, wide, threadId: threadId || null }));
    } catch {
      // ignore quota errors
    }
  }, [mounted, storageKey, hydratedKey, open, wide, threadId]);

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    });
  }, []);

  /* ---- Permanent Memory Manager CRUD (/api/v1/ai/copilot-memories) ---- */
  const loadMemories = useCallback(async () => {
    setMemLoading(true);
    setMemError("");
    try {
      const res = await fetch("/api/v1/ai/copilot-memories", { credentials: "include" });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setMemEnabled(data.memory_enabled !== false);
        setMemories(Array.isArray(data.memories) ? (data.memories as UserMemoryItem[]) : []);
      } else {
        setMemError(String(data?.message || "Could not load saved preferences."));
      }
    } catch {
      setMemError("Could not load saved preferences.");
    } finally {
      setMemLoading(false);
    }
  }, []);

  const toggleMemoryEnabled = useCallback(async (nextEnabled: boolean) => {
    setMemEnabled(nextEnabled);
    try {
      const res = await fetch("/api/v1/ai/copilot-memories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ memory_enabled: nextEnabled }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setMemEnabled(Boolean(data.memory_enabled));
        showCtToast(nextEnabled ? "Cross-chat memory enabled." : "Cross-chat memory paused.", "ok");
      }
    } catch {
      // ignore
    }
  }, []);

  const addManualMemory = useCallback(async () => {
    const txt = memDraftText.trim();
    if (!txt) {
      setMemError("Enter a preference to remember.");
      return;
    }
    setMemError("");
    try {
      const res = await fetch("/api/v1/ai/copilot-memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ category: memDraftCat || "general", content: txt }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setMemError(String(data?.message || "Could not save memory."));
      } else {
        setMemDraftText("");
        showCtToast("Saved preference to memory.", "ok");
        await loadMemories();
      }
    } catch {
      setMemError("Could not save memory.");
    }
  }, [memDraftCat, memDraftText, loadMemories]);

  const deleteMemoryById = useCallback(async (mid: string, onDone?: () => void) => {
    if (!mid) return;
    try {
      const res = await fetch(`/api/v1/ai/copilot-memories?id=${encodeURIComponent(mid)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.ok) {
        setMemories((prev) => prev.filter((m) => String(m.id) !== String(mid)));
        if (onDone) onDone();
        showCtToast("Removed saved preference.", "ok");
      }
    } catch {
      // ignore
    }
  }, []);

  const clearAllMemories = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/ai/copilot-memories?all=1", {
        method: "DELETE",
        credentials: "include",
      });
      if (res.ok) {
        setMemories([]);
        showCtToast("Cleared all saved preferences.", "ok");
      }
    } catch {
      // ignore
    }
  }, []);

  /* ---- Immediate Accessible Exams Prepend (prevents stale dropdowns right after exam creation) ---- */
  const prependAccessibleExam = useCallback((meta: Record<string, unknown> | null | undefined) => {
    if (!meta) return;
    if (meta.created_ce_exam_id || meta.ce_exam_id) {
      const ceId = Number(meta.created_ce_exam_id ?? meta.ce_exam_id ?? 0);
      if (!ceId) return;
      const ceName = String(meta.ce_exam_name || meta.created_exam_name || meta.exam_name || `Common Entrance #${ceId}`).trim();
      const ceSecId = Number(
        meta.created_ce_section_id ??
          meta.section_id ??
          (Array.isArray(meta.created_section_ids) ? meta.created_section_ids[0] : 0) ??
          0
      );
      const ceSecName = String(meta.created_section_name || meta.section_name || "Section A").trim();
      const tgtCls = String(meta.target_class || meta.class_name || "JSS 1").trim();
      setProfile((prev) => {
        if (!prev) return prev;
        const existingCe = Array.isArray(prev.accessible_ce_exams) ? prev.accessible_ce_exams : [];
        const filteredCe = existingCe.filter((e) => Number(e.id) !== ceId);
        const nextCe: AccessibleExamSummary = {
          id: ceId,
          name: ceName,
          target_class: tgtCls,
          class_name: tgtCls,
          active: true,
          sections: [{ id: ceSecId, name: ceSecName }],
        };
        const updatedCe = [nextCe, ...filteredCe];
        return {
          ...prev,
          ce_exam_count: updatedCe.length,
          accessible_ce_exams: updatedCe,
        };
      });
      return;
    }
    const rawId = meta.created_exam_id ?? meta.exam_id;
    const examId = Number(rawId || 0);
    if (!examId) return;
    const examName = String(meta.created_exam_name || meta.exam_name || `Exam #${examId}`).trim();
    const secId = Number(meta.created_section_id ?? meta.section_id ?? 0);
    const secName = String(meta.created_section_name || meta.section_name || "Section A").trim();
    const className = String(meta.class_name || "").trim();
    const subjectTag = String(meta.subject_tag || "").trim();
    setProfile((prev) => {
      if (!prev) return prev;
      const existing = Array.isArray(prev.accessible_exams) ? prev.accessible_exams : [];
      const filtered = existing.filter((e) => Number(e.id) !== examId);
      const nextExam: AccessibleExamSummary = {
        id: examId,
        name: examName,
        class_name: className,
        subject_tag: subjectTag,
        active: true,
        sections: [{ id: secId, name: secName }],
      };
      return {
        ...prev,
        exam_count: existing.some((e) => Number(e.id) === examId) ? prev.exam_count : (prev.exam_count || 0) + 1,
        accessible_exams: [nextExam, ...filtered],
      };
    });
  }, []);

  /* ---- School Playbook CRUD (/api/v1/ai/copilot-playbooks) ---- */
  const loadPlaybooks = useCallback(async () => {
    setPlaybooksLoading(true);
    setPlaybooksError("");
    try {
      const res = await fetch("/api/v1/ai/copilot-playbooks", { credentials: "include" });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setPlaybooks(Array.isArray(data.playbooks) ? (data.playbooks as SchoolPlaybookItem[]) : []);
      } else {
        setPlaybooksError(String(data?.message || "Could not load school playbook."));
      }
    } catch {
      setPlaybooksError("Could not load school playbook.");
    } finally {
      setPlaybooksLoading(false);
    }
  }, []);

  const addPlaybookRule = useCallback(async () => {
    const txt = playbookDraftText.trim();
    if (!txt) {
      setPlaybooksError("Enter a school playbook rule first.");
      return;
    }
    setPlaybooksError("");
    try {
      const res = await fetch("/api/v1/ai/copilot-playbooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ category: playbookDraftCat || "question_style", content: txt }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setPlaybooksError(String(data?.message || "Could not save playbook rule."));
      } else {
        setPlaybookDraftText("");
        showCtToast("Saved rule to School Playbook.", "ok");
        await loadPlaybooks();
      }
    } catch {
      setPlaybooksError("Could not save playbook rule.");
    }
  }, [playbookDraftCat, playbookDraftText, loadPlaybooks]);

  const deletePlaybookRule = useCallback(async (pid: string) => {
    if (!pid) return;
    try {
      const res = await fetch(`/api/v1/ai/copilot-playbooks?id=${encodeURIComponent(pid)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.ok) {
        setPlaybooks((prev) => prev.filter((p) => String(p.id) !== String(pid)));
        showCtToast("Removed playbook rule.", "ok");
      }
    } catch {
      // ignore
    }
  }, []);

  /* ---- Saved Prompt Templates CRUD (/api/v1/ai/copilot-saved-prompts) ---- */
  const loadSavedPrompts = useCallback(async () => {
    setSavedPromptsLoading(true);
    try {
      const res = await fetch("/api/v1/ai/copilot-saved-prompts", { credentials: "include" });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setSavedPrompts(Array.isArray(data.saved_prompts) ? (data.saved_prompts as SavedPromptItem[]) : []);
        setSavedPromptsLoaded(true);
      }
    } catch {
      // ignore
    } finally {
      setSavedPromptsLoading(false);
    }
  }, []);

  const savePromptTemplate = useCallback(
    async (rawPromptText: string) => {
      let promptBody = String(rawPromptText || "").trim();
      if (!promptBody) {
        const entered = window.prompt("Enter the prompt you want to save for reuse:", "");
        if (!entered || !entered.trim()) return;
        promptBody = entered.trim();
      }
      const defaultTitle = promptBody.length > 48 ? `${promptBody.slice(0, 45).trim()}...` : promptBody;
      const titleInput = window.prompt("Short title for this saved prompt:", defaultTitle);
      if (titleInput === null) return;
      const title = titleInput.trim() || defaultTitle;
      try {
        const res = await fetch("/api/v1/ai/copilot-saved-prompts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ title: title.slice(0, 80), prompt: promptBody.slice(0, 1200) }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) {
          showCtToast(String(data?.message || "Could not save prompt."), "bad");
          return;
        }
        showCtToast("Saved prompt template.", "ok");
        await loadSavedPrompts();
      } catch {
        showCtToast("Could not save prompt.", "bad");
      }
    },
    [loadSavedPrompts]
  );

  const deleteSavedPrompt = useCallback(async (spid: string) => {
    if (!spid) return;
    try {
      const res = await fetch(`/api/v1/ai/copilot-saved-prompts?id=${encodeURIComponent(spid)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.ok) {
        setSavedPrompts((prev) => prev.filter((sp) => String(sp.id) !== String(spid)));
        showCtToast("Deleted saved prompt.", "ok");
      }
    } catch {
      // ignore
    }
  }, []);

  const copyPlain = useCallback((md: string) => {
    const plain = markdownToPlainText(md);
    void copyTextToClipboard(plain);
    showCtToast("Copied plain text.", "ok");
  }, []);

  /* ---- Profile & Chat History Server Sync ---- */
  const loadProfileAndThreads = useCallback(async (query = "", includeProfile = false) => {
    setHistLoading(true);
    try {
      const qs: string[] = [];
      if (query) qs.push(`q=${encodeURIComponent(query)}`);
      if (includeProfile) qs.push("include_profile=1");
      const url = `/api/v1/ai/copilot-threads${qs.length ? `?${qs.join("&")}` : ""}`;
      const res = await fetch(url, { credentials: "include" });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setThreads(Array.isArray(data.threads) ? (data.threads as HistoryThreadItem[]) : []);
        if (data.profile) {
          const loadedProfile = data.profile as ActorProfile;
          setProfile(loadedProfile);
          if (loadedProfile.accessible_exams && loadedProfile.accessible_exams.length > 0) {
            setTurns((prev) =>
              prev.map((t) => {
                if (
                  t.question_patch &&
                  t.patchState === "pending" &&
                  t.targetChoice &&
                  !t.targetChoice.userEdited &&
                  t.targetChoice.examId === "__new__"
                ) {
                  return { ...t, targetChoice: buildDefaultTargetChoice(t.question_patch, loadedProfile) };
                }
                return t;
              })
            );
          }
        }
      }
    } catch {
      // ignore network failure
    } finally {
      setHistLoading(false);
    }
  }, []);

  const openHistoryThread = useCallback(
    async (tid: string) => {
      if (!tid) return;
      stopSpeaking();
      clearAllStreamTimers();
      try {
        const res = await fetch(`/api/v1/ai/copilot-threads/${encodeURIComponent(tid)}`, {
          credentials: "include",
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) {
          if (res.status === 404) {
            setThreadId(null);
          }
          return;
        }
        const loadedTurns: CopilotTurn[] = (Array.isArray(data.messages) ? data.messages : []).map(
          (m: Record<string, unknown>) => {
            const turnId = ++seqRef.current;
            const patchObj = (m.patch as QuestionPatchData | null) || null;
            const pState = (patchObj?.persisted_state as CopilotTurn["patchState"]) || "readonly";
            const rawActions = Array.isArray(m.actions) ? (m.actions as Array<Record<string, unknown>>) : [];
            const inputCardObj = (m.input_card as InputCardData | null) || null;
            const icState = (inputCardObj?.persisted_state as CopilotTurn["inputCardState"]) || "readonly";
            const planCardObj = (m.plan_card as PlanCardData | null) || null;
            const plState = (planCardObj?.persisted_state as CopilotTurn["planState"]) || "readonly";
            const normF = normalizeTurnFollowups(m.followups, m.followup_mode);
            const postF = Array.isArray(m.post_followups) ? normalizeTurnFollowups(m.post_followups, "cards").items : [];
            const fbVal = (m.feedback === "up" || m.feedback === "down" ? m.feedback : "") as "" | "up" | "down";
            const fbReasons = Array.isArray(m.feedback_reasons) ? m.feedback_reasons.map(String) : [];
            const fbComment = String(m.feedback_comment || "");
            return {
              id: turnId,
              messageId: String(m.id || ""),
              prompt: String(m.prompt || ""),
              attachmentsMeta: Array.isArray(m.attachments) ? (m.attachments as AttachmentMeta[]) : [],
              status: "ready",
              reply_markdown: String(m.reply_markdown || ""),
              visibleMd: String(m.reply_markdown || ""),
              streaming: false,
              closing_question: String(m.closing_question || ""),
              tool_trace: Array.isArray(m.tool_trace) ? (m.tool_trace as ToolTraceItem[]) : [],
              question_patch: patchObj,
              selected: patchObj && Array.isArray(patchObj.ops) ? patchObj.ops.map(() => true) : [],
              patchState: pState,
              doneMsg: String(patchObj?.persisted_message || ""),
              actions: rawActions.map((a) => ({
                action_type: String(a.action_type || ""),
                title: String(a.title || a.action_type || "Action"),
                details: Array.isArray(a.details) ? a.details.map(String) : [],
                cautionary: Boolean(a.cautionary),
                reversible: Boolean(a.reversible),
                params: (a.params as Record<string, unknown>) || {},
                state: ((a.persisted_state as ActionItem["state"]) || "readonly") as ActionItem["state"],
                resultMsg: String(a.persisted_message || ""),
                resultMeta: (a.result_meta as Record<string, unknown> | null) || null,
                href: safeRelativeHref(a.href) || undefined,
              })),
              input_card: inputCardObj,
              inputCardState: icState,
              inputCardMsg: String(inputCardObj?.persisted_message || ""),
              plan_card: planCardObj,
              planState: plState,
              planMsg: String(planCardObj?.persisted_message || ""),
              visual_blocks: Array.isArray(m.visual_blocks) ? (m.visual_blocks as VisualBlockData[]) : [],
              printable_card: (m.printable_card as PrintableCardData | null) || null,
              memory_events: Array.isArray(m.memory_events) ? (m.memory_events as MemoryEventItem[]) : [],
              post_followups: postF,
              followup_mode: normF.mode,
              followups: normF.items,
              feedback: fbVal,
              feedbackReasons: fbReasons,
              feedbackComment: fbComment,
              fbFormOpen: false,
              fbSubmitted: fbVal === "down",
              fbSending: false,
              historical: true,
            };
          }
        );
        setThreadId(String(data.thread?.id || tid));
        setHistOpen(false);
        setMemOpen(false);
        setTurns(loadedTurns);
        scrollToBottom();
      } catch {
        // ignore
      }
    },
    [stopSpeaking, clearAllStreamTimers, scrollToBottom]
  );

  // Load profile + threads on first open for the active actor, and hydrate active threadId if returning from navigation
  useEffect(() => {
    if (!open || !shellMeta || !storageKey || hydratedKey !== storageKey) return;
    if (profileLoadedKey === storageKey) return;
    setProfileLoadedKey(storageKey);
    void loadProfileAndThreads("", true).then(() => {
      if (threadIdRef.current && turnsRef.current.length === 0 && !pendingPrompt) {
        void openHistoryThread(threadIdRef.current);
      }
    });
  }, [open, shellMeta, storageKey, hydratedKey, profileLoadedKey, pendingPrompt, loadProfileAndThreads, openHistoryThread]);

  const togglePinThread = useCallback(
    async (tid: string, currentlyPinned: boolean) => {
      try {
        const res = await fetch(`/api/v1/ai/copilot-threads/${encodeURIComponent(tid)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ pinned: !currentlyPinned }),
        });
        if (res.ok) await loadProfileAndThreads(histQuery, false);
      } catch {
        // ignore
      }
    },
    [histQuery, loadProfileAndThreads]
  );

  const renameHistoryThread = useCallback(
    async (tid: string, oldTitle: string) => {
      const next = window.prompt("Rename conversation:", oldTitle || "");
      if (!next || !next.trim() || next.trim() === oldTitle) return;
      try {
        const res = await fetch(`/api/v1/ai/copilot-threads/${encodeURIComponent(tid)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ title: next.trim().slice(0, 80) }),
        });
        if (res.ok) await loadProfileAndThreads(histQuery, false);
      } catch {
        // ignore
      }
    },
    [histQuery, loadProfileAndThreads]
  );

  const deleteHistoryThread = useCallback(
    async (tid: string) => {
      try {
        const res = await fetch(`/api/v1/ai/copilot-threads/${encodeURIComponent(tid)}`, {
          method: "DELETE",
          credentials: "include",
        });
        if (res.ok) {
          if (threadIdRef.current === tid) {
            setThreadId(null);
            setTurns([]);
          }
          await loadProfileAndThreads(histQuery, false);
        }
      } catch {
        // ignore
      }
    },
    [histQuery, loadProfileAndThreads]
  );

  useEffect(() => {
    if (slashIndex >= slashItems.length) {
      setSlashIndex(0);
    }
  }, [slashIndex, slashItems.length]);

  // Close quick-prompt / slash / export popovers on outside click
  useEffect(() => {
    if (!popOpen && !slashOpen && exportTurnId == null) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if ((popOpen || slashOpen) && footRef.current && target && !footRef.current.contains(target)) {
        setPopOpen(false);
        setSlashDismissed(true);
      }
      if (exportTurnId != null && target && !target.closest(".ct-cop-toolbar")) {
        setExportTurnId(null);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [popOpen, slashOpen, exportTurnId]);

  // Sync body docking classes
  useEffect(() => {
    if (typeof document === "undefined") return;
    const active = Boolean(shellMeta && open);
    document.body.classList.toggle("ct-cop-docked", active);
    document.body.classList.toggle("ct-cop-wide", active && wide);
    return () => {
      document.body.classList.remove("ct-cop-docked", "ct-cop-wide");
    };
  }, [shellMeta, open, wide]);

  // Focus composer when opened
  useEffect(() => {
    if (open && shellMeta) {
      const id = window.setTimeout(() => {
        try {
          inputRef.current?.focus({ preventScroll: true });
        } catch {
          // ignore
        }
      }, 60);
      return () => window.clearTimeout(id);
    }
  }, [open, shellMeta]);

  // Autosize textarea
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
  }, [input]);

  // Global keyboard shortcuts: Ctrl/Cmd+J, Ctrl/Cmd+K & capture-phase Esc
  useEffect(() => {
    if (!shellMeta) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key.toLowerCase() === "j" || e.key.toLowerCase() === "k")) {
        e.preventDefault();
        if (typeof e.stopImmediatePropagation === "function") e.stopImmediatePropagation();
        toggle();
        return;
      }
      if (e.key === "Escape" && open) {
        if (slashOpen) {
          setSlashDismissed(true);
        } else if (memOpen) {
          setMemOpen(false);
        } else if (histOpen) {
          setHistOpen(false);
        } else if (popOpen) {
          setPopOpen(false);
        } else if (exportTurnId != null) {
          setExportTurnId(null);
        } else {
          setOpen(false);
        }
        e.stopPropagation();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [shellMeta, open, slashOpen, memOpen, histOpen, popOpen, exportTurnId, toggle, setOpen]);

  const routeCtx = useMemo(() => inferRouteContext(pathname), [pathname]);

  const contextChipLabel = useMemo(() => {
    if (!pageBinding) return "";
    if (pageBinding.mode === "staged") {
      const qs = pageBinding.getStagedQuestions ? pageBinding.getStagedQuestions() : [];
      return `Import \u00b7 ${qs.length} Qs`;
    }
    if (pageBinding.sectionName) {
      return `${pageBinding.examName ? `${pageBinding.examName} \u00b7 ` : ""}${pageBinding.sectionName}`;
    }
    return "";
  }, [pageBinding]);

  const buildPageContextPayload = useCallback(() => {
    const ctx: Record<string, unknown> = { ...routeCtx };
    if (pageBinding) {
      if (pageBinding.examId) ctx.exam_id = pageBinding.examId;
      if (pageBinding.sectionId) ctx.section_id = pageBinding.sectionId;
      if (pageBinding.examName) ctx.exam_name = pageBinding.examName;
      if (pageBinding.sectionName) ctx.section_name = pageBinding.sectionName;
      if (pageBinding.mode === "staged" && pageBinding.getStagedQuestions) {
        ctx.page_type = "import_exam";
        ctx.staged_questions = pageBinding.getStagedQuestions();
      } else if (pageBinding.mode === "live") {
        ctx.page_type = "exam_questions";
      }
    }
    return ctx;
  }, [routeCtx, pageBinding]);

  const loadWelcomePersonalization = useCallback(
    async (forceRefresh = false) => {
      if (!shellMeta) return;
      const ctx = buildPageContextPayload();
      const pageType = String(ctx.page_type || "dashboard");
      const examId = ctx.exam_id ? String(ctx.exam_id) : "";
      const pKey = `${pageType}:${examId}`;
      if (!forceRefresh && welcomeRef.current && welcomePageKeyRef.current === pKey) return;
      if (welcomeLoadingRef.current && !forceRefresh) return;
      welcomeLoadingRef.current = true;
      try {
        const localHour = new Date().getHours();
        const qs: string[] = [
          `local_hour=${encodeURIComponent(String(localHour))}`,
          `page_type=${encodeURIComponent(pageType)}`,
        ];
        if (examId) qs.push(`exam_id=${encodeURIComponent(examId)}`);
        if (forceRefresh) qs.push("refresh=1");
        const res = await fetch(`/api/v1/ai/copilot-welcome?${qs.join("&")}`, { credentials: "include" });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.ok) {
          setWelcome({
            greeting_lead: String(data.greeting_lead || "").trim(),
            greeting_name: String(data.greeting_name || "").trim(),
            starters: Array.isArray(data.starters) ? (data.starters as WelcomeStarter[]).slice(0, 4) : [],
            source: String(data.source || "local"),
          });
          welcomePageKeyRef.current = pKey;
        }
      } catch {
        // fallback stays active
      } finally {
        welcomeLoadingRef.current = false;
      }
    },
    [shellMeta, buildPageContextPayload]
  );

  // Load page-aware dynamic welcome when drawer opens on empty state or route changes
  useEffect(() => {
    if (!open || !shellMeta || turns.length > 0) return;
    void loadWelcomePersonalization(false);
  }, [open, shellMeta, turns.length, routeCtx.page_type, routeCtx.exam_id, pageBinding?.mode, pageBinding?.examId, loadWelcomePersonalization]);

  const patchTurn = useCallback((turnId: number, updater: (t: CopilotTurn) => CopilotTurn) => {
    setTurns((prev) => prev.map((t) => (t.id === turnId ? updater(t) : t)));
  }, []);

  /* ---- Progressive Soft-Edge Streaming Reveal ---- */
  const finishStreamImmediately = useCallback(
    (turnId: number) => {
      if (streamTimersRef.current[turnId]) {
        window.clearInterval(streamTimersRef.current[turnId]);
        delete streamTimersRef.current[turnId];
      }
      patchTurn(turnId, (t) => (t.streaming ? { ...t, streaming: false, visibleMd: t.reply_markdown } : t));
    },
    [patchTurn]
  );

  const startStreamReveal = useCallback(
    (turnId: number, fullMd: string) => {
      if (!fullMd || fullMd.length < 90 || prefersReducedMotion()) {
        patchTurn(turnId, (t) => ({ ...t, streaming: false, visibleMd: fullMd }));
        return;
      }
      if (streamTimersRef.current[turnId]) {
        window.clearInterval(streamTimersRef.current[turnId]);
      }
      const tokens = fullMd.split(/(\s+)/);
      let pos = 0;
      const step = Math.max(8, Math.ceil(tokens.length / 26));
      patchTurn(turnId, (t) => ({ ...t, streaming: true, visibleMd: "" }));
      streamTimersRef.current[turnId] = window.setInterval(() => {
        pos = Math.min(tokens.length, pos + step);
        const slice = tokens.slice(0, pos).join("");
        const done = pos >= tokens.length;
        if (done) {
          window.clearInterval(streamTimersRef.current[turnId]);
          delete streamTimersRef.current[turnId];
        }
        patchTurn(turnId, (t) => ({
          ...t,
          streaming: !done,
          visibleMd: done ? fullMd : slice,
        }));
        scrollToBottom();
      }, 22);
    },
    [patchTurn, scrollToBottom]
  );

  /* ---- Multimodal File / Photo Handling ---- */
  const handleFilesSelected = useCallback(async (fileList: FileList | File[]) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    if (pendingAttsRef.current.length >= MAX_ATTACHMENTS) {
      showCtToast(`You can attach up to ${MAX_ATTACHMENTS} files per message.`, "bad");
      return;
    }
    setPopOpen(false);
    setUploading(true);

    const nextList = [...pendingAttsRef.current];
    const slots = MAX_ATTACHMENTS - nextList.length;
    for (const file of files.slice(0, slots)) {
      try {
        const parsed = await parseFileForCopilotOnline(file);
        const testBytes = new Blob([JSON.stringify([...nextList, parsed])]).size;
        if (testBytes > MAX_ONLINE_ATTACHMENTS_BYTES) {
          showCtToast(`Adding "${file.name}" would exceed the 3.4 MB upload limit.`, "bad");
          continue;
        }
        nextList.push(parsed);
      } catch (err: unknown) {
        showCtToast((err as Error)?.message || "Could not process file.", "bad");
      }
    }
    setPendingAttachments(nextList);
    setUploading(false);
    try {
      inputRef.current?.focus({ preventScroll: true });
    } catch {
      // ignore
    }
  }, []);

  /* ---- Card State & Feedback Persistence ---- */
  const persistCardState = useCallback(
    (
      messageId: string | null | undefined,
      cardKind: "action" | "patch" | "input_card" | "plan_card",
      state: "applied" | "undone" | "cancelled",
      actionIndex = 0,
      msg = ""
    ) => {
      if (!messageId) return;
      void fetch("/api/v1/ai/copilot-feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          message_id: messageId,
          card_state: { card_kind: cardKind, state, action_index: actionIndex, message: msg },
        }),
      }).catch(() => {});
    },
    []
  );

  const postFeedbackToServer = useCallback(
    async (
      messageId: string | null | undefined,
      feedback: "" | "up" | "down",
      reasons: string[],
      comment: string
    ) => {
      if (!messageId) return;
      const ctx = buildPageContextPayload();
      try {
        await fetch("/api/v1/ai/copilot-feedback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            message_id: messageId,
            feedback,
            reasons: feedback === "down" ? reasons : [],
            comment: feedback === "down" ? comment : "",
            page_type: String(ctx.page_type || "dashboard"),
          }),
        });
      } catch {
        // ignore
      }
    },
    [buildPageContextPayload]
  );

  const handleFeedback = useCallback(
    async (turnId: number, val: "up" | "down") => {
      const turn = turnsRef.current.find((t) => t.id === turnId);
      if (!turn) return;
      const next: "" | "up" | "down" = turn.feedback === val ? "" : val;
      const nextReasons = next === "down" ? turn.feedbackReasons || [] : [];
      const nextComment = next === "down" ? turn.feedbackComment || "" : "";
      patchTurn(turnId, (t) => ({
        ...t,
        feedback: next,
        feedbackReasons: nextReasons,
        feedbackComment: nextComment,
        fbFormOpen: next === "down",
        fbSubmitted: false,
        fbSending: false,
      }));
      if (next === "down") scrollToBottom();
      await postFeedbackToServer(turn.messageId, next, nextReasons, nextComment);
      if (next === "up") showCtToast("Marked helpful. Thanks!", "ok");
    },
    [patchTurn, postFeedbackToServer, scrollToBottom]
  );

  const handleToggleFeedbackReason = useCallback(
    (turnId: number, reasonId: string) => {
      patchTurn(turnId, (t) => {
        const cur = Array.isArray(t.feedbackReasons) ? t.feedbackReasons : [];
        const exists = cur.includes(reasonId);
        const nextReasons = exists ? cur.filter((r) => r !== reasonId) : [...cur, reasonId];
        return { ...t, feedbackReasons: nextReasons };
      });
    },
    [patchTurn]
  );

  const handleChangeFeedbackComment = useCallback(
    (turnId: number, comment: string) => {
      patchTurn(turnId, (t) => ({ ...t, feedbackComment: comment.slice(0, 600) }));
    },
    [patchTurn]
  );

  const handleSkipDislikeDetails = useCallback(
    (turnId: number) => {
      patchTurn(turnId, (t) => ({ ...t, fbFormOpen: false, fbSubmitted: true }));
    },
    [patchTurn]
  );

  const handleEditDislikeDetails = useCallback(
    (turnId: number) => {
      patchTurn(turnId, (t) => ({ ...t, fbFormOpen: true }));
      scrollToBottom();
    },
    [patchTurn, scrollToBottom]
  );

  const handleSubmitDislikeDetails = useCallback(
    async (turnId: number) => {
      const turn = turnsRef.current.find((t) => t.id === turnId);
      if (!turn || turn.feedback !== "down") return;
      patchTurn(turnId, (t) => ({ ...t, fbSending: true }));
      await postFeedbackToServer(
        turn.messageId,
        "down",
        turn.feedbackReasons || [],
        String(turn.feedbackComment || "")
      );
      patchTurn(turnId, (t) => ({ ...t, fbSending: false, fbFormOpen: false, fbSubmitted: true }));
      showCtToast("Thanks! Feedback sent to CogniTara.", "ok");
    },
    [patchTurn, postFeedbackToServer]
  );

  const handleToggleSpeak = useCallback(
    (turn: CopilotTurn) => {
      if (!hasSpeechSupport()) return;
      if (speakingTurnId === turn.id) {
        stopSpeaking();
        return;
      }
      stopSpeaking();
      const text = stripMarkdownForSpeech(turn.reply_markdown || "");
      if (!text) return;
      try {
        const u = new window.SpeechSynthesisUtterance(text);
        u.rate = 1.02;
        u.onend = () => setSpeakingTurnId((cur) => (cur === turn.id ? null : cur));
        u.onerror = () => setSpeakingTurnId((cur) => (cur === turn.id ? null : cur));
        setSpeakingTurnId(turn.id);
        window.speechSynthesis.speak(u);
      } catch {
        setSpeakingTurnId(null);
      }
    },
    [speakingTurnId, stopSpeaking]
  );

  const fillComposerTemplate = useCallback((tpl: string) => {
    setPopOpen(false);
    setSlashDismissed(true);
    setInput(tpl);
    window.setTimeout(() => {
      try {
        const el = inputRef.current;
        if (el) {
          el.focus({ preventScroll: true });
          const endPos = tpl.length;
          el.setSelectionRange(endPos, endPos);
        }
      } catch {
        // ignore
      }
    }, 0);
  }, []);

  /* ---- Send Prompt / Regenerate ---- */
  const sendPrompt = useCallback(
    async (rawText: string, regenTurn?: CopilotTurn) => {
      const atts = regenTurn ? [] : pendingAttsRef.current.slice();
      let clean = expandSlashPrompt(String(rawText || "").trim());
      if (!clean && atts.length) clean = "Extract questions from the attached file.";
      if ((!clean && !atts.length) || busyRef.current || !shellMeta) return;

      stopSpeaking();
      setPopOpen(false);
      setSlashDismissed(true);
      setExportTurnId(null);
      if (!regenTurn) {
        setInput("");
        setPendingAttachments([]);
      }

      const history: Array<{ role: "user" | "assistant"; content: string }> = [];
      turnsRef.current
        .filter((t) => t.status === "ready" && (!regenTurn || t.id !== regenTurn.id))
        .slice(-10)
        .forEach((t) => {
          history.push({ role: "user", content: t.prompt });
          if (t.reply_markdown) {
            history.push({ role: "assistant", content: String(t.reply_markdown).slice(0, 1200) });
          }
        });

      let turnId: number;
      if (regenTurn) {
        turnId = regenTurn.id;
        if (streamTimersRef.current[turnId]) {
          window.clearInterval(streamTimersRef.current[turnId]);
          delete streamTimersRef.current[turnId];
        }
        patchTurn(turnId, (t) => ({
          ...t,
          status: "thinking",
          statusLabel: "Regenerating...",
          steps: [],
          reply_markdown: "",
          visibleMd: "",
          streaming: false,
          closing_question: "",
          tool_trace: [],
          question_patch: null,
          actions: [],
          input_card: null,
          inputValues: {},
          inputCardState: "pending",
          inputCardMsg: "",
          inputCardError: "",
          inputCardHref: undefined,
          inputCardUndo: null,
          plan_card: null,
          planState: "pending",
          planMsg: "",
          planError: "",
          planHref: undefined,
          planUndo: null,
          visual_blocks: [],
          printable_card: null,
          memory_events: [],
          post_followups: [],
          followup_mode: "none",
          followups: [],
          feedback: "",
          feedbackReasons: [],
          feedbackComment: "",
          fbFormOpen: false,
          fbSubmitted: false,
          fbSending: false,
          error: "",
          historical: false,
        }));
      } else {
        turnId = ++seqRef.current;
        const newTurn: CopilotTurn = {
          id: turnId,
          messageId: null,
          prompt: clean,
          attachmentsMeta: atts.map((a) => ({ kind: a.kind, filename: a.filename })),
          status: "thinking",
          statusLabel: atts.length ? "Reading your upload..." : "Thinking...",
          reply_markdown: "",
          visibleMd: "",
          streaming: false,
          closing_question: "",
          tool_trace: [],
          actions: [],
          input_card: null,
          inputValues: {},
          inputCardState: "pending",
          inputCardMsg: "",
          inputCardError: "",
          inputCardHref: undefined,
          inputCardUndo: null,
          plan_card: null,
          planState: "pending",
          planMsg: "",
          planError: "",
          planHref: undefined,
          planUndo: null,
          visual_blocks: [],
          printable_card: null,
          memory_events: [],
          post_followups: [],
          followup_mode: "none",
          followups: [],
          feedback: "",
          feedbackReasons: [],
          feedbackComment: "",
          fbFormOpen: false,
          fbSubmitted: false,
          fbSending: false,
          historical: false,
        };
        setTurns((prev) => [...prev, newTurn]);
      }

      busyRef.current = true;
      setBusy(true);
      setEmblemState("thinking");
      scrollToBottom();

      const ctrl = new AbortController();
      abortRef.current = ctrl;

      const applyDonePayload = (payload: Record<string, unknown>) => {
        if (!payload || payload.ok === false) {
          patchTurn(turnId, (t) => ({
            ...t,
            status: "error",
            error: String(payload?.message || "Copilot could not complete that request."),
          }));
          return;
        }
        const qp = (payload.question_patch as QuestionPatchData | null) || null;
        const proposedRaw = Array.isArray(payload.proposed_actions)
          ? (payload.proposed_actions as Array<Record<string, unknown>>)
          : [];
        const actions: ActionItem[] = proposedRaw.map((a) => ({
          action_type: String(a.action_type || ""),
          title: String(a.title || a.action_type || "Confirm action"),
          details: Array.isArray(a.details) ? a.details.map(String) : [],
          cautionary: Boolean(a.cautionary),
          reversible: Boolean(a.reversible),
          params: (a.params as Record<string, unknown>) || {},
          state: "pending",
        }));

        const rawInputCard = (payload.input_card as InputCardData | null) || null;
        const rawPlanCard = (payload.plan_card as PlanCardData | null) || null;
        const initVals: Record<string, string> = {};
        if (rawInputCard && Array.isArray(rawInputCard.fields)) {
          rawInputCard.fields.forEach((f) => {
            if (f && f.name) initVals[f.name] = f.value != null ? String(f.value) : "";
          });
        }
        const visualBlocks = Array.isArray(payload.visual_blocks) ? (payload.visual_blocks as VisualBlockData[]) : [];
        const printableCard = (payload.printable_card as PrintableCardData | null) || null;
        const memoryEvents = Array.isArray(payload.memory_events) ? (payload.memory_events as MemoryEventItem[]) : [];

        const replyMd = String(payload.reply_markdown || "");
        const nextThreadId = payload.thread_id ? String(payload.thread_id) : null;
        const nextThreadTitle = payload.thread_title ? String(payload.thread_title).trim() : "";
        const nextMsgId = payload.message_id ? String(payload.message_id) : null;
        const normF = normalizeTurnFollowups(payload.followups, payload.followup_mode);
        if (nextThreadId) setThreadId(nextThreadId);
        if (nextThreadId && nextThreadTitle) {
          setThreads((prev) =>
            prev.map((th) => (th.id === nextThreadId ? { ...th, title: nextThreadTitle } : th))
          );
        }

        patchTurn(turnId, (t) => ({
          ...t,
          messageId: nextMsgId || t.messageId,
          status: "ready",
          reply_markdown: replyMd,
          visibleMd: replyMd,
          streaming: false,
          closing_question: String(payload.closing_question || ""),
          tool_trace: Array.isArray(payload.tool_trace) ? (payload.tool_trace as ToolTraceItem[]) : [],
          question_patch: qp,
          patchState: qp && Array.isArray(qp.ops) && qp.ops.length ? "pending" : undefined,
          selected: qp && Array.isArray(qp.ops) ? qp.ops.map(() => true) : undefined,
          targetChoice: isUploadAddPatch(qp) ? buildDefaultTargetChoice(qp, profileRef.current) : null,
          actions,
          input_card: rawInputCard,
          inputValues: initVals,
          inputCardState: rawInputCard ? "pending" : undefined,
          inputCardError: "",
          inputCardMsg: "",
          inputCardHref: undefined,
          inputCardUndo: null,
          plan_card: rawPlanCard,
          planState: rawPlanCard && Array.isArray(rawPlanCard.steps) && rawPlanCard.steps.length ? "pending" : undefined,
          planError: "",
          planMsg: "",
          planHref: undefined,
          planUndo: null,
          visual_blocks: visualBlocks,
          printable_card: printableCard,
          memory_events: memoryEvents,
          post_followups: [],
          followup_mode: normF.mode,
          followups: normF.items,
        }));

        startStreamReveal(turnId, replyMd);
        void loadProfileAndThreads(histQuery, false);
        if (memoryEvents.length && memOpen) {
          void loadMemories();
        }

        setEmblemState("done");
        window.setTimeout(() => {
          if (!busyRef.current) setEmblemState("idle");
        }, 900);
      };

      try {
        const reqBody: Record<string, unknown> = {
          message: clean,
          history,
          page_context: buildPageContextPayload(),
          thread_id: threadIdRef.current || undefined,
          regenerate_message_id: regenTurn?.messageId || undefined,
        };
        if (atts.length) reqBody.attachments = atts;

        const res = await fetch("/api/v1/ai/copilot-agent", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/x-ndjson, application/json",
          },
          credentials: "include",
          signal: ctrl.signal,
          body: JSON.stringify(reqBody),
        });

        const ct = (res.headers.get("content-type") || "").toLowerCase();
        if (ct.includes("application/x-ndjson") && res.body && res.body.getReader) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buf = "";
          let gotDone = false;

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            const lines = buf.split("\n");
            buf = lines.pop() || "";
            for (const rawLine of lines) {
              const trimmed = rawLine.trim();
              if (!trimmed) continue;
              let ev: Record<string, unknown>;
              try {
                ev = JSON.parse(trimmed);
              } catch {
                continue;
              }
              if (ev.event === "status" && ev.label) {
                const lbl = String(ev.label);
                patchTurn(turnId, (t) => {
                  const prev = t.statusLabel;
                  const steps =
                    prev && prev !== lbl && prev !== "Thinking..."
                      ? [...(t.steps || []), prev].slice(-4)
                      : t.steps || [];
                  return { ...t, statusLabel: lbl, steps };
                });
              } else if (ev.event === "done") {
                gotDone = true;
                applyDonePayload((ev.payload as Record<string, unknown>) || {});
              } else if (ev.event === "error") {
                gotDone = true;
                patchTurn(turnId, (t) => ({
                  ...t,
                  status: "error",
                  error: String(ev.message || "Copilot request failed."),
                }));
              }
            }
          }

          if (buf.trim() && !gotDone) {
            try {
              const lastEv = JSON.parse(buf.trim());
              if (lastEv.event === "done") {
                gotDone = true;
                applyDonePayload((lastEv.payload as Record<string, unknown>) || {});
              } else if (lastEv.event === "error") {
                gotDone = true;
                patchTurn(turnId, (t) => ({
                  ...t,
                  status: "error",
                  error: String(lastEv.message || "Copilot request failed."),
                }));
              }
            } catch {
              // ignore trailing partial JSON
            }
          }

          if (!gotDone) {
            patchTurn(turnId, (t) => ({
              ...t,
              status: "error",
              error: "Stream ended unexpectedly.",
            }));
          }
        } else {
          const json = await res.json().catch(() => null);
          if (!res.ok || !json) {
            patchTurn(turnId, (t) => ({
              ...t,
              status: "error",
              error: String(json?.message || `Request failed (${res.status}).`),
            }));
          } else {
            applyDonePayload(json);
          }
        }
      } catch (err: unknown) {
        if ((err as Error)?.name === "AbortError") {
          patchTurn(turnId, (t) => ({ ...t, status: "stopped" }));
        } else {
          patchTurn(turnId, (t) => ({
            ...t,
            status: "error",
            error: (err as Error)?.message || "Network error contacting Copilot.",
          }));
        }
      } finally {
        busyRef.current = false;
        abortRef.current = null;
        setBusy(false);
        setEmblemState((prev) => (prev === "thinking" ? "idle" : prev));
        scrollToBottom();
      }
    },
    [
      shellMeta,
      stopSpeaking,
      buildPageContextPayload,
      patchTurn,
      scrollToBottom,
      setBusy,
      setEmblemState,
      startStreamReveal,
      loadProfileAndThreads,
      histQuery,
      memOpen,
      loadMemories,
    ]
  );

  const applySlashChoice = useCallback(
    (item: SlashCommandItem | undefined) => {
      if (!item) return;
      setSlashDismissed(true);
      setPopOpen(false);
      if (item.mode === "send") {
        setInput("");
        void sendPrompt(item.prompt || item.cmd);
      } else {
        fillComposerTemplate(item.template || `${item.cmd} `);
      }
    },
    [sendPrompt, fillComposerTemplate]
  );

  // Consume openWithPrompt requests (from StagedQuestionCopilotBar or page buttons)
  useEffect(() => {
    if (!open || !pendingPrompt || !shellMeta || busyRef.current) return;
    const p = pendingPrompt;
    consumePendingPrompt();
    void sendPrompt(p);
  }, [open, pendingPrompt, shellMeta, consumePendingPrompt, sendPrompt]);

  const stopGeneration = useCallback(() => {
    if (abortRef.current) {
      try {
        abortRef.current.abort();
      } catch {
        // ignore
      }
    }
  }, []);

  const startNewChat = useCallback(() => {
    stopGeneration();
    stopSpeaking();
    clearAllStreamTimers();
    setThreadId(null);
    setTurns([]);
    setPendingAttachments([]);
    setPopOpen(false);
    setHistOpen(false);
    setMemOpen(false);
    setExportTurnId(null);
    setWelcomeRot((r) => r + 1);
    void loadWelcomePersonalization(true);
    try {
      inputRef.current?.focus();
    } catch {
      // ignore
    }
  }, [stopGeneration, stopSpeaking, clearAllStreamTimers, loadWelcomePersonalization]);

  const EXAM_REFRESH_ACTIONS = useMemo(
    () =>
      new Set([
        "create_exam",
        "duplicate_exam",
        "delete_exam",
        "rename_exam",
        "add_exam_section",
        "rename_exam_section",
        "delete_exam_section",
        "toggle_exam_active",
        "bulk_toggle_exams",
        "publish_exam",
        "unpublish_exam",
        "create_ce_exam",
        "update_ce_exam_settings",
        "toggle_ce_exam_active",
        "delete_ce_exam",
        "add_ce_section",
        "update_ce_section",
        "delete_ce_section",
        "insert_ce_questions",
        "bulk_edit_ce_questions",
      ]),
    []
  );

  /* ---- Inline Quick-Form (input_card) Submit & Undo ---- */
  const handleSubmitInputCard = useCallback(
    async (turnId: number, isUndo = false) => {
      const turn = turnsRef.current.find((t) => t.id === turnId);
      const card = turn?.input_card;
      if (!turn || !card || turn.historical) return;
      if (!isUndo && turn.inputCardState === "running") return;
      if (isUndo && !turn.inputCardUndo) return;

      const cardRec = card as unknown as Record<string, unknown>;
      const hiddenP =
        cardRec.hidden_params && typeof cardRec.hidden_params === "object"
          ? (cardRec.hidden_params as Record<string, unknown>)
          : {};
      const params: Record<string, unknown> = { ...hiddenP, ...(card.preset_params || {}) };
      if (!isUndo) {
        const vals = turn.inputValues || {};
        for (const f of card.fields || []) {
          const fname = String(f.name || "");
          if (!fname) continue;
          const rawVal = Object.prototype.hasOwnProperty.call(vals, fname)
            ? vals[fname]
            : f.value != null
            ? String(f.value)
            : "";
          const trimmed = String(rawVal ?? "").trim();
          if (f.required && !trimmed) {
            patchTurn(turnId, (t) => ({ ...t, inputCardError: `Please fill in ${f.label || fname}.` }));
            return;
          }
          if (trimmed !== "") {
            if (f.type === "number") {
              const num = Number(trimmed);
              if (Number.isNaN(num)) {
                patchTurn(turnId, (t) => ({ ...t, inputCardError: `${f.label || fname} must be a valid number.` }));
                return;
              }
              params[fname] = num;
            } else {
              params[fname] = trimmed;
            }
          }
        }
      }

      patchTurn(turnId, (t) => ({
        ...t,
        inputCardState: isUndo ? t.inputCardState : "running",
        inputCardError: "",
      }));

      try {
        const res = await fetch("/api/v1/ai/copilot-execute", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            action_type: card.action_type,
            params: isUndo ? {} : params,
            undo: isUndo,
            undo_payload: isUndo ? turn.inputCardUndo || {} : {},
            message_id: turn.messageId || undefined,
            thread_id: threadIdRef.current || undefined,
            card_kind: "input_card",
            action_index: 0,
          }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.ok) {
          throw new Error(json?.message || (isUndo ? "Could not undo action." : "Action failed."));
        }
        const postF =
          !isUndo && Array.isArray(json.post_followups) && json.post_followups.length
            ? normalizeTurnFollowups(json.post_followups, "cards").items
            : null;
        patchTurn(turnId, (t) => ({
          ...t,
          inputCardState: isUndo ? "undone" : "done",
          inputCardMsg: String(json.message || (isUndo ? "Action undone." : "Done.")),
          inputCardError: "",
          inputCardHref: isUndo ? undefined : safeRelativeHref(json.href) || undefined,
          inputCardUndo: isUndo ? null : (json.undo_payload as Record<string, unknown> | null) || null,
          post_followups: postF || t.post_followups || [],
        }));
        if (!isUndo && (json.created_exam_id || json.created_ce_exam_id)) {
          prependAccessibleExam({ ...(params as Record<string, unknown>), ...(json as Record<string, unknown>) });
        }
        showCtToast(String(json.message || (isUndo ? "Action undone." : "Action completed.")), "ok");
        if (EXAM_REFRESH_ACTIONS.has(card.action_type)) {
          setWelcome(null);
          welcomePageKeyRef.current = "";
          void loadProfileAndThreads(histQuery, true);
        }
        router.refresh();
      } catch (err: unknown) {
        const msg = (err as Error)?.message || "Could not complete action.";
        patchTurn(turnId, (t) => ({
          ...t,
          inputCardState: isUndo ? t.inputCardState : "pending",
          inputCardError: isUndo ? t.inputCardError : msg,
        }));
        showCtToast(msg, "bad");
      }
    },
    [patchTurn, router, loadProfileAndThreads, histQuery, EXAM_REFRESH_ACTIONS, prependAccessibleExam]
  );

  /* ---- Multi-Step Autonomous Plan Card (execute_plan + Undo All) ---- */
  const handleRunPlanCard = useCallback(
    async (turnId: number, isUndo = false) => {
      const turn = turnsRef.current.find((t) => t.id === turnId);
      const plan = turn?.plan_card;
      if (!turn || !plan || turn.historical) return;
      if (!isUndo && turn.planState === "running") return;
      if (isUndo && !turn.planUndo) return;

      patchTurn(turnId, (t) => ({
        ...t,
        planState: isUndo ? t.planState : "running",
        planError: "",
      }));

      try {
        const res = await fetch("/api/v1/ai/copilot-execute", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            action_type: "execute_plan",
            params: isUndo ? {} : { title: plan.title || "Execution plan", steps: plan.steps || [] },
            undo: isUndo,
            undo_payload: isUndo ? turn.planUndo || {} : {},
            message_id: turn.messageId || undefined,
            thread_id: threadIdRef.current || undefined,
            card_kind: "plan_card",
            action_index: 0,
          }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.ok) {
          throw new Error(json?.message || (isUndo ? "Could not undo plan." : "Plan execution failed."));
        }
        const postF =
          !isUndo && Array.isArray(json.post_followups) && json.post_followups.length
            ? normalizeTurnFollowups(json.post_followups, "cards").items
            : null;
        patchTurn(turnId, (t) => ({
          ...t,
          planState: isUndo ? "undone" : "done",
          planMsg: String(json.message || (isUndo ? "Plan undone." : "All plan steps completed.")),
          planError: "",
          planHref: isUndo ? undefined : safeRelativeHref(json.href) || undefined,
          planUndo: isUndo ? null : (json.undo_payload as Record<string, unknown> | null) || null,
          post_followups: postF || t.post_followups || [],
        }));
        if (!isUndo && (json.created_exam_id || json.created_ce_exam_id)) {
          prependAccessibleExam(json as Record<string, unknown>);
        }
        showCtToast(String(json.message || (isUndo ? "Plan undone." : "Plan completed.")), "ok");
        setWelcome(null);
        welcomePageKeyRef.current = "";
        void loadProfileAndThreads(histQuery, true);
        if (pageBinding?.mode === "live" && pageBinding.onReloadQuestions) {
          await pageBinding.onReloadQuestions();
        } else {
          router.refresh();
        }
      } catch (err: unknown) {
        const msg = (err as Error)?.message || "Could not execute plan.";
        patchTurn(turnId, (t) => ({
          ...t,
          planState: isUndo ? t.planState : "pending",
          planError: isUndo ? t.planError : msg,
        }));
        showCtToast(msg, "bad");
      }
    },
    [patchTurn, router, loadProfileAndThreads, histQuery, pageBinding, prependAccessibleExam]
  );

  /* ---- Confirmed Action Execute & Undo ---- */
  const handleConfirmAction = useCallback(
    async (turnId: number, actionIdx: number) => {
      const turn = turnsRef.current.find((t) => t.id === turnId);
      const act = turn?.actions[actionIdx];
      if (!turn || !act || act.state === "running" || turn.historical) return;

      patchTurn(turnId, (t) => ({
        ...t,
        actions: t.actions.map((a, idx) => (idx === actionIdx ? { ...a, state: "running", errorMsg: "" } : a)),
      }));

      try {
        const actParams: Record<string, unknown> = { ...(act.params || {}) };
        if (
          (act.action_type === "attach_question_diagram" || act.action_type === "attach_ce_question_diagram") &&
          typeof actParams.diagram_svg === "string" &&
          actParams.diagram_svg &&
          !actParams.image_data
        ) {
          const pngUri = await rasterizeSvgToPngDataUri(actParams.diagram_svg);
          if (pngUri) {
            actParams.image_data = pngUri;
            delete actParams.diagram_svg;
          }
        }
        const res = await fetch("/api/v1/ai/copilot-execute", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            action_type: act.action_type,
            params: actParams,
            message_id: turn.messageId || undefined,
            thread_id: threadIdRef.current || undefined,
            card_kind: "action",
            action_index: actionIdx,
          }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.ok) {
          throw new Error(json?.message || "Action failed.");
        }
        const resultMeta =
          json.created_exam_id || json.created_exam_name || json.created_ce_exam_id
            ? {
                created_exam_id: json.created_exam_id,
                created_ce_exam_id: json.created_ce_exam_id,
                created_exam_name: json.created_exam_name || json.ce_exam_name,
                created_section_id: json.created_section_id || json.created_ce_section_id,
                created_section_name: json.created_section_name || json.section_name,
              }
            : null;
        if (json.created_exam_id || json.created_ce_exam_id) {
          prependAccessibleExam({ ...(actParams as Record<string, unknown>), ...(json as Record<string, unknown>) });
        }
        const postF =
          Array.isArray(json.post_followups) && json.post_followups.length
            ? normalizeTurnFollowups(json.post_followups, "cards").items
            : null;
        patchTurn(turnId, (t) => ({
          ...t,
          actions: t.actions.map((a, idx) =>
            idx === actionIdx
              ? {
                  ...a,
                  state: "done",
                  resultMsg: String(json.message || "Done."),
                  resultMeta: resultMeta || a.resultMeta || null,
                  undo_payload: (json.undo_payload as Record<string, unknown> | null) || null,
                  href: safeRelativeHref(json.href) || undefined,
                }
              : a
          ),
          post_followups: postF || t.post_followups || [],
        }));
        showCtToast(String(json.message || "Action completed."), "ok");
        if (EXAM_REFRESH_ACTIONS.has(act.action_type)) {
          setWelcome(null);
          welcomePageKeyRef.current = "";
          void loadProfileAndThreads(histQuery, true);
        }
        router.refresh();
      } catch (err: unknown) {
        const msg = (err as Error)?.message || "Could not complete action.";
        patchTurn(turnId, (t) => ({
          ...t,
          actions: t.actions.map((a, idx) => (idx === actionIdx ? { ...a, state: "pending", errorMsg: msg } : a)),
        }));
        showCtToast(msg, "bad");
      }
    },
    [patchTurn, router, loadProfileAndThreads, histQuery, EXAM_REFRESH_ACTIONS, prependAccessibleExam]
  );

  const handleUndoAction = useCallback(
    async (turnId: number, actionIdx: number) => {
      const turn = turnsRef.current.find((t) => t.id === turnId);
      const act = turn?.actions[actionIdx];
      if (!turn || !act || !act.undo_payload || turn.historical) return;

      try {
        const res = await fetch("/api/v1/ai/copilot-execute", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            action_type: act.action_type,
            undo: true,
            undo_payload: act.undo_payload,
            message_id: turn.messageId || undefined,
            thread_id: threadIdRef.current || undefined,
            card_kind: "action",
            action_index: actionIdx,
          }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.ok) throw new Error(json?.message || "Could not undo action.");
        patchTurn(turnId, (t) => ({
          ...t,
          actions: t.actions.map((a, idx) =>
            idx === actionIdx
              ? {
                  ...a,
                  state: "undone",
                  resultMsg: String(json.message || "Action undone."),
                  undo_payload: null,
                }
              : a
          ),
        }));
        showCtToast(String(json.message || "Action undone."), "ok");
        if (EXAM_REFRESH_ACTIONS.has(act.action_type)) {
          setWelcome(null);
          welcomePageKeyRef.current = "";
          void loadProfileAndThreads(histQuery, true);
        }
        router.refresh();
      } catch (err: unknown) {
        showCtToast((err as Error)?.message || "Undo failed.", "bad");
      }
    },
    [patchTurn, router, loadProfileAndThreads, histQuery, EXAM_REFRESH_ACTIONS]
  );

  /* ---- Question Patch Apply & Undo (Staged OR Upload-Add OR Live Section) ---- */
  const handleApplyPatch = useCallback(
    async (turnId: number) => {
      const turn = turnsRef.current.find((t) => t.id === turnId);
      const qp = turn?.question_patch;
      if (!turn || !qp || !qp.ops?.length || turn.historical) return;
      const isCe = isCeExamPatch(qp, profileRef.current, shellMeta?.role);

      const selArr = turn.selected || qp.ops.map(() => true);
      const selectedSet = new Set<number>();
      selArr.forEach((on, idx) => {
        if (on) selectedSet.add(idx);
      });
      if (!selectedSet.size) return;

      // Path 1: Staged import preview mode
      if (qp.target_mode === "staged" && pageBinding?.mode === "staged" && pageBinding.applyStagedOps) {
        const res = pageBinding.applyStagedOps(qp.ops, selectedSet, qp.verifications || []);
        patchTurn(turnId, (t) => ({
          ...t,
          patchState: "applied",
          doneMsg: res.message,
          patchUndo: res.undoSnapshot ? { mode: "staged", snapshot: res.undoSnapshot } : null,
        }));
        persistCardState(turn.messageId, "patch", "applied", 0, res.message);
        showCtToast(res.message, "ok");
        return;
      }

      // Path 2: Extracted / generated / bank questions -> atomic insert_questions_to_exam OR insert_ce_questions
      if (isUploadAddPatch(qp)) {
        const tc = turn.targetChoice || buildDefaultTargetChoice(qp, profileRef.current, shellMeta?.role);
        const insertActionType = isCe ? "insert_ce_questions" : "insert_questions_to_exam";
        const selectedQs: Array<Record<string, unknown>> = [];
        for (let idx = 0; idx < qp.ops.length; idx++) {
          if (!selectedSet.has(idx)) continue;
          const op = qp.ops[idx];
          if (op.op === "add" && op.question) {
            const qCopy: Record<string, unknown> = { ...(op.question as unknown as Record<string, unknown>) };
            if (typeof qCopy.diagram_svg === "string" && qCopy.diagram_svg && !qCopy.image_data) {
              const pngUri = await rasterizeSvgToPngDataUri(qCopy.diagram_svg);
              if (pngUri) qCopy.image_data = pngUri;
            }
            delete qCopy.diagram_svg;
            selectedQs.push(qCopy);
          }
        }
        if (!selectedQs.length) {
          showCtToast("Select at least one question to add.", "warn");
          return;
        }
        const params: Record<string, unknown> = { questions: selectedQs };
        if (
          qp.passage_group &&
          (qp.passage_group.group_name ||
            qp.passage_group.title ||
            qp.passage_group.group_content ||
            qp.passage_group.passage ||
            qp.passage_group.content)
        ) {
          params.passage_group = qp.passage_group;
        }
        if (tc.examId === "__new__") {
          if (!tc.newName.trim()) {
            showCtToast(isCe ? "Enter a name for the new Common Entrance exam." : "Enter a name for the new exam.", "bad");
            return;
          }
          if (isCe) {
            params.create_ce_exam = {
              name: tc.newName.trim(),
              target_class: tc.newClass.trim() || "JSS 1",
              duration: Number(tc.newDuration || 60),
              passing_score: Number(tc.newPassMark || 50),
            };
          } else {
            params.create_exam = {
              name: tc.newName.trim(),
              class_name: tc.newClass.trim() || "SS 1",
              duration: Number(tc.newDuration || 45),
              subject_tag: tc.newSubject.trim() || "General",
            };
          }
        } else if (isCe) {
          params.ce_exam_id = Number(tc.examId);
          if (tc.sectionId) params.section_id = Number(tc.sectionId);
        } else {
          params.exam_id = Number(tc.examId);
          if (tc.sectionId) params.section_id = Number(tc.sectionId);
        }

        patchTurn(turnId, (t) => ({ ...t, patchState: "applying" }));
        try {
          const res = await fetch("/api/v1/ai/copilot-execute", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({
              action_type: insertActionType,
              params,
              undo: false,
              undo_payload: {},
              message_id: turn.messageId || undefined,
              thread_id: threadIdRef.current || undefined,
              card_kind: "patch",
            }),
          });
          const json = await res.json().catch(() => null);
          if (!res.ok || !json?.ok) throw new Error(json?.message || "Could not add questions.");
          const doneMsg = String(json.message || "Added questions.");
          const postF =
            Array.isArray(json.post_followups) && json.post_followups.length
              ? normalizeTurnFollowups(json.post_followups, "cards").items
              : null;
          patchTurn(turnId, (t) => ({
            ...t,
            patchState: "applied",
            doneMsg,
            patchHref: safeRelativeHref(json.href) || undefined,
            patchUndo: json.undo_payload
              ? { mode: "insert", actionType: insertActionType, payload: json.undo_payload as Record<string, unknown> }
              : null,
            post_followups: postF || t.post_followups || [],
          }));
          if (json.created_exam_id || json.created_ce_exam_id) {
            prependAccessibleExam({ target_class: tc.newClass, ...(json as Record<string, unknown>) });
          }
          showCtToast(doneMsg, "ok");
          void loadProfileAndThreads(histQuery, true);
          if (pageBinding?.mode === "live" && pageBinding.onReloadQuestions) {
            await pageBinding.onReloadQuestions();
          } else {
            router.refresh();
          }
        } catch (err: unknown) {
          patchTurn(turnId, (t) => ({ ...t, patchState: "pending" }));
          showCtToast((err as Error)?.message || "Failed to add questions.", "bad");
        }
        return;
      }

      // Path 3A: Common Entrance live question edits via bulk_edit_ce_questions (apply_patch)
      const targetExamId = Number(qp.target_exam_id || pageBinding?.examId || 0);
      const targetSectionId = qp.target_section_id ?? pageBinding?.sectionId ?? null;
      if (!targetExamId) {
        showCtToast(isCe ? "No target Common Entrance exam found." : "No target exam found for this question patch.", "bad");
        return;
      }

      const updates: Array<{ local_id: number; patch: Record<string, unknown> }> = [];
      const removeIds: number[] = [];
      const additions: Array<Record<string, unknown>> = [];

      qp.ops.forEach((op: CopilotOp, idx: number) => {
        if (!selectedSet.has(idx)) return;
        if (op.op === "update" && op.id) {
          updates.push({ local_id: Number(op.id), patch: op.patch as Record<string, unknown> });
        } else if (op.op === "remove" && op.id) {
          removeIds.push(Number(op.id));
        } else if (op.op === "add" && op.question) {
          additions.push({ ...op.question, section_local_id: targetSectionId });
        }
      });

      if (!updates.length && !removeIds.length && !additions.length) {
        showCtToast("No applicable question IDs in the selected changes.", "warn");
        return;
      }

      patchTurn(turnId, (t) => ({ ...t, patchState: "applying" }));

      if (isCe) {
        try {
          const ceRes = await fetch("/api/v1/ai/copilot-execute", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({
              action_type: "bulk_edit_ce_questions",
              params: {
                ce_exam_id: targetExamId,
                section_id: targetSectionId ? Number(targetSectionId) : undefined,
                operation: "apply_patch",
                updates,
                remove_ids: removeIds,
                additions,
              },
              undo: false,
              undo_payload: {},
              message_id: turn.messageId || undefined,
              thread_id: threadIdRef.current || undefined,
              card_kind: "patch",
            }),
          });
          const ceJson = await ceRes.json().catch(() => null);
          if (!ceRes.ok || !ceJson?.ok) throw new Error(ceJson?.message || "Could not save Common Entrance changes.");
          const ceDoneMsg = String(ceJson.message || "Saved Common Entrance question changes.");
          patchTurn(turnId, (t) => ({
            ...t,
            patchState: "applied",
            doneMsg: ceDoneMsg,
            patchHref: safeRelativeHref(ceJson.href) || undefined,
            patchUndo: ceJson.undo_payload ? { mode: "ce_live", payload: ceJson.undo_payload as Record<string, unknown> } : null,
          }));
          persistCardState(turn.messageId, "patch", "applied", 0, ceDoneMsg);
          showCtToast(ceDoneMsg, "ok");
          router.refresh();
        } catch (err: unknown) {
          patchTurn(turnId, (t) => ({ ...t, patchState: "pending" }));
          showCtToast((err as Error)?.message || "Could not apply Common Entrance changes.", "bad");
        }
        return;
      }

      // Path 3B: Regular Teacher exam live section edits
      try {
        const res = await fetch(`/api/v1/portal/exams/${targetExamId}/questions/bulk`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            section_local_id: targetSectionId,
            updates,
            remove_ids: removeIds,
            additions,
          }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.ok) throw new Error(json?.message || "Could not save changes.");

        const doneMsg = String(json.message || "Saved question changes.");
        patchTurn(turnId, (t) => ({
          ...t,
          patchState: "applied",
          doneMsg,
          patchUndo: json.undo_payload
            ? { mode: "live", examId: targetExamId, payload: json.undo_payload as LiveUndoPayload }
            : null,
        }));
        persistCardState(turn.messageId, "patch", "applied", 0, doneMsg);
        showCtToast(doneMsg, "ok");

        if (pageBinding?.mode === "live" && pageBinding.examId === targetExamId && pageBinding.onReloadQuestions) {
          await pageBinding.onReloadQuestions();
        } else {
          router.refresh();
        }
      } catch (err: unknown) {
        patchTurn(turnId, (t) => ({ ...t, patchState: "pending" }));
        showCtToast((err as Error)?.message || "Could not apply changes.", "bad");
      }
    },
    [pageBinding, patchTurn, persistCardState, loadProfileAndThreads, histQuery, router, shellMeta, prependAccessibleExam]
  );

  const handleUndoPatch = useCallback(
    async (turnId: number) => {
      const turn = turnsRef.current.find((t) => t.id === turnId);
      const undo = turn?.patchUndo;
      if (!turn || !undo || turn.historical) return;

      if (undo.mode === "staged") {
        if (pageBinding?.mode === "staged" && pageBinding.undoStagedSnapshot) {
          const msg = pageBinding.undoStagedSnapshot(undo.snapshot);
          patchTurn(turnId, (t) => ({ ...t, patchState: "undone", patchUndo: null }));
          persistCardState(turn.messageId, "patch", "undone", 0, msg);
          showCtToast(msg, "ok");
        }
        return;
      }

      if (undo.mode === "insert") {
        try {
          const res = await fetch("/api/v1/ai/copilot-execute", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({
              action_type: undo.actionType || "insert_questions_to_exam",
              params: {},
              undo: true,
              undo_payload: undo.payload,
              message_id: turn.messageId || undefined,
              thread_id: threadIdRef.current || undefined,
              card_kind: "patch",
            }),
          });
          const json = await res.json().catch(() => null);
          if (!res.ok || !json?.ok) throw new Error(json?.message || "Could not undo added questions.");
          const msg = String(json.message || "Removed inserted questions.");
          patchTurn(turnId, (t) => ({ ...t, patchState: "undone", patchUndo: null, patchHref: undefined, doneMsg: msg }));
          showCtToast(msg, "ok");
          if (pageBinding?.mode === "live" && pageBinding.onReloadQuestions) {
            await pageBinding.onReloadQuestions();
          } else {
            router.refresh();
          }
        } catch (err: unknown) {
          showCtToast((err as Error)?.message || "Undo failed.", "bad");
        }
        return;
      }

      if (undo.mode === "ce_live") {
        try {
          const res = await fetch("/api/v1/ai/copilot-execute", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({
              action_type: "bulk_edit_ce_questions",
              params: {},
              undo: true,
              undo_payload: undo.payload,
              message_id: turn.messageId || undefined,
              thread_id: threadIdRef.current || undefined,
              card_kind: "patch",
            }),
          });
          const json = await res.json().catch(() => null);
          if (!res.ok || !json?.ok) throw new Error(json?.message || "Could not undo Common Entrance changes.");
          const msg = String(json.message || "Changes undone.");
          patchTurn(turnId, (t) => ({ ...t, patchState: "undone", patchUndo: null, doneMsg: msg }));
          persistCardState(turn.messageId, "patch", "undone", 0, msg);
          showCtToast(msg, "ok");
          router.refresh();
        } catch (err: unknown) {
          showCtToast((err as Error)?.message || "Undo failed.", "bad");
        }
        return;
      }

      try {
        const res = await fetch(`/api/v1/portal/exams/${undo.examId}/questions/bulk`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ undo_restore: undo.payload }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.ok) throw new Error(json?.message || "Could not undo changes.");
        patchTurn(turnId, (t) => ({ ...t, patchState: "undone", patchUndo: null }));
        persistCardState(turn.messageId, "patch", "undone", 0, "Changes undone.");
        showCtToast("Undid question changes.", "ok");
        if (pageBinding?.mode === "live" && pageBinding.examId === undo.examId && pageBinding.onReloadQuestions) {
          await pageBinding.onReloadQuestions();
        } else {
          router.refresh();
        }
      } catch (err: unknown) {
        showCtToast((err as Error)?.message || "Undo failed.", "bad");
      }
    },
    [pageBinding, patchTurn, persistCardState, router]
  );

  // Never mount Copilot on Student or Auth pages (where OfflineShell is absent)
  if (!mounted || !shellMeta) return null;

  const activePageType =
    pageBinding?.mode === "staged"
      ? "import_exam"
      : pageBinding?.mode === "live"
      ? "exam_questions"
      : routeCtx.page_type;
  const fallbackStarters = getContextStarters(shellMeta.role, activePageType, Boolean(pageBinding), profile);
  const starters: StarterItem[] =
    welcome?.starters && welcome.starters.length > 0
      ? welcome.starters.map((s) => ({
          ico: (s.icon && s.icon in ICONS ? s.icon : "spark") as keyof typeof ICONS,
          label: s.label,
          prompt: s.prompt || s.label,
        }))
      : fallbackStarters;
  const smartWorkflows = getSmartWorkflowsForRole(shellMeta.role);
  const rawGreetingLead = welcome?.greeting_lead || getLocalGreetingLead(welcomeRot);
  const greetingWords = rawGreetingLead.trim().split(/\s+/).filter(Boolean);
  const greetingName =
    welcome?.greeting_name || extractGreetingName(profile?.display_name || shellMeta.username, shellMeta.firstName);
  const greetingPunct = greetingEndPunct(rawGreetingLead);
  const histGroups = groupThreadsByDate(threads);
  const canSend = !uploading && (Boolean(input.trim()) || pendingAttachments.length > 0);
  const speechOk = hasSpeechSupport();

  const drawerTree = (
    <div
      id="ctGlobalCopilotRoot"
      className="ct-cop-root"
      data-open={open ? "true" : "false"}
      data-docked="true"
      data-wide={wide ? "true" : "false"}
      data-busy={busy ? "true" : "false"}
      data-has-turns={turns.length > 0 ? "true" : "false"}
    >
      <div className="ct-cop-scrim" onClick={() => setOpen(false)} />
      <aside
        className="ct-cop-drawer"
        role="dialog"
        aria-modal="false"
        aria-label="CogniTara Copilot"
        onDragEnter={(e) => {
          if (e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes("Files")) {
            e.preventDefault();
            dragDepthRef.current += 1;
            setDragging(true);
          }
        }}
        onDragOver={(e) => {
          if (dragDepthRef.current > 0) e.preventDefault();
        }}
        onDragLeave={() => {
          dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
          if (dragDepthRef.current === 0) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          dragDepthRef.current = 0;
          setDragging(false);
          if (e.dataTransfer?.files?.length) {
            void handleFilesSelected(e.dataTransfer.files);
          }
        }}
      >
        {/* Living Monochrome Ambient Mesh */}
        <div className="ct-cop-ambient" aria-hidden="true">
          <span className="ct-cop-ambient__blob ct-cop-ambient__blob--1" />
          <span className="ct-cop-ambient__blob ct-cop-ambient__blob--2" />
          <span className="ct-cop-ambient__blob ct-cop-ambient__blob--3" />
          <span className="ct-cop-ambient__grain" />
        </div>

        {/* Slide-in Gemini Chat History Drawer */}
        <div
          className="ct-cop-hist-scrim"
          data-open={histOpen ? "true" : "false"}
          onClick={() => setHistOpen(false)}
        />
        <section className="ct-cop-hist" data-open={histOpen ? "true" : "false"} aria-label="Chat history">
          <div className="ct-cop-hist__head">
            <span className="ct-cop-hist__title">Chat history</span>
            <button
              type="button"
              className="ct-cop-iconbtn"
              aria-label="Close history"
              onClick={() => setHistOpen(false)}
            >
              <CopIcon name="close" sm />
            </button>
          </div>
          <div className="ct-cop-hist__top">
            <input
              type="search"
              className="ct-cop-hist__search"
              placeholder="Search chats..."
              aria-label="Search chats"
              value={histQuery}
              onChange={(e) => {
                const v = e.target.value;
                setHistQuery(v);
                if (histSearchTimerRef.current) window.clearTimeout(histSearchTimerRef.current);
                histSearchTimerRef.current = window.setTimeout(() => {
                  void loadProfileAndThreads(v, false);
                }, 220);
              }}
            />
            <button type="button" className="ct-cop-hist__new" onClick={startNewChat}>
              <CopIcon name="newChat" sm />
              <span>New chat</span>
            </button>
          </div>
          <div className="ct-cop-hist__list">
            {histLoading && threads.length === 0 ? (
              <div className="ct-cop-hist__empty">Loading conversations...</div>
            ) : histGroups.length === 0 ? (
              <div className="ct-cop-hist__empty">
                {histQuery ? "No matching chats." : "Your chats will appear here."}
              </div>
            ) : (
              histGroups.map((g) => (
                <React.Fragment key={g.label}>
                  <div className="ct-cop-hist__group">{g.label}</div>
                  {g.items.map((th) => (
                    <div
                      key={th.id}
                      className="ct-cop-hist__item"
                      data-active={threadId === th.id ? "true" : "false"}
                    >
                      <button
                        type="button"
                        className="ct-cop-hist__item-btn"
                        title={th.title}
                        onClick={() => void openHistoryThread(th.id)}
                      >
                        {th.title || "New conversation"}
                      </button>
                      <div className="ct-cop-hist__item-acts">
                        <button
                          type="button"
                          className="ct-cop-hist__act"
                          data-active={th.pinned ? "true" : "false"}
                          title={th.pinned ? "Unpin" : "Pin"}
                          aria-label="Pin chat"
                          onClick={() => void togglePinThread(th.id, th.pinned)}
                        >
                          <CopIcon name="pin" sm />
                        </button>
                        <button
                          type="button"
                          className="ct-cop-hist__act"
                          title="Rename"
                          aria-label="Rename chat"
                          onClick={() => void renameHistoryThread(th.id, th.title)}
                        >
                          <CopIcon name="edit" sm />
                        </button>
                        <button
                          type="button"
                          className="ct-cop-hist__act"
                          title="Delete"
                          aria-label="Delete chat"
                          onClick={() => void deleteHistoryThread(th.id)}
                        >
                          <CopIcon name="trash" sm />
                        </button>
                      </div>
                    </div>
                  ))}
                </React.Fragment>
              ))
            )}
          </div>
        </section>

        {/* Slide-in Permanent Memory & School Playbook Manager Overlay */}
        {memOpen ? (
          <section className="ct-cop-mem-drawer" aria-label="Copilot Memory">
            <div className="ct-cop-mem-drawer__head">
              <h3 className="ct-cop-mem-drawer__title">Copilot Memory</h3>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                {memTab === "personal" && memories.length > 1 ? (
                  <button
                    type="button"
                    className="ct-cop-mem-item__del"
                    onClick={() => void clearAllMemories()}
                  >
                    Clear all
                  </button>
                ) : null}
                <button
                  type="button"
                  className="ct-cop-iconbtn"
                  aria-label="Close memory manager"
                  onClick={() => setMemOpen(false)}
                >
                  <CopIcon name="close" sm />
                </button>
              </div>
            </div>
            <div className="ct-cop-mem-tabs" role="tablist" aria-label="Memory sections">
              <button
                type="button"
                role="tab"
                className="ct-cop-mem-tab"
                data-active={memTab === "personal" ? "true" : "false"}
                aria-selected={memTab === "personal"}
                onClick={() => {
                  setMemTab("personal");
                  void loadMemories();
                }}
              >
                My Memory
              </button>
              <button
                type="button"
                role="tab"
                className="ct-cop-mem-tab"
                data-active={memTab === "playbook" ? "true" : "false"}
                aria-selected={memTab === "playbook"}
                onClick={() => {
                  setMemTab("playbook");
                  void loadPlaybooks();
                }}
              >
                School Playbook
              </button>
            </div>
            <div className="ct-cop-mem-drawer__body">
              {memTab === "playbook" ? (
                <>
                  {shellMeta.role === "admin" ? (
                    <div className="ct-cop-mem-form">
                      <div className="ct-cop-mem-form__row">
                        <select
                          className="ct-cop-formcard__input"
                          style={{ maxWidth: 142 }}
                          aria-label="Playbook category"
                          value={playbookDraftCat}
                          onChange={(e) => setPlaybookDraftCat(e.target.value)}
                        >
                          {[
                            { value: "general", label: "General" },
                            { value: "question_style", label: "Question style" },
                            { value: "exam_defaults", label: "Exam defaults" },
                            { value: "tone", label: "Tone" },
                            { value: "curriculum", label: "Curriculum" },
                          ].map((c) => (
                            <option key={c.value} value={c.value}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          className="ct-cop-formcard__input"
                          maxLength={240}
                          placeholder="e.g. Follow WAEC style and 45 min default"
                          aria-label="New school playbook rule"
                          value={playbookDraftText}
                          onChange={(e) => setPlaybookDraftText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void addPlaybookRule();
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="ct-cop-btn ct-cop-btn--primary"
                          onClick={() => void addPlaybookRule()}
                        >
                          Save
                        </button>
                      </div>
                      {playbooksError ? (
                        <div className="ct-cop-formcard__err" style={{ margin: 0 }}>
                          {playbooksError}
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="ct-cop-mem-ro-note">
                      School Playbook rules are managed by your school administrator and guide all teachers. Any rule in{" "}
                      <strong>My Memory</strong> automatically takes priority for your account.
                    </div>
                  )}
                  {playbooksLoading && playbooks.length === 0 ? (
                    <div className="ct-cop-hist__empty">Loading school playbook...</div>
                  ) : playbooks.length === 0 ? (
                    <div className="ct-cop-hist__empty">
                      {shellMeta.role === "admin"
                        ? "No school playbook rules yet. Add school-wide defaults above (e.g. WAEC difficulty, no explanations by default)."
                        : "No school-wide playbook rules have been configured yet."}
                    </div>
                  ) : (
                    <div className="ct-cop-mem-list">
                      {playbooks.map((pb) => (
                        <div className="ct-cop-mem-item" key={pb.id}>
                          <div className="ct-cop-mem-item__main">
                            <span className="ct-cop-mem-cat">
                              {String(pb.category || "question_style").replace(/_/g, " ")}
                            </span>
                            <span className="ct-cop-mem-item__txt">{pb.content}</span>
                          </div>
                          {shellMeta.role === "admin" ? (
                            <button
                              type="button"
                              className="ct-cop-mem-item__del"
                              aria-label="Remove playbook rule"
                              onClick={() => void deletePlaybookRule(pb.id)}
                            >
                              Remove
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <label className="ct-cop-mem-toggle">
                    <span className="ct-cop-mem-toggle__meta">
                      <strong>Remember preferences across chats</strong>
                      <span className="ct-cop-mem-toggle__sub">
                        Applies to future conversations for your account only.
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={memEnabled}
                      onChange={(e) => void toggleMemoryEnabled(e.target.checked)}
                    />
                  </label>
                  <div className="ct-cop-mem-form">
                    <div className="ct-cop-mem-form__row">
                      <select
                        className="ct-cop-formcard__input"
                        style={{ maxWidth: 142 }}
                        aria-label="Memory category"
                        value={memDraftCat}
                        onChange={(e) => setMemDraftCat(e.target.value)}
                      >
                        {[
                          { value: "general", label: "General" },
                          { value: "question_style", label: "Question style" },
                          { value: "exam_defaults", label: "Exam defaults" },
                          { value: "tone", label: "Tone" },
                          { value: "curriculum", label: "Curriculum" },
                        ].map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        className="ct-cop-formcard__input"
                        maxLength={200}
                        placeholder="e.g. Never add explanations unless I ask"
                        aria-label="New memory preference"
                        value={memDraftText}
                        onChange={(e) => setMemDraftText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void addManualMemory();
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="ct-cop-btn ct-cop-btn--primary"
                        onClick={() => void addManualMemory()}
                      >
                        Save
                      </button>
                    </div>
                    {memError ? (
                      <div className="ct-cop-formcard__err" style={{ margin: 0 }}>
                        {memError}
                      </div>
                    ) : null}
                  </div>
                  {memLoading && memories.length === 0 ? (
                    <div className="ct-cop-hist__empty">Loading saved preferences...</div>
                  ) : memories.length === 0 ? (
                    <div className="ct-cop-hist__empty">
                      No saved preferences yet. Tell Copilot &ldquo;Remember I prefer...&rdquo; or add one above.
                    </div>
                  ) : (
                    <div className="ct-cop-mem-list">
                      {memories.map((m) => (
                        <div className="ct-cop-mem-item" key={m.id}>
                          <div className="ct-cop-mem-item__main">
                            <span className="ct-cop-mem-cat">{String(m.category || "general").replace(/_/g, " ")}</span>
                            <span className="ct-cop-mem-item__txt">{m.content}</span>
                          </div>
                          <button
                            type="button"
                            className="ct-cop-mem-item__del"
                            aria-label="Delete memory"
                            onClick={() => void deleteMemoryById(m.id)}
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </section>
        ) : null}

        <header className="ct-cop-dhead">
          <button
            type="button"
            className="ct-cop-iconbtn"
            title="Chat history"
            aria-label="Chat history"
            onClick={() => {
              const next = !histOpen;
              setHistOpen(next);
              setMemOpen(false);
              setPopOpen(false);
              if (next) void loadProfileAndThreads(histQuery, !profile);
            }}
          >
            <CopIcon name="menu" sm />
          </button>
          <div className="ct-cop-dhead__brand">
            <CopilotEmblem size="md" state={busy ? "thinking" : emblemState} />
            <h2 className="ct-cop-dhead__title">Copilot</h2>
            {contextChipLabel ? <span className="ct-cop-dhead__ctx">{contextChipLabel}</span> : null}
          </div>
          <div className="ct-cop-dhead__actions">
            <button
              type="button"
              className="ct-cop-iconbtn"
              title="Copilot Memory"
              aria-label="Copilot Memory"
              onClick={() => {
                const next = !memOpen;
                setMemOpen(next);
                setHistOpen(false);
                setPopOpen(false);
                if (next) {
                  void loadMemories();
                  void loadPlaybooks();
                }
              }}
            >
              <CopIcon name="memory" sm />
            </button>
            <button
              type="button"
              className="ct-cop-iconbtn"
              title="New chat"
              aria-label="New chat"
              onClick={startNewChat}
            >
              <CopIcon name="newChat" sm />
            </button>
            <button
              type="button"
              className="ct-cop-iconbtn ct-cop-iconbtn--wide"
              title={wide ? "Compact panel" : "Expand panel"}
              aria-label={wide ? "Compact panel" : "Expand panel"}
              onClick={toggleWide}
            >
              <CopIcon name={wide ? "compact" : "expand"} sm />
            </button>
            <button
              type="button"
              className="ct-cop-iconbtn"
              title="Close (Esc)"
              aria-label="Close Copilot"
              onClick={() => setOpen(false)}
            >
              <CopIcon name="close" sm />
            </button>
          </div>
        </header>

        <div className="ct-cop-scroll" ref={scrollRef}>
          {turns.length === 0 ? (
            <div className="ct-cop-empty" key={`empty-${openCount}-${welcomeRot}`}>
              <CopilotHeroOrb state={busy ? "thinking" : "idle"} />
              <h3 className="ct-cop-greet">
                {greetingWords.map((w, wi) => (
                  <span
                    key={`${wi}-${w}`}
                    className="ct-cop-greet__w"
                    style={{ ["--i" as string]: wi } as React.CSSProperties}
                  >
                    {w}
                    {wi < greetingWords.length - 1 ? " " : ""}
                  </span>
                ))}
                <span className="ct-cop-greet__name">
                  <span className="ct-cop-greet__name-txt">
                    {greetingName}
                    {greetingPunct}
                  </span>
                </span>
              </h3>
              <div className="ct-cop-starters">
                {starters.map((st, si) => (
                  <button
                    key={st.label}
                    type="button"
                    className="ct-cop-starter"
                    style={{ ["--i" as string]: si } as React.CSSProperties}
                    onClick={() => void sendPrompt(st.prompt)}
                  >
                    <span className="ct-cop-starter__ico">
                      <CopIcon name={st.ico} />
                    </span>
                    <span>{st.label}</span>
                    <span className="ct-cop-starter__go">
                      <CopIcon name="arrowRight" sm />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="ct-cop-thread">
              {turns.map((t, tIdx) => {
                const isLast = tIdx === turns.length - 1;
                const mdToShow = t.streaming ? t.visibleMd || "" : t.reply_markdown || "";
                const hasTable = t.status === "ready" && Boolean(extractMarkdownTablesCsv(t.reply_markdown));
                const copied = copiedTurnId === t.id;
                const speaking = speakingTurnId === t.id;
                const exportOpen = exportTurnId === t.id;

                return (
                  <div
                    className="ct-cop-turn"
                    key={t.id}
                    data-turn-id={t.id}
                    data-enter={t.historical ? undefined : "true"}
                  >
                    {t.attachmentsMeta && t.attachmentsMeta.length > 0 ? (
                      <div className="ct-cop-turn-atts">
                        {t.attachmentsMeta.map((a, ai) => (
                          <span className="ct-cop-turn-att" key={ai}>
                            <CopIcon name={a.kind === "image" ? "photo" : "file"} sm />
                            {a.filename || "Attachment"}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    <div className="ct-cop-user">{t.prompt}</div>
                    <div
                      className="ct-cop-ai"
                      data-reveal={t.status === "thinking" || t.historical || t.streaming ? undefined : "true"}
                    >
                      {t.status === "thinking" ? (
                        <div className="ct-cop-think" role="status" aria-live="polite">
                          <ol className="ct-cop-think__steps">
                            {(t.steps || []).slice(-4).map((lbl, si) => (
                              <li className="ct-cop-think__step" data-done="true" key={`${si}-${lbl}`}>
                                <span className="ct-cop-think__tick">
                                  <CopIcon name="check" />
                                </span>
                                <span>{lbl}</span>
                              </li>
                            ))}
                            <li
                              className="ct-cop-think__step"
                              data-done="false"
                              key={`live-${(t.steps || []).length}-${t.statusLabel || ""}`}
                            >
                              <span className="ct-cop-think__spin" />
                              <span className="ct-cop-status">{t.statusLabel || "Thinking..."}</span>
                            </li>
                          </ol>
                          <div className="ct-cop-skel" aria-hidden="true">
                            <span />
                            <span />
                            <span />
                          </div>
                        </div>
                      ) : t.status === "stopped" ? (
                        <div className="ct-cop-note">
                          <span>Stopped.</span>
                        </div>
                      ) : t.status === "error" ? (
                        <div className="ct-cop-note ct-cop-note--err">
                          <span>{t.error || "Something went wrong."}</span>
                          <button type="button" className="ct-cop-btn" onClick={() => void sendPrompt(t.prompt)}>
                            Retry
                          </button>
                        </div>
                      ) : (
                        <>
                          {mdToShow ? (
                            <CopilotMarkdown
                              content={mdToShow}
                              streaming={Boolean(t.streaming)}
                              onClick={t.streaming ? () => finishStreamImmediately(t.id) : undefined}
                              onNavigate={navigateFromCopilot}
                            />
                          ) : null}

                          {!t.streaming ? (
                            <>
                              {/* Monochrome Generative UI Visual Blocks & STEM Diagrams */}
                              {t.visual_blocks && t.visual_blocks.length > 0 ? (
                                <div className="ct-cop-vis-wrap">
                                  {t.visual_blocks.slice(0, 3).map((b, bi) => {
                                    if (!b || !b.type) return null;
                                    if (b.type === "kpi_strip" && Array.isArray(b.items) && b.items.length > 0) {
                                      return (
                                        <div className="ct-cop-vis-kpi" key={`vis-${bi}`}>
                                          {b.title ? <div className="ct-cop-vis-head">{b.title}</div> : null}
                                          <div className="ct-cop-vis-kpi__grid">
                                            {b.items.slice(0, 4).map((it, ii) => (
                                              <div className="ct-cop-vis-kpi__card" key={ii}>
                                                <span className="ct-cop-vis-kpi__val">{it.value ?? "-"}</span>
                                                <span className="ct-cop-vis-kpi__lbl">{it.label}</span>
                                              </div>
                                            ))}
                                          </div>
                                        </div>
                                      );
                                    }
                                    if (b.type === "bar_chart" && Array.isArray(b.rows) && b.rows.length > 0) {
                                      const unit = String(b.unit || "");
                                      return (
                                        <div className="ct-cop-vis-bar" key={`vis-${bi}`}>
                                          {b.title ? <div className="ct-cop-vis-head">{b.title}</div> : null}
                                          <div className="ct-cop-vis-bar__list">
                                            {b.rows.slice(0, 6).map((r, ri) => {
                                              const val = Number(r.value || 0);
                                              const max = Math.max(1, Number(r.max || 100));
                                              const pct = Math.max(0, Math.min(100, Math.round((val / max) * 100)));
                                              return (
                                                <div className="ct-cop-vis-bar__row" key={ri}>
                                                  <div className="ct-cop-vis-bar__top">
                                                    <span className="ct-cop-vis-bar__lbl">{r.label}</span>
                                                    <span className="ct-cop-vis-bar__val">{`${val}${unit}`}</span>
                                                  </div>
                                                  <div className="ct-cop-vis-bar__track">
                                                    <div className="ct-cop-vis-bar__fill" style={{ width: `${pct}%` }} />
                                                  </div>
                                                </div>
                                              );
                                            })}
                                          </div>
                                        </div>
                                      );
                                    }
                                    if (b.type === "readiness_ring") {
                                      const score = Math.max(0, Math.min(100, Math.round(Number(b.score || 0))));
                                      const r = 27;
                                      const circ = 2 * Math.PI * r;
                                      const dashOffset = circ * (1 - score / 100);
                                      const checks = Array.isArray(b.checks) ? b.checks.slice(0, 5) : [];
                                      return (
                                        <div className="ct-cop-vis-ring" key={`vis-${bi}`}>
                                          {b.title ? <div className="ct-cop-vis-head">{b.title}</div> : null}
                                          <div className="ct-cop-vis-ring__body">
                                            <svg
                                              className="ct-cop-vis-ring__svg"
                                              viewBox="0 0 68 68"
                                              aria-label={`Readiness score ${score} out of 100`}
                                            >
                                              <circle className="ct-cop-vis-ring__track" cx="34" cy="34" r={r} />
                                              <circle
                                                className="ct-cop-vis-ring__prog"
                                                cx="34"
                                                cy="34"
                                                r={r}
                                                strokeDasharray={circ.toFixed(2)}
                                                strokeDashoffset={dashOffset.toFixed(2)}
                                              />
                                              <text className="ct-cop-vis-ring__num" x="34" y="39" textAnchor="middle">
                                                {score}
                                              </text>
                                            </svg>
                                            <ul className="ct-cop-vis-ring__checks">
                                              {checks.map((c, ci) => (
                                                <li key={ci}>
                                                  <span className="ct-cop-vis-ring__badge">{c.ok ? "OK" : "!"}</span>
                                                  <span>{c.label}</span>
                                                </li>
                                              ))}
                                            </ul>
                                          </div>
                                        </div>
                                      );
                                    }
                                    if (b.type === "diagram_preview" && b.svg) {
                                      const safeSvg = sanitizeDiagramSvg(b.svg);
                                      if (!safeSvg) return null;
                                      return (
                                        <div
                                          className="ct-cop-diagram"
                                          role="figure"
                                          aria-label={b.caption || b.title || "STEM diagram"}
                                          key={`vis-${bi}`}
                                        >
                                          <div
                                            className="ct-cop-diagram__stage"
                                            dangerouslySetInnerHTML={{ __html: safeSvg }}
                                          />
                                          <div className="ct-cop-diagram__foot">
                                            <span className="ct-cop-diagram__cap">
                                              {b.caption || b.title || "Monochrome STEM diagram"}
                                            </span>
                                            <button
                                              type="button"
                                              className="ct-cop-btn"
                                              onClick={async () => {
                                                const pngUri = await rasterizeSvgToPngDataUri(b.svg || "");
                                                if (!pngUri) {
                                                  showCtToast("Could not export PNG diagram.", "bad");
                                                  return;
                                                }
                                                const link = document.createElement("a");
                                                link.href = pngUri;
                                                link.download = "stem-diagram.png";
                                                document.body.appendChild(link);
                                                link.click();
                                                link.remove();
                                              }}
                                            >
                                              <CopIcon name="download" sm />
                                              Download PNG
                                            </button>
                                          </div>
                                        </div>
                                      );
                                    }
                                    if (b.type === "web_sources" && Array.isArray(b.items) && b.items.length > 0) {
                                      const validSrc = b.items
                                        .slice(0, 5)
                                        .map((s) => {
                                          const safeU = safeExternalHttpUrl(s?.url);
                                          if (!safeU) return null;
                                          return {
                                            title: String(s?.title || s?.domain || safeU).trim(),
                                            url: safeU,
                                            domain:
                                              String(s?.domain || "").trim() ||
                                              safeU.replace(/^https?:\/\//i, "").split("/")[0],
                                            snippet: String(s?.snippet || "").trim(),
                                          };
                                        })
                                        .filter((x): x is { title: string; url: string; domain: string; snippet: string } => Boolean(x));
                                      if (!validSrc.length) return null;
                                      return (
                                        <div
                                          className="ct-cop-vis-web"
                                          role="region"
                                          aria-label={b.title || "Web Sources"}
                                          key={`vis-${bi}`}
                                        >
                                          <div className="ct-cop-vis-web__head">
                                            <span className="ct-cop-vis-web__title">
                                              <CopIcon name="globe" sm />
                                              <span>{b.title || "Web Sources"}</span>
                                            </span>
                                            <span className="ct-cop-vis-web__meta">
                                              {validSrc.length} {validSrc.length === 1 ? "source" : "sources"}
                                            </span>
                                          </div>
                                          <div className="ct-cop-vis-web__list">
                                            {validSrc.map((src, si) => (
                                              <a
                                                key={`ws-${bi}-${si}`}
                                                className="ct-cop-vis-web__item"
                                                href={src.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                              >
                                                <div className="ct-cop-vis-web__row">
                                                  <span className="ct-cop-vis-web__domain">{src.domain}</span>
                                                  <span className="ct-cop-vis-web__ext">
                                                    <CopIcon name="external" sm />
                                                  </span>
                                                </div>
                                                <div className="ct-cop-vis-web__name">{src.title}</div>
                                                {src.snippet ? (
                                                  <div className="ct-cop-vis-web__snip">{src.snippet}</div>
                                                ) : null}
                                              </a>
                                            ))}
                                          </div>
                                        </div>
                                      );
                                    }
                                    return null;
                                  })}
                                </div>
                              ) : null}

                              {/* Printable Exam Paper, Marking Scheme, Reteach Sheet & Executive Report Card */}
                              {t.printable_card && (t.printable_card.exam_name || t.printable_card.title) ? (
                                t.printable_card.kind === "executive_report" ? (
                                  <div className="ct-cop-printcard" role="group" aria-label="Printable executive report">
                                    <div className="ct-cop-printcard__meta">
                                      <h4 className="ct-cop-printcard__title">
                                        {t.printable_card.title || "Executive School Report"}
                                      </h4>
                                      <span className="ct-cop-printcard__sub">
                                        {[
                                          t.printable_card.school_name,
                                          t.printable_card.subtitle,
                                          Array.isArray(t.printable_card.rows) && t.printable_card.rows.length > 0
                                            ? `${t.printable_card.rows.length} rows`
                                            : "",
                                        ]
                                          .filter(Boolean)
                                          .join(" \u00b7 ")}
                                      </span>
                                    </div>
                                    <div className="ct-cop-printcard__acts">
                                      <button
                                        type="button"
                                        className="ct-cop-btn ct-cop-btn--primary"
                                        onClick={() => openPrintableExamWindow(t.printable_card!, false)}
                                      >
                                        <CopIcon name="print" sm />
                                        Print / Save PDF (Executive Report)
                                      </button>
                                    </div>
                                  </div>
                                ) : t.printable_card.kind === "reteach_sheet" ? (
                                  <div className="ct-cop-printcard" role="group" aria-label="Printable reteach sheet">
                                    <div className="ct-cop-printcard__meta">
                                      <h4 className="ct-cop-printcard__title">
                                        {t.printable_card.title || `${t.printable_card.exam_name} Reteach Sheet`}
                                      </h4>
                                      <span className="ct-cop-printcard__sub">
                                        {(() => {
                                          const rtItems = normalizeReteachItems(t.printable_card);
                                          return [
                                            t.printable_card.class_name,
                                            t.printable_card.exam_name,
                                            rtItems.length > 0 ? `${rtItems.length} priority items` : "",
                                          ]
                                            .filter(Boolean)
                                            .join(" \u00b7 ");
                                        })()}
                                      </span>
                                    </div>
                                    <div className="ct-cop-printcard__acts">
                                      <button
                                        type="button"
                                        className="ct-cop-btn ct-cop-btn--primary"
                                        onClick={() => openPrintableExamWindow(t.printable_card!, false)}
                                      >
                                        <CopIcon name="print" sm />
                                        Print / Save PDF (Reteach Sheet)
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="ct-cop-printcard" role="group" aria-label="Printable exam paper">
                                    <div className="ct-cop-printcard__meta">
                                      <h4 className="ct-cop-printcard__title">{t.printable_card.exam_name}</h4>
                                      <span className="ct-cop-printcard__sub">
                                        {[
                                          t.printable_card.class_name,
                                          t.printable_card.subject,
                                          `${t.printable_card.total_questions || 0} questions`,
                                          t.printable_card.duration ? `${t.printable_card.duration} min` : "",
                                        ]
                                          .filter(Boolean)
                                          .join(" \u00b7 ")}
                                      </span>
                                    </div>
                                    <div className="ct-cop-printcard__acts">
                                      <button
                                        type="button"
                                        className="ct-cop-btn ct-cop-btn--primary"
                                        onClick={() => openPrintableExamWindow(t.printable_card!, false)}
                                      >
                                        <CopIcon name="print" sm />
                                        Print / Save PDF (Question Paper)
                                      </button>
                                      <button
                                        type="button"
                                        className="ct-cop-btn"
                                        onClick={() => openPrintableExamWindow(t.printable_card!, true)}
                                      >
                                        <CopIcon name="print" sm />
                                        Print Marking Scheme
                                      </button>
                                    </div>
                                  </div>
                                )
                              ) : null}

                              {/* Inline Quick-Form Card (input_card) */}
                              {t.input_card && Array.isArray(t.input_card.fields) && t.input_card.fields.length > 0 ? (
                                (() => {
                                  const card = t.input_card!;
                                  if (t.historical || t.inputCardState === "readonly") {
                                    const stLbl =
                                      t.inputCardState === "applied" || t.inputCardState === "done"
                                        ? "Completed"
                                        : t.inputCardState === "undone"
                                        ? "Undone"
                                        : t.inputCardState === "cancelled"
                                        ? "Cancelled"
                                        : "Form";
                                    return (
                                      <div className="ct-cop-formcard">
                                        <div className="ct-cop-formcard__done">
                                          <span>{t.inputCardMsg || card.title || "Action form"}</span>
                                          <span className="ct-cop-readonly-pill">{stLbl}</span>
                                        </div>
                                      </div>
                                    );
                                  }
                                  if (t.inputCardState === "done") {
                                    const doneHref = safeRelativeHref(t.inputCardHref);
                                    return (
                                      <div className="ct-cop-formcard">
                                        <div className="ct-cop-formcard__done">
                                          <div className="ct-cop-done__left">
                                            <span className="ct-cop-done__dot">
                                              <CopIcon name="check" sm />
                                            </span>
                                            <span>{t.inputCardMsg || "Done."}</span>
                                          </div>
                                          <div style={{ display: "flex", gap: 6 }}>
                                            {doneHref ? (
                                              <Link
                                                className="ct-cop-btn"
                                                href={doneHref}
                                                onClick={(e) => {
                                                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                                                    e.preventDefault();
                                                    navigateFromCopilot(doneHref);
                                                  }
                                                }}
                                              >
                                                Open
                                              </Link>
                                            ) : null}
                                            {t.inputCardUndo ? (
                                              <button
                                                type="button"
                                                className="ct-cop-btn"
                                                onClick={() => void handleSubmitInputCard(t.id, true)}
                                              >
                                                <CopIcon name="undo" sm />
                                                Undo
                                              </button>
                                            ) : null}
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  }
                                  if (t.inputCardState === "undone" || t.inputCardState === "cancelled") {
                                    return (
                                      <div className="ct-cop-note">
                                        <span>
                                          {t.inputCardState === "undone"
                                            ? t.inputCardMsg || "Action undone."
                                            : `Cancelled: ${card.title || "form"}`}
                                        </span>
                                      </div>
                                    );
                                  }
                                  const vals = t.inputValues || {};
                                  return (
                                    <div
                                      className="ct-cop-formcard"
                                      role="group"
                                      aria-label={card.title || "Action details"}
                                    >
                                      <div className="ct-cop-formcard__head">
                                        <h4 className="ct-cop-formcard__title">{card.title || "Complete details"}</h4>
                                        {card.subtitle ? (
                                          <p className="ct-cop-formcard__sub">{card.subtitle}</p>
                                        ) : null}
                                      </div>
                                      <div className="ct-cop-formcard__grid">
                                        {card.fields.map((f, fi) => {
                                          const fname = String(f.name || "");
                                          const fval = Object.prototype.hasOwnProperty.call(vals, fname)
                                            ? vals[fname]
                                            : f.value != null
                                            ? String(f.value)
                                            : "";
                                          const isFull =
                                            card.fields.length === 1 || (fi === 0 && card.fields.length % 2 === 1);
                                          const fieldCls = `ct-cop-formcard__field${
                                            isFull ? " ct-cop-formcard__field--full" : ""
                                          }`;
                                          return (
                                            <label className={fieldCls} key={`${fname}-${fi}`}>
                                              <span className="ct-cop-formcard__label">
                                                {(f.label || fname) + (f.required ? " *" : "")}
                                              </span>
                                              {f.type === "select" && Array.isArray(f.options) && f.options.length > 0 ? (
                                                <select
                                                  className="ct-cop-formcard__input"
                                                  value={fval}
                                                  onChange={(e) => {
                                                    const nextVal = e.target.value;
                                                    patchTurn(t.id, (cur) => ({
                                                      ...cur,
                                                      inputValues: { ...(cur.inputValues || {}), [fname]: nextVal },
                                                      inputCardError: "",
                                                    }));
                                                  }}
                                                >
                                                  <option value="">{`Select ${f.label || fname}`}</option>
                                                  {f.options.map((opt, oi) => {
                                                    const ov =
                                                      typeof opt === "object"
                                                        ? String(opt.value || opt.label || "")
                                                        : String(opt);
                                                    const ol =
                                                      typeof opt === "object"
                                                        ? String(opt.label || opt.value || "")
                                                        : String(opt);
                                                    return (
                                                      <option key={`${ov}-${oi}`} value={ov}>
                                                        {ol}
                                                      </option>
                                                    );
                                                  })}
                                                </select>
                                              ) : (
                                                <input
                                                  type={f.type === "number" ? "number" : "text"}
                                                  className="ct-cop-formcard__input"
                                                  min={f.min}
                                                  max={f.max}
                                                  placeholder={f.placeholder || ""}
                                                  value={fval}
                                                  onChange={(e) => {
                                                    const nextVal = e.target.value;
                                                    patchTurn(t.id, (cur) => ({
                                                      ...cur,
                                                      inputValues: { ...(cur.inputValues || {}), [fname]: nextVal },
                                                      inputCardError: "",
                                                    }));
                                                  }}
                                                />
                                              )}
                                            </label>
                                          );
                                        })}
                                      </div>
                                      {t.inputCardError ? (
                                        <div className="ct-cop-formcard__err">{t.inputCardError}</div>
                                      ) : null}
                                      <div className="ct-cop-formcard__foot">
                                        <button
                                          type="button"
                                          className="ct-cop-btn ct-cop-btn--ghost"
                                          onClick={() => {
                                            patchTurn(t.id, (cur) => ({ ...cur, inputCardState: "cancelled" }));
                                            persistCardState(
                                              t.messageId,
                                              "input_card",
                                              "cancelled",
                                              0,
                                              `Cancelled: ${card.title || "form"}`
                                            );
                                          }}
                                        >
                                          Cancel
                                        </button>
                                        <button
                                          type="button"
                                          className="ct-cop-btn ct-cop-btn--primary"
                                          disabled={t.inputCardState === "running"}
                                          onClick={() => void handleSubmitInputCard(t.id, false)}
                                        >
                                          <CopIcon name="check" sm />
                                          {t.inputCardState === "running"
                                            ? "Running..."
                                            : card.submit_label || "Confirm"}
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })()
                              ) : null}

                              {/* Multi-Step Autonomous Plan Card (plan_card) */}
                              {t.plan_card && Array.isArray(t.plan_card.steps) && t.plan_card.steps.length > 0 ? (
                                (() => {
                                  const plan = t.plan_card!;
                                  if (t.historical || t.planState === "readonly") {
                                    const stLbl =
                                      t.planState === "applied" || t.planState === "done"
                                        ? "Completed"
                                        : t.planState === "undone"
                                        ? "Undone"
                                        : t.planState === "cancelled"
                                        ? "Cancelled"
                                        : "Plan";
                                    return (
                                      <div className="ct-cop-plancard">
                                        <div className="ct-cop-plancard__head">
                                          <div>
                                            <h4 className="ct-cop-plancard__title">
                                              {plan.title || "Multi-step plan"}
                                            </h4>
                                            <p className="ct-cop-plancard__sub">
                                              {t.planMsg || `${plan.steps.length} step(s)`}
                                            </p>
                                          </div>
                                          <span className="ct-cop-readonly-pill">{stLbl}</span>
                                        </div>
                                      </div>
                                    );
                                  }
                                  if (t.planState === "done") {
                                    const pHref = safeRelativeHref(t.planHref);
                                    return (
                                      <div className="ct-cop-plancard">
                                        <div className="ct-cop-formcard__done">
                                          <div className="ct-cop-done__left">
                                            <span className="ct-cop-done__dot">
                                              <CopIcon name="check" sm />
                                            </span>
                                            <span>{t.planMsg || "All plan steps completed."}</span>
                                          </div>
                                          <div style={{ display: "flex", gap: 6 }}>
                                            {pHref ? (
                                              <Link
                                                className="ct-cop-btn"
                                                href={pHref}
                                                onClick={(e) => {
                                                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                                                    e.preventDefault();
                                                    navigateFromCopilot(pHref);
                                                  }
                                                }}
                                              >
                                                Open
                                              </Link>
                                            ) : null}
                                            {t.planUndo ? (
                                              <button
                                                type="button"
                                                className="ct-cop-btn"
                                                onClick={() => void handleRunPlanCard(t.id, true)}
                                              >
                                                <CopIcon name="undo" sm />
                                                Undo All
                                              </button>
                                            ) : null}
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  }
                                  if (t.planState === "undone" || t.planState === "cancelled") {
                                    return (
                                      <div className="ct-cop-note">
                                        <span>
                                          {t.planState === "undone"
                                            ? t.planMsg || "Plan undone."
                                            : `Cancelled: ${plan.title || "plan"}`}
                                        </span>
                                      </div>
                                    );
                                  }
                                  return (
                                    <div
                                      className="ct-cop-plancard"
                                      role="group"
                                      aria-label={plan.title || "Execution plan"}
                                    >
                                      <div className="ct-cop-plancard__head">
                                        <div>
                                          <h4 className="ct-cop-plancard__title">
                                            {plan.title || "Multi-step plan"}
                                          </h4>
                                          <p className="ct-cop-plancard__sub">
                                            {plan.subtitle || `${plan.steps.length} linked steps with full Undo`}
                                          </p>
                                        </div>
                                        <span className="ct-cop-card__badge">Plan</span>
                                      </div>
                                      <ol className="ct-cop-plancard__steps">
                                        {plan.steps.map((st, si) => {
                                          const stTitle = st.title || st.label || st.action_type || `Step ${si + 1}`;
                                          const stNote =
                                            st.summary ||
                                            (Array.isArray(st.details) && st.details.length ? st.details[0] : "");
                                          return (
                                            <li
                                              className="ct-cop-plancard__step"
                                              data-status={t.planState === "running" ? "running" : "pending"}
                                              key={`pstep-${si}`}
                                            >
                                              <span className="ct-cop-plancard__num">{si + 1}</span>
                                              <div className="ct-cop-plancard__step-meta">
                                                <span>{stTitle}</span>
                                                {stNote ? (
                                                  <span className="ct-cop-plancard__step-note">{stNote}</span>
                                                ) : null}
                                              </div>
                                            </li>
                                          );
                                        })}
                                      </ol>
                                      {t.planError ? (
                                        <div className="ct-cop-formcard__err">{t.planError}</div>
                                      ) : null}
                                      <div className="ct-cop-plancard__foot">
                                        <button
                                          type="button"
                                          className="ct-cop-btn ct-cop-btn--ghost"
                                          onClick={() => {
                                            patchTurn(t.id, (cur) => ({ ...cur, planState: "cancelled" }));
                                            persistCardState(
                                              t.messageId,
                                              "plan_card",
                                              "cancelled",
                                              0,
                                              `Cancelled: ${plan.title || "plan"}`
                                            );
                                          }}
                                        >
                                          Cancel
                                        </button>
                                        <button
                                          type="button"
                                          className="ct-cop-btn ct-cop-btn--primary"
                                          disabled={t.planState === "running"}
                                          onClick={() => void handleRunPlanCard(t.id, false)}
                                        >
                                          <CopIcon name="check" sm />
                                          {t.planState === "running" ? "Running steps..." : "Approve & Run"}
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })()
                              ) : null}

                              {t.question_patch ? (
                                <QuestionPatchBlock
                                  turn={t}
                                  profile={profile}
                                  onNavigate={navigateFromCopilot}
                                  onTargetChange={(updater) =>
                                    patchTurn(t.id, (cur) => ({
                                      ...cur,
                                      targetChoice: {
                                        ...updater(
                                          cur.targetChoice || buildDefaultTargetChoice(cur.question_patch, profile)
                                        ),
                                        userEdited: true,
                                      },
                                    }))
                                  }
                                  onUpdateQuestion={(opIdx, updater) =>
                                    patchTurn(t.id, (cur) => {
                                      if (!cur.question_patch || !Array.isArray(cur.question_patch.ops)) return cur;
                                      const nextOps = cur.question_patch.ops.map((op, i) => {
                                        if (i !== opIdx || op.op !== "add" || !op.question) return op;
                                        return { ...op, question: updater(op.question) };
                                      });
                                      return {
                                        ...cur,
                                        question_patch: { ...cur.question_patch, ops: nextOps },
                                      };
                                    })
                                  }
                                  onToggleAll={(nextAll) =>
                                    patchTurn(t.id, (cur) => ({
                                      ...cur,
                                      selected: (cur.question_patch?.ops || []).map(() => nextAll),
                                    }))
                                  }
                                  onToggleOne={(opIdx, checked) =>
                                    patchTurn(t.id, (cur) => {
                                      const nextSel = [
                                        ...(cur.selected || (cur.question_patch?.ops || []).map(() => true)),
                                      ];
                                      nextSel[opIdx] = checked;
                                      return { ...cur, selected: nextSel };
                                    })
                                  }
                                  onDiscard={() => {
                                    patchTurn(t.id, (cur) => ({ ...cur, patchState: "discarded" }));
                                    persistCardState(t.messageId, "patch", "cancelled", 0, "Changes discarded.");
                                  }}
                                  onApply={() => void handleApplyPatch(t.id)}
                                  onUndo={() => void handleUndoPatch(t.id)}
                                />
                              ) : null}

                              {t.actions.length > 0 ? (
                                <div className="ct-cop-actions">
                                  {t.actions.map((a, aIdx) => {
                                    if (a.action_type === "navigate") {
                                      const navHref = safeRelativeHref(a.params?.href || a.href);
                                      if (!navHref) return null;
                                      return (
                                        <div className="ct-cop-action" key={aIdx}>
                                          <div className="ct-cop-action__done">
                                            <span className="ct-cop-action__title">{a.title || "Open page"}</span>
                                            <Link
                                              className="ct-cop-btn"
                                              href={navHref}
                                              onClick={(e) => {
                                                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                                                  e.preventDefault();
                                                  navigateFromCopilot(navHref);
                                                }
                                              }}
                                            >
                                              Open <CopIcon name="arrowRight" sm />
                                            </Link>
                                          </div>
                                        </div>
                                      );
                                    }
                                    if (t.historical) {
                                      const stLbl =
                                        a.state === "applied" || a.state === "done"
                                          ? "Applied"
                                          : a.state === "undone"
                                          ? "Undone"
                                          : a.state === "cancelled"
                                          ? "Cancelled"
                                          : "Historical action";
                                      return (
                                        <div className="ct-cop-action ct-cop-action--readonly" key={aIdx}>
                                          <div className="ct-cop-action__done">
                                            <span className="ct-cop-action__title">{a.resultMsg || a.title}</span>
                                            <span className="ct-cop-readonly-pill">{stLbl}</span>
                                          </div>
                                        </div>
                                      );
                                    }
                                    if (a.state === "done") {
                                      const doneHref = safeRelativeHref(a.href);
                                      return (
                                        <div className="ct-cop-action" key={aIdx}>
                                          <div className="ct-cop-action__done">
                                            <div className="ct-cop-action__done-left">
                                              <span className="ct-cop-done__dot">
                                                <CopIcon name="check" sm />
                                              </span>
                                              <span>{a.resultMsg || "Done."}</span>
                                            </div>
                                            <div style={{ display: "flex", gap: 6 }}>
                                              {doneHref ? (
                                                <Link
                                                  className="ct-cop-btn"
                                                  href={doneHref}
                                                  onClick={(e) => {
                                                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                                                      e.preventDefault();
                                                      navigateFromCopilot(doneHref);
                                                    }
                                                  }}
                                                >
                                                  Open
                                                </Link>
                                              ) : null}
                                              {a.undo_payload ? (
                                                <button
                                                  type="button"
                                                  className="ct-cop-btn"
                                                  onClick={() => void handleUndoAction(t.id, aIdx)}
                                                >
                                                  <CopIcon name="undo" sm />
                                                  Undo
                                                </button>
                                              ) : null}
                                            </div>
                                          </div>
                                        </div>
                                      );
                                    }
                                    if (a.state === "undone" || a.state === "cancelled") {
                                      return (
                                        <div className="ct-cop-note" key={aIdx}>
                                          <span>
                                            {a.state === "undone"
                                              ? a.resultMsg || "Action undone."
                                              : `Cancelled: ${a.title}`}
                                          </span>
                                        </div>
                                      );
                                    }
                                    return (
                                      <div
                                        className="ct-cop-action"
                                        key={aIdx}
                                        data-cautionary={a.cautionary ? "true" : "false"}
                                      >
                                        <div className="ct-cop-action__head">
                                          <h4 className="ct-cop-action__title">{a.title}</h4>
                                          {a.cautionary ? (
                                            <span className="ct-cop-action__tag">Cannot undo</span>
                                          ) : null}
                                        </div>
                                        {a.details && a.details.length > 0 ? (
                                          <ul className="ct-cop-action__details">
                                            {a.details.map((d, di) => (
                                              <li key={di}>{d}</li>
                                            ))}
                                          </ul>
                                        ) : null}
                                        {a.errorMsg ? (
                                          <div className="ct-cop-note ct-cop-note--err">{a.errorMsg}</div>
                                        ) : null}
                                        <div className="ct-cop-action__foot">
                                          <button
                                            type="button"
                                            className="ct-cop-btn ct-cop-btn--ghost"
                                            onClick={() => {
                                              patchTurn(t.id, (cur) => ({
                                                ...cur,
                                                actions: cur.actions.map((x, xi) =>
                                                  xi === aIdx ? { ...x, state: "cancelled" } : x
                                                ),
                                              }));
                                              persistCardState(
                                                t.messageId,
                                                "action",
                                                "cancelled",
                                                aIdx,
                                                `Cancelled: ${a.title}`
                                              );
                                            }}
                                          >
                                            Cancel
                                          </button>
                                          <button
                                            type="button"
                                            className="ct-cop-btn ct-cop-btn--primary"
                                            disabled={a.state === "running"}
                                            onClick={() => void handleConfirmAction(t.id, aIdx)}
                                          >
                                            <CopIcon name="check" sm />
                                            {a.state === "running" ? "Running..." : "Confirm"}
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : null}

                              {/* Memory Saved / Deleted Pill with Instant Undo */}
                              {t.memory_events && t.memory_events.length > 0
                                ? t.memory_events.map((ev, mi) => {
                                    if (!ev || !ev.content) return null;
                                    if (ev.undone) {
                                      return (
                                        <div className="ct-cop-mem-pill" key={`mem-${mi}`}>
                                          <span className="ct-cop-mem-pill__txt">Memory undone.</span>
                                        </div>
                                      );
                                    }
                                    const prefix =
                                      ev.type === "deleted" ? "Removed from memory: " : "Saved to memory: ";
                                    return (
                                      <div className="ct-cop-mem-pill" key={`mem-${mi}`}>
                                        <CopIcon name="memory" sm />
                                        <span className="ct-cop-mem-pill__txt">{prefix + ev.content}</span>
                                        {ev.type === "saved" && ev.memory_id ? (
                                          <button
                                            type="button"
                                            className="ct-cop-mem-pill__btn"
                                            onClick={() =>
                                              void deleteMemoryById(ev.memory_id!, () => {
                                                patchTurn(t.id, (cur) => ({
                                                  ...cur,
                                                  memory_events: (cur.memory_events || []).map((x, xi) =>
                                                    xi === mi ? { ...x, undone: true } : x
                                                  ),
                                                }));
                                              })
                                            }
                                          >
                                            Undo
                                          </button>
                                        ) : null}
                                        <button
                                          type="button"
                                          className="ct-cop-mem-pill__btn"
                                          onClick={() => {
                                            setMemOpen(true);
                                            setHistOpen(false);
                                            void loadMemories();
                                          }}
                                        >
                                          Manage
                                        </button>
                                      </div>
                                    );
                                  })
                                : null}

                              {isLast && !hasPendingInteractiveCard(t)
                                ? (() => {
                                    const hasPost = Array.isArray(t.post_followups) && t.post_followups.length > 0;
                                    const normF = hasPost
                                      ? normalizeTurnFollowups(t.post_followups, "cards")
                                      : normalizeTurnFollowups(t.followups, t.followup_mode);
                                    const items = normF.items;
                                    const mode = normF.mode;
                                    const showClosingQ = Boolean(
                                      t.closing_question &&
                                        !hasPost &&
                                        !isClosingQDuplicate(t.reply_markdown || "", t.closing_question)
                                    );
                                    if (mode === "yes_no" && items.length > 0) {
                                      const f0 = items[0];
                                      return (
                                        <>
                                          {showClosingQ ? (
                                            <p className="ct-cop-closing-q">
                                              {renderInlineNodes(t.closing_question || "", `cq-${t.id}`, navigateFromCopilot)}
                                            </p>
                                          ) : null}
                                          <div className="ct-cop-fup-yesno">
                                            <button
                                              type="button"
                                              className="ct-cop-fup-pill"
                                              onClick={() => void sendPrompt(f0.prompt)}
                                            >
                                              <span className="ct-cop-fup-pill__arr">
                                                <CopIcon name="returnArrow" sm />
                                              </span>
                                              <span>{f0.label || "Yes"}</span>
                                            </button>
                                          </div>
                                        </>
                                      );
                                    }
                                    return (
                                      <>
                                        {showClosingQ ? (
                                          <p className="ct-cop-closing-q">
                                            {renderInlineNodes(t.closing_question || "", `cq-${t.id}`, navigateFromCopilot)}
                                          </p>
                                        ) : null}
                                        {mode === "cards" && items.length > 0 ? (
                                          <div className="ct-cop-fup-block">
                                            <div className="ct-cop-fup-head">To explore this further:</div>
                                            <div
                                              className={
                                                items.length === 1
                                                  ? "ct-cop-fup-cards ct-cop-fup-cards--single"
                                                  : "ct-cop-fup-cards"
                                              }
                                            >
                                              {items.map((f, fi) => (
                                                <button
                                                  key={`${fi}-${f.label}`}
                                                  type="button"
                                                  className="ct-cop-fup-card"
                                                  onClick={() => void sendPrompt(f.prompt)}
                                                >
                                                  <span className="ct-cop-fup-card__txt">{f.label}</span>
                                                  <span className="ct-cop-fup-card__arr">
                                                    <CopIcon name="returnArrow" sm />
                                                  </span>
                                                </button>
                                              ))}
                                            </div>
                                          </div>
                                        ) : null}
                                      </>
                                    );
                                  })()
                                : null}

                              {t.reply_markdown ? (
                                <div className="ct-cop-toolbar" role="toolbar" aria-label="Reply actions">
                                  <button
                                    type="button"
                                    className="ct-cop-tbtn ct-cop-tbtn--fb"
                                    data-active={t.feedback === "up" ? "true" : "false"}
                                    aria-pressed={t.feedback === "up"}
                                    title={t.feedback === "up" ? "Marked helpful" : "Good response"}
                                    aria-label="Good response"
                                    onClick={() => void handleFeedback(t.id, "up")}
                                  >
                                    <CopIcon name={t.feedback === "up" ? "thumbUpFill" : "thumbUp"} sm />
                                    <span className="ct-cop-tbtn__lbl">Helpful</span>
                                  </button>
                                  <button
                                    type="button"
                                    className="ct-cop-tbtn ct-cop-tbtn--fb"
                                    data-active={t.feedback === "down" ? "true" : "false"}
                                    aria-pressed={t.feedback === "down"}
                                    title={t.feedback === "down" ? "Marked disliked" : "Bad response"}
                                    aria-label="Bad response"
                                    onClick={() => void handleFeedback(t.id, "down")}
                                  >
                                    <CopIcon name={t.feedback === "down" ? "thumbDownFill" : "thumbDown"} sm />
                                    <span className="ct-cop-tbtn__lbl">Disliked</span>
                                  </button>
                                  <button
                                    type="button"
                                    className="ct-cop-tbtn"
                                    disabled={busy}
                                    title="Regenerate response"
                                    aria-label="Regenerate response"
                                    onClick={() => void sendPrompt(t.prompt, t)}
                                  >
                                    <CopIcon name="regen" sm />
                                  </button>
                                  <button
                                    type="button"
                                    className="ct-cop-tbtn"
                                    data-active={copied ? "true" : "false"}
                                    title={copied ? "Copied" : "Copy response"}
                                    aria-label="Copy response"
                                    onClick={() => {
                                      void copyTextToClipboard(t.reply_markdown);
                                      setCopiedTurnId(t.id);
                                      window.setTimeout(() => {
                                        setCopiedTurnId((cur) => (cur === t.id ? null : cur));
                                      }, 1600);
                                    }}
                                  >
                                    <CopIcon name={copied ? "check" : "copy"} sm />
                                  </button>
                                  <button
                                    type="button"
                                    className="ct-cop-tbtn"
                                    data-active={exportOpen ? "true" : "false"}
                                    title="Export reply"
                                    aria-label="Export reply"
                                    onClick={() => setExportTurnId((cur) => (cur === t.id ? null : t.id))}
                                  >
                                    <CopIcon name="download" sm />
                                  </button>
                                  {speechOk ? (
                                    <button
                                      type="button"
                                      className="ct-cop-tbtn ct-cop-tbtn--speak"
                                      data-speaking={speaking ? "true" : "false"}
                                      title={speaking ? "Stop reading" : "Read aloud"}
                                      aria-label="Read aloud"
                                      onClick={() => handleToggleSpeak(t)}
                                    >
                                      <CopIcon name="volume" sm />
                                    </button>
                                  ) : null}
                                  {exportOpen ? (
                                    <div className="ct-cop-export-pop" role="menu">
                                      <button
                                        type="button"
                                        className="ct-cop-pop__item"
                                        onClick={() => {
                                          setExportTurnId(null);
                                          copyPlain(t.reply_markdown);
                                        }}
                                      >
                                        <CopIcon name="copy" sm />
                                        <span>Copy plain text</span>
                                      </button>
                                      <button
                                        type="button"
                                        className="ct-cop-pop__item"
                                        onClick={() => {
                                          setExportTurnId(null);
                                          downloadBlob(
                                            "copilot-reply.md",
                                            t.reply_markdown,
                                            "text/markdown;charset=utf-8"
                                          );
                                        }}
                                      >
                                        <CopIcon name="file" sm />
                                        <span>Download Markdown (.md)</span>
                                      </button>
                                      {hasTable ? (
                                        <button
                                          type="button"
                                          className="ct-cop-pop__item"
                                          onClick={() => {
                                            setExportTurnId(null);
                                            const csv = extractMarkdownTablesCsv(t.reply_markdown);
                                            if (csv) downloadBlob("copilot-table.csv", csv, "text/csv;charset=utf-8");
                                          }}
                                        >
                                          <CopIcon name="chart" sm />
                                          <span>Download Table (.csv)</span>
                                        </button>
                                      ) : null}
                                    </div>
                                  ) : null}
                                </div>
                              ) : null}

                              {t.feedback === "down" ? (
                                t.fbFormOpen ? (
                                  <div className="ct-cop-fbcard" role="region" aria-label="Optional dislike feedback">
                                    <div className="ct-cop-fbcard__head">
                                      <span className="ct-cop-fbcard__title">What went wrong? (optional)</span>
                                      <button
                                        type="button"
                                        className="ct-cop-fbcard__close"
                                        aria-label="Close feedback prompt"
                                        onClick={() => handleSkipDislikeDetails(t.id)}
                                      >
                                        <CopIcon name="close" sm />
                                      </button>
                                    </div>
                                    <div className="ct-cop-fbchips">
                                      {DISLIKE_REASONS.map((r) => {
                                        const selected = (t.feedbackReasons || []).includes(r.id);
                                        return (
                                          <button
                                            key={r.id}
                                            type="button"
                                            className="ct-cop-fbchip"
                                            data-selected={selected ? "true" : "false"}
                                            aria-pressed={selected}
                                            onClick={() => handleToggleFeedbackReason(t.id, r.id)}
                                          >
                                            {r.label}
                                          </button>
                                        );
                                      })}
                                    </div>
                                    <textarea
                                      className="ct-cop-fbcard__input"
                                      maxLength={600}
                                      placeholder="Add details so CogniTara can improve this (optional)..."
                                      value={t.feedbackComment || ""}
                                      onChange={(e) => handleChangeFeedbackComment(t.id, e.target.value)}
                                    />
                                    <div className="ct-cop-fbcard__foot">
                                      <span className="ct-cop-fbcard__hint">Sent to CogniTara team</span>
                                      <div className="ct-cop-fbcard__acts">
                                        <button
                                          type="button"
                                          className="ct-cop-fbcard__btn"
                                          onClick={() => handleSkipDislikeDetails(t.id)}
                                        >
                                          Skip
                                        </button>
                                        <button
                                          type="button"
                                          className="ct-cop-fbcard__btn ct-cop-fbcard__btn--primary"
                                          disabled={Boolean(t.fbSending)}
                                          onClick={() => void handleSubmitDislikeDetails(t.id)}
                                        >
                                          {t.fbSending ? "Sending..." : "Send feedback"}
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="ct-cop-fbstatus">
                                    <span>Feedback sent to CogniTara.</span>
                                    <button
                                      type="button"
                                      className="ct-cop-fbstatus__edit"
                                      onClick={() => handleEditDislikeDetails(t.id)}
                                    >
                                      Edit reason
                                    </button>
                                  </div>
                                )
                              ) : null}
                            </>
                          ) : null}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="ct-cop-foot" ref={footRef}>
          <input
            ref={photoInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files?.length) void handleFilesSelected(e.target.files);
              e.target.value = "";
            }}
          />
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.xlsx,.csv,.txt,.json"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files?.length) void handleFilesSelected(e.target.files);
              e.target.value = "";
            }}
          />

          {slashOpen ? (
            <div className="ct-cop-slash" role="region" aria-label="Slash commands">
              <div className="ct-cop-slash__head">
                <span>Slash commands</span>
                <span className="ct-cop-slash__hint">Enter to pick &middot; Esc</span>
              </div>
              <div className="ct-cop-slash__list" role="listbox">
                {slashItems.map((item, idx) => {
                  const active = idx === slashIndex;
                  return (
                    <button
                      key={item.cmd}
                      type="button"
                      className="ct-cop-slash__item"
                      role="option"
                      aria-selected={active}
                      data-active={active ? "true" : "false"}
                      onMouseEnter={() => setSlashIndex(idx)}
                      onClick={() => applySlashChoice(item)}
                    >
                      <span className="ct-cop-slash__cmd">{item.cmd}</span>
                      <span className="ct-cop-slash__body">
                        <span className="ct-cop-slash__title">{item.title}</span>
                        <span className="ct-cop-slash__desc">{item.desc}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {popOpen ? (
            <div className="ct-cop-pop" role="menu">
              <div className="ct-cop-pop__group">Attach (up to 5)</div>
              <button
                type="button"
                className="ct-cop-pop__item"
                onClick={() => {
                  setPopOpen(false);
                  photoInputRef.current?.click();
                }}
              >
                <CopIcon name="photo" sm />
                <span>Upload photo or take picture</span>
              </button>
              <button
                type="button"
                className="ct-cop-pop__item"
                onClick={() => {
                  setPopOpen(false);
                  fileInputRef.current?.click();
                }}
              >
                <CopIcon name="file" sm />
                <span>Upload file (PDF, DOCX, XLSX, CSV, TXT)</span>
              </button>
              <div className="ct-cop-pop__div" />
              <div className="ct-cop-pop__group">Saved prompts</div>
              <div className="ct-cop-sp-list">
                {savedPromptsLoading && savedPrompts.length === 0 ? (
                  <div className="ct-cop-sp-empty">Loading saved prompts...</div>
                ) : savedPrompts.length > 0 ? (
                  savedPrompts.map((sp) => (
                    <div className="ct-cop-sp-row" key={sp.id}>
                      <button
                        type="button"
                        className="ct-cop-sp-item"
                        title={sp.prompt}
                        onClick={() => fillComposerTemplate(sp.prompt)}
                      >
                        {sp.title || sp.prompt || "Saved prompt"}
                      </button>
                      <button
                        type="button"
                        className="ct-cop-sp-del"
                        aria-label="Delete saved prompt"
                        onClick={() => void deleteSavedPrompt(sp.id)}
                      >
                        &times;
                      </button>
                    </div>
                  ))
                ) : (
                  <div className="ct-cop-sp-empty">Save prompts you reuse often.</div>
                )}
              </div>
              <button
                type="button"
                className="ct-cop-pop__item"
                onClick={() => {
                  setPopOpen(false);
                  void savePromptTemplate(input);
                }}
              >
                <CopIcon name="plus" sm />
                <span>Save current prompt...</span>
              </button>
              <div className="ct-cop-pop__div" />
              <div className="ct-cop-pop__group">Smart workflows</div>
              {smartWorkflows.map((wf) => (
                <button
                  key={wf.label}
                  type="button"
                  className="ct-cop-pop__item"
                  onClick={() => {
                    if (wf.mode === "fill") fillComposerTemplate(wf.value);
                    else void sendPrompt(wf.value);
                  }}
                >
                  <CopIcon name={wf.ico} sm />
                  <span>{wf.label}</span>
                </button>
              ))}
              <div className="ct-cop-pop__div" />
              <div className="ct-cop-pop__group">Quick prompts</div>
              {starters.map((st) => (
                <button
                  key={st.label}
                  type="button"
                  className="ct-cop-pop__item"
                  onClick={() => void sendPrompt(st.prompt)}
                >
                  <CopIcon name={st.ico} sm />
                  <span>{st.label}</span>
                </button>
              ))}
            </div>
          ) : null}

          {pendingAttachments.length > 0 || uploading ? (
            <div className="ct-cop-att-strip">
              {pendingAttachments.map((att, idx) => {
                const sub = att.local_questions.length
                  ? `${att.local_questions.length} Qs ready`
                  : att.kind === "image"
                  ? "Image"
                  : att.kind.toUpperCase();
                return (
                  <div className="ct-cop-att-chip" key={`${att.filename}-${idx}`}>
                    {att.images[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img className="ct-cop-att-thumb" src={att.images[0]} alt="" />
                    ) : (
                      <span className="ct-cop-att-ico">
                        <CopIcon name={att.kind === "image" ? "photo" : "file"} sm />
                      </span>
                    )}
                    <div className="ct-cop-att-chip__body">
                      <span className="ct-cop-att-chip__name">{att.filename}</span>
                      <span className="ct-cop-att-chip__meta">{sub}</span>
                    </div>
                    <button
                      type="button"
                      className="ct-cop-att-chip__x"
                      aria-label="Remove attachment"
                      onClick={() => setPendingAttachments((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <CopIcon name="close" sm />
                    </button>
                  </div>
                );
              })}
              {uploading ? (
                <div className="ct-cop-att-chip">
                  <span className="ct-cop-think__spin" />
                  <span className="ct-cop-att-chip__name">Reading file...</span>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="ct-cop-capsule">
            <button
              type="button"
              className="ct-cop-plusbtn"
              title="Attach photo, file, or smart workflow"
              aria-label="Attach or smart workflows"
              aria-expanded={popOpen}
              onClick={() => {
                setSlashDismissed(true);
                setPopOpen((v) => {
                  const next = !v;
                  if (next && !savedPromptsLoaded) void loadSavedPrompts();
                  return next;
                });
              }}
            >
              <CopIcon name="plus" />
            </button>
            <textarea
              ref={inputRef}
              id="ctCopInput"
              className="ct-cop-composer__input"
              rows={1}
              value={input}
              onChange={(e) => {
                const nextVal = e.target.value;
                setInput(nextVal);
                setSlashDismissed(false);
                if (/^\/[^\s]*$/.test(nextVal)) {
                  setPopOpen(false);
                }
              }}
              onKeyDown={(e) => {
                if (slashOpen && slashItems.length > 0) {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSlashIndex((cur) => (cur + 1) % slashItems.length);
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSlashIndex((cur) => (cur - 1 + slashItems.length) % slashItems.length);
                    return;
                  }
                  if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
                    e.preventDefault();
                    applySlashChoice(slashItems[slashIndex] || slashItems[0]);
                    return;
                  }
                  if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    setSlashDismissed(true);
                    return;
                  }
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (!busy && canSend) void sendPrompt(input);
                }
              }}
              onPaste={(e) => {
                const items = e.clipboardData?.items;
                if (!items) return;
                const imgs: File[] = [];
                for (let i = 0; i < items.length; i++) {
                  if (items[i].kind === "file" && items[i].type?.startsWith("image/")) {
                    const f = items[i].getAsFile();
                    if (f) imgs.push(f);
                  }
                }
                if (imgs.length) {
                  e.preventDefault();
                  void handleFilesSelected(imgs);
                }
              }}
              placeholder="Ask Copilot"
              aria-label="Message Copilot"
            />
            {busy ? (
              <button
                type="button"
                id="ctCopSendBtn"
                className="ct-cop-send ct-cop-send--stop"
                aria-label="Stop generating"
                onClick={stopGeneration}
              >
                <CopIcon name="stop" />
              </button>
            ) : (
              <button
                type="button"
                id="ctCopSendBtn"
                className="ct-cop-send"
                aria-label="Send message"
                disabled={!canSend}
                onClick={() => void sendPrompt(input)}
              >
                <CopIcon name="send" />
              </button>
            )}
          </div>
          <p className="ct-cop-disclaimer">Copilot can make mistakes. Actions wait for your confirmation.</p>
        </div>

        {dragging ? (
          <div className="ct-cop-dropzone">
            <CopIcon name="file" />
            <span>Drop photo or exam file to attach</span>
            <span className="ct-cop-dropzone__sub">PNG, JPG, WEBP, PDF, DOCX, XLSX, CSV, TXT</span>
          </div>
        ) : null}
      </aside>
    </div>
  );

  return createPortal(drawerTree, document.body);
}

/* -------------------------------------------------------------------------- */
/* Question Patch Sub-Component (with Target Exam/Section Picker & Read-Only) */
/* -------------------------------------------------------------------------- */

type EditableAddQuestion = Extract<CopilotOp, { op: "add" }>["question"];

function QuestionPatchBlock({
  turn,
  profile,
  onNavigate,
  onTargetChange,
  onUpdateQuestion,
  onToggleAll,
  onToggleOne,
  onDiscard,
  onApply,
  onUndo,
}: {
  turn: CopilotTurn;
  profile: ActorProfile | null;
  onNavigate?: (href: string) => void;
  onTargetChange: (updater: (prev: TargetChoice) => TargetChoice) => void;
  onUpdateQuestion: (idx: number, updater: (q: EditableAddQuestion) => EditableAddQuestion) => void;
  onToggleAll: (nextAll: boolean) => void;
  onToggleOne: (idx: number, checked: boolean) => void;
  onDiscard: () => void;
  onApply: () => void;
  onUndo: () => void;
}) {
  const [targetPickerOpen, setTargetPickerOpen] = useState(false);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editingDraft, setEditingDraft] = useState<{
    question: string;
    option1: string;
    option2: string;
    option3: string;
    option4: string;
    answer: "A" | "B" | "C" | "D";
    explanation: string;
  } | null>(null);

  const qp = turn.question_patch;
  if (!qp) return null;

  const verifs: CopilotVerification[] = qp.verifications || [];
  const wrong = verifs.filter((v) => v.status === "wrong");
  const amb = verifs.filter((v) => v.status === "ambiguous");
  const ok = verifs.filter((v) => v.status === "correct");
  const flagged = [...wrong, ...amb];
  const ops = qp.ops || [];
  const sel = turn.selected || ops.map(() => true);
  const selCount = sel.filter(Boolean).length;
  const isAddCard = isUploadAddPatch(qp);
  const isGeneratedCard = qp.source_mode === "generated";
  const isBankCard = qp.source_mode === "bank";
  const cardHeading = isBankCard
    ? `${ops.length} ${ops.length === 1 ? "bank question" : "bank questions"}`
    : isGeneratedCard
    ? `${ops.length} ${ops.length === 1 ? "generated question" : "generated questions"}`
    : isAddCard
    ? `${ops.length} ${ops.length === 1 ? "extracted question" : "extracted questions"}`
    : `${ops.length} ${ops.length === 1 ? "proposed change" : "proposed changes"}`;
  const targetTitle = isBankCard
    ? "Review selected bank questions"
    : isGeneratedCard
    ? "Review generated questions \u00b7 tap any option to switch key"
    : isAddCard
    ? "Review extracted questions before adding"
    : `${qp.exam_name ? `${qp.exam_name} \u00b7 ` : ""}${qp.section_name || "Questions"}`;

  const isCePatch = isCeExamPatch(qp, profile);
  const exams = getTargetExamOptionsForPatch(qp, profile);
  const tc = turn.targetChoice || buildDefaultTargetChoice(qp, profile);
  const selectedExam = exams.find((e) => String(e.id) === tc.examId);
  const sections = selectedExam?.sections || [];
  const selectedSec = sections.find((s) => String(s.id) === tc.sectionId) || sections[0];
  const classOpts =
    profile?.assigned_classes && profile.assigned_classes.length > 0
      ? profile.assigned_classes
      : profile?.available_classes || [];

  const destSummary =
    tc.examId === "__new__"
      ? tc.newName.trim()
        ? `${isCePatch ? "New Common Entrance" : "New exam"}: ${tc.newName.trim()}`
        : isCePatch
        ? "Create new Common Entrance exam"
        : "Create new exam"
      : `${selectedExam ? selectedExam.name : qp.exam_name || (isCePatch ? "Selected Common Entrance" : "Selected exam")} \u00b7 ${
          selectedSec ? selectedSec.name : qp.section_name || "Section A"
        }`;
  const showFullPicker = Boolean(targetPickerOpen || tc.examId === "__new__" || !selectedExam);

  const doneHref = safeRelativeHref(turn.patchHref);

  return (
    <>
      {verifs.length > 0 ? (
        <div className="ct-cop-audit">
          <div className="ct-cop-audit__grid">
            <div className="ct-cop-audit__stat">
              <span className="ct-cop-audit__val">{qp.stats?.verified_correct ?? ok.length}</span>
              <span className="ct-cop-audit__lbl">Correct</span>
            </div>
            <div className="ct-cop-audit__stat" data-emph={wrong.length ? "true" : "false"}>
              <span className="ct-cop-audit__val">{qp.stats?.flagged_wrong ?? wrong.length}</span>
              <span className="ct-cop-audit__lbl">Wrong</span>
            </div>
            <div className="ct-cop-audit__stat">
              <span className="ct-cop-audit__val">{qp.stats?.ambiguous ?? amb.length}</span>
              <span className="ct-cop-audit__lbl">Unclear</span>
            </div>
          </div>

          {flagged.length > 0 ? (
            <div className="ct-cop-flags">
              {flagged.map((v, i) => (
                <div className="ct-cop-flag" key={i}>
                  <div className="ct-cop-flag__top">
                    <span className="ct-cop-qtag">Q{v.index}</span>
                    <span>
                      {v.status === "wrong"
                        ? `Marked ${v.current_answer}, should be ${v.suggested_answer}`
                        : "Needs review"}
                    </span>
                  </div>
                  {v.note ? (
                    <div className="ct-cop-flag__note">
                      <MathText text={escapeHtml(v.note)} />
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}

          {ok.length > 0 ? (
            <details className="ct-cop-verified">
              <summary>Verified correct ({ok.length})</summary>
              <div className="ct-cop-verified__list">
                {ok.map((v, i) => (
                  <div className="ct-cop-verified__row" key={i}>
                    <span className="ct-cop-qtag">Q{v.index}</span>
                    <span>
                      <MathText text={escapeHtml(v.note || `Verified (${v.current_answer})`)} />
                    </span>
                  </div>
                ))}
              </div>
            </details>
          ) : null}
        </div>
      ) : null}

      {ops.length > 0 ? (
        turn.historical ? (
          <div className="ct-cop-card ct-cop-card--readonly">
            <div className="ct-cop-card__head">
              <div>
                <div className="ct-cop-card__title">
                  {qp.summary || `${ops.length} question ${ops.length === 1 ? "change" : "changes"}`}
                </div>
                <div className="ct-cop-card__sub">
                  {turn.doneMsg || `${qp.exam_name ? `${qp.exam_name} \u00b7 ` : ""}${qp.section_name || "Questions"}`}
                </div>
              </div>
              <span className="ct-cop-readonly-pill">
                {turn.patchState === "applied"
                  ? "Applied"
                  : turn.patchState === "undone"
                  ? "Undone"
                  : turn.patchState === "cancelled" || turn.patchState === "discarded"
                  ? "Cancelled"
                  : "Historical proposal"}
              </span>
            </div>
          </div>
        ) : turn.patchState === "applied" ? (
          <div className="ct-cop-done">
            <div className="ct-cop-done__left">
              <span className="ct-cop-done__dot">
                <CopIcon name="check" sm />
              </span>
              <span>{turn.doneMsg || "Applied changes."}</span>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              {doneHref ? (
                <Link
                  className="ct-cop-btn"
                  href={doneHref}
                  onClick={(e) => {
                    if (onNavigate && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                      e.preventDefault();
                      onNavigate(doneHref);
                    }
                  }}
                >
                  Open
                </Link>
              ) : null}
              {turn.patchUndo ? (
                <button type="button" className="ct-cop-btn" onClick={onUndo}>
                  <CopIcon name="undo" sm />
                  Undo
                </button>
              ) : null}
            </div>
          </div>
        ) : turn.patchState === "undone" || turn.patchState === "discarded" || turn.patchState === "cancelled" ? (
          <div className="ct-cop-note">
            <span>{turn.patchState === "undone" ? turn.doneMsg || "Changes undone." : "Changes discarded."}</span>
          </div>
        ) : (
          <div className="ct-cop-card" role="group" aria-label="Proposed question changes">
            <div className="ct-cop-card__head">
              <div>
                <div
                  className="ct-cop-card__title"
                  style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}
                >
                  <span>{cardHeading}</span>
                  {isBankCard ? (
                    <span className="ct-cop-card__badge">Bank</span>
                  ) : isGeneratedCard ? (
                    <span className="ct-cop-card__badge">Generated</span>
                  ) : qp.source_mode === "upload" ? (
                    <span className="ct-cop-card__badge">Extracted</span>
                  ) : null}
                </div>
                <div className="ct-cop-card__sub">{targetTitle}</div>
              </div>
              <button
                type="button"
                className="ct-cop-card__toggle"
                onClick={() => onToggleAll(selCount !== ops.length)}
              >
                {selCount === ops.length ? "Clear all" : "Select all"}
              </button>
            </div>

            {isAddCard ? (
              <>
                <div className="ct-cop-qrev__dest">
                  <span className="ct-cop-qrev__dest-txt">
                    Adding to: <strong>{destSummary}</strong>
                  </span>
                  <button
                    type="button"
                    className="ct-cop-qrev__dest-btn"
                    onClick={() => setTargetPickerOpen((v) => !v)}
                  >
                    {showFullPicker ? "Done" : "Change"}
                  </button>
                </div>

                {showFullPicker ? (
                  <div className="ct-cop-target">
                    <div className="ct-cop-target__row">
                      <label className="ct-cop-target__label">
                        {isCePatch ? "Target Common Entrance exam" : "Target exam"}
                        <select
                          className="ct-cop-target__select"
                          value={tc.examId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            const found = exams.find((x) => String(x.id) === nextId);
                            const firstSec = found?.sections?.[0];
                            onTargetChange((prev) => ({
                              ...prev,
                              examId: nextId,
                              sectionId: firstSec && firstSec.id ? String(firstSec.id) : "",
                            }));
                          }}
                        >
                          {exams.map((ex) => {
                            const clsLbl = ex.target_class || ex.class_name || "";
                            return (
                              <option key={ex.id} value={String(ex.id)}>
                                {ex.name}
                                {clsLbl ? ` (${clsLbl})` : ""}
                              </option>
                            );
                          })}
                          <option value="__new__">
                            {isCePatch ? "+ Create new Common Entrance exam..." : "+ Create new exam..."}
                          </option>
                        </select>
                      </label>

                      {tc.examId !== "__new__" ? (
                        <label className="ct-cop-target__label">
                          Section
                          <select
                            className="ct-cop-target__select"
                            value={tc.sectionId}
                            onChange={(e) => onTargetChange((prev) => ({ ...prev, sectionId: e.target.value }))}
                          >
                            {sections.length > 0 ? (
                              sections.map((sec, si) => (
                                <option key={`${sec.id}-${si}`} value={sec.id ? String(sec.id) : ""}>
                                  {sec.name}
                                </option>
                              ))
                            ) : (
                              <option value="">Section A</option>
                            )}
                          </select>
                        </label>
                      ) : null}
                    </div>

                    {tc.examId === "__new__" ? (
                      <div className="ct-cop-target__new">
                        <label className="ct-cop-target__label ct-cop-target__new-full">
                          {isCePatch ? "New Common Entrance name" : "New exam name"}
                          <input
                            type="text"
                            className="ct-cop-target__input"
                            value={tc.newName}
                            placeholder={isCePatch ? "e.g. 2027 JSS 1 Entrance Examination" : "e.g. SS 2 Physics Midterm"}
                            onChange={(e) => onTargetChange((prev) => ({ ...prev, newName: e.target.value }))}
                          />
                        </label>
                        <label className="ct-cop-target__label">
                          {isCePatch ? "Target admission class" : "Class"}
                          {classOpts.length > 0 ? (
                            <select
                              className="ct-cop-target__select"
                              value={tc.newClass}
                              onChange={(e) => onTargetChange((prev) => ({ ...prev, newClass: e.target.value }))}
                            >
                              {classOpts.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              className="ct-cop-target__input"
                              value={tc.newClass}
                              placeholder={isCePatch ? "JSS 1" : "SS 2"}
                              onChange={(e) => onTargetChange((prev) => ({ ...prev, newClass: e.target.value }))}
                            />
                          )}
                        </label>
                        <label className="ct-cop-target__label">
                          Duration (mins)
                          <input
                            type="number"
                            min={5}
                            max={240}
                            className="ct-cop-target__input"
                            value={tc.newDuration}
                            onChange={(e) => onTargetChange((prev) => ({ ...prev, newDuration: e.target.value }))}
                          />
                        </label>
                        {isCePatch ? (
                          <label className="ct-cop-target__label">
                            Cutoff (%)
                            <input
                              type="number"
                              min={1}
                              max={100}
                              className="ct-cop-target__input"
                              value={tc.newPassMark || "50"}
                              onChange={(e) => onTargetChange((prev) => ({ ...prev, newPassMark: e.target.value }))}
                            />
                          </label>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </>
            ) : null}

            {(() => {
              const pgTitle = qp.passage_group
                ? qp.passage_group.group_name || qp.passage_group.title || ""
                : "";
              const pgBody = qp.passage_group
                ? qp.passage_group.group_content || qp.passage_group.passage || qp.passage_group.content || ""
                : "";
              if (!qp.passage_group || (!pgTitle && !pgBody)) return null;
              return (
                <div className="ct-cop-qrev__passage">
                  <span className="ct-cop-qrev__passage-lbl">Linked comprehension passage</span>
                  {pgTitle ? <div className="ct-cop-qrev__passage-title">{pgTitle}</div> : null}
                  <div className="ct-cop-qrev__passage-body">
                    <MathText text={escapeHtml(pgBody)} />
                  </div>
                </div>
              );
            })()}

            <div className="ct-cop-card__list">
              {ops.map((op, idx) => {
                const on = sel[idx] !== false;
                const kindLbl =
                  op.op === "remove"
                    ? "Remove"
                    : op.op === "add"
                    ? isBankCard
                      ? "Bank"
                      : "New"
                    : op.category === "answer_fix"
                    ? "Answer fix"
                    : "Edit";
                const rawQ =
                  op.op === "add" ? (op.question as unknown as Record<string, unknown> | undefined) : undefined;
                const bloomLvl = String(
                  rawQ?.bloom_level || (op as unknown as Record<string, unknown>)?.bloom_level || ""
                ).trim();

                if (op.op === "add" && op.question) {
                  const q = op.question;
                  const curAns = resolveAnswerLetter(q.answer, q.option1, q.option2, q.option3, q.option4);
                  const isEditing = editingIdx === idx && editingDraft !== null;
                  const optPairs: Array<["A" | "B" | "C" | "D", string]> = (
                    [
                      ["A", String(q.option1 || "")],
                      ["B", String(q.option2 || "")],
                      ["C", String(q.option3 || "")],
                      ["D", String(q.option4 || "")],
                    ] as Array<["A" | "B" | "C" | "D", string]>
                  ).filter((pair) => pair[1].trim() !== "");
                  const rawSvg = typeof rawQ?.diagram_svg === "string" ? sanitizeDiagramSvg(rawQ.diagram_svg) : "";
                  const rawImgData =
                    typeof q.image_data === "string" && q.image_data.startsWith("data:image/png;base64,")
                      ? q.image_data
                      : "";

                  return (
                    <div className="ct-cop-change" key={idx} data-on={on ? "true" : "false"}>
                      <input
                        type="checkbox"
                        className="ct-cop-check"
                        checked={on}
                        aria-label={`Include question ${idx + 1}`}
                        onChange={(e) => onToggleOne(idx, e.target.checked)}
                      />
                      <div className="ct-cop-change__body">
                        <div className="ct-cop-qitem__head">
                          <div className="ct-cop-qitem__meta">
                            <span className="ct-cop-qtag">#{idx + 1}</span>
                            <span className="ct-cop-kind">{kindLbl}</span>
                            {bloomLvl ? <span className="ct-cop-bloom-pill">{bloomLvl}</span> : null}
                          </div>
                          {!isEditing ? (
                            <button
                              type="button"
                              className="ct-cop-qitem__editbtn"
                              onClick={(e) => {
                                e.stopPropagation();
                                e.preventDefault();
                                setEditingIdx(idx);
                                setEditingDraft({
                                  question: String(q.question || ""),
                                  option1: String(q.option1 || ""),
                                  option2: String(q.option2 || ""),
                                  option3: String(q.option3 || ""),
                                  option4: String(q.option4 || ""),
                                  answer: curAns,
                                  explanation: String(q.explanation || ""),
                                });
                              }}
                            >
                              Edit
                            </button>
                          ) : null}
                        </div>

                        {isEditing && editingDraft ? (
                          <div className="ct-cop-qedit">
                            <label className="ct-cop-qedit__lbl">
                              Question stem
                              <textarea
                                className="ct-cop-qedit__ta"
                                value={editingDraft.question}
                                onChange={(e) =>
                                  setEditingDraft((d) => (d ? { ...d, question: e.target.value } : d))
                                }
                              />
                            </label>
                            <div className="ct-cop-qedit__grid">
                              <label className="ct-cop-qedit__lbl">
                                Option A
                                <input
                                  type="text"
                                  className="ct-cop-qedit__inp"
                                  value={editingDraft.option1}
                                  onChange={(e) =>
                                    setEditingDraft((d) => (d ? { ...d, option1: e.target.value } : d))
                                  }
                                />
                              </label>
                              <label className="ct-cop-qedit__lbl">
                                Option B
                                <input
                                  type="text"
                                  className="ct-cop-qedit__inp"
                                  value={editingDraft.option2}
                                  onChange={(e) =>
                                    setEditingDraft((d) => (d ? { ...d, option2: e.target.value } : d))
                                  }
                                />
                              </label>
                              <label className="ct-cop-qedit__lbl">
                                Option C
                                <input
                                  type="text"
                                  className="ct-cop-qedit__inp"
                                  value={editingDraft.option3}
                                  onChange={(e) =>
                                    setEditingDraft((d) => (d ? { ...d, option3: e.target.value } : d))
                                  }
                                />
                              </label>
                              <label className="ct-cop-qedit__lbl">
                                Option D
                                <input
                                  type="text"
                                  className="ct-cop-qedit__inp"
                                  value={editingDraft.option4}
                                  onChange={(e) =>
                                    setEditingDraft((d) => (d ? { ...d, option4: e.target.value } : d))
                                  }
                                />
                              </label>
                            </div>
                            <div className="ct-cop-qedit__ansrow">
                              <span className="ct-cop-qedit__lbl" style={{ margin: 0 }}>
                                Correct answer
                              </span>
                              <div className="ct-cop-qedit__ansbtns">
                                {ANSWER_LETTERS.map((L) => (
                                  <button
                                    key={L}
                                    type="button"
                                    className="ct-cop-qedit__ansbtn"
                                    data-active={editingDraft.answer === L ? "true" : "false"}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      e.preventDefault();
                                      setEditingDraft((d) => (d ? { ...d, answer: L } : d));
                                    }}
                                  >
                                    {L}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <label className="ct-cop-qedit__lbl">
                              Explanation (optional)
                              <input
                                type="text"
                                className="ct-cop-qedit__inp"
                                placeholder="Leave blank for no explanation"
                                value={editingDraft.explanation}
                                onChange={(e) =>
                                  setEditingDraft((d) => (d ? { ...d, explanation: e.target.value } : d))
                                }
                              />
                            </label>
                            <div className="ct-cop-qedit__acts">
                              <button
                                type="button"
                                className="ct-cop-btn ct-cop-btn--ghost"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  e.preventDefault();
                                  setEditingIdx(null);
                                  setEditingDraft(null);
                                }}
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                className="ct-cop-btn ct-cop-btn--primary"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  e.preventDefault();
                                  if (!editingDraft.question.trim()) {
                                    showCtToast("Question stem cannot be empty.", "bad");
                                    return;
                                  }
                                  onUpdateQuestion(idx, (prev) => ({
                                    ...prev,
                                    question: editingDraft.question.trim(),
                                    option1: editingDraft.option1.trim(),
                                    option2: editingDraft.option2.trim(),
                                    option3: editingDraft.option3.trim(),
                                    option4: editingDraft.option4.trim(),
                                    answer: editingDraft.answer,
                                    explanation: editingDraft.explanation.trim(),
                                  }));
                                  setEditingIdx(null);
                                  setEditingDraft(null);
                                }}
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="ct-cop-qitem__stem">
                              <MathText text={escapeHtml(q.question || "")} />
                            </div>
                            {rawSvg ? (
                              <div
                                className="ct-cop-qrev__thumb"
                                dangerouslySetInnerHTML={{ __html: rawSvg }}
                              />
                            ) : rawImgData ? (
                              <div className="ct-cop-qrev__thumb">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={rawImgData} alt="Question diagram" />
                              </div>
                            ) : null}
                            {optPairs.length > 0 ? (
                              <div className="ct-cop-qopts">
                                {optPairs.map(([L, optText]) => {
                                  const isRight = curAns === L;
                                  return (
                                    <button
                                      key={L}
                                      type="button"
                                      className="ct-cop-qopt"
                                      data-correct={isRight ? "true" : "false"}
                                      aria-pressed={isRight}
                                      title={`Set ${L} as correct answer`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        e.preventDefault();
                                        onUpdateQuestion(idx, (prev) => ({ ...prev, answer: L }));
                                      }}
                                    >
                                      <span className="ct-cop-qopt__let">{L}</span>
                                      <span className="ct-cop-qopt__txt">
                                        <MathText text={escapeHtml(optText)} />
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="ct-cop-delta__row">
                                <span className="ct-cop-delta__key">Answer</span>
                                <span className="ct-cop-ans ct-cop-ans--new">
                                  <span className="ct-cop-ans__let">{curAns}</span>
                                </span>
                              </div>
                            )}
                            {q.explanation ? (
                              <div className="ct-cop-qitem__exp">
                                <strong>Note:</strong> <MathText text={escapeHtml(q.explanation)} />
                              </div>
                            ) : null}
                          </>
                        )}
                      </div>
                    </div>
                  );
                }

                return (
                  <label className="ct-cop-change" key={idx} data-on={on ? "true" : "false"}>
                    <input
                      type="checkbox"
                      className="ct-cop-check"
                      checked={on}
                      onChange={(e) => onToggleOne(idx, e.target.checked)}
                    />
                    <span className="ct-cop-change__body">
                      <span className="ct-cop-change__meta">
                        <span className="ct-cop-qtag">{op.op !== "add" ? `Q${op.index}` : `#${idx + 1}`}</span>
                        <span className="ct-cop-kind">{kindLbl}</span>
                        {bloomLvl ? <span className="ct-cop-bloom-pill">{bloomLvl}</span> : null}
                      </span>
                      {op.reason ? (
                        <span className="ct-cop-change__reason">
                          <MathText text={escapeHtml(op.reason)} />
                        </span>
                      ) : null}
                      {op.op === "update" && op.patch ? (
                        <div className="ct-cop-delta">
                          {op.patch.answer ? (
                            <div className="ct-cop-delta__row">
                              <span className="ct-cop-delta__key">Answer</span>
                              <span className="ct-cop-ans ct-cop-ans--new">
                                <span className="ct-cop-ans__let">{op.patch.answer}</span>
                              </span>
                            </div>
                          ) : null}
                          {op.patch.question ? (
                            <div className="ct-cop-delta__row">
                              <span className="ct-cop-delta__key">Stem</span>
                              <span className="ct-cop-delta__add">
                                <MathText text={escapeHtml(op.patch.question)} />
                              </span>
                            </div>
                          ) : null}
                          {op.patch.explanation === "" ? (
                            <div className="ct-cop-delta__row">
                              <span className="ct-cop-delta__key">Note</span>
                              <span className="ct-cop-delta__del">Explanation removed</span>
                            </div>
                          ) : op.patch.explanation ? (
                            <div className="ct-cop-delta__row">
                              <span className="ct-cop-delta__key">Note</span>
                              <span className="ct-cop-delta__add">
                                <MathText text={escapeHtml(op.patch.explanation)} />
                              </span>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </span>
                  </label>
                );
              })}
            </div>
            <div className="ct-cop-qrev__foot">
              <span className="ct-cop-card__sel">
                {selCount} of {ops.length} selected
              </span>
              <div className="ct-cop-card__btns">
                <button type="button" className="ct-cop-btn ct-cop-btn--ghost" onClick={onDiscard}>
                  Discard
                </button>
                <button
                  type="button"
                  className="ct-cop-btn ct-cop-btn--primary"
                  disabled={selCount === 0 || turn.patchState === "applying"}
                  onClick={onApply}
                >
                  <CopIcon name="check" sm />
                  {turn.patchState === "applying"
                    ? "Saving..."
                    : isAddCard
                    ? `Add ${selCount} ${selCount === 1 ? "question" : "questions"}`
                    : `Apply ${selCount} ${selCount === 1 ? "change" : "changes"}`}
                </button>
              </div>
            </div>
          </div>
        )
      ) : null}
    </>
  );
}
