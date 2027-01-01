import { ensureUsernameGuard, isUsernameConflict, takenUsername, usernameInUse } from "@/lib/portal-username";
import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/auth";
import {
  attachPortalCookie,
  getPortalSessionFromRequest,
  getTeacherCeGrants,
  loadSchoolGate,
  requirePortalAccess,
  signPortalSession,
} from "@/lib/portal-auth";
import { ensurePortalAuthoringSchema, sanitizePortalImageData } from "@/lib/portal-schema";
import { hashWerkzeugPassword, verifyWerkzeugPassword } from "@/lib/werkzeug-password";
import { logPortalAudit } from "@/lib/portal-audit";

export const dynamic = "force-dynamic";

function normalizeAvatarUrl(raw: unknown): string | null {
  const s = String(raw || "").trim();
  if (!s || s === "default.png" || s === "None" || s === "null") return null;
  return s;
}

export async function GET(req: NextRequest) {
  const session = getPortalSessionFromRequest(req);
  if (!session) {
    return NextResponse.json({ ok: false, authenticated: false }, { status: 200 });
  }
  await ensurePortalAuthoringSchema().catch(() => {});
  const school = await loadSchoolGate(session.schoolId);
  if (!school || school.status !== "active") {
    return NextResponse.json({ ok: false, authenticated: false }, { status: 200 });
  }

  let teacherHasCeAccess = false;
  let teacherStudentRegMode = "disabled";
  let teachersCanReleaseResults = true;
  let allowStudentReview = true;
  let ceGrantsCount = 0;
  let ceGrants: Awaited<ReturnType<typeof getTeacherCeGrants>> = [];
  let academicSession = "2026/2027";
  let currentTerm = "First Term";
  let schoolMotto = "";
  let liveSchoolName = school.school_name;
  let teacherAssignedClasses: string[] = [];
  let teacherFormClass = "";

  let liveUsername = session.username;
  let liveFullName = session.fullName;
  let isSuperAdmin = session.role === "admin" ? Boolean(session.isSuperAdmin || session.localId === 0) : false;
  let photoUrl: string | null = null;
  let liveStudentClass = session.studentClass || "";
  let liveSpecialisation = session.specialisation || "";

  try {
    const sql = getSql();
    const [setRows, scMetaRows, grants, actorRows] = await Promise.all([
      sql`
        SELECT COALESCE(NULLIF(TRIM(school_name), ''), '') AS school_name,
               COALESCE(teacher_student_registration_mode, 'disabled') AS mode,
               COALESCE(allow_teacher_release, TRUE) AS teachers_can_release,
               COALESCE(allow_student_review, TRUE) AS allow_student_review,
               COALESCE(academic_session, '2026/2027') AS academic_session,
               COALESCE(current_term, 'First Term') AS current_term,
               COALESCE(school_motto, '') AS school_motto
        FROM portal_school_settings
        WHERE school_id = ${session.schoolId}::uuid
        LIMIT 1
      `,
      sql`
        SELECT school_name, COALESCE(admin_username, '') AS admin_username, owner_user_id
        FROM schools
        WHERE id = ${session.schoolId}::uuid
        LIMIT 1
      `,
      session.role === "teacher"
        ? getTeacherCeGrants(sql, session.schoolId, session.localId)
        : Promise.resolve([]),
      session.role === "admin"
        ? session.localId > 0
          ? sql`
              SELECT local_id, username, full_name, is_superadmin, photo
              FROM portal_admins
              WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
              LIMIT 1
            `
          : sql`
              SELECT id, email, full_name
              FROM users_hq
              WHERE LOWER(email) = LOWER(${session.username})
              LIMIT 1
            `
        : session.role === "teacher"
        ? sql`
            SELECT username, full_name, classes_json, class_teacher_of, photo
            FROM portal_teachers
            WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
            LIMIT 1
          `
        : sql`
            SELECT username, full_name, student_class, specialisation, photo
            FROM portal_students
            WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
            LIMIT 1
          `,
    ]);

    const sRow = (setRows[0] || {}) as Record<string, any>;
    const scRow = (scMetaRows[0] || {}) as Record<string, any>;
    liveSchoolName = String(sRow.school_name || scRow.school_name || school.school_name || "CogniTara School");
    const schoolAdminUsername = String(scRow.admin_username || "").trim();

    teacherStudentRegMode = String(sRow.mode || "disabled");
    teachersCanReleaseResults = setRows[0] ? Boolean(sRow.teachers_can_release) : true;
    allowStudentReview = setRows[0] ? sRow.allow_student_review !== false : true;
    academicSession = String(sRow.academic_session || "2026/2027");
    currentTerm = String(sRow.current_term || "First Term");
    schoolMotto = String(sRow.school_motto || "");
    ceGrants = grants;
    ceGrantsCount = grants.length;
    teacherHasCeAccess = grants.length > 0;

    if (session.role === "admin") {
      if (session.localId === 0) {
        isSuperAdmin = true;
        if (actorRows[0]) {
          liveUsername = String((actorRows[0] as any).email || session.username);
        }
        liveFullName = liveSchoolName;
        photoUrl = null;
      } else if (actorRows[0]) {
        const ad = actorRows[0] as Record<string, any>;
        liveUsername = String(ad.username || session.username);
        isSuperAdmin =
          Boolean(ad.is_superadmin) ||
          Boolean(schoolAdminUsername && liveUsername.toLowerCase() === schoolAdminUsername.toLowerCase());
        liveFullName = isSuperAdmin
          ? liveSchoolName
          : String(ad.full_name || "").trim() || liveUsername;
        photoUrl = normalizeAvatarUrl(ad.photo);
      } else {
        liveFullName = isSuperAdmin ? liveSchoolName : session.fullName || session.username;
      }
    } else if (session.role === "teacher" && actorRows[0]) {
      const tr = actorRows[0] as Record<string, any>;
      liveUsername = String(tr.username || session.username);
      liveFullName = String(tr.full_name || "").trim() || liveUsername;
      teacherAssignedClasses = Array.isArray(tr.classes_json) ? tr.classes_json.map(String) : [];
      teacherFormClass = String(tr.class_teacher_of || "");
      photoUrl = normalizeAvatarUrl(tr.photo);
    } else if (session.role === "student" && actorRows[0]) {
      const sr = actorRows[0] as Record<string, any>;
      liveUsername = String(sr.username || session.username);
      liveFullName = String(sr.full_name || "").trim() || liveUsername;
      liveStudentClass = String(sr.student_class || liveStudentClass);
      liveSpecialisation = String(sr.specialisation || liveSpecialisation);
      photoUrl = normalizeAvatarUrl(sr.photo);
    }
  } catch {
    // non-fatal fallback if schema not yet initialized
  }

  const liveSession = {
    ...session,
    username: liveUsername,
    fullName: liveFullName,
    ...(session.role === "admin" ? { isSuperAdmin } : {}),
    ...(session.role === "student"
      ? { studentClass: liveStudentClass || undefined, specialisation: liveSpecialisation || undefined }
      : {}),
  };

  const normalizedUser = {
    id: session.localId,
    local_id: session.localId,
    role: session.role,
    username: liveUsername,
    full_name: liveFullName,
    is_super_admin: isSuperAdmin,
    photo_url: photoUrl,
    school_code: school.school_code,
    school_name: liveSchoolName,
    class_name: liveStudentClass || undefined,
    student_class: liveStudentClass || undefined,
    specialisation: liveSpecialisation || undefined,
    assigned_classes: session.role === "teacher" ? teacherAssignedClasses : undefined,
    form_class: session.role === "teacher" ? teacherFormClass || undefined : undefined,
    ce_grants: ceGrants,
    teachers_can_release_results: teachersCanReleaseResults,
    allow_student_review: allowStudentReview,
    teacher_student_registration_mode: teacherStudentRegMode,
    academic_session: academicSession,
    current_term: currentTerm,
    school_motto: schoolMotto,
  };

  return NextResponse.json({
    ok: true,
    authenticated: true,
    session: liveSession,
    user: normalizedUser,
    school: {
      ...school,
      school_name: liveSchoolName,
      portal_enabled: school.online_portal_enabled,
      allow_student_login: school.online_students_enabled,
      allow_teacher_login: school.online_teachers_enabled,
      school_notice: school.online_portal_notice,
      academic_session: academicSession,
      current_term: currentTerm,
      school_motto: schoolMotto,
      teachers_can_release_results: teachersCanReleaseResults,
      allow_student_review: allowStudentReview,
      teacher_student_registration_mode: teacherStudentRegMode,
    },
    teacher_has_ce_access: teacherHasCeAccess,
    ce_grants_count: ceGrantsCount,
    ce_grants: ceGrants,
    teacher_student_registration_mode: teacherStudentRegMode,
    teachers_can_release_results: teachersCanReleaseResults,
    allow_student_review: allowStudentReview,
  });
}

export async function PATCH(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["student", "teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session, school } = gate;

  try {
    await ensurePortalAuthoringSchema();
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      return NextResponse.json({ ok: false, message: "Invalid JSON body." }, { status: 400 });
    }

    const sql = getSql();
    const rawAction = String(body.action || "").trim().toLowerCase();
    const hasProfileFields =
      body.full_name !== undefined ||
      body.username !== undefined ||
      body.photo !== undefined ||
      body.photo_url !== undefined;
    const hasPasswordFields =
      typeof body.new_password === "string" && body.new_password.length > 0;
    const isPasswordOnly =
      rawAction === "password" || (!rawAction && hasPasswordFields && !hasProfileFields);

    const verifyAndUpdatePassword = async (currentPassword: string, newPassword: string): Promise<NextResponse | null> => {
      if (!currentPassword || !newPassword) {
        return NextResponse.json({ ok: false, message: "Enter your current and new passwords." }, { status: 400 });
      }
      if (newPassword.length < 6) {
        return NextResponse.json({ ok: false, message: "New password must be at least 6 characters." }, { status: 400 });
      }

      if (session.role === "student") {
        const rows = await sql`
          SELECT password_hash FROM portal_students
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
          LIMIT 1
        `;
        if (!rows.length || !verifyWerkzeugPassword(currentPassword, String(rows[0].password_hash || ""))) {
          return NextResponse.json({ ok: false, error: "wrong_current_password", message: "Current password is incorrect." }, { status: 400 });
        }
        const nextHash = hashWerkzeugPassword(newPassword);
        await sql`
          UPDATE portal_students
          SET password_hash = ${nextHash}, created_online = TRUE, updated_at = NOW()
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
        `;
      } else if (session.role === "teacher") {
        const rows = await sql`
          SELECT password_hash FROM portal_teachers
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
          LIMIT 1
        `;
        if (!rows.length || !verifyWerkzeugPassword(currentPassword, String(rows[0].password_hash || ""))) {
          return NextResponse.json({ ok: false, error: "wrong_current_password", message: "Current password is incorrect." }, { status: 400 });
        }
        const nextHash = hashWerkzeugPassword(newPassword);
        await sql`
          UPDATE portal_teachers
          SET password_hash = ${nextHash}, created_online = TRUE, updated_at = NOW()
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
        `;
      } else if (session.localId > 0) {
        const rows = await sql`
          SELECT password_hash FROM portal_admins
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
          LIMIT 1
        `;
        if (!rows.length || !verifyWerkzeugPassword(currentPassword, String(rows[0].password_hash || ""))) {
          return NextResponse.json({ ok: false, error: "wrong_current_password", message: "Current password is incorrect." }, { status: 400 });
        }
        const nextHash = hashWerkzeugPassword(newPassword);
        await sql`
          UPDATE portal_admins
          SET password_hash = ${nextHash}, created_online = TRUE, updated_at = NOW()
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
        `;
      } else {
        const rows = await sql`
          SELECT id, password_hash FROM users_hq
          WHERE LOWER(email) = LOWER(${session.username})
          LIMIT 1
        `;
        if (!rows.length || !verifyPassword(currentPassword, String(rows[0].password_hash || ""))) {
          return NextResponse.json({ ok: false, error: "wrong_current_password", message: "Current password is incorrect." }, { status: 400 });
        }
        const nextHash = hashPassword(newPassword);
        await sql`
          UPDATE users_hq SET password_hash = ${nextHash}, updated_at = NOW()
          WHERE id = ${String(rows[0].id)}::uuid
        `;
      }

      await logPortalAudit({
        schoolId: session.schoolId,
        actorRole: session.role,
        actorUsername: session.username,
        action: "Updated account password",
        details: "Changed via Online Portal / Mobile",
      });
      return null;
    };

    if (isPasswordOnly) {
      const pwErr = await verifyAndUpdatePassword(
        String(body.current_password || ""),
        String(body.new_password || "")
      );
      if (pwErr) return pwErr;
      return NextResponse.json({ ok: true, message: "Password updated." });
    }

    if (hasPasswordFields) {
      const pwErr = await verifyAndUpdatePassword(
        String(body.current_password || ""),
        String(body.new_password || "")
      );
      if (pwErr) return pwErr;
    }

    // Load current school & live user state
    const scRows = await sql`
      SELECT s.owner_user_id, s.school_name, COALESCE(s.admin_username, '') AS admin_username,
             COALESCE(NULLIF(TRIM(ps.school_name), ''), s.school_name) AS live_school_name
      FROM schools s
      LEFT JOIN portal_school_settings ps ON ps.school_id = s.id
      WHERE s.id = ${session.schoolId}::uuid
      LIMIT 1
    `;
    const scMeta = (scRows[0] || {}) as Record<string, any>;
    let liveSchoolName = String(scMeta.live_school_name || scMeta.school_name || school.school_name || "CogniTara School");
    const schoolAdminUsername = String(scMeta.admin_username || "").trim();
    const ownerUserId = scMeta.owner_user_id ? String(scMeta.owner_user_id) : "";

    let currentUsername = session.username;
    let currentFullName = session.fullName;
    let currentPhoto = "";
    let isSuperAdmin = false;

    if (session.role === "student") {
      const r = await sql`
        SELECT username, full_name, photo FROM portal_students
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
        LIMIT 1
      `;
      if (r[0]) {
        currentUsername = String(r[0].username || currentUsername);
        currentFullName = String(r[0].full_name || currentUsername);
        currentPhoto = String(r[0].photo || "");
      }
    } else if (session.role === "teacher") {
      const r = await sql`
        SELECT username, full_name, photo FROM portal_teachers
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
        LIMIT 1
      `;
      if (r[0]) {
        currentUsername = String(r[0].username || currentUsername);
        currentFullName = String(r[0].full_name || currentUsername);
        currentPhoto = String(r[0].photo || "");
      }
    } else if (session.localId > 0) {
      const r = await sql`
        SELECT username, full_name, is_superadmin, photo FROM portal_admins
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
        LIMIT 1
      `;
      if (r[0]) {
        currentUsername = String(r[0].username || currentUsername);
        isSuperAdmin =
          Boolean(r[0].is_superadmin) ||
          Boolean(schoolAdminUsername && currentUsername.toLowerCase() === schoolAdminUsername.toLowerCase());
        currentFullName = isSuperAdmin
          ? liveSchoolName
          : String(r[0].full_name || "").trim() || currentUsername;
        currentPhoto = String(r[0].photo || "");
      } else {
        isSuperAdmin = Boolean(session.isSuperAdmin);
        currentFullName = isSuperAdmin ? liveSchoolName : currentFullName;
      }
    } else {
      isSuperAdmin = true;
      currentFullName = liveSchoolName;
    }

    // Validate optional full_name
    let nextFullName = currentFullName;
    if (body.full_name !== undefined) {
      nextFullName = String(body.full_name || "").trim().slice(0, 140);
      if (nextFullName.length < 2) {
        return NextResponse.json(
          {
            ok: false,
            message:
              session.role === "admin" && isSuperAdmin
                ? "Enter a school name of at least 2 characters."
                : "Enter a display name of at least 2 characters.",
          },
          { status: 400 }
        );
      }
    }

    // Validate optional username
    let nextUsername = currentUsername;
    if (body.username !== undefined) {
      nextUsername = String(body.username || "").trim().slice(0, 80);
      if (nextUsername.length < 3) {
        return NextResponse.json({ ok: false, message: "Username must be at least 3 characters." }, { status: 400 });
      }
      if (nextUsername.toLowerCase() !== currentUsername.toLowerCase()) {
        await ensureUsernameGuard();
        if(await usernameInUse(session.schoolId,nextUsername,session.role,session.localId))return takenUsername();
        if (session.role === "student") {
          const dup = await sql`
            SELECT 1 FROM portal_students
            WHERE school_id = ${session.schoolId}::uuid AND LOWER(username) = LOWER(${nextUsername}) AND local_id != ${session.localId}
            LIMIT 1
          `;
          if (dup.length) {
            return NextResponse.json({ ok: false, error: "username_taken", message: "That username is already in use." }, { status: 409 });
          }
        } else if (session.role === "teacher") {
          const dup = await sql`
            SELECT 1 FROM portal_teachers
            WHERE school_id = ${session.schoolId}::uuid AND LOWER(username) = LOWER(${nextUsername}) AND local_id != ${session.localId}
            LIMIT 1
          `;
          if (dup.length) {
            return NextResponse.json({ ok: false, error: "username_taken", message: "That username is already in use." }, { status: 409 });
          }
        } else if (session.localId > 0) {
          const dup = await sql`
            SELECT 1 FROM portal_admins
            WHERE school_id = ${session.schoolId}::uuid AND LOWER(username) = LOWER(${nextUsername}) AND local_id != ${session.localId}
            LIMIT 1
          `;
          if (dup.length) {
            return NextResponse.json({ ok: false, error: "username_taken", message: "That administrator username is already in use." }, { status: 409 });
          }
        } else if (ownerUserId) {
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextUsername)) {
            return NextResponse.json(
              { ok: false, error: "invalid_email", message: "The primary Cloud owner login must be a valid email address." },
              { status: 400 }
            );
          }
          nextUsername = nextUsername.toLowerCase();
          const dup = await sql`
            SELECT 1 FROM users_hq
            WHERE LOWER(email) = LOWER(${nextUsername}) AND id != ${ownerUserId}::uuid
            LIMIT 1
          `;
          if (dup.length) {
            return NextResponse.json({ ok: false, error: "username_taken", message: "That email is already in use." }, { status: 409 });
          }
        }
      }
    }

    // Validate optional photo (base64 data URL)
    let nextPhoto = currentPhoto;
    if (body.photo !== undefined || body.photo_url !== undefined) {
      const rawPhoto = body.photo !== undefined ? body.photo : body.photo_url;
      if (rawPhoto === null || String(rawPhoto).trim() === "") {
        nextPhoto = "";
      } else {
        const sanitized = sanitizePortalImageData(rawPhoto, 650_000);
        if (!sanitized) {
          return NextResponse.json(
            { ok: false, message: "Profile photo must be a valid PNG, JPG, WEBP, or GIF image under 480 KB." },
            { status: 400 }
          );
        }
        nextPhoto = sanitized;
      }
    }

    if (session.role === "student") {
      await sql`
        UPDATE portal_students
        SET full_name = ${nextFullName},
            username = ${nextUsername},
            photo = ${nextPhoto},
            created_online = TRUE,
            updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
      `;
    } else if (session.role === "teacher") {
      await sql`
        UPDATE portal_teachers
        SET full_name = ${nextFullName},
            username = ${nextUsername},
            photo = ${nextPhoto},
            created_online = TRUE,
            updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
      `;
    } else if (isSuperAdmin) {
      if (body.full_name !== undefined) {
        liveSchoolName = nextFullName;
        await sql`
          UPDATE schools
          SET school_name = ${nextFullName},
              admin_full_name = ${nextFullName},
              updated_at = NOW()
          WHERE id = ${session.schoolId}::uuid
        `;
        await sql`
          INSERT INTO portal_school_settings (school_id, school_name, updated_at)
          VALUES (${session.schoolId}::uuid, ${nextFullName}, NOW())
          ON CONFLICT (school_id) DO UPDATE SET
            school_name = EXCLUDED.school_name,
            updated_at = NOW()
        `;
        if (ownerUserId) {
          await sql`
            UPDATE users_hq
            SET full_name = ${nextFullName}, updated_at = NOW()
            WHERE id = ${ownerUserId}::uuid
          `;
        }
      }
      if (session.localId > 0) {
        await sql`
          UPDATE portal_admins
          SET username = ${nextUsername},
              photo = ${nextPhoto},
              created_online = TRUE,
              updated_at = NOW()
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
        `;
        if (nextUsername.toLowerCase() !== currentUsername.toLowerCase()) {
          await sql`
            UPDATE schools
            SET admin_username = ${nextUsername}, updated_at = NOW()
            WHERE id = ${session.schoolId}::uuid
          `;
        }
      } else if (ownerUserId && nextUsername.toLowerCase() !== currentUsername.toLowerCase()) {
        await sql`
          UPDATE users_hq
          SET email = ${nextUsername}, updated_at = NOW()
          WHERE id = ${ownerUserId}::uuid
        `;
      }
      nextFullName = liveSchoolName;
    } else {
      // Regular co-administrator: update ONLY their own portal_admins row, NEVER school_name!
      await sql`
        UPDATE portal_admins
        SET full_name = ${nextFullName},
            username = ${nextUsername},
            photo = ${nextPhoto},
            created_online = TRUE,
            updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
      `;
    }

    const updatedPayload = {
      schoolId: session.schoolId,
      schoolCode: session.schoolCode,
      role: session.role,
      localId: session.localId,
      username: nextUsername,
      fullName: nextFullName,
      ...(session.role === "admin" ? { isSuperAdmin } : {}),
      studentClass: session.studentClass,
      specialisation: session.specialisation,
    };
    const token = signPortalSession(updatedPayload);
    const updatedSchool = await loadSchoolGate(session.schoolId);
    const finalPhotoUrl = normalizeAvatarUrl(nextPhoto);

    const res = NextResponse.json({
      ok: true,
      token,
      session: updatedPayload,
      user: {
        id: updatedPayload.localId,
        local_id: updatedPayload.localId,
        role: updatedPayload.role,
        username: updatedPayload.username,
        full_name: updatedPayload.fullName,
        is_super_admin: session.role === "admin" ? isSuperAdmin : false,
        photo_url: finalPhotoUrl,
        school_code: updatedPayload.schoolCode,
        school_name: liveSchoolName,
        class_name: updatedPayload.studentClass || undefined,
        student_class: updatedPayload.studentClass || undefined,
        specialisation: updatedPayload.specialisation || undefined,
      },
      school: {
        ...(updatedSchool || school),
        school_name: liveSchoolName,
        portal_enabled: (updatedSchool || school).online_portal_enabled,
        allow_student_login: (updatedSchool || school).online_students_enabled,
        allow_teacher_login: (updatedSchool || school).online_teachers_enabled,
        school_notice: (updatedSchool || school).online_portal_notice,
      },
      message: "Profile updated.",
    });
    attachPortalCookie(res, token, req);
    return res;
  } catch (err) {
    if(isUsernameConflict(err))return takenUsername();
    console.error("Portal auth/me PATCH error:", err);
    return NextResponse.json({ ok: false, message: "Could not update account right now." }, { status: 500 });
  }
}
