// Run from web/ against disposable Postgres. No external database or credentials.
// npm install --no-save --package-lock=false @electric-sql/pglite@0.6.4
// node scripts/test-portal-username.mjs
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
const sql = fs.readFileSync("lib/portal-username.ts", "utf8");
const trigger = sql.slice(sql.indexOf("DO $guard$"), sql.lastIndexOf("`"));
const sid = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  sid2 = sid.replaceAll("a", "b");
const cmd = async (q) => {
  await db.exec(q);
};
const invalid = async (q) => assert.rejects(cmd(q), /portal_username_conflict/);
await cmd(
  "create table users_hq(id uuid primary key,email text);create table schools(id uuid primary key,admin_username text,owner_user_id uuid)",
);
for (const t of ["teachers", "admins", "students"])
  await cmd(
    "create table portal_" +
      t +
      "(school_id uuid,local_id int, username text, is_superadmin boolean default false)",
  );
await cmd(trigger);
await cmd(trigger);
await cmd(
  `insert into users_hq values('${sid2}','admin@school.test'); insert into schools values('${sid}','Head','${sid2}'); insert into portal_admins values('${sid}',1,'HEAD',true);`,
);
await invalid(`insert into portal_students values('${sid}',1,'Head')`);
await invalid(
  `insert into portal_students values('${sid}',1,'Admin@school.test')`,
);
await cmd(`insert into portal_students values('${sid}',1,'StudeNt')`);
await invalid(`insert into portal_teachers values('${sid}',1,' Student ')`);
await invalid(`insert into portal_admins values('${sid}',2,'student')`);
await cmd(`insert into portal_teachers values('${sid2}',1,'student')`);
await cmd(`insert into portal_teachers values('${sid}',1,'Teacher')`);
await invalid(`update portal_students set username='Teacher'`);
await invalid(`update schools set admin_username='Student'`);
await cmd(`update portal_students set username='Student'`);
const check = sql
  .slice(sql.indexOf("WITH school_names"), sql.indexOf("LIMIT 1`"))
  .replaceAll("${school}", "$1")
  .replaceAll("${role}", "$2")
  .replaceAll("${exclude}", "$3")
  .replaceAll("${username}", "$4");
for (let [name, role, id, expected] of [
  ["head", "admin", 1, 0],
  ["head", "teacher", 1, 1],
  ["student", "teacher", 1, 1],
  ["student", "student", 1, 0],
  ["Teacher", "admin", 1, 1],
  ["New", "student", 1, 0],
  ["ADMIN@school.test", "student", 1, 1],
]) {
  const result = await db.query(check, [sid, role, id, name]);
  assert.equal(result.rows.length, expected);
}
console.log(
  "Registration, role boundaries, account changes and admin mirrors passed",
);
await db.close();
