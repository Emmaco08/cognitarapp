import { getSql } from "./db";

let _stdBankSchemaReady: Promise<void> | null = null;

/**
 * Idempotently ensures the v2.22.0 Standardized Exam Bank (JAMB UTME, future WAEC/NECO/BECE/JUPEB)
 * tables and exam/attempt extension columns exist in Neon Postgres.
 *
 * Questions live in our own Neon Postgres database so live exams NEVER depend on external APIs,
 * while silent background delta syncs check Supabase for newly added/updated questions.
 */
export async function ensureStandardizedBankSchema(): Promise<void> {
  if (!_stdBankSchemaReady) {
    _stdBankSchemaReady = (async () => {
      const sql = getSql();

      await sql`
        CREATE TABLE IF NOT EXISTS std_exam_bodies (
          id SMALLINT PRIMARY KEY,
          code TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          subtitle TEXT NOT NULL DEFAULT '',
          logo_url TEXT NOT NULL DEFAULT '',
          subjects_per_candidate SMALLINT NOT NULL DEFAULT 4,
          total_minutes SMALLINT NOT NULL DEFAULT 120,
          score_scale SMALLINT NOT NULL DEFAULT 400,
          per_subject_scale SMALLINT NOT NULL DEFAULT 100,
          max_options SMALLINT NOT NULL DEFAULT 4,
          rules_json JSONB NOT NULL DEFAULT '{}'::jsonb,
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          sort_order SMALLINT NOT NULL DEFAULT 0,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS std_subjects (
          id SMALLINT PRIMARY KEY,
          code TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          sort_order SMALLINT NOT NULL DEFAULT 0,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS std_exam_subjects (
          exam_body_id SMALLINT NOT NULL,
          subject_id SMALLINT NOT NULL,
          compulsory BOOLEAN NOT NULL DEFAULT FALSE,
          question_count SMALLINT NOT NULL DEFAULT 40,
          default_minutes SMALLINT,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (exam_body_id, subject_id)
        )
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS std_blueprints (
          id BIGINT PRIMARY KEY,
          exam_body_id SMALLINT NOT NULL,
          subject_id SMALLINT,
          total SMALLINT NOT NULL DEFAULT 40,
          sections_json JSONB NOT NULL DEFAULT '[]'::jsonb,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_std_blueprints_lookup
        ON std_blueprints (exam_body_id, subject_id)
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS std_topics (
          id INTEGER PRIMARY KEY,
          subject_id SMALLINT NOT NULL,
          parent_id INTEGER,
          name TEXT NOT NULL,
          sort_order SMALLINT NOT NULL DEFAULT 0,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_std_topics_subject
        ON std_topics (subject_id, sort_order, name)
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS std_passages (
          id TEXT PRIMARY KEY,
          exam_body_id SMALLINT NOT NULL,
          subject_id SMALLINT NOT NULL,
          year SMALLINT,
          title TEXT NOT NULL DEFAULT '',
          body TEXT NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_std_passages_lookup
        ON std_passages (exam_body_id, subject_id, year)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_std_passages_updated
        ON std_passages (updated_at)
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS std_questions (
          id TEXT PRIMARY KEY,
          exam_body_id SMALLINT NOT NULL,
          subject_id SMALLINT NOT NULL,
          year SMALLINT NOT NULL,
          number SMALLINT,
          topic_id INTEGER,
          passage_id TEXT,
          section TEXT,
          body TEXT NOT NULL,
          options_json JSONB NOT NULL DEFAULT '{}'::jsonb,
          answer TEXT NOT NULL,
          explanation TEXT NOT NULL DEFAULT '',
          difficulty TEXT NOT NULL DEFAULT 'medium',
          image_path TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'published',
          deleted_at TIMESTAMPTZ DEFAULT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_std_questions_pick
        ON std_questions (exam_body_id, subject_id, status, deleted_at, year)
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_std_questions_section
        ON std_questions (exam_body_id, subject_id, section)
        WHERE status = 'published' AND deleted_at IS NULL
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_std_questions_topic
        ON std_questions (exam_body_id, subject_id, topic_id)
        WHERE status = 'published' AND deleted_at IS NULL
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_std_questions_passage
        ON std_questions (passage_id)
        WHERE passage_id IS NOT NULL
      `;
      await sql`
        CREATE INDEX IF NOT EXISTS idx_std_questions_updated
        ON std_questions (updated_at)
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS std_bank_sync_state (
          source_key TEXT PRIMARY KEY,
          last_question_watermark TIMESTAMPTZ,
          last_passage_watermark TIMESTAMPTZ,
          last_checked_at TIMESTAMPTZ,
          last_synced_at TIMESTAMPTZ,
          total_questions INTEGER NOT NULL DEFAULT 0,
          last_delta_count INTEGER NOT NULL DEFAULT 0,
          last_error TEXT NOT NULL DEFAULT ''
        )
      `;

      // Encrypted Supabase upstream mirror credentials stored in platform_settings (never hardcoded in git)
      await sql`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS std_bank_supabase_ref TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS std_bank_supabase_token_enc TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS std_bank_media_base_url TEXT NOT NULL DEFAULT 'https://cdn.solutiontee.com'`;

      // Standardized exam columns on school portal_exams, portal_questions & portal_attempts
      await sql`ALTER TABLE portal_exams ADD COLUMN IF NOT EXISTS exam_body TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE portal_exams ADD COLUMN IF NOT EXISTS std_config_json JSONB NOT NULL DEFAULT '{}'::jsonb`;
      await sql`ALTER TABLE portal_questions ADD COLUMN IF NOT EXISTS bank_question_id TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE portal_questions ADD COLUMN IF NOT EXISTS bank_section TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE portal_questions ADD COLUMN IF NOT EXISTS bank_year SMALLINT DEFAULT NULL`;
      await sql`ALTER TABLE portal_questions ADD COLUMN IF NOT EXISTS bank_image_path TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE portal_attempts ADD COLUMN IF NOT EXISTS std_paper_json JSONB DEFAULT NULL`;
      await sql`ALTER TABLE portal_attempts ADD COLUMN IF NOT EXISTS std_result_json JSONB DEFAULT NULL`;
    })().catch((err) => {
      _stdBankSchemaReady = null;
      throw err;
    });
  }
  return _stdBankSchemaReady;
}
