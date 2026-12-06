import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { requirePortalAccess } from "@/lib/portal-auth";
import { ensurePortalAuthoringSchema } from "@/lib/portal-schema";
import { logPortalAudit } from "@/lib/portal-audit";
import { hashWerkzeugPassword } from "@/lib/werkzeug-password";

export const dynamic = "force-dynamic";

function normalizeRegMode(raw: unknown): "disabled" | "pending_approval" | "direct_approve" {
  const v = String(raw || "").trim().toLowerCase();
  if (v === "pending_approval" || v === "direct_approve") return v;
  return "disabled";
}

function resolveAllowedClasses(teacherRow: Record<string, any> | null, schoolClasses: string[]) {
  const assigned: string[] = [];
  const seen = new Set<string>();
  const add = (v: unknown) => {
    const clean = String(v || "").trim();
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      assigned.push(clean);
    }
  };
  if (teacherRow) {
    if (Array.isArray(teacherRow.classes_json)) {
      for (const c of teacherRow.classes_json) add(c);
    }
    add(teacherRow.primary_class);
    add(teacherRow.class_teacher_of);
  }
  if (assigned.length > 0) {
    return { allowedClasses: assigned, isRestricted: true };
  }
  return {
    allowedClasses: schoolClasses.length ? schoolClasses : ["JSS 1", "JSS 2", "JSS 3", "SS 1", "SS 2", "SS 3"],
    isRestricted: false,
  };
}

export async function GET(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["teacher"]);
  if (!gate.ok) return gate.response;
  const { session, school } = gate;

  try {
    await ensurePortalAuthoringSchema();
    const sql = getSql();
    const [setRows, teacherRows, recentRows] = await Promise.all([
      sql`
        SELECT school_name, school_motto, academic_session, current_term, school_logo_b64,
               classes_json, COALESCE(teacher_student_registration_mode, 'disabled') AS mode
        FROM portal_school_settings
        WHERE school_id = ${session.schoolId}::uuid
        LIMIT 1
      `,
      sql`
        SELECT local_id, username, full_name, primary_class, classes_json, class_teacher_of
        FROM portal_teachers
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
        LIMIT 1
      `,
      sql`
        SELECT local_id, username, full_name, email, student_class, specialisation, status,
               registered_by_name, updated_at
        FROM portal_students
        WHERE school_id = ${session.schoolId}::uuid
          AND registered_by_role = 'teacher'
          AND registered_by_teacher_id = ${session.localId}
        ORDER BY updated_at DESC, local_id DESC
        LIMIT 60
      `,
    ]);

    const pset = (setRows[0] || {}) as Record<string, any>;
    const teacher = (teacherRows[0] || null) as Record<string, any> | null;
    const mode = normalizeRegMode(pset.mode);
    const schoolClasses: string[] = Array.isArray(pset.classes_json) ? pset.classes_json : [];
    const { allowedClasses, isRestricted } = resolveAllowedClasses(teacher, schoolClasses);

    return NextResponse.json({
      ok: true,
      mode,
      allowed_classes: allowedClasses,
      is_restricted: isRestricted,
      school: {
        ...school,
        portal_school_name: String(pset.school_name || school.school_name),
        school_motto: String(pset.school_motto || ""),
        academic_session: String(pset.academic_session || "2026/2027"),
        current_term: String(pset.current_term || "First Term"),
        school_logo_b64: String(pset.school_logo_b64 || ""),
      },
      recent_students: recentRows,
    });
  } catch (err) {
    console.error("Portal teacher students GET error:", err);
    return NextResponse.json({ ok: false, message: "Could not load student registration settings." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["teacher"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  try {
    await ensurePortalAuthoringSchema();
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ ok: false, message: "Invalid JSON body." }, { status: 400 });

    const sql = getSql();
    const [setRows, teacherRows] = await Promise.all([
      sql`
        SELECT classes_json, COALESCE(teacher_student_registration_mode, 'disabled') AS mode
        FROM portal_school_settings
        WHERE school_id = ${session.schoolId}::uuid
        LIMIT 1
      `,
      sql`
        SELECT local_id, username, full_name, primary_class, classes_json, class_teacher_of
        FROM portal_teachers
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
        LIMIT 1
      `,
    ]);

    const pset = (setRows[0] || {}) as Record<string, any>;
    const teacher = (teacherRows[0] || null) as Record<string, any> | null;
    const mode = normalizeRegMode(pset.mode);
    if (mode === "disabled") {
      return NextResponse.json(
        {
          ok: false,
          message: "Teacher student registration is currently disabled by your school administrator.",
        },
        { status: 403 }
      );
    }

    const fullName = String(body.full_name || "").trim().slice(0, 120);
    const rawUsername = String(body.username || "").trim().slice(0, 60);
    const password = String(body.password || "").trim() || "student123";
    const studentClass = String(body.student_class || body.class || "").trim().slice(0, 60);
    const specialisation = String(body.specialisation || "General").trim().slice(0, 60) || "General";
    const email = String(body.email || "").trim().slice(0, 120);

    if (fullName.length < 2) {
      return NextResponse.json({ ok: false, message: "Enter the student's full name." }, { status: 400 });
    }
    const username =
      rawUsername ||
      fullName
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, ".")
        .replace(/^[._-]+|[._-]+$/g, "");
    if (username.length < 2 || /\s/.test(username)) {
      return NextResponse.json({ ok: false, message: "Enter a valid username with no spaces." }, { status: 400 });
    }
    if (password.length < 4) {
      return NextResponse.json({ ok: false, message: "Password must be at least 4 characters." }, { status: 400 });
    }
    if (!studentClass) {
      return NextResponse.json({ ok: false, message: "Select a class for the student." }, { status: 400 });
    }

    const schoolClasses: string[] = Array.isArray(pset.classes_json) ? pset.classes_json : [];
    const { allowedClasses, isRestricted } = resolveAllowedClasses(teacher, schoolClasses);
    const allowedMap = new Map(allowedClasses.map((c) => [c.toLowerCase(), c]));
    if (isRestricted && !allowedMap.has(studentClass.toLowerCase())) {
      return NextResponse.json(
        {
          ok: false,
          message: `You can only register students into your assigned classes (${allowedClasses.join(", ")}).`,
        },
        { status: 403 }
      );
    }
    const canonicalClass = allowedMap.get(studentClass.toLowerCase()) || studentClass;

    // Case-insensitive duplicate check across ALL portal_students rows (pending + approved)
    const dup = await sql`
      SELECT 1 FROM portal_students
      WHERE school_id = ${session.schoolId}::uuid AND LOWER(username) = LOWER(${username})
      LIMIT 1
    `;
    if (dup.length) {
      return NextResponse.json(
        { ok: false, message: `Username '${username}' is already taken.` },
        { status: 400 }
      );
    }

    const maxRows = await sql`
      SELECT GREATEST(100000, COALESCE(MAX(local_id), 100000))::int AS max_id
      FROM portal_students
      WHERE school_id = ${session.schoolId}::uuid AND local_id < 900000
    `;
    const nextLocalId = Number(maxRows[0]?.max_id || 100000) + 1;
    const status = mode === "direct_approve" ? "approved" : "pending";
    const teacherName = String(teacher?.full_name || session.fullName || session.username);

    await sql`
      INSERT INTO portal_students (
        school_id, local_id, username, password_hash, full_name, email,
        student_class, specialisation, status, photo,
        registered_by_role, registered_by_teacher_id, registered_by_name,
        created_online, updated_at
      ) VALUES (
        ${session.schoolId}::uuid, ${nextLocalId}, ${username}, ${hashWerkzeugPassword(password)},
        ${fullName}, ${email}, ${canonicalClass}, ${specialisation}, ${status}, 'default.png',
        'teacher', ${session.localId}, ${teacherName}, TRUE, NOW()
      )
    `;

    await logPortalAudit({
      schoolId: session.schoolId,
      actorRole: "teacher",
      actorUsername: session.username,
      action:
        status === "approved"
          ? `Registered student "${fullName}" (@${username}) directly`
          : `Submitted student "${fullName}" (@${username}) for Admin approval`,
      details: `Class: ${canonicalClass}`,
    });

    return NextResponse.json(
      {
        ok: true,
        mode,
        status,
        student_local_id: nextLocalId,
        username,
        full_name: fullName,
        student_class: canonicalClass,
        message:
          status === "approved"
            ? `Registered ${fullName} (@${username}) directly into ${canonicalClass}.`
            : `Submitted ${fullName} (@${username}) for Administrator approval.`,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Portal teacher students POST error:", err);
    return NextResponse.json({ ok: false, message: "Could not register student." }, { status: 500 });
  }
}
