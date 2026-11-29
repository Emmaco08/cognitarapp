"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { BlogPost } from "@/lib/site-content";

export default function BlogPostClient({
  post,
  allPosts,
  prevPost,
  nextPost,
}: {
  post: BlogPost;
  allPosts: BlogPost[];
  prevPost: BlogPost | null;
  nextPost: BlogPost | null;
}) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>(() => ({
    [post.category]: true,
  }));

  const groupedNav = useMemo(() => {
    const order: string[] = [];
    for (const p of allPosts) {
      if (p.category && !order.includes(p.category)) order.push(p.category);
    }
    return order.map((cat) => ({
      name: cat,
      items: allPosts.filter((p) => p.category === cat),
    }));
  }, [allPosts]);

  const toggleCategory = (catName: string) => {
    setOpenCategories((prev) => ({ ...prev, [catName]: !prev[catName] }));
  };

  const renderSidebarTree = (onLinkClick?: () => void) => (
    <div className="rs-doc-tree">
      <Link href="/blog" className="rs-doc-all-link" onClick={onLinkClick}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m15 18-6-6 6-6" />
        </svg>
        <span>All posts</span>
      </Link>

      <div className="rs-doc-cat-list">
        {groupedNav.map((group) => {
          const isExpanded = Boolean(openCategories[group.name]);
          return (
            <div key={group.name} className="rs-doc-cat-group">
              <button
                type="button"
                className={`rs-doc-cat-btn${group.name === post.category ? " is-active-group" : ""}`}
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
                    const active = item.slug === post.slug;
                    return (
                      <li key={item.slug}>
                        <Link
                          href={`/blog/${item.slug}`}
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

  return (
    <div className="rs-doc-shell">
      <aside className="rs-doc-sidebar" aria-label="All blog posts">
        {renderSidebarTree()}
      </aside>

      <div className="rs-doc-main">
        {/* Mobile collapsible All posts drawer matching resurf.so/blog/resurf-2 */}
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
            <span>All posts</span>
          </button>

          {mobileNavOpen ? (
            <div className="rs-doc-mobile-drawer">
              {renderSidebarTree(() => setMobileNavOpen(false))}
            </div>
          ) : null}
        </div>

        {/* Blog Eyebrow + 3-Column Hairline Metadata Grid matching resurf.so/blog/resurf-2 */}
        <header className="rs-gdoc-header">
          <nav className="rs-gdoc-crumb" aria-label="Breadcrumb">
            <Link href="/blog">Blog</Link>
          </nav>

          <dl className="rs-bpost-meta-grid">
            <div>
              <dt>Published</dt>
              <dd>{post.date}</dd>
            </div>
            <div>
              <dt>Written by</dt>
              <dd>{post.author}</dd>
            </div>
            <div>
              <dt>Topic</dt>
              <dd>{post.category}</dd>
            </div>
          </dl>

          <h1 className="rs-gdoc-h1 rs-bpost-h1">{post.title}</h1>
          <p className="rs-gdoc-lead">{post.excerpt}</p>
        </header>

        {post.heroImage ? (
          <figure className="rs-gdoc-media rs-bpost-hero-media">
            <div className="rs-gdoc-media-frame">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={post.heroImage} alt={post.heroCaption || post.title} />
            </div>
            {post.heroCaption ? (
              <figcaption className="rs-gdoc-media-cap">{post.heroCaption}</figcaption>
            ) : null}
          </figure>
        ) : null}

        <article className="rs-bpost-prose">
          {post.sections.map((sec, idx) => (
            <section key={idx} className="rs-bpost-section">
              {sec.heading ? <h2>{sec.heading}</h2> : null}
              {sec.paragraphs.map((p, pi) => (
                <p key={pi}>{p}</p>
              ))}
            </section>
          ))}
        </article>

        <div className="rs-bpost-cta">
          <div className="rs-bpost-cta-copy">
            <strong>Try CogniTara Studio at your school</strong>
            <span>One Windows PC, up to 300 student devices over local Wi-Fi, zero internet required.</span>
          </div>
          <Link href="/download" className="rs-btn rs-btn--primary">
            Download for Windows
          </Link>
        </div>

        {(prevPost || nextPost) ? (
          <nav aria-label="Post pagination" className="rs-gdoc-pager">
            {prevPost ? (
              <Link href={`/blog/${prevPost.slug}`} className="rs-gdoc-pager-card rs-gdoc-pager-card--prev">
                <span className="rs-gdoc-pager-dir">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m15 18-6-6 6-6" />
                  </svg>
                  <span>Previous</span>
                </span>
                <span className="rs-gdoc-pager-title">{prevPost.title}</span>
              </Link>
            ) : null}

            {nextPost ? (
              <Link href={`/blog/${nextPost.slug}`} className="rs-gdoc-pager-card rs-gdoc-pager-card--next">
                <span className="rs-gdoc-pager-dir">
                  <span>Next</span>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </span>
                <span className="rs-gdoc-pager-title">{nextPost.title}</span>
              </Link>
            ) : null}
          </nav>
        ) : null}
      </div>
    </div>
  );
}
