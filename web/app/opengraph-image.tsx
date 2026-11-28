import { ImageResponse } from "next/og";
import { LATEST_WINDOWS_RELEASE } from "@/lib/releases";

export const alt = "CogniTara | Offline & Hybrid School Exam Software from One Windows PC";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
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
          border: "1px solid rgba(23,22,20,0.08)",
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
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                backgroundColor: "#171614",
                color: "#F8F8F8",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 24,
                fontWeight: 800,
              }}
            >
              C
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 26, fontWeight: 700, letterSpacing: "-0.02em" }}>
                CogniTara
              </span>
              <span style={{ fontSize: 15, color: "#6B6964" }}>cognitara.net</span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "8px 18px",
              borderRadius: 999,
              backgroundColor: "#EFEFED",
              border: "1px solid rgba(23,22,20,0.12)",
              fontSize: 16,
              fontWeight: 600,
              color: "#171614",
            }}
          >
            {`Studio ${LATEST_WINDOWS_RELEASE.tag} · Windows 10 & 11`}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 22, maxWidth: 980 }}>
          <div
            style={{
              fontSize: 64,
              fontWeight: 700,
              lineHeight: 1.06,
              letterSpacing: "-0.035em",
              color: "#171614",
            }}
          >
            Offline School CBT Exam Software from One Windows PC.
          </div>
          <div
            style={{
              fontSize: 26,
              lineHeight: 1.4,
              color: "#52504B",
              maxWidth: 920,
            }}
          >
            Serve up to 300 student devices over local school Wi-Fi with zero exam-day internet, cross-device crash recovery, offline KaTeX STEM formulas, and flat school pricing.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(23,22,20,0.12)",
            paddingTop: 24,
            fontSize: 18,
            color: "#3F3D39",
            fontWeight: 500,
          }}
        >
          <span>Up to 300 Student Devices</span>
          <span>·</span>
          <span>Zero Per-Student Fees</span>
          <span>·</span>
          <span>Cross-Device Resume</span>
          <span>·</span>
          <span>Hybrid Online Portal</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
