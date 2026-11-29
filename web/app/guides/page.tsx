import type { Metadata } from "next";
import LandingNav from "@/components/landing/LandingNav";
import LandingFooter from "@/components/landing/LandingFooter";
import LenisGsapScope from "@/components/landing/LenisGsapScope";
import GuidesClient from "@/components/subpages/GuidesClient";
import { JsonLd } from "@/components/seo/JsonLd";
import { getCmsSupportPage, getPublishedGuides } from "@/lib/cms";
import { breadcrumbJsonLd, buildMetadata, collectionPageJsonLd } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildMetadata({
  title: "How-to Guides for Offline School CBT Exams",
  description:
    "Step-by-step guides for installing CogniTara Studio on Windows, connecting 300 devices over school Wi-Fi without internet, cross-device crash recovery, KaTeX STEM formulas, and offline licensing.",
  path: "/guides",
  keywords: [
    "offline CBT setup guide",
    "how to run school CBT exam without internet",
    "connect 300 student devices local Wi-Fi exam",
    "KaTeX exam formula guide",
  ],
});

export default async function GuidesPage() {
  const [guides, support] = await Promise.all([getPublishedGuides(), getCmsSupportPage()]);

  return (
    <>
      <JsonLd
        data={[
          collectionPageJsonLd({
            name: "CogniTara How-To Guides",
            description:
              "Step-by-step documentation for setting up and running offline and hybrid school CBT exams with CogniTara Studio.",
            path: "/guides",
            items: guides.map((g) => ({
              name: g.title,
              path: `/guides/${g.id}`,
              description: g.summary,
            })),
          }),
          breadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "How-to Guides", path: "/guides" },
          ]),
        ]}
      />

      <LenisGsapScope>
        <LandingNav activePath="/guides" />

        <main id="main-content" className="rs-subpage rs-subpage--editorial">
          <header className="rs-sub-hero">
            <div className="rs-sub-pill rs-blur-in" style={{ ["--d" as string]: "0ms" }}>
              <span className="rs-sub-pill-ico" style={{ color: "#EA7E15" }} aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="currentColor">
                  <path d="M3 5.5A2.5 2.5 0 0 1 5.5 3H11v17.5a2 2 0 0 0-2-2H4.5A1.5 1.5 0 0 1 3 17V5.5Z" />
                  <path d="M21 5.5A2.5 2.5 0 0 0 18.5 3H13v17.5a2 2 0 0 1 2-2h4.5A1.5 1.5 0 0 0 21 17V5.5Z" />
                </svg>
              </span>
              <span>How-to guides</span>
            </div>
            <h1 className="rs-page-title rs-blur-in" style={{ ["--d" as string]: "70ms" }}>
              How can we help?
            </h1>
            <p className="rs-page-lead rs-blur-in" style={{ ["--d" as string]: "130ms" }}>
              Guides for every part of CogniTara, on Windows Studio, school LAN, and Online Portal.
            </p>
          </header>

          <GuidesClient guides={guides} supportEmail={support.email} />
        </main>

        <LandingFooter />
      </LenisGsapScope>
    </>
  );
}
