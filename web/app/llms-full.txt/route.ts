import { NextResponse } from "next/server";
import {
  getPublishedBlogPosts,
  getPublishedChangelogs,
  getPublishedFaqs,
  getPublishedGuides,
} from "@/lib/cms";
import { LATEST_WINDOWS_RELEASE } from "@/lib/releases";
import { DEFAULT_SEO_PLANS, PORTAL_URL, SITE_URL, SUPPORT_EMAIL } from "@/lib/seo";
import { COMPARISON_FAQS, COMPARISON_ROWS } from "@/lib/site-content";

export const dynamic = "force-dynamic";

export async function GET() {
  const [guides, posts, faqs, releases] = await Promise.all([
    getPublishedGuides(),
    getPublishedBlogPosts(),
    getPublishedFaqs(),
    getPublishedChangelogs(),
  ]);

  const out: string[] = [
    "# CogniTara Complete Technical & Product Knowledge Base (llms-full.txt)",
    "",
    `Canonical Website: ${SITE_URL}`,
    `Online Portal: ${PORTAL_URL}`,
    `Current Desktop Release: CogniTara Studio ${LATEST_WINDOWS_RELEASE.tag}`,
    `Support Contact: ${SUPPORT_EMAIL}`,
    "",
    "## 1. Executive Summary",
    "CogniTara is an offline-first and hybrid computer-based testing (CBT) examination platform built specifically for secondary schools, colleges, and training centers. A school installs CogniTara Studio on one Windows 10 or Windows 11 (64-bit) PC, clicks Start Server, and serves timed CBT examinations to up to 300 simultaneous student laptops, Chromebooks, tablets, or phones over the school's local Wi-Fi or Ethernet LAN with zero internet connection required during exams.",
    "",
    "Unlike cloud-only CBT websites that freeze when hundreds of students share one school router, CogniTara keeps 100% of exam traffic inside the local building. Every student answer click writes directly to an ACID-safe SQLite WAL database on the host PC in under 30ms. If a student's PC shuts down, loses battery, or freezes mid-exam, the student walks to any spare computer on the same Wi-Fi, signs in, and clicks Resume Exam on the exact question and remaining second.",
    "",
    "CogniTara also supports hybrid workflows via portal.cognitara.net: teachers can author exams, KaTeX + mhchem Math/Physics/Chemistry equations, reading passages, diagrams, and CSV question banks from home online, and the school ICT coordinator pulls everything directly into the local Windows PC via Studio Cloud Pull before exam morning.",
    "",
    "## 2. Flat School Pricing (Zero Per-Student Fees)",
    "One institutional licence covers unlimited students, unlimited teachers, unlimited question banks, unlimited regular exams, and Common Entrance admission exams.",
    "",
    "| Plan | Duration | Offline LAN Lease | NGN Price | USD Price |",
    "| --- | --- | --- | --- | --- |",
    ...DEFAULT_SEO_PLANS.map(
      (p) =>
        `| ${p.display_name} | ${p.duration_days ? `${p.duration_days} days` : "Lifetime (perpetual)"} | ${p.lease_days} days | ₦${Math.round(p.price_ngn_kobo / 100).toLocaleString("en-NG")} | $${(p.price_usd_cents / 100).toFixed(0)} |`
    ),
    "",
    "## 3. Comparison Matrix: CogniTara vs Cloud CBT vs Google Forms vs Moodle",
    "",
    "| Criterion | CogniTara Studio | Cloud-Only CBT | Google Forms | Moodle LMS |",
    "| --- | --- | --- | --- | --- |",
    ...COMPARISON_ROWS.map(
      (r) => `| ${r.criterion} | ${r.cognitara} | ${r.cloudCbt} | ${r.googleForms} | ${r.moodle} |`
    ),
    "",
    "## 4. Frequently Asked Questions (Direct Answers)",
    "",
  ];

  for (const group of [...faqs, ...COMPARISON_FAQS]) {
    out.push(`### ${group.category}`);
    out.push("");
    for (const item of group.items) {
      out.push(`**Q: ${item.q}**`);
      out.push(`A: ${item.a}`);
      out.push("");
    }
  }

  out.push("## 5. Step-by-Step How-To Guides");
  out.push("");
  for (const g of guides) {
    out.push(`### ${g.title} (${SITE_URL}/guides/${g.id})`);
    out.push(`Category: ${g.category} | Read time: ${g.readTime}`);
    out.push(g.summary);
    out.push("");
    g.steps.forEach((step, idx) => {
      out.push(`${idx + 1}. ${step}`);
    });
    if (g.tip) {
      out.push(`Lab Tip: ${g.tip}`);
    }
    out.push("");
  }

  out.push("## 6. Comparisons & Engineering Articles");
  out.push("");
  for (const post of posts) {
    out.push(`### ${post.title} (${SITE_URL}/blog/${post.slug})`);
    out.push(`Category: ${post.category} | Published: ${post.date} | Author: ${post.author}`);
    out.push(post.excerpt);
    out.push("");
    for (const sec of post.sections) {
      if (sec.heading) out.push(`#### ${sec.heading}`);
      for (const p of sec.paragraphs) {
        out.push(p);
        out.push("");
      }
    }
  }

  out.push("## 7. Recent Releases & Changelogs");
  out.push("");
  for (const rel of releases.slice(0, 8)) {
    out.push(`### ${rel.version} (${rel.date}): ${rel.title}`);
    out.push(rel.summary);
    if (rel.newItems?.length) {
      out.push("New:");
      rel.newItems.forEach((n) => out.push(`- ${n}`));
    }
    if (rel.improvedItems?.length) {
      out.push("Improved:");
      rel.improvedItems.forEach((n) => out.push(`- ${n}`));
    }
    if (rel.fixedItems?.length) {
      out.push("Fixed:");
      rel.fixedItems.forEach((n) => out.push(`- ${n}`));
    }
    out.push("");
  }

  return new NextResponse(out.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
