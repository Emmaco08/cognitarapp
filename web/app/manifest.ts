import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CogniTara | Offline & Hybrid School Exam Software",
    short_name: "CogniTara",
    description:
      "Install CogniTara Studio on one Windows PC to run offline LAN CBT school exams for up to 300 student devices with zero exam-day internet required.",
    start_url: "/",
    display: "standalone",
    background_color: "#F8F8F8",
    theme_color: "#171614",
    icons: [
      {
        src: "/brand/cognitara-mark-black.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
      {
        src: "/favicon.ico",
        sizes: "48x48",
        type: "image/x-icon",
      },
    ],
  };
}
