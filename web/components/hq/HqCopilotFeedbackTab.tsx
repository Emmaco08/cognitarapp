"use client";

import React, { useCallback, useEffect, useState } from "react";

export interface HqCopilotFeedbackRow {
  id: string;
  source_key: string;
  platform: "online" | "offline";
  school_id: string | null;
  school_name: string;
  actor_role: "teacher" | "admin";
  actor_name: string;
  thread_id: string;
  message_id: string;
  message_revision: number;
  feedback: "up" | "down";
  reasons_json: string[];
  comment: string;
  prompt_text: string;
  reply_markdown: string;
  tool_trace_json: Array<{ tool?: string; ok?: boolean }>;
  page_type: string;
  status: "new" | "reviewed" | "fixed" | "dismissed";
  hq_note: string;
  created_at: string;
  updated_at: string;
}

interface FeedbackSummary {
  total: number;
  likes: number;
  dislikes: number;
  helpful_pct: number;
  open_dislikes: number;
  with_reasons: number;
  top_reasons: Array<{ reason: string; count: number }>;
}

const REASON_LABELS: Record<string, string> = {
  wrong_answer: "Wrong or inaccurate answer",
  ignored_instructions: "Didn't follow instructions",
  forgot_context: "Forgot earlier context",
  tool_action_issue: "Wrong exam or action",
  incomplete: "Incomplete or cut off",
  formatting_math: "Formatting or math issue",
};

function labelForReason(code: string): string {
  return REASON_LABELS[code] || code.replace(/_/g, " ");
}

export function HqCopilotFeedbackTab({
  onToast,
  onRefreshOverview,
}: {
  onToast: (msg: string) => void;
  onRefreshOverview?: () => void;
}) {
  const [reports, setReports] = useState<HqCopilotFeedbackRow[]>([]);
  const [summary, setSummary] = useState<FeedbackSummary>({
    total: 0,
    likes: 0,
    dislikes: 0,
    helpful_pct: 0,
    open_dislikes: 0,
    with_reasons: 0,
    top_reasons: [],
  });
  const [feedbackFilter, setFeedbackFilter] = useState<"all" | "down" | "up">("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [platformFilter, setPlatformFilter] = useState<"all" | "online" | "offline">("all");
  const [reasonFilter, setReasonFilter] = useState<string>("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<HqCopilotFeedbackRow | null>(null);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (feedbackFilter !== "all") qs.set("feedback", feedbackFilter);
      if (statusFilter !== "all") qs.set("status", statusFilter);
      if (platformFilter !== "all") qs.set("platform", platformFilter);
      if (reasonFilter) qs.set("reason", reasonFilter);
      if (query.trim()) qs.set("q", query.trim());
      const url = `/api/v1/hq/copilot-feedback${qs.toString() ? `?${qs.toString()}` : ""}`;
      const res = await fetch(url, { credentials: "include" });
      const data = await res.json().catch(() => null);
      if (data?.ok) {
        setReports(Array.isArray(data.reports) ? data.reports : []);
        if (data.summary) setSummary(data.summary);
      }
    } finally {
      setLoading(false);
    }
  }, [feedbackFilter, statusFilter, platformFilter, reasonFilter, query]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  async function updateReport(id: string, status: string, hqNote?: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/v1/hq/copilot-feedback", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status, hq_note: hqNote }),
      }).then((r) => r.json());
      onToast(res?.message || (res?.ok ? "Updated." : "Update failed."));
      if (res?.ok && res.report) {
        setSelected(res.report);
        await loadReports();
        onRefreshOverview?.();
      }
    } finally {
      setBusy(false);
    }
  }

  async function deleteReport(id: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/hq/copilot-feedback?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "include",
      }).then((r) => r.json());
      onToast(res?.message || "Deleted.");
      if (res?.ok) {
        setSelected(null);
        await loadReports();
        onRefreshOverview?.();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="hq-head" style={{ marginBottom: 0 }}>
        <div>
          <h1>Copilot feedback</h1>
          <p>
            Likes, dislikes, and optional issue reasons reported by Teachers and School Admins across Online Cloud Portal
            and Offline Studio.
          </p>
        </div>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => void loadReports()}>
          Refresh
        </button>
      </div>

      <div className="hq-kpi-strip">
        <div className="hq-kpi">
          <span className="hq-kpi__lbl">Helpful rate</span>
          <span className="hq-kpi__val">{summary.helpful_pct}%</span>
          <span className="hq-kpi__sub">
            {summary.likes} likes · {summary.dislikes} dislikes ({summary.total} total)
          </span>
        </div>
        <div className="hq-kpi">
          <span className="hq-kpi__lbl">Open dislikes</span>
          <span className="hq-kpi__val">{summary.open_dislikes}</span>
          <span className="hq-kpi__sub">Awaiting HQ review</span>
        </div>
        <div className="hq-kpi">
          <span className="hq-kpi__lbl">With reason / note</span>
          <span className="hq-kpi__val">{summary.with_reasons}</span>
          <span className="hq-kpi__sub">Actionable dislike reports</span>
        </div>
        <div className="hq-kpi">
          <span className="hq-kpi__lbl">Top dislike reason</span>
          <span className="hq-kpi__val" style={{ fontSize: 16, lineHeight: 1.3 }}>
            {summary.top_reasons[0] ? labelForReason(summary.top_reasons[0].reason) : "None yet"}
          </span>
          <span className="hq-kpi__sub">
            {summary.top_reasons[0] ? `${summary.top_reasons[0].count} report(s)` : "No dislikes logged"}
          </span>
        </div>
      </div>

      {summary.top_reasons.length > 0 ? (
        <div className="card" style={{ padding: "12px 14px", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--ink-3)", marginRight: 4 }}>Top reasons:</span>
          {summary.top_reasons.map((item) => {
            const active = reasonFilter === item.reason;
            return (
              <button
                key={item.reason}
                type="button"
                className={`hq-chip ${active ? "is-active" : ""}`}
                onClick={() => {
                  setReasonFilter(active ? "" : item.reason);
                  if (!active) setFeedbackFilter("down");
                }}
              >
                {labelForReason(item.reason)} ({item.count})
              </button>
            );
          })}
          {reasonFilter ? (
            <button
              type="button"
              className="btn btn--ghost btn--xs"
              style={{ marginLeft: "auto" }}
              onClick={() => setReasonFilter("")}
            >
              Clear reason
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="hq-toolbar" style={{ flexWrap: "wrap", gap: 10 }}>
        <div className="hq-chips">
          {(
            [
              ["all", "All votes"],
              ["down", "Dislikes"],
              ["up", "Likes"],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              className={`hq-chip ${feedbackFilter === k ? "is-active" : ""}`}
              onClick={() => setFeedbackFilter(k)}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="hq-chips">
          {[
            ["all", "Any status"],
            ["new", "New"],
            ["reviewed", "Reviewed"],
            ["fixed", "Fixed"],
            ["dismissed", "Dismissed"],
          ].map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              className={`hq-chip ${statusFilter === k ? "is-active" : ""}`}
              onClick={() => setStatusFilter(k)}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="hq-chips">
          {(
            [
              ["all", "All apps"],
              ["online", "Online"],
              ["offline", "Offline"],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              className={`hq-chip ${platformFilter === k ? "is-active" : ""}`}
              onClick={() => setPlatformFilter(k)}
            >
              {lbl}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search school, prompt, or comment..."
          style={{
            marginLeft: "auto",
            minWidth: 220,
            padding: "6px 10px",
            borderRadius: 8,
            border: "1px solid var(--border)",
            background: "var(--surface)",
            color: "var(--ink)",
            fontSize: 12.5,
          }}
        />
      </div>

      <div className="hq-table-wrap">
        <table className="hq-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Vote</th>
              <th>School &amp; User</th>
              <th>Prompt &amp; Feedback</th>
              <th>Status</th>
              <th style={{ textAlign: "right" }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", padding: 30, color: "var(--ink-3)" }}>
                  Loading Copilot feedback...
                </td>
              </tr>
            ) : reports.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", padding: 36, color: "var(--ink-3)" }}>
                  No Copilot feedback reports match these filters.
                </td>
              </tr>
            ) : (
              reports.map((r) => {
                const reasons = Array.isArray(r.reasons_json) ? r.reasons_json : [];
                return (
                  <tr
                    key={r.id}
                    className="is-clickable"
                    onClick={() => {
                      setSelected(r);
                      setNote(r.hq_note || "");
                    }}
                  >
                    <td className="tnum" style={{ fontSize: 12, whiteSpace: "nowrap" }}>
                      <div>
                        {new Date(r.created_at).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}
                      </div>
                      <div className="mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>
                        {r.platform} · r{r.message_revision || 1}
                      </div>
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <span className={`status-txt ${r.feedback === "up" ? "status-txt--ok" : "status-txt--bad"}`}>
                        {r.feedback === "up" ? "Helpful" : "Disliked"}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{r.school_name || "Unknown School"}</div>
                      <div style={{ fontSize: 11.5, color: "var(--ink-3)" }}>
                        {r.actor_name || r.actor_role} ({r.actor_role})
                      </div>
                    </td>
                    <td>
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: 13,
                          maxWidth: 380,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {r.prompt_text || "(No prompt captured)"}
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: "var(--ink-2)",
                          maxWidth: 380,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          marginTop: 2,
                        }}
                      >
                        {reasons.length
                          ? reasons.map(labelForReason).join(" · ")
                          : r.comment
                            ? r.comment
                            : r.feedback === "down"
                              ? "Disliked (no optional reason)"
                              : "Marked helpful"}
                      </div>
                    </td>
                    <td>
                      <span
                        className={`status-txt ${
                          r.status === "fixed"
                            ? "status-txt--ok"
                            : r.status === "new" && r.feedback === "down"
                              ? "status-txt--bad"
                              : "status-txt--warn"
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <button
                        type="button"
                        className="btn btn--ghost btn--xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelected(r);
                          setNote(r.hq_note || "");
                        }}
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {selected ? (
        <div className="drawer-bg" onClick={() => setSelected(null)}>
          <div
            className="drawer-panel"
            onClick={(e) => e.stopPropagation()}
            style={{ display: "grid", gap: 16, alignContent: "start" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <span className={`status-txt ${selected.feedback === "up" ? "status-txt--ok" : "status-txt--bad"}`}>
                    {selected.feedback === "up" ? "Helpful" : "Disliked"}
                  </span>
                  <span className="mono" style={{ fontSize: 11.5, color: "var(--ink-3)" }}>
                    {selected.platform} · rev {selected.message_revision || 1}
                    {selected.page_type ? ` · ${selected.page_type}` : ""}
                  </span>
                </div>
                <h2 style={{ margin: 0, fontSize: 17 }}>{selected.school_name || "Unknown School"}</h2>
                <div style={{ fontSize: 12.5, color: "var(--ink-3)", marginTop: 3 }}>
                  {selected.actor_name || selected.actor_role} ({selected.actor_role}) ·{" "}
                  {new Date(selected.created_at).toLocaleString()}
                </div>
              </div>
              <button type="button" className="btn btn--ghost btn--xs" onClick={() => setSelected(null)}>
                Close
              </button>
            </div>

            {selected.feedback === "down" ? (
              <div className="hq-section-block">
                <h3>Why they disliked it</h3>
                {Array.isArray(selected.reasons_json) && selected.reasons_json.length > 0 ? (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: selected.comment ? 10 : 0 }}>
                    {selected.reasons_json.map((code) => (
                      <span
                        key={code}
                        style={{
                          padding: "4px 9px",
                          borderRadius: 999,
                          fontSize: 12,
                          fontWeight: 600,
                          border: "1px solid var(--border)",
                          background: "var(--bg-2)",
                          color: "var(--ink)",
                        }}
                      >
                        {labelForReason(code)}
                      </span>
                    ))}
                  </div>
                ) : null}
                {selected.comment ? (
                  <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, whiteSpace: "pre-wrap", color: "var(--ink)" }}>
                    {selected.comment}
                  </p>
                ) : !selected.reasons_json?.length ? (
                  <p style={{ margin: 0, fontSize: 13, color: "var(--ink-3)" }}>
                    User skipped the optional reason prompt.
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="hq-section-block">
              <h3>User prompt</h3>
              <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, whiteSpace: "pre-wrap", color: "var(--ink)" }}>
                {selected.prompt_text || "(Empty prompt)"}
              </p>
            </div>

            <div className="hq-section-block">
              <h3>Copilot reply</h3>
              <pre
                style={{
                  margin: 0,
                  padding: 12,
                  borderRadius: 8,
                  background: "var(--bg-2)",
                  border: "1px solid var(--border)",
                  fontSize: 12.5,
                  lineHeight: 1.55,
                  maxHeight: 240,
                  overflow: "auto",
                  whiteSpace: "pre-wrap",
                  fontFamily: "inherit",
                  color: "var(--ink)",
                }}
              >
                {selected.reply_markdown || "(No reply stored)"}
              </pre>
            </div>

            {Array.isArray(selected.tool_trace_json) && selected.tool_trace_json.length > 0 ? (
              <div className="hq-section-block">
                <h3>Tool trace</h3>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {selected.tool_trace_json.map((t, idx) => (
                    <span
                      key={`${t.tool || "tool"}-${idx}`}
                      className="mono"
                      style={{
                        padding: "3px 8px",
                        borderRadius: 6,
                        fontSize: 11.5,
                        border: "1px solid var(--border)",
                        background: "var(--bg-2)",
                      }}
                    >
                      {t.tool || "tool"}: {t.ok === false ? "err" : "ok"}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="field">
              <label htmlFor="copFbHqNote">Internal HQ note</label>
              <textarea
                id="copFbHqNote"
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Prompt fix, tool adjustment, or release note..."
              />
            </div>

            <div className="hq-btn-row" style={{ flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                disabled={busy}
                onClick={() => void updateReport(selected.id, "reviewed", note)}
              >
                Mark Reviewed
              </button>
              <button
                type="button"
                className="btn btn--primary btn--sm"
                disabled={busy}
                onClick={() => void updateReport(selected.id, "fixed", note)}
              >
                Mark Fixed
              </button>
              <button
                type="button"
                className="btn btn--outline btn--sm"
                disabled={busy}
                onClick={() => void updateReport(selected.id, "dismissed", note)}
              >
                Dismiss
              </button>
              <button
                type="button"
                className="btn btn--danger btn--sm"
                style={{ marginLeft: "auto" }}
                disabled={busy}
                onClick={() => void deleteReport(selected.id)}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
