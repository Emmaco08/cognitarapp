import {readBackup} from "./backup-transfer";
import zlib from "node:zlib";
import { getSql } from "./db";
import { ensurePortalAuthoringSchema, ensurePortalCeSchema, ensurePortalCopilotSchema, ensurePortalV221Schema } from "./portal-schema";
import { upsertPortalUsageDailyRows, UsageDailyRowInput } from "./usage-telemetry";
import {
  mergeCopilotRecordsLww,
  normalizeCategory,
  scrubMemoryContent,
  scrubSavedPrompt,
  toSyncUuid,
} from "./copilot-memory";

export interface GradingRule {
  grade_label: string;
  min_percentage: number;
  max_percentage: number;
  remark: string;
}

export const DEFAULT_GRADING_RULES: GradingRule[] = [
  { grade_label: "A1", min_percentage: 75, max_percentage: 100, remark: "Excellent" },
  { grade_label: "B2", min_percentage: 70, max_percentage: 74.99, remark: "Very Good" },
  { grade_label: "B3", min_percentage: 65, max_percentage: 69.99, remark: "Good" },
  { grade_label: "C4", min_percentage: 60, max_percentage: 64.99, remark: "Credit" },
  { grade_label: "C5", min_percentage: 55, max_percentage: 59.99, remark: "Credit" },
  { grade_label: "C6", min_percentage: 50, max_percentage: 54.99, remark: "Credit" },
  { grade_label: "D7", min_percentage: 45, max_percentage: 49.99, remark: "Pass" },
  { grade_label: "E8", min_percentage: 40, max_percentage: 44.99, remark: "Pass" },
  { grade_label: "F9", min_percentage: 0, max_percentage: 39.99, remark: "Fail" },
];

export function computePortalGrade(
  percentage: number,
  rules?: GradingRule[] | null
): { grade_label: string; grade_remark: string } {
  const list = Array.isArray(rules) && rules.length ? rules : DEFAULT_GRADING_RULES;
  const pct = Number.isFinite(percentage) ? Math.max(0, Math.min(100, percentage)) : 0;
  const sorted = [...list].sort((a, b) => Number(b.min_percentage) - Number(a.min_percentage));
  for (const r of sorted) {
    if (pct >= Number(r.min_percentage)) {
      return {
        grade_label: String(r.grade_label || ""),
        grade_remark: String(r.remark || ""),
      };
    }
  }
  const last = sorted[sorted.length - 1];
  return {
    grade_label: String(last?.grade_label || "F9"),
    grade_remark: String(last?.remark || "Fail"),
  };
}

function querySqliteTable(db: any, query: string): Record<string, any>[] {
  try {
    const res = db.exec(query);
    if (!res || !res.length) return [];
    const { columns, values } = res[0];
    return values.map((row: any[]) => {
      const obj: Record<string, any> = {};
      for (let i = 0; i < columns.length; i++) {
        obj[columns[i]] = row[i];
      }
      return obj;
    });
  } catch {
    return [];
  }
}

function parseJsonOrCsvList(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((x) => String(x || "").trim()).filter(Boolean);
  const str = String(raw).trim();
  if (!str) return [];
  if (str.startsWith("[")) {
    try {
      const parsed = JSON.parse(str);
      if (Array.isArray(parsed)) return parsed.map((x) => String(x || "").trim()).filter(Boolean);
    } catch {
      // fall through to CSV split
    }
  }
  return str
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

function maybeGunzipSqlite(rawBuf: Buffer): Buffer {
  if (rawBuf.length >= 2 && rawBuf[0] === 0x1f && rawBuf[1] === 0x8b) {
    return zlib.gunzipSync(rawBuf);
  }
  return rawBuf;
}

function normalizeSqliteUtcIso(raw: unknown, fallbackIso = "1970-01-01T00:00:00.000Z"): string {
  if (raw === null || raw === undefined) return fallbackIso;
  let s = String(raw).trim();
  if (!s) return fallbackIso;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(s)) {
    s = `${s.replace(" ", "T")}Z`;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? fallbackIso : d.toISOString();
}

let sqlJsPromise: Promise<any> | null = null;
async function loadSqlJs(): Promise<any> {
  if (!sqlJsPromise) {
    // Use the official inline-WASM build so Vercel serverless never has a missing .wasm path
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const initSqlJs = require("sql.js/dist/sql-wasm-inline.js");
    sqlJsPromise = initSqlJs();
  }
  return sqlJsPromise;
}

export interface PortalSyncSummary {
  admins: number;
  teachers: number;
  students: number;
  exams: number;
  sections: number;
  groups: number;
  questions: number;
  offlineScores: number;
  syncedAt: string;
}

/**
 * Hydrates a school's SQLite `exam.db` (raw or .db.gz) into Neon Postgres `portal_*` tables
 * in fast batched `jsonb_to_recordset` upserts so it finishes in < 1.5s on Free Vercel Hobby.
 * Preserves any unsynced online-authored exams/questions and online student attempts.
 */
export async function syncSqliteBufferToOnlinePortal(params: {
  schoolId: string;
  rawOrGzipBuffer: Buffer;
  sourceBackupId?: string | null;
}): Promise<PortalSyncSummary> {
  const sqliteBuf = maybeGunzipSqlite(params.rawOrGzipBuffer);
  if (sqliteBuf.length < 100 || sqliteBuf.subarray(0, 15).toString("ascii") !== "SQLite format 3") {
    throw new Error("The backup file is not a valid SQLite exam.db database.");
  }

  await ensurePortalAuthoringSchema();
  await ensurePortalCeSchema();
  await ensurePortalV221Schema();
  const SQL = await loadSqlJs();
  const db = new SQL.Database(new Uint8Array(sqliteBuf));
  const sql = getSql();
  const schoolId = params.schoolId;

  try {
    // 1. School settings, classes & grading rules
    const settingsRows = querySqliteTable(db, "SELECT * FROM school_settings WHERE id = 1 LIMIT 1");
    const sRow = settingsRows[0] || {};
    const classRows = querySqliteTable(
      db,
      "SELECT name, level_category, display_order FROM classes WHERE COALESCE(active, 1) = 1 ORDER BY display_order ASC, name ASC"
    );
    const activeSchemeId = Number(sRow.active_grading_scheme_id || 1);
    let gradingRows = querySqliteTable(
      db,
      `SELECT grade_label, min_percentage, max_percentage, remark FROM grading_scheme_rules WHERE scheme_id = ${Number.isFinite(activeSchemeId) ? activeSchemeId : 1} ORDER BY min_percentage DESC`
    );
    if (!gradingRows.length) {
      gradingRows = querySqliteTable(
        db,
        "SELECT grade_label, min_percentage, max_percentage, remark FROM grading_scheme_rules ORDER BY scheme_id ASC, min_percentage DESC LIMIT 12"
      );
    }

    const classesList = classRows.map((c) => String(c.name || "").trim()).filter(Boolean);
    const gradingRules: GradingRule[] = gradingRows.length
      ? gradingRows.map((g) => ({
          grade_label: String(g.grade_label || ""),
          min_percentage: Number(g.min_percentage || 0),
          max_percentage: Number(g.max_percentage || 100),
          remark: String(g.remark || ""),
        }))
      : DEFAULT_GRADING_RULES;

    const rawRegMode = String(sRow.teacher_student_registration_mode || "disabled").trim().toLowerCase();
    const regMode = ["disabled", "pending_approval", "direct_approve"].includes(rawRegMode) ? rawRegMode : "disabled";
    const sRowUpdatedAt = normalizeSqliteUtcIso(sRow.updated_at, "1970-01-01T00:00:00.000Z");

    await sql`
      INSERT INTO portal_school_settings (
        school_id, school_name, school_motto, school_address, school_phone, school_email,
        academic_session, current_term,
        default_result_visibility, allow_teacher_release, allow_student_review,
        anti_cheating_profile, max_warnings, teacher_student_registration_mode,
        classes_json, grading_rules_json, updated_at
      ) VALUES (
        ${schoolId}::uuid,
        ${String(sRow.school_name || "CogniTara School").slice(0, 160)},
        ${String(sRow.school_motto || "").slice(0, 240)},
        ${String(sRow.school_address || sRow.address || "").slice(0, 240)},
        ${String(sRow.school_phone || sRow.phone || "").slice(0, 80)},
        ${String(sRow.school_email || sRow.email || "").slice(0, 160)},
        ${String(sRow.academic_session || "2026/2027").slice(0, 40)},
        ${String(sRow.current_term || "First Term").slice(0, 40)},
        ${String(sRow.default_result_visibility || "immediate")},
        ${Boolean(sRow.allow_teacher_release ?? 1)},
        ${Boolean(sRow.allow_student_review ?? 1)},
        ${String(sRow.anti_cheating_profile || "medium")},
        ${Math.max(1, Math.min(20, Number(sRow.max_warnings || 5)))},
        ${regMode},
        ${JSON.stringify(classesList)}::jsonb,
        ${JSON.stringify(gradingRules)}::jsonb,
        ${sRowUpdatedAt}::timestamptz
      )
      ON CONFLICT (school_id) DO UPDATE SET
        school_name = EXCLUDED.school_name,
        school_motto = EXCLUDED.school_motto,
        school_address = COALESCE(NULLIF(EXCLUDED.school_address, ''), portal_school_settings.school_address),
        school_phone = COALESCE(NULLIF(EXCLUDED.school_phone, ''), portal_school_settings.school_phone),
        school_email = COALESCE(NULLIF(EXCLUDED.school_email, ''), portal_school_settings.school_email),
        academic_session = EXCLUDED.academic_session,
        current_term = EXCLUDED.current_term,
        default_result_visibility = EXCLUDED.default_result_visibility,
        allow_teacher_release = EXCLUDED.allow_teacher_release,
        allow_student_review = EXCLUDED.allow_student_review,
        anti_cheating_profile = EXCLUDED.anti_cheating_profile,
        max_warnings = EXCLUDED.max_warnings,
        teacher_student_registration_mode = CASE
          WHEN EXCLUDED.updated_at >= portal_school_settings.updated_at THEN EXCLUDED.teacher_student_registration_mode
          ELSE portal_school_settings.teacher_student_registration_mode
        END,
        classes_json = EXCLUDED.classes_json,
        grading_rules_json = EXCLUDED.grading_rules_json,
        updated_at = GREATEST(portal_school_settings.updated_at, EXCLUDED.updated_at)
    `;

    // 2. Admins (exact Werkzeug hashes from offline exam.db + individual full_name/is_superadmin/photo)
    const adminPragma = querySqliteTable(db, "PRAGMA table_info(admin)");
    const adminColSet = new Set(adminPragma.map((c) => String(c.name || "").trim()));
    const adminSelectCols = ["id", "username", "password"];
    if (adminColSet.has("full_name")) adminSelectCols.push("full_name");
    if (adminColSet.has("is_superadmin")) adminSelectCols.push("is_superadmin");
    if (adminColSet.has("photo")) adminSelectCols.push("photo");

    const adminRows = querySqliteTable(db, `SELECT ${adminSelectCols.join(", ")} FROM admin ORDER BY id ASC`);
    let cleanAdmins = adminRows
      .filter((a) => a.username && a.password)
      .map((a) => {
        const rawPhoto = adminColSet.has("photo") ? String(a.photo || "").trim() : "";
        return {
          local_id: Number(a.id),
          username: String(a.username).trim(),
          password_hash: String(a.password),
          full_name: adminColSet.has("full_name") ? String(a.full_name || "").trim() : "",
          is_superadmin: adminColSet.has("is_superadmin") ? Boolean(Number(a.is_superadmin || 0) === 1) : false,
          photo: rawPhoto.startsWith("data:image/") ? rawPhoto : "",
        };
      });

    // If older SQLite build lacked `is_superadmin` (or zero rows marked), infer the single primary superadmin
    if (cleanAdmins.length > 0 && !cleanAdmins.some((a) => a.is_superadmin)) {
      const recRows = querySqliteTable(db, "SELECT admin_id FROM admin_recovery_codes ORDER BY id ASC LIMIT 1");
      const recAdminId = recRows.length ? Number(recRows[0].admin_id || 0) : 0;
      let superIdx = recAdminId > 0 ? cleanAdmins.findIndex((a) => a.local_id === recAdminId) : -1;
      if (superIdx === -1) {
        superIdx = cleanAdmins.findIndex((a) => a.username.toLowerCase() === "superadmin");
      }
      if (superIdx === -1) {
        superIdx = 0;
      }
      cleanAdmins = cleanAdmins.map((a, idx) => ({ ...a, is_superadmin: idx === superIdx }));
    }

    // Preserve any existing cloud data-URL photos and online-created co-admins not yet pulled to desktop
    const existingCloudAdmins = (await sql`
      SELECT local_id, username, photo, is_superadmin, created_online
      FROM portal_admins
      WHERE school_id = ${schoolId}::uuid
    `) as Array<Record<string, any>>;
    const existingAdminPhotoByUname = new Map<string, string>();
    for (const ea of existingCloudAdmins) {
      const ph = String(ea.photo || "").trim();
      const un = String(ea.username || "").trim().toLowerCase();
      if (un && ph.startsWith("data:image/")) {
        existingAdminPhotoByUname.set(un, ph);
      }
    }
    cleanAdmins = cleanAdmins.map((a) => ({
      ...a,
      photo: a.photo || existingAdminPhotoByUname.get(a.username.toLowerCase()) || "",
    }));

    if (cleanAdmins.length) {
      const desktopAdminUsernamesLower = cleanAdmins.map((a) => a.username.toLowerCase());
      const desktopAdminLocalIds = cleanAdmins.map((a) => a.local_id);
      // Remove stale desktop-origin admin rows AND any online-created rows now promoted into desktop SQLite,
      // while strictly keeping unsynced `created_online = TRUE` co-admins intact!
      await sql`
        DELETE FROM portal_admins
        WHERE school_id = ${schoolId}::uuid
          AND (
            (created_online = FALSE AND NOT (local_id = ANY(${desktopAdminLocalIds}::int[])))
            OR (LOWER(username) = ANY(${desktopAdminUsernamesLower}::text[]) AND NOT (local_id = ANY(${desktopAdminLocalIds}::int[])))
          )
      `;
      await sql`
        INSERT INTO portal_admins (
          school_id, local_id, username, password_hash, full_name, is_superadmin, photo, created_online, updated_at
        )
        SELECT
          ${schoolId}::uuid, x.local_id, x.username, x.password_hash,
          COALESCE(x.full_name, ''), COALESCE(x.is_superadmin, FALSE), COALESCE(x.photo, ''), FALSE, NOW()
        FROM jsonb_to_recordset(${JSON.stringify(cleanAdmins)}::jsonb)
          AS x(
            local_id int, username text, password_hash text,
            full_name text, is_superadmin boolean, photo text
          )
        ON CONFLICT (school_id, local_id) DO UPDATE SET
          username = EXCLUDED.username,
          password_hash = EXCLUDED.password_hash,
          full_name = EXCLUDED.full_name,
          is_superadmin = EXCLUDED.is_superadmin,
          photo = COALESCE(NULLIF(EXCLUDED.photo, ''), portal_admins.photo),
          created_online = FALSE,
          updated_at = NOW()
      `;
    }

    // 3. Teachers + class assignments
    const teacherRows = querySqliteTable(db, "SELECT * FROM teachers");
    const tcaRows = querySqliteTable(db, "SELECT teacher_id, class_name, specialisation FROM teacher_class_assignments");
    const tcaMap = new Map<number, { classes: Set<string>; specs: Set<string>; byClass: Record<string, Set<string>> }>();
    for (const row of tcaRows) {
      const tid = Number(row.teacher_id);
      if (!tcaMap.has(tid)) tcaMap.set(tid, { classes: new Set(), specs: new Set(), byClass: {} });
      const entry = tcaMap.get(tid)!;
      const cName = row.class_name ? String(row.class_name).trim() : "";
      const sName = row.specialisation ? String(row.specialisation).trim() : "";
      if (cName) {
        entry.classes.add(cName);
        if (!entry.byClass[cName]) entry.byClass[cName] = new Set();
        entry.byClass[cName].add(sName || "General");
      }
      if (sName) entry.specs.add(sName);
    }

    const cleanTeachers = teacherRows
      .filter((t) => t.username && t.password)
      .map((t) => {
        const tid = Number(t.id);
        const clsSet = new Set<string>([
          ...parseJsonOrCsvList(t.classes),
          ...parseJsonOrCsvList(t.teaching_classes),
          ...(t.class ? [String(t.class).trim()] : []),
          ...(tcaMap.get(tid)?.classes || []),
        ]);
        const specSet = new Set<string>([
          ...parseJsonOrCsvList(t.specialisations),
          ...(tcaMap.get(tid)?.specs || []),
        ]);
        const byClassObj: Record<string, string[]> = {};
        const rawByClass = tcaMap.get(tid)?.byClass || {};
        for (const [k, v] of Object.entries(rawByClass)) {
          byClassObj[k] = Array.from(v);
        }
        return {
          local_id: tid,
          username: String(t.username).trim(),
          password_hash: String(t.password),
          full_name: String(t.full_name || t.username || "").trim(),
          primary_class: String(t.class || "").trim(),
          classes_json: Array.from(clsSet),
          specialisations_json: Array.from(specSet),
          specialisations_by_class_json: byClassObj,
          class_teacher_of: String(t.class_teacher_of || "").trim(),
        };
      });

    const existingPortalTeachers = (await sql`
      SELECT local_id, username
      FROM portal_teachers
      WHERE school_id = ${schoolId}::uuid
    `) as Array<Record<string, any>>;
    const existingTeacherByUname = new Map<string, number>();
    for (const row of existingPortalTeachers) {
      const uLow = String(row.username || "").trim().toLowerCase();
      const lid = Number(row.local_id || 0);
      if (uLow && lid > 0) existingTeacherByUname.set(uLow, lid);
    }
    for (const t of cleanTeachers) {
      const uLow = String(t.username || "").trim().toLowerCase();
      const prevLid = existingTeacherByUname.get(uLow);
      if (prevLid && prevLid !== t.local_id) {
        await sql`
          UPDATE portal_exams
          SET teacher_local_id = ${t.local_id}
          WHERE school_id = ${schoolId}::uuid AND teacher_local_id = ${prevLid}
        `;
        await sql`
          DELETE FROM portal_teachers
          WHERE school_id = ${schoolId}::uuid AND local_id = ${prevLid}
        `;
        existingTeacherByUname.set(uLow, t.local_id);
      }
    }

    for (const batch of chunkArray(cleanTeachers, 250)) {
      await sql`
        INSERT INTO portal_teachers (
          school_id, local_id, username, password_hash, full_name,
          primary_class, classes_json, specialisations_json, specialisations_by_class_json,
          class_teacher_of, created_online, updated_at
        )
        SELECT
          ${schoolId}::uuid, x.local_id, x.username, x.password_hash, x.full_name,
          x.primary_class, x.classes_json, x.specialisations_json, x.specialisations_by_class_json,
          x.class_teacher_of, FALSE, NOW()
        FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb)
          AS x(
            local_id int, username text, password_hash text, full_name text,
            primary_class text, classes_json jsonb, specialisations_json jsonb,
            specialisations_by_class_json jsonb, class_teacher_of text
          )
        ON CONFLICT (school_id, local_id) DO UPDATE SET
          username = EXCLUDED.username,
          password_hash = EXCLUDED.password_hash,
          full_name = EXCLUDED.full_name,
          primary_class = EXCLUDED.primary_class,
          classes_json = EXCLUDED.classes_json,
          specialisations_json = EXCLUDED.specialisations_json,
          specialisations_by_class_json = EXCLUDED.specialisations_by_class_json,
          class_teacher_of = EXCLUDED.class_teacher_of,
          updated_at = NOW()
      `;
    }

    // 4. Students + pending_registrations bridge (username-reconciled, collision-safe, preserving registered_by_* provenance)
    const existingPortalStudents = (await sql`
      SELECT local_id, username, status, created_online
      FROM portal_students
      WHERE school_id = ${schoolId}::uuid
    `) as Array<Record<string, any>>;
    const existingStuByUname = new Map<string, { local_id: number; status: string; created_online: boolean }>();
    const usedStudentIds = new Set<number>();
    for (const row of existingPortalStudents) {
      const lid = Number(row.local_id || 0);
      if (lid > 0) usedStudentIds.add(lid);
      const uLow = String(row.username || "").trim().toLowerCase();
      if (uLow) {
        existingStuByUname.set(uLow, {
          local_id: lid,
          status: String(row.status || "approved").trim().toLowerCase(),
          created_online: Boolean(row.created_online),
        });
      }
    }

    const studentRows = querySqliteTable(db, "SELECT * FROM students");
    const approvedLower = new Set<string>();
    const cleanStudents = studentRows
      .filter((st) => st.username && st.password)
      .map((st) => {
        const uname = String(st.username).trim();
        const lid = Number(st.id);
        approvedLower.add(uname.toLowerCase());
        usedStudentIds.add(lid);
        return {
          local_id: lid,
          username: uname,
          password_hash: String(st.password),
          full_name: String(st.full_name || st.username || "").trim(),
          email: String(st.email || "").trim(),
          student_class: String(st.class || "").trim(),
          specialisation: String(st.specialisation || "").trim(),
          status: String(st.status || "approved").trim().toLowerCase() || "approved",
          registered_by_role: String(st.registered_by_role || "admin").trim().toLowerCase() || "admin",
          registered_by_teacher_id: st.registered_by_teacher_id != null ? Number(st.registered_by_teacher_id) : null,
          registered_by_name: String(st.registered_by_name || "").trim(),
        };
      });

    // Reconcile any existing portal_students row with same LOWER(username) but different local_id (e.g., created online or stale pending)
    for (const st of cleanStudents) {
      const uLow = st.username.toLowerCase();
      const ex = existingStuByUname.get(uLow);
      if (ex && ex.local_id !== st.local_id) {
        await sql`
          UPDATE portal_attempts
          SET student_local_id = ${st.local_id}
          WHERE school_id = ${schoolId}::uuid
            AND student_local_id = ${ex.local_id}
            AND NOT EXISTS (
              SELECT 1 FROM portal_attempts pa2
              WHERE pa2.school_id = portal_attempts.school_id
                AND pa2.exam_local_id = portal_attempts.exam_local_id
                AND pa2.student_local_id = ${st.local_id}
            )
        `;
        await sql`
          DELETE FROM portal_students
          WHERE school_id = ${schoolId}::uuid AND local_id = ${ex.local_id}
        `;
        existingStuByUname.set(uLow, {
          local_id: st.local_id,
          status: st.status,
          created_online: false,
        });
      }
    }

    const pendingRows = querySqliteTable(db, "SELECT * FROM pending_registrations WHERE COALESCE(status, 'pending') = 'pending'");
    const seenPendingUname = new Set<string>();
    for (const pr of pendingRows) {
      const uname = String(pr.username || "").trim();
      const uLow = uname.toLowerCase();
      if (!uname || !pr.password || approvedLower.has(uLow) || seenPendingUname.has(uLow)) continue;
      seenPendingUname.add(uLow);
      const ex = existingStuByUname.get(uLow);
      if (ex && ex.status === "approved") continue;
      let targetLid: number;
      if (ex && ex.status === "pending") {
        targetLid = ex.local_id;
      } else {
        targetLid = 900000 + Number(pr.id || 0);
        while (usedStudentIds.has(targetLid)) {
          targetLid += 1;
        }
        usedStudentIds.add(targetLid);
      }
      cleanStudents.push({
        local_id: targetLid,
        username: uname,
        password_hash: String(pr.password),
        full_name: String(pr.full_name || uname).trim(),
        email: String(pr.email || "").trim(),
        student_class: String(pr.class || "").trim(),
        specialisation: String(pr.specialisation || "General").trim(),
        status: "pending",
        registered_by_role: String(pr.registered_by_role || "self").trim().toLowerCase() || "self",
        registered_by_teacher_id: pr.registered_by_teacher_id != null ? Number(pr.registered_by_teacher_id) : null,
        registered_by_name: String(pr.registered_by_name || "").trim(),
      });
    }

    for (const batch of chunkArray(cleanStudents, 300)) {
      await sql`
        INSERT INTO portal_students (
          school_id, local_id, username, password_hash, full_name,
          email, student_class, specialisation, status,
          registered_by_role, registered_by_teacher_id, registered_by_name,
          created_online, updated_at
        )
        SELECT
          ${schoolId}::uuid, x.local_id, x.username, x.password_hash, x.full_name,
          x.email, x.student_class, x.specialisation, x.status,
          x.registered_by_role, x.registered_by_teacher_id, x.registered_by_name,
          FALSE, NOW()
        FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb)
          AS x(
            local_id int, username text, password_hash text, full_name text,
            email text, student_class text, specialisation text, status text,
            registered_by_role text, registered_by_teacher_id int, registered_by_name text
          )
        ON CONFLICT (school_id, local_id) DO UPDATE SET
          username = EXCLUDED.username,
          password_hash = EXCLUDED.password_hash,
          full_name = EXCLUDED.full_name,
          email = EXCLUDED.email,
          student_class = EXCLUDED.student_class,
          specialisation = EXCLUDED.specialisation,
          status = EXCLUDED.status,
          registered_by_role = EXCLUDED.registered_by_role,
          registered_by_teacher_id = EXCLUDED.registered_by_teacher_id,
          registered_by_name = EXCLUDED.registered_by_name,
          updated_at = NOW()
      `;
    }

    // 4b. Subjects catalog BEFORE exams so portal_exams.subject_local_id & renamed subject_tag stay consistent
    const desktopSubjectIdToPortalLocalId = new Map<number, number>();
    const portalSubjectNameByLocalId = new Map<number, string>();
    const portalSubjectLocalIdByNameLower = new Map<string, number>();
    try {
      const existingPortalSubjects = (await sql`
        SELECT id, local_id, sync_uid, name, updated_at
        FROM portal_subjects
        WHERE school_id = ${schoolId}::uuid
      `) as Array<Record<string, any>>;
      const byUid = new Map<string, Record<string, any>>();
      const byNameLow = new Map<string, Record<string, any>>();
      const usedSubjIds = new Set<number>();
      let maxSubjId = 500000;
      for (const row of existingPortalSubjects) {
        const lid = Number(row.local_id || 0);
        if (lid > 0) {
          usedSubjIds.add(lid);
          if (lid > maxSubjId) maxSubjId = lid;
        }
        const uid = String(row.sync_uid || "").trim();
        const nm = String(row.name || "").trim();
        if (uid) byUid.set(uid, row);
        if (nm) {
          byNameLow.set(nm.toLowerCase(), row);
          if (lid > 0) {
            portalSubjectNameByLocalId.set(lid, nm);
            portalSubjectLocalIdByNameLower.set(nm.toLowerCase(), lid);
          }
        }
      }

      const deskSubjects = querySqliteTable(db, "SELECT * FROM subjects");
      for (const sj of deskSubjects) {
        const suid = String(sj.sync_uid || "").trim();
        const sname = String(sj.name || "").trim().slice(0, 120);
        const deskId = Number(sj.id || 0);
        if (!suid || !sname || deskId <= 0) continue;
        const updIso = normalizeSqliteUtcIso(sj.updated_at, "1970-01-01T00:00:00.000Z");
        const delIso = sj.deleted_at ? normalizeSqliteUtcIso(sj.deleted_at, updIso) : null;
        const code = String(sj.code || "").trim().slice(0, 24);
        const dept = String(sj.department || "General").trim().slice(0, 60) || "General";
        const isActive = delIso ? false : Boolean(Number(sj.active ?? 1));
        const dispOrd = Number(sj.display_order || 0);

        const existingRow = byUid.get(suid) || byNameLow.get(sname.toLowerCase()) || null;
        if (existingRow) {
          const portalLid = Number(existingRow.local_id);
          desktopSubjectIdToPortalLocalId.set(deskId, portalLid);
          const existingUpdMs = existingRow.updated_at ? new Date(String(existingRow.updated_at)).getTime() : 0;
          const incomingUpdMs = new Date(updIso).getTime();
          if (incomingUpdMs >= existingUpdMs) {
            const oldName = String(existingRow.name || "").trim();
            await sql`
              UPDATE portal_subjects
              SET sync_uid = ${suid},
                  name = ${sname},
                  code = ${code},
                  department = ${dept},
                  active = ${isActive},
                  display_order = ${dispOrd},
                  deleted_at = ${delIso}::timestamptz,
                  updated_at = ${updIso}::timestamptz
              WHERE school_id = ${schoolId}::uuid AND id = ${Number(existingRow.id)}
            `;
            if (oldName && oldName.toLowerCase() !== sname.toLowerCase() && !delIso) {
              await sql`
                UPDATE portal_exams
                SET subject_tag = ${sname}, subject_local_id = ${portalLid}, updated_at = NOW()
                WHERE school_id = ${schoolId}::uuid
                  AND (subject_local_id = ${portalLid} OR LOWER(TRIM(COALESCE(subject_tag, ''))) = LOWER(${oldName}))
              `;
            }
            portalSubjectNameByLocalId.set(portalLid, sname);
            portalSubjectLocalIdByNameLower.set(sname.toLowerCase(), portalLid);
            byUid.set(suid, { ...existingRow, sync_uid: suid, name: sname, updated_at: updIso });
            byNameLow.set(sname.toLowerCase(), { ...existingRow, sync_uid: suid, name: sname, updated_at: updIso });
          } else {
            const keepName = String(existingRow.name || sname).trim();
            portalSubjectNameByLocalId.set(portalLid, keepName);
            portalSubjectLocalIdByNameLower.set(keepName.toLowerCase(), portalLid);
          }
        } else {
          let targetLid = deskId;
          if (usedSubjIds.has(targetLid)) {
            maxSubjId += 1;
            targetLid = maxSubjId;
          }
          usedSubjIds.add(targetLid);
          await sql`
            INSERT INTO portal_subjects (
              school_id, local_id, sync_uid, name, code, department, active, display_order, deleted_at, updated_at
            ) VALUES (
              ${schoolId}::uuid, ${targetLid}, ${suid}, ${sname}, ${code}, ${dept}, ${isActive}, ${dispOrd},
              ${delIso}::timestamptz, ${updIso}::timestamptz
            )
            ON CONFLICT (school_id, sync_uid) DO UPDATE SET
              name = EXCLUDED.name,
              code = EXCLUDED.code,
              department = EXCLUDED.department,
              active = EXCLUDED.active,
              display_order = EXCLUDED.display_order,
              deleted_at = EXCLUDED.deleted_at,
              updated_at = EXCLUDED.updated_at
            WHERE EXCLUDED.updated_at >= portal_subjects.updated_at
          `;
          desktopSubjectIdToPortalLocalId.set(deskId, targetLid);
          portalSubjectNameByLocalId.set(targetLid, sname);
          portalSubjectLocalIdByNameLower.set(sname.toLowerCase(), targetLid);
          byUid.set(suid, { local_id: targetLid, sync_uid: suid, name: sname, updated_at: updIso });
          byNameLow.set(sname.toLowerCase(), { local_id: targetLid, sync_uid: suid, name: sname, updated_at: updIso });
        }
      }
    } catch (err) {
      console.error("[portal-sync] subjects sync error:", err);
    }

    // 5. Exams (preserve created_online = TRUE exams!)
    const examRows = querySqliteTable(db, "SELECT * FROM exams");
    const cleanExams = examRows
      .filter((ex) => ex.id != null && ex.name)
      .map((ex) => {
        const dMode = String(ex.difficulty_balance_mode || "balanced_auto").trim().toLowerCase();
        const rawSubjTag = String(ex.subject_tag || "").trim();
        const mappedSubjLid =
          ex.subject_id != null && desktopSubjectIdToPortalLocalId.has(Number(ex.subject_id))
            ? desktopSubjectIdToPortalLocalId.get(Number(ex.subject_id))!
            : rawSubjTag && portalSubjectLocalIdByNameLower.has(rawSubjTag.toLowerCase())
              ? portalSubjectLocalIdByNameLower.get(rawSubjTag.toLowerCase())!
              : ex.subject_id != null
                ? Number(ex.subject_id)
                : null;
        const canonicalSubjTag =
          mappedSubjLid != null && portalSubjectNameByLocalId.has(mappedSubjLid)
            ? portalSubjectNameByLocalId.get(mappedSubjLid)!
            : rawSubjTag;
        let stdCfgObj: Record<string, unknown> = {};
        if (ex.std_config_json) {
          try {
            const parsed = typeof ex.std_config_json === "string" ? JSON.parse(ex.std_config_json) : ex.std_config_json;
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
              stdCfgObj = parsed as Record<string, unknown>;
            }
          } catch {
            stdCfgObj = {};
          }
        }
        return {
          local_id: Number(ex.id),
          name: String(ex.name).trim(),
          exam_class: String(ex.class || "").trim(),
          duration: Math.max(1, Number(ex.duration || 30)),
          active: Boolean(Number(ex.active || 0)),
          teacher_local_id: ex.teacher_id != null ? Number(ex.teacher_id) : null,
          specialisation: String(ex.specialisation || ex.specialisation_tag || "").trim(),
          subject_tag: canonicalSubjTag,
          subject_local_id: mappedSubjLid,
          max_warnings: Math.max(1, Number(ex.max_warnings || 5)),
          calculator_type: String(ex.calculator_type || "none").trim().toLowerCase() || "none",
          deactivated: Boolean(Number(ex.deactivated || 0)),
          result_release_policy: String(ex.result_release_policy || "immediate").trim() || "immediate",
          results_released: ex.results_released == null ? true : Boolean(Number(ex.results_released)),
          anti_cheating_profile: String(ex.anti_cheating_profile || "medium").trim() || "medium",
          difficulty_balance_mode: ["balanced_auto", "custom_mix", "off"].includes(dMode) ? dMode : "balanced_auto",
          difficulty_mix_easy: Math.max(0, Math.min(100, Number(ex.difficulty_mix_easy ?? 30))),
          difficulty_mix_medium: Math.max(0, Math.min(100, Number(ex.difficulty_mix_medium ?? 50))),
          difficulty_mix_hard: Math.max(0, Math.min(100, Number(ex.difficulty_mix_hard ?? 20))),
          exam_body: String(ex.exam_body || "").trim().toLowerCase(),
          std_config_json: stdCfgObj,
        };
      });

    for (const batch of chunkArray(cleanExams, 250)) {
      await sql`
        INSERT INTO portal_exams (
          school_id, local_id, name, exam_class, duration, active, teacher_local_id,
          specialisation, subject_tag, subject_local_id, max_warnings, calculator_type, deactivated,
          result_release_policy, results_released, anti_cheating_profile,
          difficulty_balance_mode, difficulty_mix_easy, difficulty_mix_medium, difficulty_mix_hard,
          exam_body, std_config_json,
          created_online, updated_at
        )
        SELECT
          ${schoolId}::uuid, x.local_id, x.name, x.exam_class, x.duration, x.active, x.teacher_local_id,
          x.specialisation, x.subject_tag, x.subject_local_id, x.max_warnings, x.calculator_type, x.deactivated,
          x.result_release_policy, x.results_released, x.anti_cheating_profile,
          x.difficulty_balance_mode, x.difficulty_mix_easy, x.difficulty_mix_medium, x.difficulty_mix_hard,
          x.exam_body, COALESCE(x.std_config_json, '{}'::jsonb),
          FALSE, NOW()
        FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb)
          AS x(
            local_id int, name text, exam_class text, duration int, active boolean, teacher_local_id int,
            specialisation text, subject_tag text, subject_local_id int, max_warnings int, calculator_type text, deactivated boolean,
            result_release_policy text, results_released boolean, anti_cheating_profile text,
            difficulty_balance_mode text, difficulty_mix_easy int, difficulty_mix_medium int, difficulty_mix_hard int,
            exam_body text, std_config_json jsonb
          )
        ON CONFLICT (school_id, local_id) DO UPDATE SET
          name = EXCLUDED.name,
          exam_class = EXCLUDED.exam_class,
          duration = EXCLUDED.duration,
          active = EXCLUDED.active,
          teacher_local_id = EXCLUDED.teacher_local_id,
          specialisation = EXCLUDED.specialisation,
          subject_tag = EXCLUDED.subject_tag,
          subject_local_id = EXCLUDED.subject_local_id,
          max_warnings = EXCLUDED.max_warnings,
          calculator_type = EXCLUDED.calculator_type,
          deactivated = EXCLUDED.deactivated,
          result_release_policy = EXCLUDED.result_release_policy,
          results_released = EXCLUDED.results_released,
          anti_cheating_profile = EXCLUDED.anti_cheating_profile,
          difficulty_balance_mode = EXCLUDED.difficulty_balance_mode,
          difficulty_mix_easy = EXCLUDED.difficulty_mix_easy,
          difficulty_mix_medium = EXCLUDED.difficulty_mix_medium,
          difficulty_mix_hard = EXCLUDED.difficulty_mix_hard,
          exam_body = EXCLUDED.exam_body,
          std_config_json = COALESCE(EXCLUDED.std_config_json, '{}'::jsonb),
          updated_at = NOW()
        WHERE portal_exams.created_online = FALSE
      `;
    }

    // 6. Exam Sections
    const sectionRows = querySqliteTable(db, "SELECT * FROM exam_sections");
    const cleanSections = sectionRows
      .filter((sec) => sec.id != null && sec.exam_id != null)
      .map((sec) => ({
        local_id: Number(sec.id),
        exam_local_id: Number(sec.exam_id),
        section_name: String(sec.section_name || "Section").trim(),
        questions_to_show: Math.max(0, Number(sec.questions_to_show || 0)),
        randomize: Boolean(Number(sec.randomize || 0)),
        section_order: Number(sec.section_order || 1),
        active: sec.active == null ? true : Boolean(Number(sec.active)),
      }));

    for (const batch of chunkArray(cleanSections, 350)) {
      await sql`
        INSERT INTO portal_exam_sections (
          school_id, local_id, exam_local_id, section_name, questions_to_show, randomize, section_order, active
        )
        SELECT
          ${schoolId}::uuid, x.local_id, x.exam_local_id, x.section_name, x.questions_to_show,
          x.randomize, x.section_order, x.active
        FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb)
          AS x(
            local_id int, exam_local_id int, section_name text, questions_to_show int,
            randomize boolean, section_order int, active boolean
          )
        ON CONFLICT (school_id, local_id) DO UPDATE SET
          exam_local_id = EXCLUDED.exam_local_id,
          section_name = EXCLUDED.section_name,
          questions_to_show = EXCLUDED.questions_to_show,
          randomize = EXCLUDED.randomize,
          section_order = EXCLUDED.section_order,
          active = EXCLUDED.active
      `;
    }

    // 7. Question Groups (passages / instructions)
    const groupRows = querySqliteTable(db, "SELECT * FROM exam_question_groups");
    const cleanGroups = groupRows
      .filter((g) => g.id != null && g.exam_id != null)
      .map((g) => ({
        local_id: Number(g.id),
        exam_local_id: Number(g.exam_id),
        section_local_id: g.section_id != null ? Number(g.section_id) : null,
        group_name: String(g.group_name || "").trim(),
        group_type: String(g.group_type || "passage").trim(),
        group_content: String(g.group_content || ""),
        instruction_text: String(g.instruction_text || ""),
        display_order: Number(g.display_order || 0),
      }));

    for (const batch of chunkArray(cleanGroups, 250)) {
      await sql`
        INSERT INTO portal_exam_groups (
          school_id, local_id, exam_local_id, section_local_id, group_name,
          group_type, group_content, instruction_text, display_order
        )
        SELECT
          ${schoolId}::uuid, x.local_id, x.exam_local_id, x.section_local_id, x.group_name,
          x.group_type, x.group_content, x.instruction_text, x.display_order
        FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb)
          AS x(
            local_id int, exam_local_id int, section_local_id int, group_name text,
            group_type text, group_content text, instruction_text text, display_order int
          )
        ON CONFLICT (school_id, local_id) DO UPDATE SET
          exam_local_id = EXCLUDED.exam_local_id,
          section_local_id = EXCLUDED.section_local_id,
          group_name = EXCLUDED.group_name,
          group_type = EXCLUDED.group_type,
          group_content = EXCLUDED.group_content,
          instruction_text = EXCLUDED.instruction_text,
          display_order = EXCLUDED.display_order
      `;
    }

    // 8. Questions (batched 400 per call for blazing speed on Free Vercel)
    const questionRows = querySqliteTable(db, "SELECT * FROM questions");
    const cleanQuestions = questionRows
      .filter((q) => q.id != null && q.exam_id != null && q.question)
      .map((q) => {
        const diff = String(q.difficulty || "medium").trim().toLowerCase();
        return {
          local_id: Number(q.id),
          exam_local_id: Number(q.exam_id),
          section_local_id: q.section_id != null ? Number(q.section_id) : null,
          group_local_id: q.group_id != null ? Number(q.group_id) : null,
          question: String(q.question || ""),
          option1: String(q.option1 || ""),
          option2: String(q.option2 || ""),
          option3: String(q.option3 || ""),
          option4: String(q.option4 || ""),
          answer: String(q.answer || ""),
          explanation: String(q.explanation || ""),
          display_order: Number(q.display_order || 0),
          mandatory: Boolean(Number(q.mandatory || 0)),
          difficulty: ["easy", "medium", "hard"].includes(diff) ? diff : "medium",
        };
      });

    for (const batch of chunkArray(cleanQuestions, 400)) {
      await sql`
        INSERT INTO portal_questions (
          school_id, local_id, exam_local_id, section_local_id, group_local_id,
          question, option1, option2, option3, option4, answer, explanation,
          display_order, mandatory, difficulty, created_online, updated_at
        )
        SELECT
          ${schoolId}::uuid, x.local_id, x.exam_local_id, x.section_local_id, x.group_local_id,
          x.question, x.option1, x.option2, x.option3, x.option4, x.answer, x.explanation,
          x.display_order, x.mandatory, x.difficulty, FALSE, NOW()
        FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb)
          AS x(
            local_id int, exam_local_id int, section_local_id int, group_local_id int,
            question text, option1 text, option2 text, option3 text, option4 text,
            answer text, explanation text, display_order int, mandatory boolean, difficulty text
          )
        ON CONFLICT (school_id, local_id) DO UPDATE SET
          exam_local_id = EXCLUDED.exam_local_id,
          section_local_id = EXCLUDED.section_local_id,
          group_local_id = EXCLUDED.group_local_id,
          question = EXCLUDED.question,
          option1 = EXCLUDED.option1,
          option2 = EXCLUDED.option2,
          option3 = EXCLUDED.option3,
          option4 = EXCLUDED.option4,
          answer = EXCLUDED.answer,
          explanation = EXCLUDED.explanation,
          display_order = EXCLUDED.display_order,
          mandatory = EXCLUDED.mandatory,
          difficulty = EXCLUDED.difficulty,
          updated_at = NOW()
        WHERE portal_questions.created_online = FALSE
      `;
    }

    // 9. Historical completed offline scores (never overwrite fresh online attempts!)
    const scoreRows = querySqliteTable(db, "SELECT * FROM scores WHERE COALESCE(submitted, 0) = 1 OR status = 'completed'");
    // Deduplicate by (student_id, exam_id) keeping highest/latest score row
    const scoreByPair = new Map<string, Record<string, any>>();
    for (const sc of scoreRows) {
      if (sc.student_id == null || sc.exam_id == null) continue;
      scoreByPair.set(`${sc.student_id}:${sc.exam_id}`, sc);
    }
    const cleanScores = Array.from(scoreByPair.values()).map((sc) => {
      const total = Math.max(0, Number(sc.total || 0));
      const score = Math.max(0, Number(sc.score || 0));
      const pct = sc.percentage != null ? Number(sc.percentage) : total > 0 ? Math.round((score / total) * 10000) / 100 : 0;
      const g = sc.grade_label ? { grade_label: String(sc.grade_label), grade_remark: String(sc.grade_remark || "") } : computePortalGrade(pct, gradingRules);
      let stdResultObj: Record<string, unknown> | null = null;
      if (sc.std_result_json) {
        try {
          const p = typeof sc.std_result_json === "string" ? JSON.parse(sc.std_result_json) : sc.std_result_json;
          if (p && typeof p === "object") stdResultObj = p as Record<string, unknown>;
        } catch {
          stdResultObj = null;
        }
      }
      return {
        local_score_id: Number(sc.id),
        student_local_id: Number(sc.student_id),
        exam_local_id: Number(sc.exam_id),
        score,
        total,
        percentage: pct,
        grade_label: g.grade_label,
        grade_remark: g.grade_remark,
        results_released: sc.results_released == null ? true : Boolean(Number(sc.results_released)),
        completed_at: sc.end_time ? String(sc.end_time) : null,
        std_result_json: stdResultObj,
      };
    });

    for (const batch of chunkArray(cleanScores, 300)) {
      await sql`
        INSERT INTO portal_attempts (
          school_id, local_score_id, student_local_id, exam_local_id,
          score, total, percentage, grade_label, grade_remark,
          status, submitted, completed_at, results_released, std_result_json, origin, synced_to_desktop, updated_at
        )
        SELECT
          ${schoolId}::uuid, x.local_score_id, x.student_local_id, x.exam_local_id,
          x.score, x.total, x.percentage, x.grade_label, x.grade_remark,
          'completed', TRUE,
          CASE WHEN x.completed_at IS NOT NULL AND x.completed_at ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN x.completed_at::timestamptz ELSE NOW() END,
          x.results_released, x.std_result_json, 'offline', TRUE, NOW()
        FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb)
          AS x(
            local_score_id int, student_local_id int, exam_local_id int,
            score int, total int, percentage numeric, grade_label text, grade_remark text,
            results_released boolean, completed_at text, std_result_json jsonb
          )
        ON CONFLICT (school_id, student_local_id, exam_local_id) DO UPDATE SET
          local_score_id = EXCLUDED.local_score_id,
          score = EXCLUDED.score,
          total = EXCLUDED.total,
          percentage = EXCLUDED.percentage,
          grade_label = EXCLUDED.grade_label,
          grade_remark = EXCLUDED.grade_remark,
          status = 'completed',
          submitted = TRUE,
          results_released = EXCLUDED.results_released,
          std_result_json = COALESCE(EXCLUDED.std_result_json, portal_attempts.std_result_json),
          updated_at = NOW()
        WHERE portal_attempts.origin = 'offline'
      `;
    }

    // 7. v2.17.0: Two-way Copilot Memory, Actor Prefs, School Playbooks & Saved Prompts (LWW + Tombstones)
    try {
      await ensurePortalCopilotSchema();
      const nowIso = new Date().toISOString();

      // 7a. copilot_memories (tenant-isolated LWW upsert)
      try {
        const deskMemsRaw = querySqliteTable(
          db,
          "SELECT id, actor_role, actor_id, category, content, source, active, created_at, updated_at, deleted_at FROM copilot_memories"
        );
        const deskMemsFallback =
          deskMemsRaw.length > 0
            ? deskMemsRaw
            : querySqliteTable(
                db,
                "SELECT id, actor_role, actor_id, category, content, source, active, created_at, updated_at FROM copilot_memories"
              );
        if (deskMemsFallback.length > 0) {
          const cloudMemsRaw = (await sql`
            SELECT id, actor_role, actor_local_id, category, content, source, active, created_at, updated_at, deleted_at
            FROM portal_copilot_memories
            WHERE school_id = ${schoolId}::uuid
          `) as Array<Record<string, any>>;
          const cloudMems = cloudMemsRaw.map((r) => ({
            id: toSyncUuid(r.id, schoolId),
            actor_role: String(r.actor_role || "teacher"),
            actor_local_id: Number(r.actor_local_id || 0),
            category: normalizeCategory(r.category),
            content: String(r.content || ""),
            source: String(r.source || "auto"),
            active: Boolean(r.active),
            created_at: r.created_at ? new Date(r.created_at).toISOString() : nowIso,
            updated_at: r.updated_at ? new Date(r.updated_at).toISOString() : nowIso,
            deleted_at: r.deleted_at ? new Date(r.deleted_at).toISOString() : null,
          }));
          const deskMems = deskMemsFallback
            .map((r) => {
              const aid = Number(r.actor_id || 0);
              if (!Number.isInteger(aid) || aid <= 0) return null;
              const delAt = r.deleted_at ? String(r.deleted_at).trim() : null;
              const { cleaned, error } = scrubMemoryContent(r.content);
              if (error && !delAt) return null;
              return {
                id: toSyncUuid(r.id, schoolId),
                actor_role: String(r.actor_role || "").toLowerCase() === "admin" ? "admin" : "teacher",
                actor_local_id: aid,
                category: normalizeCategory(r.category),
                content: cleaned || String(r.content || "").slice(0, 180),
                source: ["auto", "explicit", "manual"].includes(String(r.source || "").toLowerCase())
                  ? String(r.source).toLowerCase()
                  : "auto",
                active: delAt ? false : Boolean(Number(r.active ?? 1)),
                created_at: String(r.created_at || nowIso),
                updated_at: String(r.updated_at || nowIso),
                deleted_at: delAt,
              };
            })
            .filter(Boolean) as Array<Record<string, any>>;
          const winners = mergeCopilotRecordsLww(cloudMems, deskMems, ["id"]);
          for (const w of winners) {
            await sql`
              INSERT INTO portal_copilot_memories (
                id, school_id, actor_role, actor_local_id, category, content, source, active, created_at, updated_at, deleted_at
              ) VALUES (
                ${w.id}::uuid, ${schoolId}::uuid, ${w.actor_role}, ${w.actor_local_id},
                ${w.category}, ${w.content}, ${w.source}, ${Boolean(w.active && !w.deleted_at)},
                ${w.created_at}::timestamptz, ${w.updated_at}::timestamptz,
                ${w.deleted_at ? w.deleted_at : null}::timestamptz
              )
              ON CONFLICT (id) DO UPDATE SET
                category = EXCLUDED.category,
                content = EXCLUDED.content,
                source = EXCLUDED.source,
                active = EXCLUDED.active,
                updated_at = EXCLUDED.updated_at,
                deleted_at = EXCLUDED.deleted_at
              WHERE portal_copilot_memories.school_id = ${schoolId}::uuid
            `;
          }
        }
      } catch {
        // Non-fatal: table absent or malformed row in legacy Desktop DB
      }

      // 7b. copilot_actor_prefs
      try {
        const deskPrefsRaw = querySqliteTable(
          db,
          "SELECT actor_role, actor_id, memory_enabled, updated_at FROM copilot_actor_prefs"
        );
        if (deskPrefsRaw.length > 0) {
          const cloudPrefsRaw = (await sql`
            SELECT actor_role, actor_local_id, memory_enabled, updated_at
            FROM portal_copilot_actor_prefs
            WHERE school_id = ${schoolId}::uuid
          `) as Array<Record<string, any>>;
          const cloudPrefs = cloudPrefsRaw.map((r) => ({
            actor_role: String(r.actor_role || "teacher"),
            actor_local_id: Number(r.actor_local_id || 0),
            memory_enabled: Boolean(r.memory_enabled),
            updated_at: r.updated_at ? new Date(r.updated_at).toISOString() : nowIso,
          }));
          const deskPrefs = deskPrefsRaw
            .map((r) => {
              const aid = Number(r.actor_id || 0);
              if (!Number.isInteger(aid) || aid <= 0) return null;
              return {
                actor_role: String(r.actor_role || "").toLowerCase() === "admin" ? "admin" : "teacher",
                actor_local_id: aid,
                memory_enabled: Boolean(Number(r.memory_enabled ?? 1)),
                updated_at: String(r.updated_at || nowIso),
              };
            })
            .filter(Boolean) as Array<Record<string, any>>;
          const winners = mergeCopilotRecordsLww(cloudPrefs, deskPrefs, ["actor_role", "actor_local_id"]);
          for (const w of winners) {
            await sql`
              INSERT INTO portal_copilot_actor_prefs (school_id, actor_role, actor_local_id, memory_enabled, updated_at)
              VALUES (${schoolId}::uuid, ${w.actor_role}, ${w.actor_local_id}, ${Boolean(w.memory_enabled)}, ${w.updated_at}::timestamptz)
              ON CONFLICT (school_id, actor_role, actor_local_id) DO UPDATE SET
                memory_enabled = EXCLUDED.memory_enabled,
                updated_at = EXCLUDED.updated_at
            `;
          }
        }
      } catch {
        // Non-fatal: table absent in legacy Desktop DB
      }

      // 7c. copilot_school_playbooks (tenant-isolated LWW upsert)
      try {
        const deskPbsRaw = querySqliteTable(
          db,
          "SELECT id, category, content, active, created_at, updated_at, deleted_at FROM copilot_school_playbooks"
        );
        if (deskPbsRaw.length > 0) {
          const cloudPbsRaw = (await sql`
            SELECT id, category, content, active, created_at, updated_at, deleted_at
            FROM portal_copilot_school_playbooks
            WHERE school_id = ${schoolId}::uuid
          `) as Array<Record<string, any>>;
          const cloudPbs = cloudPbsRaw.map((r) => ({
            id: toSyncUuid(r.id, schoolId),
            category: normalizeCategory(r.category),
            content: String(r.content || ""),
            active: Boolean(r.active),
            created_at: r.created_at ? new Date(r.created_at).toISOString() : nowIso,
            updated_at: r.updated_at ? new Date(r.updated_at).toISOString() : nowIso,
            deleted_at: r.deleted_at ? new Date(r.deleted_at).toISOString() : null,
          }));
          const deskPbs = deskPbsRaw
            .map((r) => {
              const delAt = r.deleted_at ? String(r.deleted_at).trim() : null;
              const { cleaned, error } = scrubMemoryContent(r.content);
              if (error && !delAt) return null;
              return {
                id: toSyncUuid(r.id, schoolId),
                category: normalizeCategory(r.category),
                content: cleaned || String(r.content || "").slice(0, 180),
                active: delAt ? false : Boolean(Number(r.active ?? 1)),
                created_at: String(r.created_at || nowIso),
                updated_at: String(r.updated_at || nowIso),
                deleted_at: delAt,
              };
            })
            .filter(Boolean) as Array<Record<string, any>>;
          const winners = mergeCopilotRecordsLww(cloudPbs, deskPbs, ["id"]);
          for (const w of winners) {
            await sql`
              INSERT INTO portal_copilot_school_playbooks (
                id, school_id, category, content, active, created_at, updated_at, deleted_at
              ) VALUES (
                ${w.id}::uuid, ${schoolId}::uuid, ${w.category}, ${w.content},
                ${Boolean(w.active && !w.deleted_at)},
                ${w.created_at}::timestamptz, ${w.updated_at}::timestamptz,
                ${w.deleted_at ? w.deleted_at : null}::timestamptz
              )
              ON CONFLICT (id) DO UPDATE SET
                category = EXCLUDED.category,
                content = EXCLUDED.content,
                active = EXCLUDED.active,
                updated_at = EXCLUDED.updated_at,
                deleted_at = EXCLUDED.deleted_at
              WHERE portal_copilot_school_playbooks.school_id = ${schoolId}::uuid
            `;
          }
        }
      } catch {
        // Non-fatal: table absent in legacy Desktop DB
      }

      // 7d. copilot_saved_prompts (tenant-isolated LWW upsert)
      try {
        const deskSpsRaw = querySqliteTable(
          db,
          "SELECT id, actor_role, actor_id, title, prompt, created_at, updated_at, deleted_at FROM copilot_saved_prompts"
        );
        if (deskSpsRaw.length > 0) {
          const cloudSpsRaw = (await sql`
            SELECT id, actor_role, actor_local_id, title, prompt, created_at, updated_at, deleted_at
            FROM portal_copilot_saved_prompts
            WHERE school_id = ${schoolId}::uuid
          `) as Array<Record<string, any>>;
          const cloudSps = cloudSpsRaw.map((r) => ({
            id: toSyncUuid(r.id, schoolId),
            actor_role: String(r.actor_role || "teacher"),
            actor_local_id: Number(r.actor_local_id || 0),
            title: String(r.title || ""),
            prompt: String(r.prompt || ""),
            created_at: r.created_at ? new Date(r.created_at).toISOString() : nowIso,
            updated_at: r.updated_at ? new Date(r.updated_at).toISOString() : nowIso,
            deleted_at: r.deleted_at ? new Date(r.deleted_at).toISOString() : null,
          }));
          const deskSps = deskSpsRaw
            .map((r) => {
              const aid = Number(r.actor_id || 0);
              if (!Number.isInteger(aid) || aid <= 0) return null;
              const delAt = r.deleted_at ? String(r.deleted_at).trim() : null;
              const { title, prompt, error } = scrubSavedPrompt(r.title, r.prompt);
              if (error && !delAt) return null;
              return {
                id: toSyncUuid(r.id, schoolId),
                actor_role: String(r.actor_role || "").toLowerCase() === "admin" ? "admin" : "teacher",
                actor_local_id: aid,
                title: title || String(r.title || "").slice(0, 80),
                prompt: prompt || String(r.prompt || "").slice(0, 600),
                created_at: String(r.created_at || nowIso),
                updated_at: String(r.updated_at || nowIso),
                deleted_at: delAt,
              };
            })
            .filter(Boolean) as Array<Record<string, any>>;
          const winners = mergeCopilotRecordsLww(cloudSps, deskSps, ["id"]);
          for (const w of winners) {
            await sql`
              INSERT INTO portal_copilot_saved_prompts (
                id, school_id, actor_role, actor_local_id, title, prompt, created_at, updated_at, deleted_at
              ) VALUES (
                ${w.id}::uuid, ${schoolId}::uuid, ${w.actor_role}, ${w.actor_local_id},
                ${w.title}, ${w.prompt},
                ${w.created_at}::timestamptz, ${w.updated_at}::timestamptz,
                ${w.deleted_at ? w.deleted_at : null}::timestamptz
              )
              ON CONFLICT (id) DO UPDATE SET
                title = EXCLUDED.title,
                prompt = EXCLUDED.prompt,
                updated_at = EXCLUDED.updated_at,
                deleted_at = EXCLUDED.deleted_at
              WHERE portal_copilot_saved_prompts.school_id = ${schoolId}::uuid
            `;
          }
        }
      } catch {
        // Non-fatal: table absent in legacy Desktop DB
      }
    } catch {
      // Non-fatal: older Desktop databases without Copilot memory tables still sync cleanly
    }

    // 8. Common Entrance (`ce_*` -> `portal_ce_*`) bidirectional sync
    try {
      const ceSetRows = querySqliteTable(db, "SELECT * FROM ce_settings WHERE id = 1 LIMIT 1");
      if (ceSetRows.length > 0) {
        const cs = ceSetRows[0];
        await sql`
          INSERT INTO portal_ce_settings (
            school_id, portal_title, institution_name, portal_logo, admission_session, admission_batch,
            registration_open, direct_submit, result_visibility, default_passing_score,
            pending_message, approved_message, rejected_message, anti_cheating_profile, updated_at
          ) VALUES (
            ${schoolId}::uuid,
            ${String(cs.portal_title || "Entrance Examination Portal").slice(0, 160)},
            ${String(cs.institution_name || sRow.school_name || "CogniTara School").slice(0, 160)},
            ${String(cs.portal_logo || "").slice(0, 240)},
            ${String(cs.admission_session || "2026/2027").slice(0, 40)},
            ${String(cs.admission_batch || "Batch A").slice(0, 60)},
            ${Boolean(Number(cs.registration_open ?? 1))},
            ${Boolean(Number(cs.direct_submit ?? 0))},
            ${String(cs.result_visibility || "hidden").slice(0, 40)},
            ${Math.max(1, Math.min(100, Number(cs.default_passing_score || 50)))},
            ${String(cs.pending_message || "").slice(0, 300)},
            ${String(cs.approved_message || "").slice(0, 300)},
            ${String(cs.rejected_message || "").slice(0, 300)},
            ${String(cs.anti_cheating_profile || "medium").slice(0, 30)},
            NOW()
          )
          ON CONFLICT (school_id) DO UPDATE SET
            portal_title = EXCLUDED.portal_title,
            institution_name = EXCLUDED.institution_name,
            admission_session = EXCLUDED.admission_session,
            admission_batch = EXCLUDED.admission_batch,
            registration_open = EXCLUDED.registration_open,
            direct_submit = EXCLUDED.direct_submit,
            result_visibility = EXCLUDED.result_visibility,
            default_passing_score = EXCLUDED.default_passing_score,
            pending_message = EXCLUDED.pending_message,
            approved_message = EXCLUDED.approved_message,
            rejected_message = EXCLUDED.rejected_message,
            anti_cheating_profile = EXCLUDED.anti_cheating_profile,
            updated_at = NOW()
        `;
      }

      const ceExams = querySqliteTable(db, "SELECT * FROM ce_exams")
        .filter((e) => Number(e.id) > 0 && e.name)
        .map((e) => {
          const dMode = String(e.difficulty_balance_mode || "balanced_auto").trim().toLowerCase();
          return {
            local_id: Number(e.id),
            name: String(e.name).trim().slice(0, 160),
            description: String(e.description || "").slice(0, 400),
            target_class: String(e.target_class || "JSS 1").trim().slice(0, 60),
            duration: Math.max(5, Math.min(360, Number(e.duration || 60))),
            passing_score: Math.max(1, Math.min(100, Number(e.passing_score || 50))),
            total_questions_to_show: Math.max(1, Math.min(500, Number(e.total_questions_to_show || 100))),
            active: Boolean(Number(e.active ?? 1)),
            calculator_type: String(e.calculator_type || "none").slice(0, 20),
            max_warnings: Math.max(1, Math.min(20, Number(e.max_warnings || 5))),
            results_released: Boolean(Number(e.results_released ?? 0)),
            anti_cheating_profile: String(e.anti_cheating_profile || "inherit").slice(0, 30),
            difficulty_balance_mode: ["balanced_auto", "custom_mix", "off"].includes(dMode) ? dMode : "balanced_auto",
            difficulty_mix_easy: Math.max(0, Math.min(100, Number(e.difficulty_mix_easy ?? 30))),
            difficulty_mix_medium: Math.max(0, Math.min(100, Number(e.difficulty_mix_medium ?? 50))),
            difficulty_mix_hard: Math.max(0, Math.min(100, Number(e.difficulty_mix_hard ?? 20))),
          };
        });
      await sql`DELETE FROM portal_ce_exams WHERE school_id = ${schoolId}::uuid AND created_online = FALSE`;
      if (ceExams.length) {
        await sql`
          INSERT INTO portal_ce_exams (
            school_id, local_id, name, description, target_class, duration, passing_score,
            total_questions_to_show, active, calculator_type, max_warnings, results_released,
            anti_cheating_profile, difficulty_balance_mode, difficulty_mix_easy, difficulty_mix_medium, difficulty_mix_hard,
            created_online, updated_at
          )
          SELECT
            ${schoolId}::uuid, x.local_id, x.name, x.description, x.target_class, x.duration, x.passing_score,
            x.total_questions_to_show, x.active, x.calculator_type, x.max_warnings, x.results_released,
            x.anti_cheating_profile, x.difficulty_balance_mode, x.difficulty_mix_easy, x.difficulty_mix_medium, x.difficulty_mix_hard,
            FALSE, NOW()
          FROM jsonb_to_recordset(${JSON.stringify(ceExams)}::jsonb)
            AS x(
              local_id int, name text, description text, target_class text, duration int, passing_score int,
              total_questions_to_show int, active boolean, calculator_type text, max_warnings int,
              results_released boolean, anti_cheating_profile text,
              difficulty_balance_mode text, difficulty_mix_easy int, difficulty_mix_medium int, difficulty_mix_hard int
            )
          ON CONFLICT (school_id, local_id) DO UPDATE SET
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            target_class = EXCLUDED.target_class,
            duration = EXCLUDED.duration,
            passing_score = EXCLUDED.passing_score,
            total_questions_to_show = EXCLUDED.total_questions_to_show,
            active = EXCLUDED.active,
            calculator_type = EXCLUDED.calculator_type,
            max_warnings = EXCLUDED.max_warnings,
            results_released = EXCLUDED.results_released,
            anti_cheating_profile = EXCLUDED.anti_cheating_profile,
            difficulty_balance_mode = EXCLUDED.difficulty_balance_mode,
            difficulty_mix_easy = EXCLUDED.difficulty_mix_easy,
            difficulty_mix_medium = EXCLUDED.difficulty_mix_medium,
            difficulty_mix_hard = EXCLUDED.difficulty_mix_hard,
            created_online = FALSE,
            updated_at = NOW()
        `;
      }

      const ceSecs = querySqliteTable(db, "SELECT * FROM ce_sections")
        .filter((s) => Number(s.id) > 0 && Number(s.exam_id) > 0)
        .map((s) => ({
          local_id: Number(s.id),
          exam_local_id: Number(s.exam_id),
          section_name: String(s.section_name || "Section A").slice(0, 120),
          section_order: Number(s.section_order || 1),
          questions_to_show: Math.max(0, Number(s.questions_to_show || 0)),
          randomize: Boolean(Number(s.randomize ?? 1)),
          active: Boolean(Number(s.active ?? 1)),
        }));
      await sql`DELETE FROM portal_ce_sections WHERE school_id = ${schoolId}::uuid AND created_online = FALSE`;
      if (ceSecs.length) {
        await sql`
          INSERT INTO portal_ce_sections (
            school_id, local_id, exam_local_id, section_name, section_order, questions_to_show, randomize, active, created_online, updated_at
          )
          SELECT ${schoolId}::uuid, x.local_id, x.exam_local_id, x.section_name, x.section_order, x.questions_to_show, x.randomize, x.active, FALSE, NOW()
          FROM jsonb_to_recordset(${JSON.stringify(ceSecs)}::jsonb)
            AS x(local_id int, exam_local_id int, section_name text, section_order int, questions_to_show int, randomize boolean, active boolean)
          ON CONFLICT (school_id, local_id) DO UPDATE SET
            exam_local_id = EXCLUDED.exam_local_id,
            section_name = EXCLUDED.section_name,
            section_order = EXCLUDED.section_order,
            questions_to_show = EXCLUDED.questions_to_show,
            randomize = EXCLUDED.randomize,
            active = EXCLUDED.active,
            created_online = FALSE,
            updated_at = NOW()
        `;
      }

      const ceGroups = querySqliteTable(db, "SELECT * FROM ce_question_groups")
        .filter((g) => Number(g.id) > 0 && Number(g.exam_id) > 0)
        .map((g) => ({
          local_id: Number(g.id),
          exam_local_id: Number(g.exam_id),
          section_local_id: g.section_id ? Number(g.section_id) : null,
          group_name: String(g.group_name || "Passage").slice(0, 160),
          group_type: String(g.group_type || "comprehension").slice(0, 40),
          group_content: String(g.group_content || "").slice(0, 12000),
          display_order: Number(g.display_order || 0),
        }));
      await sql`DELETE FROM portal_ce_question_groups WHERE school_id = ${schoolId}::uuid AND created_online = FALSE`;
      if (ceGroups.length) {
        await sql`
          INSERT INTO portal_ce_question_groups (
            school_id, local_id, exam_local_id, section_local_id, group_name, group_type, group_content, display_order, created_online, updated_at
          )
          SELECT ${schoolId}::uuid, x.local_id, x.exam_local_id, x.section_local_id, x.group_name, x.group_type, x.group_content, x.display_order, FALSE, NOW()
          FROM jsonb_to_recordset(${JSON.stringify(ceGroups)}::jsonb)
            AS x(local_id int, exam_local_id int, section_local_id int, group_name text, group_type text, group_content text, display_order int)
          ON CONFLICT (school_id, local_id) DO UPDATE SET
            group_name = EXCLUDED.group_name,
            group_type = EXCLUDED.group_type,
            group_content = EXCLUDED.group_content,
            display_order = EXCLUDED.display_order,
            created_online = FALSE,
            updated_at = NOW()
        `;
      }

      const ceQs = querySqliteTable(db, "SELECT * FROM ce_questions")
        .filter((q) => Number(q.id) > 0 && Number(q.exam_id) > 0 && q.question)
        .map((q) => {
          const diff = String(q.difficulty || "medium").trim().toLowerCase();
          return {
            local_id: Number(q.id),
            exam_local_id: Number(q.exam_id),
            section_local_id: q.section_id ? Number(q.section_id) : null,
            group_local_id: q.group_id ? Number(q.group_id) : null,
            question: String(q.question || "").slice(0, 4000),
            option1: String(q.option1 || "").slice(0, 1000),
            option2: String(q.option2 || "").slice(0, 1000),
            option3: String(q.option3 || "").slice(0, 1000),
            option4: String(q.option4 || "").slice(0, 1000),
            answer: String(q.answer || "").slice(0, 1000),
            explanation: String(q.explanation || "").slice(0, 2000),
            image_data: String(q.image_data || (String(q.image || "").startsWith("data:image/") ? q.image : "") || "").slice(0, 480000),
            mandatory: Boolean(Number(q.mandatory ?? 0)),
            points: Math.max(1, Number(q.points || 1)),
            display_order: Number(q.display_order || 0),
            difficulty: ["easy", "medium", "hard"].includes(diff) ? diff : "medium",
          };
        });
      await sql`DELETE FROM portal_ce_questions WHERE school_id = ${schoolId}::uuid AND created_online = FALSE`;
      for (const batch of chunkArray(ceQs, 250)) {
        await sql`
          INSERT INTO portal_ce_questions (
            school_id, local_id, exam_local_id, section_local_id, group_local_id, question,
            option1, option2, option3, option4, answer, explanation, image_data,
            mandatory, points, display_order, difficulty, created_online, updated_at
          )
          SELECT
            ${schoolId}::uuid, x.local_id, x.exam_local_id, x.section_local_id, x.group_local_id, x.question,
            x.option1, x.option2, x.option3, x.option4, x.answer, x.explanation, x.image_data,
            x.mandatory, x.points, x.display_order, x.difficulty, FALSE, NOW()
          FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb)
            AS x(
              local_id int, exam_local_id int, section_local_id int, group_local_id int, question text,
              option1 text, option2 text, option3 text, option4 text, answer text, explanation text,
              image_data text, mandatory boolean, points int, display_order int, difficulty text
            )
          ON CONFLICT (school_id, local_id) DO UPDATE SET
            section_local_id = EXCLUDED.section_local_id,
            group_local_id = EXCLUDED.group_local_id,
            question = EXCLUDED.question,
            option1 = EXCLUDED.option1,
            option2 = EXCLUDED.option2,
            option3 = EXCLUDED.option3,
            option4 = EXCLUDED.option4,
            answer = EXCLUDED.answer,
            explanation = EXCLUDED.explanation,
            image_data = COALESCE(NULLIF(EXCLUDED.image_data, ''), portal_ce_questions.image_data),
            mandatory = EXCLUDED.mandatory,
            display_order = EXCLUDED.display_order,
            difficulty = EXCLUDED.difficulty,
            created_online = FALSE,
            updated_at = NOW()
        `;
      }

      const ceStus = querySqliteTable(db, "SELECT * FROM ce_students")
        .filter((s) => Number(s.id) > 0 && s.username && s.password)
        .map((s) => ({
          local_id: Number(s.id),
          exam_local_id: s.exam_id ? Number(s.exam_id) : null,
          full_name: String(s.full_name || s.username).slice(0, 140),
          username: String(s.username).trim().slice(0, 80),
          email: String(s.email || "").slice(0, 140),
          password_hash: String(s.password),
          phone: String(s.phone || "").slice(0, 50),
          address: String(s.address || "").slice(0, 220),
          photo: String(s.photo || "default.png").slice(0, 120),
        }));
      await sql`DELETE FROM portal_ce_students WHERE school_id = ${schoolId}::uuid AND created_online = FALSE`;
      for (const batch of chunkArray(ceStus, 250)) {
        await sql`
          INSERT INTO portal_ce_students (
            school_id, local_id, exam_local_id, full_name, username, email, password_hash, phone, address, photo, created_online, updated_at
          )
          SELECT
            ${schoolId}::uuid, x.local_id, x.exam_local_id, x.full_name, x.username, x.email, x.password_hash, x.phone, x.address, x.photo, FALSE, NOW()
          FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb)
            AS x(local_id int, exam_local_id int, full_name text, username text, email text, password_hash text, phone text, address text, photo text)
          ON CONFLICT (school_id, local_id) DO UPDATE SET
            exam_local_id = EXCLUDED.exam_local_id,
            full_name = EXCLUDED.full_name,
            username = EXCLUDED.username,
            email = EXCLUDED.email,
            password_hash = EXCLUDED.password_hash,
            phone = EXCLUDED.phone,
            address = EXCLUDED.address,
            created_online = FALSE,
            updated_at = NOW()
        `;
      }

      const ceAtts = querySqliteTable(db, "SELECT * FROM ce_attempts")
        .filter((a) => Number(a.id) > 0 && Number(a.student_id) > 0 && Number(a.exam_id) > 0)
        .map((a) => ({
          local_id: Number(a.id),
          student_local_id: Number(a.student_id),
          exam_local_id: Number(a.exam_id),
          score: Number(a.score || 0),
          total: Number(a.total || 0),
          percentage: Number(a.percentage || 0),
          passed: Boolean(Number(a.passed ?? 0)),
          status: String(a.status || "pending").slice(0, 30),
          reviewed_by: String(a.reviewed_by || "").slice(0, 80),
          admin_notes: String(a.admin_notes || "").slice(0, 240),
          warnings_count: Number(a.warnings_count || 0),
          remaining_time: Number(a.remaining_time || 0),
          is_paused: Boolean(Number(a.is_paused ?? 0)),
        }));
      await sql`DELETE FROM portal_ce_attempts WHERE school_id = ${schoolId}::uuid AND origin = 'offline'`;
      for (const batch of chunkArray(ceAtts, 250)) {
        await sql`
          INSERT INTO portal_ce_attempts (
            school_id, local_id, student_local_id, exam_local_id, score, total, percentage, passed, status,
            reviewed_by, admin_notes, warnings_count, remaining_time, is_paused, origin, synced_to_desktop, completed_at, updated_at
          )
          SELECT
            ${schoolId}::uuid, x.local_id, x.student_local_id, x.exam_local_id, x.score, x.total, x.percentage, x.passed, x.status,
            x.reviewed_by, x.admin_notes, x.warnings_count, x.remaining_time, x.is_paused, 'offline', TRUE,
            CASE WHEN x.status <> 'in_progress' THEN NOW() ELSE NULL END, NOW()
          FROM jsonb_to_recordset(${JSON.stringify(batch)}::jsonb)
            AS x(
              local_id int, student_local_id int, exam_local_id int, score int, total int, percentage numeric,
              passed boolean, status text, reviewed_by text, admin_notes text, warnings_count int, remaining_time int, is_paused boolean
            )
          ON CONFLICT (school_id, local_id) WHERE local_id IS NOT NULL DO UPDATE SET
            score = EXCLUDED.score,
            total = EXCLUDED.total,
            percentage = EXCLUDED.percentage,
            passed = EXCLUDED.passed,
            status = EXCLUDED.status,
            reviewed_by = EXCLUDED.reviewed_by,
            admin_notes = EXCLUDED.admin_notes,
            warnings_count = EXCLUDED.warnings_count,
            updated_at = NOW()
        `;
      }
    } catch {
      // Non-fatal: older Desktop DBs without Common Entrance tables still sync cleanly
    }

    // 9. v2.21 Governance & Offline Usage Telemetry (LWW + Tombstones, isolated per table)
    // Note: subjects -> portal_subjects already ran in Step 4b before exams so subject_local_id maps cleanly.

    // 9b. ce_teacher_permissions -> portal_ce_teacher_permissions (LWW + Tombstones + natural-key reconciliation)
    try {
      const deskCePerms = querySqliteTable(db, "SELECT * FROM ce_teacher_permissions");
      for (const perm of deskCePerms) {
        const tid = Number(perm.teacher_id || 0);
        if (tid <= 0) continue;
        const ceEid = perm.ce_exam_id != null ? Number(perm.ce_exam_id) : null;
        const puid = String(perm.sync_uid || "").trim() || `ceperm:t${tid}:e${ceEid ?? "all"}`;
        const lvlRaw = String(perm.permission_level || "questions_only").trim().toLowerCase();
        const lvl = ["questions_only", "exam_manager", "full_access"].includes(lvlRaw) ? lvlRaw : "questions_only";
        const gby = String(perm.granted_by || "Admin").slice(0, 80);
        const updIso = normalizeSqliteUtcIso(perm.updated_at, "1970-01-01T00:00:00.000Z");
        const delIso = perm.deleted_at ? normalizeSqliteUtcIso(perm.deleted_at, updIso) : null;
        const incomingMs = new Date(updIso).getTime();

        const existingRows = (await sql`
          SELECT id, sync_uid, updated_at
          FROM portal_ce_teacher_permissions
          WHERE school_id = ${schoolId}::uuid
            AND (
              sync_uid = ${puid}
              OR (teacher_local_id = ${tid} AND COALESCE(ce_exam_local_id, 0) = ${ceEid ?? 0})
            )
          ORDER BY (sync_uid = ${puid}) DESC, updated_at DESC
        `) as Array<Record<string, any>>;

        if (existingRows.length > 0) {
          const primary = existingRows[0];
          const existingMs = primary.updated_at ? new Date(String(primary.updated_at)).getTime() : 0;
          if (incomingMs >= existingMs) {
            for (const dup of existingRows.slice(1)) {
              await sql`
                DELETE FROM portal_ce_teacher_permissions
                WHERE school_id = ${schoolId}::uuid AND id = ${Number(dup.id)}
              `;
            }
            await sql`
              UPDATE portal_ce_teacher_permissions
              SET sync_uid = ${puid},
                  local_id = COALESCE(${perm.id != null ? Number(perm.id) : null}, local_id),
                  teacher_local_id = ${tid},
                  permission_level = ${lvl},
                  ce_exam_local_id = ${ceEid},
                  granted_by = ${gby},
                  deleted_at = ${delIso}::timestamptz,
                  updated_at = ${updIso}::timestamptz
              WHERE school_id = ${schoolId}::uuid AND id = ${Number(primary.id)}
            `;
          }
        } else {
          await sql`
            INSERT INTO portal_ce_teacher_permissions (
              school_id, local_id, sync_uid, teacher_local_id, permission_level, ce_exam_local_id,
              granted_by, deleted_at, updated_at
            ) VALUES (
              ${schoolId}::uuid, ${perm.id != null ? Number(perm.id) : null}, ${puid}, ${tid}, ${lvl}, ${ceEid},
              ${gby}, ${delIso}::timestamptz, ${updIso}::timestamptz
            )
            ON CONFLICT (school_id, sync_uid) DO UPDATE SET
              permission_level = EXCLUDED.permission_level,
              ce_exam_local_id = EXCLUDED.ce_exam_local_id,
              granted_by = EXCLUDED.granted_by,
              deleted_at = EXCLUDED.deleted_at,
              updated_at = EXCLUDED.updated_at
            WHERE EXCLUDED.updated_at >= portal_ce_teacher_permissions.updated_at
          `;
        }
      }
    } catch (err) {
      console.error("[portal-sync] ce_teacher_permissions sync error:", err);
    }

    // 9c. exam_collaborators -> portal_exam_collaborators (LWW + Tombstones + natural-key reconciliation)
    try {
      const deskCollabs = querySqliteTable(db, "SELECT * FROM exam_collaborators");
      for (const col of deskCollabs) {
        const eid = Number(col.exam_id || 0);
        const tid = Number(col.teacher_id || 0);
        if (eid <= 0 || tid <= 0) continue;
        const cuid = String(col.sync_uid || "").trim() || `collab:e${eid}:t${tid}`;
        const aRoleRaw = String(col.access_role || "co_teacher").trim().toLowerCase();
        const aRole = aRoleRaw === "editor" ? "editor" : "co_teacher";
        const gby = String(col.granted_by || "Admin").slice(0, 80);
        const updIso = normalizeSqliteUtcIso(col.updated_at, "1970-01-01T00:00:00.000Z");
        const delIso = col.deleted_at ? normalizeSqliteUtcIso(col.deleted_at, updIso) : null;
        const incomingMs = new Date(updIso).getTime();

        const existingRows = (await sql`
          SELECT id, sync_uid, updated_at
          FROM portal_exam_collaborators
          WHERE school_id = ${schoolId}::uuid
            AND (
              sync_uid = ${cuid}
              OR (exam_local_id = ${eid} AND teacher_local_id = ${tid})
            )
          ORDER BY (sync_uid = ${cuid}) DESC, updated_at DESC
        `) as Array<Record<string, any>>;

        if (existingRows.length > 0) {
          const primary = existingRows[0];
          const existingMs = primary.updated_at ? new Date(String(primary.updated_at)).getTime() : 0;
          if (incomingMs >= existingMs) {
            for (const dup of existingRows.slice(1)) {
              await sql`
                DELETE FROM portal_exam_collaborators
                WHERE school_id = ${schoolId}::uuid AND id = ${Number(dup.id)}
              `;
            }
            await sql`
              UPDATE portal_exam_collaborators
              SET sync_uid = ${cuid},
                  local_id = COALESCE(${col.id != null ? Number(col.id) : null}, local_id),
                  exam_local_id = ${eid},
                  teacher_local_id = ${tid},
                  access_role = ${aRole},
                  granted_by = ${gby},
                  deleted_at = ${delIso}::timestamptz,
                  updated_at = ${updIso}::timestamptz
              WHERE school_id = ${schoolId}::uuid AND id = ${Number(primary.id)}
            `;
          }
        } else {
          await sql`
            INSERT INTO portal_exam_collaborators (
              school_id, local_id, sync_uid, exam_local_id, teacher_local_id, access_role,
              granted_by, deleted_at, updated_at
            ) VALUES (
              ${schoolId}::uuid, ${col.id != null ? Number(col.id) : null}, ${cuid}, ${eid}, ${tid}, ${aRole},
              ${gby}, ${delIso}::timestamptz, ${updIso}::timestamptz
            )
            ON CONFLICT (school_id, sync_uid) DO UPDATE SET
              access_role = EXCLUDED.access_role,
              granted_by = EXCLUDED.granted_by,
              deleted_at = EXCLUDED.deleted_at,
              updated_at = EXCLUDED.updated_at
            WHERE EXCLUDED.updated_at >= portal_exam_collaborators.updated_at
          `;
        }
      }
    } catch (err) {
      console.error("[portal-sync] exam_collaborators sync error:", err);
    }

    // 9d. usage_feature_daily (offline last 30 days) -> portal_usage_feature_daily
    try {
      const usageCutoff = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
      const deskUsage = querySqliteTable(
        db,
        `SELECT * FROM usage_feature_daily WHERE surface = 'offline' AND day_bucket >= '${usageCutoff}'`
      ) as UsageDailyRowInput[];
      if (deskUsage.length > 0) {
        await upsertPortalUsageDailyRows(schoolId, deskUsage, "local");
      }
    } catch (err) {
      console.error("[portal-sync] usage_feature_daily sync error:", err);
    }

    const syncedAt = new Date().toISOString();
    await sql`
      UPDATE schools
      SET online_synced_at = ${syncedAt}::timestamptz,
          online_source_backup_id = ${params.sourceBackupId || null}::uuid,
          updated_at = NOW()
      WHERE id = ${schoolId}::uuid
    `;

    return {
      admins: cleanAdmins.length,
      teachers: cleanTeachers.length,
      students: cleanStudents.length,
      exams: cleanExams.length,
      sections: cleanSections.length,
      groups: cleanGroups.length,
      questions: cleanQuestions.length,
      offlineScores: cleanScores.length,
      syncedAt,
    };
  } finally {
    db.close();
  }
}

export async function syncLatestCloudBackupToPortal(schoolId: string, backupId?: string | null): Promise<PortalSyncSummary & { backup_id: string; backup_filename: string }> {
  const sql = getSql();
  const rows = backupId
    ? await sql`
        SELECT id, filename, compressed_bytes, sha256
        FROM cloud_exam_backups
        WHERE school_id = ${schoolId}::uuid AND id = ${backupId}::uuid
        LIMIT 1
      `
    : await sql`
        SELECT id, filename, compressed_bytes, sha256
        FROM cloud_exam_backups
        WHERE school_id = ${schoolId}::uuid
        ORDER BY created_at DESC
        LIMIT 1
      `;
  if (!rows.length) {
    throw new Error("No cloud database backup found yet. Upload a backup from CogniTara Studio Desktop first.");
  }
  const row = rows[0] as Record<string, any>;
  const buf = await readBackup(schoolId,row.id,Number(row.compressed_bytes),row.sha256);
  const summary = await syncSqliteBufferToOnlinePortal({
    schoolId,
    rawOrGzipBuffer: buf,
    sourceBackupId: String(row.id),
  });
  return {
    ...summary,
    backup_id: String(row.id),
    backup_filename: String(row.filename || "exam.db.gz"),
  };
}

/**
 * Exports all online-created or online-modified teachers, students, exams, sections,
 * comprehension groups/passages, questions, submitted online exam attempts, Common Entrance
 * (`portal_ce_*`) records, and Copilot memories / actor prefs / school playbooks / saved prompts
 * so Desktop Studio can pull and merge them straight into local `exam.db`.
 */
export async function exportOnlinePortalDelta(schoolId: string) {
  await ensurePortalAuthoringSchema();
  await ensurePortalCopilotSchema();
  await ensurePortalCeSchema();
  await ensurePortalV221Schema();
  const sql = getSql();
  const schoolRows = await sql`
    SELECT online_synced_at
    FROM schools
    WHERE id = ${schoolId}::uuid
    LIMIT 1
  `;
  const syncedAt: string | null = schoolRows[0]?.online_synced_at
    ? new Date(schoolRows[0].online_synced_at).toISOString()
    : null;

  const [teachers, students, exams, questions, attempts] = await Promise.all([
    syncedAt
      ? sql`
          SELECT local_id, username, password_hash, full_name, primary_class, classes_json, specialisations_json, class_teacher_of
          FROM portal_teachers
          WHERE school_id = ${schoolId}::uuid
            AND (created_online = TRUE OR updated_at > ${syncedAt}::timestamptz)
        `
      : sql`
          SELECT local_id, username, password_hash, full_name, primary_class, classes_json, specialisations_json, class_teacher_of
          FROM portal_teachers
          WHERE school_id = ${schoolId}::uuid AND created_online = TRUE
        `,
    syncedAt
      ? sql`
          SELECT local_id, username, password_hash, full_name, email, student_class, specialisation, status,
                 registered_by_role, registered_by_teacher_id, registered_by_name
          FROM portal_students
          WHERE school_id = ${schoolId}::uuid
            AND (created_online = TRUE OR updated_at > ${syncedAt}::timestamptz)
        `
      : sql`
          SELECT local_id, username, password_hash, full_name, email, student_class, specialisation, status,
                 registered_by_role, registered_by_teacher_id, registered_by_name
          FROM portal_students
          WHERE school_id = ${schoolId}::uuid AND created_online = TRUE
        `,
    syncedAt
      ? sql`
          SELECT local_id, name, exam_class, duration, active, teacher_local_id, specialisation, subject_tag, subject_local_id,
                 max_warnings, calculator_type, deactivated, result_release_policy, results_released, anti_cheating_profile,
                 difficulty_balance_mode, difficulty_mix_easy, difficulty_mix_medium, difficulty_mix_hard,
                 exam_body, std_config_json
          FROM portal_exams
          WHERE school_id = ${schoolId}::uuid
            AND (
              created_online = TRUE
              OR updated_at > ${syncedAt}::timestamptz
              OR local_id IN (
                SELECT DISTINCT exam_local_id FROM portal_questions
                WHERE school_id = ${schoolId}::uuid
                  AND (created_online = TRUE OR updated_at > ${syncedAt}::timestamptz)
              )
            )
        `
      : sql`
          SELECT local_id, name, exam_class, duration, active, teacher_local_id, specialisation, subject_tag, subject_local_id,
                 max_warnings, calculator_type, deactivated, result_release_policy, results_released, anti_cheating_profile,
                 difficulty_balance_mode, difficulty_mix_easy, difficulty_mix_medium, difficulty_mix_hard,
                 exam_body, std_config_json
          FROM portal_exams
          WHERE school_id = ${schoolId}::uuid
            AND (
              created_online = TRUE
              OR local_id IN (
                SELECT DISTINCT exam_local_id FROM portal_questions
                WHERE school_id = ${schoolId}::uuid AND created_online = TRUE
              )
            )
        `,
    syncedAt
      ? sql`
          SELECT local_id, exam_local_id, section_local_id, group_local_id, question,
                 option1, option2, option3, option4, answer, explanation, image_data, display_order, mandatory, difficulty
          FROM portal_questions
          WHERE school_id = ${schoolId}::uuid
            AND (created_online = TRUE OR updated_at > ${syncedAt}::timestamptz)
          ORDER BY exam_local_id ASC, display_order ASC, local_id ASC
        `
      : sql`
          SELECT local_id, exam_local_id, section_local_id, group_local_id, question,
                 option1, option2, option3, option4, answer, explanation, image_data, display_order, mandatory, difficulty
          FROM portal_questions
          WHERE school_id = ${schoolId}::uuid AND created_online = TRUE
          ORDER BY exam_local_id ASC, display_order ASC, local_id ASC
        `,
    sql`
      SELECT a.id, a.student_local_id, s.username AS student_username, a.exam_local_id, e.name AS exam_name,
             a.score, a.total, a.percentage, a.grade_label, a.grade_remark, a.status,
             a.started_at, a.completed_at, a.warnings_count, a.results_released, a.answers_json,
             a.std_paper_json, a.std_result_json, a.synced_to_desktop
      FROM portal_attempts a
      LEFT JOIN portal_students s ON s.school_id = a.school_id AND s.local_id = a.student_local_id
      LEFT JOIN portal_exams e ON e.school_id = a.school_id AND e.local_id = a.exam_local_id
      WHERE a.school_id = ${schoolId}::uuid
        AND a.origin = 'online'
        AND a.submitted = TRUE
        AND a.synced_to_desktop = FALSE
      ORDER BY a.completed_at DESC
    `,
  ]);

  const [copilotMemories, copilotActorPrefs, copilotSchoolPlaybooks, copilotSavedPrompts] = await Promise.all([
    syncedAt
      ? sql`
          SELECT id, actor_role, actor_local_id, category, content, source, active, created_at, updated_at, deleted_at
          FROM portal_copilot_memories
          WHERE school_id = ${schoolId}::uuid
            AND (updated_at > ${syncedAt}::timestamptz OR deleted_at > ${syncedAt}::timestamptz)
        `
      : sql`
          SELECT id, actor_role, actor_local_id, category, content, source, active, created_at, updated_at, deleted_at
          FROM portal_copilot_memories
          WHERE school_id = ${schoolId}::uuid
        `,
    syncedAt
      ? sql`
          SELECT actor_role, actor_local_id, memory_enabled, updated_at
          FROM portal_copilot_actor_prefs
          WHERE school_id = ${schoolId}::uuid
            AND updated_at > ${syncedAt}::timestamptz
        `
      : sql`
          SELECT actor_role, actor_local_id, memory_enabled, updated_at
          FROM portal_copilot_actor_prefs
          WHERE school_id = ${schoolId}::uuid
        `,
    syncedAt
      ? sql`
          SELECT id, category, content, active, created_at, updated_at, deleted_at
          FROM portal_copilot_school_playbooks
          WHERE school_id = ${schoolId}::uuid
            AND (updated_at > ${syncedAt}::timestamptz OR deleted_at > ${syncedAt}::timestamptz)
        `
      : sql`
          SELECT id, category, content, active, created_at, updated_at, deleted_at
          FROM portal_copilot_school_playbooks
          WHERE school_id = ${schoolId}::uuid
        `,
    syncedAt
      ? sql`
          SELECT id, actor_role, actor_local_id, title, prompt, created_at, updated_at, deleted_at
          FROM portal_copilot_saved_prompts
          WHERE school_id = ${schoolId}::uuid
            AND (updated_at > ${syncedAt}::timestamptz OR deleted_at > ${syncedAt}::timestamptz)
        `
      : sql`
          SELECT id, actor_role, actor_local_id, title, prompt, created_at, updated_at, deleted_at
          FROM portal_copilot_saved_prompts
          WHERE school_id = ${schoolId}::uuid
        `,
  ]);

  const [ceExams, ceQuestions, ceStudents, ceAttempts] = await Promise.all([
    syncedAt
      ? sql`
          SELECT local_id, name, description, target_class, duration, passing_score, total_questions_to_show,
                 active, calculator_type, max_warnings, results_released, anti_cheating_profile,
                 difficulty_balance_mode, difficulty_mix_easy, difficulty_mix_medium, difficulty_mix_hard
          FROM portal_ce_exams
          WHERE school_id = ${schoolId}::uuid
            AND (
              created_online = TRUE
              OR updated_at > ${syncedAt}::timestamptz
              OR local_id IN (
                SELECT DISTINCT exam_local_id FROM portal_ce_questions
                WHERE school_id = ${schoolId}::uuid AND (created_online = TRUE OR updated_at > ${syncedAt}::timestamptz)
              )
            )
        `
      : sql`
          SELECT local_id, name, description, target_class, duration, passing_score, total_questions_to_show,
                 active, calculator_type, max_warnings, results_released, anti_cheating_profile,
                 difficulty_balance_mode, difficulty_mix_easy, difficulty_mix_medium, difficulty_mix_hard
          FROM portal_ce_exams
          WHERE school_id = ${schoolId}::uuid AND created_online = TRUE
        `,
    syncedAt
      ? sql`
          SELECT local_id, exam_local_id, section_local_id, group_local_id, question,
                 option1, option2, option3, option4, answer, explanation, image_data, mandatory, points, display_order, difficulty
          FROM portal_ce_questions
          WHERE school_id = ${schoolId}::uuid
            AND (created_online = TRUE OR updated_at > ${syncedAt}::timestamptz)
          ORDER BY exam_local_id ASC, display_order ASC, local_id ASC
        `
      : sql`
          SELECT local_id, exam_local_id, section_local_id, group_local_id, question,
                 option1, option2, option3, option4, answer, explanation, image_data, mandatory, points, display_order, difficulty
          FROM portal_ce_questions
          WHERE school_id = ${schoolId}::uuid AND created_online = TRUE
          ORDER BY exam_local_id ASC, display_order ASC, local_id ASC
        `,
    syncedAt
      ? sql`
          SELECT local_id, exam_local_id, full_name, username, email, password_hash, phone, address, photo
          FROM portal_ce_students
          WHERE school_id = ${schoolId}::uuid
            AND (created_online = TRUE OR updated_at > ${syncedAt}::timestamptz)
        `
      : sql`
          SELECT local_id, exam_local_id, full_name, username, email, password_hash, phone, address, photo
          FROM portal_ce_students
          WHERE school_id = ${schoolId}::uuid AND created_online = TRUE
        `,
    sql`
      SELECT ca.id, ca.local_id, ca.student_local_id, cs.username AS student_username, ca.exam_local_id,
             ca.score, ca.total, ca.percentage, ca.passed, ca.status, ca.reviewed_by, ca.admin_notes,
             ca.warnings_count, ca.completed_at
      FROM portal_ce_attempts ca
      LEFT JOIN portal_ce_students cs ON cs.school_id = ca.school_id AND cs.local_id = ca.student_local_id
      WHERE ca.school_id = ${schoolId}::uuid
        AND (
          (ca.origin = 'online' AND ca.synced_to_desktop = FALSE)
          OR (${syncedAt}::timestamptz IS NOT NULL AND ca.updated_at > ${syncedAt}::timestamptz)
        )
    `,
  ]);

  const usageCutoff = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const [admins, subjects, ceTeacherPerms, examCollabs, schoolSettingsRows, onlineUsageRows] = await Promise.all([
    syncedAt
      ? sql`
          SELECT local_id, username, full_name, password_hash, is_superadmin, photo, created_online, updated_at
          FROM portal_admins
          WHERE school_id = ${schoolId}::uuid
            AND (created_online = TRUE OR updated_at > ${syncedAt}::timestamptz)
          ORDER BY local_id ASC
        `
      : sql`
          SELECT local_id, username, full_name, password_hash, is_superadmin, photo, created_online, updated_at
          FROM portal_admins
          WHERE school_id = ${schoolId}::uuid AND created_online = TRUE
          ORDER BY local_id ASC
        `,
    syncedAt
      ? sql`
          SELECT local_id, sync_uid, name, code, department, active, display_order, deleted_at, updated_at
          FROM portal_subjects
          WHERE school_id = ${schoolId}::uuid
            AND (updated_at > ${syncedAt}::timestamptz OR deleted_at > ${syncedAt}::timestamptz)
        `
      : sql`
          SELECT local_id, sync_uid, name, code, department, active, display_order, deleted_at, updated_at
          FROM portal_subjects
          WHERE school_id = ${schoolId}::uuid
        `,
    syncedAt
      ? sql`
          SELECT local_id, sync_uid, teacher_local_id, permission_level, ce_exam_local_id, granted_by, deleted_at, updated_at
          FROM portal_ce_teacher_permissions
          WHERE school_id = ${schoolId}::uuid
            AND (updated_at > ${syncedAt}::timestamptz OR deleted_at > ${syncedAt}::timestamptz)
        `
      : sql`
          SELECT local_id, sync_uid, teacher_local_id, permission_level, ce_exam_local_id, granted_by, deleted_at, updated_at
          FROM portal_ce_teacher_permissions
          WHERE school_id = ${schoolId}::uuid
        `,
    syncedAt
      ? sql`
          SELECT local_id, sync_uid, exam_local_id, teacher_local_id, access_role, granted_by, deleted_at, updated_at
          FROM portal_exam_collaborators
          WHERE school_id = ${schoolId}::uuid
            AND (updated_at > ${syncedAt}::timestamptz OR deleted_at > ${syncedAt}::timestamptz)
        `
      : sql`
          SELECT local_id, sync_uid, exam_local_id, teacher_local_id, access_role, granted_by, deleted_at, updated_at
          FROM portal_exam_collaborators
          WHERE school_id = ${schoolId}::uuid
        `,
    sql`
      SELECT school_name, allow_student_review, teacher_student_registration_mode, updated_at
      FROM portal_school_settings
      WHERE school_id = ${schoolId}::uuid
      LIMIT 1
    `,
    sql`
      SELECT day_bucket::text AS day_bucket, feature_key, role, surface, source_instance_id, device_class,
             hit_count, error_count, total_duration_ms, unique_actors_json, hourly_hits_json, last_used_at
      FROM portal_usage_feature_daily
      WHERE school_id = ${schoolId}::uuid
        AND surface = 'online'
        AND day_bucket >= ${usageCutoff}::date
    `,
  ]);

  const affectedExamIds = Array.from(
    new Set(
      [
        ...exams.map((e: any) => Number(e.local_id || 0)),
        ...questions.map((q: any) => Number(q.exam_local_id || 0)),
      ].filter((id) => id > 0)
    )
  );

  const affectedCeExamIds = Array.from(
    new Set(
      [
        ...ceExams.map((e: any) => Number(e.local_id || 0)),
        ...ceQuestions.map((q: any) => Number(q.exam_local_id || 0)),
      ].filter((id) => id > 0)
    )
  );

  const [sections, groups, ceSections, ceGroups] = await Promise.all([
    affectedExamIds.length
      ? sql`
          SELECT local_id, exam_local_id, section_name, questions_to_show, randomize, section_order, active
          FROM portal_exam_sections
          WHERE school_id = ${schoolId}::uuid
            AND exam_local_id = ANY(${affectedExamIds}::int[])
          ORDER BY exam_local_id ASC, section_order ASC, local_id ASC
        `
      : Promise.resolve([]),
    affectedExamIds.length
      ? sql`
          SELECT local_id, exam_local_id, section_local_id, group_name, group_type, group_content, instruction_text, group_image_data, display_order
          FROM portal_exam_groups
          WHERE school_id = ${schoolId}::uuid
            AND exam_local_id = ANY(${affectedExamIds}::int[])
          ORDER BY exam_local_id ASC, display_order ASC, local_id ASC
        `
      : Promise.resolve([]),
    affectedCeExamIds.length
      ? sql`
          SELECT local_id, exam_local_id, section_name, section_order, questions_to_show, randomize, active
          FROM portal_ce_sections
          WHERE school_id = ${schoolId}::uuid
            AND exam_local_id = ANY(${affectedCeExamIds}::int[])
          ORDER BY exam_local_id ASC, section_order ASC, local_id ASC
        `
      : Promise.resolve([]),
    affectedCeExamIds.length
      ? sql`
          SELECT local_id, exam_local_id, section_local_id, group_name, group_type, group_content, group_image_data, display_order
          FROM portal_ce_question_groups
          WHERE school_id = ${schoolId}::uuid
            AND exam_local_id = ANY(${affectedCeExamIds}::int[])
          ORDER BY exam_local_id ASC, display_order ASC, local_id ASC
        `
      : Promise.resolve([]),
  ]);

  const exportedSettings = schoolSettingsRows[0]
    ? {
        school_name: String((schoolSettingsRows[0] as any).school_name || ""),
        allow_student_review: (schoolSettingsRows[0] as any).allow_student_review !== false,
        teacher_student_registration_mode: String(
          (schoolSettingsRows[0] as any).teacher_student_registration_mode || "disabled"
        ),
        updated_at: (schoolSettingsRows[0] as any).updated_at
          ? new Date((schoolSettingsRows[0] as any).updated_at).toISOString()
          : new Date().toISOString(),
      }
    : null;

  return {
    admins,
    teachers,
    students,
    exams,
    sections,
    groups,
    questions,
    attempts,
    ce_exams: ceExams,
    ce_sections: ceSections,
    ce_groups: ceGroups,
    ce_questions: ceQuestions,
    ce_students: ceStudents,
    ce_attempts: ceAttempts,
    subjects,
    ce_teacher_permissions: ceTeacherPerms,
    exam_collaborators: examCollabs,
    school_settings: exportedSettings,
    usage_feature_daily: onlineUsageRows,
    copilot_memories: copilotMemories,
    copilot_actor_prefs: copilotActorPrefs,
    copilot_school_playbooks: copilotSchoolPlaybooks,
    copilot_saved_prompts: copilotSavedPrompts,
    summary: {
      admins: admins.length,
      teachers: teachers.length,
      students: students.length,
      exams: exams.length,
      sections: sections.length,
      groups: groups.length,
      questions: questions.length,
      attempts: attempts.length,
      ce_exams: ceExams.length,
      ce_questions: ceQuestions.length,
      ce_students: ceStudents.length,
      ce_attempts: ceAttempts.length,
      subjects: subjects.length,
      ce_teacher_permissions: ceTeacherPerms.length,
      exam_collaborators: examCollabs.length,
      usage_feature_daily: onlineUsageRows.length,
      copilot_memories: copilotMemories.length,
      copilot_actor_prefs: copilotActorPrefs.length,
      copilot_school_playbooks: copilotSchoolPlaybooks.length,
      copilot_saved_prompts: copilotSavedPrompts.length,
    },
  };
}

