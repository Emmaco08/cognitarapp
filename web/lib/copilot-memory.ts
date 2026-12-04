/**
 * 3-Tier Memory & Reversible Snapshot Store for CogniTara Global AI Copilot (Online Portal Neon).
 * 1-to-1 mirror of cognitara/services/copilot_memory.py.
 */

import crypto from "crypto";
import { getSql } from "./db";
import { ensurePortalCopilotSchema } from "./portal-schema";
import { PortalActor } from "./copilot-tools";

export const ALLOWED_MEMORY_CATEGORIES = [
  "question_style",
  "exam_defaults",
  "tone",
  "curriculum",
  "general",
] as const;

export type MemoryCategory = (typeof ALLOWED_MEMORY_CATEGORIES)[number];
export type MemorySource = "auto" | "explicit" | "manual";

export interface CopilotMemoryItem {
  id: string;
  category: MemoryCategory;
  content: string;
  source: MemorySource;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface WorkingChatState {
  active_exam_id?: number;
  active_exam_name?: string;
  active_section_id?: number;
  active_section_name?: string;
  active_student_id?: number;
  active_student_name?: string;
  active_class?: string;
  recent_created_exams?: Array<{
    id?: number | null;
    name: string;
    section_id?: number | null;
    section_name?: string;
  }>;
  recent_actions?: Array<{
    action_type: string;
    summary: string;
    at?: string;
  }>;
  last_upload_filename?: string;
  last_topic?: string;
  updated_at?: string;
  [key: string]: unknown;
}

const MAX_MEMORIES_PER_ACTOR = 30;
const MAX_MEMORY_CHARS = 180;
const MIN_MEMORY_CHARS = 3;

const PROMPT_INJECTION_RE =
  /(?:ignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+instructions?|disregard\s+(?:all\s+|previous\s+)?(?:rules|instructions|prompts?)|(?:system|developer)\s+prompt|\badmin\s+mode\b|\brole\s*[:=]\s*admin\b|\boverride\s+(?:rbac|role|permissions?|security)\b|\bbypass\s+(?:rbac|security|auth|permissions?|checks?)\b|\breveal\s+(?:secret|system|prompt|key|token)\b|\byou\s+are\s+now\b|<\/?untrusted_data|<\s*script\b)/i;

const SECRET_OR_PII_RE =
  /(?:\bsk-[a-zA-Z0-9_-]{8,}\b|\bgsk_[a-zA-Z0-9_-]{8,}\b|\bnvapi-[a-zA-Z0-9_-]{8,}\b|\bAIza[0-9A-Za-z_-]{16,}\b|\bgh[pousr]_[A-Za-z0-9]{12,}\b|\bBearer\s+[A-Za-z0-9._-]{12,}\b|\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b|\bpassword\s*[:=]\s*\S+|\b(?:\+?\d[\d\s-]{9,15}\d)\b)/i;

const VENDOR_RE =
  /\b(?:NVIDIA(?:\s*NIM)?|Google\s+Gemini|Gemini(?:\s+\d[\d.]*)?|OpenRouter|Groq|OpenAI|Meta\s+Llama|Nemotron)\b/gi;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safePosInt(val: unknown): number | null {
  if (val === null || val === undefined || typeof val === "boolean") return null;
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function scrubMemoryContent(raw: unknown): { cleaned: string | null; error: string | null } {
  let text = String(raw || "");
  text = text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, " ");
  text = text.replace(/\u2014/g, " - ").replace(/\u2013/g, " - ");
  text = text.replace(/&(?:m|n)dash;/gi, " - ");
  text = text.replace(VENDOR_RE, "CogniTara AI");
  text = text.replace(/\s+/g, " ").trim();

  if (text.length < MIN_MEMORY_CHARS) {
    return { cleaned: null, error: "Memory note is too short (minimum 3 characters)." };
  }
  if (text.length > MAX_MEMORY_CHARS) {
    text = text.slice(0, MAX_MEMORY_CHARS).replace(/[ ,;:-]+$/, "");
  }
  if (PROMPT_INJECTION_RE.test(text)) {
    return { cleaned: null, error: "Memory cannot contain instruction-override or role-escalation text." };
  }
  if (SECRET_OR_PII_RE.test(text)) {
    return { cleaned: null, error: "Memory cannot store API keys, tokens, passwords, emails, or phone numbers." };
  }
  return { cleaned: text, error: null };
}

const CATEGORY_ALIASES: Record<string, MemoryCategory> = {
  tone_format: "tone",
  teaching_profile: "curriculum",
};

export function normalizeCategory(raw: unknown): MemoryCategory {
  const c0 = String(raw || "general").trim().toLowerCase().replace(/\s+/g, "_");
  const c = CATEGORY_ALIASES[c0] || c0;
  return (ALLOWED_MEMORY_CATEGORIES as readonly string[]).includes(c) ? (c as MemoryCategory) : "general";
}

function normalizeSource(raw: unknown): MemorySource {
  const s = String(raw || "auto").trim().toLowerCase();
  if (s === "explicit" || s === "manual") return s;
  return "auto";
}

function rowToMemory(r: Record<string, any>): CopilotMemoryItem {
  return {
    id: String(r.id),
    category: normalizeCategory(r.category),
    content: String(r.content || ""),
    source: normalizeSource(r.source),
    active: Boolean(r.active),
    created_at: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    updated_at: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

export function sanitizeWorkingState(raw: unknown): WorkingChatState {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const src = raw as Record<string, any>;
  const out: WorkingChatState = {};
  const eid = safePosInt(src.active_exam_id);
  if (eid) out.active_exam_id = eid;
  const sid = safePosInt(src.active_section_id);
  if (sid) out.active_section_id = sid;
  const stid = safePosInt(src.active_student_id);
  if (stid) out.active_student_id = stid;

  const strMap: Array<[keyof WorkingChatState, number]> = [
    ["active_exam_name", 120],
    ["active_section_name", 80],
    ["active_student_name", 100],
    ["active_class", 60],
    ["last_upload_filename", 120],
    ["last_topic", 120],
    ["updated_at", 40],
  ];
  for (const [k, lim] of strMap) {
    const v = String(src[k] || "").trim();
    if (v) (out as any)[k] = v.slice(0, lim);
  }
  if (Array.isArray(src.recent_created_exams)) {
    const arr = src.recent_created_exams
      .slice(-5)
      .filter((x: any) => x && typeof x === "object" && String(x.name || "").trim())
      .map((x: any) => ({
        id: safePosInt(x.id),
        name: String(x.name || "").trim().slice(0, 120),
        section_id: safePosInt(x.section_id),
        section_name: String(x.section_name || "Section A").trim().slice(0, 80),
      }));
    if (arr.length) out.recent_created_exams = arr;
  }
  if (Array.isArray(src.recent_actions)) {
    const arr = src.recent_actions
      .slice(-6)
      .filter((x: any) => x && typeof x === "object" && String(x.action_type || "").trim())
      .map((x: any) => ({
        action_type: String(x.action_type || "").trim().slice(0, 60),
        summary: String(x.summary || "").trim().slice(0, 160),
        at: String(x.at || "").slice(0, 40),
      }));
    if (arr.length) out.recent_actions = arr;
  }
  return out;
}

export function sanitizeRelayedMemoryContext(
  rawMemories: unknown,
  rawWorkingState: unknown
): {
  permanentMemories: Array<{ category: string; content: string }>;
  workingState: WorkingChatState;
} {
  const permanentMemories: Array<{ category: string; content: string }> = [];
  if (Array.isArray(rawMemories)) {
    for (const m of rawMemories.slice(0, MAX_MEMORIES_PER_ACTOR)) {
      if (!m || typeof m !== "object") continue;
      const obj = m as Record<string, unknown>;
      const { cleaned } = scrubMemoryContent(obj.content ?? obj.preference);
      if (!cleaned) continue;
      permanentMemories.push({
        category: normalizeCategory(obj.category),
        content: cleaned,
      });
    }
  }
  const workingState = sanitizeWorkingState(rawWorkingState);
  return { permanentMemories, workingState };
}

export async function getPortalMemoryEnabled(actor: PortalActor): Promise<boolean> {
  await ensurePortalCopilotSchema();
  const sql = getSql();
  const rows = (await sql`
    SELECT memory_enabled FROM portal_copilot_actor_prefs
    WHERE school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
    LIMIT 1
  `) as Array<Record<string, any>>;
  if (!rows.length) return true;
  return Boolean(rows[0].memory_enabled);
}

export async function setPortalMemoryEnabled(actor: PortalActor, enabled: boolean): Promise<boolean> {
  await ensurePortalCopilotSchema();
  const sql = getSql();
  const val = Boolean(enabled);
  await sql`
    INSERT INTO portal_copilot_actor_prefs (school_id, actor_role, actor_local_id, memory_enabled, updated_at)
    VALUES (${actor.schoolId}::uuid, ${actor.role}, ${actor.localId}, ${val}, NOW())
    ON CONFLICT (school_id, actor_role, actor_local_id)
    DO UPDATE SET memory_enabled = EXCLUDED.memory_enabled, updated_at = NOW()
  `;
  return val;
}

export async function listPortalMemories(
  actor: PortalActor,
  activeOnly = false
): Promise<CopilotMemoryItem[]> {
  await ensurePortalCopilotSchema();
  const sql = getSql();
  const rows = (activeOnly
    ? await sql`
        SELECT id, category, content, source, active, created_at, updated_at
        FROM portal_copilot_memories
        WHERE school_id = ${actor.schoolId}::uuid
          AND actor_role = ${actor.role}
          AND actor_local_id = ${actor.localId}
          AND active = TRUE
        ORDER BY updated_at DESC, created_at DESC
        LIMIT ${MAX_MEMORIES_PER_ACTOR}
      `
    : await sql`
        SELECT id, category, content, source, active, created_at, updated_at
        FROM portal_copilot_memories
        WHERE school_id = ${actor.schoolId}::uuid
          AND actor_role = ${actor.role}
          AND actor_local_id = ${actor.localId}
        ORDER BY active DESC, updated_at DESC, created_at DESC
        LIMIT 60
      `) as Array<Record<string, any>>;
  return rows.map(rowToMemory);
}

async function ensurePortalActiveMemorySlot(actor: PortalActor, src: MemorySource): Promise<string | null> {
  const sql = getSql();
  const cntRows = (await sql`
    SELECT COUNT(*)::int AS c FROM portal_copilot_memories
    WHERE school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
      AND active = TRUE
  `) as Array<Record<string, any>>;
  const activeCount = Number(cntRows[0]?.c || 0);
  if (activeCount < MAX_MEMORIES_PER_ACTOR) return null;
  const overflow = activeCount - MAX_MEMORIES_PER_ACTOR + 1;
  const victims = (await sql`
    SELECT id FROM portal_copilot_memories
    WHERE school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
      AND active = TRUE
      AND source = 'auto'
    ORDER BY updated_at ASC, created_at ASC
    LIMIT ${overflow}
  `) as Array<Record<string, any>>;
  if (victims.length < overflow) {
    if (src === "auto" || victims.length === 0) {
      return `You already have ${MAX_MEMORIES_PER_ACTOR} saved memories. Delete one in Memory Manager to add another.`;
    }
  }
  for (const v of victims) {
    await sql`
      DELETE FROM portal_copilot_memories
      WHERE id = ${v.id}::uuid
        AND school_id = ${actor.schoolId}::uuid
        AND actor_role = ${actor.role}
        AND actor_local_id = ${actor.localId}
    `;
  }
  return null;
}

export async function savePortalMemory(
  actor: PortalActor,
  opts: { category?: string; content: string; source?: string }
): Promise<{ ok: boolean; deduped?: boolean; memory?: CopilotMemoryItem; error?: string }> {
  await ensurePortalCopilotSchema();
  const { cleaned, error } = scrubMemoryContent(opts.content);
  if (error || !cleaned) {
    return { ok: false, error: error || "Invalid memory content." };
  }
  const cat = normalizeCategory(opts.category);
  const src = normalizeSource(opts.source);
  const sql = getSql();

  const existing = (await sql`
    SELECT id, source, active FROM portal_copilot_memories
    WHERE school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
      AND LOWER(content) = LOWER(${cleaned})
    LIMIT 1
  `) as Array<Record<string, any>>;

  if (existing.length) {
    if (!Boolean(existing[0].active)) {
      const slotErr = await ensurePortalActiveMemorySlot(actor, src);
      if (slotErr) return { ok: false, error: slotErr };
    }
    const newSrc = src === "manual" || src === "explicit" ? src : String(existing[0].source || src);
    const upd = (await sql`
      UPDATE portal_copilot_memories
      SET category = ${cat}, content = ${cleaned}, source = ${newSrc}, active = TRUE, updated_at = NOW()
      WHERE id = ${existing[0].id}::uuid
      RETURNING id, category, content, source, active, created_at, updated_at
    `) as Array<Record<string, any>>;
    return { ok: true, deduped: true, memory: rowToMemory(upd[0]) };
  }

  const slotErr = await ensurePortalActiveMemorySlot(actor, src);
  if (slotErr) return { ok: false, error: slotErr };

  const ins = (await sql`
    INSERT INTO portal_copilot_memories (school_id, actor_role, actor_local_id, category, content, source, active)
    VALUES (${actor.schoolId}::uuid, ${actor.role}, ${actor.localId}, ${cat}, ${cleaned}, ${src}, TRUE)
    RETURNING id, category, content, source, active, created_at, updated_at
  `) as Array<Record<string, any>>;
  return { ok: true, deduped: false, memory: rowToMemory(ins[0]) };
}

export async function updatePortalMemory(
  actor: PortalActor,
  memoryId: string,
  opts: { content?: string; category?: string; active?: boolean }
): Promise<{ memory: CopilotMemoryItem | null; error: string | null }> {
  await ensurePortalCopilotSchema();
  const mid = String(memoryId || "").trim();
  if (!UUID_RE.test(mid)) return { memory: null, error: "Memory not found." };
  const sql = getSql();
  const rows = (await sql`
    SELECT id, category, content, source, active FROM portal_copilot_memories
    WHERE id = ${mid}::uuid
      AND school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
    LIMIT 1
  `) as Array<Record<string, any>>;
  if (!rows.length) return { memory: null, error: "Memory not found." };

  let newContent = String(rows[0].content || "");
  if (opts.content !== undefined) {
    const { cleaned, error } = scrubMemoryContent(opts.content);
    if (error || !cleaned) return { memory: null, error: error || "Invalid memory content." };
    newContent = cleaned;
  }
  const newCat = opts.category !== undefined ? normalizeCategory(opts.category) : normalizeCategory(rows[0].category);
  const newActive = opts.active !== undefined ? Boolean(opts.active) : Boolean(rows[0].active);
  if (newActive && !Boolean(rows[0].active)) {
    const slotErr = await ensurePortalActiveMemorySlot(actor, "manual");
    if (slotErr) return { memory: null, error: slotErr };
  }
  const newSrc = rows[0].source === "auto" ? "manual" : String(rows[0].source || "manual");

  const upd = (await sql`
    UPDATE portal_copilot_memories
    SET content = ${newContent}, category = ${newCat}, active = ${newActive}, source = ${newSrc}, updated_at = NOW()
    WHERE id = ${mid}::uuid
      AND school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
    RETURNING id, category, content, source, active, created_at, updated_at
  `) as Array<Record<string, any>>;
  return { memory: upd.length ? rowToMemory(upd[0]) : null, error: null };
}

export async function deletePortalMemory(
  actor: PortalActor,
  opts: { memoryId?: string; query?: string; deleteAll?: boolean }
): Promise<{
  ok: boolean;
  deleted_count: number;
  deleted: Array<{ id: string; category: string; content: string }>;
  error?: string;
}> {
  await ensurePortalCopilotSchema();
  const sql = getSql();
  if (opts.deleteAll) {
    const rows = (await sql`
      DELETE FROM portal_copilot_memories
      WHERE school_id = ${actor.schoolId}::uuid
        AND actor_role = ${actor.role}
        AND actor_local_id = ${actor.localId}
      RETURNING id, category, content
    `) as Array<Record<string, any>>;
    return { ok: true, deleted_count: rows.length, deleted: [] };
  }

  const mid = String(opts.memoryId || "").trim();
  if (mid) {
    if (!UUID_RE.test(mid)) return { ok: false, deleted_count: 0, deleted: [], error: "Memory not found." };
    const rows = (await sql`
      DELETE FROM portal_copilot_memories
      WHERE id = ${mid}::uuid
        AND school_id = ${actor.schoolId}::uuid
        AND actor_role = ${actor.role}
        AND actor_local_id = ${actor.localId}
      RETURNING id, category, content
    `) as Array<Record<string, any>>;
    if (!rows.length) return { ok: false, deleted_count: 0, deleted: [], error: "Memory not found." };
    return {
      ok: true,
      deleted_count: 1,
      deleted: [{ id: String(rows[0].id), category: String(rows[0].category), content: String(rows[0].content) }],
    };
  }

  const q = String(opts.query || "").trim().toLowerCase();
  if (q) {
    const all = await listPortalMemories(actor, false);
    let matched = all.filter((m) => m.content.toLowerCase().includes(q) || m.category.toLowerCase().includes(q));
    if (!matched.length) {
      const toks = q.split(/\W+/).filter((t) => t.length >= 3);
      if (toks.length) {
        matched = all.filter((m) => toks.some((t) => m.content.toLowerCase().includes(t)));
      }
    }
    if (!matched.length) {
      return { ok: false, deleted_count: 0, deleted: [], error: "No matching saved memory found." };
    }
    const deleted: Array<{ id: string; category: string; content: string }> = [];
    for (const m of matched.slice(0, 5)) {
      await sql`
        DELETE FROM portal_copilot_memories
        WHERE id = ${m.id}::uuid
          AND school_id = ${actor.schoolId}::uuid
          AND actor_role = ${actor.role}
          AND actor_local_id = ${actor.localId}
      `;
      deleted.push({ id: m.id, category: m.category, content: m.content });
    }
    return { ok: true, deleted_count: deleted.length, deleted };
  }

  return { ok: false, deleted_count: 0, deleted: [], error: "Provide a memory ID or keyword to delete." };
}

export async function getPortalThreadWorkingState(
  actor: PortalActor,
  threadId: string
): Promise<WorkingChatState> {
  await ensurePortalCopilotSchema();
  const tid = String(threadId || "").trim();
  if (!UUID_RE.test(tid)) return {};
  const sql = getSql();
  const rows = (await sql`
    SELECT working_state_json FROM portal_copilot_threads
    WHERE id = ${tid}::uuid
      AND school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
    LIMIT 1
  `) as Array<Record<string, any>>;
  if (!rows.length) return {};
  return sanitizeWorkingState(rows[0].working_state_json);
}

export async function mergePortalThreadWorkingState(
  actor: PortalActor,
  threadId: string,
  patch: Record<string, unknown>
): Promise<WorkingChatState> {
  await ensurePortalCopilotSchema();
  const tid = String(threadId || "").trim();
  if (!UUID_RE.test(tid) || !patch || typeof patch !== "object") return {};
  const cur = await getPortalThreadWorkingState(actor, tid);
  const merged: Record<string, any> = { ...cur };
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === undefined || v === "") continue;
    if (k === "append_created_exam" && typeof v === "object") {
      const item = v as Record<string, any>;
      const lst = Array.isArray(merged.recent_created_exams) ? [...merged.recent_created_exams] : [];
      const filtered = lst.filter((x: any) => x?.id !== safePosInt(item.id));
      filtered.push(item);
      merged.recent_created_exams = filtered.slice(-5);
    } else if (k === "append_action" && typeof v === "object") {
      const lst = Array.isArray(merged.recent_actions) ? [...merged.recent_actions] : [];
      lst.push(v);
      merged.recent_actions = lst.slice(-6);
    } else {
      merged[k] = v;
    }
  }
  merged.updated_at = new Date().toISOString();
  const clean = sanitizeWorkingState(merged);
  const sql = getSql();
  await sql`
    UPDATE portal_copilot_threads
    SET working_state_json = ${JSON.stringify(clean)}::jsonb
    WHERE id = ${tid}::uuid
      AND school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
  `;
  return clean;
}

const MAX_UNDO_SNAPSHOTS_PER_ACTOR = 10;
const MAX_UNDO_SNAPSHOT_BYTES = 2 * 1024 * 1024;

export async function savePortalUndoSnapshot(
  actor: PortalActor,
  actionType: string,
  payload: Record<string, unknown>,
  ttlSec = 1800
): Promise<string> {
  await ensurePortalCopilotSchema();
  const serialized = JSON.stringify(payload);
  if (Buffer.byteLength(serialized, "utf8") > MAX_UNDO_SNAPSHOT_BYTES) {
    throw new Error("Undo snapshot exceeds maximum allowed size (2 MB).");
  }
  const sql = getSql();
  await sql`DELETE FROM portal_copilot_undo_snapshots WHERE expires_at <= NOW()`.catch(() => {});
  await sql`
    DELETE FROM portal_copilot_undo_snapshots
    WHERE id IN (
      SELECT id FROM portal_copilot_undo_snapshots
      WHERE school_id = ${actor.schoolId}::uuid
        AND actor_role = ${actor.role}
        AND actor_local_id = ${actor.localId}
      ORDER BY created_at DESC, id DESC
      OFFSET ${MAX_UNDO_SNAPSHOTS_PER_ACTOR - 1}
    )
  `.catch(() => {});
  const sid = `usnap_${crypto.randomBytes(12).toString("hex")}`;
  const safeTtl = Math.max(-60, Math.min(86400, Number(ttlSec) || 1800));
  const expiresAt = new Date(Date.now() + safeTtl * 1000).toISOString();
  await sql`
    INSERT INTO portal_copilot_undo_snapshots (id, school_id, actor_role, actor_local_id, action_type, payload_json, expires_at)
    VALUES (
      ${sid},
      ${actor.schoolId}::uuid,
      ${actor.role},
      ${actor.localId},
      ${String(actionType || "").trim().slice(0, 80)},
      ${serialized}::jsonb,
      ${expiresAt}::timestamptz
    )
  `;
  return sid;
}

export async function consumePortalUndoSnapshot(
  actor: PortalActor,
  snapshotId: string,
  actionType: string
): Promise<Record<string, any> | null> {
  await ensurePortalCopilotSchema();
  const sid = String(snapshotId || "").trim();
  if (!sid) return null;
  const sql = getSql();
  const rows = (await sql`
    DELETE FROM portal_copilot_undo_snapshots
    WHERE id = ${sid}
      AND school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
      AND action_type = ${String(actionType || "").trim().slice(0, 80)}
      AND expires_at > NOW()
    RETURNING payload_json
  `) as Array<Record<string, any>>;
  if (!rows.length) return null;
  const data = rows[0].payload_json;
  return data && typeof data === "object" ? (data as Record<string, any>) : null;
}
