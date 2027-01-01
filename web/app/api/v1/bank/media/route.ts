import { NextRequest, NextResponse } from "next/server";
import { getBankMediaBaseUrl } from "@/lib/standardized-bank-sync";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const ALLOWED_IMAGE_MIME = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"]);
const MAX_MEDIA_BYTES = 10 * 1024 * 1024;

/**
 * GET /api/v1/bank/media?path=q/2026/11/<uuid>.jpg
 * Cleanly proxies diagram images for standardized exam questions with long-lived cache headers.
 */
export async function GET(req: NextRequest) {
  const rl = checkRateLimit(`bank-media:${getClientIp(req)}`, 240, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json({ ok: false, error: "Too many media requests" }, { status: 429 });
  }
  const { searchParams } = new URL(req.url);
  const raw = (searchParams.get("path") || "").trim().replace(/^\/+/, "").replace(/\\/g, "/");
  if (!raw || raw.includes("..") || raw.startsWith("http") || !/^[a-zA-Z0-9/_.-]+$/.test(raw)) {
    return NextResponse.json({ ok: false, error: "Invalid media path" }, { status: 400 });
  }
  try {
    const base = await getBankMediaBaseUrl();
    const upstream = await fetch(`${base}/${raw}`, {
      headers: { "User-Agent": "CogniTara-MediaProxy/2.22" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!upstream.ok) {
      return NextResponse.json({ ok: false, error: "Image unavailable" }, { status: upstream.status });
    }
    const rawMime = (upstream.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!ALLOWED_IMAGE_MIME.has(rawMime)) {
      return NextResponse.json({ ok: false, error: "Unsupported media type" }, { status: 415 });
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length > MAX_MEDIA_BYTES) {
      return NextResponse.json({ ok: false, error: "Image too large" }, { status: 413 });
    }
    const contentType = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=86400, immutable",
      },
    });
  } catch {
    return NextResponse.json({ ok: false, error: "Image fetch failed" }, { status: 502 });
  }
}
