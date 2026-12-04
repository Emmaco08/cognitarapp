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

const MAX_THREADS_PER_USER = 100;
const MAX_MESSAGES_PER_THREAD = 80;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isSameOriginRequest(req: NextRequest): boolean {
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
  const clean = String(prompt || "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[?!.,;:\-\s]+|[?!.,;:\-\s]+$/g, "");
  if (!clean) return "New conversation";
  const words = clean.split(" ");
  let title = words.slice(0, 7).join(" ");
  if (title.length > 58) title = `${title.slice(0, 55).trimEnd()}...`;
  else if (words.length > 7) title = `${title}...`;
  return title;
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
): Promise<{ id: string; title: string; pinned: boolean; created_at: string; updated_at: string } | null> {
  await ensurePortalCopilotSchema();
  const tid = validUuid(threadId);
  if (!tid) return null;
  const sql = getSql();
  const rows = (await sql`
    SELECT id, title, pinned, created_at, updated_at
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

export async function createPortalThread(actor: PortalActor, title = "") {
  await ensurePortalCopilotSchema();
  const sql = getSql();
  const cleanTitle = String(title || "").trim().slice(0, 80) || "New conversation";
  const rows = (await sql`
    INSERT INTO portal_copilot_threads (school_id, actor_role, actor_local_id, title, pinned)
    VALUES (${actor.schoolId}::uuid, ${actor.role}, ${actor.localId}, ${cleanTitle}, FALSE)
    RETURNING id, title, pinned, created_at, updated_at
  `) as Array<Record<string, any>>;
  await pruneOldThreads(actor);
  const r = rows[0];
  return {
    id: String(r.id),
    title: String(r.title),
    pinned: Boolean(r.pinned),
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
  const nextTitle =
    patch.title !== undefined && String(patch.title).trim()
      ? String(patch.title).trim().slice(0, 80)
      : existing.title;
  const nextPinned = patch.pinned !== undefined ? Boolean(patch.pinned) : existing.pinned;
  const rows = (await sql`
    UPDATE portal_copilot_threads
    SET title = ${nextTitle}, pinned = ${nextPinned}, updated_at = NOW()
    WHERE id = ${existing.id}::uuid
      AND school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
    RETURNING id, title, pinned, created_at, updated_at
  `) as Array<Record<string, any>>;
  if (!rows.length) return null;
  const r = rows[0];
  return {
    id: String(r.id),
    title: String(r.title),
    pinned: Boolean(r.pinned),
    created_at: new Date(r.created_at).toISOString(),
    updated_at: new Date(r.updated_at).toISOString(),
  };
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
           followups_json, feedback, created_at
    FROM portal_copilot_messages
    WHERE thread_id = ${thread.id}::uuid AND school_id = ${actor.schoolId}::uuid
    ORDER BY turn_index ASC, created_at ASC
    LIMIT ${MAX_MESSAGES_PER_THREAD}
  `) as Array<Record<string, any>>;

  const messages = rows.map((r) => ({
    id: String(r.id),
    turn_index: Number(r.turn_index || 0),
    prompt: String(r.prompt || ""),
    reply_markdown: String(r.reply_markdown || ""),
    closing_question: String(r.closing_question || ""),
    attachments: Array.isArray(r.attachments_json) ? r.attachments_json : [],
    tool_trace: Array.isArray(r.tool_trace_json) ? r.tool_trace_json : [],
    actions: Array.isArray(r.actions_json) ? r.actions_json : [],
    patch: r.patch_json && typeof r.patch_json === "object" ? r.patch_json : null,
    followups: Array.isArray(r.followups_json) ? r.followups_json : [],
    feedback: String(r.feedback || ""),
    created_at: new Date(r.created_at).toISOString(),
    historical: true,
  }));
  return { thread, messages };
}

export async function appendOrReplacePortalMessage(params: {
  actor: PortalActor;
  threadId: string;
  prompt: string;
  payload: Record<string, unknown>;
  attachmentsMeta?: Array<Record<string, unknown>>;
  replaceMessageId?: string | null;
}): Promise<{ id: string; thread_id: string; thread_title: string }> {
  const th = await verifyPortalThreadOwner(params.actor, params.threadId);
  if (!th) throw new Error("Conversation thread not found.");

  const sql = getSql();
  const cleanAtts = stripHeavyBase64(params.attachmentsMeta || []);
  const cleanTrace = Array.isArray(params.payload.tool_trace) ? params.payload.tool_trace.slice(0, 12) : [];
  const cleanActions = stripHeavyBase64(
    Array.isArray(params.payload.proposed_actions) ? params.payload.proposed_actions.slice(0, 4) : []
  );
  const cleanPatch = params.payload.question_patch ? stripHeavyBase64(params.payload.question_patch) : null;
  const cleanFollowups = Array.isArray(params.payload.followups)
    ? (params.payload.followups as unknown[]).map((x) => String(x || "").trim().slice(0, 90)).filter(Boolean).slice(0, 3)
    : [];
  const replyMd = String(params.payload.reply_markdown || "").slice(0, 32000);
  const closingQ = String(params.payload.closing_question || "").slice(0, 180);

  const repId = validUuid(params.replaceMessageId);
  if (repId) {
    const upd = (await sql`
      UPDATE portal_copilot_messages
      SET reply_markdown = ${replyMd},
          closing_question = ${closingQ},
          tool_trace_json = ${JSON.stringify(cleanTrace)}::jsonb,
          actions_json = ${JSON.stringify(cleanActions)}::jsonb,
          patch_json = ${cleanPatch ? JSON.stringify(cleanPatch) : null}::jsonb,
          followups_json = ${JSON.stringify(cleanFollowups)}::jsonb,
          feedback = ''
      WHERE id = ${repId}::uuid
        AND thread_id = ${th.id}::uuid
        AND school_id = ${params.actor.schoolId}::uuid
      RETURNING id
    `) as Array<Record<string, any>>;
    if (upd.length) {
      await sql`UPDATE portal_copilot_threads SET updated_at = NOW() WHERE id = ${th.id}::uuid`;
      return { id: repId, thread_id: th.id, thread_title: th.title };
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
      attachments_json, tool_trace_json, actions_json, patch_json, followups_json, feedback
    ) VALUES (
      ${th.id}::uuid, ${params.actor.schoolId}::uuid, ${maxIdx + 1},
      ${String(params.prompt || "").slice(0, 2000)}, ${replyMd}, ${closingQ},
      ${JSON.stringify(cleanAtts)}::jsonb,
      ${JSON.stringify(cleanTrace)}::jsonb,
      ${JSON.stringify(cleanActions)}::jsonb,
      ${cleanPatch ? JSON.stringify(cleanPatch) : null}::jsonb,
      ${JSON.stringify(cleanFollowups)}::jsonb,
      ''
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

  const nextTitle = maxIdx === 0 && (th.title === "New conversation" || !th.title) ? autoTitleFromPrompt(params.prompt) : th.title;
  await sql`
    UPDATE portal_copilot_threads
    SET title = ${nextTitle}, updated_at = NOW()
    WHERE id = ${th.id}::uuid
  `;
  return { id: String(ins[0].id), thread_id: th.id, thread_title: nextTitle };
}

export async function updatePortalMessageFeedback(
  actor: PortalActor,
  messageId: string,
  feedback: string
): Promise<boolean> {
  await ensurePortalCopilotSchema();
  const mid = validUuid(messageId);
  if (!mid) return false;
  const fb = String(feedback || "").trim().toLowerCase();
  if (fb !== "up" && fb !== "down" && fb !== "") {
    throw new Error("feedback must be 'up', 'down', or empty.");
  }
  const sql = getSql();
  const rows = (await sql`
    UPDATE portal_copilot_messages m
    SET feedback = ${fb}
    FROM portal_copilot_threads t
    WHERE m.id = ${mid}::uuid
      AND m.thread_id = t.id
      AND t.school_id = ${actor.schoolId}::uuid
      AND t.actor_role = ${actor.role}
      AND t.actor_local_id = ${actor.localId}
    RETURNING m.id
  `) as Array<Record<string, any>>;
  return rows.length > 0;
}

export async function updatePortalMessageCardState(params: {
  actor: PortalActor;
  messageId: string;
  cardKind: "action" | "patch";
  state: "applied" | "undone" | "cancelled";
  actionIndex?: number;
  message?: string;
}): Promise<boolean> {
  await ensurePortalCopilotSchema();
  const mid = validUuid(params.messageId);
  if (!mid) return false;
  const sql = getSql();
  const rows = (await sql`
    SELECT m.id, m.actions_json, m.patch_json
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
  if (params.cardKind === "patch") {
    if (!r.patch_json || typeof r.patch_json !== "object") return false;
    const nextPatch = {
      ...(r.patch_json as Record<string, unknown>),
      persisted_state: params.state,
      persisted_message: String(params.message || "").slice(0, 240),
    };
    await sql`UPDATE portal_copilot_messages SET patch_json = ${JSON.stringify(nextPatch)}::jsonb WHERE id = ${mid}::uuid`;
    return true;
  }
  const actions = Array.isArray(r.actions_json) ? [...r.actions_json] : [];
  const idx = Number(params.actionIndex || 0);
  if (idx < 0 || idx >= actions.length || !actions[idx] || typeof actions[idx] !== "object") return false;
  actions[idx] = {
    ...(actions[idx] as Record<string, unknown>),
    persisted_state: params.state,
    persisted_message: String(params.message || "").slice(0, 240),
  };
  await sql`UPDATE portal_copilot_messages SET actions_json = ${JSON.stringify(actions)}::jsonb WHERE id = ${mid}::uuid`;
  return true;
}
