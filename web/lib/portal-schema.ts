import { getSql } from "./db";
import { ensureStandardizedBankSchema } from "./standardized-bank-schema";

let _portalV210Ready: Promise<void> | null = null;

/**
 * Idempotently ensures the v2.10.0+ online portal columns exist in Neon Postgres.
 * Runs at most once per warm serverless runtime so subsequent API calls pay zero overhead.
 */
export async function ensurePortalAuthoringSchema(): Promise<void> {
  if (!_portalV210Ready) {
    _portalV210Ready = (async () => {
      const sql = getSql();
      await sql`ALTER TABLE schools ADD COLUMN IF NOT EXISTS admin_full_name TEXT DEFAULT ''`;
      await sql`ALTER TABLE schools ADD COLUMN IF NOT EXISTS admin_username TEXT DEFAULT ''`;
      await sql`ALTER TABLE portal_questions ADD COLUMN IF NOT EXISTS image_data TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE portal_exam_groups ADD COLUMN IF NOT EXISTS group_image_data TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE portal_teachers ADD COLUMN IF NOT EXISTS specialisations_by_class_json JSONB NOT NULL DEFAULT '{}'::jsonb`;
      await sql`ALTER TABLE portal_teachers ADD COLUMN IF NOT EXISTS photo TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE portal_students ADD COLUMN IF NOT EXISTS photo TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE portal_admins ADD COLUMN IF NOT EXISTS full_name TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE portal_admins ADD COLUMN IF NOT EXISTS is_superadmin BOOLEAN NOT NULL DEFAULT FALSE`;
      await sql`ALTER TABLE portal_admins ADD COLUMN IF NOT EXISTS photo TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE portal_admins ADD COLUMN IF NOT EXISTS created_online BOOLEAN NOT NULL DEFAULT FALSE`;
      await sql`ALTER TABLE portal_school_settings ADD COLUMN IF NOT EXISTS allow_student_review BOOLEAN NOT NULL DEFAULT TRUE`;
      await sql`ALTER TABLE portal_school_settings ADD COLUMN IF NOT EXISTS allow_student_self_registration BOOLEAN NOT NULL DEFAULT TRUE`;
      await sql`ALTER TABLE portal_exam_sections ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`;
      await sql`ALTER TABLE portal_exam_groups ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`;

      // Idempotently backfill portal_admins.is_superadmin = TRUE for schools with zero superadmin rows
      await sql`
        WITH picked AS (
          SELECT DISTINCT ON (pa.school_id)
            pa.school_id,
            pa.local_id
          FROM portal_admins pa
          JOIN schools s ON s.id = pa.school_id
          WHERE NOT EXISTS (
            SELECT 1 FROM portal_admins ex
            WHERE ex.school_id = pa.school_id AND ex.is_superadmin = TRUE
          )
          AND (
            (NULLIF(TRIM(COALESCE(s.admin_username, '')), '') IS NOT NULL
              AND LOWER(pa.username) = LOWER(TRIM(s.admin_username)))
            OR LOWER(pa.username) = 'superadmin'
            OR pa.created_online = FALSE
          )
          ORDER BY
            pa.school_id,
            CASE
              WHEN NULLIF(TRIM(COALESCE(s.admin_username, '')), '') IS NOT NULL
                   AND LOWER(pa.username) = LOWER(TRIM(s.admin_username)) THEN 0
              WHEN LOWER(pa.username) = 'superadmin' THEN 1
              ELSE 2
            END ASC,
            pa.local_id ASC
        )
        UPDATE portal_admins pa
        SET is_superadmin = TRUE
        FROM picked
        WHERE pa.school_id = picked.school_id
          AND pa.local_id = picked.local_id
      `;

      await ensurePortalV221Schema();
      await ensureStandardizedBankSchema();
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
      await sql`ALTER TABLE portal_copilot_actor_prefs ADD COLUMN IF NOT EXISTS allow_learning BOOLEAN NOT NULL DEFAULT FALSE`;
      await sql`ALTER TABLE portal_copilot_actor_prefs ADD COLUMN IF NOT EXISTS allow_recent_context BOOLEAN NOT NULL DEFAULT TRUE`;
      await sql`ALTER TABLE portal_copilot_memories ADD COLUMN IF NOT EXISTS evidence_count INTEGER NOT NULL DEFAULT 1`;
      await sql`ALTER TABLE portal_copilot_memories ADD COLUMN IF NOT EXISTS reason TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE portal_copilot_memories ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMPTZ DEFAULT NULL`;
      await sql`ALTER TABLE portal_copilot_memories ADD COLUMN IF NOT EXISTS review_after TIMESTAMPTZ DEFAULT NULL`;
      await sql`
        CREATE TABLE IF NOT EXISTS portal_copilot_handovers (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          school_id UUID NOT NULL,
          issuer_role TEXT NOT NULL,
          issuer_local_id INTEGER NOT NULL,
          operation_id TEXT NOT NULL DEFAULT '',
          account_kind TEXT NOT NULL,
          account_local_id INTEGER NOT NULL,
          username TEXT NOT NULL,
          full_name TEXT NOT NULL DEFAULT '',
          class_name TEXT NOT NULL DEFAULT '',
          policy TEXT NOT NULL DEFAULT 'auto',
          ciphertext_enc TEXT NOT NULL DEFAULT '',
          expires_at TIMESTAMPTZ NOT NULL,
          consumed_at TIMESTAMPTZ DEFAULT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_portal_copilot_handovers_scope
        ON portal_copilot_handovers (school_id, issuer_role, issuer_local_id, expires_at DESC)
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS portal_copilot_operations (
          operation_id TEXT PRIMARY KEY,
          school_id UUID NOT NULL,
          actor_role TEXT NOT NULL,
          actor_local_id INTEGER NOT NULL,
          action_type TEXT NOT NULL,
          idempotency_key TEXT NOT NULL,
          params_hash TEXT NOT NULL,
          status TEXT NOT NULL,
          counts_json JSONB DEFAULT NULL,
          resource_ref TEXT NOT NULL DEFAULT '',
          resource_version TEXT NOT NULL DEFAULT '',
          public_summary TEXT NOT NULL DEFAULT '',
          handover_id TEXT NOT NULL DEFAULT '',
          undo_available BOOLEAN NOT NULL DEFAULT FALSE,
          receipt_json JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS uq_portal_copilot_operations_idem
        ON portal_copilot_operations (school_id, actor_role, actor_local_id, action_type, idempotency_key)
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS portal_copilot_uploads (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          school_id UUID NOT NULL,
          actor_role TEXT NOT NULL,
          actor_local_id INTEGER NOT NULL,
          filename TEXT NOT NULL,
          mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
          kind TEXT NOT NULL DEFAULT 'document',
          size_bytes INTEGER NOT NULL DEFAULT 0,
          sha256 TEXT NOT NULL DEFAULT '',
          state TEXT NOT NULL DEFAULT 'uploading',
          extracted_text TEXT NOT NULL DEFAULT '',
          data_url_enc TEXT NOT NULL DEFAULT '',
          error_message TEXT NOT NULL DEFAULT '',
          expires_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_portal_copilot_uploads_actor
        ON portal_copilot_uploads (school_id, actor_role, actor_local_id, expires_at DESC)
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS portal_copilot_learning_candidates (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          school_id UUID NOT NULL,
          actor_role TEXT NOT NULL,
          actor_local_id INTEGER NOT NULL,
          pattern_key TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'tone',
          content TEXT NOT NULL,
          reason TEXT NOT NULL DEFAULT '',
          thread_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb,
          signal_count INTEGER NOT NULL DEFAULT 1,
          status TEXT NOT NULL DEFAULT 'candidate',
          declined_until TIMESTAMPTZ DEFAULT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS uq_portal_copilot_learning_actor_key
        ON portal_copilot_learning_candidates (school_id, actor_role, actor_local_id, pattern_key)
      `;
    })().catch((err) => {
      _portalCopilotV213Ready = null;
      throw err;
    });
  }
  return _portalCopilotV213Ready;
}

let _portalCeV219Ready: Promise<void> | null = null;

/**
 * Idempotently ensures the v2.19.0 Common Entrance (`portal_ce_*`) tables exist in Neon Postgres
 * for full Online Admin Common Entrance parity and bidirectional Desktop <-> Cloud sync.
 */
export async function ensurePortalCeSchema(): Promise<void> {
  if (!_portalCeV219Ready) {
    _portalCeV219Ready = (async () => {
      const sql = getSql();
      await sql`
        CREATE TABLE IF NOT EXISTS portal_ce_settings (
          school_id UUID PRIMARY KEY,
          portal_title TEXT NOT NULL DEFAULT 'Entrance Examination Portal',
          institution_name TEXT NOT NULL DEFAULT 'CogniTara School',
          portal_logo TEXT NOT NULL DEFAULT '',
          admission_session TEXT NOT NULL DEFAULT '2026/2027',
          admission_batch TEXT NOT NULL DEFAULT 'Batch A',
          registration_open BOOLEAN NOT NULL DEFAULT TRUE,
          direct_submit BOOLEAN NOT NULL DEFAULT FALSE,
          result_visibility TEXT NOT NULL DEFAULT 'hidden',
          default_passing_score INTEGER NOT NULL DEFAULT 50,
          pending_message TEXT NOT NULL DEFAULT 'Your score is currently under admission review.',
          approved_message TEXT NOT NULL DEFAULT 'Congratulations. Your admission has been approved.',
          rejected_message TEXT NOT NULL DEFAULT 'Thank you for applying. Your application was unsuccessful.',
          anti_cheating_profile TEXT NOT NULL DEFAULT 'medium',
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS portal_ce_exams (
          school_id UUID NOT NULL,
          local_id INTEGER NOT NULL,
          name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          target_class TEXT NOT NULL DEFAULT 'JSS 1',
          duration INTEGER NOT NULL DEFAULT 60,
          passing_score INTEGER NOT NULL DEFAULT 50,
          total_questions_to_show INTEGER NOT NULL DEFAULT 100,
          active BOOLEAN NOT NULL DEFAULT TRUE,
          calculator_type TEXT NOT NULL DEFAULT 'none',
          max_warnings INTEGER NOT NULL DEFAULT 5,
          results_released BOOLEAN NOT NULL DEFAULT FALSE,
          anti_cheating_profile TEXT NOT NULL DEFAULT 'inherit',
          created_online BOOLEAN NOT NULL DEFAULT FALSE,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (school_id, local_id)
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS portal_ce_sections (
          school_id UUID NOT NULL,
          local_id INTEGER NOT NULL,
          exam_local_id INTEGER NOT NULL,
          section_name TEXT NOT NULL,
          section_order INTEGER NOT NULL DEFAULT 1,
          questions_to_show INTEGER NOT NULL DEFAULT 0,
          randomize BOOLEAN NOT NULL DEFAULT TRUE,
          active BOOLEAN NOT NULL DEFAULT TRUE,
          created_online BOOLEAN NOT NULL DEFAULT FALSE,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (school_id, local_id)
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS portal_ce_question_groups (
          school_id UUID NOT NULL,
          local_id INTEGER NOT NULL,
          exam_local_id INTEGER NOT NULL,
          section_local_id INTEGER,
          group_name TEXT NOT NULL,
          group_type TEXT NOT NULL DEFAULT 'comprehension',
          group_content TEXT NOT NULL DEFAULT '',
          group_image_data TEXT NOT NULL DEFAULT '',
          display_order INTEGER NOT NULL DEFAULT 0,
          created_online BOOLEAN NOT NULL DEFAULT FALSE,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (school_id, local_id)
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS portal_ce_questions (
          school_id UUID NOT NULL,
          local_id INTEGER NOT NULL,
          exam_local_id INTEGER NOT NULL,
          section_local_id INTEGER,
          group_local_id INTEGER,
          question TEXT NOT NULL,
          option1 TEXT NOT NULL DEFAULT '',
          option2 TEXT NOT NULL DEFAULT '',
          option3 TEXT NOT NULL DEFAULT '',
          option4 TEXT NOT NULL DEFAULT '',
          answer TEXT NOT NULL,
          explanation TEXT NOT NULL DEFAULT '',
          image_data TEXT NOT NULL DEFAULT '',
          mandatory BOOLEAN NOT NULL DEFAULT FALSE,
          points INTEGER NOT NULL DEFAULT 1,
          display_order INTEGER NOT NULL DEFAULT 0,
          created_online BOOLEAN NOT NULL DEFAULT FALSE,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (school_id, local_id)
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS portal_ce_students (
          school_id UUID NOT NULL,
          local_id INTEGER NOT NULL,
          exam_local_id INTEGER,
          full_name TEXT NOT NULL,
          username TEXT NOT NULL,
          email TEXT NOT NULL DEFAULT '',
          password_hash TEXT NOT NULL,
          phone TEXT NOT NULL DEFAULT '',
          address TEXT NOT NULL DEFAULT '',
          photo TEXT NOT NULL DEFAULT 'default.png',
          created_online BOOLEAN NOT NULL DEFAULT FALSE,
          registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (school_id, local_id)
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS portal_ce_attempts (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          school_id UUID NOT NULL,
          local_id INTEGER,
          student_local_id INTEGER NOT NULL,
          exam_local_id INTEGER NOT NULL,
          score INTEGER NOT NULL DEFAULT 0,
          total INTEGER NOT NULL DEFAULT 0,
          percentage NUMERIC(5,2) NOT NULL DEFAULT 0,
          passed BOOLEAN NOT NULL DEFAULT FALSE,
          status TEXT NOT NULL DEFAULT 'pending',
          answers_json JSONB NOT NULL DEFAULT '{}'::jsonb,
          started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          completed_at TIMESTAMPTZ,
          reviewed_at TIMESTAMPTZ,
          reviewed_by TEXT NOT NULL DEFAULT '',
          admin_notes TEXT NOT NULL DEFAULT '',
          warnings_count INTEGER NOT NULL DEFAULT 0,
          remaining_time INTEGER NOT NULL DEFAULT 0,
          is_paused BOOLEAN NOT NULL DEFAULT FALSE,
          resume_requested BOOLEAN NOT NULL DEFAULT FALSE,
          force_submit BOOLEAN NOT NULL DEFAULT FALSE,
          origin TEXT NOT NULL DEFAULT 'online',
          synced_to_desktop BOOLEAN NOT NULL DEFAULT FALSE,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_portal_ce_attempts_school_local
        ON portal_ce_attempts (school_id, local_id)
        WHERE local_id IS NOT NULL
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_portal_ce_questions_exam
        ON portal_ce_questions (school_id, exam_local_id, section_local_id, display_order)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_portal_ce_attempts_exam
        ON portal_ce_attempts (school_id, exam_local_id, status)
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS portal_ce_warning_logs (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          school_id UUID NOT NULL,
          student_local_id INTEGER,
          exam_local_id INTEGER,
          warning_message TEXT NOT NULL DEFAULT '',
          warning_count INTEGER NOT NULL DEFAULT 1,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
    })().catch((err) => {
      _portalCeV219Ready = null;
      throw err;
    });
  }
  return _portalCeV219Ready;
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
  if (!trimmed) return o1;
  const opts = [o1, o2, o3, o4];
  const low = trimmed.toLowerCase();
  const up = trimmed.toUpperCase().replace(/^OPTION\s+/, "").replace(/^OPT\s+/, "");
  const isPureIndex = up === "1" || up === "2" || up === "3" || up === "4" || up === "A" || up === "B" || up === "C" || up === "D";
  if (!isPureIndex) {
    const exact = opts.find((o) => o && o.trim().toLowerCase() === low);
    if (exact) return exact;
  }
  if ((up === "1" || up === "A") && o1) return o1;
  if ((up === "2" || up === "B") && o2) return o2;
  if ((up === "3" || up === "C") && o3) return o3;
  if ((up === "4" || up === "D") && o4) return o4;
  const exactFallback = opts.find((o) => o && o.trim().toLowerCase() === low);
  if (exactFallback) return exactFallback;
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

let _portalV221Ready: Promise<void> | null = null;

/**
 * Idempotently ensures all v2.21.0 governance, difficulty balancing, subject catalog,
 * teacher student registration provenance, and multi-PC feature telemetry tables/columns
 * exist in Neon Postgres.
 */
export async function ensurePortalV221Schema(): Promise<void> {
  if (!_portalV221Ready) {
    _portalV221Ready = (async () => {
      await ensurePortalCeSchema();
      const sql = getSql();

      await sql`
        CREATE TABLE IF NOT EXISTS portal_ce_teacher_permissions (
          id BIGSERIAL PRIMARY KEY,
          school_id UUID NOT NULL,
          local_id INTEGER,
          sync_uid TEXT NOT NULL,
          teacher_local_id INTEGER NOT NULL,
          permission_level TEXT NOT NULL CHECK (permission_level IN ('questions_only', 'exam_manager', 'full_access')),
          ce_exam_local_id INTEGER DEFAULT NULL,
          granted_by TEXT NOT NULL DEFAULT 'Admin',
          deleted_at TIMESTAMPTZ DEFAULT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (school_id, sync_uid)
        )
      `;
      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_portal_ce_teacher_perm_scope
        ON portal_ce_teacher_permissions (school_id, teacher_local_id, COALESCE(ce_exam_local_id, 0))
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_portal_ce_teacher_perm_active
        ON portal_ce_teacher_permissions (school_id, teacher_local_id, deleted_at)
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS portal_exam_collaborators (
          id BIGSERIAL PRIMARY KEY,
          school_id UUID NOT NULL,
          local_id INTEGER,
          sync_uid TEXT NOT NULL,
          exam_local_id INTEGER NOT NULL,
          teacher_local_id INTEGER NOT NULL,
          access_role TEXT NOT NULL DEFAULT 'co_teacher' CHECK (access_role IN ('co_teacher', 'editor')),
          granted_by TEXT NOT NULL DEFAULT 'Admin',
          deleted_at TIMESTAMPTZ DEFAULT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (school_id, sync_uid),
          UNIQUE (school_id, exam_local_id, teacher_local_id)
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_portal_exam_collab_teacher
        ON portal_exam_collaborators (school_id, teacher_local_id, deleted_at)
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS portal_subjects (
          id BIGSERIAL PRIMARY KEY,
          school_id UUID NOT NULL,
          local_id INTEGER NOT NULL,
          sync_uid TEXT NOT NULL,
          name TEXT NOT NULL,
          code TEXT NOT NULL DEFAULT '',
          department TEXT NOT NULL DEFAULT 'General',
          active BOOLEAN NOT NULL DEFAULT TRUE,
          display_order INTEGER NOT NULL DEFAULT 0,
          deleted_at TIMESTAMPTZ DEFAULT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (school_id, sync_uid),
          UNIQUE (school_id, local_id)
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_portal_subjects_active
        ON portal_subjects (school_id, deleted_at, active, name)
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS portal_usage_feature_daily (
          school_id UUID NOT NULL,
          day_bucket DATE NOT NULL,
          feature_key TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'system',
          surface TEXT NOT NULL DEFAULT 'online',
          source_instance_id TEXT NOT NULL DEFAULT 'portal',
          device_class TEXT NOT NULL DEFAULT 'desktop',
          hit_count INTEGER NOT NULL DEFAULT 0,
          error_count INTEGER NOT NULL DEFAULT 0,
          total_duration_ms BIGINT NOT NULL DEFAULT 0,
          unique_actors_json JSONB NOT NULL DEFAULT '[]'::jsonb,
          hourly_hits_json JSONB NOT NULL DEFAULT '{}'::jsonb,
          last_used_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (school_id, day_bucket, feature_key, role, surface, source_instance_id, device_class)
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_portal_usage_school_day
        ON portal_usage_feature_daily (school_id, day_bucket DESC, feature_key)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_portal_usage_hq_day
        ON portal_usage_feature_daily (day_bucket DESC, feature_key, school_id)
      `;

      await sql`ALTER TABLE portal_school_settings ADD COLUMN IF NOT EXISTS teacher_student_registration_mode TEXT NOT NULL DEFAULT 'disabled'`;
      await sql`ALTER TABLE portal_school_settings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`;

      await sql`ALTER TABLE portal_students ADD COLUMN IF NOT EXISTS registered_by_role TEXT NOT NULL DEFAULT 'admin'`;
      await sql`ALTER TABLE portal_students ADD COLUMN IF NOT EXISTS registered_by_teacher_id INTEGER DEFAULT NULL`;
      await sql`ALTER TABLE portal_students ADD COLUMN IF NOT EXISTS registered_by_name TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE portal_students ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`;

      await sql`ALTER TABLE portal_questions ADD COLUMN IF NOT EXISTS difficulty TEXT NOT NULL DEFAULT 'medium'`;
      await sql`ALTER TABLE portal_ce_questions ADD COLUMN IF NOT EXISTS difficulty TEXT NOT NULL DEFAULT 'medium'`;

      await sql`ALTER TABLE portal_exams ADD COLUMN IF NOT EXISTS difficulty_balance_mode TEXT NOT NULL DEFAULT 'balanced_auto'`;
      await sql`ALTER TABLE portal_exams ADD COLUMN IF NOT EXISTS difficulty_mix_easy INTEGER NOT NULL DEFAULT 30`;
      await sql`ALTER TABLE portal_exams ADD COLUMN IF NOT EXISTS difficulty_mix_medium INTEGER NOT NULL DEFAULT 50`;
      await sql`ALTER TABLE portal_exams ADD COLUMN IF NOT EXISTS difficulty_mix_hard INTEGER NOT NULL DEFAULT 20`;
      await sql`ALTER TABLE portal_exams ADD COLUMN IF NOT EXISTS subject_local_id INTEGER DEFAULT NULL`;

      await sql`ALTER TABLE portal_ce_exams ADD COLUMN IF NOT EXISTS difficulty_balance_mode TEXT NOT NULL DEFAULT 'balanced_auto'`;
      await sql`ALTER TABLE portal_ce_exams ADD COLUMN IF NOT EXISTS difficulty_mix_easy INTEGER NOT NULL DEFAULT 30`;
      await sql`ALTER TABLE portal_ce_exams ADD COLUMN IF NOT EXISTS difficulty_mix_medium INTEGER NOT NULL DEFAULT 50`;
      await sql`ALTER TABLE portal_ce_exams ADD COLUMN IF NOT EXISTS difficulty_mix_hard INTEGER NOT NULL DEFAULT 20`;
    })().catch((err) => {
      _portalV221Ready = null;
      throw err;
    });
  }
  return _portalV221Ready;
}

