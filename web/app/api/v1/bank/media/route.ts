import { NextRequest, NextResponse } from "next/server";
import { getBankMediaBaseUrl } from "@/lib/standardized-bank-sync";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/bank/media?path=q/2026/11/<uuid>.jpg
 * Cleanly proxies diagram images for standardized exam questions with long-lived cache headers.
 */
export async function GET(req: NextRequest) {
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
    const contentType = upstream.headers.get("content-type") || "image/jpeg";
    const buf = Buffer.from(await upstream.arrayBuffer());
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, immutable",
      },
    });
  } catch {
    return NextResponse.json({ ok: false, error: "Image fetch failed" }, { status: 502 });
  }
}
