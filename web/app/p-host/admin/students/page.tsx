"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CtIco, getInitials } from "@/components/portal/CtIco";
import { AdminShell, OfflineSchoolMeta, showCtToast } from "@/components/portal/OfflineShell";

interface AttemptSummary {
  exam_local_id: number;
  exam_name: string;
  score: number;
  total: number;
  percentage: number;
  submitted: boolean;
}

interface StudentRow {
  local_id: number;
  username: string;
  full_name?: string;
  email?: string;
  student_class?: string;
  specialisation?: string;
  status: string;
  exams_taken?: number;
  avg_score?: number | null;
  attempts?: AttemptSummary[];
}

export default function AdminStudentsDirectoryPage() {
  const router = useRouter();
  const [school, setSchool] = useState<OfflineSchoolMeta | null>(null);
  const [adminUser, setAdminUser] = useState("Administrator");
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [examsCount, setExamsCount] = useState(0);
  const [liveCount, setLiveCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [specFilter, setSpecFilter] = useState("all");
  const [resetPick, setResetPick] = useState<Record<number, string>>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const [deleteTarget, setDeleteTarget] = useState<StudentRow | null>(null);
  const [resetTarget, setResetTarget] = useState<{ student: StudentRow; examId: number; examName: string } | null>(null);
  const [busyAction, setBusyAction] = useState(false);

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
        const allStudents: StudentRow[] = ros.students || [];
        setStudents(allStudents.filter((s) => s.status === "approved"));
        setPendingCount(allStudents.filter((s) => s.status === "pending").length);
      }
    } catch {
      showCtToast("Could not load students directory.", "bad");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const studentClasses = useMemo(() => {
    const set = new Set<string>();
    for (const s of students) {
      const c = String(s.student_class || "").trim();
      if (c) set.add(c);
    }
    return Array.from(set).sort();
  }, [students]);

  const studentSpecs = useMemo(() => {
    const set = new Set<string>();
    for (const s of students) {
      const sp = String(s.specialisation || "General").trim() || "General";
      set.add(sp);
    }
    return Array.from(set).sort();
  }, [students]);

  const totalAttemptsCount = useMemo(
    () => students.reduce((acc, s) => acc + Number(s.exams_taken || 0), 0),
    [students]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      const cls = String(s.student_class || "").trim();
      const sp = String(s.specialisation || "General").trim() || "General";
      if (classFilter !== "all" && cls !== classFilter) return false;
      if (specFilter !== "all" && sp !== specFilter) return false;
      if (!q) return true;
      const hay = `${s.full_name || ""} ${s.username || ""} ${cls} ${sp}`.toLowerCase();
      return hay.includes(q);
    });
  }, [students, search, classFilter, specFilter]);

  useEffect(() => {
    setPage(1);
  }, [search, classFilter, specFilter, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const requestResetAttempt = (s: StudentRow) => {
    const atts = Array.isArray(s.attempts) ? s.attempts : [];
    if (!atts.length) return;
    const pickedId = Number(resetPick[s.local_id] || atts[0].exam_local_id);
    const chosen = atts.find((a) => a.exam_local_id === pickedId) || atts[0];
    setResetTarget({ student: s, examId: chosen.exam_local_id, examName: chosen.exam_name });
  };

  const confirmResetAttempt = async () => {
    if (!resetTarget) return;
    setBusyAction(true);
    try {
      const res = await fetch("/api/v1/portal/roster", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "reset_attempt",
          student_local_id: resetTarget.student.local_id,
          exam_local_id: resetTarget.examId,
        }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        setStudents((prev) =>
          prev.map((st) => {
            if (st.local_id !== resetTarget.student.local_id) return st;
            const remaining = (st.attempts || []).filter((a) => a.exam_local_id !== resetTarget.examId);
            const done = remaining.filter((a) => a.submitted);
            const avg = done.length
              ? Math.round((done.reduce((acc, x) => acc + x.percentage, 0) / done.length) * 10) / 10
              : null;
            return { ...st, attempts: remaining, exams_taken: done.length, avg_score: avg };
          })
        );
        showCtToast(`Reset ${resetTarget.examName} for ${resetTarget.student.full_name || resetTarget.student.username}`, "ok");
        setResetTarget(null);
      } else {
        showCtToast(json.message || "Could not reset attempt.", "bad");
      }
    } catch {
      showCtToast("Network error while resetting attempt.", "bad");
    } finally {
      setBusyAction(false);
    }
  };

  const confirmDeleteStudent = async () => {
    if (!deleteTarget) return;
    setBusyAction(true);
    try {
      const res = await fetch(`/api/v1/portal/roster?kind=student&local_id=${deleteTarget.local_id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        setStudents((prev) => prev.filter((x) => x.local_id !== deleteTarget.local_id));
        showCtToast(`${deleteTarget.full_name || deleteTarget.username} deleted`, "ok");
        setDeleteTarget(null);
      } else {
        showCtToast(json.message || "Failed to delete student.", "bad");
      }
    } catch {
      showCtToast("Network error while deleting student.", "bad");
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="ct-app ad-studio">
      <AdminShell
        active="students"
        crumb="Students"
        school={school}
        username={adminUser}
        counts={{ exams_count: examsCount, pending_count: pendingCount, live_count: liveCount }}
      >
        <header className="tc-head">
          <div className="tc-head__txt">
            <span className="tc-eyebrow">People</span>
            <h1>Students</h1>
            <p>Browse all approved students, inspect class and track placement, review exam performance, and manage accounts.</p>
          </div>
          <div className="tc-head__actions">
            <Link className="tc-btn tc-btn--secondary" href="/admin/pending-students">
              <CtIco name="i-clock" className="ct-ico--sm" />
              Pending Approvals{pendingCount > 0 ? ` (${pendingCount})` : ""}
            </Link>
            <Link className="tc-btn tc-btn--primary" href="/admin/add-student">
              <CtIco name="i-plus" className="ct-ico--sm" />
              Add Student
            </Link>
          </div>
        </header>

        <section className="tc-kpi-strip" aria-label="Students overview numbers">
          <div className="tc-kpi">
            <span className="tc-kpi__label">Approved Students</span>
            <strong className="tc-kpi__val">{students.length}</strong>
            <span className="tc-kpi__meta">Active student roster</span>
          </div>
          <div className="tc-kpi">
            <span className="tc-kpi__label">Pending Approvals</span>
            <strong className="tc-kpi__val">{pendingCount}</strong>
            <span className="tc-kpi__meta">
              {pendingCount > 0 ? <span className="tc-pill tc-pill--warn">Action needed</span> : "All caught up"}
              <Link href="/admin/pending-students" style={{ marginLeft: "auto" }}>
                Review <CtIco name="i-arrow-right" className="ct-ico--xs" />
              </Link>
            </span>
          </div>
          <div className="tc-kpi">
            <span className="tc-kpi__label">Active Classes</span>
            <strong className="tc-kpi__val">{studentClasses.length}</strong>
            <span className="tc-kpi__meta">Classes with enrolled students</span>
          </div>
          <div className="tc-kpi">
            <span className="tc-kpi__label">Completed Attempts</span>
            <strong className="tc-kpi__val">{totalAttemptsCount}</strong>
            <span className="tc-kpi__meta">
              Recorded submissions
              <Link href="/admin/exam-attempts" style={{ marginLeft: "auto" }}>
                History <CtIco name="i-arrow-right" className="ct-ico--xs" />
              </Link>
            </span>
          </div>
        </section>

        <section className="tc-card">
          <div className="tc-card__head">
            <div className="tc-card__title">
              <h2>Students Directory</h2>
              <p>Filter by class or track, view complete student profiles, reset exam attempts, or edit details.</p>
            </div>
            <div className="tc-card__tools">
              <label className="tc-search">
                <CtIco name="i-search" className="ct-ico--sm" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, @username, class..."
                  aria-label="Search students"
                />
              </label>
              <select
                className="ad-filter-select"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                aria-label="Filter students by class"
              >
                <option value="all">All Classes</option>
                {studentClasses.map((cls) => (
                  <option key={cls} value={cls}>{cls}</option>
                ))}
              </select>
              {studentSpecs.length > 1 && (
                <select
                  className="ad-filter-select"
                  value={specFilter}
                  onChange={(e) => setSpecFilter(e.target.value)}
                  aria-label="Filter students by track"
                >
                  <option value="all">All Tracks</option>
                  {studentSpecs.map((sp) => (
                    <option key={sp} value={sp}>{sp}</option>
                  ))}
                </select>
              )}
              <Link className="tc-btn tc-btn--primary tc-btn--sm" href="/admin/add-student">
                <CtIco name="i-plus" className="ct-ico--xs" />
                Add Student
              </Link>
            </div>
          </div>

          <div className="tc-table-wrap ct-table-wrap">
            {loading ? (
              <div style={{ padding: 36, textAlign: "center", color: "var(--tc-ink-3)", fontSize: 13 }}>
                Loading students directory...
              </div>
            ) : students.length === 0 ? (
              <div className="tc-empty">
                <span className="tc-empty__ico"><CtIco name="i-users" /></span>
                <strong>No students added yet</strong>
                <p>Add approved student accounts directly or approve self-registrations from Pending Approvals.</p>
                <Link className="tc-btn tc-btn--primary" href="/admin/add-student" style={{ marginTop: 6 }}>
                  <CtIco name="i-plus" className="ct-ico--sm" />
                  Add First Student
                </Link>
              </div>
            ) : filtered.length === 0 ? (
              <div className="tc-empty">
                <span className="tc-empty__ico"><CtIco name="i-search" /></span>
                <strong>No matching students</strong>
                <p>Try clearing your search filter or choosing All Classes.</p>
              </div>
            ) : (
              <table className="tc-table ad-dash-table">
                <thead>
                  <tr>
                    <th style={{ minWidth: 220 }}>Student</th>
                    <th style={{ width: 165 }}>Class &amp; Track</th>
                    <th style={{ minWidth: 240 }}>Exam Performance</th>
                    <th style={{ width: 245 }}>Reset Attempt</th>
                    <th style={{ width: 185, textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pageItems.map((s) => {
                    const stName = String(s.full_name || "").trim() || s.username;
                    const stSpec = String(s.specialisation || "General").trim() || "General";
                    const atts = Array.isArray(s.attempts) ? s.attempts : [];
                    const avgVal = s.avg_score !== null && s.avg_score !== undefined ? Number(s.avg_score) : null;
                    const avgCls =
                      avgVal !== null
                        ? avgVal >= 70
                          ? "ad-stu-avg--ok"
                          : avgVal >= 50
                            ? "ad-stu-avg--warn"
                            : "ad-stu-avg--bad"
                        : "";
                    const currentPick = resetPick[s.local_id] || (atts[0] ? String(atts[0].exam_local_id) : "");

                    return (
                      <tr key={s.local_id}>
                        <td>
                          <Link className="tc-user-cell" href={`/admin/student/${s.local_id}`}>
                            <span className="ct-avatar ct-avatar--sm">{getInitials(stName)}</span>
                            <span>
                              <strong className="row-title">{stName}</strong>
                              <span className="tc-mono row-sub">@{s.username} · #{s.local_id}</span>
                              {(s as any).registered_by_role === "teacher" && (s as any).registered_by_name && (
                                <span
                                  className="tc-pill tc-pill--accent"
                                  style={{ fontSize: 10, padding: "1px 6px", marginTop: 3, display: "inline-flex" }}
                                >
                                  Added by Teacher: {(s as any).registered_by_name}
                                </span>
                              )}
                            </span>
                          </Link>
                        </td>
                        <td>
                          <div className="ad-class-stack">
                            <span className="ad-class-tag">{s.student_class || "Unassigned"}</span>
                            {stSpec && stSpec !== "General" && (
                              <span className="ad-class-tag ad-class-tag--muted">{stSpec}</span>
                            )}
                          </div>
                        </td>
                        <td>
                          {atts.length > 0 ? (
                            <div className="ad-stu-perf">
                              {avgVal !== null && (
                                <span className={`ad-stu-avg ${avgCls}`}>{Math.round(avgVal)}% avg</span>
                              )}
                              <span className="tc-mono" style={{ fontSize: 12, color: "var(--tc-ink-3)" }}>
                                {atts.length} exam{atts.length !== 1 ? "s" : ""}
                              </span>
                              {atts.slice(0, 2).map((a) => (
                                <span key={a.exam_local_id} className="ad-stu-chip" title={a.exam_name}>
                                  <span className="ad-stu-chip__name">{a.exam_name}</span>
                                  <b>{a.total > 0 ? `${a.score}/${a.total}` : `${Math.round(a.percentage)}%`}</b>
                                </span>
                              ))}
                              {atts.length > 2 && (
                                <Link href={`/admin/student/${s.local_id}`} className="tc-mono" style={{ fontSize: 11.5, color: "var(--ct-accent)", fontWeight: 600 }}>
                                  +{atts.length - 2} more
                                </Link>
                              )}
                            </div>
                          ) : (
                            <span style={{ color: "var(--tc-ink-3)", fontSize: 12.5 }}>No exams completed</span>
                          )}
                        </td>
                        <td>
                          {atts.length > 0 ? (
                            <div className="ad-reset-wrap">
                              <select
                                className="ad-reset-select"
                                value={currentPick}
                                onChange={(e) => setResetPick((p) => ({ ...p, [s.local_id]: e.target.value }))}
                                aria-label={`Select exam to reset for ${stName}`}
                              >
                                {atts.map((a) => (
                                  <option key={a.exam_local_id} value={String(a.exam_local_id)}>
                                    {a.exam_name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                className="tc-btn tc-btn--secondary tc-btn--sm"
                                onClick={() => requestResetAttempt(s)}
                              >
                                <CtIco name="i-undo" className="ct-ico--xs" />
                                Reset
                              </button>
                            </div>
                          ) : (
                            <span style={{ color: "var(--tc-ink-3)" }}>-</span>
                          )}
                        </td>
                        <td>
                          <div className="tc-actions row-actions">
                            <Link className="tc-btn tc-btn--ghost tc-btn--sm" href={`/admin/student/${s.local_id}`}>
                              Profile
                            </Link>
                            <Link className="tc-btn tc-btn--secondary tc-btn--sm" href={`/admin/edit-student/${s.local_id}`}>
                              Edit
                            </Link>
                            <button
                              type="button"
                              className="tc-btn tc-btn--ghost tc-btn--icon"
                              style={{ color: "var(--tc-bad)" }}
                              onClick={() => setDeleteTarget(s)}
                              title="Delete student"
                              aria-label={`Delete ${stName}`}
                            >
                              <CtIco name="i-trash" className="ct-ico--sm" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {filtered.length > 0 && (
            <div className="ct-pager" style={{ padding: "12px 22px", borderTop: "1px solid var(--tc-line)", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
              <span className="ad-dir-count">
                Showing {(safePage - 1) * pageSize + 1} to {Math.min(safePage * pageSize, filtered.length)} of {filtered.length} students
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

        {deleteTarget && (
          <div
            style={{ position: "fixed", inset: 0, zIndex: 1200, display: "grid", placeItems: "center", padding: 20, background: "rgba(10,10,12,0.58)", backdropFilter: "blur(6px)" }}
            onClick={(e) => { if (e.target === e.currentTarget && !busyAction) setDeleteTarget(null); }}
          >
            <div style={{ width: "100%", maxWidth: 420, background: "var(--tc-surface)", border: "1px solid var(--tc-line-2)", borderRadius: 16, padding: 22, boxShadow: "var(--tc-shadow)" }} role="dialog" aria-modal="true" aria-label="Delete student record">
              <h3 style={{ margin: "0 0 8px", fontSize: 17, fontWeight: 700, color: "var(--tc-ink)" }}>Delete student record</h3>
              <p style={{ margin: "0 0 14px", fontSize: 13.5, lineHeight: 1.55, color: "var(--tc-ink-2)" }}>
                This permanently deletes the student account and all of their recorded exam scores.
              </p>
              <div style={{ padding: "10px 12px", borderRadius: 10, background: "var(--tc-surface-2)", border: "1px solid var(--tc-line)", marginBottom: 18, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <strong style={{ fontSize: 13.5, color: "var(--tc-ink)" }}>{deleteTarget.full_name || deleteTarget.username}</strong>
                <span className="tc-mono" style={{ fontSize: 12, color: "var(--tc-ink-3)" }}>@{deleteTarget.username}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="tc-btn tc-btn--secondary tc-btn--sm" disabled={busyAction} onClick={() => setDeleteTarget(null)}>
                  Cancel
                </button>
                <button type="button" className="tc-btn tc-btn--primary tc-btn--sm" disabled={busyAction} onClick={() => void confirmDeleteStudent()}>
                  {busyAction ? "Deleting..." : "Delete student"}
                </button>
              </div>
            </div>
          </div>
        )}

        {resetTarget && (
          <div
            style={{ position: "fixed", inset: 0, zIndex: 1200, display: "grid", placeItems: "center", padding: 20, background: "rgba(10,10,12,0.58)", backdropFilter: "blur(6px)" }}
            onClick={(e) => { if (e.target === e.currentTarget && !busyAction) setResetTarget(null); }}
          >
            <div style={{ width: "100%", maxWidth: 420, background: "var(--tc-surface)", border: "1px solid var(--tc-line-2)", borderRadius: 16, padding: 22, boxShadow: "var(--tc-shadow)" }} role="dialog" aria-modal="true" aria-label="Reset exam attempt">
              <h3 style={{ margin: "0 0 8px", fontSize: 17, fontWeight: 700, color: "var(--tc-ink)" }}>Reset exam attempt</h3>
              <p style={{ margin: "0 0 14px", fontSize: 13.5, lineHeight: 1.55, color: "var(--tc-ink-2)" }}>
                Clears the existing submission so this student can sit the examination again from the beginning.
              </p>
              <div style={{ padding: "10px 12px", borderRadius: 10, background: "var(--tc-surface-2)", border: "1px solid var(--tc-line)", marginBottom: 18 }}>
                <div style={{ fontSize: 12, color: "var(--tc-ink-3)", marginBottom: 2 }}>{resetTarget.student.full_name || resetTarget.student.username}</div>
                <strong style={{ fontSize: 13.5, color: "var(--tc-ink)" }}>{resetTarget.examName}</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="tc-btn tc-btn--secondary tc-btn--sm" disabled={busyAction} onClick={() => setResetTarget(null)}>
                  Cancel
                </button>
                <button type="button" className="tc-btn tc-btn--primary tc-btn--sm" disabled={busyAction} onClick={() => void confirmResetAttempt()}>
                  {busyAction ? "Resetting..." : "Reset attempt"}
                </button>
              </div>
            </div>
          </div>
        )}
      </AdminShell>
    </div>
  );
}
