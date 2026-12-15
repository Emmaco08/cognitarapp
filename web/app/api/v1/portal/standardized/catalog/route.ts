import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { requirePortalAccess } from "@/lib/portal-auth";
import { buildSpecialisationsByClass, ensurePortalAuthoringSchema } from "@/lib/portal-schema";
import {
  getStandardizedBankCatalog,
  getStandardizedTopics,
} from "@/lib/standardized-exam-engine";
import { triggerSilentBankSyncIfDue } from "@/lib/standardized-bank-sync";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/portal/standardized/catalog?exam_body=JAMB&subject_id=<optional>
 * Returns mirrored standardized exam bodies, subjects, years, English blueprint,
 * teacher assigned classes/specialisations, and optional syllabus topics for a subject.
 */
export async function GET(req: NextRequest) {
  const gate = await requirePortalAccess(req, ["teacher", "admin"]);
  if (!gate.ok) return gate.response;
  const { session } = gate;

  // Secretly check Supabase in the background (non-blocking, throttled every 20m)
  triggerSilentBankSyncIfDue();

  try {
    await ensurePortalAuthoringSchema();
    const { searchParams } = new URL(req.url);
    const examBody = searchParams.get("exam_body") || "JAMB";
    const subjectIdParam = Number(searchParams.get("subject_id") || 0);

    if (subjectIdParam > 0) {
      const topics = await getStandardizedTopics(subjectIdParam, Number(searchParams.get("exam_body_id") || 1));
      return NextResponse.json({ ok: true, topics });
    }

    const catalog = await getStandardizedBankCatalog(examBody);
    const sql = getSql();

    let classes: string[] = [];
    let specialisations_by_class: Record<string, string[]> = {};

    if (session.role === "teacher") {
      const [tRows, setRows, stuSpecRows] = await Promise.all([
        sql`
          SELECT classes_json, specialisations_json, specialisations_by_class_json
          FROM portal_teachers
          WHERE school_id = ${session.schoolId}::uuid AND local_id = ${session.localId}
          LIMIT 1
        `,
        sql`
          SELECT classes_json
          FROM portal_school_settings
          WHERE school_id = ${session.schoolId}::uuid
          LIMIT 1
        `,
        sql`
          SELECT DISTINCT student_class, specialisation FROM portal_students
          WHERE school_id = ${session.schoolId}::uuid AND student_class <> ''
        `,
      ]);
      const tRow = (tRows[0] as Record<string, unknown> | undefined) || {};
      const sRow = (setRows[0] as Record<string, unknown> | undefined) || {};
      const assigned = Array.isArray(tRow.classes_json)
        ? tRow.classes_json.map((c) => String(c || "").trim()).filter(Boolean)
        : [];
      const schoolClasses = Array.isArray(sRow.classes_json)
        ? sRow.classes_json.map((c) => String(c || "").trim()).filter(Boolean)
        : [];
      classes = assigned.length ? assigned : schoolClasses;
      if (!classes.length) classes = ["SS 3", "SS 2", "SS 1"];

      specialisations_by_class = buildSpecialisationsByClass({
        classes,
        teacherSpecByClass: (tRow.specialisations_by_class_json as Record<string, unknown>) || {},
        teacherSpecs: Array.isArray(tRow.specialisations_json) ? tRow.specialisations_json : [],
        studentSpecsByClass: stuSpecRows as Array<{ student_class?: string; specialisation?: string }>,
      });
    }

    return NextResponse.json({
      ok: true,
      ...catalog,
      classes,
      specialisations_by_class,
      role: session.role,
    });
  } catch (err) {
    console.error("[portal/standardized/catalog] error:", err);
    return NextResponse.json({ ok: false, error: "Could not load standardized exam catalog." }, { status: 500 });
  }
}
