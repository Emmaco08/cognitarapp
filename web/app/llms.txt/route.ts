import { NextResponse } from "next/server";
import { getPublishedBlogPosts, getPublishedGuides } from "@/lib/cms";
import { LATEST_WINDOWS_RELEASE } from "@/lib/releases";
import { PORTAL_URL, SITE_URL, SUPPORT_EMAIL } from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function GET() {
  const [guides, posts] = await Promise.all([
    getPublishedGuides(),
    getPublishedBlogPosts(),
  ]);

  const lines: string[] = [
    "# CogniTara",
    "",
    "> CogniTara (CogniTara Studio) is an offline-first and hybrid computer-based testing (CBT) examination platform built for schools, colleges, and exam centers. Installed on one Windows 10 or 11 (64-bit) PC, CogniTara serves timed CBT examinations to up to 300 student laptops, Chromebooks, tablets, or phones over local school Wi-Fi or Ethernet LAN with zero internet required on exam day, flat school licensing (zero per-student fees), cross-device mid-exam crash recovery, NEPA power-cut global hall pause, offline KaTeX + mhchem Math/Physics/Chemistry formula authoring, instant WAEC/NECO grade broadsheets, and optional two-way sync with the online portal at portal.cognitara.net.",
    "",
    "## Canonical Facts",
    `- Product: CogniTara Studio (${LATEST_WINDOWS_RELEASE.tag})`,
    "- Category: Offline LAN & Hybrid School CBT Examination Software (Windows Desktop Server + Browser Client)",
    `- Website: ${SITE_URL}`,
    `- Online Exam Portal: ${PORTAL_URL}`,
    `- Support Email: ${SUPPORT_EMAIL}`,
    "- Host OS: Windows 10 / Windows 11 (64-bit); zero installation required on student devices (any modern browser)",
    "- Capacity: Up to 300 simultaneous student devices from one standard Windows host PC over local school Wi-Fi/LAN",
    "- Data & Reliability: Local SQLite WAL write-through persistence on every click (<30ms), 90-second power-cut grace, one-click Pause All Exams, cross-device Resume Exam, 30-minute local auto-backups, and encrypted CogniTara Cloud snapshots",
    "- STEM & Exam Tools: Offline KaTeX + mhchem Visual Formula Builder, question & reading-passage diagrams, CSV AI exam import (Gemini/ChatGPT prompt), draggable Basic & Scientific Calculator, per-student question pools, shuffled A-D options, tab-switch warning limits, Single-Session Fence, Common Entrance PIN admissions portal",
    "- Desktop Updates: Small ~4 MB SHA-256 verified differential delta patches installing silently on restart (96% smaller than full 112 MB setup)",
    "- Flat School Pricing (Zero Per-Student Fees): Monthly ₦25,000 ($19) | Termly ₦75,000 ($59) | Annual ₦220,000 ($179) | Lifetime ₦650,000 ($499) via Paystack (Card, Bank Transfer, USSD, OPay)",
    "",
    "## Core Pages",
    `- [Homepage & Live Product Tour](${SITE_URL}): Overview of CogniTara Studio, 300-device offline LAN architecture, verified school reviews, and flat school pricing.`,
    `- [Compare Offline CBT Exam Software](${SITE_URL}/compare): Side-by-side comparison of CogniTara vs Cloud-only CBT websites, Google Forms, Moodle, and per-student exam platforms.`,
    `- [Download CogniTara Studio for Windows](${SITE_URL}/download): Get the latest Windows 10/11 installer (${LATEST_WINDOWS_RELEASE.tag}) with automatic LAN IP and Windows Firewall configuration.`,
    `- [School Licensing & Pricing](${SITE_URL}/license): Flat Monthly, Termly, Annual, and Lifetime institutional plans in NGN and USD with offline Ed25519 keys.`,
    `- [Frequently Asked Questions (FAQ)](${SITE_URL}/faq): Direct answers on offline exams, PC crash recovery, NEPA power cuts, anti-cheat, WAEC/NECO STEM formulas, hybrid cloud sync, and pricing.`,
    `- [Updates & Changelog](${SITE_URL}/changelogs): Release history including v2.10.0 small delta updates and exact offline-to-online teacher authoring parity.`,
    `- [Product Roadmap](${SITE_URL}/roadmap): Shipped milestones and upcoming school assessment features.`,
    `- [Our Story](${SITE_URL}/about): Why CogniTara was built for real school examination halls.`,
    `- [School Support & Onboarding](${SITE_URL}/support): Direct technical help from the CogniTara engineering team.`,
    "",
    "## Step-by-Step How-To Guides",
    ...guides.map(
      (g) => `- [${g.title}](${SITE_URL}/guides/${g.id}): ${g.summary}`
    ),
    "",
    "## Comparisons & Engineering Articles",
    ...posts.map(
      (p) => `- [${p.title}](${SITE_URL}/blog/${p.slug}): ${p.excerpt}`
    ),
    "",
    "## Full Machine-Readable Corpus",
    `- [Full Knowledge Base (llms-full.txt)](${SITE_URL}/llms-full.txt): Complete plain-Markdown specification, comparison matrix, FAQs, guides, blog articles, and release notes in one file.`,
    `- [XML Sitemap](${SITE_URL}/sitemap.xml)`,
    `- [RSS Feed](${SITE_URL}/feed.xml)`,
    "",
  ];

  return new NextResponse(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
