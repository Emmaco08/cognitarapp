import { getSql } from "./db";
import { decryptSecret } from "./crypto";
import { ensureStandardizedBankSchema } from "./standardized-bank-schema";

export interface BankSyncResult {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  delta_questions: number;
  delta_passages: number;
  total_active_questions: number;
  watermark: string | null;
}

const DEFAULT_MEDIA_BASE_URL = "https://cdn.solutiontee.com";
const SILENT_CHECK_INTERVAL_MS = 20 * 60 * 1000; // 20 minutes
let _inFlightSilentSync: Promise<void> | null = null;
let _lastSilentAttemptMs = 0;

interface SupabaseBankCreds {
  projectRef: string;
  accessToken: string;
  mediaBaseUrl: string;
}

async function getSupabaseBankCreds(): Promise<SupabaseBankCreds | null> {
  await ensureStandardizedBankSchema();
  const sql = getSql();
  let ref = (process.env.SUPABASE_BANK_PROJECT_REF || "").trim();
  let token = (process.env.SUPABASE_BANK_ACCESS_TOKEN || "").trim();
  let mediaBaseUrl = (process.env.SUPABASE_BANK_MEDIA_BASE_URL || "").trim();

  if (!ref || !token || !mediaBaseUrl) {
    try {
      const rows = await sql`
        SELECT std_bank_supabase_ref, std_bank_supabase_token_enc, std_bank_media_base_url
        FROM platform_settings
        LIMIT 1
      `;
      const row = rows[0] as Record<string, unknown> | undefined;
      if (row) {
        if (!ref && row.std_bank_supabase_ref) {
          ref = String(row.std_bank_supabase_ref).trim();
        }
        if (!token && row.std_bank_supabase_token_enc) {
          token = decryptSecret(String(row.std_bank_supabase_token_enc));
        }
        if (!mediaBaseUrl && row.std_bank_media_base_url) {
          mediaBaseUrl = String(row.std_bank_media_base_url).trim();
        }
      }
    } catch {
      // ignore if platform_settings is unavailable during isolated tests
    }
  }

  if (!ref || !token) return null;
  return {
    projectRef: ref,
    accessToken: token,
    mediaBaseUrl: (mediaBaseUrl || DEFAULT_MEDIA_BASE_URL).replace(/\/+$/, ""),
  };
}

export async function getBankMediaBaseUrl(): Promise<string> {
  const envUrl = (process.env.SUPABASE_BANK_MEDIA_BASE_URL || "").trim();
  if (envUrl) return envUrl.replace(/\/+$/, "");
  try {
    await ensureStandardizedBankSchema();
    const sql = getSql();
    const rows = await sql`SELECT std_bank_media_base_url FROM platform_settings LIMIT 1`;
    const val = String((rows[0] as Record<string, unknown> | undefined)?.std_bank_media_base_url || "").trim();
    if (val) return val.replace(/\/+$/, "");
  } catch {
    // fallback
  }
  return DEFAULT_MEDIA_BASE_URL;
}

async function querySupabase<T = Record<string, unknown>>(
  creds: SupabaseBankCreds,
  querySql: string
): Promise<T[]> {
  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(
        `https://api.supabase.com/v1/projects/${encodeURIComponent(creds.projectRef)}/database/query`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${creds.accessToken}`,
            "Content-Type": "application/json",
            "User-Agent": "CogniTara-BankSync/2.22",
          },
          body: JSON.stringify({ query: querySql }),
          signal: AbortSignal.timeout(45_000),
        }
      );
      if (res.status >= 500 && attempt < 2) {
        await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
        continue;
      }
      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(`Supabase query failed (${res.status}): ${txt.slice(0, 180)}`);
      }
      const data = await res.json();
      return Array.isArray(data) ? (data as T[]) : [];
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      }
    }
  }
  throw lastErr || new Error("Supabase query failed");
}

function sqlLiteral(val: string): string {
  return "'" + val.replace(/'/g, "''") + "'";
}

function resolveLocalBodyLogo(code: string): string {
  const c = code.trim().toLowerCase();
  if (c === "jamb") return "/img/exam-bodies/jamb-logo.png";
  if (c === "waec") return "/img/exam-bodies/waec-logo.png";
  if (c === "neco") return "/img/exam-bodies/neco-logo.png";
  return "";
}

function normalizeDifficulty(raw: unknown): "easy" | "medium" | "hard" {
  const v = String(raw || "").trim().toLowerCase();
  if (v === "easy" || v === "hard") return v;
  return "medium";
}

function normalizeAnswer(raw: unknown): string {
  const v = String(raw || "").trim().toUpperCase();
  if (v === "A" || v === "B" || v === "C" || v === "D" || v === "E") return v;
  return v.slice(0, 1) || "A";
}

/**
 * Pulls metadata + incremental (or full) question & passage deltas from Supabase into our own
 * Neon Postgres `std_*` tables. Safe to run repeatedly; idempotent on primary keys.
 */
export async function syncStandardizedBankFromSupabase(options?: {
  forceFull?: boolean;
  maxBatches?: number;
}): Promise<BankSyncResult> {
  await ensureStandardizedBankSchema();
  const sql = getSql();
  const creds = await getSupabaseBankCreds();
  if (!creds) {
    return {
      ok: false,
      skipped: true,
      reason: "Upstream bank credentials are not configured.",
      delta_questions: 0,
      delta_passages: 0,
      total_active_questions: 0,
      watermark: null,
    };
  }

  const stateRows = await sql`
    SELECT to_char(last_question_watermark AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS last_question_watermark,
           to_char(last_passage_watermark AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS last_passage_watermark,
           total_questions
    FROM std_bank_sync_state
    WHERE source_key = 'supabase_primary'
    LIMIT 1
  `;
  const state = (stateRows[0] as Record<string, unknown> | undefined) || null;
  const forceFull = Boolean(options?.forceFull) || !state?.last_question_watermark;
  const prevWatermark = !forceFull && state?.last_question_watermark
    ? String(state.last_question_watermark)
    : null;
  const prevPassageWatermark = !forceFull && state?.last_passage_watermark
    ? String(state.last_passage_watermark)
    : null;

  // 1. Lightweight upstream probe so silent checks cost <200ms when nothing changed
  const probeRows = await querySupabase<{ max_u: string | null; active_cnt: number }>(
    creds,
    `SELECT to_char(MAX(updated_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS max_u,
            COUNT(*) FILTER (WHERE status = 'published' AND deleted_at IS NULL AND COALESCE(paused_by_switch, false) = false)::int AS active_cnt
     FROM public.questions;`
  );
  const probe = probeRows[0] || { max_u: null, active_cnt: 0 };
  const upstreamMaxIso = probe.max_u ? String(probe.max_u) : null;
  const upstreamActiveCount = Number(probe.active_cnt || 0);

  const localCntRows = await sql`
    SELECT COUNT(*)::int AS cnt
    FROM std_questions
    WHERE status = 'published' AND deleted_at IS NULL
  `;
  const localActiveCount = Number((localCntRows[0] as { cnt?: number } | undefined)?.cnt || 0);

  if (
    !forceFull &&
    prevWatermark &&
    upstreamMaxIso &&
    upstreamMaxIso <= prevWatermark &&
    localActiveCount === upstreamActiveCount
  ) {
    await sql`
      INSERT INTO std_bank_sync_state (source_key, last_checked_at, total_questions, last_delta_count, last_error)
      VALUES ('supabase_primary', NOW(), ${localActiveCount}, 0, '')
      ON CONFLICT (source_key) DO UPDATE SET
        last_checked_at = NOW(),
        total_questions = EXCLUDED.total_questions,
        last_delta_count = 0,
        last_error = ''
    `;
    return {
      ok: true,
      skipped: true,
      reason: "Already up to date",
      delta_questions: 0,
      delta_passages: 0,
      total_active_questions: localActiveCount,
      watermark: prevWatermark,
    };
  }

  try {
    // 2. Sync exam bodies + configs + subjects + exam_subjects + blueprints + topics
    const bodies = await querySupabase<Record<string, unknown>>(
      creds,
      `SELECT eb.id, eb.code, eb.name, eb.subtitle, eb.sort, eb.is_active,
              COALESCE(ec.subjects_per_candidate, 4) AS subjects_per_candidate,
              COALESCE(ec.total_minutes, 120) AS total_minutes,
              COALESCE(ec.score_scale, 400) AS score_scale,
              COALESCE(ec.max_options, 4) AS max_options,
              COALESCE(ec.rules, '{}'::jsonb) AS rules
       FROM public.exam_bodies eb
       LEFT JOIN public.exam_configs ec ON ec.exam_id = eb.id
       ORDER BY eb.sort, eb.id;`
    );
    for (const b of bodies) {
      const code = String(b.code || "").trim().toUpperCase();
      if (!code) continue;
      const rules = (b.rules && typeof b.rules === "object" ? b.rules : {}) as Record<string, unknown>;
      const perScale = Number(rules.per_subject_scale || 100);
      const logoUrl = resolveLocalBodyLogo(code);
      await sql`
        INSERT INTO std_exam_bodies (
          id, code, name, subtitle, logo_url, subjects_per_candidate, total_minutes,
          score_scale, per_subject_scale, max_options, rules_json, is_active, sort_order, updated_at
        )
        VALUES (
          ${Number(b.id)}, ${code}, ${String(b.name || code)}, ${String(b.subtitle || "")},
          ${logoUrl}, ${Number(b.subjects_per_candidate || 4)}, ${Number(b.total_minutes || 120)},
          ${Number(b.score_scale || 400)}, ${perScale}, ${Number(b.max_options || 4)},
          ${JSON.stringify(rules)}::jsonb, ${Boolean(b.is_active)}, ${Number(b.sort || 0)}, NOW()
        )
        ON CONFLICT (id) DO UPDATE SET
          code = EXCLUDED.code,
          name = EXCLUDED.name,
          subtitle = EXCLUDED.subtitle,
          logo_url = CASE WHEN EXCLUDED.logo_url <> '' THEN EXCLUDED.logo_url ELSE std_exam_bodies.logo_url END,
          subjects_per_candidate = EXCLUDED.subjects_per_candidate,
          total_minutes = EXCLUDED.total_minutes,
          score_scale = EXCLUDED.score_scale,
          per_subject_scale = EXCLUDED.per_subject_scale,
          max_options = EXCLUDED.max_options,
          rules_json = EXCLUDED.rules_json,
          is_active = EXCLUDED.is_active,
          sort_order = EXCLUDED.sort_order,
          updated_at = NOW()
      `;
    }

    const subjects = await querySupabase<Record<string, unknown>>(
      creds,
      `SELECT id, code, name, sort FROM public.subjects ORDER BY sort, id;`
    );
    for (const s of subjects) {
      await sql`
        INSERT INTO std_subjects (id, code, name, sort_order, updated_at)
        VALUES (${Number(s.id)}, ${String(s.code || "").trim().toLowerCase()}, ${String(s.name || "")}, ${Number(s.sort || 0)}, NOW())
        ON CONFLICT (id) DO UPDATE SET
          code = EXCLUDED.code,
          name = EXCLUDED.name,
          sort_order = EXCLUDED.sort_order,
          updated_at = NOW()
      `;
    }

    const examSubjects = await querySupabase<Record<string, unknown>>(
      creds,
      `SELECT exam_id, subject_id, compulsory, question_count, minutes FROM public.exam_subjects ORDER BY exam_id, subject_id;`
    );
    for (const es of examSubjects) {
      await sql`
        INSERT INTO std_exam_subjects (exam_body_id, subject_id, compulsory, question_count, default_minutes, updated_at)
        VALUES (
          ${Number(es.exam_id)}, ${Number(es.subject_id)}, ${Boolean(es.compulsory)},
          ${Number(es.question_count || 40)}, ${es.minutes != null ? Number(es.minutes) : null}, NOW()
        )
        ON CONFLICT (exam_body_id, subject_id) DO UPDATE SET
          compulsory = EXCLUDED.compulsory,
          question_count = EXCLUDED.question_count,
          default_minutes = EXCLUDED.default_minutes,
          updated_at = NOW()
      `;
    }

    const blueprints = await querySupabase<Record<string, unknown>>(
      creds,
      `SELECT id, exam_id, subject_id, total, sections, updated_at FROM public.exam_blueprints ORDER BY id;`
    );
    for (const bp of blueprints) {
      await sql`
        INSERT INTO std_blueprints (id, exam_body_id, subject_id, total, sections_json, updated_at)
        VALUES (
          ${Number(bp.id)}, ${Number(bp.exam_id)}, ${bp.subject_id != null ? Number(bp.subject_id) : null},
          ${Number(bp.total || 40)}, ${JSON.stringify(bp.sections || [])}::jsonb,
          ${bp.updated_at ? new Date(String(bp.updated_at)).toISOString() : new Date().toISOString()}::timestamptz
        )
        ON CONFLICT (id) DO UPDATE SET
          exam_body_id = EXCLUDED.exam_body_id,
          subject_id = EXCLUDED.subject_id,
          total = EXCLUDED.total,
          sections_json = EXCLUDED.sections_json,
          updated_at = EXCLUDED.updated_at
      `;
    }

    const topics = await querySupabase<Record<string, unknown>>(
      creds,
      `SELECT id, subject_id, parent_id, name, sort FROM public.topics ORDER BY id;`
    );
    if (topics.length > 0) {
      const payload = topics.map((t) => ({
        id: Number(t.id),
        subject_id: Number(t.subject_id),
        parent_id: t.parent_id != null ? Number(t.parent_id) : null,
        name: String(t.name || "").trim(),
        sort_order: Number(t.sort || 0),
      }));
      await sql`
        INSERT INTO std_topics (id, subject_id, parent_id, name, sort_order, updated_at)
        SELECT x.id, x.subject_id, x.parent_id, x.name, x.sort_order, NOW()
        FROM jsonb_to_recordset(${JSON.stringify(payload)}::jsonb)
          AS x(id INTEGER, subject_id SMALLINT, parent_id INTEGER, name TEXT, sort_order SMALLINT)
        ON CONFLICT (id) DO UPDATE SET
          subject_id = EXCLUDED.subject_id,
          parent_id = EXCLUDED.parent_id,
          name = EXCLUDED.name,
          sort_order = EXCLUDED.sort_order,
          updated_at = NOW()
      `;
    }

    // 3. Sync passages incrementally
    let deltaPassages = 0;
    let maxPassageWatermark = prevPassageWatermark;
    const passageWhere = prevPassageWatermark
      ? `WHERE p.updated_at >= ${sqlLiteral(prevPassageWatermark)}::timestamptz AND COALESCE(p.title, '') NOT ILIKE '%[SAMPLE]%'`
      : `WHERE COALESCE(p.title, '') NOT ILIKE '%[SAMPLE]%'`;
    const passages = await querySupabase<Record<string, unknown>>(
      creds,
      `SELECT p.id::text AS id, p.exam_id, p.subject_id, p.year, COALESCE(p.title, '') AS title, p.body, p.updated_at
       FROM public.passages p
       ${passageWhere}
       ORDER BY p.updated_at ASC, p.id ASC;`
    );
    if (passages.length > 0) {
      const chunkSize = 200;
      for (let i = 0; i < passages.length; i += chunkSize) {
        const batch = passages.slice(i, i + chunkSize).map((p) => {
          const uIso = p.updated_at ? new Date(String(p.updated_at)).toISOString() : new Date().toISOString();
          if (!maxPassageWatermark || uIso > maxPassageWatermark) maxPassageWatermark = uIso;
          return {
            id: String(p.id),
            exam_body_id: Number(p.exam_id),
            subject_id: Number(p.subject_id),
            year: p.year != null ? Number(p.year) : null,
            title: String(p.title || ""),
            body: String(p.body || ""),
            updated_at: uIso,
          };
        });
        await sql`
          INSERT INTO std_passages (id, exam_body_id, subject_id, year, title, body, updated_at)
          SELECT x.id, x.exam_body_id, x.subject_id, x.year, x.title, x.body, x.updated_at
          FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb)
            AS x(id TEXT, exam_body_id SMALLINT, subject_id SMALLINT, year SMALLINT, title TEXT, body TEXT, updated_at TIMESTAMPTZ)
          ON CONFLICT (id) DO UPDATE SET
            exam_body_id = EXCLUDED.exam_body_id,
            subject_id = EXCLUDED.subject_id,
            year = EXCLUDED.year,
            title = EXCLUDED.title,
            body = EXCLUDED.body,
            updated_at = EXCLUDED.updated_at
        `;
        deltaPassages += batch.length;
      }
    }

    // 4. Sync questions incrementally in keyset-paginated batches (resumable & fast)
    let deltaQuestions = 0;
    let cursorUpdated = prevWatermark || "1970-01-01T00:00:00.000Z";
    let cursorId = "";
    let maxQuestionWatermark = prevWatermark;
    const batchSize = 800;
    const maxBatches = Math.max(1, Number(options?.maxBatches || 80));

    for (let batchIdx = 0; batchIdx < maxBatches; batchIdx++) {
      const filterSql = prevWatermark
        ? `(q.updated_at > ${sqlLiteral(cursorUpdated)}::timestamptz OR (q.updated_at = ${sqlLiteral(cursorUpdated)}::timestamptz AND q.id::text > ${sqlLiteral(cursorId)}))`
        : `q.status = 'published' AND q.deleted_at IS NULL AND COALESCE(q.paused_by_switch, false) = false
           AND (q.updated_at > ${sqlLiteral(cursorUpdated)}::timestamptz OR (q.updated_at = ${sqlLiteral(cursorUpdated)}::timestamptz AND q.id::text > ${sqlLiteral(cursorId)}))`;

      const rows = await querySupabase<Record<string, unknown>>(
        creds,
        `SELECT q.id::text AS id, q.exam_id, q.subject_id, q.year, q.number, q.topic_id,
                q.passage_id::text AS passage_id, q.section, q.body, q.options, q.answer,
                COALESCE(q.explanation, '') AS explanation, q.difficulty::text AS difficulty,
                COALESCE(q.image_path, '') AS image_path, q.status::text AS status,
                q.deleted_at, q.paused_by_switch,
                to_char(q.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at_exact
         FROM public.questions q
         WHERE ${filterSql}
         ORDER BY q.updated_at ASC, q.id ASC
         LIMIT ${batchSize};`
      );
      if (rows.length === 0) break;

      const batchPayload = rows.map((q) => {
        const uIso = String(q.updated_at_exact || new Date().toISOString());
        const isInactive =
          String(q.status || "") !== "published" ||
          Boolean(q.deleted_at) ||
          Boolean(q.paused_by_switch) ||
          String(q.body || "").includes("[SAMPLE]");
        const delIso = isInactive
          ? (q.deleted_at ? new Date(String(q.deleted_at)).toISOString() : uIso)
          : null;
        return {
          id: String(q.id),
          exam_body_id: Number(q.exam_id),
          subject_id: Number(q.subject_id),
          year: Number(q.year || 2024),
          number: q.number != null ? Number(q.number) : null,
          topic_id: q.topic_id != null ? Number(q.topic_id) : null,
          passage_id: q.passage_id ? String(q.passage_id) : null,
          section: q.section ? String(q.section).trim().toLowerCase() : null,
          body: String(q.body || ""),
          options_json: q.options && typeof q.options === "object" ? q.options : {},
          answer: normalizeAnswer(q.answer),
          explanation: String(q.explanation || ""),
          difficulty: normalizeDifficulty(q.difficulty),
          image_path: String(q.image_path || "").trim(),
          status: isInactive ? "archived" : "published",
          deleted_at: delIso,
          updated_at: uIso,
        };
      });

      await sql`
        INSERT INTO std_questions (
          id, exam_body_id, subject_id, year, number, topic_id, passage_id, section,
          body, options_json, answer, explanation, difficulty, image_path, status, deleted_at, updated_at
        )
        SELECT
          x.id, x.exam_body_id, x.subject_id, x.year, x.number, x.topic_id, x.passage_id, x.section,
          x.body, x.options_json, x.answer, x.explanation, x.difficulty, x.image_path, x.status, x.deleted_at, x.updated_at
        FROM jsonb_to_recordset(${JSON.stringify(batchPayload)}::jsonb)
          AS x(
            id TEXT, exam_body_id SMALLINT, subject_id SMALLINT, year SMALLINT, number SMALLINT,
            topic_id INTEGER, passage_id TEXT, section TEXT, body TEXT, options_json JSONB,
            answer TEXT, explanation TEXT, difficulty TEXT, image_path TEXT, status TEXT,
            deleted_at TIMESTAMPTZ, updated_at TIMESTAMPTZ
          )
        ON CONFLICT (id) DO UPDATE SET
          exam_body_id = EXCLUDED.exam_body_id,
          subject_id = EXCLUDED.subject_id,
          year = EXCLUDED.year,
          number = EXCLUDED.number,
          topic_id = EXCLUDED.topic_id,
          passage_id = EXCLUDED.passage_id,
          section = EXCLUDED.section,
          body = EXCLUDED.body,
          options_json = EXCLUDED.options_json,
          answer = EXCLUDED.answer,
          explanation = EXCLUDED.explanation,
          difficulty = EXCLUDED.difficulty,
          image_path = EXCLUDED.image_path,
          status = EXCLUDED.status,
          deleted_at = EXCLUDED.deleted_at,
          updated_at = EXCLUDED.updated_at
      `;

      deltaQuestions += batchPayload.length;
      const last = batchPayload[batchPayload.length - 1];
      cursorUpdated = last.updated_at;
      cursorId = last.id;
      maxQuestionWatermark = last.updated_at;

      if (rows.length < batchSize) break;
    }

    const finalCntRows = await sql`
      SELECT COUNT(*)::int AS cnt
      FROM std_questions
      WHERE status = 'published' AND deleted_at IS NULL
    `;
    const finalActiveCount = Number((finalCntRows[0] as { cnt?: number } | undefined)?.cnt || 0);
    const savedWatermark = maxQuestionWatermark || upstreamMaxIso || new Date().toISOString();

    await sql`
      INSERT INTO std_bank_sync_state (
        source_key, last_question_watermark, last_passage_watermark,
        last_checked_at, last_synced_at, total_questions, last_delta_count, last_error
      )
      VALUES (
        'supabase_primary',
        ${savedWatermark}::timestamptz,
        ${maxPassageWatermark || savedWatermark}::timestamptz,
        NOW(),
        NOW(),
        ${finalActiveCount},
        ${deltaQuestions},
        ''
      )
      ON CONFLICT (source_key) DO UPDATE SET
        last_question_watermark = EXCLUDED.last_question_watermark,
        last_passage_watermark = EXCLUDED.last_passage_watermark,
        last_checked_at = NOW(),
        last_synced_at = CASE WHEN EXCLUDED.last_delta_count > 0 OR std_bank_sync_state.last_synced_at IS NULL THEN NOW() ELSE std_bank_sync_state.last_synced_at END,
        total_questions = EXCLUDED.total_questions,
        last_delta_count = EXCLUDED.last_delta_count,
        last_error = ''
    `;

    return {
      ok: true,
      delta_questions: deltaQuestions,
      delta_passages: deltaPassages,
      total_active_questions: finalActiveCount,
      watermark: savedWatermark,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await sql`
      INSERT INTO std_bank_sync_state (source_key, last_checked_at, last_error)
      VALUES ('supabase_primary', NOW(), ${msg.slice(0, 400)})
      ON CONFLICT (source_key) DO UPDATE SET
        last_checked_at = NOW(),
        last_error = EXCLUDED.last_error
    `.catch(() => {});
    return {
      ok: false,
      reason: msg,
      delta_questions: 0,
      delta_passages: 0,
      total_active_questions: localActiveCount,
      watermark: prevWatermark,
    };
  }
}

/**
 * Triggers a silent, non-blocking background check against Supabase at most once every 20 minutes.
 * Never throws and never delays HTTP responses to teachers or students.
 */
export function triggerSilentBankSyncIfDue(): void {
  const now = Date.now();
  if (_inFlightSilentSync) return;
  if (now - _lastSilentAttemptMs < SILENT_CHECK_INTERVAL_MS) return;
  _lastSilentAttemptMs = now;

  _inFlightSilentSync = (async () => {
    try {
      await ensureStandardizedBankSchema();
      const sql = getSql();
      const rows = await sql`
        SELECT last_checked_at FROM std_bank_sync_state WHERE source_key = 'supabase_primary' LIMIT 1
      `;
      const lastChecked = (rows[0] as { last_checked_at?: string } | undefined)?.last_checked_at;
      if (lastChecked) {
        const ageMs = Date.now() - new Date(lastChecked).getTime();
        if (ageMs < SILENT_CHECK_INTERVAL_MS) return;
      }
      // Cap silent incremental batch work so serverless memory/time stays bounded
      await syncStandardizedBankFromSupabase({ forceFull: false, maxBatches: 10 });
    } catch {
      // Strictly silent: never disrupt live app behavior
    } finally {
      _inFlightSilentSync = null;
    }
  })();
}
