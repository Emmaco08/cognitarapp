/**
 * Developer HQ Copilot Feedback Storage & Sanitization Helper.
 *
 * Security invariants:
 * - Strictly written to Neon `copilot_feedback_reports` for Developer HQ (/hq) only.
 * - Base64 blobs, bearer/API tokens, and long strings are scrubbed via `sanitizeFeedbackText`.
 * - Reasons are strictly allowlisted against `ALLOWED_FEEDBACK_REASONS`.
 * - Upsert keys on `source_key` (<platform>:<scope>:<message_id>:r<revision>) so toggling
 *   likes/dislikes or editing optional reasons updates cleanly without duplicate rows,
 *   while Regenerate (r2) preserves earlier revision (r1) reports.
 */

import { getSql } from "./db";
import { ensureV290Schema } from "./platform";
import { ALLOWED_FEEDBACK_REASONS, sanitizeFeedbackText } from "./copilot-schemas";

const ALLOWED_REASONS_SET = new Set<string>(ALLOWED_FEEDBACK_REASONS);

export const FEEDBACK_REASON_LABELS: Record<string, string> = {
  wrong_answer: "Wrong or inaccurate answer",
  ignored_instructions: "Didn't follow instructions",
  forgot_context: "Forgot earlier context",
  tool_action_issue: "Wrong exam or action",
  incomplete: "Incomplete or cut off",
  formatting_math: "Formatting or math issue",
};

export interface FeedbackReportInput {
  sourceKey: string;
  platform: "online" | "offline";
  schoolId?: string | null;
  schoolName?: string;
  licenseId?: string | null;
  actorRole: "teacher" | "admin";
  actorName?: string;
  threadId?: string;
  messageId?: string;
  messageRevision?: number;
  feedback: "up" | "down" | "";
  action?: "upsert" | "delete";
  reasons?: unknown[];
  comment?: string;
  promptText?: string;
  replyMarkdown?: string;
  toolTrace?: unknown[];
  pageType?: string;
}

export interface SanitizedFeedbackRecord {
  sourceKey: string;
  platform: "online" | "offline";
  schoolId: string | null;
  schoolName: string;
  licenseId: string | null;
  actorRole: "teacher" | "admin";
  actorName: string;
  threadId: string;
  messageId: string;
  messageRevision: number;
  feedback: "up" | "down" | "";
  action: "upsert" | "delete";
  reasons: string[];
  comment: string;
  promptText: string;
  replyMarkdown: string;
  toolTrace: Array<{ tool: string; ok: boolean }>;
  pageType: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SOURCE_KEY_RE = /^(?:online|offline):[a-zA-Z0-9._:-]{6,140}$/;

function cleanUuidOrNull(raw: unknown): string | null {
  const s = String(raw || "").trim();
  return UUID_RE.test(s) ? s : null;
}

export function sanitizeFeedbackReportInput(input: FeedbackReportInput): SanitizedFeedbackRecord | null {
  const sourceKey = String(input.sourceKey || "").trim().slice(0, 150);
  if (!SOURCE_KEY_RE.test(sourceKey)) return null;

  const platform: "online" | "offline" = input.platform === "offline" ? "offline" : "online";
  const actorRole: "teacher" | "admin" = input.actorRole === "admin" ? "admin" : "teacher";
  const rawFb = String(input.feedback || "").trim().toLowerCase();
  if (rawFb !== "up" && rawFb !== "down" && rawFb !== "") return null;
  const feedback = rawFb as "up" | "down" | "";
  const action: "upsert" | "delete" = feedback === "" || input.action === "delete" ? "delete" : "upsert";

  const cleanReasons: string[] = [];
  if (feedback === "down" && Array.isArray(input.reasons)) {
    const seen = new Set<string>();
    for (const r of input.reasons.slice(0, 20)) {
      const rk = String(r || "").trim().toLowerCase();
      if (ALLOWED_REASONS_SET.has(rk) && !seen.has(rk)) {
        seen.add(rk);
        cleanReasons.push(rk);
      }
    }
  }

  const compactTrace: Array<{ tool: string; ok: boolean }> = [];
  if (Array.isArray(input.toolTrace)) {
    for (const item of input.toolTrace.slice(0, 12)) {
      if (item && typeof item === "object") {
        const o = item as Record<string, unknown>;
        const tool = String(o.tool || o.name || "").trim().replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 48);
        if (tool) compactTrace.push({ tool, ok: o.ok !== false });
      } else if (typeof item === "string" && item.trim()) {
        const tool = item.trim().replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 48);
        if (tool) compactTrace.push({ tool, ok: true });
      }
    }
  }

  const revNum = Math.max(1, Math.min(999, Math.floor(Number(input.messageRevision || 1) || 1)));
  const cleanPage = String(input.pageType || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 32);

  return {
    sourceKey,
    platform,
    schoolId: cleanUuidOrNull(input.schoolId),
    schoolName: sanitizeFeedbackText(String(input.schoolName || ""), 120),
    licenseId: cleanUuidOrNull(input.licenseId),
    actorRole,
    actorName: sanitizeFeedbackText(String(input.actorName || actorRole), 80),
    threadId: String(input.threadId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64),
    messageId: String(input.messageId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64),
    messageRevision: revNum,
    feedback,
    action,
    reasons: cleanReasons,
    comment: feedback === "down" ? sanitizeFeedbackText(String(input.comment || ""), 600) : "",
    promptText: sanitizeFeedbackText(String(input.promptText || ""), cleanPage === "mobile" ? 1500 : 1200),
    replyMarkdown: sanitizeFeedbackText(String(input.replyMarkdown || ""), cleanPage === "mobile" ? 32000 : 3000),
    toolTrace: compactTrace,
    pageType: cleanPage,
  };
}

export async function upsertOrDeleteCopilotFeedbackReport(input: FeedbackReportInput): Promise<{ ok: boolean }> {
  const rec = sanitizeFeedbackReportInput(input);
  if (!rec) return { ok: false };
  await ensureV290Schema();
  const sql = getSql();

  if (rec.action === "delete" || rec.feedback === "") {
    await sql`DELETE FROM copilot_feedback_reports WHERE source_key = ${rec.sourceKey}`;
    return { ok: true };
  }

  await sql`
    INSERT INTO copilot_feedback_reports (
      source_key, platform, school_id, school_name, license_id,
      actor_role, actor_name, thread_id, message_id, message_revision,
      feedback, reasons_json, comment, prompt_text, reply_markdown,
      tool_trace_json, page_type, status, updated_at
    ) VALUES (
      ${rec.sourceKey},
      ${rec.platform},
      ${rec.schoolId}::uuid,
      ${rec.schoolName},
      ${rec.licenseId}::uuid,
      ${rec.actorRole},
      ${rec.actorName},
      ${rec.threadId},
      ${rec.messageId},
      ${rec.messageRevision},
      ${rec.feedback},
      ${JSON.stringify(rec.reasons)}::jsonb,
      ${rec.comment},
      ${rec.promptText},
      ${rec.replyMarkdown},
      ${JSON.stringify(rec.toolTrace)}::jsonb,
      ${rec.pageType},
      'new',
      NOW()
    )
    ON CONFLICT (source_key) DO UPDATE SET
      school_id = COALESCE(EXCLUDED.school_id, copilot_feedback_reports.school_id),
      school_name = CASE WHEN EXCLUDED.school_name <> '' THEN EXCLUDED.school_name ELSE copilot_feedback_reports.school_name END,
      feedback = EXCLUDED.feedback,
      reasons_json = EXCLUDED.reasons_json,
      comment = EXCLUDED.comment,
      prompt_text = CASE WHEN EXCLUDED.prompt_text <> '' THEN EXCLUDED.prompt_text ELSE copilot_feedback_reports.prompt_text END,
      reply_markdown = CASE WHEN EXCLUDED.reply_markdown <> '' THEN EXCLUDED.reply_markdown ELSE copilot_feedback_reports.reply_markdown END,
      tool_trace_json = EXCLUDED.tool_trace_json,
      page_type = CASE WHEN EXCLUDED.page_type <> '' THEN EXCLUDED.page_type ELSE copilot_feedback_reports.page_type END,
      status = CASE
        WHEN copilot_feedback_reports.feedback <> 'down' AND EXCLUDED.feedback = 'down' THEN 'new'
        ELSE copilot_feedback_reports.status
      END,
      updated_at = NOW()
  `;
  return { ok: true };
}
