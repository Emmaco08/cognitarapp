import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { extractBearerOrCookieToken, resolveAuthenticatedAccount } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const ALLOWED_CATEGORIES = new Set([
  "general",
  "exam_room",
  "lan_network",
  "online_portal",
  "reports",
  "performance",
  "other",
]);

let feedbackTableEnsured = false;

export async function ensureAppFeedbackTable(sql: ReturnType<typeof getSql>) {
  if (feedbackTableEnsured) return;
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS app_feedback (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        school_id UUID REFERENCES schools(id) ON DELETE SET NULL,
        user_id UUID REFERENCES users_hq(id) ON DELETE SET NULL,
        school_name TEXT NOT NULL DEFAULT '',
        author_name TEXT NOT NULL DEFAULT '',
        author_email TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'general',
        message TEXT NOT NULL,
        app_version TEXT,
        status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'planned', 'done')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `;
    await sql`CREATE INDEX IF NOT EXISTS idx_app_feedback_created ON app_feedback(created_at DESC)`;
    feedbackTableEnsured = true;
  } catch (err) {
    console.warn("ensureAppFeedbackTable note:", err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = checkRateLimit(`app-feedback:${ip}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: "rate_limited", message: `Please wait ${rl.retryAfterSec}s before sending another note.` },
        { status: 429 }
      );
    }

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      return NextResponse.json({ ok: false, message: "Invalid JSON payload." }, { status: 400 });
    }

    const message = String(body.message || "").trim().slice(0, 1200);
    if (message.length < 5) {
      return NextResponse.json(
        { ok: false, message: "Please share a short note (at least 5 characters) about what we can improve." },
        { status: 400 }
      );
    }

    const rawCategory = String(body.category || "general").trim().toLowerCase();
    const category = ALLOWED_CATEGORIES.has(rawCategory) ? rawCategory : "general";
    const appVersion = body.app_version ? String(body.app_version).trim().slice(0, 32) : null;

    // Optional Cloud account resolution (works for both signed-in and offline-first schools)
    let schoolId: string | null = null;
    let userId: string | null = null;
    let schoolName = String(body.school_name || "").trim().slice(0, 120);
    let authorName = String(body.author_name || "").trim().slice(0, 80);
    let authorEmail = String(body.author_email || "").trim().slice(0, 120);

    const token = extractBearerOrCookieToken(req);
    if (token) {
      const account = await resolveAuthenticatedAccount(token).catch(() => null);
      if (account?.user) {
        userId = String(account.user.id);
        if (!authorName) authorName = String(account.user.full_name || "");
        if (!authorEmail) authorEmail = String(account.user.email || "");
      }
      if (account?.school) {
        schoolId = String(account.school.id);
        if (!schoolName) schoolName = String(account.school.school_name || "");
      }
    }

    if (!schoolName) schoolName = "CogniTara School";
    if (!authorName) authorName = "School Administrator";

    const sql = getSql();
    await ensureAppFeedbackTable(sql);

    const rows = await sql`
      INSERT INTO app_feedback (
        school_id, user_id, school_name, author_name, author_email,
        category, message, app_version, status
      )
      VALUES (
        ${schoolId}::uuid,
        ${userId}::uuid,
        ${schoolName},
        ${authorName},
        ${authorEmail},
        ${category},
        ${message},
        ${appVersion},
        'new'
      )
      RETURNING id, school_name, author_name, category, message, app_version, status, created_at
    `;

    return NextResponse.json(
      {
        ok: true,
        feedback: rows[0],
        message: "Thank you. Your improvement suggestion has been sent to the CogniTara team.",
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("App feedback POST error:", err);
    return NextResponse.json(
      { ok: false, error: "feedback_submit_failed", message: "Could not send feedback right now." },
      { status: 500 }
    );
  }
}
