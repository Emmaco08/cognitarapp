import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  BRAND_NAME,
  CORE_KEYWORDS,
  organizationJsonLd,
  SITE_URL,
  websiteJsonLd,
} from "@/lib/seo";
import "./globals.css";
import "./landing.css";

const googleVerification = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined;
const bingVerification = process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION || undefined;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "CogniTara | Offline & Hybrid School CBT Exam Software from One Windows PC",
    template: `%s | ${BRAND_NAME}`,
  },
  description:
    "Install CogniTara Studio on one Windows PC to run offline LAN CBT school exams for up to 300 student devices with zero exam-day internet, cross-device crash recovery, KaTeX math formulas, and flat school licensing.",
  applicationName: BRAND_NAME,
  authors: [{ name: "CogniTara Engineering", url: `${SITE_URL}/about` }],
  creator: BRAND_NAME,
  publisher: BRAND_NAME,
  category: "education",
  keywords: CORE_KEYWORDS,
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/brand/cognitara-mark-black.svg", type: "image/svg+xml" },
    ],
    shortcut: "/favicon.ico",
  },
  alternates: {
    canonical: SITE_URL,
    types: {
      "application/rss+xml": `${SITE_URL}/feed.xml`,
    },
  },
  openGraph: {
    title: "CogniTara | Offline & Hybrid School CBT Exam Software from One Windows PC",
    description:
      "Serve timed CBT exams to up to 300 student devices over school Wi-Fi with zero internet required, cross-device recovery, offline KaTeX STEM formulas, and zero per-student fees.",
    url: SITE_URL,
    siteName: BRAND_NAME,
    locale: "en_US",
    type: "website",
    images: [
      {
        url: `${SITE_URL}/opengraph-image`,
        width: 1200,
        height: 630,
        alt: "CogniTara Offline School CBT Exam Software",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "CogniTara | Offline School CBT Exam Software from One Windows PC",
    description:
      "Run timed offline LAN exams for up to 300 student devices from one Windows PC. Zero per-student fees, instant grading, and hybrid cloud sync.",
    images: [`${SITE_URL}/twitter-image`],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  ...(googleVerification || bingVerification
    ? {
        verification: {
          ...(googleVerification ? { google: googleVerification } : {}),
          ...(bingVerification ? { other: { "msvalidate.01": bingVerification } } : {}),
        },
      }
    : {}),
};

const THEME_INIT_SCRIPT = `(function(){try{var p=new URLSearchParams(location.search).get('theme');var t=(p==='light'||p==='dark')?p:(localStorage.getItem('ct-cloud-theme')||'light');document.documentElement.setAttribute('data-theme',t);}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <link rel="alternate" type="text/plain" title="LLMs Context" href="/llms.txt" />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <JsonLd data={[organizationJsonLd(), websiteJsonLd()]} />
      </head>
      <body>
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
