import type { Metadata } from "next";
import LandingNav from "@/components/landing/LandingNav";
import LandingFooter from "@/components/landing/LandingFooter";
import LenisGsapScope from "@/components/landing/LenisGsapScope";
import FaqClient from "@/components/subpages/FaqClient";
import { JsonLd } from "@/components/seo/JsonLd";
import { getCmsSupportPage, getPublishedFaqs } from "@/lib/cms";
import { breadcrumbJsonLd, buildMetadata, faqPageJsonLd } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildMetadata({
  title: "FAQ: Offline CBT Exams, Crash Recovery, Anti-Cheat & School Pricing",
  description:
    "Direct answers on running offline LAN school exams without internet, cross-device crash recovery, NEPA power-cut pauses, WAEC/NECO Math & Chemistry equations, hybrid cloud sync, and flat school licensing.",
  path: "/faq",
  keywords: [
    "CBT exam software FAQ",
    "offline exam software questions",
    "what happens when PC dies during CBT exam",
    "school CBT software without per student fee",
  ],
});

export default async function FaqPage() {
  const [groups, support] = await Promise.all([getPublishedFaqs(), getCmsSupportPage()]);

  return (
    <>
      <JsonLd
        data={[
          faqPageJsonLd(groups),
          breadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "FAQ", path: "/faq" },
          ]),
        ]}
      />

      <LenisGsapScope>
        <LandingNav activePath="/faq" />

        <main id="main-content" className="rs-subpage rs-subpage--editorial">
          <header className="rs-sub-hero">
            <div className="rs-sub-pill rs-blur-in" style={{ ["--d" as string]: "0ms" }}>
              <span className="rs-sub-pill-ico" style={{ color: "#0EA5E9" }} aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="currentColor">
                  <path
                    fillRule="evenodd"
                    clipRule="evenodd"
                    d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2Zm-1.05 14.3a1.2 1.2 0 1 1 2.4 0 1.2 1.2 0 0 1-2.4 0Zm.1-2.55c0-1.65 1.25-2.25 1.95-2.85.5-.42.85-.86.85-1.45 0-.9-.72-1.52-1.78-1.52-1.02 0-1.7.57-1.92 1.4a.9.9 0 1 1-1.74-.46C8.82 7.25 10.22 6.2 12.1 6.2c2.12 0 3.65 1.32 3.65 3.18 0 1.27-.7 2.08-1.58 2.8-.68.56-1.22.92-1.22 1.62a.95.95 0 1 1-1.9-.05Z"
                  />
                </svg>
              </span>
              <span>FAQ</span>
            </div>
            <h1 className="rs-page-title rs-blur-in" style={{ ["--d" as string]: "70ms" }}>
              Questions, answered
            </h1>
            <p className="rs-page-lead rs-blur-in" style={{ ["--d" as string]: "130ms" }}>
              Plain answers about offline hosting, cross-device recovery, backups, privacy, and school licensing.
            </p>
          </header>

          <FaqClient groups={groups} supportEmail={support.email} />
        </main>

        <LandingFooter />
      </LenisGsapScope>
    </>
  );
}
