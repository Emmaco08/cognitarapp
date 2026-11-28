import type { Metadata } from "next";
import { LATEST_WINDOWS_RELEASE } from "@/lib/releases";
import type { BlogPost, FaqCategory, GuideItem } from "@/lib/site-content";

export const SITE_URL = "https://cognitara.net";
export const PORTAL_URL = "https://portal.cognitara.net";
export const BRAND_NAME = "CogniTara";
export const PRODUCT_NAME = "CogniTara Studio";
export const SUPPORT_EMAIL = "support@cognitara.net";

export interface SeoPlanSummary {
  slug: string;
  display_name: string;
  description?: string;
  duration_days: number | null;
  lease_days: number;
  price_ngn_kobo: number;
  price_usd_cents: number;
}

export const DEFAULT_SEO_PLANS: SeoPlanSummary[] = [
  {
    slug: "monthly",
    display_name: "Monthly School Plan",
    description: "30 days unlimited-student offline CBT server access with 7-day offline LAN lease.",
    duration_days: 30,
    lease_days: 7,
    price_ngn_kobo: 2500000,
    price_usd_cents: 1900,
  },
  {
    slug: "termly",
    display_name: "Termly School Plan",
    description: "120 days academic term CBT coverage for WAEC, NECO, BECE, and Common Entrance.",
    duration_days: 120,
    lease_days: 14,
    price_ngn_kobo: 7500000,
    price_usd_cents: 5900,
  },
  {
    slug: "annual",
    display_name: "Annual School Plan",
    description: "365 days institutional CBT licence covering all three terms with 30-day offline lease.",
    duration_days: 365,
    lease_days: 30,
    price_ngn_kobo: 22000000,
    price_usd_cents: 17900,
  },
  {
    slug: "lifetime",
    display_name: "Lifetime Institutional Plan",
    description: "One-time perpetual school licence with 90-day offline check-in windows and up to 2 host PCs.",
    duration_days: null,
    lease_days: 90,
    price_ngn_kobo: 65000000,
    price_usd_cents: 49900,
  },
];

export const CORE_KEYWORDS: string[] = [
  "offline CBT exam software",
  "school exam software",
  "computer based test software for schools",
  "LAN exam server Windows",
  "offline examination software without internet",
  "WAEC NECO JAMB CBT software",
  "school CBT software Nigeria",
  "offline exam software with math equations KaTeX",
  "cross-device exam recovery CBT",
  "flat school pricing exam software",
  "CogniTara Studio",
  "hybrid offline online school exam portal",
];

export interface BuildMetadataOptions {
  title: string;
  description: string;
  path: string;
  keywords?: string[];
  type?: "website" | "article";
  publishedTime?: string;
  modifiedTime?: string;
  authors?: string[];
  ogImagePath?: string;
  noIndex?: boolean;
}

export function canonicalUrl(path: string): string {
  const clean = path.startsWith("/") ? path : `/${path}`;
  return clean === "/" ? SITE_URL : `${SITE_URL}${clean}`;
}

export function buildMetadata(opts: BuildMetadataOptions): Metadata {
  const url = canonicalUrl(opts.path);
  const ogImg = opts.ogImagePath
    ? canonicalUrl(opts.ogImagePath)
    : `${SITE_URL}/opengraph-image`;

  const meta: Metadata = {
    title: opts.title,
    description: opts.description,
    keywords: opts.keywords ? [...opts.keywords, ...CORE_KEYWORDS.slice(0, 5)] : CORE_KEYWORDS,
    alternates: {
      canonical: url,
    },
    openGraph: {
      title: opts.title,
      description: opts.description,
      url,
      siteName: BRAND_NAME,
      locale: "en_US",
      type: opts.type || "website",
      images: [
        {
          url: ogImg,
          width: 1200,
          height: 630,
          alt: opts.title,
        },
      ],
      ...(opts.type === "article"
        ? {
            publishedTime: opts.publishedTime,
            modifiedTime: opts.modifiedTime || opts.publishedTime,
            authors: opts.authors,
          }
        : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: opts.title,
      description: opts.description,
      images: [ogImg],
    },
    robots: opts.noIndex
      ? {
          index: false,
          follow: false,
          googleBot: { index: false, follow: false },
        }
      : {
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
  };

  return meta;
}

export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: BRAND_NAME,
    alternateName: ["CogniTara Studio", "CogniTara Exam Software", "CogniTara CBT"],
    url: SITE_URL,
    logo: {
      "@type": "ImageObject",
      url: `${SITE_URL}/brand/cognitara-mark-black.svg`,
      width: 512,
      height: 512,
    },
    email: SUPPORT_EMAIL,
    description:
      "CogniTara builds offline-first and hybrid school examination (CBT) software. One Windows PC runs timed computer-based exams for up to 300 student devices over local school Wi-Fi with zero internet required, cross-device crash recovery, offline KaTeX math and chemistry equations, instant WAEC/NECO grade broadsheets, and flat school licensing.",
    founder: {
      "@type": "Person",
      name: "Emmanuel",
      jobTitle: "Founder & Lead Engineer",
    },
    sameAs: ["https://github.com/Emmaco08/cognitarapp", PORTAL_URL],
    contactPoint: [
      {
        "@type": "ContactPoint",
        contactType: "customer support",
        email: SUPPORT_EMAIL,
        url: `${SITE_URL}/support`,
        availableLanguage: ["English"],
      },
    ],
    knowsAbout: [
      "Computer-Based Testing (CBT) software",
      "Offline LAN school examination servers",
      "Cross-device mid-exam crash and power-cut recovery",
      "WAEC, NECO, BECE, JAMB, and Common Entrance CBT preparation",
      "Offline KaTeX and mhchem mathematics and chemistry assessment authoring",
      "Ed25519 cryptographically signed offline software licensing",
      "Encrypted SQLite WAL school exam database backups",
    ],
  };
}

export function websiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    url: SITE_URL,
    name: `${BRAND_NAME} | Offline & Hybrid School Exam Software`,
    description:
      "Offline-first Windows LAN examination server and hybrid online CBT portal for schools. Serve up to 300 student devices with zero exam-day internet and zero per-student fees.",
    publisher: { "@id": `${SITE_URL}/#organization` },
    inLanguage: "en",
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${SITE_URL}/guides?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

export function softwareApplicationJsonLd(
  plans: SeoPlanSummary[] = DEFAULT_SEO_PLANS,
  reviewStats?: { averageRating: number; reviewCount: number } | null
) {
  const activePlans = plans.length > 0 ? plans : DEFAULT_SEO_PLANS;
  const usdPrices = activePlans
    .map((p) => Number((p.price_usd_cents || 0) / 100))
    .filter((v) => v > 0);
  const lowUsd = usdPrices.length > 0 ? Math.min(...usdPrices) : 19;
  const highUsd = usdPrices.length > 0 ? Math.max(...usdPrices) : 499;

  const schema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": `${SITE_URL}/#software`,
    name: PRODUCT_NAME,
    alternateName: [
      "CogniTara CBT",
      "CogniTara Offline Exam Server",
      "CogniTara School Exam Software",
    ],
    applicationCategory: "EducationalApplication",
    applicationSubCategory: "Computer-Based Testing (CBT) & Examination Management Software",
    operatingSystem: "Windows 10 (64-bit), Windows 11 (64-bit)",
    softwareVersion: LATEST_WINDOWS_RELEASE.version,
    releaseNotes: `${SITE_URL}/changelogs`,
    downloadUrl: `${SITE_URL}/download`,
    installUrl: `${SITE_URL}/download`,
    url: SITE_URL,
    screenshot: `${SITE_URL}/tour/01-studio-server.webp`,
    image: `${SITE_URL}/opengraph-image`,
    description:
      "Install CogniTara Studio on one Windows 10 or 11 PC to host timed offline CBT examinations for up to 300 laptops, Chromebooks, tablets, or phones over school Wi-Fi. Includes cross-device crash recovery, NEPA power-cut global hall pause, offline KaTeX + mhchem Math/Physics/Chemistry formula builder, built-in scientific calculator, CSV AI exam import, instant WAEC/NECO grade broadsheets, Common Entrance portal, hybrid portal.cognitara.net online sync, and small ~4 MB differential updates.",
    publisher: { "@id": `${SITE_URL}/#organization` },
    author: { "@id": `${SITE_URL}/#organization` },
    featureList: [
      "100% offline LAN and Wi-Fi exam delivery for up to 300 simultaneous student devices from one Windows PC",
      "Zero student app installation required (works in Chrome, Edge, Safari, and Firefox)",
      "Cross-device exam continuity with instant SQLite WAL answer persistence when a PC crashes or loses power",
      "One-click Admin Live Pause All Exams and 90-second power-cut timer protection",
      "Offline KaTeX and mhchem visual Formula Builder for Mathematics, Physics, and Chemistry",
      "Built-in draggable Basic and Scientific Calculator inside the exam room",
      "Per-student question randomization, shuffled A-D options, tab-switch anti-cheat warnings, and Single-Session Fence",
      "CSV exam importer with ready-made Gemini and ChatGPT prompts plus question and passage diagram uploads",
      "Dedicated Common Entrance admissions exam portal with standalone candidate PINs",
      "Instant WAEC/NECO A1-F9 grade broadsheets, analytics charts, and printable official score slips",
      "Hybrid online exam authoring and student portal at portal.cognitara.net with two-way Cloud Pull into local exam.db",
      "Automatic 30-minute local backups, encrypted CogniTara Cloud snapshots, and legacy exam.db migration",
      "Small ~4 MB SHA-256 verified differential delta app updates",
      "Flat institutional school licensing with zero per-student or per-exam fees",
    ],
    softwareRequirements: "Windows 10 or Windows 11 (64-bit), 8 GB RAM recommended, local Wi-Fi router or Ethernet LAN",
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "USD",
      lowPrice: lowUsd.toFixed(2),
      highPrice: highUsd.toFixed(2),
      offerCount: activePlans.length,
      url: `${SITE_URL}/license`,
      offers: activePlans.map((plan) => ({
        "@type": "Offer",
        name: plan.display_name,
        description: plan.description || `${plan.display_name} covering unlimited students and teachers.`,
        priceCurrency: "USD",
        price: (plan.price_usd_cents / 100).toFixed(2),
        availability: "https://schema.org/InStock",
        url: `${SITE_URL}/pay/checkout?plan=${encodeURIComponent(plan.slug)}&currency=USD`,
      })),
    },
  };

  if (reviewStats && reviewStats.reviewCount > 0 && reviewStats.averageRating > 0) {
    schema.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: Number(reviewStats.averageRating.toFixed(2)),
      reviewCount: reviewStats.reviewCount,
      bestRating: 5,
      worstRating: 1,
    };
  }

  return schema;
}

export function offerCatalogJsonLd(plans: SeoPlanSummary[] = DEFAULT_SEO_PLANS) {
  const activePlans = plans.length > 0 ? plans : DEFAULT_SEO_PLANS;
  return {
    "@context": "https://schema.org",
    "@type": "OfferCatalog",
    name: "CogniTara School CBT Licensing Plans",
    url: `${SITE_URL}/license`,
    description:
      "Flat institutional pricing for CogniTara Studio offline and hybrid school exam software. Unlimited students, teachers, and exams with zero per-student charges.",
    itemListElement: activePlans.flatMap((plan) => [
      {
        "@type": "Offer",
        name: `${plan.display_name} (NGN)`,
        description: plan.description || "Unlimited students and teachers on one school exam server.",
        priceCurrency: "NGN",
        price: Math.round(plan.price_ngn_kobo / 100).toString(),
        availability: "https://schema.org/InStock",
        url: `${SITE_URL}/pay/checkout?plan=${encodeURIComponent(plan.slug)}&currency=NGN`,
        itemOffered: { "@id": `${SITE_URL}/#software` },
      },
      {
        "@type": "Offer",
        name: `${plan.display_name} (USD)`,
        description: plan.description || "Unlimited students and teachers on one school exam server.",
        priceCurrency: "USD",
        price: (plan.price_usd_cents / 100).toFixed(2),
        availability: "https://schema.org/InStock",
        url: `${SITE_URL}/pay/checkout?plan=${encodeURIComponent(plan.slug)}&currency=USD`,
        itemOffered: { "@id": `${SITE_URL}/#software` },
      },
    ]),
  };
}

export function faqPageJsonLd(groups: FaqCategory[]) {
  const mainEntity = groups.flatMap((g) =>
    g.items.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    }))
  );
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity,
  };
}

export function breadcrumbJsonLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: canonicalUrl(item.path),
    })),
  };
}

export function howToJsonLd(guide: GuideItem) {
  const minutesMatch = String(guide.readTime || "3").match(/\d+/);
  const mins = minutesMatch ? Number(minutesMatch[0]) : 3;
  return {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: guide.title,
    description: guide.summary,
    totalTime: `PT${Math.max(1, mins)}M`,
    tool: [
      { "@type": "HowToTool", name: "CogniTara Studio (Windows 10 or 11, 64-bit)" },
      { "@type": "HowToTool", name: "School Wi-Fi router or local Ethernet LAN" },
    ],
    step: guide.steps.map((text, idx) => ({
      "@type": "HowToStep",
      position: idx + 1,
      name: `Step ${idx + 1}`,
      text,
      url: `${SITE_URL}/guides/${guide.id}#step-${idx + 1}`,
    })),
  };
}

function parseIsoDate(raw: string): string {
  const parsed = Date.parse(raw);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString();
  }
  return "2026-11-28T00:00:00.000Z";
}

export function blogPostingJsonLd(post: BlogPost) {
  const url = `${SITE_URL}/blog/${post.slug}`;
  const iso = parseIsoDate(post.date);
  const wordCount = post.sections
    .flatMap((s) => [s.heading || "", ...s.paragraphs])
    .join(" ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.excerpt,
    datePublished: iso,
    dateModified: iso,
    articleSection: post.category,
    wordCount,
    inLanguage: "en",
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": url,
    },
    url,
    image: `${SITE_URL}/blog/${post.slug}/opengraph-image`,
    author: {
      "@type": "Person",
      name: post.author || "Emmanuel",
      url: `${SITE_URL}/about`,
    },
    publisher: { "@id": `${SITE_URL}/#organization` },
    about: [
      { "@type": "Thing", name: "Offline CBT Exam Software" },
      { "@type": "Thing", name: "School Examination Systems" },
      { "@id": `${SITE_URL}/#software` },
    ],
  };
}

export function collectionPageJsonLd(opts: {
  name: string;
  description: string;
  path: string;
  items: { name: string; path: string; description?: string }[];
}) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: opts.name,
    description: opts.description,
    url: canonicalUrl(opts.path),
    isPartOf: { "@id": `${SITE_URL}/#website` },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: opts.items.length,
      itemListElement: opts.items.map((it, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        name: it.name,
        url: canonicalUrl(it.path),
        ...(it.description ? { description: it.description } : {}),
      })),
    },
  };
}

export function contactPageJsonLd(email: string, responseWindow: string) {
  return {
    "@context": "https://schema.org",
    "@type": "ContactPage",
    name: "CogniTara Support & School Onboarding",
    url: `${SITE_URL}/support`,
    description: `Direct technical support and onboarding for schools using CogniTara Studio CBT software. ${responseWindow}`,
    mainEntity: {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      email,
      contactPoint: {
        "@type": "ContactPoint",
        contactType: "technical support",
        email,
        availableLanguage: ["English"],
      },
    },
  };
}
