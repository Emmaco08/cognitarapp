import { getSql } from "./db";

let _portalV210Ready: Promise<void> | null = null;

/**
 * Idempotently ensures the v2.10.0 online portal columns exist in Neon Postgres.
 * Runs at most once per warm serverless runtime so subsequent API calls pay zero overhead.
 */
export async function ensurePortalAuthoringSchema(): Promise<void> {
  if (!_portalV210Ready) {
    _portalV210Ready = (async () => {
      const sql = getSql();
      await sql`ALTER TABLE portal_questions ADD COLUMN IF NOT EXISTS image_data TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE portal_exam_groups ADD COLUMN IF NOT EXISTS group_image_data TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE portal_teachers ADD COLUMN IF NOT EXISTS specialisations_by_class_json JSONB NOT NULL DEFAULT '{}'::jsonb`;
      await sql`ALTER TABLE portal_exam_sections ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`;
      await sql`ALTER TABLE portal_exam_groups ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`;
    })().catch((err) => {
      _portalV210Ready = null;
      throw err;
    });
  }
  return _portalV210Ready;
}

let _portalCopilotV213Ready: Promise<void> | null = null;

/**
 * Idempotently ensures the v2.13.0 Online Portal Copilot chat history tables exist in Neon Postgres.
 */
export async function ensurePortalCopilotSchema(): Promise<void> {
  if (!_portalCopilotV213Ready) {
    _portalCopilotV213Ready = (async () => {
      const sql = getSql();
      await sql`
        CREATE TABLE IF NOT EXISTS portal_copilot_threads (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          school_id UUID NOT NULL,
          actor_role TEXT NOT NULL,
          actor_local_id INTEGER NOT NULL,
          title TEXT NOT NULL,
          pinned BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS portal_copilot_messages (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          thread_id UUID NOT NULL REFERENCES portal_copilot_threads(id) ON DELETE CASCADE,
          school_id UUID NOT NULL,
          turn_index INTEGER NOT NULL,
          prompt TEXT NOT NULL,
          reply_markdown TEXT NOT NULL,
          closing_question TEXT NOT NULL DEFAULT '',
          attachments_json JSONB NOT NULL DEFAULT '[]'::jsonb,
          tool_trace_json JSONB NOT NULL DEFAULT '[]'::jsonb,
          actions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
          patch_json JSONB,
          followups_json JSONB NOT NULL DEFAULT '[]'::jsonb,
          feedback TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_portal_copilot_threads_owner
        ON portal_copilot_threads (school_id, actor_role, actor_local_id, pinned DESC, updated_at DESC)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_portal_copilot_messages_thread
        ON portal_copilot_messages (thread_id, turn_index ASC)
      `;
      await sql`ALTER TABLE portal_copilot_threads ADD COLUMN IF NOT EXISTS title_locked BOOLEAN NOT NULL DEFAULT FALSE`;
      await sql`ALTER TABLE portal_copilot_threads ADD COLUMN IF NOT EXISTS working_state_json JSONB NOT NULL DEFAULT '{}'::jsonb`;
      await sql`ALTER TABLE portal_copilot_messages ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1`;
      await sql`ALTER TABLE portal_copilot_messages ADD COLUMN IF NOT EXISTS followup_mode TEXT NOT NULL DEFAULT 'cards'`;
      await sql`ALTER TABLE portal_copilot_messages ADD COLUMN IF NOT EXISTS feedback_reasons_json JSONB NOT NULL DEFAULT '[]'::jsonb`;
      await sql`ALTER TABLE portal_copilot_messages ADD COLUMN IF NOT EXISTS feedback_comment TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE portal_copilot_messages ADD COLUMN IF NOT EXISTS input_card_json JSONB`;
      await sql`ALTER TABLE portal_copilot_messages ADD COLUMN IF NOT EXISTS plan_card_json JSONB`;
      await sql`ALTER TABLE portal_copilot_messages ADD COLUMN IF NOT EXISTS visual_blocks_json JSONB NOT NULL DEFAULT '[]'::jsonb`;
      await sql`ALTER TABLE portal_copilot_messages ADD COLUMN IF NOT EXISTS printable_card_json JSONB`;
      await sql`ALTER TABLE portal_copilot_messages ADD COLUMN IF NOT EXISTS memory_events_json JSONB NOT NULL DEFAULT '[]'::jsonb`;
      await sql`ALTER TABLE portal_copilot_messages ADD COLUMN IF NOT EXISTS post_followups_json JSONB NOT NULL DEFAULT '[]'::jsonb`;
      await sql`
        CREATE TABLE IF NOT EXISTS portal_copilot_memories (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          school_id UUID NOT NULL,
          actor_role TEXT NOT NULL,
          actor_local_id INTEGER NOT NULL,
          category TEXT NOT NULL DEFAULT 'general',
          content TEXT NOT NULL,
          source TEXT NOT NULL DEFAULT 'auto',
          active BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          deleted_at TIMESTAMPTZ DEFAULT NULL
        )
      `;
      await sql`ALTER TABLE portal_copilot_memories ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL`;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_portal_copilot_memories_actor
        ON portal_copilot_memories (school_id, actor_role, actor_local_id, active, updated_at DESC)
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS portal_copilot_actor_prefs (
          school_id UUID NOT NULL,
          actor_role TEXT NOT NULL,
          actor_local_id INTEGER NOT NULL,
          memory_enabled BOOLEAN NOT NULL DEFAULT TRUE,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (school_id, actor_role, actor_local_id)
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS portal_copilot_school_playbooks (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          school_id UUID NOT NULL,
          category TEXT NOT NULL DEFAULT 'general',
          content TEXT NOT NULL,
          active BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          deleted_at TIMESTAMPTZ DEFAULT NULL
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_portal_copilot_playbooks_school
        ON portal_copilot_school_playbooks (school_id, active, updated_at DESC)
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS portal_copilot_saved_prompts (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          school_id UUID NOT NULL,
          actor_role TEXT NOT NULL,
          actor_local_id INTEGER NOT NULL,
          title TEXT NOT NULL,
          prompt TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          deleted_at TIMESTAMPTZ DEFAULT NULL
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_portal_copilot_saved_prompts_actor
        ON portal_copilot_saved_prompts (school_id, actor_role, actor_local_id, updated_at DESC)
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS portal_copilot_undo_snapshots (
          id TEXT PRIMARY KEY,
          school_id UUID NOT NULL,
          actor_role TEXT NOT NULL,
          actor_local_id INTEGER NOT NULL,
          action_type TEXT NOT NULL,
          payload_json JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          expires_at TIMESTAMPTZ NOT NULL
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_portal_copilot_undo_expires
        ON portal_copilot_undo_snapshots (expires_at)
      `;
    })().catch((err) => {
      _portalCopilotV213Ready = null;
      throw err;
    });
  }
  return _portalCopilotV213Ready;
}

/**
 * Normalizes calculator mode values between offline Flask (`none`/`simple`/`advanced`)
 * and online portal (`none`/`basic`/`scientific`) while preserving exact offline names.
 */
export function normalizeCalculatorType(raw: unknown): "none" | "simple" | "advanced" {
  const v = String(raw || "none").trim().toLowerCase();
  if (v === "simple" || v === "basic") return "simple";
  if (v === "advanced" || v === "scientific") return "advanced";
  return "none";
}

/**
 * Sanitizes an uploaded data-URI image for question diagrams or reading passage graphics.
 * Caps payload size to keep Neon rows fast and offline-syncable.
 */
export function sanitizePortalImageData(raw: unknown, maxBytes = 480_000): string {
  const str = String(raw || "").trim();
  if (!str) return "";
  if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(str)) {
    return "";
  }
  if (str.length > maxBytes) {
    return "";
  }
  return str;
}

/**
 * Normalizes answer index/letter/value ("1".."4", "A".."D", or exact option text)
 * into the canonical option text string, matching offline Flask grading 1-to-1.
 */
export function resolveCanonicalAnswer(
  rawAnswer: unknown,
  o1: string,
  o2: string,
  o3: string,
  o4: string
): string {
  const trimmed = String(rawAnswer || "").trim();
  const up = trimmed.toUpperCase().replace(/^OPTION\s+/, "").replace(/^OPT\s+/, "");
  if ((up === "1" || up === "A") && o1) return o1;
  if ((up === "2" || up === "B") && o2) return o2;
  if ((up === "3" || up === "C") && o3) return o3;
  if ((up === "4" || up === "D") && o4) return o4;
  return trimmed || o1;
}

/**
 * Builds the class -> specialisations dropdown map matching offline `teacher_create_exam`
 * and `teacher_exam_settings` behavior.
 */
export function buildSpecialisationsByClass(params: {
  classes: string[];
  teacherSpecByClass?: Record<string, unknown> | null;
  teacherSpecs?: unknown[];
  studentSpecsByClass?: Array<{ student_class?: string; specialisation?: string }>;
}): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const rawMap =
    params.teacherSpecByClass && typeof params.teacherSpecByClass === "object"
      ? params.teacherSpecByClass
      : {};
  const fallbackSpecs = Array.isArray(params.teacherSpecs)
    ? params.teacherSpecs.map((s) => String(s || "").trim()).filter(Boolean)
    : [];

  const stuMap = new Map<string, Set<string>>();
  for (const row of params.studentSpecsByClass || []) {
    const cls = String(row.student_class || "").trim();
    const sp = String(row.specialisation || "").trim();
    if (!cls || !sp) continue;
    if (!stuMap.has(cls)) stuMap.set(cls, new Set());
    stuMap.get(cls)!.add(sp);
  }

  for (const cls of params.classes) {
    const key = String(cls || "").trim();
    if (!key) continue;
    const set = new Set<string>();
    const assigned = rawMap[key];
    if (Array.isArray(assigned) && assigned.length) {
      for (const s of assigned) {
        const clean = String(s || "").trim();
        if (clean) set.add(clean);
      }
    } else {
      for (const s of fallbackSpecs) set.add(s);
      const fromStudents = stuMap.get(key);
      if (fromStudents) {
        for (const s of fromStudents) set.add(s);
      }
      if (set.size === 0) set.add("General");
      else set.add("General");
    }
    out[key] = Array.from(set);
  }
  return out;
}
