import { ImageResponse } from "next/og";
import { getPublishedBlogPostBySlug } from "@/lib/cms";

export const alt = "CogniTara Blog Article";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function BlogOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const post = await getPublishedBlogPostBySlug(slug);
  const title = post?.title || "Notes from the CogniTara Build";
  const category = post?.category || "Exam Engineering";
  const metaLine = post
    ? `${post.author} · ${post.date} · ${post.readTime}`
    : "CogniTara · Offline & Hybrid School Exam Software";

  const rawExcerpt = String(post?.excerpt || "").trim();
  const cleanExcerpt =
    rawExcerpt.length > 148
      ? `${rawExcerpt.slice(0, 148).replace(/\s+\S*$/, "").replace(/[.,;:\s]+$/, "")}...`
      : rawExcerpt;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#171614",
          color: "#F8F8F8",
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
                backgroundColor: "#F8F8F8",
                color: "#171614",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 22,
                fontWeight: 800,
              }}
            >
              C
            </div>
            <span style={{ fontSize: 24, fontWeight: 700 }}>CogniTara Blog</span>
          </div>

          <div
            style={{
              display: "flex",
              padding: "8px 18px",
              borderRadius: 999,
              backgroundColor: "rgba(255,255,255,0.1)",
              border: "1px solid rgba(255,255,255,0.18)",
              fontSize: 16,
              fontWeight: 600,
              color: "#F8F8F8",
            }}
          >
            {category}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 20, maxWidth: 1020 }}>
          <div
            style={{
              fontSize: 52,
              fontWeight: 700,
              lineHeight: 1.1,
              letterSpacing: "-0.03em",
              color: "#FFFFFF",
            }}
          >
            {title}
          </div>
          {cleanExcerpt ? (
            <div
              style={{
                fontSize: 23,
                lineHeight: 1.4,
                color: "#B8B5AE",
                maxWidth: 940,
              }}
            >
              {cleanExcerpt}
            </div>
          ) : null}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(255,255,255,0.14)",
            paddingTop: 22,
            fontSize: 18,
            color: "#D4D1CA",
          }}
        >
          <span>{metaLine}</span>
          <span>cognitara.net/blog</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
