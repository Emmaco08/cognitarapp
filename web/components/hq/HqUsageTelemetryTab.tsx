"use client";

import React, { useCallback, useEffect, useState } from "react";

interface HqFeatureTelemetryRow {
  feature_key: string;
  label: string;
  category: string;
  audience_role: string;
  description: string;
  reporting_schools_using: number;
  adoption_pct_of_reporting_schools: number;
  total_hits: number;
  offline_hits: number;
  online_hits: number;
  error_count: number;
  error_rate_pct: number;
}

interface HqSchoolAdoptionRow {
  school_id: string;
  school_name: string;
  active_features_count: number;
  total_features: number;
  adoption_pct: number;
  total_hits: number;
  offline_hits: number;
  online_hits: number;
  last_reported_at: string;
}

interface HqUsageTelemetryReport {
  window_days: number;
  generated_at: string;
  reporting_schools_count: number;
  total_active_schools_count: number;
  reporting_coverage_label: string;
  total_features: number;
  adopted_features_count: number;
  zero_adoption_count: number;
  total_hits: number;
  total_errors: number;
  surface_breakdown: { offline: number; online: number };
  surface_pct: { offline: number; online: number };
  device_mix: { desktop: number; mobile: number; tablet: number };
  device_mix_pct: { desktop: number; mobile: number; tablet: number };
  top_features: HqFeatureTelemetryRow[];
  zero_adoption_features: HqFeatureTelemetryRow[];
  school_leaderboard: HqSchoolAdoptionRow[];
}

export function HqUsageTelemetryTab({ onToast }: { onToast: (msg: string) => void }) {
  const [windowDays, setWindowDays] = useState<number>(30);
  const [loading, setLoading] = useState(true);
  const [report, setReport] = useState<HqUsageTelemetryReport | null>(null);

  const loadTelemetry = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/hq/usage-telemetry?window=${windowDays}`, {
        credentials: "include",
      });
      const data = await res.json().catch(() => null);
      if (data?.ok && data.report) {
        setReport(data.report);
      } else {
        onToast(data?.message || "Could not load usage telemetry.");
      }
    } finally {
      setLoading(false);
    }
  }, [windowDays, onToast]);

  useEffect(() => {
    void loadTelemetry();
  }, [loadTelemetry]);

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <div className="hq-head" style={{ marginBottom: 0 }}>
        <div>
          <h1>Usage telemetry</h1>
          <p>
            Automatic cross-school product adoption across Offline Desktop Studio and Online Portal.
            Percentages are computed against reporting schools on v2.21+ so upgrades stay accurate.
          </p>
        </div>
        <div className="hq-btn-row" style={{ flexWrap: "wrap" }}>
          {[
            { val: 7, lbl: "7d" },
            { val: 30, lbl: "30d" },
            { val: 90, lbl: "90d" },
            { val: 0, lbl: "All" },
          ].map((opt) => (
            <button
              key={opt.val}
              type="button"
              className={`btn btn--sm ${windowDays === opt.val ? "btn--primary" : "btn--ghost"}`}
              onClick={() => setWindowDays(opt.val)}
            >
              {opt.lbl}
            </button>
          ))}
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => void loadTelemetry()}>
            Refresh
          </button>
        </div>
      </div>

      {loading && !report ? (
        <section className="card" style={{ padding: 28, textAlign: "center", color: "var(--ink-3)" }}>
          Loading cross-school usage telemetry...
        </section>
      ) : report ? (
        <>
          <div className="hq-kpi-strip">
            <div className="hq-kpi">
              <span className="hq-kpi__lbl">Reporting / Active Schools</span>
              <span className="hq-kpi__val">{report.reporting_coverage_label}</span>
              <span className="hq-kpi__sub">Schools reporting on v2.21+</span>
            </div>
            <div className="hq-kpi">
              <span className="hq-kpi__lbl">Tracked Interactions</span>
              <span className="hq-kpi__val">{report.total_hits.toLocaleString()}</span>
              <span className="hq-kpi__sub">
                Offline {report.surface_pct.offline}% · Online {report.surface_pct.online}%
              </span>
            </div>
            <div className="hq-kpi">
              <span className="hq-kpi__lbl">Adopted Features</span>
              <span className="hq-kpi__val">
                {report.adopted_features_count} / {report.total_features}
              </span>
              <span className="hq-kpi__sub">{report.zero_adoption_count} zero-adoption module(s)</span>
            </div>
            <div className="hq-kpi">
              <span className="hq-kpi__lbl">Device Mix</span>
              <span className="hq-kpi__val">{report.device_mix_pct.desktop}%</span>
              <span className="hq-kpi__sub">
                Desktop · Mobile {report.device_mix_pct.mobile}% · Tablet {report.device_mix_pct.tablet}%
              </span>
            </div>
          </div>

          <div className="hq-grid2">
            <section className="card">
              <div className="hq-toolbar" style={{ marginBottom: 10 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 15.5 }}>Feature Adoption (% of Reporting Schools v2.21+)</h2>
                  <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--ink-3)" }}>
                    Ranked by school reach and total activity across {report.reporting_schools_count} reporting school(s).
                  </p>
                </div>
              </div>
              <div className="hq-table-wrap">
                <table className="hq-table">
                  <thead>
                    <tr>
                      <th>Feature</th>
                      <th>% of Reporting Schools (v2.21+)</th>
                      <th>Hits</th>
                      <th>Offline / Online</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.top_features.length === 0 ? (
                      <tr>
                        <td colSpan={4} style={{ textAlign: "center", padding: 24, color: "var(--ink-3)" }}>
                          No v2.21+ telemetry rollups received in this window yet.
                        </td>
                      </tr>
                    ) : (
                      report.top_features.map((f) => (
                        <tr key={f.feature_key}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{f.label}</div>
                            <div style={{ fontSize: 11, color: "var(--ink-3)" }}>{f.category}</div>
                          </td>
                          <td className="mono">
                            <strong>{f.adoption_pct_of_reporting_schools}%</strong>{" "}
                            <span style={{ color: "var(--ink-3)" }}>({f.reporting_schools_using})</span>
                          </td>
                          <td className="mono">{f.total_hits.toLocaleString()}</td>
                          <td className="mono" style={{ fontSize: 11.5, color: "var(--ink-2)" }}>
                            {f.offline_hits.toLocaleString()} / {f.online_hits.toLocaleString()}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="card">
              <div className="hq-toolbar" style={{ marginBottom: 10 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 15.5 }}>Zero-Adoption Alerts ({report.zero_adoption_count})</h2>
                  <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--ink-3)" }}>
                    Registered modules with zero recorded usage across all reporting schools in this window.
                  </p>
                </div>
              </div>
              {report.zero_adoption_features.length === 0 ? (
                <p style={{ fontSize: 13, color: "var(--ink-2)", margin: "12px 0" }}>
                  Every registered CogniTara module has active usage in this window.
                </p>
              ) : (
                <div style={{ display: "grid", gap: 8, maxHeight: 420, overflowY: "auto" }}>
                  {report.zero_adoption_features.map((z) => (
                    <div
                      key={z.feature_key}
                      style={{
                        padding: "10px 12px",
                        borderRadius: 10,
                        border: "1px solid var(--line)",
                        background: "var(--surface-2)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                        <strong style={{ fontSize: 13 }}>{z.label}</strong>
                        <span className="tag-test">{z.category}</span>
                      </div>
                      <p style={{ margin: "4px 0 0", fontSize: 12, color: "var(--ink-2)", lineHeight: 1.4 }}>
                        {z.description}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <section className="card">
            <div className="hq-toolbar" style={{ marginBottom: 10 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 15.5 }}>School Adoption Leaderboard</h2>
                <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--ink-3)" }}>
                  Per-school breadth of feature usage and surface mix (privacy-safe counts only).
                </p>
              </div>
            </div>
            <div className="hq-table-wrap">
              <table className="hq-table">
                <thead>
                  <tr>
                    <th>School</th>
                    <th>Adoption</th>
                    <th>Total Hits</th>
                    <th>Offline / Online</th>
                    <th>Last Reported</th>
                  </tr>
                </thead>
                <tbody>
                  {report.school_leaderboard.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: "center", padding: 24, color: "var(--ink-3)" }}>
                        No schools have reported usage telemetry yet.
                      </td>
                    </tr>
                  ) : (
                    report.school_leaderboard.map((s) => (
                      <tr key={s.school_id}>
                        <td style={{ fontWeight: 600 }}>{s.school_name}</td>
                        <td className="mono">
                          <strong>{s.adoption_pct}%</strong>{" "}
                          <span style={{ color: "var(--ink-3)" }}>
                            ({s.active_features_count}/{s.total_features})
                          </span>
                        </td>
                        <td className="mono">{s.total_hits.toLocaleString()}</td>
                        <td className="mono" style={{ fontSize: 11.5, color: "var(--ink-2)" }}>
                          {s.offline_hits.toLocaleString()} / {s.online_hits.toLocaleString()}
                        </td>
                        <td className="mono" style={{ fontSize: 11.5, color: "var(--ink-3)" }}>
                          {s.last_reported_at
                            ? new Date(s.last_reported_at).toLocaleString(undefined, {
                                month: "short",
                                day: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "N/A"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
