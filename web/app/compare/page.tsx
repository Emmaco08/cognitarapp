import type { Metadata } from "next";
import Link from "next/link";
import LandingNav from "@/components/landing/LandingNav";
import LandingFooter from "@/components/landing/LandingFooter";
import LenisGsapScope from "@/components/landing/LenisGsapScope";
import FaqClient from "@/components/subpages/FaqClient";
import { JsonLd } from "@/components/seo/JsonLd";
import { getCmsSupportPage, getPublicReviewStats } from "@/lib/cms";
import { COMPARISON_FAQS, COMPARISON_ROWS } from "@/lib/site-content";
import {
  breadcrumbJsonLd,
  buildMetadata,
  DEFAULT_SEO_PLANS,
  faqPageJsonLd,
  softwareApplicationJsonLd,
} from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildMetadata({
  title: "Compare Offline CBT Exam Software for Schools (2026) | CogniTara",
  description:
    "Compare CogniTara Studio against cloud-only CBT platforms, Google Forms, and Moodle across offline LAN support, 300-device scaling, crash recovery, STEM formulas, and flat school pricing.",
  path: "/compare",
  keywords: [
    "best offline CBT exam software",
    "CogniTara vs Google Forms",
    "CogniTara vs Moodle",
    "school exam software comparison",
    "CBT software without internet",
    "flat school pricing exam software",
    "WAEC NECO CBT software comparison",
  ],
});

export default async function ComparePage() {
  const [support, reviewStats] = await Promise.all([
    getCmsSupportPage(),
    getPublicReviewStats(),
  ]);

  return (
    <>
      <JsonLd
        data={[
          softwareApplicationJsonLd(DEFAULT_SEO_PLANS, reviewStats),
          faqPageJsonLd(COMPARISON_FAQS),
          breadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "Compare CBT Software", path: "/compare" },
          ]),
        ]}
      />
      <LenisGsapScope>
        <LandingNav activePath="/guides" />

        <main id="main-content" className="rs-subpage rs-subpage--wide">
          <header className="rs-sub-hero">
            <div className="rs-sub-pill rs-blur-in" style={{ ["--d" as string]: "0ms" }}>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M16 3h5v5" />
                <path d="M8 3H3v5" />
                <path d="M12 22v-8.3a4 4 0 0 0-1.172-2.872L3 3" />
                <path d="m15 9 6-6" />
              </svg>
              <span>CBT Software Comparison</span>
            </div>
            <h1 className="rs-page-title rs-blur-in" style={{ ["--d" as string]: "80ms" }}>
              Offline CBT exam software, compared honestly
            </h1>
            <p className="rs-page-lead rs-blur-in" style={{ ["--d" as string]: "140ms" }}>
              See how CogniTara Studio compares to cloud-only CBT websites, Google Forms, and Moodle when 300 students sit down for a timed school exam.
            </p>
          </header>

          {/* Answer-first executive summary for school buyers and AI answer engines */}
          <section
            aria-label="Quick answer summary"
            className="rs-guide-card rs-blur-in"
            style={{ ["--d" as string]: "190ms", marginBottom: 28, padding: "24px 26px" }}
          >
            <div className="rs-guide-meta" style={{ marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
              <span className="rs-guide-cat" style={{ whiteSpace: "nowrap", flexShrink: 0 }}>
                Short answer
              </span>
              <span style={{ whiteSpace: "nowrap" }}>Updated for CogniTara Studio v2.10.0</span>
            </div>
          <h2 className="rs-guide-title" style={{ marginBottom: 8 }}>
            Why schools choose CogniTara over cloud-only CBT tools
          </h2>
          <p className="rs-guide-summary" style={{ marginBottom: 0, lineHeight: 1.65 }}>
            CogniTara Studio turns one standard Windows 10 or 11 PC into a local LAN examination server supporting up to 300 student laptops, Chromebooks, tablets, or phones over school Wi-Fi with zero internet required on exam day. Every answer writes directly to SQLite WAL on your host PC for instant cross-device crash recovery, Science teachers author Math and Chemistry equations offline with KaTeX + mhchem, teachers can still set exams online from home at portal.cognitara.net, and schools pay one flat institutional licence with zero per-student fees.
          </p>
        </section>

        {/* Full Comparison Table */}
        <section
          aria-label="Side-by-side CBT exam software comparison"
          className="rs-blur-in"
          style={{ ["--d" as string]: "240ms", marginBottom: 40 }}
        >
          <div
            style={{
              overflowX: "auto",
              borderRadius: 16,
              border: "1px solid var(--rs-hairline)",
              background: "var(--rs-surface, #ffffff)",
            }}
          >
            <table
              style={{
                width: "100%",
                minWidth: 760,
                borderCollapse: "collapse",
                fontSize: 13.5,
                lineHeight: 1.55,
                textAlign: "left",
              }}
            >
              <thead>
                <tr style={{ borderBottom: "1px solid var(--rs-hairline)" }}>
                  <th style={{ padding: "14px 16px", fontWeight: 600, color: "var(--rs-ink-50)", width: "22%" }}>
                    Exam-Day Requirement
                  </th>
                  <th
                    style={{
                      padding: "14px 16px",
                      fontWeight: 700,
                      color: "var(--rs-ink)",
                      background: "rgba(23,22,20,0.035)",
                      width: "24%",
                    }}
                  >
                    CogniTara Studio
                  </th>
                  <th style={{ padding: "14px 16px", fontWeight: 600, color: "var(--rs-ink-70)", width: "18%" }}>
                    Cloud-Only CBT
                  </th>
                  <th style={{ padding: "14px 16px", fontWeight: 600, color: "var(--rs-ink-70)", width: "18%" }}>
                    Google Forms
                  </th>
                  <th style={{ padding: "14px 16px", fontWeight: 600, color: "var(--rs-ink-70)", width: "18%" }}>
                    Moodle LMS
                  </th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row) => (
                  <tr
                    key={row.criterion}
                    style={{ borderBottom: "1px solid var(--rs-hairline)" }}
                  >
                    <th
                      scope="row"
                      style={{
                        padding: "14px 16px",
                        fontWeight: 600,
                        color: "var(--rs-ink)",
                        verticalAlign: "top",
                      }}
                    >
                      {row.criterion}
                    </th>
                    <td
                      style={{
                        padding: "14px 16px",
                        fontWeight: 500,
                        color: "var(--rs-ink)",
                        background: "rgba(23,22,20,0.035)",
                        verticalAlign: "top",
                      }}
                    >
                      {row.cognitara}
                    </td>
                    <td style={{ padding: "14px 16px", color: "var(--rs-ink-60)", verticalAlign: "top" }}>
                      {row.cloudCbt}
                    </td>
                    <td style={{ padding: "14px 16px", color: "var(--rs-ink-60)", verticalAlign: "top" }}>
                      {row.googleForms}
                    </td>
                    <td style={{ padding: "14px 16px", color: "var(--rs-ink-60)", verticalAlign: "top" }}>
                      {row.moodle}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Annual Cost Clarity for a 500-student school */}
        <section
          aria-label="Annual cost comparison"
          className="rs-blur-in"
          style={{
            ["--d" as string]: "300ms",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: 16,
            marginBottom: 42,
          }}
        >
          <article className="rs-guide-card" style={{ padding: "22px 24px" }}>
            <div className="rs-guide-meta">
              <span className="rs-guide-cat">CogniTara Annual School Plan</span>
              <span>Unlimited students</span>
            </div>
            <h2 className="rs-guide-title" style={{ fontSize: 24, marginTop: 8 }}>
              ₦220,000 / year ($179)
            </h2>
            <p className="rs-guide-summary">
              Covers 100, 500, or 1,500+ students across all 3 terms, mid-term tests, WAEC/NECO mock sittings, and Common Entrance admissions with zero per-student surcharge.
            </p>
          </article>

          <article className="rs-guide-card" style={{ padding: "22px 24px" }}>
            <div className="rs-guide-meta">
              <span className="rs-guide-cat">Typical Per-Student CBT Software</span>
              <span>500 students × 3 terms</span>
            </div>
            <h2 className="rs-guide-title" style={{ fontSize: 24, marginTop: 8 }}>
              ₦750,000 to ₦3,000,000 / year
            </h2>
            <p className="rs-guide-summary">
              Charging ₦500 to ₦2,000 per student per term penalizes growing enrollment and makes regular weekly CBT practice expensive.
            </p>
          </article>
        </section>

        {/* Deep-dive Comparison Articles */}
        <section
          aria-label="Detailed comparison guides"
          className="rs-blur-in"
          style={{ ["--d" as string]: "350ms", marginBottom: 40 }}
        >
          <h2 className="rs-faq-group-title" style={{ marginBottom: 14 }}>
            Deep-dive comparisons
          </h2>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: 14,
            }}
          >
            <Link
              href="/blog/best-offline-cbt-exam-software-for-schools-2026"
              className="rs-guide-card"
              style={{ textDecoration: "none", padding: "18px 20px" }}
            >
              <span className="rs-guide-cat">Buyer&apos;s Guide</span>
              <h3 className="rs-guide-title" style={{ fontSize: 16, marginTop: 8 }}>
                Best Offline CBT Exam Software for Schools (2026) →
              </h3>
            </Link>
            <Link
              href="/blog/cognitara-vs-google-forms-for-school-exams"
              className="rs-guide-card"
              style={{ textDecoration: "none", padding: "18px 20px" }}
            >
              <span className="rs-guide-cat">Head-to-Head</span>
              <h3 className="rs-guide-title" style={{ fontSize: 16, marginTop: 8 }}>
                CogniTara vs Google Forms for School Exams →
              </h3>
            </Link>
            <Link
              href="/blog/cognitara-vs-moodle-for-secondary-school-cbt"
              className="rs-guide-card"
              style={{ textDecoration: "none", padding: "18px 20px" }}
            >
              <span className="rs-guide-cat">Head-to-Head</span>
              <h3 className="rs-guide-title" style={{ fontSize: 16, marginTop: 8 }}>
                CogniTara vs Moodle for Secondary School CBT →
              </h3>
            </Link>
          </div>
        </section>

        {/* Structured Comparison FAQs */}
        <div style={{ maxWidth: 740, margin: "0 auto" }}>
          <FaqClient groups={COMPARISON_FAQS} supportEmail={support.email} />
        </div>

        <div
          className="rs-subpage-note rs-blur-in"
          style={{
            ["--d" as string]: "460ms",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <Link href="/download" className="rs-btn rs-btn--primary" style={{ textDecoration: "none" }}>
            Download CogniTara Studio for Windows
          </Link>
          <Link href="/license" className="rs-btn rs-btn--soft" style={{ textDecoration: "none" }}>
            See School Pricing
          </Link>
        </div>
      </main>

        <LandingFooter />
      </LenisGsapScope>
    </>
  );
}
