// From web/ after installing @electric-sql/pglite in an isolated test environment.
// Exercise the desktop client and Next handlers with a disposable database.
const { PGlite } = require("@electric-sql/pglite");
const fs = require("fs"),
  ts = require("typescript"),
  assert = require("node:assert/strict");
const { randomBytes, randomUUID, createHash } = require("node:crypto");
const { gzipSync } = require("node:zlib");
const db = new PGlite();
const school = randomUUID(),
  other = randomUUID(),
  user = randomUUID();
let principal = school,
  interrupted = false,
  failAuth = false,
  lastSize = 0;
const sql = async (parts, ...params) =>
  (await db.query(parts.map((s, i) => (i ? "$" + i + s : s)).join(""), params))
    .rows;
const mocks = {
  "./db": { getSql: () => sql },
  "@/lib/db": { getSql: () => sql },
  "@/lib/auth": {
    extractBearerOrCookieToken: () => (failAuth ? null : "fixture"),
    resolveAuthenticatedAccount: async () => ({
      user: { id: user },
      school: { id: principal, status: "active", online_synced_at: new Date() },
    }),
    resolveSchoolAccountForRequest: async () => ({
      school: { id: principal },
      user: { id: user },
    }),
  },
  "@/lib/platform": {
    getPlatformSettings: async () => ({ backup_reminder_days: 7 }),
  },
  "@/lib/rate-limit": {
    getClientIp: () => "",
    checkRateLimit: () => ({ allowed: true }),
  },
  electron: { app: { getVersion: () => "test" } },
};
function load(path) {
  const js = ts.transpileModule(fs.readFileSync(path, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const ex = {};
  new Function("require", "exports", js)(
    (name) => mocks[name] || require(name),
    ex,
  );
  return ex;
}
const parts = (mocks["@/lib/backup-transfer"] = load("lib/backup-transfer.ts"));
const route = load("app/api/v1/backups/route.ts"),
  download = load("app/api/v1/backups/[backupId]/download/route.ts");
const { CloudAuthManager } = load("../desktop/src/main/cloud-auth.ts");
const client = Object.create(CloudAuthManager.prototype);
client.getAccessToken = () => "test";
client.cloudUrl = "https://fixture.invalid";
global.fetch = async (url, options) => {
  const req = new Request(url, options);
  req.nextUrl = new URL(url);
  const size = Buffer.byteLength(options.body || "");
  lastSize = Math.max(lastSize, size);
  if (size > 4500000) return new Response("Request too large", { status: 413 });
  if (url.endsWith("part=1") && options.method === "POST" && !interrupted) {
    interrupted = true;
    throw new Error("interrupted");
  }
  if (url.includes("/download?"))
    return download.GET(req, {
      params: Promise.resolve({
        backupId: req.nextUrl.pathname.split("/").at(-2),
      }),
    });
  return route[options.method](req);
};
async function run() {
  const schema = fs.readFileSync("db/schema.sql", "utf8");
  await db.exec(
    "CREATE TABLE schools(id uuid primary key,last_cloud_backup_at timestamptz,updated_at timestamptz); CREATE TABLE users_hq(id uuid primary key);" +
      schema.match(/CREATE TABLE IF NOT EXISTS cloud_exam_backups [^;]+;/)[0],
  );
  await sql`insert into schools(id) values (${school}),(${other})`;
  await sql`insert into users_hq values (${user})`;
  for (const bytes of [80000, 5300000]) {
    const data = gzipSync(randomBytes(bytes));
    const payload = {
      filename: "fixture.db.gz",
      raw_size_bytes: bytes,
      payload_b64: data.toString("base64"),
      sha256: createHash("sha256").update(data).digest("hex"),
    };
    const saved = await client.uploadCloudBackup(payload);
    assert.equal(saved.ok, true, saved.message);
    const id = saved.backup.id;
    assert.deepEqual(
      await parts.readBackup(school, id, data.length, payload.sha256),
      data,
    );
    const restored = await client.downloadCloudBackup(id);
    assert.equal(restored.ok, true, restored.message);
    assert.equal(restored.backup.payload_b64 === payload.payload_b64, true);
    principal = other;
    assert.equal((await client.downloadCloudBackup(id)).ok, false);
    principal = school;
    assert.equal(
      (await client.uploadCloudBackup({ ...payload, sha256: "0".repeat(64) }))
        .ok,
      false,
    );
  }
  assert(interrupted && lastSize < 4500000);
  assert.equal((await sql`select * from cloud_backup_upload_parts`).length, 0);
  const id = randomUUID();
  assert(await parts.stagePart(school, id, 0, "QUJD"));
  for (const [account, count] of [
    [other, 1],
    [school, 2],
    [school, 1],
  ]) {
    assert.equal(
      await parts.finishUpload(
        account,
        user,
        id,
        count,
        "0".repeat(64),
        "fake",
        "test",
        "1",
        1,
        {},
      ),
      undefined,
    );
  }
  assert.equal((await sql`select id from cloud_exam_backups`).length, 2);
  failAuth = true;
  assert.equal(
    (
      await route.POST(
        new (require("next/server").NextRequest)(
          "https://fixture.invalid/api/v1/backups",
        ),
      )
    ).status,
    401,
  );
  console.log(
    "Round trips, retry, ownership, incomplete parts, digest and auth passed. Max request bytes",
    lastSize,
  );
}
run()
  .catch((e) => {
    console.error(String(e).slice(0, 300));
    process.exitCode = 1;
  })
  .finally(() => db.close());
