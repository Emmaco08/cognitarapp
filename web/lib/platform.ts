import crypto from "node:crypto";
import { getSql } from "./db";
import {
  decryptSecret,
  generateLicenseKey,
  maskSecretKey,
  signLicenseLease,
} from "./crypto";

export type PaystackFeeMode = "merchant" | "customer_added" | "paystack_checkout";

export interface DesktopReleaseNoteItem {
  type: "new" | "improved" | "fixed";
  text: string;
}

export interface PlatformSettingsRow {
  // Active resolved Paystack keys (based on paystack_mode)
  paystack_public_key: string;
  paystack_secret_key: string;
  paystack_secret_masked: string;
  paystack_secret_configured: boolean;
  paystack_mode: "test" | "live";

  // Dedicated Live & Test Paystack slots (SolutionTee-grade dual slot)
  paystack_live_public_key: string;
  paystack_live_secret_key: string;
  paystack_live_secret_masked: string;
  paystack_live_configured: boolean;
  paystack_test_public_key: string;
  paystack_test_secret_key: string;
  paystack_test_secret_masked: string;
  paystack_test_configured: boolean;

  // Paystack fee bearer settings
  paystack_fee_mode: PaystackFeeMode;
  paystack_fee_pct: number;
  paystack_fee_flat_ngn: number;
  paystack_fee_cap_ngn: number;
  paystack_fee_flat_threshold_ngn: number;
  test_mode_staff_only: boolean;

  // Brevo & 2FA settings
  brevo_api_key: string;
  brevo_api_key_masked: string;
  brevo_configured: boolean;
  brevo_sender_email: string;
  brevo_sender_name: string;
  require_email_otp: boolean;
  require_hq_2fa: boolean;

  // Global directives & Cloud Exam Backups
  backup_reminder_days: number;
  default_currency: string;
  maintenance_mode: boolean;
  maintenance_message: string;
  min_desktop_version: string;
  force_desktop_update: boolean;
  latest_desktop_version: string;
  desktop_update_message: string;
  desktop_release_notes: DesktopReleaseNoteItem[];
  global_announcement: string;
  global_announcement_level: string;
  allow_self_signup: boolean;
  allow_paystack_checkout: boolean;
  allow_trial_activation: boolean;
  free_trial_days: number;
  promo_banner_enabled: boolean;
  promo_banner_event: string;
  promo_banner_text: string;
  promo_banner_code: string;
  // Free-tier AI Document Importer keys (Gemini, Groq, NVIDIA NIM, OpenRouter)
  ai_provider_order: string;
  ai_gemini_key: string;
  ai_gemini_key_masked: string;
  ai_gemini_configured: boolean;
  ai_gemini_model: string;
  ai_groq_key: string;
  ai_groq_key_masked: string;
  ai_groq_configured: boolean;
  ai_groq_model: string;
  ai_nvidia_key: string;
  ai_nvidia_key_masked: string;
  ai_nvidia_configured: boolean;
  ai_nvidia_text_model: string;
  ai_nvidia_vision_model: string;
  ai_openrouter_key: string;
  ai_openrouter_key_masked: string;
  ai_openrouter_configured: boolean;
  ai_openrouter_model: string;

  updated_at: string | null;
}

let v290SchemaPromise: Promise<void> | null = null;

/** Idempotent runtime auto-migration for Neon tables and columns. */
export async function ensureV290Schema(): Promise<void> {
  if (!v290SchemaPromise) {
    v290SchemaPromise = (async () => {
      const sql = getSql();
      await sql`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS force_desktop_update BOOLEAN NOT NULL DEFAULT FALSE`;
      await sql`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS latest_desktop_version TEXT NOT NULL DEFAULT '2.9.0'`;
      await sql`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS desktop_update_message TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS desktop_release_notes_json JSONB NOT NULL DEFAULT '[]'::jsonb`;
      await sql`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS ai_provider_order TEXT NOT NULL DEFAULT 'gemini,groq,nvidia,openrouter'`;
      await sql`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS ai_gemini_key_enc TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS ai_gemini_model TEXT NOT NULL DEFAULT 'gemini-2.5-flash'`;
      await sql`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS ai_groq_key_enc TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS ai_groq_model TEXT NOT NULL DEFAULT 'meta-llama/llama-4-scout-17b-16e-instruct'`;
      await sql`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS ai_nvidia_key_enc TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS ai_nvidia_text_model TEXT NOT NULL DEFAULT 'nvidia/nemotron-3.5-lightning-30b-a3b'`;
      await sql`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS ai_nvidia_vision_model TEXT NOT NULL DEFAULT 'nvidia/nemotron-3.5-super-vl-120b-a12b'`;
      await sql`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS ai_openrouter_key_enc TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS ai_openrouter_model TEXT NOT NULL DEFAULT 'openrouter/free'`;
      // Auto-upgrade retired NVIDIA NIM model IDs (HTTP 404/410 on integrate.api.nvidia.com) to live verified Nemotron 3.5 models
      await sql`
        UPDATE platform_settings
        SET ai_nvidia_text_model = 'nvidia/nemotron-3.5-lightning-30b-a3b'
        WHERE ai_nvidia_text_model IN (
          '',
          'meta/llama-3.3-70b-instruct',
          'nvidia/llama-3.3-nemotron-super-49b-v1',
          'qwen/qwen2.5-72b-instruct',
          'meta/muse-glimmer-30b',
          'google/gemma-3-12b-it',
          'google/gemma-3-4b-it',
          'qwen/qwen3-coder-480b-a35b-instruct'
        )
      `;
      await sql`
        UPDATE platform_settings
        SET ai_nvidia_vision_model = 'nvidia/nemotron-3.5-super-vl-120b-a12b'
        WHERE ai_nvidia_vision_model IN (
          '',
          'nvidia/nemotron-nano-12b-v2-vl',
          'nvidia/llama-3.1-nemotron-nano-vl-8b-v1',
          'meta/llama-3.2-90b-vision-instruct',
          'meta/muse-glimmer-30b',
          'nvidia/cosmos-reason2-8b',
          'google/gemma-3-12b-it',
          'google/gemma-3-4b-it'
        )
      `;
      await sql`ALTER TABLE schools ADD COLUMN IF NOT EXISTS ai_provider TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE schools ADD COLUMN IF NOT EXISTS ai_api_key_enc TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE schools ADD COLUMN IF NOT EXISTS ai_model_override TEXT NOT NULL DEFAULT ''`;
      await sql`ALTER TABLE promo_codes ADD COLUMN IF NOT EXISTS grant_duration_seconds BIGINT DEFAULT NULL`;
      await sql`
        CREATE TABLE IF NOT EXISTS trial_claims (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          hwid_hash TEXT NOT NULL,
          user_id UUID REFERENCES users_hq(id) ON DELETE SET NULL,
          school_id UUID REFERENCES schools(id) ON DELETE SET NULL,
          license_id UUID REFERENCES licenses(id) ON DELETE SET NULL,
          app_version TEXT NOT NULL DEFAULT '',
          ip_address TEXT NOT NULL DEFAULT '',
          claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_trial_claims_hwid ON trial_claims(hwid_hash)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_trial_claims_user ON trial_claims(user_id) WHERE user_id IS NOT NULL`;
      await sql`CREATE INDEX IF NOT EXISTS idx_trial_claims_school ON trial_claims(school_id) WHERE school_id IS NOT NULL`;
      await sql`
        DO $$
        BEGIN
          IF EXISTS (
            SELECT 1 FROM pg_indexes
            WHERE schemaname = 'public'
              AND indexname = 'uq_active_license_hwid'
              AND indexdef NOT LIKE '%hwid_hash%'
          ) THEN
            DROP INDEX IF EXISTS uq_active_license_hwid;
          END IF;
        END $$;
      `;
      await sql`CREATE UNIQUE INDEX IF NOT EXISTS uq_active_license_hwid ON license_activations(license_id, hwid_hash) WHERE is_active = TRUE`;
      await sql`
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_indexes
            WHERE schemaname = 'public' AND indexname = 'uq_trial_claims_school_id'
          ) THEN
            CREATE UNIQUE INDEX uq_trial_claims_school_id ON trial_claims(school_id) WHERE school_id IS NOT NULL;
          END IF;
        EXCEPTION WHEN unique_violation THEN
          -- Legacy duplicate rows exist; leave enforced at application layer
          NULL;
        END $$;
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS error_reports (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          school_id UUID REFERENCES schools(id) ON DELETE SET NULL,
          user_id UUID REFERENCES users_hq(id) ON DELETE SET NULL,
          school_name TEXT NOT NULL DEFAULT '',
          school_email TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL DEFAULT 'bug',
          subject TEXT NOT NULL DEFAULT '',
          description TEXT NOT NULL,
          app_version TEXT NOT NULL DEFAULT '',
          os_info TEXT NOT NULL DEFAULT '',
          diagnostics_json JSONB NOT NULL DEFAULT '{}'::jsonb,
          status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'investigating', 'resolved', 'dismissed')),
          hq_note TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_error_reports_created ON error_reports(created_at DESC)`;
      await sql`
        CREATE TABLE IF NOT EXISTS copilot_feedback_reports (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          source_key TEXT UNIQUE NOT NULL,
          platform TEXT NOT NULL CHECK (platform IN ('online', 'offline')),
          school_id UUID REFERENCES schools(id) ON DELETE SET NULL,
          school_name TEXT NOT NULL DEFAULT '',
          license_id UUID REFERENCES licenses(id) ON DELETE SET NULL,
          actor_role TEXT NOT NULL CHECK (actor_role IN ('teacher', 'admin')),
          actor_name TEXT NOT NULL DEFAULT '',
          thread_id TEXT NOT NULL DEFAULT '',
          message_id TEXT NOT NULL DEFAULT '',
          message_revision INT NOT NULL DEFAULT 1,
          feedback TEXT NOT NULL CHECK (feedback IN ('up', 'down')),
          reasons_json JSONB NOT NULL DEFAULT '[]'::jsonb,
          comment TEXT NOT NULL DEFAULT '',
          prompt_text TEXT NOT NULL DEFAULT '',
          reply_markdown TEXT NOT NULL DEFAULT '',
          tool_trace_json JSONB NOT NULL DEFAULT '[]'::jsonb,
          page_type TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'fixed', 'dismissed')),
          hq_note TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_copilot_feedback_hq_list ON copilot_feedback_reports(feedback, status, created_at DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_copilot_feedback_school ON copilot_feedback_reports(school_id, created_at DESC)`;
    })().catch((err) => {
      v290SchemaPromise = null;
      console.error("ensureV290Schema error:", err);
    });
  }
  await v290SchemaPromise;
}

export function computeCustomDurationSeconds(parts: {
  years?: unknown;
  months?: unknown;
  days?: unknown;
  hours?: unknown;
  minutes?: unknown;
  seconds?: unknown;
  totalSeconds?: unknown;
}): number | null {
  const direct = Number(parts.totalSeconds ?? 0);
  if (Number.isFinite(direct) && direct > 0) {
    return Math.min(100 * 365 * 86400, Math.floor(direct));
  }
  const y = Math.max(0, Math.floor(Number(parts.years || 0) || 0));
  const mo = Math.max(0, Math.floor(Number(parts.months || 0) || 0));
  const d = Math.max(0, Math.floor(Number(parts.days || 0) || 0));
  const h = Math.max(0, Math.floor(Number(parts.hours || 0) || 0));
  const mi = Math.max(0, Math.floor(Number(parts.minutes || 0) || 0));
  const s = Math.max(0, Math.floor(Number(parts.seconds || 0) || 0));
  const total = y * 365 * 86400 + mo * 30 * 86400 + d * 86400 + h * 3600 + mi * 60 + s;
  if (total <= 0) return null;
  return Math.min(100 * 365 * 86400, total);
}

export function formatDurationHuman(totalSeconds: number | null | undefined): string {
  const secTotal = Math.max(0, Math.floor(Number(totalSeconds || 0)));
  if (!secTotal) return "";
  let rem = secTotal;
  const years = Math.floor(rem / (365 * 86400));
  rem -= years * 365 * 86400;
  const months = Math.floor(rem / (30 * 86400));
  rem -= months * 30 * 86400;
  const days = Math.floor(rem / 86400);
  rem -= days * 86400;
  const hours = Math.floor(rem / 3600);
  rem -= hours * 3600;
  const minutes = Math.floor(rem / 60);
  rem -= minutes * 60;
  const seconds = rem;

  const parts: string[] = [];
  if (years) parts.push(`${years}y`);
  if (months) parts.push(`${months}mo`);
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  if (seconds) parts.push(`${seconds}s`);
  return parts.join(" ");
}

export async function getPlatformSettings(): Promise<PlatformSettingsRow> {
  await ensureV290Schema();
  const sql = getSql();
  await sql`INSERT INTO platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING`;
  const rows = await sql`SELECT * FROM platform_settings WHERE id = 1 LIMIT 1`;
  const r = (rows[0] || {}) as Record<string, any>;

  const mode: "test" | "live" = r.paystack_mode === "live" ? "live" : "test";

  // Legacy fallback columns
  const legacySecret = decryptSecret(r.paystack_secret_key_enc) || (process.env.PAYSTACK_SECRET_KEY || "").trim();
  const legacyPublic = String(r.paystack_public_key || process.env.PAYSTACK_PUBLIC_KEY || "").trim();

  const liveSecret =
    decryptSecret(r.paystack_live_secret_enc) ||
    (legacySecret.startsWith("sk_live_") ? legacySecret : "");
  const livePublic =
    String(r.paystack_live_public_key || "").trim() ||
    (legacyPublic.startsWith("pk_live_") ? legacyPublic : "");

  const testSecret =
    decryptSecret(r.paystack_test_secret_enc) ||
    (legacySecret.startsWith("sk_test_") ? legacySecret : "");
  const testPublic =
    String(r.paystack_test_public_key || "").trim() ||
    (legacyPublic.startsWith("pk_test_") ? legacyPublic : "");

  const activeSecret = mode === "live" ? liveSecret : testSecret;
  const activePublic = mode === "live" ? livePublic : testPublic;

  const decryptedBrevo = decryptSecret(r.brevo_api_key_enc) || (process.env.BREVO_API_KEY || "").trim();
  const brevoSenderEmail = String(r.brevo_sender_email || process.env.BREVO_SENDER_EMAIL || "noreply@cognitara.net").trim();
  const brevoSenderName = String(r.brevo_sender_name || process.env.BREVO_SENDER_NAME || "CogniTara Cloud").trim();

  const decryptedGemini = decryptSecret(r.ai_gemini_key_enc) || (process.env.GEMINI_API_KEY || "").trim();
  const decryptedGroq = decryptSecret(r.ai_groq_key_enc) || (process.env.GROQ_API_KEY || "").trim();
  const decryptedNvidia = decryptSecret(r.ai_nvidia_key_enc) || (process.env.NVIDIA_API_KEY || "").trim();
  const decryptedOpenRouter = decryptSecret(r.ai_openrouter_key_enc) || (process.env.OPENROUTER_API_KEY || "").trim();

  const rawFeeMode = String(r.paystack_fee_mode || "merchant");
  const paystackFeeMode: PaystackFeeMode =
    rawFeeMode === "customer_added" || rawFeeMode === "paystack_checkout" ? rawFeeMode : "merchant";

  const rawNotes = Array.isArray(r.desktop_release_notes_json) ? r.desktop_release_notes_json : [];
  const desktopReleaseNotes: DesktopReleaseNoteItem[] = rawNotes
    .map((item: any) => {
      if (typeof item === "string" && item.trim()) {
        return { type: "improved" as const, text: item.trim() };
      }
      if (item && typeof item === "object" && String(item.text || "").trim()) {
        const t = String(item.type || "improved").toLowerCase();
        return {
          type: (t === "new" || t === "fixed" ? t : "improved") as "new" | "improved" | "fixed",
          text: String(item.text).trim().slice(0, 260),
        };
      }
      return null;
    })
    .filter(Boolean) as DesktopReleaseNoteItem[];

  return {
    paystack_public_key: activePublic,
    paystack_secret_key: activeSecret,
    paystack_secret_masked: maskSecretKey(activeSecret),
    paystack_secret_configured: Boolean(activeSecret),
    paystack_mode: mode,

    paystack_live_public_key: livePublic,
    paystack_live_secret_key: liveSecret,
    paystack_live_secret_masked: maskSecretKey(liveSecret),
    paystack_live_configured: Boolean(liveSecret && livePublic),

    paystack_test_public_key: testPublic,
    paystack_test_secret_key: testSecret,
    paystack_test_secret_masked: maskSecretKey(testSecret),
    paystack_test_configured: Boolean(testSecret && testPublic),

    paystack_fee_mode: paystackFeeMode,
    paystack_fee_pct: Number(r.paystack_fee_pct ?? 1.5),
    paystack_fee_flat_ngn: Number(r.paystack_fee_flat_ngn ?? 100),
    paystack_fee_cap_ngn: Number(r.paystack_fee_cap_ngn ?? 2000),
    paystack_fee_flat_threshold_ngn: Number(r.paystack_fee_flat_threshold_ngn ?? 2500),
    test_mode_staff_only: Boolean(r.test_mode_staff_only),

    brevo_api_key: decryptedBrevo,
    brevo_api_key_masked: maskSecretKey(decryptedBrevo),
    brevo_configured: Boolean(decryptedBrevo),
    brevo_sender_email: brevoSenderEmail,
    brevo_sender_name: brevoSenderName,
    require_email_otp: Boolean(r.require_email_otp),
    require_hq_2fa: r.require_hq_2fa !== false,

    backup_reminder_days: Math.max(1, Math.min(365, Number(r.backup_reminder_days ?? 7) || 7)),
    default_currency: String(r.default_currency || "NGN").trim().toUpperCase(),
    maintenance_mode: Boolean(r.maintenance_mode),
    maintenance_message: String(r.maintenance_message || ""),
    min_desktop_version: String(r.min_desktop_version || "2.0.0"),
    force_desktop_update: Boolean(r.force_desktop_update),
    latest_desktop_version: String(r.latest_desktop_version || "2.9.0").trim(),
    desktop_update_message: String(r.desktop_update_message || "").trim(),
    desktop_release_notes: desktopReleaseNotes,
    global_announcement: String(r.global_announcement || ""),
    global_announcement_level: String(r.global_announcement_level || "info"),
    allow_self_signup: r.allow_self_signup !== false,
    allow_paystack_checkout: r.allow_paystack_checkout !== false,
    allow_trial_activation: r.allow_trial_activation !== false,
    free_trial_days: Math.max(1, Math.min(90, Number(r.free_trial_days ?? 7) || 7)),
    promo_banner_enabled: Boolean(r.promo_banner_enabled),
    promo_banner_event: String(r.promo_banner_event || "").trim(),
    promo_banner_text: String(r.promo_banner_text || "").trim(),
    promo_banner_code: String(r.promo_banner_code || "").trim().toUpperCase(),

    ai_provider_order: String(r.ai_provider_order || "gemini,groq,nvidia,openrouter").trim(),
    ai_gemini_key: decryptedGemini,
    ai_gemini_key_masked: maskSecretKey(decryptedGemini),
    ai_gemini_configured: Boolean(decryptedGemini),
    ai_gemini_model: String(r.ai_gemini_model || "gemini-2.5-flash").trim(),
    ai_groq_key: decryptedGroq,
    ai_groq_key_masked: maskSecretKey(decryptedGroq),
    ai_groq_configured: Boolean(decryptedGroq),
    ai_groq_model: String(r.ai_groq_model || "meta-llama/llama-4-scout-17b-16e-instruct").trim(),
    ai_nvidia_key: decryptedNvidia,
    ai_nvidia_key_masked: maskSecretKey(decryptedNvidia),
    ai_nvidia_configured: Boolean(decryptedNvidia),
    ai_nvidia_text_model: String(r.ai_nvidia_text_model || "nvidia/nemotron-3.5-lightning-30b-a3b").trim(),
    ai_nvidia_vision_model: String(r.ai_nvidia_vision_model || "nvidia/nemotron-3.5-super-vl-120b-a12b").trim(),
    ai_openrouter_key: decryptedOpenRouter,
    ai_openrouter_key_masked: maskSecretKey(decryptedOpenRouter),
    ai_openrouter_configured: Boolean(decryptedOpenRouter),
    ai_openrouter_model: String(r.ai_openrouter_model || "openrouter/free").trim(),

    updated_at: r.updated_at ? new Date(r.updated_at).toISOString() : null,
  };
}

/**
 * Computes Paystack processing fee and customer total based on the active HQ fee mode.
 */
export function computePaystackFeeBreakdown(params: {
  baseMinor: number;
  currency: string;
  settings: Pick<
    PlatformSettingsRow,
    "paystack_fee_mode" | "paystack_fee_pct" | "paystack_fee_flat_ngn" | "paystack_fee_cap_ngn" | "paystack_fee_flat_threshold_ngn"
  >;
}): {
  base_minor: number;
  added_fee_minor: number;
  charge_minor: number;
  estimated_paystack_fee_minor: number;
  fee_mode: PaystackFeeMode;
  fee_note: string;
} {
  const baseMinor = Math.max(0, Math.round(params.baseMinor));
  const cur = String(params.currency || "NGN").toUpperCase();
  const mode = params.settings.paystack_fee_mode;

  let estFeeMinor = 0;
  if (cur === "NGN") {
    const pct = Math.max(0, Number(params.settings.paystack_fee_pct || 1.5)) / 100;
    const flatMinor = Math.max(0, Number(params.settings.paystack_fee_flat_ngn ?? 100)) * 100;
    const capMinor = Math.max(0, Number(params.settings.paystack_fee_cap_ngn ?? 2000)) * 100;
    const thresholdMinor = Math.max(0, Number(params.settings.paystack_fee_flat_threshold_ngn ?? 2500)) * 100;
    const appliesFlat = baseMinor >= thresholdMinor ? flatMinor : 0;
    if (mode === "customer_added") {
      // Gross-up formula so merchant nets the full plan price after Paystack takes its cut
      const grossed = Math.ceil((baseMinor + appliesFlat) / Math.max(0.5, 1 - pct)) - baseMinor;
      estFeeMinor = capMinor > 0 ? Math.min(capMinor, Math.max(0, grossed)) : Math.max(0, grossed);
    } else {
      const raw = Math.round(baseMinor * pct) + appliesFlat;
      estFeeMinor = capMinor > 0 ? Math.min(capMinor, Math.max(0, raw)) : Math.max(0, raw);
    }
  } else {
    // International USD card (~3.9% + $1.00)
    const raw = Math.round(baseMinor * 0.039) + 100;
    estFeeMinor = Math.max(0, raw);
  }

  if (mode === "customer_added") {
    return {
      base_minor: baseMinor,
      added_fee_minor: estFeeMinor,
      charge_minor: baseMinor + estFeeMinor,
      estimated_paystack_fee_minor: estFeeMinor,
      fee_mode: mode,
      fee_note: "Processing fee added transparently before checkout",
    };
  }
  if (mode === "paystack_checkout") {
    return {
      base_minor: baseMinor,
      added_fee_minor: 0,
      charge_minor: baseMinor,
      estimated_paystack_fee_minor: estFeeMinor,
      fee_mode: mode,
      fee_note: "+ Paystack processing fee calculated at checkout",
    };
  }
  return {
    base_minor: baseMinor,
    added_fee_minor: 0,
    charge_minor: baseMinor,
    estimated_paystack_fee_minor: estFeeMinor,
    fee_mode: "merchant",
    fee_note: "No extra fees, covered by CogniTara",
  };
}

export function toPublicPlatformDirectives(s: PlatformSettingsRow) {
  return {
    maintenance_mode: s.maintenance_mode,
    maintenance_message: s.maintenance_message,
    min_desktop_version: s.min_desktop_version,
    force_desktop_update: s.force_desktop_update,
    latest_desktop_version: s.latest_desktop_version,
    desktop_update_message: s.desktop_update_message,
    desktop_release_notes: s.desktop_release_notes,
    global_announcement: s.global_announcement,
    global_announcement_level: s.global_announcement_level,
    allow_self_signup: s.allow_self_signup,
    allow_paystack_checkout: s.allow_paystack_checkout && Boolean(s.paystack_public_key && s.paystack_secret_configured),
    allow_trial_activation: s.allow_trial_activation,
    free_trial_enabled: s.allow_trial_activation,
    free_trial_days: s.free_trial_days,
    promo_banner_enabled: s.promo_banner_enabled,
    promo_banner_event: s.promo_banner_event,
    promo_banner_text: s.promo_banner_text,
    promo_banner_code: s.promo_banner_code,
    require_email_otp: s.require_email_otp && s.brevo_configured,
    paystack_public_key: s.paystack_public_key,
    paystack_mode: s.paystack_mode,
    paystack_fee_mode: s.paystack_fee_mode,
    paystack_fee_pct: s.paystack_fee_pct,
    paystack_fee_flat_ngn: s.paystack_fee_flat_ngn,
    paystack_fee_cap_ngn: s.paystack_fee_cap_ngn,
    paystack_fee_flat_threshold_ngn: s.paystack_fee_flat_threshold_ngn,
    test_mode_staff_only: s.test_mode_staff_only,
    backup_reminder_days: s.backup_reminder_days,
    default_currency: s.default_currency,
  };
}

export async function logDeveloperAudit(params: {
  actorUserId?: string | null;
  actorEmail?: string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  ipAddress?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    const sql = getSql();
    await sql`
      INSERT INTO developer_audit_logs (
        actor_user_id, actor_email, action, target_type, target_id, ip_address, details_json
      ) VALUES (
        ${params.actorUserId || null}::uuid,
        ${params.actorEmail || null},
        ${params.action},
        ${params.targetType || null},
        ${params.targetId || null},
        ${params.ipAddress || null},
        ${JSON.stringify(params.details || {})}::jsonb
      )
    `;
  } catch (err) {
    console.error("Audit log error:", err);
  }
}

export async function paystackRequest<T = any>(
  secretKey: string,
  endpoint: string,
  method: "GET" | "POST" = "GET",
  body?: Record<string, unknown>
): Promise<{ ok: boolean; status: number; data: T & { status?: boolean; message?: string } }> {
  if (!secretKey) {
    return {
      ok: false,
      status: 400,
      data: { status: false, message: "Paystack secret key is not configured yet. Add it in HQ Payment Settings." } as any,
    };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(`https://api.paystack.co${endpoint}`, {
      method,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${secretKey}`,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && Boolean(data?.status), status: res.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      data: { status: false, message: err instanceof Error ? err.message : "Could not reach Paystack API." } as any,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export interface PromoEvalResult {
  valid: boolean;
  error?: string;
  message?: string;
  promo?: Record<string, any>;
  code_type?: "discount" | "redeem";
  original_amount_minor?: number;
  discount_amount_minor?: number;
  final_amount_minor?: number;
  grant_plan?: Record<string, any> | null;
}

export async function evaluatePromoCode(params: {
  rawCode: string;
  planId?: string | null;
  currency?: string;
  schoolId?: string | null;
  email?: string | null;
}): Promise<PromoEvalResult> {
  await ensureV290Schema();
  const code = String(params.rawCode || "").trim().toUpperCase();
  if (!code) {
    return { valid: false, error: "empty_code", message: "Please enter a code." };
  }

  const sql = getSql();
  const rows = await sql`
    SELECT p.*, gp.slug AS grant_plan_slug, gp.display_name AS grant_plan_name,
           gp.duration_days AS grant_plan_duration_days, gp.plan_tier AS grant_plan_tier,
           gp.lease_days AS grant_plan_lease_days, gp.max_devices AS grant_plan_max_devices,
           gp.price_ngn_kobo AS grant_plan_price_ngn_kobo, gp.price_usd_cents AS grant_plan_price_usd_cents
    FROM promo_codes p
    LEFT JOIN plans gp ON gp.id = p.grant_plan_id
    WHERE UPPER(p.code) = ${code}
    LIMIT 1
  `;

  if (!rows.length) {
    return { valid: false, error: "code_not_found", message: "Invalid code. Check the spelling and try again." };
  }

  const promo = rows[0] as Record<string, any>;
  if (!promo.is_active) {
    return { valid: false, error: "code_inactive", message: "This code is no longer active." };
  }
  if (promo.starts_at && new Date(promo.starts_at).getTime() > Date.now()) {
    return { valid: false, error: "code_not_started", message: "This code is not active yet." };
  }
  if (promo.expires_at && new Date(promo.expires_at).getTime() <= Date.now()) {
    return { valid: false, error: "code_expired", message: "This code has expired." };
  }
  if (promo.max_uses !== null && Number(promo.uses_count) >= Number(promo.max_uses)) {
    return { valid: false, error: "code_exhausted", message: "This code has reached its redemption limit." };
  }

  if (params.schoolId && promo.per_school_limit) {
    const used = await sql`
      SELECT COUNT(*)::int AS cnt
      FROM promo_redemptions
      WHERE promo_code_id = ${promo.id}::uuid AND school_id = ${params.schoolId}::uuid
    `;
    if (Number(used[0]?.cnt || 0) >= Number(promo.per_school_limit)) {
      return { valid: false, error: "already_redeemed", message: "Your school has already used this code." };
    }
  }

  const cleanEmail = String(params.email || "").trim().toLowerCase();
  const perEmailLimit = Number(promo.per_email_limit || promo.per_school_limit || 1);
  if (cleanEmail && perEmailLimit > 0) {
    const usedByEmail = await sql`
      SELECT COUNT(*)::int AS cnt
      FROM promo_redemptions pr
      LEFT JOIN users_hq u ON u.id = pr.user_id
      WHERE pr.promo_code_id = ${promo.id}::uuid
        AND (LOWER(COALESCE(pr.buyer_email, '')) = ${cleanEmail} OR LOWER(COALESCE(u.email, '')) = ${cleanEmail})
    `;
    if (Number(usedByEmail[0]?.cnt || 0) >= perEmailLimit) {
      return { valid: false, error: "already_redeemed_email", message: "This email address has already used this code." };
    }
  }

  const currency = (params.currency || "NGN").toUpperCase();

  if (promo.code_type === "redeem") {
    const grantOrig =
      currency === "USD"
        ? Number(promo.grant_plan_price_usd_cents || 0)
        : Number(promo.grant_plan_price_ngn_kobo || 0);
    const customSec = promo.grant_duration_seconds ? Number(promo.grant_duration_seconds) : null;
    const durationDesc = customSec
      ? formatDurationHuman(customSec)
      : promo.grant_duration_days
      ? `${promo.grant_duration_days} days`
      : "";
    return {
      valid: true,
      promo,
      code_type: "redeem",
      original_amount_minor: grantOrig,
      discount_amount_minor: grantOrig,
      final_amount_minor: 0,
      grant_plan: promo.grant_plan_id
        ? {
            id: promo.grant_plan_id,
            slug: promo.grant_plan_slug,
            display_name: promo.grant_plan_name,
            duration_days: promo.grant_duration_days ?? promo.grant_plan_duration_days,
            duration_seconds: customSec,
            plan_tier: promo.grant_plan_tier || "annual",
            lease_days: promo.grant_plan_lease_days || 30,
            max_devices: promo.grant_plan_max_devices || 1,
          }
        : null,
      message: `100% Free Voucher · Grants ${promo.grant_plan_name || "CogniTara Licence"}${
        durationDesc ? ` (${durationDesc})` : ""
      }`,
    };
  }

  // Discount code path
  if (!params.planId) {
    return { valid: false, error: "plan_required", message: "Select a plan to apply this discount code." };
  }

  const applicableIds: string[] = Array.isArray(promo.applicable_plan_ids) ? promo.applicable_plan_ids : [];
  if (applicableIds.length > 0 && !applicableIds.includes(params.planId)) {
    return { valid: false, error: "plan_not_eligible", message: "This discount code does not apply to the selected plan." };
  }

  const planRows = await sql`SELECT * FROM plans WHERE id = ${params.planId}::uuid AND is_active = TRUE LIMIT 1`;
  if (!planRows.length) {
    return { valid: false, error: "plan_not_found", message: "Selected plan is unavailable." };
  }
  const plan = planRows[0] as Record<string, any>;
  const origMinor = Number(currency === "USD" ? plan.price_usd_cents : plan.price_ngn_kobo);

  const minMinor =
    currency === "USD"
      ? Number(promo.min_amount_usd_cents || 0)
      : Number(promo.min_amount_ngn_kobo || 0);
  if (minMinor > 0 && origMinor < minMinor) {
    const sym = currency === "USD" ? "$" : "₦";
    return {
      valid: false,
      error: "below_min_amount",
      message: `This code requires a minimum order of ${sym}${(minMinor / 100).toLocaleString()}.`,
    };
  }

  const val = Number(promo.discount_value || 0);
  let discountMinor = 0;

  if (promo.discount_kind === "percent") {
    discountMinor = Math.round((origMinor * Math.min(100, Math.max(0, val))) / 100);
  } else if (promo.discount_kind === "fixed_ngn" && currency === "NGN") {
    discountMinor = Math.round(val * 100);
  } else if (promo.discount_kind === "fixed_usd" && currency === "USD") {
    discountMinor = Math.round(val * 100);
  } else {
    return {
      valid: false,
      error: "currency_mismatch",
      message: `This fixed discount code only applies to ${promo.discount_kind === "fixed_usd" ? "USD" : "NGN"} checkout.`,
    };
  }

  discountMinor = Math.min(origMinor, Math.max(0, discountMinor));
  const finalMinor = Math.max(0, origMinor - discountMinor);

  return {
    valid: true,
    promo,
    code_type: "discount",
    original_amount_minor: origMinor,
    discount_amount_minor: discountMinor,
    final_amount_minor: finalMinor,
    message:
      finalMinor === 0
        ? "100% discount applied. Activate free!"
        : promo.discount_kind === "percent"
        ? `${val}% discount applied`
        : `${currency === "USD" ? "$" : "₦"}${(discountMinor / 100).toLocaleString()} discount applied`,
  };
}

/**
 * Generates and persists a real Ed25519-signed CogniTara license for a school,
 * optionally bound to a specific machine HWID right away.
 */
export async function issueSignedLicenseForSchool(params: {
  schoolId: string;
  planId: string;
  paymentId?: string | null;
  schoolNameOverride?: string | null;
  durationDaysOverride?: number | null;
  durationSecondsOverride?: number | null;
  planTierOverride?: string | null;
  bonusDays?: number;
  hwidHash?: string | null;
  displayHwid?: string | null;
  hwComponentHashes?: Record<string, string> | null;
  machineHostname?: string | null;
  osVersion?: string | null;
}): Promise<{
  license: Record<string, any>;
  signed_lease: { payload: Record<string, unknown>; ed25519_sig: string } | null;
}> {
  const sql = getSql();
  const schoolRows = await sql`SELECT id, school_name FROM schools WHERE id = ${params.schoolId}::uuid LIMIT 1`;
  if (!schoolRows.length) throw new Error("School not found.");
  const school = schoolRows[0] as Record<string, any>;
  const effectiveSchoolName =
    (params.schoolNameOverride && params.schoolNameOverride.trim().length >= 2
      ? params.schoolNameOverride.trim()
      : String(school.school_name || "School"));

  const planRows = await sql`SELECT * FROM plans WHERE id = ${params.planId}::uuid LIMIT 1`;
  if (!planRows.length) throw new Error("Plan not found.");
  const plan = planRows[0] as Record<string, any>;

  const licenseId = crypto.randomUUID();
  const licenseKey = generateLicenseKey();
  const now = new Date();
  const issuedAtIso = now.toISOString().replace(/\.\d{3}Z$/, "Z");

  let paidDurationSeconds: number | null = null;
  if (params.durationSecondsOverride !== undefined && params.durationSecondsOverride !== null && Number(params.durationSecondsOverride) > 0) {
    paidDurationSeconds = Math.max(1, Math.floor(Number(params.durationSecondsOverride)) + Math.max(0, Number(params.bonusDays || 0)) * 86400);
  } else {
    const baseDays =
      params.durationDaysOverride !== undefined ? params.durationDaysOverride : plan.duration_days;
    const totalDays = baseDays === null || baseDays === undefined ? null : Math.max(1, Number(baseDays) + Number(params.bonusDays || 0));
    paidDurationSeconds = totalDays === null ? null : Math.round(totalDays * 86400);
  }

  const expiresAtIso =
    paidDurationSeconds === null
      ? null
      : new Date(now.getTime() + paidDurationSeconds * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
  const baseLeaseSeconds = Math.max(1, Number(plan.lease_days || 30)) * 86400;
  const leaseSeconds = paidDurationSeconds !== null
    ? Math.min(baseLeaseSeconds, Math.max(1, paidDurationSeconds))
    : baseLeaseSeconds;
  const planTier = String(params.planTierOverride || plan.plan_tier || plan.billing_cycle || "annual").toLowerCase();
  const maxDevices = Math.max(1, Number(plan.max_devices || 1));

  const cleanHwid = params.hwidHash && /^[0-9a-f]{64}$/i.test(params.hwidHash) ? params.hwidHash.toLowerCase() : null;
  const leaseEnvelope = signLicenseLease({
    licenseId,
    licenseKey,
    schoolName: effectiveSchoolName,
    planTier,
    planSlug: plan.slug,
    planName: plan.display_name,
    hwidHash: cleanHwid || "0".repeat(64),
    hwComponentHashes: params.hwComponentHashes || null,
    issuedAtIso,
    expiresAtIso,
    paidDurationSeconds,
    leaseSeconds,
  });

  const status = cleanHwid ? "active" : "issued";
  const inserted = await sql`
    INSERT INTO licenses (
      id, license_key, school_id, plan_id, latest_payment_id, plan_tier, status,
      issued_at, expires_at, bonus_days_total, lease_seconds, max_activations,
      signed_lease_json, ed25519_sig
    ) VALUES (
      ${licenseId}::uuid,
      ${licenseKey},
      ${params.schoolId}::uuid,
      ${params.planId}::uuid,
      ${params.paymentId || null}::uuid,
      ${planTier},
      ${status},
      ${issuedAtIso}::timestamptz,
      ${expiresAtIso}::timestamptz,
      ${Number(params.bonusDays || 0)},
      ${leaseSeconds},
      ${maxDevices},
      ${JSON.stringify(leaseEnvelope)}::jsonb,
      ${leaseEnvelope.ed25519_sig}
    )
    RETURNING *
  `;

  if (cleanHwid) {
    await sql`
      INSERT INTO license_activations (
        license_id, hwid_hash, display_hwid, machine_hostname, os_version, hw_components_json, is_active
      ) VALUES (
        ${licenseId}::uuid,
        ${cleanHwid},
        ${params.displayHwid || `CT-HWID-${cleanHwid.slice(0, 12).toUpperCase()}`},
        ${params.machineHostname || null},
        ${params.osVersion || null},
        ${JSON.stringify(params.hwComponentHashes || {})}::jsonb,
        TRUE
      )
      ON CONFLICT DO NOTHING
    `;
  }

  return {
    license: inserted[0] as Record<string, any>,
    signed_lease: cleanHwid ? leaseEnvelope : null,
  };
}
