import type { Metadata } from "next";
import Link from "next/link";
import LandingNav from "@/components/landing/LandingNav";
import LandingFooter from "@/components/landing/LandingFooter";
import LenisGsapScope from "@/components/landing/LenisGsapScope";
import { JsonLd } from "@/components/seo/JsonLd";
import { getPublishedChangelogs } from "@/lib/cms";
import { breadcrumbJsonLd, buildMetadata, collectionPageJsonLd } from "@/lib/seo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildMetadata({
  title: "Updates & Release Changelog | CogniTara Studio",
  description:
    "Latest CogniTara Studio Desktop and Online Portal updates, including ~4 MB differential delta updates, exact offline-to-online teacher authoring, and school exam reliability upgrades.",
  path: "/changelogs",
  keywords: ["CogniTara changelog", "CogniTara Studio updates", "CogniTara v2.10.0"],
});

function NewIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M9.5 3.5c.25 2.7 1.3 3.75 4 4-2.7.25-3.75 1.3-4 4-.25-2.7-1.3-3.75-4-4 2.7-.25 3.75-1.3 4-4Z" />
      <path d="M16.5 11.5c.2 1.85.9 2.55 2.75 2.75-1.85.2-2.55.9-2.75 2.75-.2-1.85-.9-2.55-2.75-2.75 1.85-.2 2.55-.9 2.75-2.75Z" />
    </svg>
  );
}

function ImprovedIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19Zm.64 5.36a.9.9 0 0 0-1.28 0l-3.25 3.25a.9.9 0 1 0 1.28 1.28l1.71-1.72V16a.9.9 0 1 0 1.8 0v-5.33l1.71 1.72a.9.9 0 1 0 1.28-1.28l-3.25-3.25Z"
      />
    </svg>
  );
}

function FixedIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19Zm4.17 7.1a.9.9 0 0 0-1.34-1.2l-3.9 4.33-1.77-1.77a.9.9 0 0 0-1.27 1.28l2.45 2.45a.9.9 0 0 0 1.31-.04l4.52-5.05Z"
      />
    </svg>
  );
}

export default async function ChangelogsPage() {
  const releases = await getPublishedChangelogs();

  return (
    <>
      <JsonLd
        data={[
          collectionPageJsonLd({
            name: "CogniTara Release Changelog",
            description: "Release history for CogniTara Studio Desktop, Local CBT Portals, and CogniTara Cloud.",
            path: "/changelogs",
            items: releases.map((r) => ({
              name: `${r.version}: ${r.title}`,
              path: `/changelogs#${r.version}`,
              description: r.summary,
            })),
          }),
          breadcrumbJsonLd([
            { name: "Home", path: "/" },
            { name: "Updates", path: "/changelogs" },
          ]),
        ]}
      />

      <LenisGsapScope>
        <LandingNav activePath="/changelogs" />

        <main id="main-content" className="rs-subpage rs-subpage--editorial">
          <header className="rs-sub-hero rs-sub-hero--minimal">
            <h1 className="rs-page-title rs-blur-in" style={{ ["--d" as string]: "0ms" }}>
              Updates
            </h1>
            <p className="rs-page-lead rs-blur-in" style={{ ["--d" as string]: "70ms" }}>
              New features and improvements to CogniTara.
            </p>
          </header>

          <div className="rs-cl-feed">
            {releases.map((rel, idx) => (
              <article
                key={rel.version + idx}
                id={rel.version}
                className="rs-cl-entry rs-blur-in"
                style={{ ["--d" as string]: `${130 + idx * 45}ms` }}
              >
                <div className="rs-cl-meta">
                  <span className="rs-cl-ver">{rel.version}</span>
                  <time className="rs-cl-date">{rel.date}</time>
                </div>

                <h2 className="rs-cl-title">{rel.title}</h2>
                <p className="rs-cl-summary">{rel.summary}</p>

                {rel.newItems && rel.newItems.length > 0 ? (
                  <div className="rs-cl-group">
                    <div className="rs-cl-group-hdr rs-cl-group-hdr--new">
                      <NewIcon />
                      <span>New</span>
                      <span className="rs-cl-rule" aria-hidden="true" />
                    </div>
                    <ul className="rs-cl-ul">
                      {rel.newItems.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {rel.improvedItems && rel.improvedItems.length > 0 ? (
                  <div className="rs-cl-group">
                    <div className="rs-cl-group-hdr rs-cl-group-hdr--improved">
                      <ImprovedIcon />
                      <span>Improved</span>
                      <span className="rs-cl-rule" aria-hidden="true" />
                    </div>
                    <ul className="rs-cl-ul">
                      {rel.improvedItems.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {rel.fixedItems && rel.fixedItems.length > 0 ? (
                  <div className="rs-cl-group">
                    <div className="rs-cl-group-hdr rs-cl-group-hdr--fixed">
                      <FixedIcon />
                      <span>Fixed</span>
                      <span className="rs-cl-rule" aria-hidden="true" />
                    </div>
                    <ul className="rs-cl-ul">
                      {rel.fixedItems.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </article>
            ))}
          </div>

          <p className="rs-subpage-note rs-subpage-note--plain rs-blur-in" style={{ ["--d" as string]: "420ms" }}>
            Looking ahead? See what we&rsquo;re building next on the{" "}
            <Link href="/roadmap">roadmap</Link>, or{" "}
            <Link href="/download">download CogniTara Studio</Link>.
          </p>
        </main>

        <LandingFooter />
      </LenisGsapScope>
    </>
  );
}
