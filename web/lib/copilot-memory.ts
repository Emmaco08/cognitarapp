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

export interface CopilotSchoolPlaybookItem {
  id: string;
  category: MemoryCategory;
  content: string;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CopilotSavedPromptItem {
  id: string;
  title: string;
  prompt: string;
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

export const MAX_MEMORIES_PER_ACTOR = 30;
export const MAX_PLAYBOOKS_PER_SCHOOL = 15;
export const MAX_SAVED_PROMPTS_PER_ACTOR = 12;
const MAX_MEMORY_CHARS = 180;
const MIN_MEMORY_CHARS = 3;
const MAX_SAVED_PROMPT_TITLE_CHARS = 80;
const MAX_SAVED_PROMPT_CHARS = 600;

const PROMPT_INJECTION_RE =
  /(?:ignore\s+(?:all\s+|any\s+)?(?:previous|prior|above)\s+instructions?|disregard\s+(?:all\s+|previous\s+)?(?:rules|instructions|prompts?)|(?:system|developer)\s+prompt|\badmin\s+mode\b|\brole\s*[:=]\s*admin\b|\boverride\s+(?:rbac|role|permissions?|security)\b|\bbypass\s+(?:rbac|security|auth|permissions?|checks?)\b|\breveal\s+(?:secret|system|prompt|key|token)\b|\byou\s+are\s+now\b|<\/?untrusted_data|<\s*script\b)/i;

const SECRET_OR_PII_RE =
  /(?:\bsk-[a-zA-Z0-9_-]{8,}\b|\bgsk_[a-zA-Z0-9_-]{8,}\b|\bnvapi-[a-zA-Z0-9_-]{8,}\b|\bAIza[0-9A-Za-z_-]{16,}\b|\bgh[pousr]_[A-Za-z0-9]{12,}\b|\bBearer\s+[A-Za-z0-9._-]{12,}\b|\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b|\bpassword\s*[:=]\s*\S+|\b(?:\+?\d[\d\s-]{9,15}\d)\b)/i;

const VENDOR_RE =
  /\b(?:NVIDIA(?:\s*NIM)?|Google\s+Gemini|Gemini(?:\s+\d[\d.]*)?|OpenRouter|Groq|OpenAI|Meta\s+Llama|Nemotron)\b/gi;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// RFC 4122 NAMESPACE_URL bytes (6ba7b811-9dad-11d1-80b4-00c04fd430c8) matching Python uuid.NAMESPACE_URL
const UUID_NAMESPACE_URL_BYTES = Buffer.from("6ba7b8119dad11d180b400c04fd430c8", "hex");

export function toSyncUuid(rawId: unknown, schoolScope = ""): string {
  const s = String(rawId || "").trim();
  if (UUID_RE.test(s)) return s.toLowerCase();
  if (!s) return crypto.randomUUID();
  const scopePrefix = String(schoolScope || "").trim().toLowerCase();
  const seed = scopePrefix ? `cognitara-copilot:${scopePrefix}:${s}` : `cognitara-copilot:${s}`;
  const hash = crypto
    .createHash("sha1")
    .update(UUID_NAMESPACE_URL_BYTES)
    .update(seed, "utf8")
    .digest();
  hash[6] = (hash[6] & 0x0f) | 0x50; // version 5
  hash[8] = (hash[8] & 0x3f) | 0x80; // RFC 4122 variant
  const hex = hash.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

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
  rawWorkingState: unknown,
  rawPlaybooks?: unknown
): {
  permanentMemories: Array<{ category: string; content: string }>;
  schoolPlaybooks: Array<{ category: string; content: string }>;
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
  const schoolPlaybooks: Array<{ category: string; content: string }> = [];
  if (Array.isArray(rawPlaybooks)) {
    for (const p of rawPlaybooks.slice(0, MAX_PLAYBOOKS_PER_SCHOOL)) {
      if (!p || typeof p !== "object") continue;
      const obj = p as Record<string, unknown>;
      const { cleaned } = scrubMemoryContent(obj.content ?? obj.rule);
      if (!cleaned) continue;
      schoolPlaybooks.push({
        category: normalizeCategory(obj.category),
        content: cleaned,
      });
    }
  }
  const workingState = sanitizeWorkingState(rawWorkingState);
  return { permanentMemories, schoolPlaybooks, workingState };
}

export interface CopilotMemorySettings {
  memory_enabled: boolean;
  allow_recall: boolean;
  allow_learning: boolean;
  allow_recent_context: boolean;
}

export async function getPortalMemorySettings(actor: PortalActor): Promise<CopilotMemorySettings> {
  await ensurePortalCopilotSchema();
  const sql = getSql();
  const rows = (await sql`
    SELECT memory_enabled,
           COALESCE(allow_learning, FALSE) AS allow_learning,
           COALESCE(allow_recent_context, TRUE) AS allow_recent_context
    FROM portal_copilot_actor_prefs
    WHERE school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
    LIMIT 1
  `) as Array<Record<string, any>>;
  if (!rows.length) {
    return {
      memory_enabled: true,
      allow_recall: true,
      allow_learning: false,
      allow_recent_context: true,
    };
  }
  const mem = Boolean(rows[0].memory_enabled);
  return {
    memory_enabled: mem,
    allow_recall: mem,
    allow_learning: Boolean(rows[0].allow_learning),
    allow_recent_context: Boolean(rows[0].allow_recent_context),
  };
}

export async function setPortalMemorySettings(
  actor: PortalActor,
  patch: Partial<CopilotMemorySettings>
): Promise<CopilotMemorySettings> {
  await ensurePortalCopilotSchema();
  const cur = await getPortalMemorySettings(actor);
  const nextMem =
    patch.memory_enabled !== undefined
      ? Boolean(patch.memory_enabled)
      : patch.allow_recall !== undefined
        ? Boolean(patch.allow_recall)
        : cur.memory_enabled;
  const nextLearn = patch.allow_learning !== undefined ? Boolean(patch.allow_learning) : cur.allow_learning;
  const nextRecent =
    patch.allow_recent_context !== undefined ? Boolean(patch.allow_recent_context) : cur.allow_recent_context;
  const sql = getSql();
  await sql`
    INSERT INTO portal_copilot_actor_prefs (
      school_id, actor_role, actor_local_id, memory_enabled, allow_learning, allow_recent_context, updated_at
    )
    VALUES (
      ${actor.schoolId}::uuid, ${actor.role}, ${actor.localId},
      ${nextMem}, ${nextLearn}, ${nextRecent}, NOW()
    )
    ON CONFLICT (school_id, actor_role, actor_local_id)
    DO UPDATE SET
      memory_enabled = EXCLUDED.memory_enabled,
      allow_learning = EXCLUDED.allow_learning,
      allow_recent_context = EXCLUDED.allow_recent_context,
      updated_at = NOW()
  `;
  return {
    memory_enabled: nextMem,
    allow_recall: nextMem,
    allow_learning: nextLearn,
    allow_recent_context: nextRecent,
  };
}

export async function clearPortalRecentContext(actor: PortalActor): Promise<number> {
  await ensurePortalCopilotSchema();
  const sql = getSql();
  const rows = (await sql`
    UPDATE portal_copilot_threads
    SET working_state_json = '{}'::jsonb
    WHERE school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
    RETURNING id
  `) as Array<Record<string, any>>;
  await sql`
    DELETE FROM portal_copilot_learning_candidates
    WHERE school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
      AND status = 'candidate'
  `.catch(() => {});
  return rows.length;
}

export interface LearningCandidateSignal {
  pattern_key: string;
  category: MemoryCategory;
  content: string;
  reason: string;
}

const LOW_RISK_PREF_DETECTORS: Array<{
  key: string;
  re: RegExp;
  category: MemoryCategory;
  content: string;
  reason: string;
}> = [
  {
    key: "bullet_lists",
    re: /\b(?:use|give me|format (?:this|it) (?:as|in)|in|as)\s+(?:a\s+)?(?:bullet(?:ed)? (?:list|points?)|bullets)\b/i,
    category: "tone",
    content: "Use bullet points when listing findings.",
    reason: "You requested bullets in several conversations. Save this formatting preference?",
  },
  {
    key: "worked_solutions",
    re: /\b(?:show (?:the |your |all )?working|include (?:the )?worked solutions?|explain each answer)\b/i,
    category: "question_style",
    content: "Include worked solutions with answer keys.",
    reason: "You requested solution explanations across several chats.",
  },
  {
    key: "plain_language",
    re: /\b(?:use (?:simple|plain) (?:words|language|english)|in (?:simple|plain) english|avoid jargon)\b/i,
    category: "tone",
    content: "Use plain language and explain unfamiliar terms.",
    reason: "You requested simpler language across several chats.",
  },
  {
    key: "short_results_table",
    re: /\b(?:use\s+a\s+short\s+table|short\s+table|compact\s+table|show\s+(?:it\s+)?as\s+a\s+table|in\s+a\s+table)\b/i,
    category: "tone",
    content: "Use a short table for results.",
    reason: "You asked for a short results table in three separate conversations. Only the formatting preference is saved.",
  },
  {
    key: "concise_replies",
    re: /\b(?:keep\s+(?:it|answers?|replies?)\s+(?:short|brief|concise)|be\s+(?:brief|concise)|bullet\s+points?\s+only)\b/i,
    category: "tone",
    content: "Keep answers short and scannable.",
    reason: "You asked for brief, concise formatting across multiple chats. Only the formatting preference is saved.",
  },
  {
    key: "answer_key_end",
    re: /\b(?:answer\s+keys?\s+at\s+the\s+end|put\s+answers?\s+at\s+the\s+bottom|separate\s+answer\s+key)\b/i,
    category: "question_style",
    content: "Place answer keys together at the end.",
    reason: "You requested placing answer keys at the end across multiple chats.",
  },
];

const SENSITIVE_LEARNING_BLOCK_RE =
  /\b(?:password|passcode|pin|secret|token|api_?key|approve|approval|delete|remove|auto[-\s]?publish|phone\s+number|email\s+address|home\s+address|ignore\s+previous)\b/i;

export function detectLowRiskFormattingSignal(prompt: string): LearningCandidateSignal | null {
  const s = String(prompt || "").trim();
  if (!s || s.length > 400) return null;
  if (/\b(?:no|not|never|avoid|without|don['’]?t|stop)\b/i.test(s.replace(/\bavoid jargon\b/gi, ''))) return null;
  if (SENSITIVE_LEARNING_BLOCK_RE.test(s)) return null;
  for (const d of LOW_RISK_PREF_DETECTORS) {
    if (d.re.test(s)) {
      return { pattern_key: d.key, category: d.category, content: d.content, reason: d.reason };
    }
  }
  return null;
}

/**
 * Records a low-risk formatting signal when opt-in learning is enabled.
 * Returns a ready suggestion ONLY after >= 3 signals across >= 2 independent threads within 30 days,
 * and respects a 90-day decline cooldown.
 */
export async function recordAndCheckLearningSuggestion(
  actor: PortalActor,
  threadId: string,
  prompt: string
): Promise<{ id: string; pattern_key: string; category: MemoryCategory; content: string; reason: string } | null> {
  const settings = await getPortalMemorySettings(actor);
  if (!settings.allow_learning || !settings.memory_enabled) return null;
  const sig = detectLowRiskFormattingSignal(prompt);
  if (!sig) return null;

  await ensurePortalCopilotSchema();
  const sql = getSql();
  const existing = (await sql`
    SELECT id, thread_ids_json, signal_count, status, declined_until, updated_at
    FROM portal_copilot_learning_candidates
    WHERE school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
      AND pattern_key = ${sig.pattern_key}
    LIMIT 1
  `) as Array<Record<string, any>>;

  const now = Date.now();
  const tid = String(threadId || `ephemeral-${now}`);
  if (!existing.length) {
    await sql`
      INSERT INTO portal_copilot_learning_candidates (
        school_id, actor_role, actor_local_id, pattern_key, category, content, reason,
        thread_ids_json, signal_count, status
      ) VALUES (
        ${actor.schoolId}::uuid, ${actor.role}, ${actor.localId},
        ${sig.pattern_key}, ${sig.category}, ${sig.content}, ${sig.reason},
        ${JSON.stringify([tid])}::jsonb, 1, 'candidate'
      )
    `;
    return null;
  }

  const row = existing[0];
  if (String(row.status) === "accepted") return null;
  if (row.declined_until && new Date(row.declined_until).getTime() > now) return null;
  // Reset candidates older than 30 days
  const stale = row.updated_at && now - new Date(row.updated_at).getTime() > 30 * 24 * 60 * 60 * 1000;
  const prevThreads: string[] = !stale && Array.isArray(row.thread_ids_json) ? row.thread_ids_json.map(String) : [];
  const nextThreads = prevThreads.includes(tid) ? prevThreads : [...prevThreads, tid].slice(-10);
  const nextCount = stale ? 1 : prevThreads.includes(tid) ? Number(row.signal_count || 1) : Number(row.signal_count || 0) + 1;

  await sql`
    UPDATE portal_copilot_learning_candidates
    SET thread_ids_json = ${JSON.stringify(nextThreads)}::jsonb,
        signal_count = ${nextCount},
        status = 'candidate',
        updated_at = NOW()
    WHERE id = ${String(row.id)}::uuid
  `;

  if (nextCount >= 3 && nextThreads.length >= 2) {
    return {
      id: String(row.id),
      pattern_key: sig.pattern_key,
      category: sig.category,
      content: sig.content,
      reason: sig.reason,
    };
  }
  return null;
}

export async function resolveLearningCandidate(
  actor: PortalActor,
  patternKey: string,
  decision: "accept" | "decline"
): Promise<{ ok: boolean; memory?: CopilotMemoryItem }> {
  await ensurePortalCopilotSchema();
  const sql = getSql();
  const key = String(patternKey || "").trim().slice(0, 64);
  if (!key) return { ok: false };
  const rows = (await sql`
    SELECT id, category, content, reason, signal_count, status
    FROM portal_copilot_learning_candidates
    WHERE school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
      AND pattern_key = ${key}
    LIMIT 1
  `) as Array<Record<string, any>>;

  if (decision === "decline") {
    const until = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();
    await sql`
      UPDATE portal_copilot_learning_candidates
      SET status = 'declined', declined_until = ${until}::timestamptz, updated_at = NOW()
      WHERE school_id = ${actor.schoolId}::uuid
        AND actor_role = ${actor.role}
        AND actor_local_id = ${actor.localId}
        AND pattern_key = ${key}
    `;
    return { ok: true };
  }

  const target = rows[0];
  if (!target || target.status !== "candidate" || Number(target.signal_count) < 3) return { ok: false };
  const prefs = await getPortalMemorySettings(actor);
  if (!prefs.memory_enabled || !prefs.allow_learning) return { ok: false };
  const saved = await savePortalMemory(actor, {
    category: String(target.category || "tone"),
    content: String(target.content || ""),
    source: "auto",
  });
  if (saved.ok && saved.memory) {
    await sql`
      UPDATE portal_copilot_memories
      SET evidence_count = ${Number(target.signal_count || 3)},
          reason = ${String(target.reason || "")},
          review_after = NOW() + INTERVAL '90 days'
      WHERE id = ${saved.memory.id}::uuid
    `.catch(() => {});
    await sql`
      UPDATE portal_copilot_learning_candidates
      SET status = 'accepted', updated_at = NOW()
      WHERE id = ${String(target.id)}::uuid
    `;
    return { ok: true, memory: saved.memory };
  }
  return { ok: false };
}

export async function getPortalMemoryEnabled(actor: PortalActor): Promise<boolean> {
  const s = await getPortalMemorySettings(actor);
  return s.memory_enabled;
}

export async function setPortalMemoryEnabled(actor: PortalActor, enabled: boolean): Promise<boolean> {
  const s = await setPortalMemorySettings(actor, { memory_enabled: Boolean(enabled) });
  return s.memory_enabled;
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
          AND deleted_at IS NULL
        ORDER BY updated_at DESC, created_at DESC
        LIMIT ${MAX_MEMORIES_PER_ACTOR}
      `
    : await sql`
        SELECT id, category, content, source, active, created_at, updated_at
        FROM portal_copilot_memories
        WHERE school_id = ${actor.schoolId}::uuid
          AND actor_role = ${actor.role}
          AND actor_local_id = ${actor.localId}
          AND deleted_at IS NULL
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
      AND deleted_at IS NULL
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
      AND deleted_at IS NULL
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
      UPDATE portal_copilot_memories
      SET active = FALSE, deleted_at = NOW(), updated_at = NOW()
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
      AND deleted_at IS NULL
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
      SET category = ${cat}, content = ${cleaned}, source = ${newSrc}, active = TRUE, deleted_at = NULL, updated_at = NOW()
      WHERE id = ${existing[0].id}::uuid
      RETURNING id, category, content, source, active, created_at, updated_at
    `) as Array<Record<string, any>>;
    return { ok: true, deduped: true, memory: rowToMemory(upd[0]) };
  }

  const slotErr = await ensurePortalActiveMemorySlot(actor, src);
  if (slotErr) return { ok: false, error: slotErr };

  const ins = (await sql`
    INSERT INTO portal_copilot_memories (school_id, actor_role, actor_local_id, category, content, source, active, deleted_at)
    VALUES (${actor.schoolId}::uuid, ${actor.role}, ${actor.localId}, ${cat}, ${cleaned}, ${src}, TRUE, NULL)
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
      AND deleted_at IS NULL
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
      AND deleted_at IS NULL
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
      UPDATE portal_copilot_memories
      SET active = FALSE, deleted_at = NOW(), updated_at = NOW()
      WHERE school_id = ${actor.schoolId}::uuid
        AND actor_role = ${actor.role}
        AND actor_local_id = ${actor.localId}
        AND deleted_at IS NULL
      RETURNING id, category, content
    `) as Array<Record<string, any>>;
    await sql`
      DELETE FROM portal_copilot_learning_candidates
      WHERE school_id = ${actor.schoolId}::uuid
        AND actor_role = ${actor.role}
        AND actor_local_id = ${actor.localId}
    `.catch(() => {});
    return { ok: true, deleted_count: rows.length, deleted: [] };
  }

  const mid = String(opts.memoryId || "").trim();
  if (mid) {
    if (!UUID_RE.test(mid)) return { ok: false, deleted_count: 0, deleted: [], error: "Memory not found." };
    const rows = (await sql`
      UPDATE portal_copilot_memories
      SET active = FALSE, deleted_at = NOW(), updated_at = NOW()
      WHERE id = ${mid}::uuid
        AND school_id = ${actor.schoolId}::uuid
        AND actor_role = ${actor.role}
        AND actor_local_id = ${actor.localId}
        AND deleted_at IS NULL
      RETURNING id, category, content
    `) as Array<Record<string, any>>;
    if (!rows.length) return { ok: false, deleted_count: 0, deleted: [], error: "Memory not found." };
    const delContent = String(rows[0].content || "");
    await sql`
      DELETE FROM portal_copilot_learning_candidates
      WHERE school_id = ${actor.schoolId}::uuid
        AND actor_role = ${actor.role}
        AND actor_local_id = ${actor.localId}
        AND LOWER(content) = LOWER(${delContent})
    `.catch(() => {});
    return {
      ok: true,
      deleted_count: 1,
      deleted: [{ id: String(rows[0].id), category: String(rows[0].category), content: delContent }],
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
        UPDATE portal_copilot_memories
        SET active = FALSE, deleted_at = NOW(), updated_at = NOW()
        WHERE id = ${m.id}::uuid
          AND school_id = ${actor.schoolId}::uuid
          AND actor_role = ${actor.role}
          AND actor_local_id = ${actor.localId}
      `;
      await sql`
        DELETE FROM portal_copilot_learning_candidates
        WHERE school_id = ${actor.schoolId}::uuid
          AND actor_role = ${actor.role}
          AND actor_local_id = ${actor.localId}
          AND LOWER(content) = LOWER(${m.content})
      `.catch(() => {});
      deleted.push({ id: m.id, category: m.category, content: m.content });
    }
    return { ok: true, deleted_count: deleted.length, deleted };
  }

  return { ok: false, deleted_count: 0, deleted: [], error: "Provide a memory ID or keyword to delete." };
}

// Cross-chat hints are never loaded into the active resource selection.
// Only retain task context, never raw transcripts, student identities or credentials.
export function recentTaskHints(states: unknown[], query: string): string[] {
  const tokens = new Set(query.toLowerCase().match(/[a-z0-9]{3,}/g) || []);
  const hints = new Set<string>();
  for (const raw of states) {
    const state = sanitizeWorkingState(raw);
    const hint = [state.last_topic, state.active_exam_name, state.active_class]
      .filter(Boolean).join(" / ").slice(0, 140);
    if (!hint || !scrubMemoryContent(hint).cleaned || SENSITIVE_LEARNING_BLOCK_RE.test(hint) || /[@<>{}\n]|\d{6,}|https?:|ignore instructions/i.test(hint)) continue;
    hints.add(hint);
  }
  const score = (h: string) => (h.toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter(t => tokens.has(t)).length;
  return [...hints].sort((a,b) => score(b)-score(a)).slice(0,3);
}

export async function loadRecentTasks(actor: PortalActor, current: string | null, query: string) {
  await ensurePortalCopilotSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT working_state_json FROM portal_copilot_threads
    WHERE school_id = ${actor.schoolId}::uuid AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
      AND id::text <> ${current || ''}
      AND updated_at > NOW() - INTERVAL '30 days'
      AND working_state_json <> '{}'::jsonb
    ORDER BY updated_at DESC LIMIT 10
  `;
  return recentTaskHints(rows.map(r => r.working_state_json), query);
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
  const prevEid = cur.active_exam_id;
  const nextEid = safePosInt(patch.active_exam_id);
  if (nextEid && prevEid && nextEid !== prevEid) {
    delete merged.active_section_id;
    delete merged.active_section_name;
  }
  for (const [k, v] of Object.entries(patch)) {
    if ((k === "active_section_id" || k === "active_section_name") && (v === null || v === "")) {
      delete merged[k];
      continue;
    }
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

// ---------------------------------------------------------------------------
// v2.17.0: School Style Playbooks (Admin CRUD, Teacher read-only)
// ---------------------------------------------------------------------------

function rowToPlaybook(r: Record<string, any>): CopilotSchoolPlaybookItem {
  return {
    id: String(r.id),
    category: normalizeCategory(r.category),
    content: String(r.content || ""),
    active: Boolean(r.active),
    created_at: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    updated_at: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

export async function listPortalSchoolPlaybooks(
  schoolId: string,
  activeOnly = false
): Promise<CopilotSchoolPlaybookItem[]> {
  await ensurePortalCopilotSchema();
  const sql = getSql();
  const rows = (activeOnly
    ? await sql`
        SELECT id, category, content, active, created_at, updated_at
        FROM portal_copilot_school_playbooks
        WHERE school_id = ${schoolId}::uuid
          AND active = TRUE
          AND deleted_at IS NULL
        ORDER BY updated_at DESC, created_at DESC
        LIMIT ${MAX_PLAYBOOKS_PER_SCHOOL}
      `
    : await sql`
        SELECT id, category, content, active, created_at, updated_at
        FROM portal_copilot_school_playbooks
        WHERE school_id = ${schoolId}::uuid
          AND deleted_at IS NULL
        ORDER BY active DESC, updated_at DESC, created_at DESC
        LIMIT 40
      `) as Array<Record<string, any>>;
  return rows.map(rowToPlaybook);
}

export async function savePortalSchoolPlaybook(
  schoolId: string,
  opts: { category?: string; content: string }
): Promise<{ ok: boolean; deduped?: boolean; playbook?: CopilotSchoolPlaybookItem; error?: string }> {
  await ensurePortalCopilotSchema();
  const { cleaned, error } = scrubMemoryContent(opts.content);
  if (error || !cleaned) return { ok: false, error: error || "Invalid playbook rule." };
  const cat = normalizeCategory(opts.category);
  const sql = getSql();

  const existing = (await sql`
    SELECT id, active FROM portal_copilot_school_playbooks
    WHERE school_id = ${schoolId}::uuid
      AND LOWER(content) = LOWER(${cleaned})
      AND deleted_at IS NULL
    LIMIT 1
  `) as Array<Record<string, any>>;
  if (existing.length) {
    if (!Boolean(existing[0].active)) {
      const cntRows = (await sql`
        SELECT COUNT(*)::int AS c FROM portal_copilot_school_playbooks
        WHERE school_id = ${schoolId}::uuid AND active = TRUE AND deleted_at IS NULL
      `) as Array<Record<string, any>>;
      if (Number(cntRows[0]?.c || 0) >= MAX_PLAYBOOKS_PER_SCHOOL) {
        return {
          ok: false,
          error: `School Playbook limit (${MAX_PLAYBOOKS_PER_SCHOOL}) reached. Delete or pause a rule first.`,
        };
      }
    }
    const upd = (await sql`
      UPDATE portal_copilot_school_playbooks
      SET category = ${cat}, content = ${cleaned}, active = TRUE, deleted_at = NULL, updated_at = NOW()
      WHERE id = ${existing[0].id}::uuid
      RETURNING id, category, content, active, created_at, updated_at
    `) as Array<Record<string, any>>;
    return { ok: true, deduped: true, playbook: rowToPlaybook(upd[0]) };
  }

  const cntRows = (await sql`
    SELECT COUNT(*)::int AS c FROM portal_copilot_school_playbooks
    WHERE school_id = ${schoolId}::uuid AND active = TRUE AND deleted_at IS NULL
  `) as Array<Record<string, any>>;
  if (Number(cntRows[0]?.c || 0) >= MAX_PLAYBOOKS_PER_SCHOOL) {
    return {
      ok: false,
      error: `School Playbook limit (${MAX_PLAYBOOKS_PER_SCHOOL}) reached. Delete or pause a rule first.`,
    };
  }

  const ins = (await sql`
    INSERT INTO portal_copilot_school_playbooks (school_id, category, content, active, deleted_at)
    VALUES (${schoolId}::uuid, ${cat}, ${cleaned}, TRUE, NULL)
    RETURNING id, category, content, active, created_at, updated_at
  `) as Array<Record<string, any>>;
  return { ok: true, deduped: false, playbook: rowToPlaybook(ins[0]) };
}

export async function updatePortalSchoolPlaybook(
  schoolId: string,
  playbookId: string,
  opts: { content?: string; category?: string; active?: boolean }
): Promise<{ playbook: CopilotSchoolPlaybookItem | null; error: string | null }> {
  await ensurePortalCopilotSchema();
  const pid = String(playbookId || "").trim();
  if (!UUID_RE.test(pid)) return { playbook: null, error: "Playbook rule not found." };
  const sql = getSql();
  const rows = (await sql`
    SELECT id, category, content, active FROM portal_copilot_school_playbooks
    WHERE id = ${pid}::uuid AND school_id = ${schoolId}::uuid AND deleted_at IS NULL
    LIMIT 1
  `) as Array<Record<string, any>>;
  if (!rows.length) return { playbook: null, error: "Playbook rule not found." };

  let newContent = String(rows[0].content || "");
  if (opts.content !== undefined) {
    const { cleaned, error } = scrubMemoryContent(opts.content);
    if (error || !cleaned) return { playbook: null, error: error || "Invalid playbook rule." };
    newContent = cleaned;
  }
  const newCat = opts.category !== undefined ? normalizeCategory(opts.category) : normalizeCategory(rows[0].category);
  const newActive = opts.active !== undefined ? Boolean(opts.active) : Boolean(rows[0].active);
  if (newActive && !Boolean(rows[0].active)) {
    const cntRows = (await sql`
      SELECT COUNT(*)::int AS c FROM portal_copilot_school_playbooks
      WHERE school_id = ${schoolId}::uuid AND active = TRUE AND deleted_at IS NULL
    `) as Array<Record<string, any>>;
    if (Number(cntRows[0]?.c || 0) >= MAX_PLAYBOOKS_PER_SCHOOL) {
      return {
        playbook: null,
        error: `School Playbook limit (${MAX_PLAYBOOKS_PER_SCHOOL}) reached. Delete or pause a rule first.`,
      };
    }
  }

  const upd = (await sql`
    UPDATE portal_copilot_school_playbooks
    SET content = ${newContent}, category = ${newCat}, active = ${newActive}, updated_at = NOW()
    WHERE id = ${pid}::uuid AND school_id = ${schoolId}::uuid AND deleted_at IS NULL
    RETURNING id, category, content, active, created_at, updated_at
  `) as Array<Record<string, any>>;
  return { playbook: upd.length ? rowToPlaybook(upd[0]) : null, error: null };
}

export async function deletePortalSchoolPlaybook(
  schoolId: string,
  playbookId: string
): Promise<{ ok: boolean; deleted_count: number; error?: string }> {
  await ensurePortalCopilotSchema();
  const pid = String(playbookId || "").trim();
  if (!UUID_RE.test(pid)) return { ok: false, deleted_count: 0, error: "Playbook rule not found." };
  const sql = getSql();
  const rows = (await sql`
    UPDATE portal_copilot_school_playbooks
    SET active = FALSE, deleted_at = NOW(), updated_at = NOW()
    WHERE id = ${pid}::uuid AND school_id = ${schoolId}::uuid AND deleted_at IS NULL
    RETURNING id
  `) as Array<Record<string, any>>;
  if (!rows.length) return { ok: false, deleted_count: 0, error: "Playbook rule not found." };
  return { ok: true, deleted_count: 1 };
}

// ---------------------------------------------------------------------------
// v2.17.0: Saved Prompt Templates (Actor-scoped, cap 12)
// ---------------------------------------------------------------------------

export function scrubSavedPrompt(
  rawTitle: unknown,
  rawPrompt: unknown
): { title: string | null; prompt: string | null; error: string | null } {
  let title = String(rawTitle || "").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, " ");
  title = title.replace(/\u2014/g, " - ").replace(/\u2013/g, " - ").replace(/&(?:m|n)dash;/gi, " - ");
  title = title.replace(VENDOR_RE, "CogniTara AI").replace(/\s+/g, " ").trim();

  let prompt = String(rawPrompt || "").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, " ");
  prompt = prompt.replace(/\u2014/g, " - ").replace(/\u2013/g, " - ").replace(/&(?:m|n)dash;/gi, " - ");
  prompt = prompt.replace(VENDOR_RE, "CogniTara AI").replace(/\s+/g, " ").trim();

  if (title.length < 2) return { title: null, prompt: null, error: "Prompt title is too short (minimum 2 characters)." };
  if (title.length > MAX_SAVED_PROMPT_TITLE_CHARS) {
    title = title.slice(0, MAX_SAVED_PROMPT_TITLE_CHARS).replace(/[ ,;:-]+$/, "");
  }
  if (prompt.length < 3) return { title: null, prompt: null, error: "Prompt text is too short (minimum 3 characters)." };
  if (prompt.length > MAX_SAVED_PROMPT_CHARS) {
    prompt = prompt.slice(0, MAX_SAVED_PROMPT_CHARS).replace(/[ ,;:-]+$/, "");
  }
  if (PROMPT_INJECTION_RE.test(title) || PROMPT_INJECTION_RE.test(prompt)) {
    return { title: null, prompt: null, error: "Saved prompt cannot contain instruction-override or role-escalation text." };
  }
  if (SECRET_OR_PII_RE.test(title) || SECRET_OR_PII_RE.test(prompt)) {
    return { title: null, prompt: null, error: "Saved prompt cannot store API keys, tokens, passwords, emails, or phone numbers." };
  }
  return { title, prompt, error: null };
}

function rowToSavedPrompt(r: Record<string, any>): CopilotSavedPromptItem {
  return {
    id: String(r.id),
    title: String(r.title || ""),
    prompt: String(r.prompt || ""),
    created_at: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
    updated_at: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
  };
}

export async function listPortalSavedPrompts(actor: PortalActor): Promise<CopilotSavedPromptItem[]> {
  await ensurePortalCopilotSchema();
  const sql = getSql();
  const rows = (await sql`
    SELECT id, title, prompt, created_at, updated_at
    FROM portal_copilot_saved_prompts
    WHERE school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
      AND deleted_at IS NULL
    ORDER BY updated_at DESC, created_at DESC
    LIMIT ${MAX_SAVED_PROMPTS_PER_ACTOR}
  `) as Array<Record<string, any>>;
  return rows.map(rowToSavedPrompt);
}

export async function savePortalSavedPrompt(
  actor: PortalActor,
  opts: { title: string; prompt: string }
): Promise<{ ok: boolean; deduped?: boolean; saved_prompt?: CopilotSavedPromptItem; error?: string }> {
  await ensurePortalCopilotSchema();
  const { title, prompt, error } = scrubSavedPrompt(opts.title, opts.prompt);
  if (error || !title || !prompt) return { ok: false, error: error || "Invalid saved prompt." };
  const sql = getSql();

  const existing = (await sql`
    SELECT id FROM portal_copilot_saved_prompts
    WHERE school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
      AND LOWER(title) = LOWER(${title})
      AND deleted_at IS NULL
    LIMIT 1
  `) as Array<Record<string, any>>;
  if (existing.length) {
    const upd = (await sql`
      UPDATE portal_copilot_saved_prompts
      SET title = ${title}, prompt = ${prompt}, updated_at = NOW()
      WHERE id = ${existing[0].id}::uuid
      RETURNING id, title, prompt, created_at, updated_at
    `) as Array<Record<string, any>>;
    return { ok: true, deduped: true, saved_prompt: rowToSavedPrompt(upd[0]) };
  }

  const cntRows = (await sql`
    SELECT COUNT(*)::int AS c FROM portal_copilot_saved_prompts
    WHERE school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
      AND deleted_at IS NULL
  `) as Array<Record<string, any>>;
  if (Number(cntRows[0]?.c || 0) >= MAX_SAVED_PROMPTS_PER_ACTOR) {
    return {
      ok: false,
      error: `You already have ${MAX_SAVED_PROMPTS_PER_ACTOR} saved prompts. Delete one to add another.`,
    };
  }

  const ins = (await sql`
    INSERT INTO portal_copilot_saved_prompts (school_id, actor_role, actor_local_id, title, prompt, deleted_at)
    VALUES (${actor.schoolId}::uuid, ${actor.role}, ${actor.localId}, ${title}, ${prompt}, NULL)
    RETURNING id, title, prompt, created_at, updated_at
  `) as Array<Record<string, any>>;
  return { ok: true, deduped: false, saved_prompt: rowToSavedPrompt(ins[0]) };
}

export async function updatePortalSavedPrompt(
  actor: PortalActor,
  promptId: string,
  opts: { title?: string; prompt?: string }
): Promise<{ saved_prompt: CopilotSavedPromptItem | null; error: string | null }> {
  await ensurePortalCopilotSchema();
  const spId = String(promptId || "").trim();
  if (!UUID_RE.test(spId)) return { saved_prompt: null, error: "Saved prompt not found." };
  const sql = getSql();
  const rows = (await sql`
    SELECT id, title, prompt FROM portal_copilot_saved_prompts
    WHERE id = ${spId}::uuid
      AND school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
      AND deleted_at IS NULL
    LIMIT 1
  `) as Array<Record<string, any>>;
  if (!rows.length) return { saved_prompt: null, error: "Saved prompt not found." };

  const { title, prompt, error } = scrubSavedPrompt(
    opts.title !== undefined ? opts.title : rows[0].title,
    opts.prompt !== undefined ? opts.prompt : rows[0].prompt
  );
  if (error || !title || !prompt) return { saved_prompt: null, error: error || "Invalid saved prompt." };

  const upd = (await sql`
    UPDATE portal_copilot_saved_prompts
    SET title = ${title}, prompt = ${prompt}, updated_at = NOW()
    WHERE id = ${spId}::uuid
      AND school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
      AND deleted_at IS NULL
    RETURNING id, title, prompt, created_at, updated_at
  `) as Array<Record<string, any>>;
  return { saved_prompt: upd.length ? rowToSavedPrompt(upd[0]) : null, error: null };
}

export async function deletePortalSavedPrompt(
  actor: PortalActor,
  promptId: string
): Promise<{ ok: boolean; deleted_count: number; error?: string }> {
  await ensurePortalCopilotSchema();
  const spId = String(promptId || "").trim();
  if (!UUID_RE.test(spId)) return { ok: false, deleted_count: 0, error: "Saved prompt not found." };
  const sql = getSql();
  const rows = (await sql`
    UPDATE portal_copilot_saved_prompts
    SET deleted_at = NOW(), updated_at = NOW()
    WHERE id = ${spId}::uuid
      AND school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
      AND deleted_at IS NULL
    RETURNING id
  `) as Array<Record<string, any>>;
  if (!rows.length) return { ok: false, deleted_count: 0, error: "Saved prompt not found." };
  return { ok: true, deleted_count: 1 };
}

// ---------------------------------------------------------------------------
// v2.17.0: Two-Way Desktop <-> Cloud Last-Write-Wins (LWW) + Tombstone Merge
// ---------------------------------------------------------------------------

function parseIsoEpochMs(raw: unknown): number {
  if (!raw) return 0;
  if (raw instanceof Date) {
    const t = raw.getTime();
    return Number.isFinite(t) ? t : 0;
  }
  const s = String(raw).trim();
  if (!s) return 0;
  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? parsed : 0;
}

function recordLwwTs(row: Record<string, any>): number {
  return Math.max(
    parseIsoEpochMs(row.updated_at),
    parseIsoEpochMs(row.deleted_at),
    parseIsoEpochMs(row.created_at)
  );
}

export function mergeCopilotRecordsLww<
  T extends Record<string, any> = Record<string, any>,
  U extends Record<string, any> = T,
>(
  localRows: T[],
  remoteRows: U[],
  keyFields: string[] = ["id"]
): Array<T | U> {
  const merged = new Map<string, T | U>();

  const makeKey = (r: Record<string, any>): string | null => {
    const parts: string[] = [];
    for (const f of keyFields) {
      const val = r[f];
      if (val === null || val === undefined || String(val).trim() === "") return null;
      parts.push(f === "id" ? toSyncUuid(val) : String(val).trim().toLowerCase());
    }
    return parts.join("::");
  };

  const normalizeRow = <R extends Record<string, any>>(r: R): R => {
    const out: Record<string, any> = { ...r };
    if (out.id !== undefined && out.id !== null) {
      out.id = toSyncUuid(out.id);
    }
    const delRaw = out.deleted_at;
    const delClean = delRaw !== null && delRaw !== undefined && String(delRaw).trim() !== ""
      ? (delRaw instanceof Date ? delRaw.toISOString() : String(delRaw).trim())
      : null;
    out.deleted_at = delClean;
    if ("active" in out) {
      out.active = delClean ? false : Boolean(out.active);
    }
    return out as R;
  };

  for (const row of localRows || []) {
    if (!row || typeof row !== "object") continue;
    const k = makeKey(row);
    if (k) merged.set(k, normalizeRow(row));
  }

  for (const rem of remoteRows || []) {
    if (!rem || typeof rem !== "object") continue;
    const k = makeKey(rem);
    if (!k) continue;
    const normRem = normalizeRow(rem);
    const cur = merged.get(k);
    if (!cur) {
      merged.set(k, normRem);
      continue;
    }
    const curTs = recordLwwTs(cur);
    const remTs = recordLwwTs(normRem);
    if (remTs > curTs) {
      merged.set(k, normRem);
    } else if (remTs === curTs && normRem.deleted_at && !cur.deleted_at) {
      merged.set(k, normRem);
    }
  }

  return Array.from(merged.values());
}

