"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CogniTaraLockup, CogniTaraMark, ResurfMenuIcon } from "../CogniTaraLogo";

export type NavActivePath =
  | "/"
  | "/download"
  | "/license"
  | "/about"
  | "/roadmap"
  | "/changelogs"
  | "/guides"
  | "/faq"
  | "/blog"
  | "/support"
  | "/compare";

interface LandingNavProps {
  activePath?: NavActivePath;
}

const PRIMARY_NAV_ITEMS: { label: string; href: string }[] = [
  { label: "Story", href: "/about" },
  { label: "Roadmap", href: "/roadmap" },
  { label: "Updates", href: "/changelogs" },
  { label: "Pricing", href: "/license" },
];

type ResourceIconKind = "guides" | "faq" | "compare" | "blog" | "license" | "support";

const RESOURCE_TILES: {
  label: string;
  sub: string;
  href: string;
  icon: ResourceIconKind;
  color: string;
}[] = [
  {
    label: "How-to guides",
    sub: "Install, LAN & recovery",
    href: "/guides",
    icon: "guides",
    color: "#F59E0B",
  },
  {
    label: "FAQ",
    sub: "Offline exams & pricing",
    href: "/faq",
    icon: "faq",
    color: "#0EA5E9",
  },
  {
    label: "Compare CBT",
    sub: "vs Cloud, Forms & Moodle",
    href: "/compare",
    icon: "compare",
    color: "#A855F7",
  },
  {
    label: "Blog",
    sub: "Notes from the build",
    href: "/blog",
    icon: "blog",
    color: "#EC4899",
  },
  {
    label: "Manage license",
    sub: "Plans, keys & receipts",
    href: "/license",
    icon: "license",
    color: "#FACC15",
  },
  {
    label: "Get support",
    sub: "Direct help for schools",
    href: "/support",
    icon: "support",
    color: "#10B981",
  },
];

function ResourceIcon({ kind, size = 18 }: { kind: ResourceIconKind; size?: number }) {
  if (kind === "guides") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M3 5.5A2.5 2.5 0 0 1 5.5 3H11v17.5a2 2 0 0 0-2-2H4.5A1.5 1.5 0 0 1 3 17V5.5Z" />
        <path d="M21 5.5A2.5 2.5 0 0 0 18.5 3H13v17.5a2 2 0 0 1 2-2h4.5A1.5 1.5 0 0 0 21 17V5.5Z" />
      </svg>
    );
  }
  if (kind === "faq") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2Zm-1.05 14.3a1.2 1.2 0 1 1 2.4 0 1.2 1.2 0 0 1-2.4 0Zm.1-2.55c0-1.65 1.25-2.25 1.95-2.85.5-.42.85-.86.85-1.45 0-.9-.72-1.52-1.78-1.52-1.02 0-1.7.57-1.92 1.4a.9.9 0 1 1-1.74-.46C8.82 7.25 10.22 6.2 12.1 6.2c2.12 0 3.65 1.32 3.65 3.18 0 1.27-.7 2.08-1.58 2.8-.68.56-1.22.92-1.22 1.62a.95.95 0 1 1-1.9-.05Z"
        />
      </svg>
    );
  }
  if (kind === "compare") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9.25" stroke="currentColor" strokeWidth="2.1" />
        <path d="M12 2.75a9.25 9.25 0 0 1 0 18.5V2.75Z" fill="currentColor" />
      </svg>
    );
  }
  if (kind === "blog") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M19.3669 2.81386C19.9317 3.41733 20.1808 4.30379 19.856 5.20547C19.242 6.91 18.0633 8.3033 17.0908 9.24445C16.8252 9.50148 16.5702 9.72939 16.339 9.92542C17.2326 10.6946 17.684 12.0253 16.9913 13.2263C15.7713 15.3417 12.687 18.9424 6.0627 18.9823C6.02049 19.6499 6 20.3237 6 21C6 21.5523 5.55228 22 5 22C4.44772 22 4 21.5523 4 21C4 16.6714 4.7935 12.2517 6.83137 8.74116C8.89392 5.18809 12.2173 2.6016 17.1192 2.01951C17.9856 1.91663 18.8169 2.22623 19.3669 2.81386Z"
        />
      </svg>
    );
  }
  if (kind === "license") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M15.25 3a5.75 5.75 0 0 0-5.494 7.454l-6.31 6.31A1.5 1.5 0 0 0 3 17.825V20a1 1 0 0 0 1 1h2.5a1 1 0 0 0 1-1v-1.25h1.25a1 1 0 0 0 1-1V16.5h1.25a1 1 0 0 0 .707-.293l1.839-1.839A5.75 5.75 0 1 0 15.25 3Zm1.5 4.25a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z"
        />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5 4a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h2.25v2.7a.75.75 0 0 0 1.24.57L12.1 18H19a3 3 0 0 0 3-3V7a3 3 0 0 0-3-3H5Zm3.25 5.25a.75.75 0 0 1 .75-.75h6a.75.75 0 0 1 0 1.5H9a.75.75 0 0 1-.75-.75Zm0 3.5a.75.75 0 0 1 .75-.75h4a.75.75 0 0 1 0 1.5H9a.75.75 0 0 1-.75-.75Z"
      />
    </svg>
  );
}

export default function LandingNav({ activePath = "/" }: LandingNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [resOpen, setResOpen] = useState(false);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dropRef = useRef<HTMLDivElement | null>(null);
  const [pill, setPill] = useState<{ left: number; width: number; opacity: number }>({
    left: 0,
    width: 0,
    opacity: 0,
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileOpen(false);
        setResOpen(false);
      }
    };
    const onDocClick = (e: MouseEvent) => {
      if (dropRef.current && !dropRef.current.contains(e.target as Node)) {
        setResOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDocClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDocClick);
    };
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileOpen]);

  const handleItemEnter = (e: React.MouseEvent<HTMLElement>) => {
    const track = trackRef.current;
    if (!track) return;
    const tr = track.getBoundingClientRect();
    const r = e.currentTarget.getBoundingClientRect();
    setPill({ left: r.left - tr.left, width: r.width, opacity: 1 });
  };

  const handleTrackLeave = () => {
    setPill((p) => ({ ...p, opacity: 0 }));
  };

  const isResourceActive =
    activePath === "/guides" ||
    activePath === "/faq" ||
    activePath === "/blog" ||
    activePath === "/support" ||
    activePath === "/compare";

  return (
    <header className="rs-nav-wrap">
      <div className="rs-nav-blur" aria-hidden="true" />
      <div className="rs-nav-inner">
        <Link href="/" className="rs-brand" aria-label="CogniTara home">
          <span className="rs-brand-desktop">
            <CogniTaraLockup markSize={24} wordmarkHeight={15} />
          </span>
          <span className="rs-brand-mobile">
            <CogniTaraMark size={24} />
          </span>
        </Link>

        <nav className="rs-nav-center" aria-label="Primary">
          <div
            ref={trackRef}
            className="rs-nav-track"
            onMouseLeave={handleTrackLeave}
          >
            <div
              className="rs-nav-pill"
              aria-hidden="true"
              style={{
                width: `${pill.width}px`,
                transform: `translate3d(${pill.left}px, 0, 0)`,
                opacity: pill.opacity,
              }}
            />
            {PRIMARY_NAV_ITEMS.map((item) => {
              const isCurrent = item.href === activePath;
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  className={`rs-nav-link${isCurrent ? " is-current" : ""}`}
                  onMouseEnter={handleItemEnter}
                >
                  {item.label}
                </Link>
              );
            })}

            <div
              ref={dropRef}
              className="rs-nav-dropdown-wrap"
              data-open={resOpen ? "true" : "false"}
            >
              <button
                type="button"
                className={`rs-nav-link rs-nav-dropdown-trigger${isResourceActive ? " is-current" : ""}`}
                aria-expanded={resOpen}
                aria-haspopup="menu"
                onMouseEnter={handleItemEnter}
                onClick={() => setResOpen((v) => !v)}
              >
                <span>Resources</span>
                <svg
                  className="rs-nav-chevron"
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>

              {resOpen && (
                <div className="rs-nav-popover rs-nav-popover--grid" role="menu">
                  <div className="rs-pop-grid">
                    {RESOURCE_TILES.map((tile) => (
                      <Link
                        key={tile.href + tile.label}
                        href={tile.href}
                        role="menuitem"
                        className="rs-pop-tile"
                        onClick={() => setResOpen(false)}
                      >
                        <span className="rs-pop-tile-ico" style={{ color: tile.color }}>
                          <ResourceIcon kind={tile.icon} size={17} />
                        </span>
                        <span className="rs-pop-tile-label">{tile.label}</span>
                        <span className="rs-pop-tile-sub">{tile.sub}</span>
                      </Link>
                    ))}
                  </div>
                  <div className="rs-pop-foot">
                    <a
                      href="https://portal.cognitara.net"
                      role="menuitem"
                      className="rs-pop-foot-link"
                      onClick={() => setResOpen(false)}
                    >
                      <span>Online Portal</span>
                      <span className="rs-pop-foot-sub">portal.cognitara.net</span>
                    </a>
                    <Link
                      href="/signup"
                      role="menuitem"
                      className="rs-pop-foot-link"
                      onClick={() => setResOpen(false)}
                    >
                      <span>School Account</span>
                      <span className="rs-pop-foot-sub">Sign up or sign in</span>
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>
        </nav>

        <div className="rs-nav-actions">
          <Link href="/download" className="rs-nav-dl">
            Get CogniTara
          </Link>

          <button
            type="button"
            className="rs-mobile-toggle"
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((v) => !v)}
          >
            <ResurfMenuIcon size={20} />
          </button>
        </div>
      </div>

      {mobileOpen && (
        <>
          <div
            className="rs-mobile-backdrop"
            aria-hidden="true"
            onClick={() => setMobileOpen(false)}
          />
          <div className="rs-dark-menu" role="dialog" aria-modal="true" aria-label="Navigation menu">
            <div className="rs-dark-menu-head">
              <Link
                href="/"
                className="rs-dark-menu-brand"
                aria-label="CogniTara home"
                onClick={() => setMobileOpen(false)}
              >
                <CogniTaraMark size={22} />
              </Link>
              <button
                type="button"
                className="rs-dark-menu-close"
                aria-label="Close menu"
                onClick={() => setMobileOpen(false)}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>

            <div className="rs-dark-grid rs-dark-grid--primary">
              {PRIMARY_NAV_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rs-dark-cell rs-dark-cell--text"
                  onClick={() => setMobileOpen(false)}
                >
                  {item.label}
                </Link>
              ))}
            </div>

            <div className="rs-dark-section-hdr">Resources</div>

            <div className="rs-dark-grid rs-dark-grid--tiles">
              {RESOURCE_TILES.map((tile) => (
                <Link
                  key={tile.href + tile.label}
                  href={tile.href}
                  className="rs-dark-cell rs-dark-cell--tile"
                  onClick={() => setMobileOpen(false)}
                >
                  <span className="rs-dark-tile-ico" style={{ color: tile.color }}>
                    <ResourceIcon kind={tile.icon} size={19} />
                  </span>
                  <span className="rs-dark-tile-lbl">{tile.label}</span>
                </Link>
              ))}
            </div>

            <div className="rs-dark-section-hdr">Get CogniTara</div>

            <div className="rs-dark-grid rs-dark-grid--platforms">
              <Link
                href="/download"
                className="rs-dark-cell rs-dark-cell--platform"
                onClick={() => setMobileOpen(false)}
              >
                <span className="rs-dark-plat-ico" aria-hidden="true">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M3 4.75 10.75 3.6v7.65H3V4.75Zm9.25-1.35L21 2v9.25h-8.75V3.4ZM3 12.75h7.75v7.65L3 19.25v-6.5Zm9.25 0H21V22l-8.75-1.4v-7.85Z" />
                  </svg>
                </span>
                <span className="rs-dark-plat-text">
                  <span className="rs-dark-plat-title">Windows</span>
                  <span className="rs-dark-plat-sub">Download Studio</span>
                </span>
              </Link>

              <a
                href="https://portal.cognitara.net"
                className="rs-dark-cell rs-dark-cell--platform"
                onClick={() => setMobileOpen(false)}
              >
                <span className="rs-dark-plat-ico" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9.5" />
                    <path d="M2.5 12h19" />
                    <path d="M12 2.5a14.5 14.5 0 0 1 0 19 14.5 14.5 0 0 1 0-19Z" />
                  </svg>
                </span>
                <span className="rs-dark-plat-text">
                  <span className="rs-dark-plat-title">Online Portal</span>
                  <span className="rs-dark-plat-sub">portal.cognitara.net</span>
                </span>
              </a>

              <Link
                href="/signup"
                className="rs-dark-cell rs-dark-cell--platform"
                onClick={() => setMobileOpen(false)}
              >
                <span className="rs-dark-plat-ico" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 3 3 7.5 12 12l9-4.5L12 3Z" />
                    <path d="M6 10v5.5c0 1.4 2.7 3 6 3s6-1.6 6-3V10" />
                  </svg>
                </span>
                <span className="rs-dark-plat-text">
                  <span className="rs-dark-plat-title">School Account</span>
                  <span className="rs-dark-plat-sub">Create school ID</span>
                </span>
              </Link>

              <Link
                href="/signin"
                className="rs-dark-cell rs-dark-cell--platform"
                onClick={() => setMobileOpen(false)}
              >
                <div className="rs-dark-plat-top">
                  <span className="rs-dark-plat-ico" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="4" width="18" height="16" rx="3" />
                      <path d="m8 10 2.5 2L8 14" />
                      <path d="M13 14h3" />
                    </svg>
                  </span>
                  <span className="rs-dark-plat-mini" aria-hidden="true">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9 4.9 19.1" />
                    </svg>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="8" />
                      <path d="M12 8v8M8 12h8" />
                    </svg>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M12 2 20 6.5v11L12 22 4 17.5v-11L12 2Z" />
                    </svg>
                  </span>
                </div>
                <span className="rs-dark-plat-text">
                  <span className="rs-dark-plat-title">Cloud Dashboard</span>
                  <span className="rs-dark-plat-sub">Keys &amp; backups</span>
                </span>
              </Link>
            </div>
          </div>
        </>
      )}
    </header>
  );
}
