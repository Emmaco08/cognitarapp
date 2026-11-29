import type { Metadata } from "next";
import Link from "next/link";
import LandingNav from "@/components/landing/LandingNav";
import LandingFooter from "@/components/landing/LandingFooter";
import LenisGsapScope from "@/components/landing/LenisGsapScope";
import { JsonLd } from "@/components/seo/JsonLd";
import { getCmsSupportPage } from "@/lib/cms";
import { breadcrumbJsonLd, buildMetadata, contactPageJsonLd } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildMetadata({
  title: "Support & School Exam Lab Onboarding",
  description:
    "Get direct help from the CogniTara engineering team for Windows lab setup, offline Wi-Fi configuration, licence activation, legacy database migration, and exam-day diagnostics.",
  path: "/support",
  keywords: ["CogniTara support", "school CBT technical support", "offline exam lab setup help"],
});

export default async function SupportPage() {
  const support = await getCmsSupportPage();

  return (
    <>
      <JsonLd
        data={[
          contactPageJsonLd(support.email, support.responseWindow),
          breadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "Support", path: "/support" },
          ]),
        ]}
      />

      <LenisGsapScope>
        <LandingNav activePath="/support" />

        <main id="main-content" className="rs-subpage rs-subpage--editorial">
          <header className="rs-sub-hero">
            <div className="rs-sub-pill rs-blur-in" style={{ ["--d" as string]: "0ms" }}>
              <span className="rs-sub-pill-ico" style={{ color: "#10B981" }} aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="currentColor">
                  <path
                    fillRule="evenodd"
                    clipRule="evenodd"
                    d="M5 4a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h2.25v2.7a.75.75 0 0 0 1.24.57L12.1 18H19a3 3 0 0 0 3-3V7a3 3 0 0 0-3-3H5Zm3.25 5.25a.75.75 0 0 1 .75-.75h6a.75.75 0 0 1 0 1.5H9a.75.75 0 0 1-.75-.75Zm0 3.5a.75.75 0 0 1 .75-.75h4a.75.75 0 0 1 0 1.5H9a.75.75 0 0 1-.75-.75Z"
                  />
                </svg>
              </span>
              <span>{support.badge}</span>
            </div>
            <h1 className="rs-page-title rs-blur-in" style={{ ["--d" as string]: "70ms" }}>
              {support.title}
            </h1>
            <p className="rs-page-lead rs-blur-in" style={{ ["--d" as string]: "130ms" }}>
              {support.lead}
            </p>
          </header>

          <nav aria-label="Support channels" className="rs-guide-list-hairline">
            <a
              href={`mailto:${support.email}?subject=CogniTara%20Support%20Request`}
              className="rs-guide-cat-row rs-blur-in"
              style={{ ["--d" as string]: "180ms" }}
            >
              <span className="rs-guide-cat-row-ico" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="20" height="16" x="2" y="4" rx="2.5" />
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                </svg>
              </span>
              <div className="rs-guide-cat-row-body">
                <div className="rs-guide-cat-row-top">
                  <span className="rs-guide-cat-row-name">{support.email}</span>
                  <span className="rs-guide-cat-row-cnt">Email →</span>
                </div>
                <p className="rs-guide-cat-row-desc">
                  Bug reports, billing receipts, licence key transfers, exam-day diagnostics, or anything else.
                </p>
              </div>
            </a>

            <Link
              href="/guides"
              className="rs-guide-cat-row rs-blur-in"
              style={{ ["--d" as string]: "220ms" }}
            >
              <span className="rs-guide-cat-row-ico" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z" />
                  <path d="M8 9h8" />
                  <path d="M8 13h5" />
                </svg>
              </span>
              <div className="rs-guide-cat-row-body">
                <div className="rs-guide-cat-row-top">
                  <span className="rs-guide-cat-row-name">How-to guides</span>
                  <span className="rs-guide-cat-row-cnt">Walkthroughs →</span>
                </div>
                <p className="rs-guide-cat-row-desc">
                  5-minute Windows install, 300-device Wi-Fi LAN setup, KaTeX formulas, and cross-device recovery.
                </p>
              </div>
            </Link>

            <Link
              href="/faq"
              className="rs-guide-cat-row rs-blur-in"
              style={{ ["--d" as string]: "260ms" }}
            >
              <span className="rs-guide-cat-row-ico" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9.5" />
                  <path d="M9.2 9.2a3 3 0 0 1 5.6 1.2c0 1.8-2.8 2.6-2.8 2.6" />
                  <circle cx="12" cy="17" r="0.7" fill="currentColor" />
                </svg>
              </span>
              <div className="rs-guide-cat-row-body">
                <div className="rs-guide-cat-row-top">
                  <span className="rs-guide-cat-row-name">Frequently asked questions</span>
                  <span className="rs-guide-cat-row-cnt">Read FAQ →</span>
                </div>
                <p className="rs-guide-cat-row-desc">
                  Plain answers on offline leases, NEPA power-cut pauses, backups, and flat school licensing.
                </p>
              </div>
            </Link>

            <Link
              href="/roadmap"
              className="rs-guide-cat-row rs-blur-in"
              style={{ ["--d" as string]: "300ms" }}
            >
              <span className="rs-guide-cat-row-ico" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="9" />
                  <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
                </svg>
              </span>
              <div className="rs-guide-cat-row-body">
                <div className="rs-guide-cat-row-top">
                  <span className="rs-guide-cat-row-name">Feedback &amp; Roadmap</span>
                  <span className="rs-guide-cat-row-cnt">What&rsquo;s next →</span>
                </div>
                <p className="rs-guide-cat-row-desc">
                  See what we&rsquo;re building next or request a workflow your examination hall needs.
                </p>
              </div>
            </Link>

            <Link
              href="/license"
              className="rs-guide-cat-row rs-blur-in"
              style={{ ["--d" as string]: "340ms" }}
            >
              <span className="rs-guide-cat-row-ico" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="8" cy="15" r="4.5" />
                  <path d="m11.5 11.5 8-8" />
                  <path d="m16.5 6.5 2.5 2.5" />
                  <path d="m18.5 4.5 2 2" />
                </svg>
              </span>
              <div className="rs-guide-cat-row-body">
                <div className="rs-guide-cat-row-top">
                  <span className="rs-guide-cat-row-name">Manage licence &amp; billing</span>
                  <span className="rs-guide-cat-row-cnt">Plans →</span>
                </div>
                <p className="rs-guide-cat-row-desc">
                  Purchase or renew via Paystack, apply a school redeem voucher, or download PDF receipts.
                </p>
              </div>
            </Link>
          </nav>

          <section className="rs-support-callout rs-blur-in" style={{ ["--d" as string]: "390ms" }}>
            <h2>When reporting a bug, include:</h2>
            <ul className="rs-cl-ul">
              {support.bugChecklist.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </section>

          <p className="rs-subpage-note rs-subpage-note--plain rs-blur-in" style={{ ["--d" as string]: "440ms" }}>
            {support.responseWindow} For step-by-step setup, see the{" "}
            <Link href="/guides">guides</Link>; for offline leases and backups, the{" "}
            <Link href="/faq">FAQ</Link>.
          </p>
        </main>

        <LandingFooter />
      </LenisGsapScope>
    </>
  );
}
