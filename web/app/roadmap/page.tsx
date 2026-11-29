import type { Metadata } from "next";
import LandingNav from "@/components/landing/LandingNav";
import LandingFooter from "@/components/landing/LandingFooter";
import LenisGsapScope from "@/components/landing/LenisGsapScope";
import RoadmapClient from "@/components/subpages/RoadmapClient";
import { JsonLd } from "@/components/seo/JsonLd";
import { getCmsSupportPage, getPublishedRoadmap } from "@/lib/cms";
import { breadcrumbJsonLd, buildMetadata, collectionPageJsonLd } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildMetadata({
  title: "Product Roadmap: School CBT & Exam Reliability Milestones",
  description:
    "Explore what shipped, what is currently in development, and upcoming school examination capabilities for CogniTara Studio Desktop and Cloud.",
  path: "/roadmap",
  keywords: ["CogniTara roadmap", "school CBT software features", "exam software upcoming features"],
});

export default async function RoadmapPage() {
  const [items, support] = await Promise.all([getPublishedRoadmap(), getCmsSupportPage()]);

  return (
    <>
      <JsonLd
        data={[
          collectionPageJsonLd({
            name: "CogniTara Product Roadmap",
            description: "Shipped, in-progress, and planned milestones for CogniTara school examination software.",
            path: "/roadmap",
            items: items.map((it) => ({
              name: it.title,
              path: `/roadmap#${it.id}`,
              description: it.description,
            })),
          }),
          breadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "Roadmap", path: "/roadmap" },
          ]),
        ]}
      />

      <LenisGsapScope>
        <LandingNav activePath="/roadmap" />

        <main id="main-content" className="rs-subpage rs-subpage--editorial">
          <header className="rs-sub-hero rs-sub-hero--minimal">
            <h1 className="rs-page-title rs-blur-in" style={{ ["--d" as string]: "0ms" }}>
              What&rsquo;s next
            </h1>
            <p className="rs-page-lead rs-blur-in" style={{ ["--d" as string]: "70ms" }}>
              What we&rsquo;re building to make CogniTara more resilient, effortless, and useful in every exam hall.
            </p>
          </header>

          <RoadmapClient items={items} supportEmail={support.email} />
        </main>

        <LandingFooter />
      </LenisGsapScope>
    </>
  );
}
