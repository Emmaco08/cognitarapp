import type { Metadata } from "next";
import DownloadClient from "@/components/subpages/DownloadClient";
import { JsonLd } from "@/components/seo/JsonLd";
import { getPublicReviewStats } from "@/lib/cms";
import { LATEST_WINDOWS_RELEASE } from "@/lib/releases";
import {
  breadcrumbJsonLd,
  buildMetadata,
  DEFAULT_SEO_PLANS,
  softwareApplicationJsonLd,
} from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildMetadata({
  title: `Download CogniTara Studio ${LATEST_WINDOWS_RELEASE.tag} for Windows`,
  description:
    "Download CogniTara Studio for Windows 10 and 11 (64-bit). Turn one school lab PC into an offline LAN CBT exam server for up to 300 student devices with automatic firewall setup and smaller incremental updates for compatible installations.",
  path: "/download",
  keywords: [
    "download CogniTara Studio",
    "offline CBT exam software Windows download",
    "school exam server installer Windows 10 11",
    "LAN CBT software installer",
  ],
});

export default async function DownloadPage() {
  const reviewStats = await getPublicReviewStats();

  return (
    <>
      <JsonLd
        data={[
          softwareApplicationJsonLd(DEFAULT_SEO_PLANS, reviewStats),
          breadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "Download for Windows", path: "/download" },
          ]),
        ]}
      />
      <DownloadClient />
    </>
  );
}
