/**
 * Server-persisted Copilot Chat History & Feedback Store (Online Cloud Portal Neon Postgres).
 *
 * Security invariants:
 * - Every query strictly enforces (school_id, actor_role, actor_local_id) from the signed session cookie.
 * - Base64 image blobs are stripped before persisting patch/attachment metadata.
 * - Enforces retention caps: 100 threads per user (oldest unpinned pruned) and 80 turns per thread.
 */

import { NextRequest } from "next/server";
import { getSql } from "./db";
import { ensurePortalCopilotSchema } from "./portal-schema";
import { PortalActor } from "./copilot-tools";
import { verifyPortalSessionToken } from "./portal-auth";
import {
  ALLOWED_FEEDBACK_REASONS,
  FollowupItem,
  FollowupMode,
  isGenericThreadTitle,
  normalizeThreadTitle,
  sanitizeFeedbackText,
} from "./copilot-schemas";

const MAX_THREADS_PER_USER = 100;
const MAX_MESSAGES_PER_THREAD = 80;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_REASONS_SET = new Set<string>(ALLOWED_FEEDBACK_REASONS);

export function isSameOriginRequest(req: NextRequest): boolean {
  // Explicit Authorization: Bearer <signed-portal-token> is never auto-attached by browsers (CSRF-safe).
  const authHeader = req.headers.get("authorization") || "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token && verifyPortalSessionToken(token)) return true;
  }
  const reqHost = String(req.headers.get("x-forwarded-host") || req.headers.get("host") || req.nextUrl.host || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  if (req.headers.has("origin")) {
    const origin = String(req.headers.get("origin") || "").trim();
    if (!origin || origin.toLowerCase() === "null") return false;
    try {
      const origHost = new URL(origin).host.toLowerCase();
      return Boolean(origHost) && Boolean(reqHost) && origHost === reqHost;
    } catch {
      return false;
    }
  }
  if (req.headers.has("referer")) {
    const referer = String(req.headers.get("referer") || "").trim();
    if (!referer) return false;
    try {
      const refHost = new URL(referer).host.toLowerCase();
      return Boolean(refHost) && Boolean(reqHost) && refHost === reqHost;
    } catch {
      return false;
    }
  }
  return true;
}

function validUuid(raw: unknown): string | null {
  const s = String(raw || "").trim();
  return UUID_RE.test(s) ? s : null;
}

export function autoTitleFromPrompt(prompt: string): string {
  return normalizeThreadTitle("", prompt);
}

function normalizeStoredFollowups(raw: unknown): FollowupItem[] {
  if (!Array.isArray(raw)) return [];
  const out: FollowupItem[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    let lbl = "";
    let prm = "";
    if (item && typeof item === "object") {
      const obj = item as Record<string, unknown>;
      lbl = String(obj.label || obj.text || obj.prompt || "").trim().slice(0, 84);
      prm = String(obj.prompt || obj.label || "").trim().slice(0, 180);
    } else {
      lbl = String(item || "").trim().slice(0, 84);
      prm = lbl;
    }
    if (!lbl) continue;
    const k = lbl.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ label: lbl, prompt: prm || lbl });
    if (out.length >= 2) break;
  }
  return out;
}

function stripHeavyBase64(obj: unknown): unknown {
  if (Array.isArray(obj)) return obj.map(stripHeavyBase64);
  if (obj && typeof obj === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      if (
        (k === "image_data" || k === "data_url" || k === "preview_url") &&
        typeof v === "string" &&
        v.trim().toLowerCase().startsWith("data:image/")
      ) {
        out[k] = "";
      } else if (k === "images" && Array.isArray(v)) {
        out[k] = [];
      } else {
        out[k] = stripHeavyBase64(v);
      }
    }
    return out;
  }
  if (typeof obj === "string" && obj.trim().toLowerCase().startsWith("data:image/") && obj.length > 256) return "";
  return obj;
}

async function pruneOldThreads(actor: PortalActor): Promise<void> {
  const sql = getSql();
  const rows = (await sql`
    SELECT id, pinned
    FROM portal_copilot_threads
    WHERE school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
    ORDER BY pinned DESC, updated_at DESC
  `) as Array<Record<string, any>>;
  if (rows.length <= MAX_THREADS_PER_USER) return;
  const unpinned = rows.filter((r) => !Boolean(r.pinned)).map((r) => String(r.id));
  const excess = rows.length - MAX_THREADS_PER_USER;
  const toDrop = excess > 0 ? unpinned.slice(-excess) : [];
  if (!toDrop.length) return;
  await sql`
    DELETE FROM portal_copilot_threads
    WHERE school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
      AND id = ANY(${toDrop}::uuid[])
  `;
}

export async function verifyPortalThreadOwner(
  actor: PortalActor,
  threadId: unknown
): Promise<{
  id: string;
  title: string;
  pinned: boolean;
  title_locked: boolean;
  created_at: string;
  updated_at: string;
} | null> {
  await ensurePortalCopilotSchema();
  const tid = validUuid(threadId);
  if (!tid) return null;
  const sql = getSql();
  const rows = (await sql`
    SELECT id, title, pinned, COALESCE(title_locked, FALSE) AS title_locked, created_at, updated_at
    FROM portal_copilot_threads
    WHERE id = ${tid}::uuid
      AND school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
    LIMIT 1
  `) as Array<Record<string, any>>;
  if (!rows.length) return null;
  const r = rows[0];
  return {
    id: String(r.id),
    title: String(r.title || "New conversation"),
    pinned: Boolean(r.pinned),
    title_locked: Boolean(r.title_locked),
    created_at: new Date(r.created_at).toISOString(),
    updated_at: new Date(r.updated_at).toISOString(),
  };
}

export async function listPortalThreads(
  actor: PortalActor,
  query = "",
  limit = 60
): Promise<Array<{ id: string; title: string; pinned: boolean; message_count: number; preview: string; created_at: string; updated_at: string }>> {
  await ensurePortalCopilotSchema();
  const sql = getSql();
  const lim = Math.max(1, Math.min(MAX_THREADS_PER_USER, Number(limit) || 60));
  const q = String(query || "").trim().toLowerCase().slice(0, 80);

  const rows = q
    ? ((await sql`
        SELECT t.id, t.title, t.pinned, t.created_at, t.updated_at,
               (SELECT COUNT(*)::int FROM portal_copilot_messages m WHERE m.thread_id = t.id) AS message_count,
               (SELECT m.prompt FROM portal_copilot_messages m WHERE m.thread_id = t.id ORDER BY m.turn_index DESC LIMIT 1) AS preview
        FROM portal_copilot_threads t
        WHERE t.school_id = ${actor.schoolId}::uuid
          AND t.actor_role = ${actor.role}
          AND t.actor_local_id = ${actor.localId}
          AND (
            LOWER(t.title) LIKE ${`%${q}%`}
            OR EXISTS (
              SELECT 1 FROM portal_copilot_messages m2
              WHERE m2.thread_id = t.id
                AND (LOWER(m2.prompt) LIKE ${`%${q}%`} OR LOWER(m2.reply_markdown) LIKE ${`%${q}%`})
            )
          )
        ORDER BY t.pinned DESC, t.updated_at DESC
        LIMIT ${lim}
      `) as Array<Record<string, any>>)
    : ((await sql`
        SELECT t.id, t.title, t.pinned, t.created_at, t.updated_at,
               (SELECT COUNT(*)::int FROM portal_copilot_messages m WHERE m.thread_id = t.id) AS message_count,
               (SELECT m.prompt FROM portal_copilot_messages m WHERE m.thread_id = t.id ORDER BY m.turn_index DESC LIMIT 1) AS preview
        FROM portal_copilot_threads t
        WHERE t.school_id = ${actor.schoolId}::uuid
          AND t.actor_role = ${actor.role}
          AND t.actor_local_id = ${actor.localId}
        ORDER BY t.pinned DESC, t.updated_at DESC
        LIMIT ${lim}
      `) as Array<Record<string, any>>);

  return rows.map((r) => ({
    id: String(r.id),
    title: String(r.title || "New conversation"),
    pinned: Boolean(r.pinned),
    message_count: Number(r.message_count || 0),
    preview: String(r.preview || "").slice(0, 120),
    created_at: new Date(r.created_at).toISOString(),
    updated_at: new Date(r.updated_at).toISOString(),
  }));
}

export interface ThreadCursorPage {
  items: Array<{
    id: string;
    title: string;
    pinned: boolean;
    message_count: number;
    preview: string;
    created_at: string;
    updated_at: string;
  }>;
  next_cursor: string | null;
  has_more: boolean;
}

export function encodeThreadCursor(payload: { p: boolean; u: string; i: string; q: string }): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function decodeThreadCursor(
  raw: string | null | undefined,
  expectedQuery: string
): { p: boolean; u: string; i: string } | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(String(raw), "base64url").toString("utf8"));
    if (
      !parsed ||
      typeof parsed !== "object" ||
      typeof parsed.p !== "boolean" ||
      typeof parsed.u !== "string" ||
      !UUID_RE.test(String(parsed.i || "")) ||
      String(parsed.q || "") !== expectedQuery
    ) {
      return null;
    }
    return { p: parsed.p, u: parsed.u, i: String(parsed.i) };
  } catch {
    return null;
  }
}

/**
 * Keyset-paginated thread listing ordered by (pinned DESC, updated_at DESC, id DESC).
 * Fetches limit + 1 to detect next_cursor cleanly with zero duplicate/skipped rows across edits.
 */
export async function listPortalThreadsCursorPage(
  actor: PortalActor,
  opts: { query?: string; limit?: number; cursor?: string | null } = {}
): Promise<ThreadCursorPage> {
  await ensurePortalCopilotSchema();
  const sql = getSql();
  const lim = Math.max(1, Math.min(50, Number(opts.limit) || 20));
  const q = String(opts.query || "").trim().toLowerCase().slice(0, 80);
  const cur = decodeThreadCursor(opts.cursor, q);
  const fetchLimit = lim + 1;

  const rows = (cur
    ? q
      ? await sql`
          SELECT t.id, t.title, t.pinned, t.created_at, t.updated_at,
                 (SELECT COUNT(*)::int FROM portal_copilot_messages m WHERE m.thread_id = t.id) AS message_count,
                 (SELECT m.prompt FROM portal_copilot_messages m WHERE m.thread_id = t.id ORDER BY m.turn_index DESC LIMIT 1) AS preview
          FROM portal_copilot_threads t
          WHERE t.school_id = ${actor.schoolId}::uuid
            AND t.actor_role = ${actor.role}
            AND t.actor_local_id = ${actor.localId}
            AND (
              LOWER(t.title) LIKE ${`%${q}%`}
              OR EXISTS (
                SELECT 1 FROM portal_copilot_messages m2
                WHERE m2.thread_id = t.id
                  AND (LOWER(m2.prompt) LIKE ${`%${q}%`} OR LOWER(m2.reply_markdown) LIKE ${`%${q}%`})
              )
            )
            AND (t.pinned, t.updated_at, t.id) < (${cur.p}, ${cur.u}::timestamptz, ${cur.i}::uuid)
          ORDER BY t.pinned DESC, t.updated_at DESC, t.id DESC
          LIMIT ${fetchLimit}
        `
      : await sql`
          SELECT t.id, t.title, t.pinned, t.created_at, t.updated_at,
                 (SELECT COUNT(*)::int FROM portal_copilot_messages m WHERE m.thread_id = t.id) AS message_count,
                 (SELECT m.prompt FROM portal_copilot_messages m WHERE m.thread_id = t.id ORDER BY m.turn_index DESC LIMIT 1) AS preview
          FROM portal_copilot_threads t
          WHERE t.school_id = ${actor.schoolId}::uuid
            AND t.actor_role = ${actor.role}
            AND t.actor_local_id = ${actor.localId}
            AND (t.pinned, t.updated_at, t.id) < (${cur.p}, ${cur.u}::timestamptz, ${cur.i}::uuid)
          ORDER BY t.pinned DESC, t.updated_at DESC, t.id DESC
          LIMIT ${fetchLimit}
        `
    : q
      ? await sql`
          SELECT t.id, t.title, t.pinned, t.created_at, t.updated_at,
                 (SELECT COUNT(*)::int FROM portal_copilot_messages m WHERE m.thread_id = t.id) AS message_count,
                 (SELECT m.prompt FROM portal_copilot_messages m WHERE m.thread_id = t.id ORDER BY m.turn_index DESC LIMIT 1) AS preview
          FROM portal_copilot_threads t
          WHERE t.school_id = ${actor.schoolId}::uuid
            AND t.actor_role = ${actor.role}
            AND t.actor_local_id = ${actor.localId}
            AND (
              LOWER(t.title) LIKE ${`%${q}%`}
              OR EXISTS (
                SELECT 1 FROM portal_copilot_messages m2
                WHERE m2.thread_id = t.id
                  AND (LOWER(m2.prompt) LIKE ${`%${q}%`} OR LOWER(m2.reply_markdown) LIKE ${`%${q}%`})
              )
            )
          ORDER BY t.pinned DESC, t.updated_at DESC, t.id DESC
          LIMIT ${fetchLimit}
        `
      : await sql`
          SELECT t.id, t.title, t.pinned, t.created_at, t.updated_at,
                 (SELECT COUNT(*)::int FROM portal_copilot_messages m WHERE m.thread_id = t.id) AS message_count,
                 (SELECT m.prompt FROM portal_copilot_messages m WHERE m.thread_id = t.id ORDER BY m.turn_index DESC LIMIT 1) AS preview
          FROM portal_copilot_threads t
          WHERE t.school_id = ${actor.schoolId}::uuid
            AND t.actor_role = ${actor.role}
            AND t.actor_local_id = ${actor.localId}
          ORDER BY t.pinned DESC, t.updated_at DESC, t.id DESC
          LIMIT ${fetchLimit}
        `) as Array<Record<string, any>>;

  const hasMore = rows.length > lim;
  const pageRows = hasMore ? rows.slice(0, lim) : rows;
  const items = pageRows.map((r) => ({
    id: String(r.id),
    title: String(r.title || "New conversation"),
    pinned: Boolean(r.pinned),
    message_count: Number(r.message_count || 0),
    preview: String(r.preview || "").slice(0, 120),
    created_at: new Date(r.created_at).toISOString(),
    updated_at: new Date(r.updated_at).toISOString(),
  }));

  const last = items[items.length - 1];
  const next_cursor =
    hasMore && last
      ? encodeThreadCursor({ p: last.pinned, u: last.updated_at, i: last.id, q })
      : null;

  return { items, next_cursor, has_more: hasMore };
}

export async function createPortalThread(actor: PortalActor, title = "") {
  await ensurePortalCopilotSchema();
  const sql = getSql();
  const cleanTitle = String(title || "").trim().slice(0, 80) || "New conversation";
  const rows = (await sql`
    INSERT INTO portal_copilot_threads (school_id, actor_role, actor_local_id, title, pinned, title_locked)
    VALUES (${actor.schoolId}::uuid, ${actor.role}, ${actor.localId}, ${cleanTitle}, FALSE, FALSE)
    RETURNING id, title, pinned, title_locked, created_at, updated_at
  `) as Array<Record<string, any>>;
  await pruneOldThreads(actor);
  const r = rows[0];
  return {
    id: String(r.id),
    title: String(r.title),
    pinned: Boolean(r.pinned),
    title_locked: Boolean(r.title_locked),
    message_count: 0,
    preview: "",
    created_at: new Date(r.created_at).toISOString(),
    updated_at: new Date(r.updated_at).toISOString(),
  };
}

export async function updatePortalThread(
  actor: PortalActor,
  threadId: string,
  patch: { title?: string; pinned?: boolean }
) {
  const existing = await verifyPortalThreadOwner(actor, threadId);
  if (!existing) return null;
  const sql = getSql();
  const renamed = patch.title !== undefined && Boolean(String(patch.title).trim());
  const nextTitle = renamed ? String(patch.title).trim().slice(0, 80) : existing.title;
  const nextPinned = patch.pinned !== undefined ? Boolean(patch.pinned) : existing.pinned;
  const nextLocked = renamed || existing.title_locked;
  const rows = (await sql`
    UPDATE portal_copilot_threads
    SET title = ${nextTitle}, pinned = ${nextPinned}, title_locked = ${nextLocked}, updated_at = NOW()
    WHERE id = ${existing.id}::uuid
      AND school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
    RETURNING id, title, pinned, title_locked, created_at, updated_at
  `) as Array<Record<string, any>>;
  if (!rows.length) return null;
  const r = rows[0];
  return {
    id: String(r.id),
    title: String(r.title),
    pinned: Boolean(r.pinned),
    title_locked: Boolean(r.title_locked),
    created_at: new Date(r.created_at).toISOString(),
    updated_at: new Date(r.updated_at).toISOString(),
  };
}

export async function renamePortalThread(actor: PortalActor, threadId: string, title: string): Promise<boolean> {
  const clean = String(title || "").trim();
  if (!clean) return false;
  return Boolean(await updatePortalThread(actor, threadId, { title: clean }));
}

export async function deletePortalThread(actor: PortalActor, threadId: string): Promise<boolean> {
  const existing = await verifyPortalThreadOwner(actor, threadId);
  if (!existing) return false;
  const sql = getSql();
  await sql`
    DELETE FROM portal_copilot_threads
    WHERE id = ${existing.id}::uuid
      AND school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
  `;
  return true;
}

export async function getPortalThreadWithMessages(actor: PortalActor, threadId: string) {
  const thread = await verifyPortalThreadOwner(actor, threadId);
  if (!thread) return null;
  const sql = getSql();
  const rows = (await sql`
    SELECT id, turn_index, prompt, reply_markdown, closing_question,
           attachments_json, tool_trace_json, actions_json, patch_json,
           input_card_json, plan_card_json, COALESCE(visual_blocks_json, '[]'::jsonb) AS visual_blocks_json,
           printable_card_json, COALESCE(memory_events_json, '[]'::jsonb) AS memory_events_json,
           COALESCE(post_followups_json, '[]'::jsonb) AS post_followups_json,
           followups_json, COALESCE(followup_mode, 'cards') AS followup_mode,
           feedback, COALESCE(feedback_reasons_json, '[]'::jsonb) AS feedback_reasons_json,
           COALESCE(feedback_comment, '') AS feedback_comment,
           COALESCE(revision, 1) AS revision,
           created_at
    FROM portal_copilot_messages
    WHERE thread_id = ${thread.id}::uuid AND school_id = ${actor.schoolId}::uuid
    ORDER BY turn_index ASC, created_at ASC
    LIMIT ${MAX_MESSAGES_PER_THREAD}
  `) as Array<Record<string, any>>;

  const messages = rows.map((r) => {
    const normFups = normalizeStoredFollowups(r.followups_json);
    const rawMode = String(r.followup_mode || "cards").trim().toLowerCase();
    let fMode: FollowupMode = rawMode === "yes_no" || rawMode === "none" ? rawMode : "cards";
    if (!normFups.length) fMode = "none";
    const rawReasons = Array.isArray(r.feedback_reasons_json) ? r.feedback_reasons_json : [];
    const reasons = rawReasons.map((x: unknown) => String(x)).filter((x: string) => ALLOWED_REASONS_SET.has(x));
    return {
      id: String(r.id),
      turn_index: Number(r.turn_index || 0),
      prompt: String(r.prompt || ""),
      reply_markdown: String(r.reply_markdown || ""),
      closing_question: String(r.closing_question || ""),
      attachments: Array.isArray(r.attachments_json) ? r.attachments_json : [],
      tool_trace: Array.isArray(r.tool_trace_json) ? r.tool_trace_json : [],
      actions: Array.isArray(r.actions_json) ? r.actions_json : [],
      patch: r.patch_json && typeof r.patch_json === "object" ? r.patch_json : null,
      input_card: r.input_card_json && typeof r.input_card_json === "object" ? r.input_card_json : null,
      plan_card: r.plan_card_json && typeof r.plan_card_json === "object" ? r.plan_card_json : null,
      visual_blocks: Array.isArray(r.visual_blocks_json) ? r.visual_blocks_json : [],
      printable_card: r.printable_card_json && typeof r.printable_card_json === "object" ? r.printable_card_json : null,
      memory_events: Array.isArray(r.memory_events_json) ? r.memory_events_json : [],
      post_followups: normalizeStoredFollowups(r.post_followups_json),
      followup_mode: fMode,
      followups: normFups,
      feedback: String(r.feedback || ""),
      feedback_reasons: reasons,
      feedback_comment: String(r.feedback_comment || ""),
      revision: Number(r.revision || 1),
      created_at: new Date(r.created_at).toISOString(),
      historical: true,
    };
  });
  return { thread, messages };
}

export async function loadPortalThreadHistoryForAgent(
  actor: PortalActor,
  threadId: string,
  limit = 10
): Promise<Array<{ role: string; content: string }>> {
  const th = await verifyPortalThreadOwner(actor, threadId);
  if (!th) return [];
  const lim = Math.max(1, Math.min(20, Number(limit) || 10));
  const sql = getSql();
  const rows = (await sql`
    SELECT prompt, reply_markdown
    FROM portal_copilot_messages
    WHERE thread_id = ${th.id}::uuid AND school_id = ${actor.schoolId}::uuid
    ORDER BY turn_index DESC, created_at DESC
    LIMIT ${lim}
  `) as Array<Record<string, any>>;

  const chronological = [...rows].reverse();
  const history: Array<{ role: string; content: string }> = [];
  for (const r of chronological) {
    const pTxt = String(r.prompt || "").trim().slice(0, 1200);
    if (pTxt) history.push({ role: "user", content: pTxt });
    const rMd = String(r.reply_markdown || "").trim().slice(0, 1200);
    if (rMd) history.push({ role: "assistant", content: rMd });
  }
  return history;
}

export async function appendOrReplacePortalMessage(params: {
  actor: PortalActor;
  threadId: string;
  prompt: string;
  payload: Record<string, unknown>;
  attachmentsMeta?: Array<Record<string, unknown>>;
  replaceMessageId?: string | null;
}): Promise<{ id: string; thread_id: string; thread_title: string; revision: number }> {
  const th = await verifyPortalThreadOwner(params.actor, params.threadId);
  if (!th) throw new Error("Conversation thread not found.");

  const sql = getSql();
  const cleanAtts = stripHeavyBase64(params.attachmentsMeta || []);
  const cleanTrace = Array.isArray(params.payload.tool_trace) ? params.payload.tool_trace.slice(0, 12) : [];
  const cleanActions = stripHeavyBase64(
    Array.isArray(params.payload.proposed_actions) ? params.payload.proposed_actions.slice(0, 6) : []
  );
  const cleanPatch = params.payload.question_patch ? stripHeavyBase64(params.payload.question_patch) : null;
  const cleanInputCard = params.payload.input_card ? stripHeavyBase64(params.payload.input_card) : null;
  const cleanPlanCard = params.payload.plan_card ? stripHeavyBase64(params.payload.plan_card) : null;
  const cleanVisuals = stripHeavyBase64(
    Array.isArray(params.payload.visual_blocks) ? params.payload.visual_blocks.slice(0, 4) : []
  );
  const cleanPrintable = params.payload.printable_card ? stripHeavyBase64(params.payload.printable_card) : null;
  const cleanMemEvents = stripHeavyBase64(
    Array.isArray(params.payload.memory_events) ? params.payload.memory_events.slice(0, 6) : []
  );
  const cleanPostFups = normalizeStoredFollowups(params.payload.post_followups);
  const cleanFollowups = normalizeStoredFollowups(params.payload.followups);
  const rawMode = String(params.payload.followup_mode || "").trim().toLowerCase();
  let fMode: FollowupMode =
    rawMode === "cards" || rawMode === "yes_no" || rawMode === "none"
      ? (rawMode as FollowupMode)
      : cleanFollowups.length
        ? "cards"
        : "none";
  if (!cleanFollowups.length) fMode = "none";
  const replyMd = String(params.payload.reply_markdown || "").slice(0, 32000);
  const closingQ = String(params.payload.closing_question || "").slice(0, 180);
  const aiTitleRaw = String(params.payload.thread_title || "").trim();

  const repId = validUuid(params.replaceMessageId);
  if (repId) {
    const upd = (await sql`
      UPDATE portal_copilot_messages
      SET reply_markdown = ${replyMd},
          closing_question = ${closingQ},
          tool_trace_json = ${JSON.stringify(cleanTrace)}::jsonb,
          actions_json = ${JSON.stringify(cleanActions)}::jsonb,
          patch_json = ${cleanPatch ? JSON.stringify(cleanPatch) : null}::jsonb,
          input_card_json = ${cleanInputCard ? JSON.stringify(cleanInputCard) : null}::jsonb,
          plan_card_json = ${cleanPlanCard ? JSON.stringify(cleanPlanCard) : null}::jsonb,
          visual_blocks_json = ${JSON.stringify(cleanVisuals)}::jsonb,
          printable_card_json = ${cleanPrintable ? JSON.stringify(cleanPrintable) : null}::jsonb,
          memory_events_json = ${JSON.stringify(cleanMemEvents)}::jsonb,
          post_followups_json = ${JSON.stringify(cleanPostFups)}::jsonb,
          followups_json = ${JSON.stringify(cleanFollowups)}::jsonb,
          followup_mode = ${fMode},
          feedback = '',
          feedback_reasons_json = '[]'::jsonb,
          feedback_comment = '',
          revision = COALESCE(revision, 1) + 1
      WHERE id = ${repId}::uuid
        AND thread_id = ${th.id}::uuid
        AND school_id = ${params.actor.schoolId}::uuid
      RETURNING id, revision
    `) as Array<Record<string, any>>;
    if (upd.length) {
      await sql`UPDATE portal_copilot_threads SET updated_at = NOW() WHERE id = ${th.id}::uuid`;
      return { id: repId, thread_id: th.id, thread_title: th.title, revision: Number(upd[0].revision || 2) };
    }
  }

  const maxRow = await sql`
    SELECT COALESCE(MAX(turn_index), 0)::int AS m, COUNT(*)::int AS cnt
    FROM portal_copilot_messages
    WHERE thread_id = ${th.id}::uuid AND school_id = ${params.actor.schoolId}::uuid
  `;
  const maxIdx = Number(maxRow[0]?.m || 0);
  const curCnt = Number(maxRow[0]?.cnt || 0);

  const ins = (await sql`
    INSERT INTO portal_copilot_messages (
      thread_id, school_id, turn_index, prompt, reply_markdown, closing_question,
      attachments_json, tool_trace_json, actions_json, patch_json,
      input_card_json, plan_card_json, visual_blocks_json, printable_card_json,
      memory_events_json, post_followups_json,
      followups_json, followup_mode, feedback, feedback_reasons_json, feedback_comment, revision
    ) VALUES (
      ${th.id}::uuid, ${params.actor.schoolId}::uuid, ${maxIdx + 1},
      ${String(params.prompt || "").slice(0, 2000)}, ${replyMd}, ${closingQ},
      ${JSON.stringify(cleanAtts)}::jsonb,
      ${JSON.stringify(cleanTrace)}::jsonb,
      ${JSON.stringify(cleanActions)}::jsonb,
      ${cleanPatch ? JSON.stringify(cleanPatch) : null}::jsonb,
      ${cleanInputCard ? JSON.stringify(cleanInputCard) : null}::jsonb,
      ${cleanPlanCard ? JSON.stringify(cleanPlanCard) : null}::jsonb,
      ${JSON.stringify(cleanVisuals)}::jsonb,
      ${cleanPrintable ? JSON.stringify(cleanPrintable) : null}::jsonb,
      ${JSON.stringify(cleanMemEvents)}::jsonb,
      ${JSON.stringify(cleanPostFups)}::jsonb,
      ${JSON.stringify(cleanFollowups)}::jsonb,
      ${fMode},
      '',
      '[]'::jsonb,
      '',
      1
    )
    RETURNING id
  `) as Array<Record<string, any>>;

  if (curCnt + 1 > MAX_MESSAGES_PER_THREAD) {
    const drop = curCnt + 1 - MAX_MESSAGES_PER_THREAD;
    await sql`
      DELETE FROM portal_copilot_messages
      WHERE id IN (
        SELECT id FROM portal_copilot_messages
        WHERE thread_id = ${th.id}::uuid
        ORDER BY turn_index ASC
        LIMIT ${drop}
      )
    `;
  }

  let nextTitle = th.title;
  if (!th.title_locked) {
    const candTitle = normalizeThreadTitle(aiTitleRaw, params.prompt);
    if (maxIdx === 0 && isGenericThreadTitle(th.title)) {
      nextTitle = candTitle;
    } else if (isGenericThreadTitle(th.title) && !isGenericThreadTitle(candTitle)) {
      nextTitle = candTitle;
    } else if (maxIdx === 1 && aiTitleRaw && !isGenericThreadTitle(aiTitleRaw)) {
      nextTitle = normalizeThreadTitle(aiTitleRaw, params.prompt);
    }
  }
  await sql`
    UPDATE portal_copilot_threads
    SET title = ${nextTitle}, updated_at = NOW()
    WHERE id = ${th.id}::uuid
  `;
  return { id: String(ins[0].id), thread_id: th.id, thread_title: nextTitle, revision: 1 };
}

export async function updatePortalMessageFeedback(
  actor: PortalActor,
  messageId: string,
  feedback: string,
  opts?: { reasons?: string[]; comment?: string }
): Promise<{
  ok: boolean;
  message?: {
    id: string;
    thread_id: string;
    prompt: string;
    reply_markdown: string;
    tool_trace_json: unknown[];
    revision: number;
    reasons: string[];
    comment: string;
  };
}> {
  await ensurePortalCopilotSchema();
  const mid = validUuid(messageId);
  if (!mid) return { ok: false };
  const fb = String(feedback || "").trim().toLowerCase();
  if (fb !== "up" && fb !== "down" && fb !== "") {
    throw new Error("feedback must be 'up', 'down', or empty.");
  }
  const cleanReasons: string[] = [];
  if (fb === "down" && Array.isArray(opts?.reasons)) {
    const seen = new Set<string>();
    for (const r of opts!.reasons) {
      const rk = String(r || "").trim().toLowerCase();
      if (ALLOWED_REASONS_SET.has(rk) && !seen.has(rk)) {
        seen.add(rk);
        cleanReasons.push(rk);
      }
    }
  }
  const cleanComment = fb === "down" ? sanitizeFeedbackText(String(opts?.comment || ""), 600) : "";

  const sql = getSql();
  const rows = (await sql`
    UPDATE portal_copilot_messages m
    SET feedback = ${fb},
        feedback_reasons_json = ${JSON.stringify(cleanReasons)}::jsonb,
        feedback_comment = ${cleanComment}
    FROM portal_copilot_threads t
    WHERE m.id = ${mid}::uuid
      AND m.thread_id = t.id
      AND t.school_id = ${actor.schoolId}::uuid
      AND t.actor_role = ${actor.role}
      AND t.actor_local_id = ${actor.localId}
    RETURNING m.id, m.thread_id, m.prompt, m.reply_markdown, m.tool_trace_json, COALESCE(m.revision, 1) AS revision
  `) as Array<Record<string, any>>;
  if (!rows.length) return { ok: false };
  const r = rows[0];
  return {
    ok: true,
    message: {
      id: String(r.id),
      thread_id: String(r.thread_id),
      prompt: String(r.prompt || ""),
      reply_markdown: String(r.reply_markdown || ""),
      tool_trace_json: Array.isArray(r.tool_trace_json) ? r.tool_trace_json : [],
      revision: Number(r.revision || 1),
      reasons: cleanReasons,
      comment: cleanComment,
    },
  };
}

export async function updatePortalMessageCardState(params: {
  actor: PortalActor;
  messageId: string;
  cardKind: "action" | "patch" | "input_card" | "plan";
  state: "applied" | "undone" | "cancelled";
  actionIndex?: number;
  message?: string;
  resultMeta?: Record<string, unknown>;
  postFollowups?: Array<{ label: string; prompt: string }>;
}): Promise<boolean> {
  await ensurePortalCopilotSchema();
  const mid = validUuid(params.messageId);
  if (!mid) return false;
  const sql = getSql();
  const rows = (await sql`
    SELECT m.id, m.thread_id, m.actions_json, m.patch_json, m.input_card_json, m.plan_card_json
    FROM portal_copilot_messages m
    JOIN portal_copilot_threads t ON t.id = m.thread_id
    WHERE m.id = ${mid}::uuid
      AND t.school_id = ${params.actor.schoolId}::uuid
      AND t.actor_role = ${params.actor.role}
      AND t.actor_local_id = ${params.actor.localId}
    LIMIT 1
  `) as Array<Record<string, any>>;
  if (!rows.length) return false;
  const r = rows[0];
  const threadId = String(r.thread_id);

  const syncWorkingState = async (actionType: string, meta?: Record<string, any>, fallbackMsg?: string) => {
    if (params.state !== "applied") return;
    try {
      const { mergePortalThreadWorkingState } = await import("./copilot-memory");
      const m = meta || {};
      const wsPatch: Record<string, unknown> = {};
      const eid = m.created_exam_id ?? m.exam_id ?? m.target_exam_id;
      let ename = m.created_exam_name ?? m.exam_name;
      const sid = m.created_section_id ?? m.updated_section_id ?? m.section_id ?? m.target_section_id;
      const sname = m.created_section_name ?? m.updated_section_name ?? m.section_name;
      if (!ename && fallbackMsg) {
        const mt = /Created exam ['"]([^'"]+)['"]/.exec(fallbackMsg);
        if (mt) ename = mt[1].trim();
      }
      if (eid) wsPatch.active_exam_id = eid;
      if (ename) wsPatch.active_exam_name = String(ename).trim().slice(0, 120);
      if (sid) wsPatch.active_section_id = sid;
      if (sname) wsPatch.active_section_name = String(sname).trim().slice(0, 80);
      if ((actionType === "create_exam" || actionType === "duplicate_exam" || actionType === "execute_plan") && ename) {
        wsPatch.append_created_exam = {
          id: eid ?? null,
          name: String(ename).trim().slice(0, 120),
          section_id: sid ?? null,
          section_name: String(sname || "Section A").trim().slice(0, 80),
        };
      }
      if (actionType) {
        wsPatch.append_action = {
          action_type: actionType.slice(0, 60),
          summary: String(fallbackMsg || actionType).slice(0, 160),
          at: new Date().toISOString(),
        };
      }
      if (Object.keys(wsPatch).length) {
        await mergePortalThreadWorkingState(params.actor, threadId, wsPatch);
      }
    } catch {
      // Non-fatal
    }
  };

  const cleanPost = params.postFollowups ? normalizeStoredFollowups(params.postFollowups) : null;

  if (params.cardKind === "patch") {
    if (!r.patch_json || typeof r.patch_json !== "object") return false;
    const nextPatch: Record<string, any> = {
      ...(r.patch_json as Record<string, unknown>),
      persisted_state: params.state,
      persisted_message: String(params.message || "").slice(0, 240),
    };
    if (params.resultMeta && Object.keys(params.resultMeta).length) {
      nextPatch.result_meta = stripHeavyBase64(params.resultMeta);
    }
    if (cleanPost) {
      await sql`
        UPDATE portal_copilot_messages
        SET patch_json = ${JSON.stringify(nextPatch)}::jsonb,
            post_followups_json = ${JSON.stringify(cleanPost)}::jsonb
        WHERE id = ${mid}::uuid
      `;
    } else {
      await sql`UPDATE portal_copilot_messages SET patch_json = ${JSON.stringify(nextPatch)}::jsonb WHERE id = ${mid}::uuid`;
    }
    await syncWorkingState(
      "insert_questions_to_exam",
      {
        exam_id: (params.resultMeta as any)?.exam_id ?? nextPatch.target_exam_id,
        exam_name: (params.resultMeta as any)?.exam_name ?? nextPatch.exam_name,
        section_id: (params.resultMeta as any)?.section_id ?? nextPatch.target_section_id,
        section_name: (params.resultMeta as any)?.section_name ?? nextPatch.section_name,
      },
      params.message || String(nextPatch.summary || "Applied questions")
    );
    return true;
  }

  if (params.cardKind === "input_card") {
    if (!r.input_card_json || typeof r.input_card_json !== "object") return false;
    const nextCard: Record<string, any> = {
      ...(r.input_card_json as Record<string, unknown>),
      persisted_state: params.state,
      persisted_message: String(params.message || "").slice(0, 240),
    };
    if (params.resultMeta && Object.keys(params.resultMeta).length) {
      nextCard.result_meta = stripHeavyBase64(params.resultMeta);
    }
    if (cleanPost) {
      await sql`
        UPDATE portal_copilot_messages
        SET input_card_json = ${JSON.stringify(nextCard)}::jsonb,
            post_followups_json = ${JSON.stringify(cleanPost)}::jsonb
        WHERE id = ${mid}::uuid
      `;
    } else {
      await sql`UPDATE portal_copilot_messages SET input_card_json = ${JSON.stringify(nextCard)}::jsonb WHERE id = ${mid}::uuid`;
    }
    await syncWorkingState(String(nextCard.action_type || ""), params.resultMeta as any, params.message);
    return true;
  }

  if (params.cardKind === "plan") {
    if (!r.plan_card_json || typeof r.plan_card_json !== "object") return false;
    const nextPlan: Record<string, any> = {
      ...(r.plan_card_json as Record<string, unknown>),
      state: params.state,
      persisted_state: params.state,
      status_message: String(params.message || "").slice(0, 240),
      persisted_message: String(params.message || "").slice(0, 240),
    };
    if (params.resultMeta && Object.keys(params.resultMeta).length) {
      nextPlan.result_meta = stripHeavyBase64(params.resultMeta);
    }
    if (cleanPost) {
      await sql`
        UPDATE portal_copilot_messages
        SET plan_card_json = ${JSON.stringify(nextPlan)}::jsonb,
            post_followups_json = ${JSON.stringify(cleanPost)}::jsonb
        WHERE id = ${mid}::uuid
      `;
    } else {
      await sql`UPDATE portal_copilot_messages SET plan_card_json = ${JSON.stringify(nextPlan)}::jsonb WHERE id = ${mid}::uuid`;
    }
    await syncWorkingState("execute_plan", params.resultMeta as any, params.message || String(nextPlan.title || "Multi-step plan"));
    return true;
  }

  const actions = Array.isArray(r.actions_json) ? [...r.actions_json] : [];
  const idx = Number(params.actionIndex || 0);
  if (idx < 0 || idx >= actions.length || !actions[idx] || typeof actions[idx] !== "object") return false;
  const nextAct: Record<string, any> = {
    ...(actions[idx] as Record<string, unknown>),
    persisted_state: params.state,
    persisted_message: String(params.message || "").slice(0, 240),
  };
  if (params.resultMeta && Object.keys(params.resultMeta).length) {
    nextAct.result_meta = stripHeavyBase64(params.resultMeta);
  }
  actions[idx] = nextAct;
  if (cleanPost) {
    await sql`
      UPDATE portal_copilot_messages
      SET actions_json = ${JSON.stringify(actions)}::jsonb,
          post_followups_json = ${JSON.stringify(cleanPost)}::jsonb
      WHERE id = ${mid}::uuid
    `;
  } else {
    await sql`UPDATE portal_copilot_messages SET actions_json = ${JSON.stringify(actions)}::jsonb WHERE id = ${mid}::uuid`;
  }
  const mergedMeta: Record<string, any> = { ...(params.resultMeta || {}) };
  if (!mergedMeta.created_exam_name && nextAct.params && typeof nextAct.params === "object") {
    if (nextAct.action_type === "create_exam" && nextAct.params.name) {
      mergedMeta.created_exam_name = nextAct.params.name;
    } else if (nextAct.params.exam_name) {
      mergedMeta.exam_name = nextAct.params.exam_name;
    }
  }
  await syncWorkingState(String(nextAct.action_type || ""), mergedMeta, params.message);
  return true;
}
