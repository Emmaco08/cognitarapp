"use client";

import Link from "next/link";
import { useMemo } from "react";
import type { RoadmapItem, RoadmapStatus } from "@/lib/site-content";

type DisplayGroupKey = "in_progress" | "planned" | "exploring";

const GROUP_META: Record<
  DisplayGroupKey,
  { label: string; color: string }
> = {
  in_progress: { label: "In progress", color: "#D97706" },
  planned: { label: "Planned", color: "#7C3AED" },
  exploring: { label: "To do", color: "#8C8A85" },
};

const DISPLAY_ORDER: DisplayGroupKey[] = ["in_progress", "planned", "exploring"];

function StatusIcon({ status }: { status: DisplayGroupKey }) {
  if (status === "in_progress") {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.9" />
        <path d="M12 3.5a8.5 8.5 0 0 1 0 17V3.5Z" fill="currentColor" />
      </svg>
    );
  }
  if (status === "planned") {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.9" />
        <path d="M12 12V3.5A8.5 8.5 0 0 1 20.5 12H12Z" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r="8.5"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeDasharray="3.6 3.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function RoadmapClient({
  items,
}: {
  items: RoadmapItem[];
  supportEmail: string;
}) {
  const sections = useMemo(() => {
    const byStatus: Record<RoadmapStatus, RoadmapItem[]> = {
      in_progress: [],
      planned: [],
      exploring: [],
      shipped: [],
    };
    for (const it of items) {
      if (byStatus[it.status]) byStatus[it.status].push(it);
    }
    return DISPLAY_ORDER.map((key) => ({
      key,
      label: GROUP_META[key].label,
      color: GROUP_META[key].color,
      rows: byStatus[key],
    })).filter((sec) => sec.rows.length > 0);
  }, [items]);

  return (
    <>
      <div className="rs-rm-board">
        {sections.map((sec, sIdx) => (
          <section
            key={sec.key}
            className="rs-rm-section rs-blur-in"
            style={{ ["--d" as string]: `${140 + sIdx * 60}ms` }}
            aria-label={sec.label}
          >
            <h2 className="rs-rm-status-heading" style={{ color: sec.color }}>
              <StatusIcon status={sec.key} />
              <span>{sec.label}</span>
            </h2>

            <div className="rs-rm-items">
              {sec.rows.map((item) => (
                <article key={item.id} id={item.id} className="rs-rm-item">
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="rs-rm-disclaimer rs-blur-in" style={{ ["--d" as string]: "360ms" }}>
        <p>
          This is a high-level feature roadmap, not a complete backlog. Smaller improvements, school
          requests, and bug fixes may not appear here, and priorities may change.
        </p>
        <p className="rs-rm-disclaimer-sub">
          Shipped work appears in <Link href="/changelogs">Updates</Link>.
        </p>
      </div>
    </>
  );
}
