"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { GUIDE_CATEGORIES, type GuideItem } from "@/lib/site-content";

const POPULAR_LINKS = [
  { label: "First run", href: "/guides/install-first-server" },
  { label: "Crash recovery", href: "/guides/cross-device-recovery" },
  { label: "Wi-Fi LAN", href: "/guides/wifi-300-devices" },
  { label: "KaTeX & CSV", href: "/guides/katex-formulas-csv" },
  { label: "Backups", href: "/guides/backups-and-migration" },
  { label: "Licensing", href: "/guides/activate-offline-license" },
];

function CategoryIcon({ name }: { name: string }) {
  const key = name.toLowerCase();
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  if (key.includes("start")) {
    return (
      <svg {...common}>
        <path d="M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z" />
        <path d="M8 9h8" />
        <path d="M8 13h5" />
      </svg>
    );
  }
  if (key.includes("exam") || key.includes("recovery")) {
    return (
      <svg {...common}>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    );
  }
  if (key.includes("author") || key.includes("stem")) {
    return (
      <svg {...common}>
        <rect x="3" y="4" width="18" height="16" rx="2.5" />
        <path d="m9.5 9.5-2.5 2.5 2.5 2.5" />
        <path d="m14.5 9.5 2.5 2.5-2.5 2.5" />
      </svg>
    );
  }
  if (key.includes("network") || key.includes("wi-fi") || key.includes("lan")) {
    return (
      <svg {...common}>
        <path d="M5 12.55a11 11 0 0 1 14.08 0" />
        <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
        <circle cx="12" cy="19.5" r="0.8" fill="currentColor" />
      </svg>
    );
  }
  if (key.includes("data") || key.includes("backup")) {
    return (
      <svg {...common}>
        <ellipse cx="12" cy="6" rx="8" ry="3" />
        <path d="M4 6v12c0 1.66 3.58 3 8 3s8-1.34 8-3V6" />
        <path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3" />
      </svg>
    );
  }
  if (key.includes("licen")) {
    return (
      <svg {...common}>
        <circle cx="8" cy="15" r="4.5" />
        <path d="m11.5 11.5 8-8" />
        <path d="m16.5 6.5 2.5 2.5" />
        <path d="m18.5 4.5 2 2" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export default function GuidesClient({
  guides,
  supportEmail,
}: {
  guides: GuideItem[];
  supportEmail: string;
}) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const initialQ = new URLSearchParams(window.location.search).get("q");
    if (initialQ && initialQ.trim()) {
      setQuery(initialQ.trim());
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      } else if (e.key === "Escape" && document.activeElement === inputRef.current) {
        setQuery("");
        inputRef.current?.blur();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const categories = useMemo(() => {
    const known = new Map<string, string>(GUIDE_CATEGORIES.map((c) => [c.name, c.description]));
    const order: string[] = GUIDE_CATEGORIES.map((c) => c.name);
    for (const g of guides) {
      if (!known.has(g.category)) {
        known.set(g.category, `Step-by-step guides for ${g.category.toLowerCase()}.`);
        order.push(g.category);
      }
    }
    return order
      .map((name) => {
        const items = guides.filter((g) => g.category === name);
        return {
          name,
          description: known.get(name) || "",
          count: items.length,
          firstSlug: items[0]?.id || "",
        };
      })
      .filter((c) => c.count > 0);
  }, [guides]);

  const trimmed = query.trim().toLowerCase();

  const searchMatches = useMemo(() => {
    if (!trimmed) return [];
    return guides.filter((g) => {
      const inSteps = g.steps.some((s) => s.toLowerCase().includes(trimmed));
      const inFaqs = (g.faqs || []).some(
        (f) => f.q.toLowerCase().includes(trimmed) || f.a.toLowerCase().includes(trimmed),
      );
      return (
        g.title.toLowerCase().includes(trimmed) ||
        g.summary.toLowerCase().includes(trimmed) ||
        g.category.toLowerCase().includes(trimmed) ||
        inSteps ||
        inFaqs
      );
    });
  }, [guides, trimmed]);

  return (
    <>
      <div className="rs-guides-search-wrap rs-blur-in" style={{ ["--d" as string]: "180ms" }}>
        <svg
          className="rs-search-ico"
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        <input
          ref={inputRef}
          type="search"
          className="rs-search-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search the guides"
          aria-label="Search CogniTara guides"
        />
        {query ? (
          <button
            type="button"
            className="rs-search-clear"
            aria-label="Clear search"
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
          >
            ×
          </button>
        ) : (
          <span className="rs-search-kbd" aria-hidden="true">⌘K</span>
        )}
      </div>

      <div className="rs-guides-popular rs-blur-in" style={{ ["--d" as string]: "230ms" }}>
        <span className="rs-guides-popular-lbl">Popular</span>
        {POPULAR_LINKS.map((item) => (
          <Link key={item.href} href={item.href} className="rs-popular-link">
            {item.label}
          </Link>
        ))}
      </div>

      {trimmed ? (
        <section className="rs-guide-list-hairline" aria-label="Search results">
          {searchMatches.length === 0 ? (
            <div className="rs-guide-empty">
              <p className="rs-guide-empty-title">No guides matched &ldquo;{query}&rdquo;</p>
              <p className="rs-guide-empty-sub">
                Try another keyword, read the <Link href="/faq">FAQ</Link>, or email{" "}
                <a href={`mailto:${supportEmail}`}>{supportEmail}</a>.
              </p>
            </div>
          ) : (
            searchMatches.map((guide) => (
              <Link
                key={guide.id}
                href={`/guides/${guide.id}`}
                className="rs-guide-cat-row"
              >
                <span className="rs-guide-cat-row-ico" aria-hidden="true">
                  <CategoryIcon name={guide.category} />
                </span>
                <div className="rs-guide-cat-row-body">
                  <div className="rs-guide-cat-row-top">
                    <span className="rs-guide-cat-row-name">{guide.title}</span>
                    <span className="rs-guide-cat-row-cnt">{guide.category}</span>
                  </div>
                  <p className="rs-guide-cat-row-desc">{guide.summary}</p>
                </div>
              </Link>
            ))
          )}
        </section>
      ) : (
        <nav aria-label="Guide categories" className="rs-guide-list-hairline">
          {categories.map((cat, idx) => (
            <Link
              key={cat.name}
              href={`/guides/${cat.firstSlug}`}
              className="rs-guide-cat-row rs-blur-in"
              style={{ ["--d" as string]: `${270 + idx * 35}ms` }}
            >
              <span className="rs-guide-cat-row-ico" aria-hidden="true">
                <CategoryIcon name={cat.name} />
              </span>
              <div className="rs-guide-cat-row-body">
                <div className="rs-guide-cat-row-top">
                  <span className="rs-guide-cat-row-name">{cat.name}</span>
                  <span className="rs-guide-cat-row-cnt">
                    {cat.count} {cat.count === 1 ? "guide" : "guides"}
                  </span>
                </div>
                <p className="rs-guide-cat-row-desc">{cat.description}</p>
              </div>
            </Link>
          ))}
        </nav>
      )}

      <p className="rs-subpage-note rs-subpage-note--plain rs-blur-in" style={{ ["--d" as string]: "460ms" }}>
        Can&rsquo;t find it? Read the <Link href="/faq">FAQ</Link> or email{" "}
        <a href={`mailto:${supportEmail}`}>{supportEmail}</a>.
      </p>
    </>
  );
}
