import { ensureUsernameGuard, isUsernameConflict, takenUsername, usernameInUse } from "@/lib/portal-username";
import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { requirePortalAccess } from "@/lib/portal-auth";
import { ensurePortalAuthoringSchema, sanitizePortalImageData } from "@/lib/portal-schema";
import { hashWerkzeugPassword } from "@/lib/werkzeug-password";
import { logPortalAudit } from "@/lib/portal-audit";
import { recordPortalFeatureUsage } from "@/lib/usage-telemetry";

export const dynamic = "force-dynamic";

function normalizeSpecialisationsByClass(
  rawMap: unknown,
  assignments: Array<{ class_name?: string; specialisation?: string }>
): Record<string, string[]> | null {
  if (rawMap && typeof rawMap === "object" && !Array.isArray(rawMap)) {
    const out: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(rawMap as Record<string, unknown>)) {
      const cls = String(k || "").trim().slice(0, 60);
      if (!cls) continue;
      const arr = Array.isArray(v)
        ? Array.from(new Set(v.map((x) => String(x || "").trim().slice(0, 60)).filter(Boolean)))
        : typeof v === "string" && v.trim()
        ? [v.trim().slice(0, 60)]
        : [];
      out[cls] = arr.length ? arr : ["General"];
    }
    return out;
  }
  if (assignments.length) {
    const out: Record<string, string[]> = {};
    for (const a of assignments) {
      const cls = String(a.class_name || "").trim().slice(0, 60);
      const spec = String(a.specialisation || "General").trim().slice(0, 60) || "General";
      if (!cls) continue;
      if (!out[cls]) out[cls] = [];
      if (!out[cls].includes(spec)) out[cls].push(spec);
    }
    return out;
  }
  return null;
}

export async function GET(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["admin", "teacher"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;
  await ensurePortalAuthoringSchema();
  const sql = getSql();
  if (!req.nextUrl.searchParams.get("check_username")) {
    void recordPortalFeatureUsage({
      schoolId: session.schoolId,
      featureKey: session.role === "admin" ? "student_management" : "teacher_student_registration",
      role: session.role,
      actorId: session.localId,
      userAgent: req.headers.get("user-agent"),
    });
  }

  const checkUsername = String(req.nextUrl.searchParams.get("check_username") || "").trim();
  const checkKind = String(req.nextUrl.searchParams.get("kind") || "student").trim().toLowerCase();
  const excludeLocalId = Number(req.nextUrl.searchParams.get("exclude_local_id") || 0);
  if (checkUsername) {
    const available = !await usernameInUse(session.schoolId, checkUsername, checkKind, excludeLocalId);
    return NextResponse.json({ ok:true, available, scope:"school" });
  }

  const singleKind = String(req.nextUrl.searchParams.get("single") || "");
  const singleId = Number(req.nextUrl.searchParams.get("local_id") || 0);
  if (singleKind === "teacher" && singleId > 0 && session.role === "admin") {
    const [tRows, sRows] = await Promise.all([
      sql`SELECT local_id, username, full_name, primary_class, classes_json, specialisations_json, specialisations_by_class_json, class_teacher_of, photo FROM portal_teachers WHERE school_id = ${session.schoolId}::uuid AND local_id = ${singleId} LIMIT 1`,
      sql`SELECT classes_json FROM portal_school_settings WHERE school_id = ${session.schoolId}::uuid LIMIT 1`,
    ]);
    if (!tRows.length) return NextResponse.json({ ok: false, message: "Teacher not found." }, { status: 404 });
    const t = tRows[0] as Record<string, any>;
    return NextResponse.json({
      ok: true,
      teacher: {
        ...t,
        photo_url: String(t.photo || "").trim() || null,
        specialisations_by_class: t.specialisations_by_class_json && typeof t.specialisations_by_class_json === "object" ? t.specialisations_by_class_json : {},
      },
      classes: Array.isArray(sRows[0]?.classes_json) && sRows[0].classes_json.length ? sRows[0].classes_json : ["Grade 7", "Grade 8", "Grade 9", "Grade 10", "Grade 11", "Grade 12"],
    });
  }
  if (singleKind === "student" && singleId > 0) {
    const [stRows, sRows] = await Promise.all([
      sql`SELECT local_id, username, full_name, email, student_class, specialisation, status, photo, registered_by_role, registered_by_teacher_id, registered_by_name FROM portal_students WHERE school_id = ${session.schoolId}::uuid AND local_id = ${singleId} LIMIT 1`,
      sql`SELECT classes_json FROM portal_school_settings WHERE school_id = ${session.schoolId}::uuid LIMIT 1`,
    ]);
    if (!stRows.length) return NextResponse.json({ ok: false, message: "Student not found." }, { status: 404 });
    const st = stRows[0] as Record<string, any>;
    return NextResponse.json({
      ok: true,
      student: { ...st, photo_url: String(st.photo || "").trim() || null },
      classes: Array.isArray(sRows[0]?.classes_json) && sRows[0].classes_json.length ? sRows[0].classes_json : ["Grade 7", "Grade 8", "Grade 9", "Grade 10", "Grade 11", "Grade 12"],
    });
  }

  const [studentsRaw, teachersRaw, adminsRaw, settingsRows, schoolRows, attemptRows, teacherExamRows] = await Promise.all([
    sql`
      SELECT local_id, username, full_name, email, student_class, specialisation, status, photo,
             COALESCE(registered_by_role, 'admin') AS registered_by_role,
             registered_by_teacher_id,
             COALESCE(registered_by_name, '') AS registered_by_name,
             created_online, updated_at
      FROM portal_students
      WHERE school_id = ${session.schoolId}::uuid
      ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, student_class ASC, full_name ASC
      LIMIT 600
    `,
    sql`
      SELECT local_id, username, full_name, primary_class, classes_json, specialisations_json,
             specialisations_by_class_json, class_teacher_of, photo, created_online
      FROM portal_teachers
      WHERE school_id = ${session.schoolId}::uuid
      ORDER BY full_name ASC
      LIMIT 250
    `,
    session.role === "admin"
      ? sql`
          SELECT local_id, username, full_name, is_superadmin, photo, created_online, updated_at
          FROM portal_admins
          WHERE school_id = ${session.schoolId}::uuid
          ORDER BY is_superadmin DESC, local_id ASC
        `
      : Promise.resolve([]),
    sql`SELECT school_name, classes_json, academic_session, current_term FROM portal_school_settings WHERE school_id = ${session.schoolId}::uuid LIMIT 1`,
    sql`SELECT school_name, admin_username FROM schools WHERE id = ${session.schoolId}::uuid LIMIT 1`,
    sql`
      SELECT a.student_local_id, a.exam_local_id, a.score, a.total, a.percentage, a.submitted, e.name AS exam_name
      FROM portal_attempts a
      LEFT JOIN portal_exams e ON e.school_id = a.school_id AND e.local_id = a.exam_local_id
      WHERE a.school_id = ${session.schoolId}::uuid
    `,
    sql`
      SELECT teacher_local_id, COUNT(*)::int AS cnt
      FROM portal_exams
      WHERE school_id = ${session.schoolId}::uuid AND teacher_local_id IS NOT NULL
      GROUP BY teacher_local_id
    `,
  ]);

  const liveSchoolName =
    String(settingsRows[0]?.school_name || "").trim() ||
    String(schoolRows[0]?.school_name || "").trim() ||
    "School";
  const primaryAdminUsername = String(schoolRows[0]?.admin_username || "").trim().toLowerCase();

  const admins = (adminsRaw as Record<string, any>[]).map((ad) => {
    const uname = String(ad.username || "");
    const rowIsSuper =
      Boolean(ad.is_superadmin) ||
      (Boolean(primaryAdminUsername) && uname.trim().toLowerCase() === primaryAdminUsername);
    const personalName = String(ad.full_name || "").trim() || uname;
    return {
      local_id: Number(ad.local_id),
      username: uname,
      full_name: rowIsSuper ? liveSchoolName : personalName,
      personal_full_name: String(ad.full_name || ""),
      is_superadmin: rowIsSuper,
      is_super_admin: rowIsSuper,
      photo_url: String(ad.photo || "").trim() || null,
      created_online: Boolean(ad.created_online),
      updated_at: ad.updated_at,
    };
  });

  let currentAdminIsSuper = false;
  if (session.role === "admin") {
    if (session.localId === 0) {
      currentAdminIsSuper = true;
    } else {
      const meAdmin = admins.find((a) => Number(a.local_id) === session.localId);
      currentAdminIsSuper = meAdmin ? Boolean(meAdmin.is_super_admin) : Boolean(session.isSuperAdmin);
    }
  }

  const examsByTeacher = new Map<number, number>();
  for (const row of teacherExamRows as Record<string, any>[]) {
    examsByTeacher.set(Number(row.teacher_local_id), Number(row.cnt || 0));
  }

  const teachers: Record<string, any>[] = (teachersRaw as Record<string, any>[]).map((t) => ({
    ...t,
    photo_url: String(t.photo || "").trim() || null,
    specialisations_by_class:
      t.specialisations_by_class_json && typeof t.specialisations_by_class_json === "object"
        ? t.specialisations_by_class_json
        : {},
    exams_authored: examsByTeacher.get(Number(t.local_id)) || 0,
  }));

  const attByStudent = new Map<
    number,
    Array<{ exam_local_id: number; exam_name: string; score: number; total: number; percentage: number; submitted: boolean }>
  >();
  for (const a of attemptRows as Record<string, any>[]) {
    const sid = Number(a.student_local_id);
    const list = attByStudent.get(sid) || [];
    list.push({
      exam_local_id: Number(a.exam_local_id),
      exam_name: String(a.exam_name || `Exam #${a.exam_local_id}`),
      score: Number(a.score || 0),
      total: Number(a.total || 0),
      percentage: Number(a.percentage || 0),
      submitted: Boolean(a.submitted),
    });
    attByStudent.set(sid, list);
  }

  let teacherClasses: string[] = [];
  let classTeacherOf = "";
  if (session.role === "teacher") {
    const me = teachers.find((t) => Number(t.local_id) === session.localId);
    if (me) {
      teacherClasses = Array.isArray(me.classes_json) ? me.classes_json.map(String) : [];
      if (me.primary_class && !teacherClasses.includes(String(me.primary_class))) {
        teacherClasses.unshift(String(me.primary_class));
      }
      classTeacherOf = String(me.class_teacher_of || "");
    }
  }

  const students = (studentsRaw as Record<string, any>[])
    .filter((s) => {
      if (session.role !== "teacher") return true;
      if (!teacherClasses.length && !classTeacherOf) return true;
      return teacherClasses.includes(String(s.student_class)) || (classTeacherOf && String(s.student_class) === classTeacherOf);
    })
    .map((s) => {
      const atts = attByStudent.get(Number(s.local_id)) || [];
      const done = atts.filter((x) => x.submitted);
      const avg = done.length ? Math.round((done.reduce((acc, x) => acc + x.percentage, 0) / done.length) * 10) / 10 : null;
      return {
        ...s,
        photo_url: String(s.photo || "").trim() || null,
        exams_taken: done.length,
        avg_score: avg,
        attempts: atts,
      };
    });

  const classes =
    Array.isArray(settingsRows[0]?.classes_json) && settingsRows[0].classes_json.length
      ? settingsRows[0].classes_json
      : ["Grade 7", "Grade 8", "Grade 9", "Grade 10", "Grade 11", "Grade 12"];

  return NextResponse.json({
    ok: true,
    students,
    teachers,
    admins,
    classes,
    academic_session: String(settingsRows[0]?.academic_session || "2026/2027"),
    class_teacher_of: classTeacherOf,
    current_admin_local_id: session.role === "admin" ? session.localId : null,
    current_admin_is_super: currentAdminIsSuper,
  });
}

export async function POST(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["admin", "teacher"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ ok: false, message: "Invalid JSON body." }, { status: 400 });
    await ensurePortalAuthoringSchema();
    const sql = getSql();
    const action = String(body.action || "").trim();

    // Teacher (class teacher only, scoped to own class) or Admin: Bulk promote, retain/repeat, or graduate students
    if (action === "promote_students" || action === "progress_students") {
      let teacherClassScope: string | null = null;
      if (session.role === "teacher") {
        const tRows = await sql`
          SELECT class_teacher_of
          FROM portal_teachers
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
          LIMIT 1
        `;
        const assignedClass = String(tRows[0]?.class_teacher_of || "").trim();
        if (!assignedClass) {
          return NextResponse.json(
            { ok: false, message: "Only an assigned Class Teacher or Admin can promote or graduate students." },
            { status: 403 }
          );
        }
        teacherClassScope = assignedClass;
      }

      const rawItems = Array.isArray(body.decisions)
        ? (body.decisions as Array<Record<string, any>>)
        : Array.isArray(body.promotions)
        ? (body.promotions as Array<Record<string, any>>)
        : Array.isArray(body.updates)
        ? (body.updates as Array<Record<string, any>>)
        : [];
      if (!rawItems.length) {
        return NextResponse.json({ ok: false, message: "No student decisions supplied." }, { status: 400 });
      }
      let promoted = 0;
      let retained = 0;
      let graduated = 0;
      for (const u of rawItems) {
        const sid = Number(u.student_local_id ?? u.local_id ?? u.student_id);
        if (!Number.isInteger(sid) || sid <= 0) continue;
        const decision = String(u.decision || u.action || "promote").trim().toLowerCase();
        const targetClass = String(u.target_class || u.to_class || "").trim().slice(0, 60);
        const targetSpec = String(u.specialisation || "").trim().slice(0, 60);
        if (decision === "graduate" || (decision === "promote" && targetClass.toLowerCase() === "graduated")) {
          const updated = teacherClassScope
            ? await sql`
                UPDATE portal_students
                SET student_class = 'Graduated',
                    status = 'graduated',
                    created_online = TRUE,
                    updated_at = NOW()
                WHERE school_id = ${session.schoolId}::uuid
                  AND local_id = ${sid}
                  AND LOWER(student_class) = LOWER(${teacherClassScope})
                RETURNING local_id
              `
            : await sql`
                UPDATE portal_students
                SET student_class = 'Graduated',
                    status = 'graduated',
                    created_online = TRUE,
                    updated_at = NOW()
                WHERE school_id = ${session.schoolId}::uuid AND local_id = ${sid}
                RETURNING local_id
              `;
          if (updated.length) graduated++;
        } else if (decision === "repeat" || decision === "retain") {
          if (teacherClassScope) {
            const existsInScope = await sql`
              SELECT 1 FROM portal_students
              WHERE school_id = ${session.schoolId}::uuid
                AND local_id = ${sid}
                AND LOWER(student_class) = LOWER(${teacherClassScope})
              LIMIT 1
            `;
            if (existsInScope.length) retained++;
          } else {
            retained++;
          }
        } else if (decision === "promote" && targetClass) {
          const updated = teacherClassScope
            ? await sql`
                UPDATE portal_students
                SET student_class = ${targetClass},
                    specialisation = COALESCE(NULLIF(${targetSpec}, ''), specialisation),
                    created_online = TRUE,
                    updated_at = NOW()
                WHERE school_id = ${session.schoolId}::uuid
                  AND local_id = ${sid}
                  AND LOWER(student_class) = LOWER(${teacherClassScope})
                RETURNING local_id
              `
            : await sql`
                UPDATE portal_students
                SET student_class = ${targetClass},
                    specialisation = COALESCE(NULLIF(${targetSpec}, ''), specialisation),
                    created_online = TRUE,
                    updated_at = NOW()
                WHERE school_id = ${session.schoolId}::uuid AND local_id = ${sid}
                RETURNING local_id
              `;
          if (updated.length) promoted++;
        }
      }
      const totalProcessed = promoted + retained + graduated;
      const summaryParts: string[] = [];
      if (promoted > 0) summaryParts.push(`${promoted} promoted`);
      if (retained > 0) summaryParts.push(`${retained} retained`);
      if (graduated > 0) summaryParts.push(`${graduated} graduated`);
      const summaryText = summaryParts.length ? summaryParts.join(", ") : `${totalProcessed} processed`;
      await logPortalAudit({
        schoolId: session.schoolId,
        actorRole: session.role,
        actorUsername: session.username,
        action: "Executed student class progression",
        details: summaryText,
      });
      return NextResponse.json({
        ok: true,
        promoted,
        retained,
        graduated,
        total_processed: totalProcessed,
        message: `Processed ${totalProcessed} student(s) (${summaryText}).`,
      });
    }

    if (session.role !== "admin") {
      return NextResponse.json({ ok: false, message: "Admin privileges required." }, { status: 403 });
    }

    if (action === "approve_all_pending") {
      const res = await sql`
        UPDATE portal_students
        SET status = 'approved', updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid AND status = 'pending'
        RETURNING local_id
      `;
      await logPortalAudit({
        schoolId: session.schoolId,
        actorRole: "admin",
        actorUsername: session.username,
        action: "Approved all pending students",
        details: `${res.length} student(s) approved`,
      });
      return NextResponse.json({ ok: true, count: res.length, message: `Approved ${res.length} pending student(s).` });
    }

    if (action === "reset_attempt") {
      const studentLocalId = Number(body.student_local_id);
      const examLocalId = Number(body.exam_local_id);
      if (!Number.isInteger(studentLocalId) || !Number.isInteger(examLocalId)) {
        return NextResponse.json({ ok: false, message: "Select a student and exam to reset." }, { status: 400 });
      }
      await sql`
        DELETE FROM portal_attempts
        WHERE school_id = ${session.schoolId}::uuid
          AND student_local_id = ${studentLocalId}
          AND exam_local_id = ${examLocalId}
      `;
      await logPortalAudit({
        schoolId: session.schoolId,
        actorRole: "admin",
        actorUsername: session.username,
        action: `Reset exam attempt for student #${studentLocalId}`,
        details: `Exam #${examLocalId}`,
      });
      return NextResponse.json({ ok: true, message: "Exam attempt reset. The student can retake the paper." });
    }

    const kind = body.kind === "teacher" ? "teacher" : body.kind === "admin" ? "admin" : "student";
    const username = String(body.username || "").trim().slice(0, 80);
    const password = String(body.password || "");
    const fullName = String(body.full_name || "").trim().slice(0, 140) || username;

    if (username.length < 3 || password.length < 4) {
      return NextResponse.json({ ok: false, message: "Username (3+ chars) and password (4+ chars) are required." }, { status: 400 });
    }

    await ensureUsernameGuard();
    if(await usernameInUse(session.schoolId, username)) return takenUsername();
    const pwdHash = hashWerkzeugPassword(password);
    const photo = sanitizePortalImageData(body.photo ?? body.photo_url ?? "", 320_000);

    if (kind === "admin") {
      if (password.length < 6) {
        return NextResponse.json({ ok: false, message: "Administrator password must be at least 6 characters." }, { status: 400 });
      }
      const dupRows = await sql`
        SELECT 1 FROM portal_admins
        WHERE school_id = ${session.schoolId}::uuid AND LOWER(username) = LOWER(${username})
        LIMIT 1
      `;
      if (dupRows.length) {
        return NextResponse.json({ ok: false, message: "That administrator username already exists in this school." }, { status: 409 });
      }
      const maxRows = await sql`
        SELECT GREATEST(100000, COALESCE(MAX(local_id), 100000))::int AS max_id
        FROM portal_admins WHERE school_id = ${session.schoolId}::uuid
      `;
      const nextId = Number(maxRows[0]?.max_id || 100000) + 1;
      await sql`
        INSERT INTO portal_admins (
          school_id, local_id, username, full_name, password_hash, is_superadmin, photo, created_online, updated_at
        ) VALUES (
          ${session.schoolId}::uuid, ${nextId}, ${username}, ${fullName}, ${pwdHash}, FALSE, ${photo}, TRUE, NOW()
        )
      `;
      await logPortalAudit({
        schoolId: session.schoolId,
        actorRole: "admin",
        actorUsername: session.username,
        action: `Created administrator account "${fullName}"`,
        details: `@${username}`,
      });
      return NextResponse.json(
        {
          ok: true,
          local_id: nextId,
          full_name: fullName,
          username,
          is_super_admin: false,
          message: `Administrator "${fullName}" (@${username}) created.`,
        },
        { status: 201 }
      );
    }

    if (kind === "teacher") {
      const assignments = Array.isArray(body.assignments) ? (body.assignments as Array<{ class_name?: string; specialisation?: string }>) : [];
      const specByClass = normalizeSpecialisationsByClass(body.specialisations_by_class, assignments) || {};
      const specMapClasses = Object.keys(specByClass);
      const classes = assignments.length
        ? Array.from(new Set(assignments.map((a) => String(a.class_name || "").trim()).filter(Boolean)))
        : Array.isArray(body.classes)
        ? body.classes.map((c) => String(c || "").trim()).filter(Boolean)
        : specMapClasses.length
        ? specMapClasses
        : String(body.classes || "")
            .split(",")
            .map((c) => c.trim())
            .filter(Boolean);
      const specValuesFromMap = Array.from(new Set(Object.values(specByClass).flat().filter(Boolean)));
      const specs = assignments.length
        ? Array.from(new Set(assignments.map((a) => String(a.specialisation || "General").trim()).filter(Boolean)))
        : specValuesFromMap.length
        ? specValuesFromMap
        : ["General"];
      const classTeacherOf = String(body.class_teacher_of || "").trim().slice(0, 60);

      const maxRows = await sql`
        SELECT GREATEST(100000, COALESCE(MAX(local_id), 100000))::int AS max_id
        FROM portal_teachers WHERE school_id = ${session.schoolId}::uuid
      `;
      const nextId = Number(maxRows[0]?.max_id || 100000) + 1;
      await sql`
        INSERT INTO portal_teachers (
          school_id, local_id, username, password_hash, full_name, primary_class,
          classes_json, specialisations_json, specialisations_by_class_json, class_teacher_of, photo, created_online, updated_at
        ) VALUES (
          ${session.schoolId}::uuid, ${nextId}, ${username}, ${pwdHash}, ${fullName},
          ${classes[0] || ""}, ${JSON.stringify(classes)}::jsonb, ${JSON.stringify(specs)}::jsonb,
          ${JSON.stringify(specByClass)}::jsonb, ${classTeacherOf}, ${photo}, TRUE, NOW()
        )
      `;
      await logPortalAudit({
        schoolId: session.schoolId,
        actorRole: "admin",
        actorUsername: session.username,
        action: `Created teacher account "${fullName}"`,
        details: `@${username} · ${classes.join(", ") || "All classes"}`,
      });
      return NextResponse.json({ ok: true, local_id: nextId, message: `Teacher "${fullName}" created.` }, { status: 201 });
    }

    const studentClass = String(body.student_class || "").trim().slice(0, 60);
    const specialisation = String(body.specialisation || "General").trim().slice(0, 60) || "General";
    const email = String(body.email || "").trim().slice(0, 120);
    const maxRows = await sql`
      SELECT GREATEST(100000, COALESCE(MAX(local_id), 100000))::int AS max_id
      FROM portal_students WHERE school_id = ${session.schoolId}::uuid AND local_id < 900000
    `;
    const nextId = Number(maxRows[0]?.max_id || 100000) + 1;
    await sql`
      INSERT INTO portal_students (
        school_id, local_id, username, password_hash, full_name, email,
        student_class, specialisation, status, photo, created_online, updated_at
      ) VALUES (
        ${session.schoolId}::uuid, ${nextId}, ${username}, ${pwdHash}, ${fullName},
        ${email}, ${studentClass}, ${specialisation}, 'approved', ${photo}, TRUE, NOW()
      )
    `;
    await logPortalAudit({
      schoolId: session.schoolId,
      actorRole: "admin",
      actorUsername: session.username,
      action: `Registered student "${fullName}"`,
      details: `@${username} · ${studentClass} (${specialisation})`,
    });
    return NextResponse.json({ ok: true, local_id: nextId, message: `Student "${fullName}" registered.` }, { status: 201 });
  } catch (err: any) {
    if(isUsernameConflict(err))return takenUsername();
    const msg = String(err?.message || "");
    if (msg.toLowerCase().includes("unique")) {
      return NextResponse.json({ ok: false, message: "That username already exists in this school." }, { status: 409 });
    }
    console.error("Portal roster POST error:", err);
    return NextResponse.json({ ok: false, message: "Could not add account." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ ok: false, message: "Invalid request." }, { status: 400 });
    const kind = String(body.kind || "student");
    const localId = Number(body.local_id);
    if (!Number.isInteger(localId)) {
      return NextResponse.json({ ok: false, message: "Valid local_id required." }, { status: 400 });
    }
    await ensurePortalAuthoringSchema();
    const sql = getSql();

    if (!["student","teacher","admin"].includes(kind)) return NextResponse.json({ok:false,message:"Unknown role."},{status:400});
    const editedUsername=body.username === undefined ? null : String(body.username || "").trim().slice(0,80);
    if(editedUsername!==null){
      if(editedUsername.length<3) return NextResponse.json({ok:false,message:"Choose a username with at least 3 characters."},{status:400});
      await ensureUsernameGuard();
      if(await usernameInUse(session.schoolId, editedUsername, kind, localId))return takenUsername();
    }
    if (kind === "admin") {
      const [targetRows, schoolRows, actorRows] = await Promise.all([
        sql`
          SELECT local_id, username, full_name, is_superadmin
          FROM portal_admins
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${localId}
          LIMIT 1
        `,
        sql`
          SELECT school_name, admin_username, owner_user_id
          FROM schools
          WHERE id = ${session.schoolId}::uuid
          LIMIT 1
        `,
        session.localId > 0
          ? sql`
              SELECT local_id, username, is_superadmin
              FROM portal_admins
              WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
              LIMIT 1
            `
          : Promise.resolve([]),
      ]);

      const targetRow = targetRows[0];
      if (!targetRow) {
        return NextResponse.json({ ok: false, message: "Administrator account not found." }, { status: 404 });
      }
      const schoolRow = schoolRows[0];
      const actorRow = actorRows[0];
      const primaryAdminUsername = String(schoolRow?.admin_username || "").trim().toLowerCase();
      const targetIsSuper =
        Boolean(targetRow.is_superadmin) ||
        (Boolean(primaryAdminUsername) && String(targetRow.username || "").trim().toLowerCase() === primaryAdminUsername);
      const actorIsSuper =
        session.localId === 0 ||
        Boolean(session.isSuperAdmin) ||
        Boolean(actorRow?.is_superadmin) ||
        (Boolean(primaryAdminUsername) &&
          String(actorRow?.username || session.username || "").trim().toLowerCase() === primaryAdminUsername);

      if (targetIsSuper && !actorIsSuper) {
        return NextResponse.json(
          { ok: false, message: "Only the primary Super Admin can edit or reset the Super Admin account." },
          { status: 403 }
        );
      }

      const rawFullName = body.full_name !== undefined ? String(body.full_name || "").trim().slice(0, 140) : null;
      const rawUsername = body.username !== undefined ? String(body.username || "").trim().slice(0, 80) : null;
      const newPassword = body.password !== undefined ? String(body.password || "") : "";

      if (rawFullName === null && rawUsername === null && newPassword.length === 0) {
        return NextResponse.json(
          { ok: false, message: "Provide full_name, username, or a new password to update." },
          { status: 400 }
        );
      }

      if (rawUsername !== null) {
        if (rawUsername.length < 3) {
          return NextResponse.json({ ok: false, message: "Username must be at least 3 characters." }, { status: 400 });
        }
        const dupRows = await sql`
          SELECT 1 FROM portal_admins
          WHERE school_id = ${session.schoolId}::uuid
            AND LOWER(username) = LOWER(${rawUsername})
            AND local_id <> ${localId}
          LIMIT 1
        `;
        if (dupRows.length) {
          return NextResponse.json({ ok: false, message: "That administrator username is already taken." }, { status: 409 });
        }
      }

      if (newPassword.length > 0 && newPassword.length < 6) {
        return NextResponse.json(
          { ok: false, message: "Administrator password must be at least 6 characters." },
          { status: 400 }
        );
      }

      const nextUsername = rawUsername !== null ? rawUsername : String(targetRow.username || "");
      const nextHash = newPassword.length > 0 ? hashWerkzeugPassword(newPassword) : null;
      const hasPhotoUpdate = body.photo !== undefined || body.photo_url !== undefined;
      const nextPhoto = hasPhotoUpdate ? sanitizePortalImageData(body.photo ?? body.photo_url ?? "", 320_000) : null;

      if (targetIsSuper) {
        if (rawFullName !== null && rawFullName.length > 0) {
          await sql`
            UPDATE schools
            SET school_name = ${rawFullName},
                admin_full_name = ${rawFullName},
                updated_at = NOW()
            WHERE id = ${session.schoolId}::uuid
          `;
          await sql`
            INSERT INTO portal_school_settings (school_id, school_name, updated_at)
            VALUES (${session.schoolId}::uuid, ${rawFullName}, NOW())
            ON CONFLICT (school_id) DO UPDATE SET
              school_name = EXCLUDED.school_name,
              updated_at = NOW()
          `;
          if (schoolRow?.owner_user_id) {
            await sql`
              UPDATE users_hq
              SET full_name = ${rawFullName}
              WHERE id = ${String(schoolRow.owner_user_id)}::uuid
            `;
          }
        }
        if (rawUsername !== null) {
          await sql`
            UPDATE schools
            SET admin_username = ${nextUsername},
                updated_at = NOW()
            WHERE id = ${session.schoolId}::uuid
          `;
        }
        await sql`
          UPDATE portal_admins
          SET username = ${nextUsername},
              full_name = CASE WHEN ${rawFullName !== null && rawFullName.length > 0} THEN ${rawFullName || ""} ELSE full_name END,
              password_hash = COALESCE(${nextHash}, password_hash),
              photo = CASE WHEN ${hasPhotoUpdate} THEN ${nextPhoto || ""} ELSE photo END,
              updated_at = NOW()
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${localId}
        `;
      } else {
        const nextFullName =
          rawFullName !== null
            ? rawFullName || nextUsername
            : String(targetRow.full_name || "").trim() || nextUsername;
        await sql`
          UPDATE portal_admins
          SET username = ${nextUsername},
              full_name = ${nextFullName},
              password_hash = COALESCE(${nextHash}, password_hash),
              photo = CASE WHEN ${hasPhotoUpdate} THEN ${nextPhoto || ""} ELSE photo END,
              created_online = TRUE,
              updated_at = NOW()
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${localId}
        `;
      }

      await logPortalAudit({
        schoolId: session.schoolId,
        actorRole: "admin",
        actorUsername: session.username,
        action: `Updated administrator #${localId} (@${nextUsername})`,
        details: newPassword.length > 0 ? "Profile & password updated" : "Profile updated",
      });
      return NextResponse.json({ ok: true, message: "Administrator account updated." });
    }

    if (kind === "teacher") {
      const fullName = String(body.full_name || "").trim().slice(0, 140);
      const assignments = Array.isArray(body.assignments) ? (body.assignments as Array<{ class_name?: string; specialisation?: string }>) : [];
      const specByClass = normalizeSpecialisationsByClass(body.specialisations_by_class, assignments);
      const classes = assignments.length
        ? Array.from(new Set(assignments.map((a) => String(a.class_name || "").trim()).filter(Boolean)))
        : Array.isArray(body.classes)
        ? body.classes.map((c) => String(c || "").trim()).filter(Boolean)
        : specByClass
        ? Object.keys(specByClass)
        : null;
      const specValuesFromMap = specByClass
        ? Array.from(new Set(Object.values(specByClass).flat().filter(Boolean)))
        : [];
      const specs = assignments.length
        ? Array.from(new Set(assignments.map((a) => String(a.specialisation || "General").trim()).filter(Boolean)))
        : specByClass !== null
        ? (specValuesFromMap.length ? specValuesFromMap : ["General"])
        : null;
      const classTeacherOf = body.class_teacher_of !== undefined ? String(body.class_teacher_of || "").trim().slice(0, 60) : null;
      const newPassword = String(body.password || "");
      const hasPhotoUpdate = body.photo !== undefined || body.photo_url !== undefined;
      const nextPhoto = hasPhotoUpdate ? sanitizePortalImageData(body.photo ?? body.photo_url ?? "", 320_000) : null;

      await sql`
        UPDATE portal_teachers
        SET username=coalesce(${editedUsername}::text,username), full_name = COALESCE(NULLIF(${fullName}, ''), full_name),
            primary_class = CASE WHEN ${classes !== null} THEN ${classes?.[0] || ""} ELSE primary_class END,
            classes_json = CASE WHEN ${classes !== null} THEN ${JSON.stringify(classes || [])}::jsonb ELSE classes_json END,
            specialisations_json = CASE WHEN ${specs !== null} THEN ${JSON.stringify(specs || ["General"])}::jsonb ELSE specialisations_json END,
            specialisations_by_class_json = CASE WHEN ${specByClass !== null} THEN ${JSON.stringify(specByClass || {})}::jsonb ELSE specialisations_by_class_json END,
            class_teacher_of = CASE WHEN ${classTeacherOf !== null} THEN ${classTeacherOf || ""} ELSE class_teacher_of END,
            photo = CASE WHEN ${hasPhotoUpdate} THEN ${nextPhoto || ""} ELSE photo END,
            password_hash = CASE WHEN ${newPassword.length >= 4} THEN ${newPassword.length >= 4 ? hashWerkzeugPassword(newPassword) : ""} ELSE password_hash END,
            updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${localId}
      `;
      await logPortalAudit({
        schoolId: session.schoolId,
        actorRole: "admin",
        actorUsername: session.username,
        action: `Updated teacher #${localId}`,
        details: fullName || undefined,
      });
      return NextResponse.json({ ok: true, message: "Teacher account updated." });
    }

    // Student full edit or status update
    const status = body.status !== undefined ? String(body.status).trim().toLowerCase() : null;
    if (status && !["approved", "pending", "suspended", "graduated", "alumni"].includes(status)) {
      return NextResponse.json({ ok: false, message: "Invalid student status." }, { status: 400 });
    }
    const fullName = body.full_name !== undefined ? String(body.full_name || "").trim().slice(0, 140) : null;
    const studentClass = body.student_class !== undefined ? String(body.student_class || "").trim().slice(0, 60) : null;
    const specialisation = body.specialisation !== undefined ? String(body.specialisation || "").trim().slice(0, 60) : null;
    const email = body.email !== undefined ? String(body.email || "").trim().slice(0, 120) : null;
    const newPassword = String(body.password || "");
    const hasPhotoUpdate = body.photo !== undefined || body.photo_url !== undefined;
    const nextPhoto = hasPhotoUpdate ? sanitizePortalImageData(body.photo ?? body.photo_url ?? "", 320_000) : null;

    await sql`
      UPDATE portal_students
      SET username=coalesce(${editedUsername}::text,username), full_name = CASE WHEN ${fullName !== null && fullName !== ""} THEN ${fullName || ""} ELSE full_name END,
          student_class = CASE WHEN ${studentClass !== null} THEN ${studentClass || ""} ELSE student_class END,
          specialisation = CASE WHEN ${specialisation !== null} THEN ${specialisation || ""} ELSE specialisation END,
          email = CASE WHEN ${email !== null} THEN ${email || ""} ELSE email END,
          status = CASE WHEN ${status !== null} THEN ${status || "approved"} ELSE status END,
          photo = CASE WHEN ${hasPhotoUpdate} THEN ${nextPhoto || ""} ELSE photo END,
          password_hash = CASE WHEN ${newPassword.length >= 4} THEN ${newPassword.length >= 4 ? hashWerkzeugPassword(newPassword) : ""} ELSE password_hash END,
          updated_at = NOW()
      WHERE school_id = ${session.schoolId}::uuid AND local_id = ${localId}
    `;
    await logPortalAudit({
      schoolId: session.schoolId,
      actorRole: "admin",
      actorUsername: session.username,
      action: status ? `Set student #${localId} status to ${status}` : `Updated student #${localId}`,
      details: fullName || undefined,
    });
    return NextResponse.json({ ok: true, message: status ? `Student status updated to ${status}.` : "Student profile updated." });
  } catch (err) {
    if(isUsernameConflict(err))return takenUsername();
    console.error("Portal roster PATCH error:", err);
    return NextResponse.json({ ok: false, message: "Could not update account." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  const kind = String(req.nextUrl.searchParams.get("kind") || "student").toLowerCase();
  const localId = Number(req.nextUrl.searchParams.get("local_id") || 0);
  if (!Number.isInteger(localId) || localId <= 0) {
    return NextResponse.json({ ok: false, message: "Valid local_id is required." }, { status: 400 });
  }

  await ensurePortalAuthoringSchema();
  const sql = getSql();
  if (kind === "admin") {
    if (localId === session.localId) {
      return NextResponse.json({ ok: false, message: "You cannot delete your own active administrator account." }, { status: 400 });
    }
    const [targetRows, schoolRows] = await Promise.all([
      sql`
        SELECT local_id, username, is_superadmin
        FROM portal_admins
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${localId}
        LIMIT 1
      `,
      sql`
        SELECT admin_username
        FROM schools
        WHERE id = ${session.schoolId}::uuid
        LIMIT 1
      `,
    ]);
    const targetRow = targetRows[0];
    if (!targetRow) {
      return NextResponse.json({ ok: false, message: "Administrator account not found." }, { status: 404 });
    }
    const primaryAdminUsername = String(schoolRows[0]?.admin_username || "").trim().toLowerCase();
    const targetIsSuper =
      Boolean(targetRow.is_superadmin) ||
      (Boolean(primaryAdminUsername) && String(targetRow.username || "").trim().toLowerCase() === primaryAdminUsername);
    if (targetIsSuper) {
      return NextResponse.json(
        { ok: false, message: "The primary desktop Super Admin account cannot be removed." },
        { status: 400 }
      );
    }
    const countRows = await sql`SELECT COUNT(*)::int AS c FROM portal_admins WHERE school_id = ${session.schoolId}::uuid`;
    if (Number(countRows[0]?.c || 0) <= 1) {
      return NextResponse.json({ ok: false, message: "At least one administrator account must remain active." }, { status: 400 });
    }
    await sql`DELETE FROM portal_admins WHERE school_id = ${session.schoolId}::uuid AND local_id = ${localId}`;
    await logPortalAudit({ schoolId: session.schoolId, actorRole: "admin", actorUsername: session.username, action: `Deleted administrator #${localId} (@${targetRow.username})` });
    return NextResponse.json({ ok: true, message: "Administrator removed." });
  }

  if (kind === "teacher") {
    await sql`DELETE FROM portal_teachers WHERE school_id = ${session.schoolId}::uuid AND local_id = ${localId}`;
    await logPortalAudit({ schoolId: session.schoolId, actorRole: "admin", actorUsername: session.username, action: `Deleted teacher #${localId}` });
    return NextResponse.json({ ok: true, message: "Teacher removed." });
  }

  await sql`DELETE FROM portal_attempts WHERE school_id = ${session.schoolId}::uuid AND student_local_id = ${localId}`;
  await sql`DELETE FROM portal_students WHERE school_id = ${session.schoolId}::uuid AND local_id = ${localId}`;
  await logPortalAudit({ schoolId: session.schoolId, actorRole: "admin", actorUsername: session.username, action: `Deleted student #${localId}` });
  return NextResponse.json({ ok: true, message: "Student removed." });
}
