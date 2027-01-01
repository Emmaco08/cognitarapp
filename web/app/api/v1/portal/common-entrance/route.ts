import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import {
  CE_TIER_RANK,
  CePermissionLevel,
  requirePortalAccess,
  resolvePortalCeAccess,
} from "@/lib/portal-auth";
import { logPortalAudit } from "@/lib/portal-audit";
import {
  ensurePortalAuthoringSchema,
  ensurePortalCeSchema,
  resolveCanonicalAnswer,
  sanitizePortalImageData,
} from "@/lib/portal-schema";
import { hashWerkzeugPassword } from "@/lib/werkzeug-password";
import { recordPortalFeatureUsage } from "@/lib/usage-telemetry";
import { normalizeMix } from "@/lib/question-balancer";
import { isStudentAnswerCorrect } from "@/lib/portal-grading";

export const dynamic = "force-dynamic";

function slugUsername(raw: string): string {
  const cleaned = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, ".")
    .replace(/^[._-]+|[._-]+$/g, "");
  return cleaned || `ce.${crypto.randomBytes(2).toString("hex")}`;
}

async function usernameInUse(sql: ReturnType<typeof getSql>, schoolId: string, uname: string): Promise<boolean> {
  const rows = await sql`
    SELECT 1 FROM portal_students WHERE school_id = ${schoolId}::uuid AND LOWER(username) = LOWER(${uname})
    UNION ALL
    SELECT 1 FROM portal_teachers WHERE school_id = ${schoolId}::uuid AND LOWER(username) = LOWER(${uname})
    UNION ALL
    SELECT 1 FROM portal_admins WHERE school_id = ${schoolId}::uuid AND LOWER(username) = LOWER(${uname})
    LIMIT 1
  `;
  return rows.length > 0;
}

export async function GET(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["admin", "teacher"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  try {
    await Promise.all([ensurePortalAuthoringSchema(), ensurePortalCeSchema()]);
    const sql = getSql();
    const ceAccess = await resolvePortalCeAccess(sql, session, "questions_only");
    if (!ceAccess.allowed) {
      return NextResponse.json(
        {
          ok: false,
          message: "You have not been delegated Common Entrance access by your school administrator.",
        },
        { status: 403 }
      );
    }

    void recordPortalFeatureUsage({
      schoolId: session.schoolId,
      featureKey: session.role === "admin" ? "ce_studio_overview" : "ce_exam_authoring",
      role: session.role,
      actorId: session.localId,
      userAgent: req.headers.get("user-agent"),
    });

    const isAdmin = session.role === "admin";
    const examParam = Number(req.nextUrl.searchParams.get("exam_local_id") || 0);

    const [
      schoolRows,
      psetRows,
      ceSetRows,
      allCeExamRows,
      allCeStudentRows,
      allCeAttemptRows,
      cePermissionsRows,
      teachersRows,
    ] = await Promise.all([
      sql`
        SELECT id, school_code, school_name, online_portal_enabled, online_synced_at
        FROM schools
        WHERE id = ${session.schoolId}::uuid
        LIMIT 1
      `,
      sql`
        SELECT school_name, school_motto, academic_session, current_term, school_logo_b64, classes_json
        FROM portal_school_settings
        WHERE school_id = ${session.schoolId}::uuid
        LIMIT 1
      `,
      sql`
        SELECT *
        FROM portal_ce_settings
        WHERE school_id = ${session.schoolId}::uuid
        LIMIT 1
      `,
      sql`
        SELECT ce.*,
               (SELECT COUNT(*)::int FROM portal_ce_sections cs WHERE cs.school_id = ce.school_id AND cs.exam_local_id = ce.local_id) AS section_count,
               (SELECT COUNT(*)::int FROM portal_ce_questions cq WHERE cq.school_id = ce.school_id AND cq.exam_local_id = ce.local_id) AS question_count,
               (SELECT COUNT(*)::int FROM portal_ce_attempts ca WHERE ca.school_id = ce.school_id AND ca.exam_local_id = ce.local_id) AS attempt_count,
               (SELECT COUNT(*)::int FROM portal_ce_attempts ca WHERE ca.school_id = ce.school_id AND ca.exam_local_id = ce.local_id AND COALESCE(ca.status, 'pending') = 'pending' AND ca.completed_at IS NOT NULL) AS pending_review_count
        FROM portal_ce_exams ce
        WHERE ce.school_id = ${session.schoolId}::uuid
        ORDER BY ce.local_id DESC
      `,
      sql`
        SELECT local_id, exam_local_id, full_name, username, email, phone, address, photo, registered_at
        FROM portal_ce_students
        WHERE school_id = ${session.schoolId}::uuid
        ORDER BY local_id DESC
        LIMIT 300
      `,
      sql`
        SELECT ca.id, ca.local_id, ca.student_local_id, ca.exam_local_id,
               ca.score, ca.total, ca.percentage, ca.passed, ca.status,
               ca.reviewed_at, ca.reviewed_by, ca.admin_notes,
               ca.warnings_count, ca.remaining_time, ca.is_paused, ca.completed_at,
               cs.full_name, cs.username, cs.email,
               ce.name AS exam_name, ce.target_class
        FROM portal_ce_attempts ca
        LEFT JOIN portal_ce_students cs ON cs.school_id = ca.school_id AND cs.local_id = ca.student_local_id
        LEFT JOIN portal_ce_exams ce ON ce.school_id = ca.school_id AND ce.local_id = ca.exam_local_id
        WHERE ca.school_id = ${session.schoolId}::uuid
        ORDER BY COALESCE(ca.percentage, -1) DESC, ca.updated_at DESC
        LIMIT 300
      `,
      isAdmin
        ? sql`
            SELECT p.sync_uid, p.teacher_local_id, p.ce_exam_local_id, p.permission_level, p.granted_by, p.updated_at,
                   t.full_name AS teacher_name, t.username AS teacher_username,
                   ce.name AS exam_name
            FROM portal_ce_teacher_permissions p
            LEFT JOIN portal_teachers t ON t.school_id = p.school_id AND t.local_id = p.teacher_local_id
            LEFT JOIN portal_ce_exams ce ON ce.school_id = p.school_id AND ce.local_id = p.ce_exam_local_id
            WHERE p.school_id = ${session.schoolId}::uuid AND p.deleted_at IS NULL
            ORDER BY p.updated_at DESC
          `
        : Promise.resolve([]),
      isAdmin
        ? sql`
            SELECT local_id, username, full_name, primary_class
            FROM portal_teachers
            WHERE school_id = ${session.schoolId}::uuid
            ORDER BY full_name ASC
          `
        : Promise.resolve([]),
    ]);

    const levelForExam = (eid: number): CePermissionLevel | "admin" | null => {
      if (isAdmin) return "admin";
      let bestRank = 0;
      let best: CePermissionLevel | null = null;
      for (const g of ceAccess.grants) {
        if (g.ce_exam_local_id === null || g.ce_exam_local_id === eid) {
          const r = CE_TIER_RANK[g.permission_level] || 0;
          if (r > bestRank) {
            bestRank = r;
            best = g.permission_level;
          }
        }
      }
      return best;
    };

    const ceExamRows = (allCeExamRows as Record<string, any>[])
      .map((ex) => {
        const perm = levelForExam(Number(ex.local_id));
        if (!perm) return null;
        return { ...ex, effective_permission: perm };
      })
      .filter(Boolean) as Record<string, any>[];

    const allowedExamSet = new Set(ceExamRows.map((e) => Number(e.local_id)));
    const managerExamSet = new Set(
      ceExamRows
        .filter((e) => e.effective_permission === "admin" || e.effective_permission === "exam_manager" || e.effective_permission === "full_access")
        .map((e) => Number(e.local_id))
    );

    const isGlobalFull =
      isAdmin || ceAccess.grants.some((g) => g.ce_exam_local_id === null && g.permission_level === "full_access");

    const ceStudentRows = isAdmin
      ? allCeStudentRows
      : (allCeStudentRows as Record<string, any>[]).filter((s) => {
          const eid = s.exam_local_id != null ? Number(s.exam_local_id) : null;
          return eid ? managerExamSet.has(eid) : isGlobalFull;
        });

    const ceAttemptRows = isAdmin
      ? allCeAttemptRows
      : (allCeAttemptRows as Record<string, any>[]).filter((a) => managerExamSet.has(Number(a.exam_local_id)));

    const selectedExamId =
      Number.isInteger(examParam) && examParam > 0 && allowedExamSet.has(examParam)
        ? examParam
        : ceExamRows.length > 0
          ? Number(ceExamRows[0].local_id)
          : 0;

    const [sections, groups, questions] = selectedExamId
      ? await Promise.all([
          sql`
            SELECT local_id, exam_local_id, section_name, section_order, questions_to_show, randomize, active
            FROM portal_ce_sections
            WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${selectedExamId}
            ORDER BY section_order ASC, local_id ASC
          `,
          sql`
            SELECT local_id, exam_local_id, section_local_id, group_name, group_type, group_content, group_image_data, display_order
            FROM portal_ce_question_groups
            WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${selectedExamId}
            ORDER BY display_order ASC, local_id ASC
          `,
          sql`
            SELECT q.local_id, q.exam_local_id, q.section_local_id, q.group_local_id,
                   q.question, q.option1, q.option2, q.option3, q.option4,
                   q.answer, q.explanation, q.image_data, q.mandatory, q.points, q.display_order,
                   COALESCE(q.difficulty, 'medium') AS difficulty,
                   COALESCE(s.section_name, 'Section A') AS section_name,
                   COALESCE(g.group_name, '') AS group_name,
                   COALESCE(g.group_content, '') AS passage_text
            FROM portal_ce_questions q
            LEFT JOIN portal_ce_sections s ON s.school_id = q.school_id AND s.local_id = q.section_local_id
            LEFT JOIN portal_ce_question_groups g ON g.school_id = q.school_id AND g.local_id = q.group_local_id
            WHERE q.school_id = ${session.schoolId}::uuid AND q.exam_local_id = ${selectedExamId}
            ORDER BY COALESCE(q.section_local_id, 0) ASC, q.display_order ASC, q.local_id ASC
          `,
        ])
      : [[], [], []];

    const sc = (schoolRows[0] || {}) as Record<string, any>;
    const pset = (psetRows[0] || {}) as Record<string, any>;
    const classes =
      Array.isArray(pset.classes_json) && pset.classes_json.length
        ? pset.classes_json.map((c: unknown) => String(c || "").trim()).filter(Boolean)
        : ["JSS 1", "JSS 2", "JSS 3", "SS 1", "SS 2", "SS 3"];

    const defaultSettings = {
      portal_title: "Entrance Examination Portal",
      institution_name: String(pset.school_name || sc.school_name || "CogniTara School"),
      admission_session: String(pset.academic_session || "2026/2027"),
      admission_batch: "Batch A",
      registration_open: true,
      direct_submit: false,
      result_visibility: "hidden",
      default_passing_score: 50,
      pending_message: "Your score is currently under admission review.",
      approved_message: "Congratulations. Your admission has been approved.",
      rejected_message: "Thank you for applying. Your application was unsuccessful.",
      anti_cheating_profile: "medium",
    };

    return NextResponse.json({
      ok: true,
      role: session.role,
      is_global_ce_admin: isGlobalFull,
      my_ce_grants: isAdmin ? [] : ceAccess.grants,
      school: {
        school_id: session.schoolId,
        school_code: String(sc.school_code || session.schoolCode || ""),
        school_name: String(pset.school_name || sc.school_name || "CogniTara School"),
        school_motto: String(pset.school_motto || ""),
        academic_session: String(pset.academic_session || "2026/2027"),
        current_term: String(pset.current_term || "First Term"),
        school_logo_b64: String(pset.school_logo_b64 || ""),
        online_portal_enabled: Boolean(sc.online_portal_enabled ?? true),
        online_synced_at: sc.online_synced_at || null,
      },
      classes,
      settings: isGlobalFull ? (ceSetRows[0] ? { ...defaultSettings, ...ceSetRows[0] } : defaultSettings) : null,
      exams: ceExamRows,
      selected_exam_id: selectedExamId,
      sections,
      groups,
      questions,
      candidates: ceStudentRows,
      attempts: ceAttemptRows,
      ce_permissions: cePermissionsRows,
      teachers: teachersRows,
    });
  } catch (err) {
    console.error("Portal Common Entrance GET error:", err);
    return NextResponse.json({ ok: false, message: "Could not load Common Entrance workspace." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["admin", "teacher"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  try {
    await Promise.all([ensurePortalAuthoringSchema(), ensurePortalCeSchema()]);
    const body = (await req.json().catch(() => null)) as Record<string, any> | null;
    if (!body) return NextResponse.json({ ok: false, message: "Invalid JSON body." }, { status: 400 });

    const action = String(body.action || "").trim();
    const sql = getSql();

    const enforceCe = async (
      minLevel: CePermissionLevel,
      examLocalId?: number | null,
      requireGlobal = false
    ) => {
      const check = await resolvePortalCeAccess(sql, session, minLevel, examLocalId, requireGlobal);
      if (!check.allowed) {
        return NextResponse.json(
          {
            ok: false,
            message: requireGlobal
              ? "Global Common Entrance Full Access or Admin permission is required for this action."
              : `Insufficient Common Entrance permission (${minLevel} required for this exam).`,
          },
          { status: 403 }
        );
      }
      return null;
    };

    // Admin-only teacher CE delegation controls
    if (action === "grant_ce_permission" || action === "revoke_ce_permission") {
      if (session.role !== "admin") {
        return NextResponse.json(
          { ok: false, message: "Only school administrators can manage Common Entrance teacher delegation." },
          { status: 403 }
        );
      }
      if (action === "grant_ce_permission") {
        const teacherId = Number(body.teacher_local_id);
        const permLevel = String(body.permission_level || "questions_only").trim().toLowerCase() as CePermissionLevel;
        const ceExamId =
          body.ce_exam_local_id != null && String(body.ce_exam_local_id).trim() !== ""
            ? Number(body.ce_exam_local_id)
            : null;
        if (!Number.isInteger(teacherId) || teacherId <= 0) {
          return NextResponse.json({ ok: false, message: "Select a valid teacher." }, { status: 400 });
        }
        if (!["questions_only", "exam_manager", "full_access"].includes(permLevel)) {
          return NextResponse.json({ ok: false, message: "Invalid permission tier." }, { status: 400 });
        }
        const tRows = await sql`
          SELECT local_id, full_name FROM portal_teachers
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${teacherId}
          LIMIT 1
        `;
        if (!tRows.length) return NextResponse.json({ ok: false, message: "Teacher not found." }, { status: 404 });

        const deterministicUid = `ceperm:t${teacherId}:e${ceExamId !== null ? ceExamId : "all"}`;
        const existing = ceExamId === null
          ? await sql`
              SELECT sync_uid FROM portal_ce_teacher_permissions
              WHERE school_id = ${session.schoolId}::uuid
                AND teacher_local_id = ${teacherId}
                AND ce_exam_local_id IS NULL
              LIMIT 1
            `
          : await sql`
              SELECT sync_uid FROM portal_ce_teacher_permissions
              WHERE school_id = ${session.schoolId}::uuid
                AND teacher_local_id = ${teacherId}
                AND ce_exam_local_id = ${ceExamId}
              LIMIT 1
            `;

        if (existing.length) {
          await sql`
            UPDATE portal_ce_teacher_permissions
            SET permission_level = ${permLevel},
                granted_by = ${session.username},
                deleted_at = NULL,
                updated_at = NOW()
            WHERE school_id = ${session.schoolId}::uuid AND sync_uid = ${String(existing[0].sync_uid)}
          `;
        } else {
          await sql`
            INSERT INTO portal_ce_teacher_permissions (
              school_id, sync_uid, teacher_local_id, ce_exam_local_id, permission_level, granted_by, updated_at, deleted_at
            ) VALUES (
              ${session.schoolId}::uuid, ${deterministicUid}, ${teacherId}, ${ceExamId},
              ${permLevel}, ${session.username}, NOW(), NULL
            )
            ON CONFLICT (school_id, sync_uid) DO UPDATE SET
              permission_level = EXCLUDED.permission_level,
              granted_by = EXCLUDED.granted_by,
              deleted_at = NULL,
              updated_at = NOW()
          `;
        }
        await logPortalAudit({
          schoolId: session.schoolId,
          actorRole: "admin",
          actorUsername: session.username,
          action: "Granted Common Entrance teacher access",
          details: `${tRows[0].full_name} -> ${permLevel} (${ceExamId ? `Exam #${ceExamId}` : "All CE Exams"})`,
        });
        return NextResponse.json({
          ok: true,
          message: `Granted ${permLevel.replace("_", " ")} Common Entrance access to ${tRows[0].full_name}.`,
        });
      }

      const syncUid = String(body.sync_uid || "").trim();
      if (!syncUid) return NextResponse.json({ ok: false, message: "Invalid permission identifier." }, { status: 400 });
      await sql`
        UPDATE portal_ce_teacher_permissions
        SET deleted_at = NOW(), updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid AND sync_uid = ${syncUid}
      `;
      await logPortalAudit({
        schoolId: session.schoolId,
        actorRole: "admin",
        actorUsername: session.username,
        action: "Revoked Common Entrance teacher access",
        details: `Permission ${syncUid}`,
      });
      return NextResponse.json({ ok: true, message: "Common Entrance teacher permission revoked." });
    }

    if (action === "create_exam") {
      const denied = await enforceCe("full_access", null, true);
      if (denied) return denied;

      const name = String(body.name || "").trim().slice(0, 160);
      const targetClass = String(body.target_class || "JSS 1").trim().slice(0, 80) || "JSS 1";
      const description = String(body.description || "").trim().slice(0, 400);
      const duration = Math.max(10, Math.min(360, Math.floor(Number(body.duration || 60))));
      const passingScore = Math.max(1, Math.min(100, Math.floor(Number(body.passing_score || 50))));
      const totalToShow = Math.max(0, Math.min(500, Math.floor(Number(body.total_questions_to_show || 100))));
      const calculatorType = ["none", "basic", "scientific"].includes(String(body.calculator_type || "none"))
        ? String(body.calculator_type)
        : "none";
      const active = body.active !== undefined ? Boolean(body.active) : true;
      if (name.length < 2) {
        return NextResponse.json({ ok: false, message: "Enter a Common Entrance exam title." }, { status: 400 });
      }
      const maxRows = await sql`
        SELECT GREATEST(100000, COALESCE(MAX(local_id), 100000))::int AS max_id
        FROM portal_ce_exams
        WHERE school_id = ${session.schoolId}::uuid
      `;
      const nextId = Number(maxRows[0]?.max_id || 100000) + 1;
      await sql`
        INSERT INTO portal_ce_exams (
          school_id, local_id, name, description, target_class, duration, passing_score,
          total_questions_to_show, active, calculator_type, max_warnings, results_released,
          anti_cheating_profile, created_online, updated_at
        ) VALUES (
          ${session.schoolId}::uuid, ${nextId}, ${name}, ${description}, ${targetClass},
          ${duration}, ${passingScore}, ${totalToShow}, ${active}, ${calculatorType},
          5, FALSE, 'strict', TRUE, NOW()
        )
      `;
      const secMax = await sql`
        SELECT GREATEST(100000, COALESCE(MAX(local_id), 100000))::int AS max_id
        FROM portal_ce_sections
        WHERE school_id = ${session.schoolId}::uuid
      `;
      const nextSecId = Number(secMax[0]?.max_id || 100000) + 1;
      await sql`
        INSERT INTO portal_ce_sections (
          school_id, local_id, exam_local_id, section_name, section_order, questions_to_show, randomize, active, created_online, updated_at
        ) VALUES (
          ${session.schoolId}::uuid, ${nextSecId}, ${nextId}, 'Section A', 1, 0, TRUE, TRUE, TRUE, NOW()
        )
      `;
      return NextResponse.json({ ok: true, exam_local_id: nextId, message: `Created Common Entrance '${name}'.` });
    }

    if (action === "toggle_exam") {
      const examId = Number(body.exam_local_id);
      const denied = await enforceCe("exam_manager", examId);
      if (denied) return denied;
      const active = Boolean(body.active);
      await sql`
        UPDATE portal_ce_exams
        SET active = ${active}, created_online = TRUE, updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${examId}
      `;
      return NextResponse.json({ ok: true, message: active ? "Common Entrance activated." : "Common Entrance deactivated." });
    }

    if (action === "update_exam_settings") {
      const examId = Number(body.exam_local_id);
      if (!examId) return NextResponse.json({ ok: false, message: "Select a Common Entrance exam." }, { status: 400 });
      const denied = await enforceCe("exam_manager", examId);
      if (denied) return denied;
      const name = body.name !== undefined ? String(body.name || "").trim().slice(0, 160) : null;
      const duration = body.duration !== undefined ? Math.max(5, Math.min(360, Math.floor(Number(body.duration || 60)))) : null;
      const passingScore = body.passing_score !== undefined ? Math.max(1, Math.min(100, Math.floor(Number(body.passing_score || 50)))) : null;
      const diffMode =
        body.difficulty_balance_mode !== undefined &&
        ["balanced_auto", "custom_mix", "off"].includes(String(body.difficulty_balance_mode).trim().toLowerCase())
          ? String(body.difficulty_balance_mode).trim().toLowerCase()
          : null;
      const hasAnyMix =
        body.difficulty_mix_easy !== undefined ||
        body.difficulty_mix_medium !== undefined ||
        body.difficulty_mix_hard !== undefined;
      let diffEasy: number | null = null;
      let diffMed: number | null = null;
      let diffHard: number | null = null;
      if (hasAnyMix) {
        const rawE = body.difficulty_mix_easy !== undefined ? Number(body.difficulty_mix_easy) : 30;
        const rawM = body.difficulty_mix_medium !== undefined ? Number(body.difficulty_mix_medium) : 50;
        const rawH = body.difficulty_mix_hard !== undefined ? Number(body.difficulty_mix_hard) : 20;
        if (!Number.isFinite(rawE) || !Number.isFinite(rawM) || !Number.isFinite(rawH)) {
          return NextResponse.json({ ok: false, message: "Difficulty mix percentages must be valid numbers." }, { status: 400 });
        }
        const [ne, nm, nh] = normalizeMix(rawE, rawM, rawH);
        diffEasy = ne;
        diffMed = nm;
        diffHard = nh;
      }

      await sql`
        UPDATE portal_ce_exams
        SET name = COALESCE(NULLIF(${name || ""}, ''), name),
            duration = CASE WHEN ${duration !== null} THEN ${duration || 60} ELSE duration END,
            passing_score = CASE WHEN ${passingScore !== null} THEN ${passingScore || 50} ELSE passing_score END,
            difficulty_balance_mode = CASE WHEN ${diffMode !== null} THEN ${diffMode || "balanced_auto"} ELSE difficulty_balance_mode END,
            difficulty_mix_easy = CASE WHEN ${diffEasy !== null} THEN ${diffEasy ?? 30} ELSE difficulty_mix_easy END,
            difficulty_mix_medium = CASE WHEN ${diffMed !== null} THEN ${diffMed ?? 50} ELSE difficulty_mix_medium END,
            difficulty_mix_hard = CASE WHEN ${diffHard !== null} THEN ${diffHard ?? 20} ELSE difficulty_mix_hard END,
            created_online = TRUE,
            updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${examId}
      `;
      return NextResponse.json({ ok: true, message: "Common Entrance exam settings saved." });
    }

    if (action === "delete_exam") {
      const examId = Number(body.exam_local_id);
      const denied = await enforceCe("full_access", examId, true);
      if (denied) return denied;
      const cntRows = await sql`
        SELECT COUNT(*)::int AS cnt FROM portal_ce_attempts
        WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examId}
      `;
      if (Number(cntRows[0]?.cnt || 0) > 0) {
        return NextResponse.json(
          { ok: false, message: "Cannot delete a Common Entrance exam that already has candidate attempts. Deactivate it instead." },
          { status: 400 }
        );
      }
      await sql`DELETE FROM portal_ce_questions WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examId}`;
      await sql`DELETE FROM portal_ce_question_groups WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examId}`;
      await sql`DELETE FROM portal_ce_sections WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examId}`;
      await sql`DELETE FROM portal_ce_exams WHERE school_id = ${session.schoolId}::uuid AND local_id = ${examId}`;
      return NextResponse.json({ ok: true, message: "Common Entrance deleted." });
    }

    if (action === "add_section") {
      const examId = Number(body.exam_local_id);
      const secName = String(body.section_name || "").trim().slice(0, 100);
      if (!examId || !secName) {
        return NextResponse.json({ ok: false, message: "Select an entrance exam and enter a section name." }, { status: 400 });
      }
      const denied = await enforceCe("exam_manager", examId);
      if (denied) return denied;
      const maxRows = await sql`
        SELECT GREATEST(100000, COALESCE(MAX(local_id), 100000))::int AS max_id,
               COALESCE(MAX(section_order), 0)::int AS max_ord
        FROM portal_ce_sections
        WHERE school_id = ${session.schoolId}::uuid
      `;
      const nextId = Number(maxRows[0]?.max_id || 100000) + 1;
      const nextOrd = Number(maxRows[0]?.max_ord || 0) + 1;
      await sql`
        INSERT INTO portal_ce_sections (
          school_id, local_id, exam_local_id, section_name, section_order, questions_to_show, randomize, active, created_online, updated_at
        ) VALUES (
          ${session.schoolId}::uuid, ${nextId}, ${examId}, ${secName}, ${nextOrd},
          ${Math.max(0, Math.floor(Number(body.questions_to_show || 0)))}, TRUE, TRUE, TRUE, NOW()
        )
      `;
      return NextResponse.json({ ok: true, section_local_id: nextId, message: `Added section '${secName}'.` });
    }

    if (action === "update_section") {
      const secId = Number(body.section_local_id);
      if (!secId) return NextResponse.json({ ok: false, message: "Invalid section ID." }, { status: 400 });
      const sRows = await sql`
        SELECT exam_local_id FROM portal_ce_sections
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${secId}
        LIMIT 1
      `;
      if (!sRows.length) return NextResponse.json({ ok: false, message: "Section not found." }, { status: 404 });
      const denied = await enforceCe("exam_manager", Number(sRows[0].exam_local_id));
      if (denied) return denied;
      const secName = body.section_name !== undefined ? String(body.section_name || "").trim().slice(0, 100) : null;
      const qToShow = body.questions_to_show !== undefined ? Math.max(0, Math.floor(Number(body.questions_to_show || 0))) : null;
      const randomize = body.randomize !== undefined ? Boolean(body.randomize) : null;
      const active = body.active !== undefined ? Boolean(body.active) : null;
      await sql`
        UPDATE portal_ce_sections
        SET section_name = COALESCE(NULLIF(${secName || ""}, ''), section_name),
            questions_to_show = COALESCE(${qToShow}, questions_to_show),
            randomize = COALESCE(${randomize}, randomize),
            active = COALESCE(${active}, active),
            created_online = TRUE,
            updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${secId}
      `;
      return NextResponse.json({ ok: true, message: "Entrance section updated." });
    }

    if (action === "delete_section") {
      const secId = Number(body.section_local_id);
      if (!secId) return NextResponse.json({ ok: false, message: "Invalid section ID." }, { status: 400 });
      const sRows = await sql`
        SELECT exam_local_id FROM portal_ce_sections
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${secId}
        LIMIT 1
      `;
      if (!sRows.length) return NextResponse.json({ ok: false, message: "Section not found." }, { status: 404 });
      const denied = await enforceCe("exam_manager", Number(sRows[0].exam_local_id));
      if (denied) return denied;
      await sql`
        UPDATE portal_ce_questions SET section_local_id = NULL, updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid AND section_local_id = ${secId}
      `;
      await sql`
        DELETE FROM portal_ce_sections
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${secId}
      `;
      return NextResponse.json({ ok: true, message: "Entrance section removed." });
    }

    if (action === "add_group") {
      const examId = Number(body.exam_local_id);
      const groupName = String(body.group_name || "").trim().slice(0, 140);
      const groupContent = String(body.group_content || "").trim();
      const groupType = String(body.group_type || "comprehension").trim().slice(0, 40) || "comprehension";
      const secId = body.section_local_id ? Number(body.section_local_id) : null;
      if (!examId || !groupName) {
        return NextResponse.json({ ok: false, message: "Select an entrance exam and enter a passage group title." }, { status: 400 });
      }
      const denied = await enforceCe("exam_manager", examId);
      if (denied) return denied;
      const maxRows = await sql`
        SELECT GREATEST(100000, COALESCE(MAX(local_id), 100000))::int AS max_id,
               COALESCE(MAX(display_order), 0)::int AS max_ord
        FROM portal_ce_question_groups
        WHERE school_id = ${session.schoolId}::uuid
      `;
      const nextId = Number(maxRows[0]?.max_id || 100000) + 1;
      const nextOrd = Number(maxRows[0]?.max_ord || 0) + 1;
      const imgData = sanitizePortalImageData(body.group_image_data);
      await sql`
        INSERT INTO portal_ce_question_groups (
          school_id, local_id, exam_local_id, section_local_id, group_name, group_type,
          group_content, group_image_data, display_order, created_online, updated_at
        ) VALUES (
          ${session.schoolId}::uuid, ${nextId}, ${examId}, ${secId}, ${groupName}, ${groupType},
          ${groupContent}, ${imgData}, ${nextOrd}, TRUE, NOW()
        )
      `;
      return NextResponse.json({ ok: true, group_local_id: nextId, message: `Added passage group '${groupName}'.` });
    }

    if (action === "update_group") {
      const groupId = Number(body.group_local_id);
      if (!groupId) return NextResponse.json({ ok: false, message: "Invalid group ID." }, { status: 400 });
      const gRows = await sql`
        SELECT exam_local_id FROM portal_ce_question_groups
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${groupId}
        LIMIT 1
      `;
      if (!gRows.length) return NextResponse.json({ ok: false, message: "Passage group not found." }, { status: 404 });
      const denied = await enforceCe("exam_manager", Number(gRows[0].exam_local_id));
      if (denied) return denied;
      const groupName = body.group_name !== undefined ? String(body.group_name || "").trim().slice(0, 140) : null;
      const groupContent = body.group_content !== undefined ? String(body.group_content || "").trim() : null;
      const groupType = body.group_type !== undefined ? String(body.group_type || "comprehension").trim().slice(0, 40) : null;
      const secId = body.section_local_id !== undefined ? (body.section_local_id ? Number(body.section_local_id) : null) : undefined;
      await sql`
        UPDATE portal_ce_question_groups
        SET group_name = COALESCE(NULLIF(${groupName || ""}, ''), group_name),
            group_content = COALESCE(${groupContent}, group_content),
            group_type = COALESCE(NULLIF(${groupType || ""}, ''), group_type),
            section_local_id = CASE WHEN ${secId !== undefined} THEN ${secId ?? null} ELSE section_local_id END,
            created_online = TRUE,
            updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${groupId}
      `;
      return NextResponse.json({ ok: true, message: "Passage group updated." });
    }

    if (action === "delete_group") {
      const groupId = Number(body.group_local_id);
      if (!groupId) return NextResponse.json({ ok: false, message: "Invalid group ID." }, { status: 400 });
      const gRows = await sql`
        SELECT exam_local_id FROM portal_ce_question_groups
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${groupId}
        LIMIT 1
      `;
      if (!gRows.length) return NextResponse.json({ ok: false, message: "Passage group not found." }, { status: 404 });
      const denied = await enforceCe("exam_manager", Number(gRows[0].exam_local_id));
      if (denied) return denied;
      await sql`
        UPDATE portal_ce_questions SET group_local_id = NULL, updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid AND group_local_id = ${groupId}
      `;
      await sql`
        DELETE FROM portal_ce_question_groups
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${groupId}
      `;
      return NextResponse.json({ ok: true, message: "Passage group removed." });
    }

    if (action === "add_questions") {
      const examId = Number(body.exam_local_id);
      if (!examId) return NextResponse.json({ ok: false, message: "Select a Common Entrance exam." }, { status: 400 });
      const denied = await enforceCe("questions_only", examId);
      if (denied) return denied;
      let secId = body.section_local_id ? Number(body.section_local_id) : null;
      if (!secId) {
        const sRows = await sql`
          SELECT local_id FROM portal_ce_sections
          WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${examId}
          ORDER BY section_order ASC, local_id ASC LIMIT 1
        `;
        secId = sRows.length ? Number(sRows[0].local_id) : null;
      }
      const defaultGroupId = body.group_local_id ? Number(body.group_local_id) : null;
      const rawItems = Array.isArray(body.questions) ? body.questions : [body];
      const valid = rawItems
        .map((it: any) => {
          const q = String(it.question || "").trim();
          const o1 = String(it.option1 || "").trim();
          const o2 = String(it.option2 || "").trim();
          const o3 = String(it.option3 || "").trim();
          const o4 = String(it.option4 || "").trim();
          const ans = resolveCanonicalAnswer(it.answer, o1, o2, o3, o4);
          const diffRaw = String(it.difficulty || "medium").trim().toLowerCase();
          const difficulty = ["easy", "medium", "hard"].includes(diffRaw) ? diffRaw : "medium";
          return {
            question: q,
            option1: o1,
            option2: o2,
            option3: o3,
            option4: o4,
            answer: ans,
            explanation: String(it.explanation || "").trim(),
            image_data: sanitizePortalImageData(it.image_data),
            section_local_id: it.section_local_id ? Number(it.section_local_id) : secId,
            group_local_id: it.group_local_id ? Number(it.group_local_id) : defaultGroupId,
            mandatory: Boolean(it.mandatory),
            points: Math.max(1, Math.min(20, Math.floor(Number(it.points || 1)))),
            difficulty,
          };
        })
        .filter((x: any) => x.question && x.option1 && x.option2);
      if (!valid.length) {
        return NextResponse.json({ ok: false, message: "Enter question text and at least Option A and Option B." }, { status: 400 });
      }
      const maxRows = await sql`
        SELECT GREATEST(500000, COALESCE(MAX(local_id), 500000))::int AS max_id,
               COALESCE(MAX(display_order), 0)::int AS max_ord
        FROM portal_ce_questions
        WHERE school_id = ${session.schoolId}::uuid
      `;
      let nextId = Number(maxRows[0]?.max_id || 500000);
      let nextOrd = Number(maxRows[0]?.max_ord || 0);
      for (const item of valid) {
        nextId += 1;
        nextOrd += 1;
        await sql`
          INSERT INTO portal_ce_questions (
            school_id, local_id, exam_local_id, section_local_id, group_local_id, question,
            option1, option2, option3, option4, answer, explanation, image_data,
            mandatory, points, difficulty, display_order, created_online, updated_at
          ) VALUES (
            ${session.schoolId}::uuid, ${nextId}, ${examId}, ${item.section_local_id}, ${item.group_local_id}, ${item.question},
            ${item.option1}, ${item.option2}, ${item.option3}, ${item.option4}, ${item.answer},
            ${item.explanation}, ${item.image_data}, ${item.mandatory}, ${item.points}, ${item.difficulty}, ${nextOrd}, TRUE, NOW()
          )
        `;
      }
      await sql`
        UPDATE portal_ce_exams SET created_online = TRUE, updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${examId}
      `;
      return NextResponse.json({ ok: true, added: valid.length, message: `Added ${valid.length} entrance question(s).` });
    }

    if (action === "edit_question") {
      const qId = Number(body.question_local_id);
      if (!qId) return NextResponse.json({ ok: false, message: "Invalid question ID." }, { status: 400 });
      const qRows = await sql`
        SELECT exam_local_id, option1, option2, option3, option4, section_local_id, group_local_id
        FROM portal_ce_questions
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${qId}
        LIMIT 1
      `;
      if (!qRows.length) return NextResponse.json({ ok: false, message: "Question not found." }, { status: 404 });
      const examId = Number(qRows[0].exam_local_id);
      const denied = await enforceCe("questions_only", examId);
      if (denied) return denied;
      const o1 = String(body.option1 ?? qRows[0].option1 ?? "").trim();
      const o2 = String(body.option2 ?? qRows[0].option2 ?? "").trim();
      const o3 = String(body.option3 ?? qRows[0].option3 ?? "").trim();
      const o4 = String(body.option4 ?? qRows[0].option4 ?? "").trim();
      const ans = body.answer !== undefined ? resolveCanonicalAnswer(body.answer, o1, o2, o3, o4) : null;
      const diffRaw = body.difficulty !== undefined ? String(body.difficulty).trim().toLowerCase() : null;
      const difficulty = diffRaw && ["easy", "medium", "hard"].includes(diffRaw) ? diffRaw : null;
      const nextSecId = body.section_local_id !== undefined ? (body.section_local_id ? Number(body.section_local_id) : null) : qRows[0].section_local_id;
      const nextGroupId = body.group_local_id !== undefined ? (body.group_local_id ? Number(body.group_local_id) : null) : qRows[0].group_local_id;
      const nextMandatory = body.mandatory !== undefined ? Boolean(body.mandatory) : null;
      const removeImage =
        Boolean(body.remove_image) ||
        (body.image_data !== undefined && (body.image_data === null || String(body.image_data).trim() === ""));
      const nextImage = body.image_data !== undefined && !removeImage ? sanitizePortalImageData(body.image_data) : null;
      await sql`
        UPDATE portal_ce_questions
        SET question = COALESCE(NULLIF(${String(body.question || "").trim()}, ''), question),
            option1 = ${o1},
            option2 = ${o2},
            option3 = ${o3},
            option4 = ${o4},
            answer = COALESCE(${ans}, answer),
            explanation = COALESCE(${body.explanation !== undefined ? String(body.explanation).trim() : null}, explanation),
            difficulty = COALESCE(${difficulty}, difficulty),
            section_local_id = ${nextSecId},
            group_local_id = ${nextGroupId},
            mandatory = COALESCE(${nextMandatory}, mandatory),
            image_data = CASE WHEN ${removeImage} THEN '' ELSE COALESCE(${nextImage}, image_data) END,
            created_online = TRUE,
            updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${qId}
      `;
      return NextResponse.json({ ok: true, message: "Entrance question updated." });
    }

    if (action === "delete_question") {
      const qId = Number(body.question_local_id);
      const qRows = await sql`
        SELECT exam_local_id FROM portal_ce_questions
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${qId}
        LIMIT 1
      `;
      if (!qRows.length) return NextResponse.json({ ok: false, message: "Question not found." }, { status: 404 });
      const denied = await enforceCe("questions_only", Number(qRows[0].exam_local_id));
      if (denied) return denied;
      await sql`
        DELETE FROM portal_ce_questions
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${qId}
      `;
      return NextResponse.json({ ok: true, message: "Entrance question removed." });
    }

    if (action === "register_candidate") {
      const fullName = String(body.full_name || "").trim().slice(0, 120);
      const examId = body.exam_local_id ? Number(body.exam_local_id) : null;
      const denied = await enforceCe("full_access", examId, !examId);
      if (denied) return denied;
      if (fullName.length < 2) {
        return NextResponse.json({ ok: false, message: "Enter candidate full name." }, { status: 400 });
      }
      let uname = slugUsername(body.username || fullName);
      const exists = await sql`
        SELECT 1 FROM portal_ce_students
        WHERE school_id = ${session.schoolId}::uuid AND LOWER(username) = LOWER(${uname})
        LIMIT 1
      `;
      if (exists.length) uname = `${uname}.${crypto.randomBytes(2).toString("hex")}`;
      const rawPassword = String(body.password || "").trim() || `CE-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      const maxRows = await sql`
        SELECT GREATEST(100000, COALESCE(MAX(local_id), 100000))::int AS max_id
        FROM portal_ce_students
        WHERE school_id = ${session.schoolId}::uuid
      `;
      const nextId = Number(maxRows[0]?.max_id || 100000) + 1;
      await sql`
        INSERT INTO portal_ce_students (
          school_id, local_id, exam_local_id, full_name, username, email, password_hash, phone, address, created_online, updated_at
        ) VALUES (
          ${session.schoolId}::uuid, ${nextId}, ${examId}, ${fullName}, ${uname},
          ${String(body.email || "").trim()}, ${hashWerkzeugPassword(rawPassword)},
          ${String(body.phone || "").trim()}, ${String(body.address || "").trim()}, TRUE, NOW()
        )
      `;
      return NextResponse.json({
        ok: true,
        candidate_local_id: nextId,
        username: uname,
        temporary_password: rawPassword,
        message: `Registered candidate ${fullName} (@${uname}).`,
      });
    }

    if (action === "delete_candidate") {
      const candidateId = Number(body.candidate_local_id);
      if (!candidateId) return NextResponse.json({ ok: false, message: "Invalid candidate ID." }, { status: 400 });
      const cRows = await sql`
        SELECT exam_local_id, full_name FROM portal_ce_students
        WHERE school_id = ${session.schoolId}::uuid AND local_id = ${candidateId}
        LIMIT 1
      `;
      if (!cRows.length) return NextResponse.json({ ok: false, message: "Candidate not found." }, { status: 404 });
      const eid = cRows[0].exam_local_id != null ? Number(cRows[0].exam_local_id) : null;
      const denied = await enforceCe("full_access", eid, !eid);
      if (denied) return denied;
      await sql`DELETE FROM portal_ce_attempts WHERE school_id = ${session.schoolId}::uuid AND student_local_id = ${candidateId}`;
      await sql`DELETE FROM portal_ce_students WHERE school_id = ${session.schoolId}::uuid AND local_id = ${candidateId}`;
      return NextResponse.json({ ok: true, message: `Deleted candidate ${cRows[0].full_name}.` });
    }

    if (action === "approve_candidates" || action === "reject_candidates") {
      const isApprove = action === "approve_candidates";
      const ids: string[] = Array.isArray(body.attempt_ids)
        ? body.attempt_ids.map((x: any) => String(x || "").trim()).filter(Boolean)
        : [];
      const minPct = body.min_score_pct !== undefined && body.min_score_pct !== null ? Number(body.min_score_pct) : null;
      const examId = body.exam_local_id ? Number(body.exam_local_id) : null;
      const notes = String(body.admin_notes || "").trim().slice(0, 240);

      if (!ids.length) {
        const denied = await enforceCe("full_access", examId, !examId);
        if (denied) return denied;
      }

      const targetRows = ids.length
        ? await sql`
            SELECT ca.*, cs.full_name, cs.username, cs.email, cs.password_hash, cs.photo, ce.target_class
            FROM portal_ce_attempts ca
            INNER JOIN portal_ce_students cs ON cs.school_id = ca.school_id AND cs.local_id = ca.student_local_id
            LEFT JOIN portal_ce_exams ce ON ce.school_id = ca.school_id AND ce.local_id = ca.exam_local_id
            WHERE ca.school_id = ${session.schoolId}::uuid AND ca.id = ANY(${ids}::uuid[])
          `
        : minPct !== null && examId
          ? await sql`
              SELECT ca.*, cs.full_name, cs.username, cs.email, cs.password_hash, cs.photo, ce.target_class
              FROM portal_ce_attempts ca
              INNER JOIN portal_ce_students cs ON cs.school_id = ca.school_id AND cs.local_id = ca.student_local_id
              LEFT JOIN portal_ce_exams ce ON ce.school_id = ca.school_id AND ce.local_id = ca.exam_local_id
              WHERE ca.school_id = ${session.schoolId}::uuid
                AND ca.exam_local_id = ${examId}
                AND COALESCE(ca.status, 'pending') = 'pending'
                AND (${isApprove} AND ca.percentage >= ${minPct} OR NOT ${isApprove} AND ca.percentage < ${minPct})
            `
          : [];

      // Verify full_access for every single target attempt's exam!
      for (const r of targetRows as Record<string, any>[]) {
        const denied = await enforceCe("full_access", Number(r.exam_local_id));
        if (denied) return denied;
      }

      let count = 0;
      for (const r of targetRows as Record<string, any>[]) {
        const wasAlreadyApproved = String(r.status || "").toLowerCase() === "approved";
        await sql`
          UPDATE portal_ce_attempts
          SET status = ${isApprove ? "approved" : "rejected"},
              reviewed_at = NOW(),
              reviewed_by = ${session.username},
              admin_notes = COALESCE(NULLIF(${notes}, ''), admin_notes),
              updated_at = NOW()
          WHERE school_id = ${session.schoolId}::uuid AND id = ${r.id}::uuid
        `;
        if (isApprove && !wasAlreadyApproved) {
          const targetClass = String(body.target_class || r.target_class || "JSS 1").trim() || "JSS 1";
          let stuUname = slugUsername(r.username || r.full_name);
          if (await usernameInUse(sql, session.schoolId, stuUname)) {
            stuUname = `${stuUname}.${crypto.randomBytes(2).toString("hex")}`;
          }
          const maxStu = await sql`
            SELECT GREATEST(100000, COALESCE(MAX(local_id), 100000))::int AS max_id
            FROM portal_students
            WHERE school_id = ${session.schoolId}::uuid
          `;
          const nextSid = Number(maxStu[0]?.max_id || 100000) + 1;
          await sql`
            INSERT INTO portal_students (
              school_id, local_id, username, password_hash, full_name, email,
              student_class, specialisation, status, photo, created_online, updated_at
            ) VALUES (
              ${session.schoolId}::uuid, ${nextSid}, ${stuUname},
              ${String(r.password_hash || hashWerkzeugPassword("Student123!"))},
              ${String(r.full_name || stuUname)}, ${String(r.email || "")},
              ${targetClass}, 'General', 'approved', ${String(r.photo || "default.png")}, TRUE, NOW()
            )
          `;
        }
        count += 1;
      }
      return NextResponse.json({
        ok: true,
        updated: count,
        message: isApprove
          ? `Approved and enrolled ${count} Common Entrance candidate(s).`
          : `Rejected ${count} Common Entrance candidate(s).`,
      });
    }

    if (
      action === "pause_attempt" ||
      action === "resume_attempt" ||
      action === "add_time" ||
      action === "reset_warnings" ||
      action === "force_submit"
    ) {
      const attemptId = String(body.attempt_id || "").trim();
      if (!attemptId) return NextResponse.json({ ok: false, message: "Select a candidate sitting." }, { status: 400 });
      const aRows = await sql`
        SELECT id, exam_local_id, remaining_time, is_paused, completed_at, warnings_count, answers_json, total
        FROM portal_ce_attempts
        WHERE school_id = ${session.schoolId}::uuid AND id = ${attemptId}::uuid
        LIMIT 1
      `;
      if (!aRows.length) return NextResponse.json({ ok: false, message: "Candidate sitting not found." }, { status: 404 });
      const att = aRows[0] as Record<string, any>;
      const denied = await enforceCe("exam_manager", Number(att.exam_local_id));
      if (denied) return denied;

      if (action === "pause_attempt") {
        await sql`
          UPDATE portal_ce_attempts
          SET is_paused = TRUE, updated_at = NOW()
          WHERE school_id = ${session.schoolId}::uuid AND id = ${attemptId}::uuid
        `;
        return NextResponse.json({ ok: true, message: "Candidate sitting paused." });
      }
      if (action === "resume_attempt") {
        await sql`
          UPDATE portal_ce_attempts
          SET is_paused = FALSE, updated_at = NOW()
          WHERE school_id = ${session.schoolId}::uuid AND id = ${attemptId}::uuid
        `;
        return NextResponse.json({ ok: true, message: "Candidate sitting resumed." });
      }
      if (action === "add_time") {
        const extraMinutes = Math.max(1, Math.min(120, Math.floor(Number(body.minutes || 5))));
        const extraSeconds = extraMinutes * 60;
        await sql`
          UPDATE portal_ce_attempts
          SET remaining_time = COALESCE(remaining_time, 0) + ${extraSeconds}, updated_at = NOW()
          WHERE school_id = ${session.schoolId}::uuid AND id = ${attemptId}::uuid
        `;
        return NextResponse.json({ ok: true, message: `Added ${extraMinutes} minute(s) to candidate sitting.` });
      }
      if (action === "reset_warnings") {
        await sql`
          UPDATE portal_ce_attempts
          SET warnings_count = 0, updated_at = NOW()
          WHERE school_id = ${session.schoolId}::uuid AND id = ${attemptId}::uuid
        `;
        return NextResponse.json({ ok: true, message: "Candidate warnings cleared." });
      }
      // force_submit - grade recorded answers_json and mark force_submit = TRUE
      const [ceQs, ceExamRows] = await Promise.all([
        sql`
          SELECT local_id, answer, option1, option2, option3, option4
          FROM portal_ce_questions
          WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${Number(att.exam_local_id)}
        `,
        sql`
          SELECT passing_score
          FROM portal_ce_exams
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${Number(att.exam_local_id)}
          LIMIT 1
        `,
      ]);
      const ansObj =
        att.answers_json && typeof att.answers_json === "object"
          ? (att.answers_json as Record<string, string>)
          : {};
      let score = 0;
      for (const q of ceQs as Array<Record<string, any>>) {
        const given = ansObj[String(q.local_id)] ?? "";
        if (
          given &&
          isStudentAnswerCorrect(String(given), {
            answer: String(q.answer || ""),
            option1: String(q.option1 || ""),
            option2: String(q.option2 || ""),
            option3: String(q.option3 || ""),
            option4: String(q.option4 || ""),
          })
        ) {
          score += 1;
        }
      }
      const total = ceQs.length > 0 ? ceQs.length : Number(att.total || 0);
      const pct = total > 0 ? Math.round((score / total) * 10000) / 100 : 0;
      const passMark = Number(ceExamRows[0]?.passing_score ?? 50);
      const passed = pct >= passMark;
      await sql`
        UPDATE portal_ce_attempts
        SET is_paused = FALSE,
            force_submit = TRUE,
            score = ${score},
            total = ${total},
            percentage = ${pct},
            passed = ${passed},
            completed_at = COALESCE(completed_at, NOW()),
            status = COALESCE(NULLIF(status, ''), 'pending'),
            updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid AND id = ${attemptId}::uuid
      `;
      return NextResponse.json({ ok: true, message: "Candidate sitting submitted and graded." });
    }

    if (action === "update_settings") {
      const denied = await enforceCe("full_access", null, true);
      if (denied) return denied;

      const title = String(body.portal_title || "Entrance Examination Portal").trim().slice(0, 140);
      const inst = String(body.institution_name || "CogniTara School").trim().slice(0, 140);
      const sess = String(body.admission_session || "2026/2027").trim().slice(0, 40);
      const batch = String(body.admission_batch || "Batch A").trim().slice(0, 60);
      const regOpen = Boolean(body.registration_open);
      const vis = ["immediate", "hidden", "after_review"].includes(String(body.result_visibility || "hidden"))
        ? String(body.result_visibility)
        : "hidden";
      const passScore = Math.max(1, Math.min(100, Math.floor(Number(body.default_passing_score || 50))));
      const profile = ["none", "low", "medium", "strict"].includes(String(body.anti_cheating_profile || "medium"))
        ? String(body.anti_cheating_profile)
        : "medium";

      await sql`
        INSERT INTO portal_ce_settings (
          school_id, portal_title, institution_name, admission_session, admission_batch,
          registration_open, result_visibility, default_passing_score, anti_cheating_profile, updated_at
        ) VALUES (
          ${session.schoolId}::uuid, ${title}, ${inst}, ${sess}, ${batch},
          ${regOpen}, ${vis}, ${passScore}, ${profile}, NOW()
        )
        ON CONFLICT (school_id) DO UPDATE SET
          portal_title = EXCLUDED.portal_title,
          institution_name = EXCLUDED.institution_name,
          admission_session = EXCLUDED.admission_session,
          admission_batch = EXCLUDED.admission_batch,
          registration_open = EXCLUDED.registration_open,
          result_visibility = EXCLUDED.result_visibility,
          default_passing_score = EXCLUDED.default_passing_score,
          anti_cheating_profile = EXCLUDED.anti_cheating_profile,
          updated_at = NOW()
      `;
      return NextResponse.json({ ok: true, message: "Common Entrance portal settings saved." });
    }

    return NextResponse.json({ ok: false, message: `Unsupported action '${action}'.` }, { status: 400 });
  } catch (err) {
    console.error("Portal Common Entrance POST error:", err);
    return NextResponse.json({ ok: false, message: "Could not save Common Entrance update." }, { status: 500 });
  }
}
