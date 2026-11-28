import type { Metadata } from "next";
import HomeClient from "@/components/landing/HomeClient";
import { JsonLd } from "@/components/seo/JsonLd";
import { getPublishedFaqs, getPublicReviewStats } from "@/lib/cms";
import {
  buildMetadata,
  DEFAULT_SEO_PLANS,
  faqPageJsonLd,
  softwareApplicationJsonLd,
} from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildMetadata({
  title: "CogniTara | Offline & Hybrid School CBT Exam Software from One Windows PC",
  description:
    "Install CogniTara Studio on one Windows PC to run offline LAN CBT exams for up to 300 student devices over school Wi-Fi. Instant WAEC/NECO grading, KaTeX STEM equations, cross-device crash recovery, and flat school pricing.",
  path: "/",
  keywords: [
    "offline CBT exam software",
    "school exam software",
    "computer based test software for schools",
    "exam software without internet",
    "LAN exam server for Windows",
    "WAEC NECO JAMB CBT software",
    "offline exam software Nigeria",
  ],
});

export default async function LandingPage() {
  const [faqs, reviewStats] = await Promise.all([
    getPublishedFaqs(),
    getPublicReviewStats(),
  ]);

  const topFaqSlice = faqs.slice(0, 2).map((group) => ({
    category: group.category,
    items: group.items.slice(0, 3),
  }));

  return (
    <>
      <JsonLd
        data={[
          softwareApplicationJsonLd(DEFAULT_SEO_PLANS, reviewStats),
          faqPageJsonLd(topFaqSlice),
        ]}
      />
      <HomeClient />
    </>
  );
}
