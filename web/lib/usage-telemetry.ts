/**
 * Automatic Feature Usage Intelligence Engine (Online Portal & Developer HQ).
 *
 * Mirrors `cognitara/services/usage_telemetry.py` 1-to-1 with all 34 canonical
 * feature keys across 6 categories, privacy-safe 8-char salted actor hashes,
 * multi-PC `source_instance_id` safe upserts, School Admin reporting, and
 * Developer HQ cross-school adoption analytics.
 */

import crypto from "node:crypto";
import { getSql } from "./db";
import { ensurePortalV221Schema } from "./portal-schema";

export interface UsageFeatureMeta {
  key: string;
  label: string;
  category: string;
  audience_role: "admin" | "teacher" | "student" | "ce_student" | "system";
  description: string;
  href: string;
}

export const FEATURE_CATALOG: UsageFeatureMeta[] = [
  // Admin Operations (14)
  {
    key: "admin_dashboard",
    label: "Admin Overview",
    category: "Admin Operations",
    audience_role: "admin",
    description: "Central command view of school exams, active students, staff, and pending approvals.",
    href: "/admin",
  },
  {
    key: "student_management",
    label: "Student Directory",
    category: "Admin Operations",
    audience_role: "admin",
    description: "Manage approved students, classes, credentials, and bulk roster updates.",
    href: "/admin/students",
  },
  {
    key: "pending_approvals",
    label: "Pending Student Approvals",
    category: "Admin Operations",
    audience_role: "admin",
    description: "Review and approve new self-registered or teacher-submitted student accounts.",
    href: "/admin/pending-students",
  },
  {
    key: "teacher_management",
    label: "Teacher Accounts",
    category: "Admin Operations",
    audience_role: "admin",
    description: "Create and manage teacher accounts, assigned classes, and form teacher roles.",
    href: "/admin/teachers",
  },
  {
    key: "exam_handover_delegation",
    label: "Exam Handover & Co-Teachers",
    category: "Admin Operations",
    audience_role: "admin",
    description: "Transfer exams when a teacher leaves or grant co-teacher and editor collaboration access.",
    href: "/admin/exams-management",
  },
  {
    key: "subject_catalog",
    label: "Course & Subject Catalog",
    category: "Admin Operations",
    audience_role: "admin",
    description: "Standardize official school subjects and departments for clean analytics and exam tagging.",
    href: "/admin/school-settings",
  },
  {
    key: "school_settings",
    label: "School Settings & Policy",
    category: "Admin Operations",
    audience_role: "admin",
    description: "Configure school profile, classes, grading scales, security profiles, and registration policies.",
    href: "/admin/school-settings",
  },
  {
    key: "school_analytics",
    label: "School Analytics",
    category: "Admin Operations",
    audience_role: "admin",
    description: "Inspect school-wide pass rates, department trends, and exam performance breakdowns.",
    href: "/admin/school-analytics",
  },
  {
    key: "class_analytics",
    label: "Class Performance Analytics",
    category: "Admin Operations",
    audience_role: "admin",
    description: "Compare subject mastery and top performers across individual classes.",
    href: "/admin/school-analytics",
  },
  {
    key: "results_export",
    label: "Results & Score Sheets",
    category: "Admin Operations",
    audience_role: "admin",
    description: "Review, filter, print, and export official examination score sheets and transcripts.",
    href: "/admin/results",
  },
  {
    key: "live_proctoring_support",
    label: "Live Proctoring & Pause Support",
    category: "Admin Operations",
    audience_role: "admin",
    description: "Monitor live exam rooms, pause or resume students, extend time, and clear warnings.",
    href: "/admin/live-support",
  },
  {
    key: "audit_logs",
    label: "System Audit Logs",
    category: "Admin Operations",
    audience_role: "admin",
    description: "Track administrative actions, policy changes, and account modifications for accountability.",
    href: "/admin/logs",
  },
  {
    key: "legacy_db_import",
    label: "Database Migration & Backup",
    category: "Admin Operations",
    audience_role: "admin",
    description: "Import historical exam databases or create verified hot SQLite backups.",
    href: "/admin/school-settings",
  },
  {
    key: "usage_insights_view",
    label: "Usage & Adoption Insights",
    category: "Admin Operations",
    audience_role: "admin",
    description: "Automatic feature adoption reporting showing top tools, dormant modules, and peak exam hours.",
    href: "/admin/usage-insights",
  },
  // Common Entrance (5)
  {
    key: "ce_studio_overview",
    label: "Common Entrance Studio",
    category: "Common Entrance",
    audience_role: "admin",
    description: "Manage entrance admissions portal settings, active entrance exams, and candidate queues.",
    href: "/admin/common-entrance",
  },
  {
    key: "ce_exam_authoring",
    label: "Common Entrance Exam Authoring",
    category: "Common Entrance",
    audience_role: "admin",
    description: "Build entrance exams, sections, comprehension passages, and entrance question banks.",
    href: "/admin/common-entrance",
  },
  {
    key: "ce_teacher_delegation",
    label: "Common Entrance Staff Delegation",
    category: "Common Entrance",
    audience_role: "admin",
    description: "Delegate tiered Common Entrance permissions to trusted teachers globally or per exam.",
    href: "/admin/common-entrance",
  },
  {
    key: "ce_applicant_admissions",
    label: "Entrance Applicant Decisions",
    category: "Common Entrance",
    audience_role: "admin",
    description: "Approve, reject, and review prospective student Common Entrance attempts and scores.",
    href: "/admin/common-entrance",
  },
  {
    key: "ce_cutoff_simulator",
    label: "Admission Cutoff Simulator",
    category: "Common Entrance",
    audience_role: "admin",
    description: "Model passing cutoff thresholds and batch admission outcomes before releasing results.",
    href: "/admin/common-entrance",
  },
  // Teacher Workflows (7)
  {
    key: "teacher_exam_authoring",
    label: "Teacher Exam & Question Builder",
    category: "Teacher Workflows",
    audience_role: "teacher",
    description: "Create exams, configure sections and passages, and author questions from the Teacher Studio.",
    href: "/teacher",
  },
  {
    key: "question_difficulty_balancing",
    label: "Balanced Question Difficulty Engine",
    category: "Teacher Workflows",
    audience_role: "teacher",
    description: "Tag question difficulty and preview fair Easy/Medium/Hard exam distribution per student.",
    href: "/teacher",
  },
  {
    key: "smart_document_importer",
    label: "Smart Document Importer",
    category: "Teacher Workflows",
    audience_role: "teacher",
    description: "Upload Word, PDF, or photo exam papers to automatically extract structured questions.",
    href: "/teacher",
  },
  {
    key: "bulk_csv_import",
    label: "Bulk CSV & JSON Question Import",
    category: "Teacher Workflows",
    audience_role: "teacher",
    description: "Import batches of exam questions from spreadsheets or JSON templates in seconds.",
    href: "/teacher",
  },
  {
    key: "teacher_student_registration",
    label: "Teacher Student Registration",
    category: "Teacher Workflows",
    audience_role: "teacher",
    description: "Allow teachers to enroll students into their assigned classes under Admin approval rules.",
    href: "/teacher/add-student",
  },
  {
    key: "teacher_live_support",
    label: "Teacher Live Exam Control",
    category: "Teacher Workflows",
    audience_role: "teacher",
    description: "Pause, resume, or assist students taking an active teacher exam in real time.",
    href: "/teacher",
  },
  {
    key: "teacher_analytics_progression",
    label: "Teacher Analytics & Progression",
    category: "Teacher Workflows",
    audience_role: "teacher",
    description: "Review item-level question difficulty, class score distributions, and student progress over time.",
    href: "/teacher/analytics",
  },
  // Student Exam Experience (3)
  {
    key: "student_exam_taking",
    label: "Student CBT Examination Room",
    category: "Student Exam Experience",
    audience_role: "student",
    description: "Students logging in, starting, navigating, and submitting timed school examinations.",
    href: "/student",
  },
  {
    key: "student_result_review",
    label: "Student Score & Answer Review",
    category: "Student Exam Experience",
    audience_role: "student",
    description: "Students viewing released exam scores, grades, and question explanations.",
    href: "/student",
  },
  {
    key: "ce_student_exam_taking",
    label: "Common Entrance Candidate Exam",
    category: "Student Exam Experience",
    audience_role: "ce_student",
    description: "Prospective applicants registering and sitting Common Entrance examinations.",
    href: "/admin/common-entrance",
  },
  // AI Copilot (4)
  {
    key: "admin_copilot",
    label: "Admin Copilot Workspace",
    category: "AI Copilot",
    audience_role: "admin",
    description: "Agentic administrative assistant for school audits, Common Entrance setup, staff handovers, and reporting.",
    href: "/admin",
  },
  {
    key: "teacher_copilot",
    label: "Teacher Copilot Workspace",
    category: "AI Copilot",
    audience_role: "teacher",
    description: "Agentic teaching assistant for drafting questions, reviewing exams, and analyzing student gaps.",
    href: "/teacher",
  },
  {
    key: "copilot_web_search",
    label: "Copilot Web Research",
    category: "AI Copilot",
    audience_role: "teacher",
    description: "Verified curriculum lookup and live educational web search inside Copilot.",
    href: "/teacher",
  },
  {
    key: "copilot_diagram_studio",
    label: "Copilot STEM Diagram Studio",
    category: "AI Copilot",
    audience_role: "teacher",
    description: "Generate crisp geometric, science, and math diagrams directly inside exam questions.",
    href: "/teacher",
  },
  // Standardized Exams (2)
  {
    key: "jamb_cbt_builder",
    label: "JAMB CBT Exam Builder",
    category: "Standardized Exams",
    audience_role: "teacher",
    description: "Assign authentic JAMB UTME full mocks, subject drills, topic tests, and custom papers from the mirrored question bank.",
    href: "/teacher/jamb-cbt",
  },
  {
    key: "jamb_cbt_exam_room",
    label: "JAMB UTME CBT Exam Room",
    category: "Standardized Exams",
    audience_role: "student",
    description: "Authentic JAMB UTME 4-subject tabbed exam room with 8-key navigation, basic calculator, and 400-point result slip.",
    href: "/student",
  },
  // Cloud & Sync (1)
  {
    key: "cloud_portal_sync",
    label: "Cloud Portal Bidirectional Sync",
    category: "Cloud & Sync",
    audience_role: "system",
    description: "Synchronize exams, results, governance rules, and rosters between Desktop Studio and Online Portal.",
    href: "/admin",
  },
];

export const FEATURE_CATALOG_BY_KEY = new Map<string, UsageFeatureMeta>(
  FEATURE_CATALOG.map((item) => [item.key, item])
);

const MAX_ACTORS_PER_ROW = 500;
const VALID_ROLES = new Set(["admin", "teacher", "student", "ce_student", "system"]);
const VALID_DEVICES = new Set(["desktop", "mobile", "tablet"]);

export function hashPortalActor(schoolId: string, role: string, actorId: string | number | null | undefined): string {
  const clean = String(actorId ?? "").trim();
  if (!clean) return "";
  if (/^[0-9a-f]{8}$/i.test(clean)) return clean.toLowerCase();
  const salt = process.env.COGNITARA_TELEMETRY_SALT || `ct-v221-${schoolId}`;
  return crypto.createHash("sha256").update(`${salt}:${role}:${clean}`).digest("hex").slice(0, 8);
}

export function detectPortalDeviceClass(userAgent?: string | null): "desktop" | "mobile" | "tablet" {
  const ua = String(userAgent || "").toLowerCase();
  if (!ua) return "desktop";
  if (/(ipad|tablet|playbook|silk)/.test(ua) || (ua.includes("android") && !ua.includes("mobile"))) {
    return "tablet";
  }
  if (/(mobile|iphone|ipod|android|blackberry|windows phone)/.test(ua)) {
    return "mobile";
  }
  return "desktop";
}

function parseActorList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x || "").trim().slice(0, 16)).filter(Boolean);
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((x) => String(x || "").trim().slice(0, 16)).filter(Boolean);
      }
    } catch {
      return [];
    }
  }
  return [];
}

function parseHourMap(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  let obj: any = raw;
  if (typeof raw === "string" && raw.trim()) {
    try {
      obj = JSON.parse(raw);
    } catch {
      return out;
    }
  }
  if (obj && typeof obj === "object" && !Array.isArray(obj)) {
    for (const [k, v] of Object.entries(obj)) {
      const hr = Number.parseInt(String(k), 10);
      const cnt = Number(v || 0);
      if (Number.isInteger(hr) && hr >= 0 && hr <= 23 && cnt > 0) {
        out[String(hr).padStart(2, "0")] = Math.floor(cnt);
      }
    }
  }
  return out;
}

function formatHourLabel(hour: number): string {
  if (hour === 0) return "12 AM";
  if (hour < 12) return `${hour} AM`;
  if (hour === 12) return "12 PM";
  return `${hour - 12} PM`;
}

/**
 * Non-blocking fire-and-forget recorder for Online Portal API routes & page beacons.
 */
export async function recordPortalFeatureUsage(params: {
  schoolId: string;
  featureKey: string;
  role?: string;
  actorId?: string | number | null;
  userAgent?: string | null;
  deviceClass?: string;
  durationMs?: number;
  isError?: boolean;
  surface?: "online" | "offline";
  sourceInstanceId?: string;
}): Promise<void> {
  try {
    const key = String(params.featureKey || "").trim();
    if (!params.schoolId || !FEATURE_CATALOG_BY_KEY.has(key)) return;
    await ensurePortalV221Schema();
    const sql = getSql();
    const now = new Date();
    const dayBucket = now.toISOString().slice(0, 10);
    const hourKey = String(now.getUTCHours()).padStart(2, "0");
    const role = VALID_ROLES.has(String(params.role || "").toLowerCase())
      ? String(params.role).toLowerCase()
      : "system";
    const surface = params.surface === "offline" ? "offline" : "online";
    const sourceInstance = String(params.sourceInstanceId || (surface === "online" ? "portal" : "local")).slice(0, 40) || "portal";
    const device = params.deviceClass && VALID_DEVICES.has(params.deviceClass.toLowerCase())
      ? params.deviceClass.toLowerCase()
      : detectPortalDeviceClass(params.userAgent);
    const dur = Math.max(0, Math.min(600_000, Math.round(Number(params.durationMs || 0))));
    const errInc = params.isError ? 1 : 0;
    const actorHash = hashPortalActor(params.schoolId, role, params.actorId);

    const existing = await sql`
      SELECT hit_count, error_count, total_duration_ms, unique_actors_json, hourly_hits_json
      FROM portal_usage_feature_daily
      WHERE school_id = ${params.schoolId}::uuid
        AND day_bucket = ${dayBucket}::date
        AND feature_key = ${key}
        AND role = ${role}
        AND surface = ${surface}
        AND source_instance_id = ${sourceInstance}
        AND device_class = ${device}
      LIMIT 1
    `;

    if (!existing.length) {
      const actors = actorHash ? [actorHash] : [];
      const hours = { [hourKey]: 1 };
      await sql`
        INSERT INTO portal_usage_feature_daily (
          school_id, day_bucket, feature_key, role, surface, source_instance_id, device_class,
          hit_count, error_count, total_duration_ms, unique_actors_json, hourly_hits_json, last_used_at, updated_at
        ) VALUES (
          ${params.schoolId}::uuid, ${dayBucket}::date, ${key}, ${role}, ${surface}, ${sourceInstance}, ${device},
          1, ${errInc}, ${dur}, ${JSON.stringify(actors)}::jsonb, ${JSON.stringify(hours)}::jsonb, NOW(), NOW()
        )
        ON CONFLICT (school_id, day_bucket, feature_key, role, surface, source_instance_id, device_class)
        DO UPDATE SET
          hit_count = portal_usage_feature_daily.hit_count + 1,
          error_count = portal_usage_feature_daily.error_count + ${errInc},
          total_duration_ms = portal_usage_feature_daily.total_duration_ms + ${dur},
          last_used_at = NOW(),
          updated_at = NOW()
      `;
    } else {
      const row = existing[0] as Record<string, any>;
      const actors = parseActorList(row.unique_actors_json);
      if (actorHash && !actors.includes(actorHash) && actors.length < MAX_ACTORS_PER_ROW) {
        actors.push(actorHash);
      }
      const hours = parseHourMap(row.hourly_hits_json);
      hours[hourKey] = (hours[hourKey] || 0) + 1;
      await sql`
        UPDATE portal_usage_feature_daily
        SET hit_count = hit_count + 1,
            error_count = error_count + ${errInc},
            total_duration_ms = total_duration_ms + ${dur},
            unique_actors_json = ${JSON.stringify(actors)}::jsonb,
            hourly_hits_json = ${JSON.stringify(hours)}::jsonb,
            last_used_at = NOW(),
            updated_at = NOW()
        WHERE school_id = ${params.schoolId}::uuid
          AND day_bucket = ${dayBucket}::date
          AND feature_key = ${key}
          AND role = ${role}
          AND surface = ${surface}
          AND source_instance_id = ${sourceInstance}
          AND device_class = ${device}
      `;
    }
  } catch {
    // Non-blocking: telemetry never breaks user requests
  }
}

export interface UsageDailyRowInput {
  day_bucket: string;
  feature_key: string;
  role?: string;
  surface?: string;
  source_instance_id?: string;
  device_class?: string;
  hit_count?: number;
  error_count?: number;
  total_duration_ms?: number;
  unique_actors_json?: unknown;
  hourly_hits_json?: unknown;
  last_used_at?: string;
}

/**
 * Multi-PC safe monotonic upsert used by Desktop telemetry push and SQLite backup sync.
 */
export async function upsertPortalUsageDailyRows(
  schoolId: string,
  rows: UsageDailyRowInput[],
  defaultSourceInstanceId = "local"
): Promise<number> {
  if (!schoolId || !Array.isArray(rows) || rows.length === 0) return 0;
  await ensurePortalV221Schema();
  const sql = getSql();
  let upserted = 0;

  for (const item of rows) {
    if (!item || typeof item !== "object") continue;
    const day = String(item.day_bucket || "").trim().slice(0, 10);
    const key = String(item.feature_key || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !FEATURE_CATALOG_BY_KEY.has(key)) continue;
    const role = VALID_ROLES.has(String(item.role || "").toLowerCase())
      ? String(item.role).toLowerCase()
      : "system";
    const surface = String(item.surface || "").toLowerCase() === "online" ? "online" : "offline";
    const inst = String(item.source_instance_id || defaultSourceInstanceId || "local").trim().slice(0, 40) || "local";
    const device = VALID_DEVICES.has(String(item.device_class || "").toLowerCase())
      ? String(item.device_class).toLowerCase()
      : "desktop";
    const hits = Math.max(0, Math.floor(Number(item.hit_count || 0)));
    const errs = Math.max(0, Math.floor(Number(item.error_count || 0)));
    const dur = Math.max(0, Math.floor(Number(item.total_duration_ms || 0)));
    const inActors = parseActorList(item.unique_actors_json).slice(0, MAX_ACTORS_PER_ROW);
    const inHours = parseHourMap(item.hourly_hits_json);
    const rawLastUsed = String(item.last_used_at || "").trim();
    const normLastUsedStr = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(rawLastUsed)
      ? `${rawLastUsed.replace(" ", "T")}Z`
      : rawLastUsed;
    const parsedLastUsed = normLastUsedStr ? new Date(normLastUsedStr) : null;
    const inLastUsedIso =
      parsedLastUsed && !Number.isNaN(parsedLastUsed.getTime())
        ? parsedLastUsed.toISOString()
        : `${day}T00:00:00.000Z`;

    const existing = await sql`
      SELECT hit_count, error_count, total_duration_ms, unique_actors_json, hourly_hits_json
      FROM portal_usage_feature_daily
      WHERE school_id = ${schoolId}::uuid
        AND day_bucket = ${day}::date
        AND feature_key = ${key}
        AND role = ${role}
        AND surface = ${surface}
        AND source_instance_id = ${inst}
        AND device_class = ${device}
      LIMIT 1
    `;

    if (!existing.length) {
      await sql`
        INSERT INTO portal_usage_feature_daily (
          school_id, day_bucket, feature_key, role, surface, source_instance_id, device_class,
          hit_count, error_count, total_duration_ms, unique_actors_json, hourly_hits_json, last_used_at, updated_at
        ) VALUES (
          ${schoolId}::uuid, ${day}::date, ${key}, ${role}, ${surface}, ${inst}, ${device},
          ${hits}, ${errs}, ${dur}, ${JSON.stringify(inActors)}::jsonb, ${JSON.stringify(inHours)}::jsonb,
          ${inLastUsedIso}::timestamptz, NOW()
        )
        ON CONFLICT (school_id, day_bucket, feature_key, role, surface, source_instance_id, device_class)
        DO UPDATE SET
          hit_count = GREATEST(portal_usage_feature_daily.hit_count, EXCLUDED.hit_count),
          error_count = GREATEST(portal_usage_feature_daily.error_count, EXCLUDED.error_count),
          total_duration_ms = GREATEST(portal_usage_feature_daily.total_duration_ms, EXCLUDED.total_duration_ms),
          last_used_at = GREATEST(portal_usage_feature_daily.last_used_at, EXCLUDED.last_used_at),
          updated_at = NOW()
      `;
    } else {
      const ex = existing[0] as Record<string, any>;
      const mergedHits = Math.max(Number(ex.hit_count || 0), hits);
      const mergedErrs = Math.max(Number(ex.error_count || 0), errs);
      const mergedDur = Math.max(Number(ex.total_duration_ms || 0), dur);
      const actorSet = Array.from(new Set([...parseActorList(ex.unique_actors_json), ...inActors])).slice(0, MAX_ACTORS_PER_ROW);
      const exHours = parseHourMap(ex.hourly_hits_json);
      for (const [hk, hv] of Object.entries(inHours)) {
        exHours[hk] = Math.max(exHours[hk] || 0, hv);
      }
      await sql`
        UPDATE portal_usage_feature_daily
        SET hit_count = ${mergedHits},
            error_count = ${mergedErrs},
            total_duration_ms = ${mergedDur},
            unique_actors_json = ${JSON.stringify(actorSet)}::jsonb,
            hourly_hits_json = ${JSON.stringify(exHours)}::jsonb,
            last_used_at = GREATEST(COALESCE(last_used_at, '1970-01-01T00:00:00Z'::timestamptz), ${inLastUsedIso}::timestamptz),
            updated_at = NOW()
        WHERE school_id = ${schoolId}::uuid
          AND day_bucket = ${day}::date
          AND feature_key = ${key}
          AND role = ${role}
          AND surface = ${surface}
          AND source_instance_id = ${inst}
          AND device_class = ${device}
      `;
    }
    upserted += 1;
  }
  return upserted;
}

/**
 * Builds the School Admin Usage & Adoption Intelligence report (matching Python 1-to-1).
 */
export async function buildPortalUsageInsightsReport(
  schoolId: string,
  windowDays = 30,
  surfaceFilter: "all" | "offline" | "online" = "all"
) {
  await ensurePortalV221Schema();
  const sql = getSql();
  const cleanWindow = [0, 7, 30, 90].includes(Number(windowDays)) ? Number(windowDays) : 30;
  const cleanSurface = surfaceFilter === "offline" || surfaceFilter === "online" ? surfaceFilter : "all";
  const cutoff =
    cleanWindow > 0
      ? new Date(Date.now() - (cleanWindow - 1) * 86_400_000).toISOString().slice(0, 10)
      : null;

  const rows = (await sql`
    SELECT day_bucket::text AS day_bucket, feature_key, role, surface, source_instance_id, device_class,
           hit_count, error_count, total_duration_ms, unique_actors_json, hourly_hits_json, last_used_at
    FROM portal_usage_feature_daily
    WHERE school_id = ${schoolId}::uuid
      AND (${cutoff}::date IS NULL OR day_bucket >= ${cutoff}::date)
      AND (${cleanSurface === "all" ? null : cleanSurface}::text IS NULL OR surface = ${cleanSurface})
  `) as Array<Record<string, any>>;

  const featAgg = new Map<
    string,
    {
      hit_count: number;
      error_count: number;
      total_duration_ms: number;
      actors: Set<string>;
      last_used_at: string;
      surfaces: Set<string>;
    }
  >();
  const roleHits: Record<string, number> = { admin: 0, teacher: 0, student: 0, ce_student: 0, system: 0 };
  const deviceHits: Record<string, number> = { desktop: 0, mobile: 0, tablet: 0 };
  const surfaceHits: Record<string, number> = { offline: 0, online: 0 };
  const hourlyTotals: number[] = Array(24).fill(0);
  const dailyTotals = new Map<string, { hits: number; errors: number }>();
  const allActors = new Set<string>();
  const activeDays = new Set<string>();
  const instances = new Set<string>();
  let totalHits = 0;
  let totalErrors = 0;

  for (const r of rows) {
    const key = String(r.feature_key || "");
    if (!FEATURE_CATALOG_BY_KEY.has(key)) continue;
    const day = String(r.day_bucket || "").slice(0, 10);
    const role = String(r.role || "system");
    const surf = String(r.surface || "online");
    const inst = String(r.source_instance_id || "portal");
    const dev = String(r.device_class || "desktop");
    const hits = Math.max(0, Number(r.hit_count || 0));
    const errs = Math.max(0, Number(r.error_count || 0));
    const dur = Math.max(0, Number(r.total_duration_ms || 0));
    const actors = parseActorList(r.unique_actors_json);
    const hmap = parseHourMap(r.hourly_hits_json);
    const lastTs = r.last_used_at ? new Date(r.last_used_at).toISOString() : "";

    if (hits <= 0 && errs <= 0) continue;
    totalHits += hits;
    totalErrors += errs;
    if (day) {
      activeDays.add(day);
      const d = dailyTotals.get(day) || { hits: 0, errors: 0 };
      d.hits += hits;
      d.errors += errs;
      dailyTotals.set(day, d);
    }
    if (inst) instances.add(inst);

    roleHits[role] = (roleHits[role] || 0) + hits;
    deviceHits[dev] = (deviceHits[dev] || 0) + hits;
    surfaceHits[surf] = (surfaceHits[surf] || 0) + hits;
    for (const a of actors) allActors.add(a);
    for (const [hk, hv] of Object.entries(hmap)) {
      const hi = Number.parseInt(hk, 10);
      if (hi >= 0 && hi <= 23) hourlyTotals[hi] += hv;
    }

    let entry = featAgg.get(key);
    if (!entry) {
      entry = {
        hit_count: 0,
        error_count: 0,
        total_duration_ms: 0,
        actors: new Set<string>(),
        last_used_at: lastTs,
        surfaces: new Set<string>(),
      };
      featAgg.set(key, entry);
    }
    entry.hit_count += hits;
    entry.error_count += errs;
    entry.total_duration_ms += dur;
    for (const a of actors) entry.actors.add(a);
    entry.surfaces.add(surf);
    if (lastTs > entry.last_used_at) entry.last_used_at = lastTs;
  }

  const usedFeatures: any[] = [];
  const rarelyUsedFeatures: any[] = [];
  const unusedFeatures: any[] = [];
  const reliabilityAlerts: any[] = [];
  const catStats = new Map<string, { category: string; total_features: number; active_features: number; total_hits: number; adoption_pct: number }>();

  for (const meta of FEATURE_CATALOG) {
    const cEntry = catStats.get(meta.category) || {
      category: meta.category,
      total_features: 0,
      active_features: 0,
      total_hits: 0,
      adoption_pct: 0,
    };
    cEntry.total_features += 1;
    catStats.set(meta.category, cEntry);

    const agg = featAgg.get(meta.key);
    if (agg && agg.hit_count > 0) {
      const hc = agg.hit_count;
      const ec = agg.error_count;
      const errRate = hc > 0 ? Math.round((ec / hc) * 1000) / 10 : 0;
      const avgMs = hc > 0 ? Math.round(agg.total_duration_ms / hc) : 0;
      const share = totalHits > 0 ? Math.round((hc / totalHits) * 1000) / 10 : 0;
      const item = {
        feature_key: meta.key,
        label: meta.label,
        category: meta.category,
        audience_role: meta.audience_role,
        description: meta.description,
        href: meta.href,
        hit_count: hc,
        error_count: ec,
        error_rate_pct: errRate,
        avg_duration_ms: avgMs,
        unique_actors: agg.actors.size,
        share_pct: share,
        last_used_at: agg.last_used_at,
        surfaces: Array.from(agg.surfaces).sort(),
      };
      usedFeatures.push(item);
      cEntry.active_features += 1;
      cEntry.total_hits += hc;
      if (hc <= 3) rarelyUsedFeatures.push(item);
      if ((hc >= 3 && errRate >= 10) || ec >= 5) {
        reliabilityAlerts.push({
          feature_key: meta.key,
          label: meta.label,
          category: meta.category,
          hit_count: hc,
          error_count: ec,
          error_rate_pct: errRate,
          detail: `${meta.label} recorded ${ec} error(s) across ${hc} actions (${errRate}%).`,
        });
      }
    } else {
      unusedFeatures.push({
        feature_key: meta.key,
        label: meta.label,
        category: meta.category,
        audience_role: meta.audience_role,
        description: meta.description,
        href: meta.href,
      });
    }
  }

  usedFeatures.sort((a, b) => b.hit_count - a.hit_count || b.unique_actors - a.unique_actors || a.label.localeCompare(b.label));
  rarelyUsedFeatures.sort((a, b) => a.hit_count - b.hit_count || a.label.localeCompare(b.label));
  reliabilityAlerts.sort((a, b) => b.error_rate_pct - a.error_rate_pct || b.error_count - a.error_count);

  const unusedByGroup: Record<string, any[]> = {};
  for (const uf of unusedFeatures) {
    if (!unusedByGroup[uf.category]) unusedByGroup[uf.category] = [];
    unusedByGroup[uf.category].push(uf);
  }

  const categoryBreakdown = Array.from(catStats.values())
    .map((c) => ({
      ...c,
      adoption_pct: c.total_features > 0 ? Math.round((c.active_features / c.total_features) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.adoption_pct - a.adoption_pct || b.total_hits - a.total_hits);

  const totalFeatures = FEATURE_CATALOG.length;
  const activeFeaturesCount = usedFeatures.length;
  const unusedFeaturesCount = unusedFeatures.length;
  const adoptionPct = totalFeatures > 0 ? Math.round((activeFeaturesCount / totalFeatures) * 1000) / 10 : 0;
  const overallErrorRatePct = totalHits > 0 ? Math.round((totalErrors / totalHits) * 1000) / 10 : 0;

  const roleBreakdown: Record<string, { hits: number; share_pct: number }> = {};
  for (const [rk, rv] of Object.entries(roleHits)) {
    roleBreakdown[rk] = {
      hits: rv,
      share_pct: totalHits > 0 ? Math.round((rv / totalHits) * 1000) / 10 : 0,
    };
  }
  const deviceMixPct: Record<string, number> = {};
  for (const [dk, dv] of Object.entries(deviceHits)) {
    deviceMixPct[dk] = totalHits > 0 ? Math.round((dv / totalHits) * 1000) / 10 : 0;
  }
  const surfacePct: Record<string, number> = {};
  for (const [sk, sv] of Object.entries(surfaceHits)) {
    surfacePct[sk] = totalHits > 0 ? Math.round((sv / totalHits) * 1000) / 10 : 0;
  }

  const peakHours = hourlyTotals.map((hits, h) => ({
    hour: String(h).padStart(2, "0"),
    label: formatHourLabel(h),
    hits,
  }));
  const peakHour = peakHours.reduce((best, cur) => (cur.hits > best.hits ? cur : best), peakHours[0]);
  const dailyTrend = Array.from(dailyTotals.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, v]) => ({ day, hits: v.hits, errors: v.errors }));

  const recommendations: string[] = [];
  const unusedKeys = new Set(unusedFeatures.map((u) => u.feature_key));
  const windowPhrase = cleanWindow > 0 ? `in the last ${cleanWindow} days` : "so far";

  if (totalHits === 0) {
    recommendations.push(
      "Automatic usage tracking is active. As administrators, teachers, and students work in CogniTara, adoption trends and dormant feature insights will populate here automatically."
    );
  } else {
    if (unusedKeys.has("smart_document_importer") && unusedKeys.has("bulk_csv_import")) {
      recommendations.push(
        `Teachers have not used Smart Document Importer or Bulk CSV Import ${windowPhrase}. Sharing these upload tools can cut exam typing time significantly.`
      );
    }
    if (unusedKeys.has("question_difficulty_balancing")) {
      recommendations.push(
        `Question Difficulty Balancing has not been configured ${windowPhrase}. Tagging Easy, Medium, and Hard items ensures every student receives a fair exam mix.`
      );
    }
    if (unusedKeys.has("subject_catalog")) {
      recommendations.push(
        "Standardizing your Course & Subject Catalog in School Settings unlocks cleaner department-level analytics and curriculum coverage reports."
      );
    }
    if (unusedKeys.has("admin_copilot") && unusedKeys.has("teacher_copilot")) {
      recommendations.push(
        `Neither Admin Copilot nor Teacher Copilot has been opened ${windowPhrase}. Staff can use Copilot to audit exams, draft questions, and run instant school health checks.`
      );
    } else if (unusedKeys.has("teacher_copilot")) {
      recommendations.push(
        `Teachers have not tried Teacher Copilot ${windowPhrase}. Introducing Copilot helps staff import papers, check question quality, and review student gaps faster.`
      );
    }
    const mobilePct = (deviceMixPct.mobile || 0) + (deviceMixPct.tablet || 0);
    if (mobilePct >= 40) {
      recommendations.push(
        `${Math.round(mobilePct)}% of tracked activity happened on mobile or tablet screens. Keep exam images compact so mobile candidates load pages quickly.`
      );
    }
    if (reliabilityAlerts.length > 0) {
      const topErr = reliabilityAlerts[0];
      recommendations.push(
        `${topErr.label} experienced a ${topErr.error_rate_pct}% error rate (${topErr.error_count} errors). Review Audit Logs or Live Support to clear staff friction.`
      );
    }
    if (rarelyUsedFeatures.length > 0) {
      const names = rarelyUsedFeatures.slice(0, 3).map((r) => r.label).join(", ");
      recommendations.push(
        `Low-habit modules tried 1 to 3 times ${windowPhrase}: ${names}. A quick 5-minute staff walkthrough can turn trial clicks into daily habits.`
      );
    }
    if (recommendations.length === 0) {
      recommendations.push(
        `Strong adoption across the school (${adoptionPct}% of modules active ${windowPhrase}). Review the unused features list below to unlock remaining workflows.`
      );
    }
  }

  return {
    window_days: cleanWindow,
    surface_filter: cleanSurface,
    generated_at: new Date().toISOString(),
    total_features: totalFeatures,
    active_features_count: activeFeaturesCount,
    rarely_used_count: rarelyUsedFeatures.length,
    unused_features_count: unusedFeaturesCount,
    adoption_pct: adoptionPct,
    total_hits: totalHits,
    total_errors: totalErrors,
    overall_error_rate_pct: overallErrorRatePct,
    unique_actors_total: allActors.size,
    active_days: activeDays.size,
    instances_count: instances.size,
    peak_hour: peakHour,
    top_features: usedFeatures,
    rarely_used_features: rarelyUsedFeatures,
    unused_features: unusedFeatures,
    unused_by_group: unusedByGroup,
    category_breakdown: categoryBreakdown,
    role_breakdown: roleBreakdown,
    device_mix: deviceHits,
    device_mix_pct: deviceMixPct,
    surface_breakdown: surfaceHits,
    surface_pct: surfacePct,
    peak_hours: peakHours,
    daily_trend: dailyTrend,
    reliability_alerts: reliabilityAlerts,
    recommendations,
  };
}

/**
 * Cross-school Developer HQ telemetry report with explicit v2.21+ reporting denominator clarity.
 */
export async function buildHqUsageTelemetryReport(windowDays = 30) {
  await ensurePortalV221Schema();
  const sql = getSql();
  const cleanWindow = [0, 7, 30, 90].includes(Number(windowDays)) ? Number(windowDays) : 30;
  const cutoff =
    cleanWindow > 0
      ? new Date(Date.now() - (cleanWindow - 1) * 86_400_000).toISOString().slice(0, 10)
      : null;

  const [schoolCountRows, usageRows] = await Promise.all([
    sql`
      SELECT COUNT(*)::int AS total_schools
      FROM schools
    `,
    sql`
      SELECT u.school_id::text AS school_id,
             COALESCE(NULLIF(TRIM(s.school_name), ''), 'Unnamed School') AS school_name,
             u.feature_key, u.role, u.surface, u.device_class,
             SUM(u.hit_count)::int AS hits,
             SUM(u.error_count)::int AS errors,
             MAX(u.last_used_at) AS last_used_at
      FROM portal_usage_feature_daily u
      LEFT JOIN schools s ON s.id = u.school_id
      WHERE (${cutoff}::date IS NULL OR u.day_bucket >= ${cutoff}::date)
      GROUP BY u.school_id, s.school_name, u.feature_key, u.role, u.surface, u.device_class
    `,
  ]);

  const totalActiveSchools = Number((schoolCountRows[0] as any)?.total_schools || 0);
  const reportingSchoolIds = new Set<string>();
  const featureStats = new Map<
    string,
    { schools: Set<string>; hits: number; errors: number; offline_hits: number; online_hits: number }
  >();
  const schoolStats = new Map<
    string,
    {
      school_id: string;
      school_name: string;
      features: Set<string>;
      total_hits: number;
      offline_hits: number;
      online_hits: number;
      last_reported_at: string;
    }
  >();

  let totalHits = 0;
  let totalErrors = 0;
  const surfaceTotals = { offline: 0, online: 0 };
  const deviceTotals = { desktop: 0, mobile: 0, tablet: 0 };

  for (const r of usageRows as Array<Record<string, any>>) {
    const sid = String(r.school_id || "");
    const key = String(r.feature_key || "");
    const hits = Math.max(0, Number(r.hits || 0));
    const errs = Math.max(0, Number(r.errors || 0));
    if (!sid || !FEATURE_CATALOG_BY_KEY.has(key) || (hits <= 0 && errs <= 0)) continue;

    reportingSchoolIds.add(sid);
    totalHits += hits;
    totalErrors += errs;
    const surf = String(r.surface || "online") === "offline" ? "offline" : "online";
    surfaceTotals[surf] += hits;
    const dev = String(r.device_class || "desktop");
    if (dev === "mobile") deviceTotals.mobile += hits;
    else if (dev === "tablet") deviceTotals.tablet += hits;
    else deviceTotals.desktop += hits;

    const fs = featureStats.get(key) || {
      schools: new Set<string>(),
      hits: 0,
      errors: 0,
      offline_hits: 0,
      online_hits: 0,
    };
    fs.schools.add(sid);
    fs.hits += hits;
    fs.errors += errs;
    if (surf === "offline") fs.offline_hits += hits;
    else fs.online_hits += hits;
    featureStats.set(key, fs);

    const lastIso = r.last_used_at ? new Date(r.last_used_at).toISOString() : "";
    const ss = schoolStats.get(sid) || {
      school_id: sid,
      school_name: String(r.school_name || "Unnamed School"),
      features: new Set<string>(),
      total_hits: 0,
      offline_hits: 0,
      online_hits: 0,
      last_reported_at: lastIso,
    };
    ss.features.add(key);
    ss.total_hits += hits;
    if (surf === "offline") ss.offline_hits += hits;
    else ss.online_hits += hits;
    if (lastIso > ss.last_reported_at) ss.last_reported_at = lastIso;
    schoolStats.set(sid, ss);
  }

  const reportingSchoolsCount = reportingSchoolIds.size;
  const denom = Math.max(1, reportingSchoolsCount);

  const features = FEATURE_CATALOG.map((meta) => {
    const fs = featureStats.get(meta.key);
    const schoolsUsing = fs ? fs.schools.size : 0;
    const hits = fs ? fs.hits : 0;
    const errors = fs ? fs.errors : 0;
    return {
      feature_key: meta.key,
      label: meta.label,
      category: meta.category,
      audience_role: meta.audience_role,
      description: meta.description,
      reporting_schools_using: schoolsUsing,
      adoption_pct_of_reporting_schools:
        reportingSchoolsCount > 0 ? Math.round((schoolsUsing / denom) * 1000) / 10 : 0,
      total_hits: hits,
      offline_hits: fs ? fs.offline_hits : 0,
      online_hits: fs ? fs.online_hits : 0,
      error_count: errors,
      error_rate_pct: hits > 0 ? Math.round((errors / hits) * 1000) / 10 : 0,
    };
  });

  const topFeatures = [...features]
    .filter((f) => f.total_hits > 0)
    .sort((a, b) => b.reporting_schools_using - a.reporting_schools_using || b.total_hits - a.total_hits);

  const zeroAdoptionFeatures = features.filter((f) => f.total_hits === 0);

  const schoolLeaderboard = Array.from(schoolStats.values())
    .map((s) => ({
      school_id: s.school_id,
      school_name: s.school_name,
      active_features_count: s.features.size,
      total_features: FEATURE_CATALOG.length,
      adoption_pct: Math.round((s.features.size / FEATURE_CATALOG.length) * 1000) / 10,
      total_hits: s.total_hits,
      offline_hits: s.offline_hits,
      online_hits: s.online_hits,
      last_reported_at: s.last_reported_at,
    }))
    .sort((a, b) => b.adoption_pct - a.adoption_pct || b.total_hits - a.total_hits)
    .slice(0, 50);

  return {
    window_days: cleanWindow,
    generated_at: new Date().toISOString(),
    reporting_schools_count: reportingSchoolsCount,
    total_active_schools_count: totalActiveSchools,
    reporting_coverage_label: `${reportingSchoolsCount} / ${totalActiveSchools}`,
    total_features: FEATURE_CATALOG.length,
    adopted_features_count: topFeatures.length,
    zero_adoption_count: zeroAdoptionFeatures.length,
    total_hits: totalHits,
    total_errors: totalErrors,
    surface_breakdown: surfaceTotals,
    surface_pct: {
      offline: totalHits > 0 ? Math.round((surfaceTotals.offline / totalHits) * 1000) / 10 : 0,
      online: totalHits > 0 ? Math.round((surfaceTotals.online / totalHits) * 1000) / 10 : 0,
    },
    device_mix: deviceTotals,
    device_mix_pct: {
      desktop: totalHits > 0 ? Math.round((deviceTotals.desktop / totalHits) * 1000) / 10 : 0,
      mobile: totalHits > 0 ? Math.round((deviceTotals.mobile / totalHits) * 1000) / 10 : 0,
      tablet: totalHits > 0 ? Math.round((deviceTotals.tablet / totalHits) * 1000) / 10 : 0,
    },
    top_features: topFeatures,
    zero_adoption_features: zeroAdoptionFeatures,
    school_leaderboard: schoolLeaderboard,
  };
}
