import { getSql } from "./db";
import { createHash } from "node:crypto";

// Base64 character boundaries. Each part also decodes independently.
export const PART = 2 * 1024 * 1024;
export const MAX_PARTS = 10;
export const transferId =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

let staging: Promise<unknown> | undefined;
async function ensureStaging() {
  const sql = getSql();
  staging ??= sql`CREATE TABLE IF NOT EXISTS cloud_backup_upload_parts (
    school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    upload_id uuid NOT NULL, part_index integer NOT NULL CHECK(part_index BETWEEN 0 AND 9),
    content text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (school_id,upload_id,part_index)
  )`
    .then(() => true)
    .catch((e) => {
      staging = undefined;
      throw e;
    });
  await staging;
}

export async function stagePart(
  school: string,
  id: string,
  index: number,
  data: string,
) {
  await ensureStaging();
  const sql = getSql();
  if (index === 0) {
    await sql`DELETE FROM cloud_backup_upload_parts WHERE created_at < now()-interval '1 hour'`;
  }
  // A retry can only re-send an identical part. Bound abandoned uploads per school.
  const rows = await sql`
    INSERT INTO cloud_backup_upload_parts (school_id,upload_id,part_index,content)
    SELECT ${school}::uuid, ${id}::uuid, ${index}, ${data}
    WHERE (SELECT count(*) FROM cloud_backup_upload_parts WHERE school_id=${school}::uuid) < 30
    ON CONFLICT(school_id,upload_id,part_index) DO UPDATE SET created_at=now()
    WHERE cloud_backup_upload_parts.content=excluded.content
    RETURNING part_index`;
  return rows.length === 1;
}

export async function finishUpload(
  school: string,
  user: string,
  id: string,
  count: number,
  hash: string,
  filename: string,
  label: string,
  version: string,
  rawSize: number,
  stats: object,
) {
  const sql = getSql();
  await ensureStaging();
  // Assemble within PostgreSQL. Only the receipt crosses the database HTTP limit.
  const [inserted] = await sql`
    WITH assembled AS (
      SELECT string_agg(content,'' ORDER BY part_index) AS body
      FROM cloud_backup_upload_parts
      WHERE school_id=${school}::uuid AND upload_id=${id}::uuid AND part_index < ${count}
      HAVING count(*)=${count}
    ), verified AS (SELECT body, decode(body,'base64') AS bytes FROM assembled)
    INSERT INTO cloud_exam_backups (id,school_id,user_id,filename,label,app_version,raw_size_bytes,compressed_bytes,sha256,stats_json,payload_b64)
    SELECT ${id}::uuid,${school}::uuid,${user}::uuid,${filename},${label},${version},${rawSize},
           octet_length(bytes),${hash},${JSON.stringify(stats)}::jsonb,body
    FROM verified WHERE encode(sha256(bytes),'hex')=${hash} AND octet_length(bytes) BETWEEN 1 AND 15728640
    ON CONFLICT(id) DO NOTHING
    RETURNING id,filename,label,app_version,raw_size_bytes,compressed_bytes,sha256,stats_json,created_at`;
  const receipt =
    inserted ||
    (
      await sql`SELECT id,filename,label,app_version,raw_size_bytes,compressed_bytes,sha256,stats_json,created_at
    FROM cloud_exam_backups WHERE id=${id}::uuid AND school_id=${school}::uuid AND sha256=${hash}`
    )[0];
  if (receipt)
    await sql`DELETE FROM cloud_backup_upload_parts WHERE school_id=${school}::uuid AND upload_id=${id}::uuid`;
  return receipt;
}

export async function readBackup(
  school: string,
  id: string,
  size: number,
  digest: string,
) {
  const sql = getSql();
  const chunks: Buffer[] = [];
  for (let i = 0; i < Math.ceil(size / 3) * 4; i += PART) {
    const [row] =
      await sql`SELECT substr(payload_b64,${i + 1},${PART}) as part FROM cloud_exam_backups WHERE school_id=${school}::uuid AND id=${id}::uuid`;
    if (!row?.part) throw new Error("Backup is no longer available.");
    chunks.push(Buffer.from(row.part, "base64"));
  }
  const data = Buffer.concat(chunks);
  if (
    data.length !== size ||
    createHash("sha256").update(data).digest("hex") !== digest
  )
    throw new Error("Backup integrity check failed.");
  return data;
}
