"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CtIco, getInitials } from "@/components/portal/CtIco";
import { AdminShell, OfflineSchoolMeta, showCtToast } from "@/components/portal/OfflineShell";

interface TeacherRow {
  local_id: number;
  username: string;
  full_name?: string;
  primary_class?: string;
  classes_json?: string[];
  specialisations_json?: string[];
  class_teacher_of?: string;
  exams_authored?: number;
}

export default function AdminTeachersDirectoryPage() {
  const router = useRouter();
  const [school, setSchool] = useState<OfflineSchoolMeta | null>(null);
  const [adminUser, setAdminUser] = useState("Administrator");
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [examsCount, setExamsCount] = useState(0);
  const [liveCount, setLiveCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [confirmTarget, setConfirmTarget] = useState<TeacherRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [handoverTarget, setHandoverTarget] = useState<TeacherRow | null>(null);
  const [handoverToId, setHandoverToId] = useState("");
  const [handoverMode, setHandoverMode] = useState<"transfer" | "co_teacher">("transfer");
  const [handoverBusy, setHandoverBusy] = useState(false);

  const runHandover = async () => {
    if (!handoverTarget || !handoverToId) return;
    setHandoverBusy(true);
    try {
      const res = await fetch("/api/v1/portal/exams/bulk", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "handover_teacher_exams",
          from_teacher_local_id: handoverTarget.local_id,
          to_teacher_local_id: Number(handoverToId),
          mode: handoverMode,
        }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        showCtToast(json.message || "Handover completed.", "ok");
        setHandoverTarget(null);
        setHandoverToId("");
        await loadAll();
      } else {
        showCtToast(json.message || "Handover failed.", "bad");
      }
    } catch {
      showCtToast("Network error during handover.", "bad");
    } finally {
      setHandoverBusy(false);
    }
  };

  const loadAll = useCallback(async () => {
    try {
      const [meRes, ctrlRes, exRes, rosRes] = await Promise.all([
        fetch("/api/v1/portal/auth/me", { credentials: "include" }),
        fetch("/api/v1/portal/control", { credentials: "include" }),
        fetch("/api/v1/portal/exams", { credentials: "include" }),
        fetch("/api/v1/portal/roster", { credentials: "include" }),
      ]);
      if (rosRes.status === 401 || rosRes.status === 403 || ctrlRes.status === 401) {
        router.replace("/");
        return;
      }
      const me = meRes.ok ? await meRes.json() : null;
      const ctrl = ctrlRes.ok ? await ctrlRes.json() : null;
      const ex = exRes.ok ? await exRes.json() : null;
      const ros = rosRes.ok ? await rosRes.json() : null;

      if (me?.session?.username) setAdminUser(me.session.fullName || me.session.username);
      if (ctrl?.ok && ctrl.school) {
        setSchool({
          ...ctrl.school,
          school_logo_b64: ex?.school?.school_logo_b64 || "",
        });
      }
      if (ex?.ok) {
        setExamsCount((ex.exams || []).length);
        setLiveCount(Number(ex.live_sessions_count || 0));
      }
      if (ros?.ok) {
        setTeachers(ros.teachers || []);
        setPendingCount((ros.students || []).filter((s: any) => s.status === "pending").length);
      }
    } catch {
      showCtToast("Could not load teachers directory.", "bad");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const normalizedTeachers = useMemo(() => {
    return teachers.map((t) => {
      const clsRaw = Array.isArray(t.classes_json) && t.classes_json.length
        ? t.classes_json.map(String).filter(Boolean)
        : t.primary_class
          ? [String(t.primary_class)]
          : [];
      const classes = Array.from(new Set(clsRaw));
      const specRaw = Array.isArray(t.specialisations_json) && t.specialisations_json.length
        ? t.specialisations_json.map(String).filter(Boolean)
        : ["General"];
      const specs = Array.from(new Set(specRaw));
      const formClass = String(t.class_teacher_of || "").trim();
      return {
        ...t,
        displayName: String(t.full_name || "").trim() || t.username,
        classes,
        specs,
        formClass,
        examsAuthored: Number(t.exams_authored || 0),
      };
    });
  }, [teachers]);

  const allClasses = useMemo(() => {
    const set = new Set<string>();
    for (const t of normalizedTeachers) {
      t.classes.forEach((c) => set.add(c));
      if (t.formClass) set.add(t.formClass);
    }
    return Array.from(set).sort();
  }, [normalizedTeachers]);

  const formTeachersCount = useMemo(
    () => normalizedTeachers.filter((t) => Boolean(t.formClass)).length,
    [normalizedTeachers]
  );

  const totalAuthoredExams = useMemo(
    () => normalizedTeachers.reduce((acc, t) => acc + t.examsAuthored, 0),
    [normalizedTeachers]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return normalizedTeachers.filter((t) => {
      if (classFilter !== "all" && !t.classes.includes(classFilter) && t.formClass !== classFilter) {
        return false;
      }
      if (roleFilter === "form" && !t.formClass) return false;
      if (roleFilter === "subject" && t.formClass) return false;
      if (!q) return true;
      const hay = `${t.displayName} ${t.username} ${t.classes.join(" ")} ${t.specs.join(" ")} ${t.formClass}`.toLowerCase();
      return hay.includes(q);
    });
  }, [normalizedTeachers, search, classFilter, roleFilter]);

  useEffect(() => {
    setPage(1);
  }, [search, classFilter, roleFilter, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const confirmDeleteTeacher = async () => {
    if (!confirmTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/v1/portal/roster?kind=teacher&local_id=${confirmTarget.local_id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        setTeachers((prev) => prev.filter((x) => x.local_id !== confirmTarget.local_id));
        showCtToast(`${confirmTarget.full_name || confirmTarget.username} removed`, "ok");
        setConfirmTarget(null);
      } else {
        showCtToast(json.message || "Failed to delete teacher.", "bad");
      }
    } catch {
      showCtToast("Network error while removing teacher.", "bad");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="ct-app ad-studio">
      <AdminShell
        active="teachers"
        crumb="Teachers"
        school={school}
        username={adminUser}
        counts={{ exams_count: examsCount, pending_count: pendingCount, live_count: liveCount }}
      >
        <header className="tc-head">
          <div className="tc-head__txt">
            <span className="tc-eyebrow">People</span>
            <h1>Teachers</h1>
            <p>View every teacher account, assigned classes, academic tracks, form-teacher responsibilities, and authored exams.</p>
          </div>
          <div className="tc-head__actions">
            <Link className="tc-btn tc-btn--secondary" href="/admin">
              <CtIco name="i-home" className="ct-ico--sm" />
              Dashboard
            </Link>
            <Link className="tc-btn tc-btn--primary" href="/admin/add-teacher">
              <CtIco name="i-plus" className="ct-ico--sm" />
              Add Teacher
            </Link>
          </div>
        </header>

        <section className="tc-kpi-strip" aria-label="Teachers overview numbers">
          <div className="tc-kpi">
            <span className="tc-kpi__label">Total Teachers</span>
            <strong className="tc-kpi__val">{normalizedTeachers.length}</strong>
            <span className="tc-kpi__meta">Active faculty accounts</span>
          </div>
          <div className="tc-kpi">
            <span className="tc-kpi__label">Form Teachers</span>
            <strong className="tc-kpi__val">{formTeachersCount}</strong>
            <span className="tc-kpi__meta">Assigned to a class arm</span>
          </div>
          <div className="tc-kpi">
            <span className="tc-kpi__label">Classes Covered</span>
            <strong className="tc-kpi__val">{allClasses.length}</strong>
            <span className="tc-kpi__meta">Across teaching assignments</span>
          </div>
          <div className="tc-kpi">
            <span className="tc-kpi__label">Exams Authored</span>
            <strong className="tc-kpi__val">{totalAuthoredExams}</strong>
            <span className="tc-kpi__meta">
              Papers linked to faculty
              <Link href="/admin/exams-management" style={{ marginLeft: "auto" }}>
                Control <CtIco name="i-arrow-right" className="ct-ico--xs" />
              </Link>
            </span>
          </div>
        </section>

        <section className="tc-card">
          <div className="tc-card__head">
            <div className="tc-card__title">
              <h2>Teachers Directory</h2>
              <p>Search by name, username, class, or track. Select Edit to update credentials or class assignments.</p>
            </div>
            <div className="tc-card__tools">
              <label className="tc-search">
                <CtIco name="i-search" className="ct-ico--sm" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, @username, class..."
                  aria-label="Search teachers"
                />
              </label>
              <select
                className="ad-filter-select"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                aria-label="Filter teachers by class"
              >
                <option value="all">All Classes</option>
                {allClasses.map((cls) => (
                  <option key={cls} value={cls}>{cls}</option>
                ))}
              </select>
              <select
                className="ad-filter-select"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                aria-label="Filter teachers by role"
              >
                <option value="all">All Roles</option>
                <option value="form">Form Teachers</option>
                <option value="subject">Subject Teachers</option>
              </select>
              <Link className="tc-btn tc-btn--primary tc-btn--sm" href="/admin/add-teacher">
                <CtIco name="i-plus" className="ct-ico--xs" />
                Add Teacher
              </Link>
            </div>
          </div>

          <div className="tc-table-wrap ct-table-wrap">
            {loading ? (
              <div style={{ padding: 36, textAlign: "center", color: "var(--tc-ink-3)", fontSize: 13 }}>
                Loading teachers directory...
              </div>
            ) : normalizedTeachers.length === 0 ? (
              <div className="tc-empty">
                <span className="tc-empty__ico"><CtIco name="i-teacher" /></span>
                <strong>No teachers added yet</strong>
                <p>Create faculty accounts so teachers can author examinations, view class analytics, and supervise live sessions.</p>
                <Link className="tc-btn tc-btn--primary" href="/admin/add-teacher" style={{ marginTop: 6 }}>
                  <CtIco name="i-plus" className="ct-ico--sm" />
                  Add First Teacher
                </Link>
              </div>
            ) : filtered.length === 0 ? (
              <div className="tc-empty">
                <span className="tc-empty__ico"><CtIco name="i-search" /></span>
                <strong>No matching teachers</strong>
                <p>Try clearing your search filter or selecting All Classes.</p>
              </div>
            ) : (
              <table className="tc-table ad-dash-table">
                <thead>
                  <tr>
                    <th style={{ minWidth: 220 }}>Teacher</th>
                    <th style={{ minWidth: 200 }}>Assigned Classes</th>
                    <th style={{ minWidth: 150 }}>Tracks</th>
                    <th style={{ width: 150 }}>Form Teacher</th>
                    <th className="is-center" style={{ width: 95 }}>Exams</th>
                    <th style={{ width: 160, textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pageItems.map((t) => (
                    <tr key={t.local_id}>
                      <td>
                        <div className="tc-user-cell">
                          <span className="ct-avatar ct-avatar--sm">{getInitials(t.displayName)}</span>
                          <div>
                            <strong className="row-title" style={{ display: "block" }}>{t.displayName}</strong>
                            <span className="tc-mono row-sub" style={{ fontSize: 11.5, color: "var(--tc-ink-3)" }}>
                              @{t.username} · #{t.local_id}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td>
                        {t.classes.length ? (
                          <div className="ad-class-stack">
                            {t.classes.map((cls) => (
                              <span key={cls} className="ad-class-tag">{cls}</span>
                            ))}
                          </div>
                        ) : (
                          <span style={{ color: "var(--tc-ink-3)", fontSize: 12.5 }}>Unassigned</span>
                        )}
                      </td>
                      <td>
                        <div className="ad-class-stack">
                          {t.specs.map((sp) => (
                            <span key={sp} className="ad-class-tag ad-class-tag--muted">{sp}</span>
                          ))}
                        </div>
                      </td>
                      <td>
                        {t.formClass ? (
                          <span className="ad-class-tag ad-class-tag--form">{t.formClass}</span>
                        ) : (
                          <span style={{ color: "var(--tc-ink-3)", fontSize: 12.5 }}>-</span>
                        )}
                      </td>
                      <td className="tc-mono is-center" style={{ color: "var(--tc-ink-2)", whiteSpace: "nowrap" }}>
                        {t.examsAuthored}
                      </td>
                      <td>
                        <div className="tc-actions row-actions">
                          <Link className="tc-btn tc-btn--secondary tc-btn--sm" href={`/admin/edit-teacher/${t.local_id}`}>
                            Edit
                          </Link>
                          <button
                            type="button"
                            className="tc-btn tc-btn--secondary tc-btn--sm"
                            onClick={() => {
                              setHandoverTarget(t);
                              setHandoverToId("");
                              setHandoverMode("transfer");
                            }}
                          >
                            Handover
                          </button>
                          <button
                            type="button"
                            className="tc-btn tc-btn--ghost tc-btn--icon"
                            style={{ color: "var(--tc-bad)" }}
                            onClick={() => setConfirmTarget(t)}
                            title="Delete teacher"
                            aria-label={`Delete ${t.displayName}`}
                          >
                            <CtIco name="i-trash" className="ct-ico--sm" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {filtered.length > 0 && (
            <div className="ct-pager" style={{ padding: "12px 22px", borderTop: "1px solid var(--tc-line)", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
              <span className="ad-dir-count">
                Showing {(safePage - 1) * pageSize + 1} to {Math.min(safePage * pageSize, filtered.length)} of {filtered.length} teachers
              </span>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <select
                  className="ad-reset-select"
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  aria-label="Rows per page"
                >
                  <option value={15}>15 / page</option>
                  <option value={30}>30 / page</option>
                  <option value={50}>50 / page</option>
                </select>
                <button
                  type="button"
                  className="tc-btn tc-btn--secondary tc-btn--sm"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <span className="ad-dir-count">{safePage} / {totalPages}</span>
                <button
                  type="button"
                  className="tc-btn tc-btn--secondary tc-btn--sm"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>

        {handoverTarget && (
          <div
            className="ct-modal is-open"
            style={{ position: "fixed", inset: 0, zIndex: 1200, display: "grid", placeItems: "center", padding: 20, background: "rgba(10,10,12,0.58)", backdropFilter: "blur(6px)" }}
            onClick={(e) => { if (e.target === e.currentTarget && !handoverBusy) setHandoverTarget(null); }}
          >
            <div style={{ width: "100%", maxWidth: 460, background: "var(--tc-surface)", border: "1px solid var(--tc-line-2)", borderRadius: 16, padding: 22, boxShadow: "var(--tc-shadow)" }} role="dialog" aria-modal="true" aria-label="Handover teacher exams">
              <h3 style={{ margin: "0 0 6px", fontSize: 17, fontWeight: 700, color: "var(--tc-ink)" }}>
                Handover Exams from {handoverTarget.full_name || handoverTarget.username}
              </h3>
              <p style={{ margin: "0 0 14px", fontSize: 13.5, lineHeight: 1.5, color: "var(--tc-ink-2)" }}>
                Transfer ownership of all exams authored by this teacher (ideal when a teacher is leaving) or assign another teacher as co-teacher.
              </p>
              <div style={{ display: "grid", gap: 12, marginBottom: 18 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                  <span>Target Replacement Teacher</span>
                  <select className="ct-input" value={handoverToId} onChange={(e) => setHandoverToId(e.target.value)}>
                    <option value="">Select teacher...</option>
                    {normalizedTeachers
                      .filter((x) => x.local_id !== handoverTarget.local_id)
                      .map((x) => (
                        <option key={x.local_id} value={x.local_id}>
                          {x.displayName} (@{x.username})
                        </option>
                      ))}
                  </select>
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                  <span>Handover Mode</span>
                  <select className="ct-input" value={handoverMode} onChange={(e) => setHandoverMode(e.target.value as any)}>
                    <option value="transfer">Transfer Full Ownership (Reassign All Exams)</option>
                    <option value="co_teacher">Keep Owner &amp; Add as Co-Teacher</option>
                  </select>
                </label>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="tc-btn tc-btn--secondary tc-btn--sm" disabled={handoverBusy} onClick={() => setHandoverTarget(null)}>
                  Cancel
                </button>
                <button type="button" className="tc-btn tc-btn--primary tc-btn--sm" disabled={handoverBusy || !handoverToId} onClick={() => void runHandover()}>
                  {handoverBusy ? "Handing over..." : "Confirm Handover"}
                </button>
              </div>
            </div>
          </div>
        )}

        {confirmTarget && (
          <div
            className="ct-modal is-open"
            style={{ position: "fixed", inset: 0, zIndex: 1200, display: "grid", placeItems: "center", padding: 20, background: "rgba(10,10,12,0.58)", backdropFilter: "blur(6px)" }}
            onClick={(e) => { if (e.target === e.currentTarget && !deleting) setConfirmTarget(null); }}
          >
            <div style={{ width: "100%", maxWidth: 420, background: "var(--tc-surface)", border: "1px solid var(--tc-line-2)", borderRadius: 16, padding: 22, boxShadow: "var(--tc-shadow)" }} role="dialog" aria-modal="true" aria-label="Remove teacher account">
              <h3 style={{ margin: "0 0 8px", fontSize: 17, fontWeight: 700, color: "var(--tc-ink)" }}>Remove teacher account</h3>
              <p style={{ margin: "0 0 14px", fontSize: 13.5, lineHeight: 1.55, color: "var(--tc-ink-2)" }}>
                This teacher will lose portal access immediately. Their previously authored examinations remain intact.
              </p>
              <div style={{ padding: "10px 12px", borderRadius: 10, background: "var(--tc-surface-2)", border: "1px solid var(--tc-line)", marginBottom: 18, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <strong style={{ fontSize: 13.5, color: "var(--tc-ink)" }}>{confirmTarget.full_name || confirmTarget.username}</strong>
                <span className="tc-mono" style={{ fontSize: 12, color: "var(--tc-ink-3)" }}>@{confirmTarget.username}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="tc-btn tc-btn--secondary tc-btn--sm" disabled={deleting} onClick={() => setConfirmTarget(null)}>
                  Cancel
                </button>
                <button type="button" className="tc-btn tc-btn--primary tc-btn--sm" disabled={deleting} onClick={() => void confirmDeleteTeacher()}>
                  {deleting ? "Removing..." : "Remove teacher"}
                </button>
              </div>
            </div>
          </div>
        )}
      </AdminShell>
    </div>
  );
}
