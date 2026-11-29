import type { Metadata } from "next";
import { notFound } from "next/navigation";
import LandingNav from "@/components/landing/LandingNav";
import LandingFooter from "@/components/landing/LandingFooter";
import LenisGsapScope from "@/components/landing/LenisGsapScope";
import GuideReaderClient from "@/components/subpages/GuideReaderClient";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  getPublishedGuideBySlug,
  getPublishedGuides,
} from "@/lib/cms";
import {
  breadcrumbJsonLd,
  buildMetadata,
  howToJsonLd,
} from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const guide = await getPublishedGuideBySlug(slug);
  if (!guide) {
    return buildMetadata({
      title: "How-to Guides",
      description: "Step-by-step CogniTara Studio offline school CBT setup and exam-day guides.",
      path: "/guides",
    });
  }
  return buildMetadata({
    title: `${guide.title} | CogniTara Guides`,
    description: guide.summary,
    path: `/guides/${guide.id}`,
    ogImagePath: `/guides/${guide.id}/opengraph-image`,
    keywords: [
      guide.title,
      guide.category,
      "CogniTara guide",
      "offline CBT setup",
      "school exam software tutorial",
    ],
  });
}

export default async function GuideDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [guide, allGuides] = await Promise.all([
    getPublishedGuideBySlug(slug),
    getPublishedGuides(),
  ]);
  if (!guide) notFound();

  const currentIdx = allGuides.findIndex((g) => g.id === guide.id);
  const prevGuide = currentIdx > 0 ? allGuides[currentIdx - 1] : null;
  const nextGuide =
    currentIdx >= 0 && currentIdx < allGuides.length - 1
      ? allGuides[currentIdx + 1]
      : null;

  return (
    <>
      <JsonLd
        data={[
          howToJsonLd(guide),
          breadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "Guides", path: "/guides" },
            { name: guide.title, path: `/guides/${guide.id}` },
          ]),
        ]}
      />

      <LenisGsapScope>
        <LandingNav activePath="/guides" />

        <main id="main-content" className="rs-doc-page">
          <GuideReaderClient
            guide={guide}
            allGuides={allGuides}
            prevGuide={prevGuide}
            nextGuide={nextGuide}
          />
        </main>

        <LandingFooter />
      </LenisGsapScope>
    </>
  );
}
