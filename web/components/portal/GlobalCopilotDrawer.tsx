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
import type { ParsedDocQuestion } from "@/lib/document-parser";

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
  state: "pending" | "running" | "done" | "undone" | "cancelled";
  resultMsg?: string;
  errorMsg?: string;
  href?: string;
  undo_payload?: Record<string, unknown> | null;
}

interface QuestionPatchData extends CopilotResponsePayload {
  target_mode?: "staged" | "live";
  target_exam_id?: number | null;
  target_section_id?: number | null;
  exam_name?: string;
  section_name?: string;
}

interface LiveUndoPayload {
  restore_rows: Array<Record<string, unknown>>;
  delete_ids: number[];
}

interface CopilotTurn {
  id: number;
  prompt: string;
  status: "thinking" | "ready" | "stopped" | "error";
  statusLabel?: string;
  steps?: string[];
  reply_markdown: string;
  provider_label?: string;
  tool_trace: ToolTraceItem[];
  question_patch?: QuestionPatchData | null;
  patchState?: "pending" | "applying" | "applied" | "undone" | "discarded";
  selected?: boolean[];
  patchUndo?: { mode: "live"; examId: number; payload: LiveUndoPayload } | { mode: "staged"; snapshot: ParsedDocQuestion[] } | null;
  doneMsg?: string;
  actions: ActionItem[];
  followups: string[];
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
  arrowRight: (
    <>
      <line x1="5" y1="12" x2="19" y2="12" />
      <polyline points="12 5 19 12 12 19" />
    </>
  ),
  spark: <path d="M12 3l1.9 5.3L19 10.2l-5.1 1.9L12 17.4l-1.9-5.3L5 10.2l5.1-1.9L12 3z" />,
};

function CopIcon({ name, sm }: { name: keyof typeof ICONS; sm?: boolean }) {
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
      {ICONS[name]}
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Helpers: Route context, Starters, Safe Href, Safe Markdown + KaTeX         */
/* -------------------------------------------------------------------------- */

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

function normalizePortalPath(pathname: string): string {
  return (pathname || "/").replace(/^\/p-host(?=\/|$)/, "") || "/";
}

function inferRouteContext(pathname: string) {
  const path = normalizePortalPath(pathname);
  const ctx: {
    route: string;
    page_type: string;
    exam_id: number | null;
    section_id: number | null;
    student_id: number | null;
    class_name: string;
  } = {
    route: path,
    page_type: "general",
    exam_id: null,
    section_id: null,
    student_id: null,
    class_name: "",
  };

  const mExQ = path.match(/\/(?:teacher|admin)\/exam\/(\d+)\/questions/);
  if (mExQ) {
    ctx.page_type = "exam_questions";
    ctx.exam_id = Number(mExQ[1]);
  }
  const mExRes = path.match(/\/(?:teacher|admin)\/exam\/(\d+)\/(?:results|analytics)/);
  if (mExRes) {
    ctx.page_type = "exam_results";
    ctx.exam_id = Number(mExRes[1]);
  }
  const mEx = path.match(/\/(?:teacher|admin)\/exam\/(\d+)/);
  if (mEx && !ctx.exam_id) {
    ctx.exam_id = Number(mEx[1]);
  }
  const mStu = path.match(/\/(?:teacher|admin)\/student(?:s)?\/(\d+)/);
  if (mStu) {
    ctx.page_type = "student_profile";
    ctx.student_id = Number(mStu[1]);
  }
  if (path.includes("pending-students")) ctx.page_type = "approvals";
  else if (path.includes("results") || path.includes("analytics")) {
    if (ctx.page_type === "general") ctx.page_type = "results";
  } else if (path.includes("import-exam")) ctx.page_type = "import_exam";
  else if (path.includes("warning-logs") || path.includes("audit-logs")) ctx.page_type = "logs";
  else if (path.includes("exams-management")) ctx.page_type = "exam_control";

  return ctx;
}

interface StarterItem {
  ico: keyof typeof ICONS;
  label: string;
  prompt: string;
}

function getContextStarters(role: "admin" | "teacher", pageType: string, hasQuestions: boolean): StarterItem[] {
  if (hasQuestions || pageType === "exam_questions" || pageType === "import_exam") {
    return [
      { ico: "shield", label: "Check if every answer key is correct", prompt: "Check if every answer key is correct" },
      { ico: "chart", label: "Which question is the hardest or unclear?", prompt: "Which question is the hardest or unclear?" },
      { ico: "edit", label: "Remove all explanations", prompt: "Remove all explanations" },
    ];
  }
  if (pageType === "results" || pageType === "exam_results") {
    return [
      { ico: "chart", label: "What is the most difficult question?", prompt: "What is the most difficult question?" },
      { ico: "spark", label: "Summarize student performance and weak spots", prompt: "Summarize student performance and weak spots" },
      { ico: "users", label: "Which students need extra help?", prompt: "Which students need extra help?" },
    ];
  }
  if (role === "admin") {
    return [
      { ico: "users", label: "Show pending approvals and active exams", prompt: "Show pending approvals and active exams" },
      { ico: "chart", label: "What were the hardest questions across exams?", prompt: "What were the hardest questions across exams?" },
      { ico: "shield", label: "Check recent warning and audit logs", prompt: "Check recent warning and audit logs" },
    ];
  }
  return [
    { ico: "chart", label: "Summarize my exam results and scores", prompt: "Summarize my exam results and scores" },
    { ico: "spark", label: "Which question did students miss most?", prompt: "Which question did students miss most?" },
    { ico: "edit", label: "Draft 5 practice questions on a topic", prompt: "Draft 5 practice questions on linear equations" },
  ];
}

function renderInlineNodes(text: string, keyPrefix: string): React.ReactNode[] {
  // Split inline code & math spans first so * and _ inside LaTeX or code are untouched
  const tokenRe = /(`[^`\n]+`|\$\$[\s\S]+?\$\$|\$[^\n$]+\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]|\*\*[^*\n]+\*\*|__[^_\n]+__|(?<!\*)\*[^*\n]+\*(?!\*))/g;
  const parts: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let idx = 0;

  while ((m = tokenRe.exec(text)) !== null) {
    if (m.index > last) {
      parts.push(<React.Fragment key={`${keyPrefix}-t${idx++}`}>{text.slice(last, m.index)}</React.Fragment>);
    }
    const tok = m[0];
    if (tok.startsWith("`") && tok.endsWith("`")) {
      parts.push(<code key={`${keyPrefix}-c${idx++}`}>{tok.slice(1, -1)}</code>);
    } else if (
      tok.startsWith("$") ||
      tok.startsWith("\\(") ||
      tok.startsWith("\\[")
    ) {
      parts.push(<MathText key={`${keyPrefix}-m${idx++}`} text={escapeHtml(tok)} />);
    } else if (
      (tok.startsWith("**") && tok.endsWith("**")) ||
      (tok.startsWith("__") && tok.endsWith("__"))
    ) {
      parts.push(
        <strong key={`${keyPrefix}-b${idx++}`}>
          {renderInlineNodes(tok.slice(2, -2), `${keyPrefix}-b${idx}`)}
        </strong>
      );
    } else if (tok.startsWith("*") && tok.endsWith("*")) {
      parts.push(
        <em key={`${keyPrefix}-i${idx++}`}>
          {renderInlineNodes(tok.slice(1, -1), `${keyPrefix}-i${idx}`)}
        </em>
      );
    } else {
      parts.push(<React.Fragment key={`${keyPrefix}-r${idx++}`}>{tok}</React.Fragment>);
    }
    last = m.index + tok.length;
  }

  if (last < text.length) {
    parts.push(<React.Fragment key={`${keyPrefix}-e${idx++}`}>{text.slice(last)}</React.Fragment>);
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

function CopTableCell({ raw, keyPrefix }: { raw: string; keyPrefix: string }) {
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
      <div className="ct-cop-cell">{renderInlineNodes(t, keyPrefix)}</div>
    </td>
  );
}

function CopilotMarkdown({ content }: { content: string }) {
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

      const hMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
      if (hMatch) {
        const lvl = hMatch[1].length;
        const inner = renderInlineNodes(hMatch[2], `h-${k}`);
        if (lvl === 1) out.push(<h1 key={`h-${k++}`}>{inner}</h1>);
        else if (lvl === 2) out.push(<h2 key={`h-${k++}`}>{inner}</h2>);
        else out.push(<h3 key={`h-${k++}`}>{inner}</h3>);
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
                {renderInlineNodes(ql, `bq-${k}-${qi}`)}
              </React.Fragment>
            ))}
          </blockquote>
        );
        continue;
      }

      if (
        trimmed.includes("|") &&
        i + 1 < lines.length &&
        /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
      ) {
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
                    <th key={hi}>{renderInlineNodes(h, `th-${k}-${hi}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bodyRows.map((row, ri) => (
                  <tr key={ri}>
                    {headers.map((_, ci) => (
                      <CopTableCell key={ci} raw={row[ci] ?? ""} keyPrefix={`td-${k}-${ri}-${ci}`} />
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
              <li key={ii}>{renderInlineNodes(it, `ul-${k}-${ii}`)}</li>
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
              <li key={ii}>{renderInlineNodes(it, `ol-${k}-${ii}`)}</li>
            ))}
          </ol>
        );
        continue;
      }

      const para: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,3})\s+/.test(lines[i].trim()) &&
        !/^[-*+]\s+/.test(lines[i].trim()) &&
        !/^\d+\.\s+/.test(lines[i].trim()) &&
        !lines[i].trim().startsWith(">") &&
        !/^\u0000CODEBLK\d+\u0000$/.test(lines[i].trim()) &&
        !(
          lines[i].includes("|") &&
          i + 1 < lines.length &&
          /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
        )
      ) {
        para.push(lines[i].trim());
        i++;
      }
      out.push(
        <p key={`p-${k++}`}>
          {para.map((pl, pi) => (
            <React.Fragment key={pi}>
              {pi > 0 ? <br /> : null}
              {renderInlineNodes(pl, `p-${k}-${pi}`)}
            </React.Fragment>
          ))}
        </p>
      );
    }

    return out;
  }, [content]);

  return <div className="ct-cop-md">{nodes}</div>;
}

/* -------------------------------------------------------------------------- */
/* Main Global Drawer                                                         */
/* -------------------------------------------------------------------------- */

const GREET_WORDS = "What can I help with,".split(" ");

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
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [popOpen, setPopOpen] = useState(false);
  const [openCount, setOpenCount] = useState(0);

  const seqRef = useRef(0);
  const busyRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const footRef = useRef<HTMLDivElement | null>(null);
  const turnsRef = useRef<CopilotTurn[]>([]);
  turnsRef.current = turns;

  useEffect(() => {
    setMounted(true);
  }, []);

  const storageKey = shellMeta ? `ct-copilot-v3:${shellMeta.role}` : null;

  // Replay the kinetic empty state intro every time the drawer opens
  useEffect(() => {
    if (open) setOpenCount((c) => c + 1);
  }, [open]);

  // Load persisted thread & wide preference per actor without leaking stale turns across actor switch
  useEffect(() => {
    if (!mounted) return;
    if (!storageKey) {
      setTurns([]);
      setHydratedKey(null);
      seqRef.current = 0;
      return;
    }
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      if (!raw) {
        setTurns([]);
        seqRef.current = 0;
        setHydratedKey(storageKey);
        return;
      }
      const data = JSON.parse(raw);
      if (data && typeof data === "object") {
        if (typeof data.wide === "boolean") setWide(data.wide);
        if (Array.isArray(data.turns)) {
          setTurns(data.turns);
          seqRef.current = data.turns.reduce((m: number, t: CopilotTurn) => Math.max(m, Number(t.id || 0)), 0);
        } else {
          setTurns([]);
          seqRef.current = 0;
        }
      }
    } catch {
      setTurns([]);
      seqRef.current = 0;
    }
    setHydratedKey(storageKey);
  }, [mounted, storageKey, setWide]);

  // Persist compact session state ONLY once storageKey has hydrated
  const persistSession = useCallback(
    (nextTurns: CopilotTurn[], nextWide: boolean) => {
      if (!storageKey) return;
      try {
        const compact = nextTurns.slice(-14).map((t) => ({
          id: t.id,
          prompt: t.prompt,
          status: t.status === "thinking" ? "stopped" : t.status,
          reply_markdown: t.reply_markdown || "",
          provider_label: t.provider_label || "",
          tool_trace: t.tool_trace || [],
          followups: t.followups || [],
          error: t.error || "",
          doneMsg: t.doneMsg || "",
          actions: (t.actions || []).map((a) => ({
            action_type: a.action_type,
            title: a.title,
            details: a.details,
            cautionary: a.cautionary,
            reversible: a.reversible,
            params: a.params,
            state: a.state === "running" ? "pending" : a.state,
            resultMsg: a.resultMsg,
            href: a.href,
          })),
        }));
        window.sessionStorage.setItem(storageKey, JSON.stringify({ wide: nextWide, turns: compact }));
      } catch {
        // ignore quota errors
      }
    },
    [storageKey]
  );

  useEffect(() => {
    if (!mounted || !storageKey || hydratedKey !== storageKey) return;
    persistSession(turns, wide);
  }, [mounted, storageKey, hydratedKey, turns, wide, persistSession]);

  // Close quick-prompt popover when clicking outside composer footer
  useEffect(() => {
    if (!popOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (footRef.current && !footRef.current.contains(e.target as Node)) {
        setPopOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [popOpen]);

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

  // Global keyboard shortcuts: Ctrl+J / Cmd+J & capture-phase Esc
  useEffect(() => {
    if (!shellMeta) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        toggle();
        return;
      }
      if (e.key === "Escape" && open) {
        if (popOpen) {
          setPopOpen(false);
        } else {
          setOpen(false);
        }
        e.stopPropagation();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [shellMeta, open, popOpen, toggle, setOpen]);

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    });
  }, []);

  const routeCtx = useMemo(() => inferRouteContext(pathname), [pathname]);

  const contextChipLabel = useMemo(() => {
    if (!pageBinding) return "";
    if (pageBinding.mode === "staged") {
      const qs = pageBinding.getStagedQuestions ? pageBinding.getStagedQuestions() : [];
      return `Import · ${qs.length} Qs`;
    }
    if (pageBinding.sectionName) {
      return `${pageBinding.examName ? `${pageBinding.examName} · ` : ""}${pageBinding.sectionName}`;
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

  const patchTurn = useCallback((turnId: number, updater: (t: CopilotTurn) => CopilotTurn) => {
    setTurns((prev) => prev.map((t) => (t.id === turnId ? updater(t) : t)));
  }, []);

  const sendPrompt = useCallback(
    async (rawText: string) => {
      const clean = String(rawText || "").trim();
      if (!clean || busyRef.current || !shellMeta) return;

      setPopOpen(false);
      setInput("");

      const turnId = ++seqRef.current;
      const history: Array<{ role: "user" | "assistant"; content: string }> = [];
      turnsRef.current
        .filter((t) => t.status === "ready")
        .slice(-5)
        .forEach((t) => {
          history.push({ role: "user", content: t.prompt });
          if (t.reply_markdown) history.push({ role: "assistant", content: t.reply_markdown });
        });

      const newTurn: CopilotTurn = {
        id: turnId,
        prompt: clean,
        status: "thinking",
        statusLabel: "Thinking...",
        reply_markdown: "",
        tool_trace: [],
        actions: [],
        followups: [],
      };

      setTurns((prev) => [...prev, newTurn]);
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

        patchTurn(turnId, (t) => ({
          ...t,
          status: "ready",
          reply_markdown: String(payload.reply_markdown || ""),
          provider_label: String(payload.provider_label || ""),
          tool_trace: Array.isArray(payload.tool_trace) ? (payload.tool_trace as ToolTraceItem[]) : [],
          question_patch: qp,
          patchState: qp && Array.isArray(qp.ops) && qp.ops.length ? "pending" : undefined,
          selected: qp && Array.isArray(qp.ops) ? qp.ops.map(() => true) : undefined,
          actions,
          followups: Array.isArray(payload.followups) ? payload.followups.map(String).slice(0, 2) : [],
        }));

        setEmblemState("done");
        window.setTimeout(() => {
          if (!busyRef.current) setEmblemState("idle");
        }, 900);
      };

      try {
        const res = await fetch("/api/v1/ai/copilot-agent", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/x-ndjson, application/json",
          },
          credentials: "include",
          signal: ctrl.signal,
          body: JSON.stringify({
            message: clean,
            history,
            page_context: buildPageContextPayload(),
          }),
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
    [shellMeta, buildPageContextPayload, patchTurn, scrollToBottom, setBusy, setEmblemState]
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
    setTurns([]);
    setPopOpen(false);
    if (storageKey) {
      try {
        window.sessionStorage.removeItem(storageKey);
      } catch {
        // ignore
      }
    }
    try {
      inputRef.current?.focus();
    } catch {
      // ignore
    }
  }, [stopGeneration, storageKey]);

  /* ---- Confirmed Action Execute & Undo ---- */
  const handleConfirmAction = useCallback(
    async (turnId: number, actionIdx: number) => {
      const turn = turnsRef.current.find((t) => t.id === turnId);
      const act = turn?.actions[actionIdx];
      if (!act || act.state === "running") return;

      patchTurn(turnId, (t) => ({
        ...t,
        actions: t.actions.map((a, idx) => (idx === actionIdx ? { ...a, state: "running", errorMsg: "" } : a)),
      }));

      try {
        const res = await fetch("/api/v1/ai/copilot-execute", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ action_type: act.action_type, params: act.params || {} }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.ok) {
          throw new Error(json?.message || "Action failed.");
        }
        patchTurn(turnId, (t) => ({
          ...t,
          actions: t.actions.map((a, idx) =>
            idx === actionIdx
              ? {
                  ...a,
                  state: "done",
                  resultMsg: String(json.message || "Done."),
                  undo_payload: (json.undo_payload as Record<string, unknown> | null) || null,
                  href: safeRelativeHref(json.href) || undefined,
                }
              : a
          ),
        }));
        showCtToast(String(json.message || "Action completed."), "ok");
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
    [patchTurn, router]
  );

  const handleUndoAction = useCallback(
    async (turnId: number, actionIdx: number) => {
      const turn = turnsRef.current.find((t) => t.id === turnId);
      const act = turn?.actions[actionIdx];
      if (!act || !act.undo_payload) return;

      try {
        const res = await fetch("/api/v1/ai/copilot-execute", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            action_type: act.action_type,
            undo: true,
            undo_payload: act.undo_payload,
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
        router.refresh();
      } catch (err: unknown) {
        showCtToast((err as Error)?.message || "Undo failed.", "bad");
      }
    },
    [patchTurn, router]
  );

  /* ---- Question Patch Apply & Undo (Staged OR Live/Cross-Page) ---- */
  const handleApplyPatch = useCallback(
    async (turnId: number) => {
      const turn = turnsRef.current.find((t) => t.id === turnId);
      const qp = turn?.question_patch;
      if (!turn || !qp || !qp.ops?.length) return;

      const selArr = turn.selected || qp.ops.map(() => true);
      const selectedSet = new Set<number>();
      selArr.forEach((on, idx) => {
        if (on) selectedSet.add(idx);
      });
      if (!selectedSet.size) return;

      // Staged import preview mode
      if (qp.target_mode === "staged" && pageBinding?.mode === "staged" && pageBinding.applyStagedOps) {
        const res = pageBinding.applyStagedOps(qp.ops, selectedSet, qp.verifications || []);
        patchTurn(turnId, (t) => ({
          ...t,
          patchState: "applied",
          doneMsg: res.message,
          patchUndo: res.undoSnapshot ? { mode: "staged", snapshot: res.undoSnapshot } : null,
        }));
        showCtToast(res.message, "ok");
        return;
      }

      // Live / cross-page saved exam section
      const targetExamId = Number(qp.target_exam_id || pageBinding?.examId || 0);
      const targetSectionId = qp.target_section_id ?? pageBinding?.sectionId ?? null;
      if (!targetExamId) {
        showCtToast("No target exam found for this question patch.", "bad");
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
    [pageBinding, patchTurn, router]
  );

  const handleUndoPatch = useCallback(
    async (turnId: number) => {
      const turn = turnsRef.current.find((t) => t.id === turnId);
      const undo = turn?.patchUndo;
      if (!undo) return;

      if (undo.mode === "staged") {
        if (pageBinding?.mode === "staged" && pageBinding.undoStagedSnapshot) {
          const msg = pageBinding.undoStagedSnapshot(undo.snapshot);
          patchTurn(turnId, (t) => ({ ...t, patchState: "undone", patchUndo: null }));
          showCtToast(msg, "ok");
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
    [pageBinding, patchTurn, router]
  );

  // Never mount Copilot on Student or Auth pages (where OfflineShell is absent)
  if (!mounted || !shellMeta) return null;

  const activePageType =
    pageBinding?.mode === "staged"
      ? "import_exam"
      : pageBinding?.mode === "live"
      ? "exam_questions"
      : routeCtx.page_type;
  const starters = getContextStarters(shellMeta.role, activePageType, Boolean(pageBinding));

  const drawerTree = (
    <div
      id="ctGlobalCopilotRoot"
      className="ct-cop-root"
      data-open={open ? "true" : "false"}
      data-docked="true"
      data-wide={wide ? "true" : "false"}
      data-busy={busy ? "true" : "false"}
    >
      <div className="ct-cop-scrim" onClick={() => setOpen(false)} />
      <aside className="ct-cop-drawer" role="dialog" aria-modal="false" aria-label="CogniTara Copilot">
        <header className="ct-cop-dhead">
          <div className="ct-cop-dhead__brand">
            <CopilotEmblem size="md" state={busy ? "thinking" : emblemState} />
            <h2 className="ct-cop-dhead__title">Copilot</h2>
            {contextChipLabel ? <span className="ct-cop-dhead__ctx">{contextChipLabel}</span> : null}
          </div>
          <div className="ct-cop-dhead__actions">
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
            <div className="ct-cop-empty" key={`empty-${openCount}`}>
              <CopilotHeroOrb state={busy ? "thinking" : "idle"} />
              <h3 className="ct-cop-greet">
                {GREET_WORDS.map((w, wi) => (
                  <span
                    key={wi}
                    className="ct-cop-greet__w"
                    style={{ ["--i" as string]: wi } as React.CSSProperties}
                  >
                    {w}
                    {wi < GREET_WORDS.length - 1 ? " " : ""}
                  </span>
                ))}
                <span className="ct-cop-greet__name">
                  <span className="ct-cop-greet__name-txt">{shellMeta.firstName}?</span>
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
                const turnEmblem =
                  t.status === "thinking" ? "thinking" : isLast && emblemState === "done" ? "done" : "idle";
                return (
                  <div className="ct-cop-turn" key={t.id} data-turn-id={t.id} data-enter="true">
                    <div className="ct-cop-user">{t.prompt}</div>
                    <div className="ct-cop-ai" data-reveal={t.status === "thinking" ? undefined : "true"}>
                      <div className="ct-cop-ai__head">
                        <CopilotEmblem size="sm" state={turnEmblem} />
                        <span className="ct-cop-ai__who">Copilot</span>
                        {t.provider_label ? <span className="ct-cop-ai__src">{t.provider_label}</span> : null}
                      </div>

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
                          {t.tool_trace.length > 0 ? (
                            <details className="ct-cop-trace">
                              <summary>
                                Checked {t.tool_trace.length}{" "}
                                {t.tool_trace.length === 1 ? "live source" : "live sources"}
                              </summary>
                              <ul className="ct-cop-trace__list">
                                {t.tool_trace.map((tr, i) => (
                                  <li key={i}>{tr.label || tr.tool}</li>
                                ))}
                              </ul>
                            </details>
                          ) : null}

                          {t.reply_markdown ? <CopilotMarkdown content={t.reply_markdown} /> : null}

                          {t.question_patch ? (
                            <QuestionPatchBlock
                              turn={t}
                              onToggleAll={(nextAll) =>
                                patchTurn(t.id, (cur) => ({
                                  ...cur,
                                  selected: (cur.question_patch?.ops || []).map(() => nextAll),
                                }))
                              }
                              onToggleOne={(opIdx, checked) =>
                                patchTurn(t.id, (cur) => {
                                  const nextSel = [...(cur.selected || (cur.question_patch?.ops || []).map(() => true))];
                                  nextSel[opIdx] = checked;
                                  return { ...cur, selected: nextSel };
                                })
                              }
                              onDiscard={() => patchTurn(t.id, (cur) => ({ ...cur, patchState: "discarded" }))}
                              onApply={() => void handleApplyPatch(t.id)}
                              onUndo={() => void handleUndoPatch(t.id)}
                            />
                          ) : null}

                          {t.actions.length > 0 ? (
                            <div className="ct-cop-actions">
                              {t.actions.map((a, aIdx) => {
                                if (a.action_type === "navigate") {
                                  const navHref = safeRelativeHref(a.params?.href || a.href) || "/";
                                  return (
                                    <div className="ct-cop-action" key={aIdx}>
                                      <div className="ct-cop-action__done">
                                        <span className="ct-cop-action__title">{a.title || "Open page"}</span>
                                        <Link className="ct-cop-btn" href={navHref}>
                                          Open <CopIcon name="arrowRight" sm />
                                        </Link>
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
                                            <Link className="ct-cop-btn" href={doneHref}>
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
                                      {a.cautionary ? <span className="ct-cop-action__tag">Cannot undo</span> : null}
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
                                        onClick={() =>
                                          patchTurn(t.id, (cur) => ({
                                            ...cur,
                                            actions: cur.actions.map((x, xi) =>
                                              xi === aIdx ? { ...x, state: "cancelled" } : x
                                            ),
                                          }))
                                        }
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

                          {isLast && t.followups.length > 0 ? (
                            <div className="ct-cop-followups">
                              {t.followups.slice(0, 2).map((f) => (
                                <button
                                  key={f}
                                  type="button"
                                  className="ct-cop-followup"
                                  onClick={() => void sendPrompt(f)}
                                >
                                  {f}
                                </button>
                              ))}
                            </div>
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
          {popOpen ? (
            <div className="ct-cop-pop" role="menu">
              <div className="ct-cop-pop__meta">
                Context:{" "}
                {contextChipLabel ||
                  `${shellMeta.role === "admin" ? "Admin" : "Teacher"} · ${shellMeta.schoolName}`}
              </div>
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

          <div className="ct-cop-capsule">
            <button
              type="button"
              className="ct-cop-plusbtn"
              title="Quick prompts & context"
              aria-label="Quick prompts"
              aria-expanded={popOpen}
              onClick={() => setPopOpen((v) => !v)}
            >
              <CopIcon name="plus" />
            </button>
            <textarea
              ref={inputRef}
              id="ctCopInput"
              className="ct-cop-composer__input"
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (!busy) void sendPrompt(input);
                }
              }}
              placeholder="Ask Copilot anything..."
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
                disabled={!input.trim()}
                onClick={() => void sendPrompt(input)}
              >
                <CopIcon name="send" />
              </button>
            )}
          </div>
          <p className="ct-cop-disclaimer">Copilot can make mistakes. Actions wait for your confirmation.</p>
        </div>
      </aside>
    </div>
  );

  return createPortal(drawerTree, document.body);
}

/* -------------------------------------------------------------------------- */
/* Question Patch Sub-Component                                               */
/* -------------------------------------------------------------------------- */

function QuestionPatchBlock({
  turn,
  onToggleAll,
  onToggleOne,
  onDiscard,
  onApply,
  onUndo,
}: {
  turn: CopilotTurn;
  onToggleAll: (nextAll: boolean) => void;
  onToggleOne: (idx: number, checked: boolean) => void;
  onDiscard: () => void;
  onApply: () => void;
  onUndo: () => void;
}) {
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
  const targetTitle = `${qp.exam_name ? `${qp.exam_name} · ` : ""}${qp.section_name || "Questions"}`;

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
        turn.patchState === "applied" ? (
          <div className="ct-cop-done">
            <div className="ct-cop-done__left">
              <span className="ct-cop-done__dot">
                <CopIcon name="check" sm />
              </span>
              <span>{turn.doneMsg || "Applied changes."}</span>
            </div>
            {turn.patchUndo ? (
              <button type="button" className="ct-cop-btn" onClick={onUndo}>
                <CopIcon name="undo" sm />
                Undo
              </button>
            ) : null}
          </div>
        ) : turn.patchState === "undone" || turn.patchState === "discarded" ? (
          <div className="ct-cop-note">
            <span>{turn.patchState === "undone" ? "Changes undone." : "Changes discarded."}</span>
          </div>
        ) : (
          <div className="ct-cop-card" role="group" aria-label="Proposed question changes">
            <div className="ct-cop-card__head">
              <div>
                <div className="ct-cop-card__title">
                  {ops.length} {ops.length === 1 ? "proposed change" : "proposed changes"}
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
            <div className="ct-cop-card__list">
              {ops.map((op, idx) => {
                const on = sel[idx] !== false;
                const kindLbl =
                  op.op === "remove"
                    ? "Remove"
                    : op.op === "add"
                    ? "New"
                    : op.category === "answer_fix"
                    ? "Answer fix"
                    : "Edit";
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
                        {op.op !== "add" ? <span className="ct-cop-qtag">Q{op.index}</span> : null}
                        <span className="ct-cop-kind">{kindLbl}</span>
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
                      ) : op.op === "add" && op.question ? (
                        <div className="ct-cop-delta">
                          <div className="ct-cop-delta__add">
                            <MathText text={escapeHtml(op.question.question)} />
                          </div>
                          <div className="ct-cop-delta__row">
                            <span className="ct-cop-delta__key">Answer</span>
                            <span className="ct-cop-ans ct-cop-ans--new">
                              <span className="ct-cop-ans__let">{op.question.answer || "A"}</span>
                            </span>
                          </div>
                        </div>
                      ) : null}
                    </span>
                  </label>
                );
              })}
            </div>
            <div className="ct-cop-card__foot">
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
                    ? "Applying..."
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
