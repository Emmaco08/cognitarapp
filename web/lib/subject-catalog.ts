/**
 * CogniTara Admin Course / Subject Catalog Service (Postgres / Next.js mirror of subject_service.py).
 */

import { getSql } from "./db";
import { ensurePortalV221Schema } from "./portal-schema";

export const SUBJECT_DEPARTMENTS = [
  "STEM",
  "Languages",
  "Humanities",
  "Commercial",
  "Vocational",
  "General",
] as const;

export const STANDARD_SCHOOL_SUBJECTS: Array<[string, string, string]> = [
  ["Mathematics", "MTH", "STEM"],
  ["English Language", "ENG", "Languages"],
  ["Further Mathematics", "FMT", "STEM"],
  ["Physics", "PHY", "STEM"],
  ["Chemistry", "CHM", "STEM"],
  ["Biology", "BIO", "STEM"],
  ["Computer Studies", "ICT", "STEM"],
  ["Agricultural Science", "AGR", "STEM"],
  ["Basic Science", "BSC", "STEM"],
  ["Basic Technology", "BTC", "STEM"],
  ["Economics", "ECO", "Commercial"],
  ["Financial Accounting", "ACC", "Commercial"],
  ["Commerce", "COM", "Commercial"],
  ["Business Studies", "BST", "Commercial"],
  ["Government", "GOV", "Humanities"],
  ["Civic Education", "CVE", "Humanities"],
  ["Geography", "GEO", "Humanities"],
  ["Social Studies", "SOS", "Humanities"],
  ["Literature-in-English", "LIT", "Languages"],
  ["Christian Religious Studies", "CRS", "Humanities"],
  ["Islamic Religious Studies", "IRS", "Humanities"],
  ["History", "HIS", "Humanities"],
  ["French", "FRE", "Languages"],
  ["Fine Art", "ART", "Vocational"],
];

export interface PortalSubjectRow {
  local_id: number;
  sync_uid: string;
  name: string;
  code: string;
  department: string;
  active: boolean;
  display_order: number;
  exam_count?: number;
}

export function normalizeDepartment(raw: unknown): string {
  const val = String(raw || "General").trim().toLowerCase();
  for (const d of SUBJECT_DEPARTMENTS) {
    if (d.toLowerCase() === val) return d;
  }
  return "General";
}

export function normalizeSubjectCode(raw: unknown, fallbackName: string): string {
  const clean = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
  if (clean) return clean;
  const words = String(fallbackName || "")
    .trim()
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  if (!words.length) return "GEN";
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 4)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

export function slugSubjectUid(name: string): string {
  const slug =
    String(name || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "general";
  return `subj:${slug}`;
}

export async function ensurePortalSubjectsSeeded(schoolId: string): Promise<void> {
  await ensurePortalV221Schema();
  const sql = getSql();
  const existing = await sql`
    SELECT local_id, name, sync_uid FROM portal_subjects
    WHERE school_id = ${schoolId}::uuid AND deleted_at IS NULL
  `;
  const byLower = new Map<string, number>();
  const usedUids = new Set<string>();
  let maxLocal = 0;
  for (const r of existing as Record<string, any>[]) {
    const lid = Number(r.local_id || 0);
    if (lid > maxLocal) maxLocal = lid;
    byLower.set(String(r.name || "").trim().toLowerCase(), lid);
    if (r.sync_uid) usedUids.add(String(r.sync_uid));
  }

  const tagRows = await sql`
    SELECT DISTINCT TRIM(subject_tag) AS tag
    FROM portal_exams
    WHERE school_id = ${schoolId}::uuid
      AND subject_tag IS NOT NULL
      AND TRIM(subject_tag) <> ''
  `;
  const tags = (tagRows as Record<string, any>[])
    .map((r) => String(r.tag || "").trim())
    .filter(Boolean);
  if (!byLower.has("general")) tags.unshift("General");

  let nextId = Math.max(500000, maxLocal);
  let order = byLower.size + 1;

  for (const rawTag of tags) {
    const clean = rawTag.replace(/\s+/g, " ").trim().slice(0, 80);
    if (!clean || byLower.has(clean.toLowerCase())) continue;
    nextId += 1;
    let uid = slugSubjectUid(clean);
    let suffix = 2;
    while (usedUids.has(uid)) {
      uid = `${slugSubjectUid(clean)}-${suffix++}`;
    }
    const code = normalizeSubjectCode("", clean);
    await sql`
      INSERT INTO portal_subjects (
        school_id, local_id, sync_uid, name, code, department, active, display_order, deleted_at, created_at, updated_at
      ) VALUES (
        ${schoolId}::uuid, ${nextId}, ${uid}, ${clean}, ${code}, 'General', TRUE, ${order}, NULL, NOW(), NOW()
      )
      ON CONFLICT (school_id, sync_uid) DO NOTHING
    `;
    byLower.set(clean.toLowerCase(), nextId);
    usedUids.add(uid);
    order += 1;
  }
}

export async function listPortalSubjects(
  schoolId: string,
  includeInactive = false,
  withExamCounts = false
): Promise<PortalSubjectRow[]> {
  await ensurePortalSubjectsSeeded(schoolId);
  const sql = getSql();
  const rows = includeInactive
    ? await sql`
        SELECT s.local_id, s.sync_uid, s.name, s.code, s.department, s.active, s.display_order,
               ${withExamCounts}::boolean AS _wc,
               (SELECT COUNT(*)::int FROM portal_exams e
                WHERE e.school_id = s.school_id
                  AND e.deactivated = FALSE
                  AND (e.subject_local_id = s.local_id OR LOWER(TRIM(COALESCE(e.subject_tag, ''))) = LOWER(s.name))) AS exam_count
        FROM portal_subjects s
        WHERE s.school_id = ${schoolId}::uuid AND s.deleted_at IS NULL
        ORDER BY CASE WHEN LOWER(s.name) = 'general' THEN 1 ELSE 0 END, s.department ASC, s.display_order ASC, LOWER(s.name) ASC
      `
    : await sql`
        SELECT s.local_id, s.sync_uid, s.name, s.code, s.department, s.active, s.display_order,
               (SELECT COUNT(*)::int FROM portal_exams e
                WHERE e.school_id = s.school_id
                  AND e.deactivated = FALSE
                  AND (e.subject_local_id = s.local_id OR LOWER(TRIM(COALESCE(e.subject_tag, ''))) = LOWER(s.name))) AS exam_count
        FROM portal_subjects s
        WHERE s.school_id = ${schoolId}::uuid AND s.deleted_at IS NULL AND s.active = TRUE
        ORDER BY CASE WHEN LOWER(s.name) = 'general' THEN 1 ELSE 0 END, s.department ASC, s.display_order ASC, LOWER(s.name) ASC
      `;
  return (rows as Record<string, any>[]).map((r) => ({
    local_id: Number(r.local_id),
    sync_uid: String(r.sync_uid),
    name: String(r.name),
    code: String(r.code || ""),
    department: String(r.department || "General"),
    active: Boolean(r.active),
    display_order: Number(r.display_order || 0),
    exam_count: Number(r.exam_count || 0),
  }));
}

export async function resolvePortalSubject(
  schoolId: string,
  rawValue: unknown,
  opts?: { subjectLocalId?: number | null; allowArchivedLocalId?: number | null }
): Promise<PortalSubjectRow | null> {
  const all = await listPortalSubjects(schoolId, true, false);
  const active = all.filter((s) => s.active);

  if (opts?.subjectLocalId) {
    const byId = active.find((s) => s.local_id === Number(opts.subjectLocalId));
    if (byId) return byId;
    if (opts.allowArchivedLocalId && Number(opts.subjectLocalId) === Number(opts.allowArchivedLocalId)) {
      const arch = all.find((s) => s.local_id === Number(opts.subjectLocalId));
      if (arch) return arch;
    }
  }

  const clean = String(rawValue || "").replace(/\s+/g, " ").trim();
  if (!clean) return null;
  const low = clean.toLowerCase();
  const up = clean.toUpperCase();

  const byName = active.find((s) => s.name.toLowerCase() === low);
  if (byName) return byName;
  const byCode = active.find((s) => s.code && s.code.toUpperCase() === up);
  if (byCode) return byCode;

  if (opts?.allowArchivedLocalId) {
    const arch = all.find(
      (s) =>
        s.local_id === Number(opts.allowArchivedLocalId) &&
        (s.name.toLowerCase() === low || (s.code && s.code.toUpperCase() === up))
    );
    if (arch) return arch;
  }
  return null;
}
