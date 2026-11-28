import type { Metadata } from "next";
import LicenseClient from "@/components/subpages/LicenseClient";
import { JsonLd } from "@/components/seo/JsonLd";
import { getPublicReviewStats } from "@/lib/cms";
import { COMPARISON_FAQS } from "@/lib/site-content";
import {
  breadcrumbJsonLd,
  buildMetadata,
  DEFAULT_SEO_PLANS,
  faqPageJsonLd,
  offerCatalogJsonLd,
  softwareApplicationJsonLd,
} from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildMetadata({
  title: "School CBT Pricing & Offline Licensing (Zero Per-Student Fees)",
  description:
    "Flat institutional licensing for CogniTara Studio offline and hybrid school exam software: Monthly (₦25,000 / $19), Termly (₦75,000 / $59), Annual (₦220,000 / $179), and Lifetime. Unlimited students and teachers.",
  path: "/license",
  keywords: [
    "CBT exam software pricing",
    "school exam software flat pricing",
    "CogniTara license cost",
    "offline CBT software Nigeria price",
    "Paystack school software license",
  ],
});

export default async function LicensePage() {
  const reviewStats = await getPublicReviewStats();

  return (
    <>
      <JsonLd
        data={[
          softwareApplicationJsonLd(DEFAULT_SEO_PLANS, reviewStats),
          offerCatalogJsonLd(DEFAULT_SEO_PLANS),
          faqPageJsonLd(COMPARISON_FAQS),
          breadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "Pricing & Licensing", path: "/license" },
          ]),
        ]}
      />
      <LicenseClient />
    </>
  );
}
