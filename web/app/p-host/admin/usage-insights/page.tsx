"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AdminShell, OfflineSchoolMeta, showCtToast } from "@/components/portal/OfflineShell";

interface UsageFeatureItem {
  feature_key: string;
  label: string;
  category: string;
  audience_role: string;
  description: string;
  href: string;
  hit_count?: number;
  error_count?: number;
  error_rate_pct?: number;
  unique_actors?: number;
  share_pct?: number;
}

interface UsageInsightsReport {
  window_days: number;
  surface_filter: string;
  total_features: number;
  active_features_count: number;
  rarely_used_count: number;
  unused_features_count: number;
  adoption_pct: number;
  total_hits: number;
  total_errors: number;
  overall_error_rate_pct: number;
  unique_actors_total: number;
  active_days: number;
  instances_count: number;
  peak_hour: { hour: string; label: string; hits: number };
  top_features: UsageFeatureItem[];
  rarely_used_features: UsageFeatureItem[];
  unused_features: UsageFeatureItem[];
  unused_by_group: Record<string, UsageFeatureItem[]>;
  role_breakdown: Record<string, { hits: number; share_pct: number }>;
  device_mix: Record<string, number>;
  device_mix_pct: Record<string, number>;
  surface_breakdown: Record<string, number>;
  surface_pct: Record<string, number>;
  peak_hours: Array<{ hour: string; label: string; hits: number }>;
  reliability_alerts: Array<{ feature_key: string; label: string; detail: string }>;
  recommendations: string[];
}

export default function AdminUsageInsightsPage() {
  const [school, setSchool] = useState<OfflineSchoolMeta | null>(null);
  const [username, setUsername] = useState("Administrator");
  const [windowDays, setWindowDays] = useState<number>(30);
  const [surface, setSurface] = useState<"all" | "offline" | "online">("all");
  const [loading, setLoading] = useState(true);
  const [report, setReport] = useState<UsageInsightsReport | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [meRes, repRes] = await Promise.all([
        fetch("/api/v1/portal/auth/me", { credentials: "include" }).then((r) => r.json()).catch(() => null),
        fetch(`/api/v1/portal/usage-insights?window=${windowDays}&surface=${surface}`, { credentials: "include" })
          .then((r) => r.json())
          .catch(() => null),
      ]);
      if (meRes?.ok) {
        if (meRes.school) setSchool(meRes.school);
        if (meRes.user?.username) setUsername(meRes.user.username);
      }
      if (repRes?.ok && repRes.report) {
        setReport(repRes.report);
      } else {
        showCtToast(repRes?.message || "Could not load usage insights.", "bad");
      }
    } finally {
      setLoading(false);
    }
  }, [windowDays, surface]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const maxHits = report?.top_features?.[0]?.hit_count || 1;
  const maxHourHits = Math.max(1, ...(report?.peak_hours || []).map((h) => h.hits));

  return (
    <AdminShell
      active="usage_insights"
      crumb="Usage & Adoption"
      parentHref="/admin/school-analytics"
      parentLabel="Analytics"
      school={school}
      username={username}
    >
      <header className="tc-head">
        <div className="tc-head__txt">
          <h1>Usage &amp; Adoption Intelligence</h1>
          <p>
            Automatic, privacy-safe analysis of how staff and students use CogniTara across Offline Studio and Online Portal without surveys.
          </p>
        </div>
        <div className="tc-head__actions">
          <button type="button" className="tc-btn tc-btn--secondary" onClick={() => window.print()}>
            Print Executive Report
          </button>
          <Link href="/admin/school-analytics" className="tc-btn tc-btn--secondary">
            School Analytics
          </Link>
        </div>
      </header>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <div style={{ display: "inline-flex", padding: 3, borderRadius: 9, background: "var(--tc-surface-2)", border: "1px solid var(--tc-line-2)", gap: 2 }}>
          {[
            { val: 7, lbl: "Last 7 Days" },
            { val: 30, lbl: "Last 30 Days" },
            { val: 90, lbl: "Last 90 Days" },
            { val: 0, lbl: "All Time" },
          ].map((opt) => (
            <button
              key={opt.val}
              type="button"
              onClick={() => setWindowDays(opt.val)}
              style={{
                border: 0,
                background: windowDays === opt.val ? "var(--tc-surface)" : "transparent",
                color: windowDays === opt.val ? "var(--tc-ink)" : "var(--tc-ink-3)",
                fontSize: 12,
                fontWeight: 600,
                padding: "5px 11px",
                borderRadius: 7,
                cursor: "pointer",
              }}
            >
              {opt.lbl}
            </button>
          ))}
        </div>

        <div style={{ display: "inline-flex", padding: 3, borderRadius: 9, background: "var(--tc-surface-2)", border: "1px solid var(--tc-line-2)", gap: 2 }}>
          {(["all", "offline", "online"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSurface(s)}
              style={{
                border: 0,
                background: surface === s ? "var(--tc-surface)" : "transparent",
                color: surface === s ? "var(--tc-ink)" : "var(--tc-ink-3)",
                fontSize: 12,
                fontWeight: 600,
                padding: "5px 11px",
                borderRadius: 7,
                cursor: "pointer",
              }}
            >
              {s === "all" ? "All Surfaces" : s === "offline" ? "Offline Studio" : "Online Portal"}
            </button>
          ))}
        </div>
      </div>

      {loading && !report ? (
        <div className="ct-card" style={{ padding: 28, textAlign: "center", color: "var(--tc-ink-3)" }}>
          Computing automatic adoption insights...
        </div>
      ) : report ? (
        <>
          <section className="tc-kpi-strip ad-kpi-4" aria-label="Usage overview">
            <div className="tc-kpi">
              <span className="tc-kpi__label">Platform Adoption</span>
              <strong className="tc-kpi__val">{report.adoption_pct}%</strong>
              <span className="tc-kpi__meta">
                {report.active_features_count} of {report.total_features} modules active
              </span>
            </div>
            <div className="tc-kpi">
              <span className="tc-kpi__label">Tracked Actions</span>
              <strong className="tc-kpi__val">{report.total_hits.toLocaleString()}</strong>
              <span className="tc-kpi__meta">Across {report.active_days} active day(s)</span>
            </div>
            <div className="tc-kpi">
              <span className="tc-kpi__label">Active Staff &amp; Students</span>
              <strong className="tc-kpi__val">{report.unique_actors_total}</strong>
              <span className="tc-kpi__meta">Anonymous hashed sessions</span>
            </div>
            <div className="tc-kpi">
              <span className="tc-kpi__label">Unused Features</span>
              <strong className="tc-kpi__val">{report.unused_features_count}</strong>
              <span className="tc-kpi__meta">{report.rarely_used_count} tried 1 to 3 times</span>
            </div>
          </section>

          {report.reliability_alerts.length > 0 ? (
            <section className="ct-card" style={{ marginTop: 18, padding: 18, borderColor: "rgba(239,68,68,0.4)" }}>
              <h2 style={{ margin: "0 0 10px", fontSize: 15.5 }}>Reliability Alerts</h2>
              <div style={{ display: "grid", gap: 8 }}>
                {report.reliability_alerts.map((a) => (
                  <div
                    key={a.feature_key}
                    style={{
                      padding: "10px 12px",
                      borderRadius: 9,
                      background: "var(--tc-surface-2)",
                      fontSize: 13,
                    }}
                  >
                    <strong>{a.label}:</strong> {a.detail}
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 18, marginTop: 18 }}>
            <section className="ct-card" style={{ padding: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, gap: 8 }}>
                <h2 style={{ margin: 0, fontSize: 15.5 }}>Most Used Features</h2>
                <span style={{ fontSize: 11.5, color: "var(--tc-ink-3)" }}>
                  Peak: {report.peak_hour?.label || "9 AM"} ({report.peak_hour?.hits || 0})
                </span>
              </div>
              {report.top_features.length === 0 ? (
                <p style={{ fontSize: 13, color: "var(--tc-ink-3)" }}>No module activity logged in this window yet.</p>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {report.top_features.slice(0, 12).map((feat) => (
                    <div key={feat.feature_key} style={{ borderBottom: "1px solid var(--tc-line)", paddingBottom: 10 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13 }}>
                        <strong>{feat.label}</strong>
                        <span style={{ fontFamily: "var(--ct-mono, monospace)", fontSize: 12, color: "var(--tc-ink-2)" }}>
                          {feat.hit_count} hits · {feat.unique_actors} user(s) · {feat.share_pct}%
                        </span>
                      </div>
                      <div style={{ height: 6, borderRadius: 99, background: "var(--tc-surface-2)", marginTop: 6, overflow: "hidden" }}>
                        <div
                          style={{
                            height: "100%",
                            width: `${Math.min(100, Math.round(((feat.hit_count || 0) / maxHits) * 100))}%`,
                            background: "var(--tc-ink)",
                            borderRadius: 99,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <div style={{ display: "grid", gap: 18, alignContent: "start" }}>
              <section className="ct-card" style={{ padding: 18 }}>
                <h2 style={{ margin: "0 0 10px", fontSize: 15.5 }}>Automatic Recommendations</h2>
                <div style={{ display: "grid", gap: 8 }}>
                  {report.recommendations.map((rec, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: "10px 12px",
                        borderRadius: 9,
                        background: "var(--tc-surface-2)",
                        border: "1px solid var(--tc-line)",
                        fontSize: 13,
                        lineHeight: 1.5,
                      }}
                    >
                      {rec}
                    </div>
                  ))}
                </div>
              </section>

              <section className="ct-card" style={{ padding: 18 }}>
                <h2 style={{ margin: "0 0 10px", fontSize: 15.5 }}>Role, Surface &amp; Device Mix</h2>
                <div style={{ display: "grid", gap: 8, fontSize: 12.5 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <span style={{ color: "var(--tc-ink-2)" }}>Role Share</span>
                    <span style={{ fontFamily: "var(--ct-mono, monospace)" }}>
                      Admin {report.role_breakdown.admin?.share_pct || 0}% · Teacher {report.role_breakdown.teacher?.share_pct || 0}% · Student{" "}
                      {report.role_breakdown.student?.share_pct || 0}%
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <span style={{ color: "var(--tc-ink-2)" }}>Surface Split</span>
                    <span style={{ fontFamily: "var(--ct-mono, monospace)" }}>
                      Offline {report.surface_pct.offline || 0}% · Online {report.surface_pct.online || 0}%
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <span style={{ color: "var(--tc-ink-2)" }}>Device Class</span>
                    <span style={{ fontFamily: "var(--ct-mono, monospace)" }}>
                      Desktop {report.device_mix_pct.desktop || 0}% · Mobile {report.device_mix_pct.mobile || 0}% · Tablet{" "}
                      {report.device_mix_pct.tablet || 0}%
                    </span>
                  </div>
                </div>
              </section>
            </div>
          </div>

          <section className="ct-card" style={{ marginTop: 18, padding: 18 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h2 style={{ margin: 0, fontSize: 15.5 }}>Peak Activity Hours (UTC)</h2>
              <span style={{ fontSize: 12, color: "var(--tc-ink-3)" }}>
                Busiest: {report.peak_hour?.label || "9 AM"}
              </span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(24, minmax(0, 1fr))", gap: 4, alignItems: "end", height: 92 }}>
              {report.peak_hours.map((h, idx) => (
                <div
                  key={h.hour}
                  title={`${h.label}: ${h.hits} actions`}
                  style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, height: "100%", justifyContent: "flex-end" }}
                >
                  <div
                    style={{
                      width: "100%",
                      height: `${Math.round((h.hits / maxHourHits) * 66) + 3}px`,
                      borderRadius: "4px 4px 2px 2px",
                      background: "var(--tc-ink)",
                      opacity: 0.82,
                    }}
                  />
                  <span style={{ fontSize: 9, fontFamily: "var(--ct-mono, monospace)", color: "var(--tc-ink-3)" }}>
                    {idx % 3 === 0 ? h.hour : ""}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="ct-card" style={{ marginTop: 18, padding: 18 }}>
            <h2 style={{ margin: "0 0 6px", fontSize: 15.5 }}>Unused Features ({report.unused_features_count})</h2>
            <p style={{ margin: "0 0 14px", fontSize: 12.5, color: "var(--tc-ink-3)" }}>
              Capabilities registered in CogniTara with zero recorded usage in this period.
            </p>
            {Object.entries(report.unused_by_group).map(([grp, items]) => (
              <div key={grp} style={{ marginTop: 14 }}>
                <h3 style={{ margin: "0 0 8px", fontSize: 12.5, textTransform: "uppercase", letterSpacing: "0.04em", color: "var(--tc-ink-2)" }}>
                  {grp} ({items.length})
                </h3>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 10 }}>
                  {items.map((item) => (
                    <div
                      key={item.feature_key}
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        border: "1px solid var(--tc-line)",
                        background: "var(--tc-surface-2)",
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <div>
                        <strong style={{ fontSize: 13 }}>{item.label}</strong>
                        <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--tc-ink-2)", lineHeight: 1.45 }}>
                          {item.description}
                        </p>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5 }}>
                        <span style={{ color: "var(--tc-ink-3)" }}>{item.audience_role.replace("_", " ")}</span>
                        <Link href={item.href} style={{ fontWeight: 600, textDecoration: "underline", color: "var(--tc-ink)" }}>
                          Open module
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </section>
        </>
      ) : null}
    </AdminShell>
  );
}
