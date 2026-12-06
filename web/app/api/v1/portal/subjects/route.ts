import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { requirePortalAccess } from "@/lib/portal-auth";
import { logPortalAudit } from "@/lib/portal-audit";
import {
  listPortalSubjects,
  normalizeDepartment,
  normalizeSubjectCode,
  slugSubjectUid,
  STANDARD_SCHOOL_SUBJECTS,
} from "@/lib/subject-catalog";
import { recordPortalFeatureUsage } from "@/lib/usage-telemetry";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["admin", "teacher"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  const includeInactive = req.nextUrl.searchParams.get("include_inactive") === "1" && session.role === "admin";
  const subjects = await listPortalSubjects(session.schoolId, includeInactive, true);
  return NextResponse.json({ ok: true, subjects });
}

export async function POST(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  void recordPortalFeatureUsage({
    schoolId: session.schoolId,
    featureKey: "subject_catalog",
    role: "admin",
    actorId: session.localId,
    userAgent: req.headers.get("user-agent"),
  });

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action || "create").trim().toLowerCase();
  const sql = getSql();

  if (action === "seed_standard") {
    const existing = await listPortalSubjects(session.schoolId, true, false);
    const existingLow = new Set(existing.map((s) => s.name.toLowerCase()));
    const usedUids = new Set(existing.map((s) => s.sync_uid));
    let nextId = Math.max(500000, ...existing.map((s) => s.local_id));
    let nextOrder = existing.length + 1;
    let added = 0;

    for (const [name, code, dept] of STANDARD_SCHOOL_SUBJECTS) {
      if (existingLow.has(name.toLowerCase())) continue;
      nextId += 1;
      let uid = slugSubjectUid(name);
      let n = 2;
      while (usedUids.has(uid)) uid = `${slugSubjectUid(name)}-${n++}`;
      await sql`
        INSERT INTO portal_subjects (
          school_id, local_id, sync_uid, name, code, department, active, display_order, deleted_at, created_at, updated_at
        ) VALUES (
          ${session.schoolId}::uuid, ${nextId}, ${uid}, ${name}, ${code}, ${dept}, TRUE, ${nextOrder}, NULL, NOW(), NOW()
        )
        ON CONFLICT (school_id, sync_uid) DO UPDATE
        SET name = EXCLUDED.name, code = EXCLUDED.code, department = EXCLUDED.department,
            active = TRUE, deleted_at = NULL, updated_at = NOW()
      `;
      existingLow.add(name.toLowerCase());
      usedUids.add(uid);
      nextOrder += 1;
      added += 1;
    }

    await logPortalAudit({
      schoolId: session.schoolId,
      actorRole: "admin",
      actorUsername: session.username,
      action: `Seeded ${added} standard school subject(s)`,
    });
    const subjects = await listPortalSubjects(session.schoolId, true, true);
    return NextResponse.json({ ok: true, added, subjects, message: `Added ${added} standard subject(s).` });
  }

  if (action === "merge") {
    const sourceId = Number(body.source_id);
    const targetId = Number(body.target_id);
    if (!Number.isInteger(sourceId) || !Number.isInteger(targetId) || sourceId === targetId) {
      return NextResponse.json({ ok: false, message: "Choose two different subjects to merge." }, { status: 400 });
    }
    const rows = await sql`
      SELECT local_id, name FROM portal_subjects
      WHERE school_id = ${session.schoolId}::uuid AND local_id IN (${sourceId}, ${targetId}) AND deleted_at IS NULL
    `;
    const src = (rows as Record<string, any>[]).find((r) => Number(r.local_id) === sourceId);
    const dst = (rows as Record<string, any>[]).find((r) => Number(r.local_id) === targetId);
    if (!src || !dst) {
      return NextResponse.json({ ok: false, message: "Subject not found." }, { status: 404 });
    }
    await sql`
      UPDATE portal_exams
      SET subject_local_id = ${targetId}, subject_tag = ${String(dst.name)}, created_online = TRUE, updated_at = NOW()
      WHERE school_id = ${session.schoolId}::uuid
        AND (subject_local_id = ${sourceId} OR LOWER(TRIM(COALESCE(subject_tag, ''))) = LOWER(${String(src.name)}))
    `;
    await sql`
      UPDATE portal_subjects
      SET active = FALSE, deleted_at = NOW(), updated_at = NOW()
      WHERE school_id = ${session.schoolId}::uuid AND local_id = ${sourceId}
    `;
    await logPortalAudit({
      schoolId: session.schoolId,
      actorRole: "admin",
      actorUsername: session.username,
      action: `Merged subject "${src.name}" into "${dst.name}"`,
    });
    const subjects = await listPortalSubjects(session.schoolId, true, true);
    return NextResponse.json({ ok: true, subjects, message: `Merged "${src.name}" into "${dst.name}".` });
  }

  const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (!name) {
    return NextResponse.json({ ok: false, message: "Subject name is required." }, { status: 400 });
  }
  const code = normalizeSubjectCode(body.code, name);
  const dept = normalizeDepartment(body.department);
  const existing = await listPortalSubjects(session.schoolId, true, false);
  if (existing.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
    return NextResponse.json({ ok: false, message: `Subject "${name}" already exists.` }, { status: 409 });
  }
  const maxRows = await sql`
    SELECT GREATEST(500000, COALESCE(MAX(local_id), 500000))::int AS max_id,
           COALESCE(MAX(display_order), 0)::int AS max_ord
    FROM portal_subjects WHERE school_id = ${session.schoolId}::uuid
  `;
  const nextId = Number(maxRows[0]?.max_id || 500000) + 1;
  const nextOrder = Number(maxRows[0]?.max_ord || 0) + 1;
  const baseUid = slugSubjectUid(name);
  const uidConflict = await sql`
    SELECT local_id, name, deleted_at FROM portal_subjects
    WHERE school_id = ${session.schoolId}::uuid AND sync_uid = ${baseUid}
    LIMIT 1
  `;
  const uid =
    uidConflict.length &&
    uidConflict[0].deleted_at === null &&
    String(uidConflict[0].name || "").trim().toLowerCase() !== name.toLowerCase()
      ? `${baseUid}-${nextId}`
      : baseUid;

  await sql`
    INSERT INTO portal_subjects (
      school_id, local_id, sync_uid, name, code, department, active, display_order, deleted_at, created_at, updated_at
    ) VALUES (
      ${session.schoolId}::uuid, ${nextId}, ${uid}, ${name}, ${code}, ${dept}, TRUE, ${nextOrder}, NULL, NOW(), NOW()
    )
    ON CONFLICT (school_id, sync_uid) DO UPDATE
    SET name = EXCLUDED.name, code = EXCLUDED.code, department = EXCLUDED.department,
        active = TRUE, deleted_at = NULL, updated_at = NOW()
  `;

  await logPortalAudit({
    schoolId: session.schoolId,
    actorRole: "admin",
    actorUsername: session.username,
    action: `Added school subject "${name}" (${code}, ${dept})`,
  });
  const subjects = await listPortalSubjects(session.schoolId, true, true);
  return NextResponse.json({ ok: true, subjects, message: `Added subject "${name}".` }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const localId = Number(body.local_id);
  if (!Number.isInteger(localId) || localId <= 0) {
    return NextResponse.json({ ok: false, message: "Invalid subject local_id." }, { status: 400 });
  }
  const sql = getSql();
  const rows = await sql`
    SELECT local_id, name, code, department, active
    FROM portal_subjects
    WHERE school_id = ${session.schoolId}::uuid AND local_id = ${localId} AND deleted_at IS NULL
    LIMIT 1
  `;
  if (!rows.length) {
    return NextResponse.json({ ok: false, message: "Subject not found." }, { status: 404 });
  }
  const cur = rows[0] as Record<string, any>;
  const oldName = String(cur.name);
  const newName = body.name !== undefined ? String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 80) : oldName;
  if (!newName) return NextResponse.json({ ok: false, message: "Subject name cannot be empty." }, { status: 400 });
  const dupRows = await sql`
    SELECT local_id FROM portal_subjects
    WHERE school_id = ${session.schoolId}::uuid
      AND local_id <> ${localId}
      AND deleted_at IS NULL
      AND LOWER(TRIM(name)) = LOWER(${newName})
    LIMIT 1
  `;
  if (dupRows.length) {
    return NextResponse.json({ ok: false, message: `Another subject named "${newName}" already exists.` }, { status: 409 });
  }
  const newCode = body.code !== undefined ? normalizeSubjectCode(body.code, newName) : String(cur.code || "");
  const newDept = body.department !== undefined ? normalizeDepartment(body.department) : String(cur.department || "General");
  const newActive = body.active !== undefined ? Boolean(body.active) : Boolean(cur.active);

  await sql`
    UPDATE portal_subjects
    SET name = ${newName}, code = ${newCode}, department = ${newDept}, active = ${newActive}, updated_at = NOW()
    WHERE school_id = ${session.schoolId}::uuid AND local_id = ${localId}
  `;

  if (newName !== oldName) {
    await sql`
      UPDATE portal_exams
      SET subject_tag = ${newName}, subject_local_id = ${localId}, created_online = TRUE, updated_at = NOW()
      WHERE school_id = ${session.schoolId}::uuid
        AND (subject_local_id = ${localId} OR LOWER(TRIM(COALESCE(subject_tag, ''))) = LOWER(${oldName}))
    `;
  }

  const subjects = await listPortalSubjects(session.schoolId, true, true);
  return NextResponse.json({ ok: true, subjects, message: `Updated subject "${newName}".` });
}

export async function DELETE(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  const localId = Number(req.nextUrl.searchParams.get("local_id"));
  if (!Number.isInteger(localId) || localId <= 0) {
    return NextResponse.json({ ok: false, message: "Invalid subject local_id." }, { status: 400 });
  }
  const sql = getSql();
  const rows = await sql`
    SELECT local_id, name FROM portal_subjects
    WHERE school_id = ${session.schoolId}::uuid AND local_id = ${localId} AND deleted_at IS NULL
    LIMIT 1
  `;
  if (!rows.length) {
    return NextResponse.json({ ok: false, message: "Subject not found." }, { status: 404 });
  }
  const name = String(rows[0].name);
  if (name.toLowerCase() === "general") {
    return NextResponse.json({ ok: false, message: "Default 'General' subject cannot be deleted." }, { status: 400 });
  }

  const cntRows = await sql`
    SELECT COUNT(*)::int AS cnt FROM portal_exams
    WHERE school_id = ${session.schoolId}::uuid
      AND (subject_local_id = ${localId} OR LOWER(TRIM(COALESCE(subject_tag, ''))) = LOWER(${name}))
  `;
  const cnt = Number(cntRows[0]?.cnt || 0);
  if (cnt > 0) {
    await sql`
      UPDATE portal_subjects SET active = FALSE, updated_at = NOW()
      WHERE school_id = ${session.schoolId}::uuid AND local_id = ${localId}
    `;
  } else {
    await sql`
      UPDATE portal_subjects SET active = FALSE, deleted_at = NOW(), updated_at = NOW()
      WHERE school_id = ${session.schoolId}::uuid AND local_id = ${localId}
    `;
  }
  const subjects = await listPortalSubjects(session.schoolId, true, true);
  return NextResponse.json({
    ok: true,
    action: cnt > 0 ? "archived" : "deleted",
    subjects,
    message: cnt > 0 ? `Archived "${name}" (used by ${cnt} exam(s)).` : `Deleted "${name}".`,
  });
}
