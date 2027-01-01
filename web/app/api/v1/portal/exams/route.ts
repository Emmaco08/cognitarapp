import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import {
  getAccessiblePortalExamIds,
  getTeacherCeGrants,
  getTeacherExamAccess,
  hasPortalExamRole,
  requirePortalAccess,
} from "@/lib/portal-auth";
import { logPortalAudit } from "@/lib/portal-audit";
import { listPortalSubjects, resolvePortalSubject } from "@/lib/subject-catalog";
import {
  buildSpecialisationsByClass,
  ensurePortalAuthoringSchema,
  normalizeCalculatorType,
  resolveCanonicalAnswer,
  sanitizePortalImageData,
} from "@/lib/portal-schema";
import { recordPortalFeatureUsage } from "@/lib/usage-telemetry";
import { normalizeBalanceMode, normalizeDifficulty, normalizeMix } from "@/lib/question-balancer";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session, school } = gate;

  void recordPortalFeatureUsage({
    schoolId: session.schoolId,
    featureKey: session.role === "admin" ? "admin_dashboard" : "teacher_exam_authoring",
    role: session.role,
    actorId: session.localId,
    userAgent: req.headers.get("user-agent"),
  });

  try {
    await ensurePortalAuthoringSchema();
    const sql = getSql();
    const accessibleExamIds =
      session.role === "teacher"
        ? await getAccessiblePortalExamIds(sql, session.schoolId, session.localId, "editor")
        : [];
    const [settingsRows, teacherRows, examRows, studentCountRows, studentSpecRows, pendingRows, liveRows, allTeachersRows, registeredSubjects, teacherCeGrants] = await Promise.all([
      sql`
        SELECT school_name, school_motto, academic_session, current_term, classes_json,
               default_result_visibility, allow_teacher_release, allow_student_review,
               anti_cheating_profile, max_warnings, school_logo_b64,
               COALESCE(teacher_student_registration_mode, 'disabled') AS teacher_student_registration_mode
        FROM portal_school_settings
        WHERE school_id = ${session.schoolId}::uuid
        LIMIT 1
      `,
      session.role === "teacher"
        ? sql`
            SELECT local_id, username, full_name, primary_class, classes_json,
                   specialisations_json, specialisations_by_class_json, class_teacher_of
            FROM portal_teachers
            WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
            LIMIT 1
          `
        : Promise.resolve([]),
      session.role === "admin"
        ? sql`
            SELECT e.*,
                   t.full_name AS teacher_name,
                   (SELECT COUNT(*)::int FROM portal_questions q WHERE q.school_id = e.school_id AND q.exam_local_id = e.local_id) AS question_count,
                   (SELECT COUNT(*)::int FROM portal_exam_sections s WHERE s.school_id = e.school_id AND s.exam_local_id = e.local_id) AS section_count,
                   (SELECT COUNT(*)::int FROM portal_attempts a WHERE a.school_id = e.school_id AND a.exam_local_id = e.local_id AND a.submitted = TRUE) AS submission_count,
                   (SELECT COUNT(*)::int FROM portal_attempts a WHERE a.school_id = e.school_id AND a.exam_local_id = e.local_id AND a.submitted = FALSE) AS live_count,
                   (SELECT ROUND(AVG(a.percentage), 1) FROM portal_attempts a WHERE a.school_id = e.school_id AND a.exam_local_id = e.local_id AND a.submitted = TRUE) AS avg_percentage
            FROM portal_exams e
            LEFT JOIN portal_teachers t ON t.school_id = e.school_id AND t.local_id = e.teacher_local_id
            WHERE e.school_id = ${session.schoolId}::uuid
            ORDER BY e.local_id DESC
          `
        : accessibleExamIds.length > 0
        ? sql`
            SELECT e.*,
                   t.full_name AS teacher_name,
                   CASE
                     WHEN e.teacher_local_id = ${session.localId} THEN 'owner'
                     ELSE COALESCE((
                       SELECT c.access_role FROM portal_exam_collaborators c
                       WHERE c.school_id = e.school_id AND c.exam_local_id = e.local_id
                         AND c.teacher_local_id = ${session.localId} AND c.deleted_at IS NULL
                       LIMIT 1
                     ), 'editor')
                   END AS access_role,
                   (SELECT COUNT(*)::int FROM portal_questions q WHERE q.school_id = e.school_id AND q.exam_local_id = e.local_id) AS question_count,
                   (SELECT COUNT(*)::int FROM portal_exam_sections s WHERE s.school_id = e.school_id AND s.exam_local_id = e.local_id) AS section_count,
                   (SELECT COUNT(*)::int FROM portal_attempts a WHERE a.school_id = e.school_id AND a.exam_local_id = e.local_id AND a.submitted = TRUE) AS submission_count,
                   (SELECT COUNT(*)::int FROM portal_attempts a WHERE a.school_id = e.school_id AND a.exam_local_id = e.local_id AND a.submitted = FALSE) AS live_count,
                   (SELECT ROUND(AVG(a.percentage), 1) FROM portal_attempts a WHERE a.school_id = e.school_id AND a.exam_local_id = e.local_id AND a.submitted = TRUE) AS avg_percentage
            FROM portal_exams e
            LEFT JOIN portal_teachers t ON t.school_id = e.school_id AND t.local_id = e.teacher_local_id
            WHERE e.school_id = ${session.schoolId}::uuid
              AND e.local_id = ANY(${accessibleExamIds}::int[])
            ORDER BY e.local_id DESC
          `
        : Promise.resolve([]),
      sql`
        SELECT student_class, COUNT(*)::int AS cnt
        FROM portal_students
        WHERE school_id = ${session.schoolId}::uuid AND status = 'approved'
        GROUP BY student_class
      `,
      sql`
        SELECT DISTINCT student_class, specialisation
        FROM portal_students
        WHERE school_id = ${session.schoolId}::uuid AND status = 'approved' AND specialisation <> ''
      `,
      sql`
        SELECT COUNT(*)::int AS cnt
        FROM portal_students
        WHERE school_id = ${session.schoolId}::uuid AND status = 'pending'
      `,
      sql`
        SELECT COUNT(*)::int AS cnt
        FROM portal_attempts
        WHERE school_id = ${session.schoolId}::uuid AND submitted = FALSE
      `,
      session.role === "admin"
        ? sql`
            SELECT local_id, username, full_name, primary_class, classes_json, class_teacher_of
            FROM portal_teachers
            WHERE school_id = ${session.schoolId}::uuid
            ORDER BY full_name ASC
          `
        : Promise.resolve([]),
      listPortalSubjects(session.schoolId, false, false),
      session.role === "teacher" ? getTeacherCeGrants(sql, session.schoolId, session.localId) : Promise.resolve([]),
    ]);

    const pset = (settingsRows[0] || {}) as Record<string, any>;
    const tc = (teacherRows[0] || null) as Record<string, any> | null;
    const defaultClasses = ["JSS 1", "JSS 2", "JSS 3", "SS 1", "SS 2", "SS 3"];
    const schoolClasses: string[] =
      Array.isArray(pset.classes_json) && pset.classes_json.length ? pset.classes_json : defaultClasses;
    const teacherClasses: string[] =
      tc && Array.isArray(tc.classes_json) && tc.classes_json.length ? tc.classes_json : schoolClasses;

    const effectiveClasses = session.role === "teacher" ? teacherClasses : schoolClasses;
    const specialisationsByClass = buildSpecialisationsByClass({
      classes: effectiveClasses,
      teacherSpecByClass:
        tc && tc.specialisations_by_class_json && typeof tc.specialisations_by_class_json === "object"
          ? tc.specialisations_by_class_json
          : null,
      teacherSpecs: tc && Array.isArray(tc.specialisations_json) ? tc.specialisations_json : [],
      studentSpecsByClass: studentSpecRows as Array<{ student_class?: string; specialisation?: string }>,
    });

    const teacherClassSet = new Set(teacherClasses.map((c) => String(c || "").trim().toLowerCase()));
    let studentCount = 0;
    for (const r of studentCountRows as Record<string, any>[]) {
      const cls = String(r.student_class || "").trim().toLowerCase();
      if (session.role === "admin" || teacherClassSet.size === 0 || teacherClassSet.has(cls)) {
        studentCount += Number(r.cnt || 0);
      }
    }

    return NextResponse.json({
      ok: true,
      school: {
        ...school,
        portal_school_name: String(pset.school_name || school.school_name),
        school_motto: String(pset.school_motto || ""),
        academic_session: String(pset.academic_session || "2026/2027"),
        current_term: String(pset.current_term || "First Term"),
        school_logo_b64: String(pset.school_logo_b64 || ""),
      },
      school_policy: {
        default_result_visibility: String(pset.default_result_visibility || "immediate"),
        allow_teacher_release: Boolean(pset.allow_teacher_release ?? true),
        allow_student_review: Boolean(pset.allow_student_review ?? false),
        anti_cheating_profile: String(pset.anti_cheating_profile || "medium"),
        max_warnings: Number(pset.max_warnings || 5),
        teacher_student_registration_mode: String(pset.teacher_student_registration_mode || "disabled"),
      },
      teacher: tc
        ? {
            local_id: Number(tc.local_id),
            username: String(tc.username),
            full_name: String(tc.full_name || tc.username),
            primary_class: String(tc.primary_class || ""),
            class_teacher_of: String(tc.class_teacher_of || ""),
            classes: teacherClasses,
            specialisations: Array.isArray(tc.specialisations_json) ? tc.specialisations_json : [],
            specialisations_by_class: specialisationsByClass,
            has_ce_access: teacherCeGrants.length > 0,
            ce_grants_count: teacherCeGrants.length,
          }
        : null,
      student_count: studentCount,
      pending_students_count: Number(pendingRows[0]?.cnt || 0),
      live_sessions_count: Number(liveRows[0]?.cnt || 0),
      classes: effectiveClasses,
      all_classes: schoolClasses,
      specialisations_by_class: specialisationsByClass,
      subjects: registeredSubjects,
      teachers: allTeachersRows,
      exams: examRows,
    });
  } catch (err) {
    console.error("Portal exams GET error:", err);
    return NextResponse.json({ ok: false, message: "Could not load exams." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;
  if (session.role === "admin") {
    return NextResponse.json(
      {
        ok: false,
        message:
          "Administrators cannot create regular examinations. Subject teachers create regular exams; Administrators create Common Entrance exams.",
      },
      { status: 403 }
    );
  }

  try {
    await ensurePortalAuthoringSchema();
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ ok: false, message: "Invalid JSON body." }, { status: 400 });

    const sql = getSql();
    const psetRows = await sql`
      SELECT default_result_visibility, anti_cheating_profile, max_warnings
      FROM portal_school_settings
      WHERE school_id = ${session.schoolId}::uuid
      LIMIT 1
    `;
    const pset = (psetRows[0] || {}) as Record<string, any>;

    const name = String(body.name || "").trim().slice(0, 160);
    const examClass = String(body.exam_class || body.target_class || "").trim().slice(0, 80);
    const duration = Math.max(1, Math.min(360, Math.floor(Number(body.duration || 60))));
    const active = Boolean(body.active);
    const specialisation = String(body.specialisation || body.specialisation_tag || "General").trim().slice(0, 80) || "General";
    const rawSubjectTag = String(body.subject_tag || "").trim().slice(0, 80);
    const rawSubjectLocalId = body.subject_local_id != null ? Number(body.subject_local_id) : null;
    const activeCatalog = await listPortalSubjects(session.schoolId, false, false);
    let resolvedSubj = await resolvePortalSubject(session.schoolId, rawSubjectTag || "General", {
      subjectLocalId: rawSubjectLocalId && Number.isInteger(rawSubjectLocalId) ? rawSubjectLocalId : null,
    });
    if (activeCatalog.length > 0 && !resolvedSubj && (!rawSubjectTag || rawSubjectTag.toLowerCase() === "general")) {
      resolvedSubj = activeCatalog[0];
    }
    if (activeCatalog.length > 0 && !resolvedSubj) {
      return NextResponse.json(
        {
          ok: false,
          message:
            "Subject must be picked from the school's registered course catalog. Ask your Admin to register it in School Settings.",
        },
        { status: 400 }
      );
    }
    const subjectTag = resolvedSubj ? resolvedSubj.name : rawSubjectTag || "General";
    const subjectLocalId = resolvedSubj ? resolvedSubj.local_id : null;
    const calculatorType = normalizeCalculatorType(body.calculator_type);
    const maxWarnings = Math.max(1, Math.min(20, Math.floor(Number(pset.max_warnings || body.max_warnings || 5))));
    const defaultVisibility = String(pset.default_result_visibility || "immediate") === "withheld" ? "withheld" : "immediate";
    const resultPolicy =
      body.result_release_policy !== undefined
        ? String(body.result_release_policy) === "withheld"
          ? "withheld"
          : "immediate"
        : defaultVisibility;
    const antiCheatingProfile = ["none", "low", "medium", "strict"].includes(
      String(pset.anti_cheating_profile || body.anti_cheating_profile || "medium").toLowerCase()
    )
      ? String(pset.anti_cheating_profile || body.anti_cheating_profile || "medium").toLowerCase()
      : "medium";
    const randomizeQuestions = Boolean(body.randomize_questions);
    const randomizeOptions = body.randomize_options !== undefined ? Boolean(body.randomize_options) : true;

    if (name.length < 2) {
      return NextResponse.json({ ok: false, message: "Enter an exam title." }, { status: 400 });
    }
    if (!examClass) {
      return NextResponse.json({ ok: false, message: "Select or enter a target class." }, { status: 400 });
    }

    // Allocate a clean high local_id (>= 100000 for online-authored exams so it never collides with offline SQLite AUTOINCREMENT IDs!)
    const maxRows = await sql`
      SELECT GREATEST(100000, COALESCE(MAX(local_id), 100000))::int AS max_id
      FROM portal_exams
      WHERE school_id = ${session.schoolId}::uuid
    `;
    const nextLocalId = Number(maxRows[0]?.max_id || 100000) + 1;
    const teacherId =
      session.role === "teacher"
        ? session.localId
        : body.teacher_local_id
          ? Number(body.teacher_local_id)
          : null;

    const diffMode = normalizeBalanceMode(body.difficulty_balance_mode);
    const [diffEasy, diffMed, diffHard] = normalizeMix(
      body.difficulty_mix_easy != null ? Number(body.difficulty_mix_easy) : undefined,
      body.difficulty_mix_medium != null ? Number(body.difficulty_mix_medium) : undefined,
      body.difficulty_mix_hard != null ? Number(body.difficulty_mix_hard) : undefined
    );

    const inserted = await sql`
      INSERT INTO portal_exams (
        school_id, local_id, name, exam_class, duration, active, teacher_local_id,
        specialisation, subject_tag, subject_local_id, max_warnings, calculator_type, deactivated,
        result_release_policy, results_released, anti_cheating_profile,
        randomize_questions, randomize_options,
        difficulty_balance_mode, difficulty_mix_easy, difficulty_mix_medium, difficulty_mix_hard,
        created_online, updated_at
      ) VALUES (
        ${session.schoolId}::uuid,
        ${nextLocalId},
        ${name},
        ${examClass},
        ${duration},
        ${active},
        ${teacherId},
        ${specialisation},
        ${subjectTag},
        ${subjectLocalId},
        ${maxWarnings},
        ${calculatorType},
        FALSE,
        ${resultPolicy},
        ${resultPolicy !== "withheld"},
        ${antiCheatingProfile},
        ${randomizeQuestions},
        ${randomizeOptions},
        ${diffMode},
        ${diffEasy},
        ${diffMed},
        ${diffHard},
        TRUE,
        NOW()
      )
      RETURNING *
    `;

    // Sections: create supplied sections OR auto-provision a ready default section (exact offline teacher.py parity!)
    const sectionNameToLocalId = new Map<string, number>();
    let addedSections = 0;
    let defaultSectionLocalId: number | null = null;

    const maxSecRows = await sql`
      SELECT GREATEST(300000, COALESCE(MAX(local_id), 300000))::int AS max_id
      FROM portal_exam_sections
      WHERE school_id = ${session.schoolId}::uuid
    `;
    let nextSecId = Number(maxSecRows[0]?.max_id || 300000);

    const rawSections =
      Array.isArray(body.sections) && body.sections.length > 0
        ? (body.sections as Record<string, unknown>[])
        : [
            {
              section_name: `${subjectTag || "General"} Questions`,
              questions_to_show: 0,
              randomize: true,
              section_order: 1,
            },
          ];

    const secRows = rawSections
      .map((s, idx) => {
        const secName = String(s.section_name || s.name || "").trim().slice(0, 120);
        if (!secName) return null;
        nextSecId += 1;
        if (defaultSectionLocalId === null) defaultSectionLocalId = nextSecId;
        sectionNameToLocalId.set(secName.toLowerCase(), nextSecId);
        return {
          local_id: nextSecId,
          section_name: secName,
          questions_to_show: Math.max(0, Math.floor(Number(s.questions_to_show || 0))),
          randomize: s.randomize !== undefined ? Boolean(s.randomize) : true,
          section_order: Number(s.section_order ?? idx + 1),
        };
      })
      .filter(Boolean) as Array<Record<string, unknown>>;

    if (secRows.length) {
      await sql`
        INSERT INTO portal_exam_sections (
          school_id, local_id, exam_local_id, section_name, questions_to_show, randomize, section_order, active
        )
        SELECT ${session.schoolId}::uuid, x.local_id, ${nextLocalId}, x.section_name, x.questions_to_show, x.randomize, x.section_order, TRUE
        FROM jsonb_to_recordset(${JSON.stringify(secRows)}::jsonb)
          AS x(local_id int, section_name text, questions_to_show int, randomize boolean, section_order int)
      `;
      addedSections = secRows.length;
    }

    // Optional inline questions (for import_exam JSON/CSV and admin add_exam multi-question builder)
    let addedQuestions = 0;
    if (Array.isArray(body.questions) && body.questions.length > 0) {
      const maxQRows = await sql`
        SELECT GREATEST(500000, COALESCE(MAX(local_id), 500000))::int AS max_id
        FROM portal_questions
        WHERE school_id = ${session.schoolId}::uuid
      `;
      let nextQId = Number(maxQRows[0]?.max_id || 500000);
      const preparedQs = (body.questions as Record<string, unknown>[])
        .map((item, idx) => {
          const qText = String(item.question || item.question_text || item.text || "").trim();
          const o1 = String(item.option1 || item.option_a || item.a || "").trim();
          const o2 = String(item.option2 || item.option_b || item.b || "").trim();
          const o3 = String(item.option3 || item.option_c || item.c || "").trim();
          const o4 = String(item.option4 || item.option_d || item.d || "").trim();
          if (!qText || !o1 || !o2) return null;
          const ans = resolveCanonicalAnswer(
            item.answer ?? item.correct_option ?? item.correct_answer ?? item.correct,
            o1,
            o2,
            o3,
            o4
          );
          const secKey = String(item.section_name || item.section || "").trim().toLowerCase();
          const sectionLocalId =
            (secKey ? sectionNameToLocalId.get(secKey) : undefined) ?? defaultSectionLocalId ?? null;
          nextQId += 1;
          return {
            local_id: nextQId,
            section_local_id: sectionLocalId,
            question: qText,
            option1: o1,
            option2: o2,
            option3: o3,
            option4: o4,
            answer: ans,
            explanation: String(item.explanation || "").trim(),
            image_data: sanitizePortalImageData(item.image_data),
            display_order: idx + 1,
            mandatory: Boolean(item.mandatory),
            difficulty: normalizeDifficulty(item.difficulty),
          };
        })
        .filter(Boolean) as Array<Record<string, unknown>>;

      if (preparedQs.length) {
        await sql`
          INSERT INTO portal_questions (
            school_id, local_id, exam_local_id, section_local_id, question,
            option1, option2, option3, option4, answer, explanation, image_data,
            display_order, mandatory, difficulty, created_online, updated_at
          )
          SELECT
            ${session.schoolId}::uuid, x.local_id, ${nextLocalId}, x.section_local_id, x.question,
            x.option1, x.option2, x.option3, x.option4, x.answer, x.explanation, x.image_data,
            x.display_order, x.mandatory, x.difficulty, TRUE, NOW()
          FROM jsonb_to_recordset(${JSON.stringify(preparedQs)}::jsonb)
            AS x(
              local_id int, section_local_id int, question text,
              option1 text, option2 text, option3 text, option4 text,
              answer text, explanation text, image_data text, display_order int, mandatory boolean, difficulty text
            )
        `;
        addedQuestions = preparedQs.length;
      }
    }

    await logPortalAudit({
      schoolId: session.schoolId,
      actorRole: session.role,
      actorUsername: session.fullName || session.username,
      action: addedQuestions > 0 ? "import_exam" : "create_exam",
      details: `${name} | Class: ${examClass}, Duration: ${duration}m, Questions: ${addedQuestions}, Sections: ${addedSections}`,
    });

    return NextResponse.json(
      {
        ok: true,
        exam: inserted[0],
        default_section_local_id: defaultSectionLocalId,
        redirect: `/teacher/exam/${nextLocalId}/settings`,
        added_sections: addedSections,
        added_questions: addedQuestions,
        message:
          addedQuestions > 0
            ? `Examination created with ${addedQuestions} questions.`
            : `Exam "${name}" created successfully.`,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Portal exams POST error:", err);
    return NextResponse.json({ ok: false, message: "Could not create exam." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    const localId = Number(body?.local_id);
    if (!Number.isInteger(localId) || localId <= 0) {
      return NextResponse.json({ ok: false, message: "Invalid exam local_id." }, { status: 400 });
    }

    const sql = getSql();
    const existingRows = await sql`
      SELECT * FROM portal_exams
      WHERE school_id = ${session.schoolId}::uuid AND local_id = ${localId}
      LIMIT 1
    `;
    if (!existingRows.length) {
      return NextResponse.json({ ok: false, message: "Exam not found." }, { status: 404 });
    }
    const cur = existingRows[0] as Record<string, any>;
    let teacherRole: string | null = null;
    if (session.role === "teacher") {
      teacherRole = await getTeacherExamAccess(sql, session.schoolId, session.localId, localId);
      if (!teacherRole) {
        return NextResponse.json({ ok: false, message: "You do not have permission to edit this examination." }, { status: 403 });
      }
      const touchesActivationOrResults =
        body?.active !== undefined ||
        body?.deactivated !== undefined ||
        body?.is_paused_all !== undefined ||
        body?.results_released !== undefined ||
        body?.result_release_policy !== undefined;
      if (teacherRole === "editor" && touchesActivationOrResults) {
        return NextResponse.json(
          {
            ok: false,
            message:
              "Editors can edit questions and non-activation settings, but only the exam owner, co-teacher, or administrator can toggle activation, pause, or change result release settings.",
          },
          { status: 403 }
        );
      }
      const touchesResultRelease =
        (typeof body?.results_released === "boolean" && body.results_released !== Boolean(cur.results_released)) ||
        (typeof body?.result_release_policy === "string" &&
          body.result_release_policy !== String(cur.result_release_policy || "immediate"));
      if (touchesResultRelease) {
        const stRows = await sql`
          SELECT allow_teacher_release FROM portal_school_settings
          WHERE school_id = ${session.schoolId}::uuid LIMIT 1
        `;
        if (stRows.length && stRows[0].allow_teacher_release === false) {
          return NextResponse.json(
            { ok: false, message: "School settings restrict result release changes to administrators." },
            { status: 403 }
          );
        }
      }
    }

    const nextName = typeof body?.name === "string" && body.name.trim() ? body.name.trim().slice(0, 160) : String(cur.name);
    const nextClass = typeof body?.exam_class === "string" && body.exam_class.trim() ? body.exam_class.trim().slice(0, 80) : String(cur.exam_class);
    const nextDuration = typeof body?.duration === "number" ? Math.max(1, Math.min(360, Math.floor(body.duration))) : Number(cur.duration);
    const nextActive = typeof body?.active === "boolean" ? body.active : Boolean(cur.active);
    const nextDeactivated = typeof body?.deactivated === "boolean" ? body.deactivated : Boolean(cur.deactivated);
    const nextDeactivationNote =
      typeof body?.deactivation_note === "string" ? body.deactivation_note.trim().slice(0, 240) : String(cur.deactivation_note || "");
    const nextPausedAll = typeof body?.is_paused_all === "boolean" ? body.is_paused_all : Boolean(cur.is_paused_all);
    const nextCalc =
      typeof body?.calculator_type === "string"
        ? normalizeCalculatorType(body.calculator_type)
        : normalizeCalculatorType(cur.calculator_type);
    const nextPolicy =
      typeof body?.result_release_policy === "string" && ["immediate", "withheld", "inherit"].includes(body.result_release_policy)
        ? body.result_release_policy
        : String(cur.result_release_policy || "immediate");
    const nextReleased =
      typeof body?.results_released === "boolean" ? body.results_released : Boolean(cur.results_released);
    const nextSpec =
      typeof body?.specialisation === "string" ? body.specialisation.trim().slice(0, 80) : String(cur.specialisation || "");
    let nextSubject =
      typeof body?.subject_tag === "string" ? body.subject_tag.trim().slice(0, 80) : String(cur.subject_tag || "");
    let nextSubjectLocalId: number | null = cur.subject_local_id != null ? Number(cur.subject_local_id) : null;
    if (body?.subject_tag !== undefined || body?.subject_local_id !== undefined) {
      const activeCatalog = await listPortalSubjects(session.schoolId, false, false);
      const resolved = await resolvePortalSubject(session.schoolId, nextSubject || "General", {
        subjectLocalId:
          body?.subject_local_id != null && Number.isInteger(Number(body.subject_local_id))
            ? Number(body.subject_local_id)
            : null,
        allowArchivedLocalId: nextSubjectLocalId,
      });
      if (activeCatalog.length > 0 && !resolved) {
        return NextResponse.json(
          {
            ok: false,
            message:
              "Subject must be picked from the school's registered course catalog. Ask your Admin to register it in School Settings.",
          },
          { status: 400 }
        );
      }
      if (resolved) {
        nextSubject = resolved.name;
        nextSubjectLocalId = resolved.local_id;
      }
    }
    const nextMaxWarn =
      typeof body?.max_warnings === "number" ? Math.max(1, Math.min(20, Math.floor(body.max_warnings))) : Number(cur.max_warnings || 5);
    const rawProfile = typeof body?.anti_cheating_profile === "string" ? body.anti_cheating_profile.trim().toLowerCase() : "";
    const mappedProfile = rawProfile === "high" ? "strict" : rawProfile;
    const nextProfile = ["none", "low", "medium", "strict"].includes(mappedProfile)
      ? mappedProfile
      : String(cur.anti_cheating_profile || "medium");
    const nextRandQ =
      typeof body?.randomize_questions === "boolean" ? body.randomize_questions : Boolean(cur.randomize_questions);
    const nextRandO =
      typeof body?.randomize_options === "boolean" ? body.randomize_options : Boolean(cur.randomize_options);

    const updated = await sql`
      UPDATE portal_exams
      SET name = ${nextName},
          exam_class = ${nextClass},
          duration = ${nextDuration},
          active = ${nextActive},
          deactivated = ${nextDeactivated},
          deactivation_note = ${nextDeactivationNote},
          deactivated_at = ${nextDeactivated ? new Date().toISOString() : null}::timestamptz,
          is_paused_all = ${nextPausedAll},
          calculator_type = ${nextCalc},
          result_release_policy = ${nextPolicy},
          results_released = ${nextReleased},
          specialisation = ${nextSpec},
          subject_tag = ${nextSubject},
          subject_local_id = ${nextSubjectLocalId},
          max_warnings = ${nextMaxWarn},
          anti_cheating_profile = ${nextProfile},
          randomize_questions = ${nextRandQ},
          randomize_options = ${nextRandO},
          created_online = TRUE,
          updated_at = NOW()
      WHERE school_id = ${session.schoolId}::uuid AND local_id = ${localId}
      RETURNING *
    `;

    // Propagate result release toggle to completed attempts for this exam when explicitly changed (never for editor)
    if (teacherRole !== "editor" && typeof body?.results_released === "boolean") {
      await sql`
        UPDATE portal_attempts
        SET results_released = ${body.results_released}, updated_at = NOW()
        WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${localId} AND submitted = TRUE
      `;
    }

    // If pausing/resuming all active attempts on this exam, adjust deadlines fairly when resuming! (never for editor)
    if (teacherRole !== "editor" && typeof body?.is_paused_all === "boolean") {
      if (body.is_paused_all) {
        await sql`
          UPDATE portal_attempts
          SET is_paused = TRUE,
              remaining_time = GREATEST(0, EXTRACT(EPOCH FROM (authoritative_deadline - NOW()))::int),
              updated_at = NOW()
          WHERE school_id = ${session.schoolId}::uuid
            AND exam_local_id = ${localId}
            AND submitted = FALSE
            AND is_paused = FALSE
        `;
      } else {
        await sql`
          UPDATE portal_attempts
          SET is_paused = FALSE,
              resume_requested = FALSE,
              authoritative_deadline = NOW() + (GREATEST(60, COALESCE(remaining_time, 60)) * INTERVAL '1 second'),
              updated_at = NOW()
          WHERE school_id = ${session.schoolId}::uuid
            AND exam_local_id = ${localId}
            AND submitted = FALSE
            AND is_paused = TRUE
        `;
      }
    }

    await logPortalAudit({
      schoolId: session.schoolId,
      actorRole: session.role,
      actorUsername: session.fullName || session.username,
      action: "update_exam",
      details: `${nextName} | Active: ${nextActive}, Deactivated: ${nextDeactivated}, Released: ${nextReleased}`,
    });

    return NextResponse.json({ ok: true, exam: updated[0] });
  } catch (err) {
    console.error("Portal exams PATCH error:", err);
    return NextResponse.json({ ok: false, message: "Could not update exam." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  try {
    const localId = Number(req.nextUrl.searchParams.get("local_id"));
    if (!Number.isInteger(localId) || localId <= 0) {
      return NextResponse.json({ ok: false, message: "Invalid exam local_id." }, { status: 400 });
    }
    const sql = getSql();
    const rows = await sql`
      SELECT name, teacher_local_id FROM portal_exams
      WHERE school_id = ${session.schoolId}::uuid AND local_id = ${localId}
      LIMIT 1
    `;
    if (!rows.length) return NextResponse.json({ ok: false, message: "Exam not found." }, { status: 404 });
    if (session.role === "teacher") {
      const role = await getTeacherExamAccess(sql, session.schoolId, session.localId, localId);
      if (!hasPortalExamRole(role, "owner")) {
        return NextResponse.json(
          { ok: false, message: "Only the exam owner or a school administrator can delete an examination." },
          { status: 403 }
        );
      }
    }
    await sql`DELETE FROM portal_questions WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${localId}`;
    await sql`DELETE FROM portal_exam_groups WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${localId}`;
    await sql`DELETE FROM portal_exam_sections WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${localId}`;
    await sql`DELETE FROM portal_exam_collaborators WHERE school_id = ${session.schoolId}::uuid AND exam_local_id = ${localId}`;
    await sql`DELETE FROM portal_exams WHERE school_id = ${session.schoolId}::uuid AND local_id = ${localId}`;

    await logPortalAudit({
      schoolId: session.schoolId,
      actorRole: session.role,
      actorUsername: session.fullName || session.username,
      action: "delete_exam",
      details: `${String(rows[0].name || `Exam #${localId}`)} | Deleted exam #${localId} and its questions.`,
    });

    return NextResponse.json({ ok: true, message: "Exam deleted." });
  } catch (err) {
    console.error("Portal exams DELETE error:", err);
    return NextResponse.json({ ok: false, message: "Could not delete exam." }, { status: 500 });
  }
}
