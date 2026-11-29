"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { GUIDE_CATEGORIES, type GuideItem, type GuideSection } from "@/lib/site-content";

function GuideVideoPlayer({
  src,
  poster,
  alt,
}: {
  src: string;
  poster?: string;
  alt: string;
}) {
  const [started, setStarted] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const handleStart = () => {
    setStarted(true);
    window.requestAnimationFrame(() => {
      const el = videoRef.current;
      if (el) {
        el.play().catch(() => {
          /* user can press native play if autoplay is restricted */
        });
      }
    });
  };

  return (
    <div className={`rs-gdoc-video-wrap${started ? " is-playing" : ""}`}>
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        controls={started}
        playsInline
        muted
        loop
        preload="none"
        aria-label={alt}
      />
      {!started ? (
        <button
          type="button"
          className="rs-gdoc-video-trigger"
          onClick={handleStart}
          aria-label={`Play walkthrough: ${alt}`}
        >
          <span className="rs-gdoc-video-pill">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M8 5.5v13l11-6.5-11-6.5Z" />
            </svg>
            <span>Play walkthrough</span>
          </span>
        </button>
      ) : null}
    </div>
  );
}

function GuideSectionBlock({ section }: { section: GuideSection }) {
  const [activeTab, setActiveTab] = useState(0);
  const currentTab = section.tabs && section.tabs.length > 0 ? section.tabs[activeTab] || section.tabs[0] : null;

  return (
    <section className="rs-gdoc-section">
      <div className="rs-gdoc-sec-head">
        <h2>{section.heading}</h2>
        {section.tabs && section.tabs.length > 1 ? (
          <div className="rs-gdoc-tabs" role="tablist" aria-label={section.heading}>
            {section.tabs.map((tab, idx) => (
              <button
                key={tab.label}
                type="button"
                role="tab"
                aria-selected={activeTab === idx}
                className="rs-gdoc-tab"
                onClick={() => setActiveTab(idx)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {section.intro ? <p className="rs-gdoc-p">{section.intro}</p> : null}

      {currentTab ? (
        <div className="rs-gdoc-tab-panel">
          {currentTab.intro ? <p className="rs-gdoc-p">{currentTab.intro}</p> : null}
          {currentTab.steps && currentTab.steps.length > 0 ? (
            <ol className="rs-gdoc-steps">
              {currentTab.steps.map((step, i) => (
                <li key={i}>
                  <span className="rs-gdoc-step-num">{i + 1}.</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          ) : null}
          {currentTab.bullets && currentTab.bullets.length > 0 ? (
            <ul className="rs-gdoc-bullets">
              {currentTab.bullets.map((b, i) => (
                <li key={i}>
                  {b.lead ? <strong>{b.lead}: </strong> : null}
                  <span>{b.text}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {currentTab.note ? <div className="rs-gdoc-note">{currentTab.note}</div> : null}
        </div>
      ) : null}

      {section.steps && section.steps.length > 0 ? (
        <ol className="rs-gdoc-steps">
          {section.steps.map((step, i) => (
            <li key={i}>
              <span className="rs-gdoc-step-num">{i + 1}.</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      ) : null}

      {section.bullets && section.bullets.length > 0 ? (
        <ul className="rs-gdoc-bullets">
          {section.bullets.map((b, i) => (
            <li key={i}>
              {b.lead ? <strong>{b.lead}: </strong> : null}
              <span>{b.text}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {section.media ? (
        <figure className="rs-gdoc-media">
          <div className="rs-gdoc-media-frame">
            {section.media.type === "video" ? (
              <GuideVideoPlayer
                src={section.media.src}
                poster={section.media.poster}
                alt={section.media.alt}
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={section.media.src} alt={section.media.alt} loading="lazy" />
            )}
          </div>
          {section.media.caption ? (
            <figcaption className="rs-gdoc-media-cap">{section.media.caption}</figcaption>
          ) : null}
        </figure>
      ) : null}

      {section.note ? <div className="rs-gdoc-note">{section.note}</div> : null}
    </section>
  );
}

export default function GuideReaderClient({
  guide,
  allGuides,
  prevGuide,
  nextGuide,
}: {
  guide: GuideItem;
  allGuides: GuideItem[];
  prevGuide: GuideItem | null;
  nextGuide: GuideItem | null;
}) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>(() => ({
    [guide.category]: true,
  }));
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(null);
  const [helpfulVote, setHelpfulVote] = useState<"yes" | "no" | null>(null);

  const groupedNav = useMemo(() => {
    const order = GUIDE_CATEGORIES.map((c) => c.name);
    for (const g of allGuides) {
      if (!order.includes(g.category)) order.push(g.category);
    }
    return order
      .map((cat) => ({
        name: cat,
        items: allGuides.filter((g) => g.category === cat),
      }))
      .filter((c) => c.items.length > 0);
  }, [allGuides]);

  const toggleCategory = (catName: string) => {
    setOpenCategories((prev) => ({ ...prev, [catName]: !prev[catName] }));
  };

  const renderSidebarTree = (onLinkClick?: () => void) => (
    <div className="rs-doc-tree">
      <Link href="/guides" className="rs-doc-all-link" onClick={onLinkClick}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m15 18-6-6 6-6" />
        </svg>
        <span>All guides</span>
      </Link>

      <div className="rs-doc-cat-list">
        {groupedNav.map((group) => {
          const isExpanded = Boolean(openCategories[group.name]);
          return (
            <div key={group.name} className="rs-doc-cat-group">
              <button
                type="button"
                className={`rs-doc-cat-btn${group.name === guide.category ? " is-active-group" : ""}`}
                aria-expanded={isExpanded}
                onClick={() => toggleCategory(group.name)}
              >
                <span>{group.name}</span>
                <svg
                  className={`rs-doc-cat-chev${isExpanded ? " is-open" : ""}`}
                  width="13"
                  height="13"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </button>
              {isExpanded ? (
                <ul className="rs-doc-sublist">
                  {group.items.map((item) => {
                    const active = item.id === guide.id;
                    return (
                      <li key={item.id}>
                        <Link
                          href={`/guides/${item.id}`}
                          className={`rs-doc-sublink${active ? " is-active" : ""}`}
                          aria-current={active ? "page" : undefined}
                          onClick={onLinkClick}
                        >
                          {item.title}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );

  const hasRichSections = Array.isArray(guide.sections) && guide.sections.length > 0;

  return (
    <div className="rs-doc-shell">
      <aside className="rs-doc-sidebar" aria-label="All CogniTara guides">
        {renderSidebarTree()}
      </aside>

      <div className="rs-doc-main">
        {/* Mobile collapsible All guides toggle matching resurf.so/guides/start-guide */}
        <div className="rs-doc-mobile-bar">
          <button
            type="button"
            className="rs-doc-mobile-trigger"
            aria-expanded={mobileNavOpen}
            onClick={() => setMobileNavOpen((v) => !v)}
          >
            <svg
              className={`rs-doc-cat-chev${mobileNavOpen ? " is-open" : ""}`}
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m9 18 6-6-6-6" />
            </svg>
            <span>All guides</span>
          </button>

          {mobileNavOpen ? (
            <div className="rs-doc-mobile-drawer">
              {renderSidebarTree(() => setMobileNavOpen(false))}
            </div>
          ) : null}
        </div>

        {/* Breadcrumb + Serif Title + Lead */}
        <header className="rs-gdoc-header">
          <nav className="rs-gdoc-crumb" aria-label="Breadcrumb">
            <Link href="/guides">Guides</Link>
            <span className="rs-gdoc-crumb-sep">/</span>
            <span>{guide.category}</span>
          </nav>

          <h1 className="rs-gdoc-h1">{guide.title}</h1>
          <p className="rs-gdoc-lead">{guide.summary}</p>
        </header>

        {/* Hairline Key-Value Spec Strip matching resurf.so/guides/start-guide */}
        {guide.specs && guide.specs.length > 0 ? (
          <dl className="rs-gdoc-specs">
            {guide.specs.map((spec) => (
              <div key={spec.label} className="rs-gdoc-spec-row">
                <dt>{spec.label}</dt>
                <dd>
                  {spec.kbd ? <kbd className="rs-gdoc-kbd">{spec.kbd}</kbd> : null}
                  <span>{spec.value}</span>
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <hr className="rs-gdoc-hr" />
        )}

        {/* Body Sections (Rich structured or fallback plain steps) */}
        <article className="rs-gdoc-article">
          {hasRichSections ? (
            guide.sections!.map((sec, idx) => (
              <GuideSectionBlock key={`${sec.heading}-${idx}`} section={sec} />
            ))
          ) : (
            <section className="rs-gdoc-section">
              <div className="rs-gdoc-sec-head">
                <h2>Step-by-step walkthrough</h2>
              </div>
              <ol className="rs-gdoc-steps">
                {guide.steps.map((step, i) => (
                  <li key={i} id={`step-${i + 1}`}>
                    <span className="rs-gdoc-step-num">{i + 1}.</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
              {guide.tip ? <div className="rs-gdoc-note">{guide.tip}</div> : null}
            </section>
          )}
        </article>

        {/* Per-Guide Questions Accordion matching 083248 / 083303 / 083324 */}
        {guide.faqs && guide.faqs.length > 0 ? (
          <section className="rs-gdoc-faq" aria-label="Guide questions">
            <h2 className="rs-gdoc-faq-title">Questions</h2>
            <div className="rs-faq-list">
              {guide.faqs.map((item, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div key={item.q} className="rs-faq-item" data-open={isOpen ? "true" : "false"}>
                    <button
                      type="button"
                      className="rs-faq-trigger"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    >
                      <span>{item.q}</span>
                      <svg
                        className="rs-faq-chevron"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.65"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="m6 9 6 6 6-6" />
                      </svg>
                    </button>
                    {isOpen ? <div className="rs-faq-answer">{item.a}</div> : null}
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* Did this help? Yes / No + Updated date matching 083324 */}
        <div className="rs-gdoc-feedback">
          <div className="rs-gdoc-help-row">
            <span className="rs-gdoc-help-lbl">Did this help?</span>
            <button
              type="button"
              className={`rs-gdoc-vote-pill${helpfulVote === "yes" ? " is-selected" : ""}`}
              aria-pressed={helpfulVote === "yes"}
              onClick={() => setHelpfulVote("yes")}
            >
              Yes
            </button>
            <button
              type="button"
              className={`rs-gdoc-vote-pill${helpfulVote === "no" ? " is-selected" : ""}`}
              aria-pressed={helpfulVote === "no"}
              onClick={() => setHelpfulVote("no")}
            >
              No
            </button>
            {helpfulVote === "yes" ? (
              <span className="rs-gdoc-vote-msg">Thanks for the feedback.</span>
            ) : helpfulVote === "no" ? (
              <span className="rs-gdoc-vote-msg">
                Tell us what was missing at <a href="mailto:support@cognitara.net">support@cognitara.net</a>.
              </span>
            ) : null}
          </div>
          <p className="rs-gdoc-updated">Updated {guide.updatedAt || "November 28, 2026"}</p>
        </div>

        {/* Rounded Prev / Next Pagination Cards matching 083324 */}
        {(prevGuide || nextGuide) ? (
          <nav aria-label="Guide pagination" className="rs-gdoc-pager">
            {prevGuide ? (
              <Link href={`/guides/${prevGuide.id}`} className="rs-gdoc-pager-card rs-gdoc-pager-card--prev">
                <span className="rs-gdoc-pager-dir">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m15 18-6-6 6-6" />
                  </svg>
                  <span>Previous</span>
                </span>
                <span className="rs-gdoc-pager-title">{prevGuide.title}</span>
              </Link>
            ) : null}

            {nextGuide ? (
              <Link href={`/guides/${nextGuide.id}`} className="rs-gdoc-pager-card rs-gdoc-pager-card--next">
                <span className="rs-gdoc-pager-dir">
                  <span>Next</span>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </span>
                <span className="rs-gdoc-pager-title">{nextGuide.title}</span>
              </Link>
            ) : null}
          </nav>
        ) : null}
      </div>
    </div>
  );
}
