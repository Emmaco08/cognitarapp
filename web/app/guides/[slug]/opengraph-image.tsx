import { ImageResponse } from "next/og";
import { getPublishedGuideBySlug } from "@/lib/cms";

export const alt = "CogniTara How-To Guide";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function GuideOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const guide = await getPublishedGuideBySlug(slug);
  const title = guide?.title || "CogniTara School CBT Setup Guide";
  const category = guide?.category || "How-to Guide";
  const metaLine = guide
    ? `${guide.category} · ${guide.readTime} read · ${guide.steps.length} steps`
    : "CogniTara Studio · Offline School CBT Guides";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#F8F8F8",
          color: "#171614",
          padding: "64px 72px",
          fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 10,
                backgroundColor: "#171614",
                color: "#F8F8F8",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 22,
                fontWeight: 800,
              }}
            >
              C
            </div>
            <span style={{ fontSize: 24, fontWeight: 700 }}>CogniTara Guides</span>
          </div>

          <div
            style={{
              display: "flex",
              padding: "8px 18px",
              borderRadius: 999,
              backgroundColor: "#EFEFED",
              border: "1px solid rgba(23,22,20,0.12)",
              fontSize: 16,
              fontWeight: 600,
              color: "#171614",
            }}
          >
            {category}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 20, maxWidth: 1020 }}>
          <div
            style={{
              fontSize: 54,
              fontWeight: 700,
              lineHeight: 1.1,
              letterSpacing: "-0.03em",
              color: "#171614",
            }}
          >
            {title}
          </div>
          {guide?.summary ? (
            <div
              style={{
                fontSize: 24,
                lineHeight: 1.4,
                color: "#52504B",
                maxWidth: 940,
              }}
            >
              {guide.summary}
            </div>
          ) : null}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(23,22,20,0.12)",
            paddingTop: 22,
            fontSize: 18,
            color: "#3F3D39",
          }}
        >
          <span>{metaLine}</span>
          <span>cognitara.net/guides</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
