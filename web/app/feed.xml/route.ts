import { NextResponse } from "next/server";
import { getPublishedBlogPosts, getPublishedChangelogs } from "@/lib/cms";
import { BRAND_NAME, SITE_URL } from "@/lib/seo";

export const dynamic = "force-dynamic";

function xmlEscape(input: string): string {
  return String(input || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function rfc822(raw: string): string {
  const parsed = Date.parse(raw);
  const d = Number.isNaN(parsed) ? new Date("2026-11-28T00:00:00.000Z") : new Date(parsed);
  return d.toUTCString();
}

export async function GET() {
  const [posts, releases] = await Promise.all([
    getPublishedBlogPosts(),
    getPublishedChangelogs(),
  ]);

  const items: string[] = [];

  for (const post of posts) {
    const link = `${SITE_URL}/blog/${encodeURIComponent(post.slug)}`;
    items.push(
      [
        "    <item>",
        `      <title>${xmlEscape(post.title)}</title>`,
        `      <link>${xmlEscape(link)}</link>`,
        `      <guid isPermaLink="true">${xmlEscape(link)}</guid>`,
        `      <pubDate>${xmlEscape(rfc822(post.date))}</pubDate>`,
        `      <category>${xmlEscape(post.category)}</category>`,
        `      <description>${xmlEscape(post.excerpt)}</description>`,
        "    </item>",
      ].join("\n")
    );
  }

  for (const rel of releases.slice(0, 6)) {
    const link = `${SITE_URL}/changelogs#${encodeURIComponent(rel.version)}`;
    items.push(
      [
        "    <item>",
        `      <title>${xmlEscape(`CogniTara Studio ${rel.version}: ${rel.title}`)}</title>`,
        `      <link>${xmlEscape(link)}</link>`,
        `      <guid isPermaLink="true">${xmlEscape(link)}</guid>`,
        `      <pubDate>${xmlEscape(rfc822(rel.date))}</pubDate>`,
        "      <category>Releases</category>",
        `      <description>${xmlEscape(rel.summary)}</description>`,
        "    </item>",
      ].join("\n")
    );
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${xmlEscape(`${BRAND_NAME} Blog & Release Updates`)}</title>`,
    `    <link>${xmlEscape(SITE_URL)}</link>`,
    `    <atom:link href="${xmlEscape(`${SITE_URL}/feed.xml`)}" rel="self" type="application/rss+xml" />`,
    `    <description>${xmlEscape("Engineering notes, CBT exam software comparisons, offline LAN examination guides, and CogniTara Studio desktop releases.")}</description>`,
    "    <language>en-us</language>",
    `    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>`,
    ...items,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");

  return new NextResponse(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
