"use client";

import React, { useCallback, useEffect, useState } from "react";

export interface HqErrorReportRow {
  id: string;
  school_id: string | null;
  school_name: string;
  school_email: string;
  category: string;
  subject: string;
  description: string;
  app_version: string;
  os_info: string;
  diagnostics_json: Record<string, unknown>;
  status: "new" | "investigating" | "resolved" | "dismissed";
  hq_note: string;
  created_at: string;
  updated_at: string;
}

export function HqErrorReportsTab({ onToast }: { onToast: (msg: string) => void }) {
  const [reports, setReports] = useState<HqErrorReportRow[]>([]);
  const [summary, setSummary] = useState({ total: 0, open_new: 0, investigating: 0, resolved: 0 });
  const [filter, setFilter] = useState<string>("all");
  const [selected, setSelected] = useState<HqErrorReportRow | null>(null);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const qs = filter !== "all" ? `?status=${encodeURIComponent(filter)}` : "";
      const res = await fetch(`/api/v1/hq/error-reports${qs}`, { credentials: "include" });
      const data = await res.json().catch(() => null);
      if (data?.ok) {
        setReports(data.reports || []);
        if (data.summary) setSummary(data.summary);
      }
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  async function updateReport(id: string, status: string, hqNote?: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/v1/hq/error-reports", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status, hq_note: hqNote }),
      }).then((r) => r.json());
      onToast(res?.message || (res?.ok ? "Updated." : "Update failed."));
      if (res?.ok && res.report) {
        setSelected(res.report);
        await loadReports();
      }
    } finally {
      setBusy(false);
    }
  }

  async function deleteReport(id: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/hq/error-reports?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "include",
      }).then((r) => r.json());
      onToast(res?.message || "Deleted.");
      if (res?.ok) {
        setSelected(null);
        await loadReports();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="hq-head" style={{ marginBottom: 0 }}>
        <div>
          <h1>Desktop error reports</h1>
          <p>Bug reports and diagnostic logs sent directly from CogniTara Studio Desktop Settings.</p>
        </div>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => void loadReports()}>
          Refresh
        </button>
      </div>

      <div className="hq-kpi-strip">
        <div className="hq-kpi">
          <span className="hq-kpi__lbl">Total reports</span>
          <span className="hq-kpi__val">{summary.total}</span>
          <span className="hq-kpi__sub">Submitted from desktop</span>
        </div>
        <div className="hq-kpi">
          <span className="hq-kpi__lbl">New / unread</span>
          <span className="hq-kpi__val">{summary.open_new}</span>
          <span className="hq-kpi__sub">Awaiting triage</span>
        </div>
        <div className="hq-kpi">
          <span className="hq-kpi__lbl">Investigating</span>
          <span className="hq-kpi__val">{summary.investigating}</span>
          <span className="hq-kpi__sub">In progress</span>
        </div>
        <div className="hq-kpi">
          <span className="hq-kpi__lbl">Resolved</span>
          <span className="hq-kpi__val">{summary.resolved}</span>
          <span className="hq-kpi__sub">Fixed and closed</span>
        </div>
      </div>

      <div className="hq-toolbar">
        <div className="hq-chips">
          {[
            ["all", "All"],
            ["new", "New"],
            ["investigating", "Investigating"],
            ["resolved", "Resolved"],
            ["dismissed", "Dismissed"],
          ].map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              className={`hq-chip ${filter === k ? "is-active" : ""}`}
              onClick={() => setFilter(k)}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="hq-table-wrap">
        <table className="hq-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>School</th>
              <th>Category &amp; Subject</th>
              <th>Version</th>
              <th>Status</th>
              <th style={{ textAlign: "right" }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", padding: 30, color: "var(--ink-3)" }}>
                  Loading error reports...
                </td>
              </tr>
            ) : reports.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", padding: 36, color: "var(--ink-3)" }}>
                  No error reports in this view.
                </td>
              </tr>
            ) : (
              reports.map((r) => (
                <tr key={r.id}>
                  <td className="tnum" style={{ fontSize: 12, whiteSpace: "nowrap" }}>
                    {new Date(r.created_at).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}
                  </td>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{r.school_name || "Unknown School"}</div>
                    <div className="mono" style={{ fontSize: 11.5, color: "var(--ink-3)" }}>{r.school_email || "-"}</div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{r.subject}</div>
                    <div style={{ fontSize: 12, color: "var(--ink-2)", maxWidth: 360, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      [{r.category}] {r.description}
                    </div>
                  </td>
                  <td className="mono" style={{ fontSize: 12 }}>
                    {r.app_version || "-"}
                  </td>
                  <td>
                    <span className={`status-txt ${r.status === "resolved" ? "status-txt--ok" : r.status === "new" ? "status-txt--bad" : "status-txt--warn"}`}>
                      {r.status}
                    </span>
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <button
                      type="button"
                      className="btn btn--ghost btn--xs"
                      onClick={() => {
                        setSelected(r);
                        setNote(r.hq_note || "");
                      }}
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {selected ? (
        <div className="drawer-bg" onClick={() => setSelected(null)}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()} style={{ display: "grid", gap: 16, alignContent: "start" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 18 }}>{selected.subject}</h2>
                <div style={{ fontSize: 12.5, color: "var(--ink-3)", marginTop: 4 }}>
                  {selected.school_name} · {selected.school_email || "No email"} · v{selected.app_version || "?"} · {selected.os_info || "Unknown OS"}
                </div>
              </div>
              <button type="button" className="btn btn--ghost btn--xs" onClick={() => setSelected(null)}>
                Close
              </button>
            </div>

            <div className="hq-section-block">
              <h3>Issue description</h3>
              <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6, whiteSpace: "pre-wrap", color: "var(--ink)" }}>
                {selected.description}
              </p>
            </div>

            {selected.diagnostics_json && Object.keys(selected.diagnostics_json).length > 0 ? (
              <div className="hq-section-block">
                <h3>Attached diagnostics</h3>
                <pre
                  className="mono"
                  style={{
                    margin: 0,
                    padding: 12,
                    borderRadius: 8,
                    background: "var(--bg-2)",
                    border: "1px solid var(--border)",
                    fontSize: 11.5,
                    maxHeight: 220,
                    overflow: "auto",
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {JSON.stringify(selected.diagnostics_json, null, 2)}
                </pre>
              </div>
            ) : null}

            <div className="field">
              <label htmlFor="errHqNote">Internal HQ note</label>
              <textarea
                id="errHqNote"
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Root cause, commit fix, or follow-up notes..."
              />
            </div>

            <div className="hq-btn-row" style={{ flexWrap: "wrap" }}>
              <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => void updateReport(selected.id, "investigating", note)}>
                Mark Investigating
              </button>
              <button type="button" className="btn btn--primary btn--sm" disabled={busy} onClick={() => void updateReport(selected.id, "resolved", note)}>
                Mark Resolved
              </button>
              <button type="button" className="btn btn--outline btn--sm" disabled={busy} onClick={() => void updateReport(selected.id, "dismissed", note)}>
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
