import { getSql } from "@/lib/db";
import { NextResponse } from "next/server";

export function takenUsername() {
  return NextResponse.json(
    {
      ok: false,
      error: "username_taken",
      message: "That username is already in use at this school.",
    },
    { status: 409 },
  );
}

export function isUsernameConflict(error: unknown) {
  return (
    error instanceof Error && error.message.includes("portal_username_conflict")
  );
}

// The primary admin can be represented by both schools and portal_admins.
// A local id is only unique within its role, never across roles.
export async function usernameInUse(
  school: string,
  username: string,
  role = "",
  id = 0,
) {
  const sql = getSql();
  const exclude = Number.isSafeInteger(id) && id > 0 ? id : null;
  const hits = await sql`
    WITH school_names AS (
      SELECT 'teacher' AS role, local_id, username FROM portal_teachers WHERE school_id=${school}::uuid
      UNION ALL SELECT 'student', local_id, username FROM portal_students WHERE school_id=${school}::uuid
      UNION ALL SELECT 'admin', local_id, username FROM portal_admins WHERE school_id=${school}::uuid
      UNION ALL SELECT 'admin', 0, u.email FROM schools s JOIN users_hq u ON u.id=s.owner_user_id
        WHERE s.id=${school}::uuid AND NOT EXISTS (SELECT 1 FROM portal_admins a
          WHERE a.school_id=s.id AND a.is_superadmin AND lower(btrim(a.username))=lower(btrim(u.email)))
      UNION ALL SELECT 'admin', NULL, admin_username FROM schools s WHERE id=${school}::uuid
        AND NOT EXISTS (SELECT 1 FROM portal_admins a WHERE a.school_id=s.id
          AND lower(btrim(a.username))=lower(btrim(s.admin_username)))
    )
    SELECT 1 FROM school_names WHERE lower(btrim(username))=lower(btrim(${username}::text))
      AND (role <> ${role} OR local_id IS NULL OR local_id IS DISTINCT FROM ${exclude}::bigint)
    LIMIT 1`;
  return hits.length > 0;
}

// Serialise writers of the same school/name, including sync and Copilot.
// Install once from a write path. Existing accounts are never rewritten.
let installed: Promise<void> | undefined;
export function ensureUsernameGuard() {
  if (!installed)
    installed = install().catch((error) => {
      installed = undefined;
      throw error;
    });
  return installed;
}
async function install() {
  const sql = getSql();
  await sql`
    DO $guard$
    BEGIN
      IF to_regprocedure('portal_username_guard_v1()') IS NOT NULL THEN RETURN; END IF;
      PERFORM pg_advisory_xact_lock(514090482);
      IF to_regprocedure('portal_username_guard_v1()') IS NOT NULL THEN RETURN; END IF;
      CREATE FUNCTION portal_username_guard_v1() RETURNS trigger LANGUAGE plpgsql AS $fn$
      DECLARE
        sid uuid;
        folded text;
        lid bigint;
        mirror boolean := false;
      BEGIN
        IF TG_TABLE_NAME='schools' THEN
          sid:=NEW.id;
          folded:=lower(btrim(NEW.admin_username));
          IF TG_OP='UPDATE' AND folded=lower(btrim(OLD.admin_username)) THEN RETURN NEW; END IF;
        ELSE
          sid:=NEW.school_id;
          lid:=NEW.local_id;
          folded:=lower(btrim(NEW.username));
          IF TG_OP='UPDATE' AND sid=OLD.school_id AND folded=lower(btrim(OLD.username)) THEN RETURN NEW; END IF;
          IF TG_TABLE_NAME='portal_admins' THEN mirror:=coalesce(NEW.is_superadmin,false); END IF;
        END IF;
        IF folded IS NULL OR folded='' THEN RETURN NEW; END IF;
        PERFORM pg_advisory_xact_lock(hashtextextended(sid::text || '/' || folded, 0));
        IF EXISTS (SELECT 1 FROM portal_teachers WHERE school_id=sid AND lower(btrim(username))=folded
                     AND (TG_TABLE_NAME<>'portal_teachers' OR local_id IS DISTINCT FROM lid))
        OR EXISTS (SELECT 1 FROM portal_students WHERE school_id=sid AND lower(btrim(username))=folded
                     AND (TG_TABLE_NAME<>'portal_students' OR local_id IS DISTINCT FROM lid))
        OR EXISTS (SELECT 1 FROM portal_admins WHERE school_id=sid AND lower(btrim(username))=folded
                     AND (TG_TABLE_NAME<>'portal_admins' OR local_id IS DISTINCT FROM lid)
                     AND (TG_TABLE_NAME<>'schools' OR NOT coalesce(is_superadmin,false)))
        OR (TG_TABLE_NAME<>'schools' AND NOT mirror AND EXISTS (
           SELECT 1 FROM schools WHERE id=sid AND lower(btrim(admin_username))=folded))
        OR (TG_TABLE_NAME NOT IN ('schools','portal_admins') AND EXISTS (
          SELECT 1 FROM schools s JOIN users_hq u ON u.id=s.owner_user_id
            WHERE s.id=sid AND lower(btrim(u.email))=folded))
        THEN RAISE EXCEPTION 'portal_username_conflict' USING ERRCODE='23505'; END IF;
        RETURN NEW;
      END
      $fn$;
      CREATE TRIGGER username_guard AFTER INSERT OR UPDATE OF username,school_id ON portal_teachers FOR EACH ROW EXECUTE FUNCTION portal_username_guard_v1();
      CREATE TRIGGER username_guard AFTER INSERT OR UPDATE OF username,school_id ON portal_students FOR EACH ROW EXECUTE FUNCTION portal_username_guard_v1();
      CREATE TRIGGER username_guard AFTER INSERT OR UPDATE OF username,school_id ON portal_admins FOR EACH ROW EXECUTE FUNCTION portal_username_guard_v1();
      CREATE TRIGGER username_guard AFTER INSERT OR UPDATE OF admin_username ON schools FOR EACH ROW EXECUTE FUNCTION portal_username_guard_v1();
    END
    $guard$`;
}
