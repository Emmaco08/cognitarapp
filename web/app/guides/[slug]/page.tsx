import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import LandingNav from "@/components/landing/LandingNav";
import LandingFooter from "@/components/landing/LandingFooter";
import LenisGsapScope from "@/components/landing/LenisGsapScope";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  getCmsSupportPage,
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
  const [guide, allGuides, support] = await Promise.all([
    getPublishedGuideBySlug(slug),
    getPublishedGuides(),
    getCmsSupportPage(),
  ]);
  if (!guide) notFound();

  const currentIdx = allGuides.findIndex((g) => g.id === guide.id);
  const prevGuide = currentIdx > 0 ? allGuides[currentIdx - 1] : null;
  const nextGuide =
    currentIdx >= 0 && currentIdx < allGuides.length - 1
      ? allGuides[currentIdx + 1]
      : null;
  const related = allGuides
    .filter((g) => g.id !== guide.id && g.category === guide.category)
    .slice(0, 3);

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

      <main id="main-content" className="rs-subpage rs-subpage--narrow">
        <div
          className="rs-blur-in"
          style={{ ["--d" as string]: "0ms", marginBottom: 24, textAlign: "center" }}
        >
          <Link href="/guides" className="rs-back-btn" style={{ textDecoration: "none" }}>
            ← All guides
          </Link>
        </div>

        <header className="rs-sub-hero" style={{ marginBottom: 34 }}>
          <div className="rs-sub-pill rs-blur-in" style={{ ["--d" as string]: "60ms" }}>
            <span>{guide.category}</span>
            <span style={{ opacity: 0.45 }}>·</span>
            <span>{guide.readTime} read</span>
          </div>
          <h1 className="rs-page-title rs-blur-in" style={{ ["--d" as string]: "120ms" }}>
            {guide.title}
          </h1>
          <p className="rs-page-lead rs-blur-in" style={{ ["--d" as string]: "180ms" }}>
            {guide.summary}
          </p>
        </header>

        <article className="rs-guide-card rs-blur-in" style={{ ["--d" as string]: "220ms" }}>
          <div className="rs-guide-meta">
            <span className="rs-guide-cat">Step-by-step walkthrough</span>
            <span>{guide.steps.length} steps</span>
          </div>

          <ol className="rs-guide-steps" style={{ marginTop: 14, display: "grid", gap: 14 }}>
            {guide.steps.map((step, idx) => (
              <li key={idx} id={`step-${idx + 1}`} style={{ lineHeight: 1.65 }}>
                {step}
              </li>
            ))}
          </ol>

          {guide.tip ? (
            <p className="rs-guide-tip" style={{ marginTop: 18 }}>
              <strong>Lab tip:</strong> {guide.tip}
            </p>
          ) : null}
        </article>

        {(prevGuide || nextGuide) ? (
          <nav
            aria-label="Guide pagination"
            className="rs-blur-in"
            style={{
              ["--d" as string]: "300ms",
              marginTop: 24,
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: 12,
            }}
          >
            {prevGuide ? (
              <Link
                href={`/guides/${prevGuide.id}`}
                className="rs-guide-card"
                style={{ textDecoration: "none", padding: "16px 18px" }}
              >
                <span style={{ fontSize: 12, color: "var(--rs-ink-50)" }}>← Previous guide</span>
                <strong style={{ display: "block", marginTop: 4, fontSize: 14.5, color: "var(--rs-ink)" }}>
                  {prevGuide.title}
                </strong>
              </Link>
            ) : <div />}

            {nextGuide ? (
              <Link
                href={`/guides/${nextGuide.id}`}
                className="rs-guide-card"
                style={{ textDecoration: "none", padding: "16px 18px", textAlign: "right" }}
              >
                <span style={{ fontSize: 12, color: "var(--rs-ink-50)" }}>Next guide →</span>
                <strong style={{ display: "block", marginTop: 4, fontSize: 14.5, color: "var(--rs-ink)" }}>
                  {nextGuide.title}
                </strong>
              </Link>
            ) : null}
          </nav>
        ) : null}

        {related.length > 0 ? (
          <section
            className="rs-subpage-note rs-blur-in"
            style={{ ["--d" as string]: "360ms", textAlign: "left", display: "grid", gap: 10 }}
          >
            <span style={{ fontSize: 12.5, fontWeight: 600, color: "var(--rs-ink-50)" }}>
              More in {guide.category}
            </span>
            {related.map((item) => (
              <Link
                key={item.id}
                href={`/guides/${item.id}`}
                style={{ fontSize: 14.5, fontWeight: 500, color: "var(--rs-ink)", textDecoration: "none" }}
              >
                {item.title} →
              </Link>
            ))}
          </section>
        ) : null}

        <p className="rs-subpage-note rs-blur-in" style={{ ["--d" as string]: "420ms" }}>
          Ready to set up your exam hall? <Link href="/download">Download CogniTara Studio</Link>,{" "}
          <Link href="/compare">compare CBT platforms</Link>, or email{" "}
          <a href={`mailto:${support.email}`}>{support.email}</a>.
        </p>
      </main>

      <LandingFooter />
    </LenisGsapScope>
    </>
  );
}
