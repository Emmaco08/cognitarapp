"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CtBrandMark, CtIco, CtThemeToggle, CtWordmark, getInitials, toggleCtTheme } from "./CtIco";
import { CopilotEmblem } from "./CopilotEmblem";
import { useCopilot } from "./CopilotContext";

export interface OfflineSchoolMeta {
  school_id?: string;
  school_code?: string;
  school_name: string;
  portal_school_name?: string;
  school_motto?: string;
  academic_session?: string;
  current_term?: string;
  school_logo_b64?: string;
  online_portal_enabled?: boolean;
  online_allow_teachers?: boolean;
  online_allow_students?: boolean;
  online_synced_at?: string | null;
}

export interface OfflineNavCounts {
  exams_count?: number;
  pending_count?: number;
  live_count?: number;
}

export interface OfflineToastItem {
  id: number;
  message: string;
  tone: "ok" | "bad" | "warn" | "info";
}

let _toastListener: ((item: OfflineToastItem) => void) | null = null;
let _toastCounter = 1;

export function showCtToast(message: string, tone: "ok" | "bad" | "warn" | "info" = "ok") {
  if (_toastListener) {
    _toastListener({ id: _toastCounter++, message, tone });
  }
}

interface PaletteCommand {
  label: string;
  hint: string;
  icon: string;
  href?: string;
  run?: () => void;
}

function OfflineShellBase({
  role,
  active,
  crumb,
  parentHref,
  parentLabel,
  school,
  username,
  subtitle,
  counts,
  isClassTeacher,
  children,
}: {
  role: "admin" | "teacher";
  active: string;
  crumb: string;
  parentHref: string;
  parentLabel: string;
  school?: OfflineSchoolMeta | null;
  username?: string;
  subtitle?: string;
  counts?: OfflineNavCounts;
  isClassTeacher?: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [paletteIdx, setPaletteIdx] = useState(0);
  const [toasts, setToasts] = useState<OfflineToastItem[]>([]);
  const [teacherHasCeAccess, setTeacherHasCeAccess] = useState(false);
  const [teacherStudentRegMode, setTeacherStudentRegMode] = useState<string>("disabled");
  const [meUser, setMeUser] = useState<{
    full_name: string;
    username: string;
    is_super_admin: boolean;
    photo_url: string | null;
  } | null>(null);
  const [liveSchoolName, setLiveSchoolName] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profFullName, setProfFullName] = useState("");
  const [profUsername, setProfUsername] = useState("");
  const [profCurrentPw, setProfCurrentPw] = useState("");
  const [profNewPw, setProfNewPw] = useState("");
  const [profSaving, setProfSaving] = useState(false);
  const palInputRef = useRef<HTMLInputElement | null>(null);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  const fetchMeProfile = React.useCallback(() => {
    fetch("/api/v1/portal/auth/me", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.ok) return;
        if (d.user) {
          setMeUser({
            full_name: String(d.user.full_name || d.user.username || ""),
            username: String(d.user.username || ""),
            is_super_admin: Boolean(d.user.is_super_admin),
            photo_url: d.user.photo_url ? String(d.user.photo_url) : null,
          });
        }
        if (d.school?.school_name) {
          setLiveSchoolName(String(d.school.school_name));
        }
        if (role === "teacher") {
          setTeacherHasCeAccess(Boolean(d.teacher_has_ce_access));
          setTeacherStudentRegMode(String(d.teacher_student_registration_mode || "disabled"));
        }
      })
      .catch(() => {});
  }, [role]);

  useEffect(() => {
    fetchMeProfile();
    const onProfileUpdated = () => fetchMeProfile();
    window.addEventListener("ct:profile-updated", onProfileUpdated);
    return () => {
      window.removeEventListener("ct:profile-updated", onProfileUpdated);
    };
  }, [fetchMeProfile]);

  useEffect(() => {
    const keyMap: Record<string, string> =
      role === "admin"
        ? {
            overview: "admin_dashboard",
            exams: "exam_handover_delegation",
            control: "live_proctoring_support",
            common_entrance: "ce_studio_overview",
            jamb_cbt: "jamb_cbt_builder",
            support: "live_proctoring_support",
            teachers: "teacher_management",
            students: "student_management",
            approvals: "pending_approvals",
            results: "results_export",
            analytics: "school_analytics",
            attempts: "results_export",
            settings: "school_settings",
            logs: "audit_logs",
            warnings: "live_proctoring_support",
            usage_insights: "usage_insights_view",
          }
        : {
            dashboard: "teacher_exam_authoring",
            control: "teacher_live_support",
            support: "teacher_live_support",
            common_entrance: "ce_exam_authoring",
            jamb_cbt: "jamb_cbt_builder",
            add_student: "teacher_student_registration",
            analytics: "teacher_analytics_progression",
            progression: "teacher_analytics_progression",
          };
    const featureKey = keyMap[active];
    if (!featureKey || active === "usage_insights") return;
    fetch("/api/v1/portal/usage-insights", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ feature_key: featureKey }),
    }).catch(() => {});
  }, [role, active]);

  const schoolName = liveSchoolName || school?.portal_school_name || school?.school_name || "CogniTara School";
  const schoolTerm = school?.current_term || "First Term";
  const schoolSession = school?.academic_session || "2026/2027";
  const schoolInitials = getInitials(schoolName, "CT");
  const displayUser = meUser?.full_name || username || (role === "admin" ? "Administrator" : "Teacher");
  const roleBadgeLabel =
    role === "admin" ? (meUser?.is_super_admin ? "Super Admin" : "Administrator") : "Teacher";
  const nameParts = String(displayUser || schoolName).trim().split(/\s+/).filter(Boolean);
  const honorificRe = /^(dr|mr|mrs|ms|miss|prof|rev|engr|chief|pastor|alhaji|alhaja|mallam|sir|lady)\.?$/i;
  const firstName =
    nameParts.length >= 2 && honorificRe.test(nameParts[0])
      ? `${nameParts[0]} ${nameParts[1]}`
      : nameParts[0] || schoolName;
  const copilot = useCopilot();

  const openProfileModal = () => {
    setUserMenuOpen(false);
    setProfFullName(meUser?.full_name || displayUser || "");
    setProfUsername(meUser?.username || "");
    setProfCurrentPw("");
    setProfNewPw("");
    setProfileOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = profFullName.trim();
    const trimmedUser = profUsername.trim();
    if (trimmedName.length < 2) {
      showCtToast("Name must be at least 2 characters.", "bad");
      return;
    }
    if (trimmedUser && trimmedUser.length < 3) {
      showCtToast("Username must be at least 3 characters.", "bad");
      return;
    }
    if (profNewPw && profNewPw.length < 6) {
      showCtToast("New password must be at least 6 characters.", "bad");
      return;
    }
    setProfSaving(true);
    try {
      const payload: Record<string, unknown> = {
        full_name: trimmedName,
      };
      if (trimmedUser) payload.username = trimmedUser;
      if (profNewPw) {
        payload.current_password = profCurrentPw;
        payload.new_password = profNewPw;
      }
      const res = await fetch("/api/v1/portal/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        showCtToast(json.message || "Could not update profile.", "bad");
        return;
      }
      if (json.user) {
        setMeUser({
          full_name: String(json.user.full_name || json.user.username || trimmedName),
          username: String(json.user.username || trimmedUser),
          is_super_admin: Boolean(json.user.is_super_admin),
          photo_url: json.user.photo_url ? String(json.user.photo_url) : meUser?.photo_url || null,
        });
      }
      if (json.school?.school_name) {
        setLiveSchoolName(String(json.school.school_name));
      }
      setProfileOpen(false);
      showCtToast(json.message || "Profile updated.", "ok");
      window.dispatchEvent(new CustomEvent("ct:profile-updated", { detail: json }));
    } catch {
      showCtToast("Could not update profile.", "bad");
    } finally {
      setProfSaving(false);
    }
  };

  useEffect(() => {
    return copilot.registerShellMeta({
      role,
      username: displayUser,
      firstName,
      schoolName,
    });
  }, [role, displayUser, firstName, schoolName, copilot.registerShellMeta]);

  useEffect(() => {
    try {
      const isCol = localStorage.getItem("ct-sidebar") === "collapsed";
      setCollapsed(isCol);
      if (isCol) document.documentElement.setAttribute("data-ct-sidebar", "collapsed");
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.classList.toggle("ct-drawer-open", drawerOpen);
    return () => {
      document.documentElement.classList.remove("ct-drawer-open");
    };
  }, [drawerOpen]);

  useEffect(() => {
    _toastListener = (item) => {
      setToasts((prev) => [...prev.slice(-3), item]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== item.id));
      }, 3600);
    };
    return () => {
      _toastListener = null;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        setPaletteQuery("");
        setPaletteIdx(0);
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
        setUserMenuOpen(false);
        setDrawerOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (paletteOpen) {
      setTimeout(() => palInputRef.current?.focus(), 20);
    }
  }, [paletteOpen]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const toggleSidebarCollapse = () => {
    const next = !collapsed;
    setCollapsed(next);
    if (next) document.documentElement.setAttribute("data-ct-sidebar", "collapsed");
    else document.documentElement.removeAttribute("data-ct-sidebar");
    try {
      localStorage.setItem("ct-sidebar", next ? "collapsed" : "expanded");
    } catch {
      // ignore
    }
  };

  const handleLogout = async () => {
    try {
      const keys: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const k = window.sessionStorage.key(i);
        if (k && k.startsWith("ct-copilot-v3:")) keys.push(k);
      }
      keys.forEach((k) => window.sessionStorage.removeItem(k));
    } catch {
      // ignore
    }
    try {
      await fetch("/api/v1/portal/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    window.location.href = "/";
  };

  const commands = useMemo<PaletteCommand[]>(() => {
    if (role === "teacher") {
      const list: PaletteCommand[] = [
        { label: "Teacher Dashboard", hint: "Overview", icon: "i-home", href: "/teacher" },
        { label: "Exam Control Center", hint: "Start / Stop / Questions", icon: "i-live", href: "/teacher/exams-management" },
        { label: "Create New Exam", hint: "Exam Builder", icon: "i-plus", href: "/teacher/create-exam" },
        { label: "JAMB CBT Builder", hint: "Full Mock, Subject & Topic UTME", icon: "i-layers", href: "/teacher/jamb-cbt" },
        { label: "Import Exam", hint: "JSON / CSV", icon: "i-upload", href: "/teacher/import-exam" },
        { label: "Live Support", hint: "Monitoring & Pause", icon: "i-activity", href: "/teacher/support" },
      ];
      if (teacherHasCeAccess) {
        list.push({ label: "Common Entrance", hint: "Delegated entrance exams", icon: "i-grad", href: "/teacher/common-entrance" });
      }
      if (teacherStudentRegMode !== "disabled") {
        list.push({ label: "Register Student", hint: "Student enrollment", icon: "i-users", href: "/teacher/add-student" });
      }
      list.push(
        { label: "Class Analytics", hint: "Insights", icon: "i-chart", href: "/teacher/analytics" },
        { label: "Student Progression", hint: "Class Promotion", icon: "i-trend", href: "/teacher/progression" },
        { label: "Edit My Profile", hint: "Name & Password", icon: "i-settings", run: () => openProfileModal() },
        { label: "Switch Light / Dark Theme", hint: "Appearance", icon: "i-moon", run: () => toggleCtTheme() }
      );
      return list;
    }
    return [
      { label: "Admin Dashboard & Online Server", hint: "Overview & On/Off", icon: "i-home", href: "/admin" },
      { label: "Exam Control Center", hint: "Oversight & status", icon: "i-live", href: "/admin/exams-management" },
      { label: "JAMB CBT Oversight", hint: "Standardized UTME mocks", icon: "i-layers", href: "/admin/jamb-cbt" },
      { label: "Common Entrance", hint: "Entrance exams & admissions", icon: "i-grad", href: "/admin/common-entrance" },
      { label: "Live Support & Pause", hint: "Invigilation", icon: "i-activity", href: "/admin/support" },
      { label: "Teachers Directory", hint: "People", icon: "i-teacher", href: "/admin/teachers" },
      { label: "Add Teacher", hint: "Full-page registration", icon: "i-plus", href: "/admin/add-teacher" },
      { label: "Students Directory", hint: "People", icon: "i-users", href: "/admin/students" },
      { label: "Add Student", hint: "Full-page registration", icon: "i-plus", href: "/admin/add-student" },
      { label: "Pending Student Approvals", hint: "People", icon: "i-clock", href: "/admin/pending-students" },
      { label: "Administrators", hint: "Manage admins", icon: "i-shield", href: "/admin/add-admin" },
      { label: "Results & Grades", hint: "Reports", icon: "i-chart", href: "/admin/results" },
      { label: "School Analytics", hint: "Insights", icon: "i-trend", href: "/admin/school-analytics" },
      { label: "Usage & Adoption", hint: "Automatic app insights", icon: "i-activity", href: "/admin/usage-insights" },
      { label: "Exam Attempts", hint: "History & reset", icon: "i-layers", href: "/admin/exam-attempts" },
      { label: "School Settings", hint: "Identity, Classes, Grading", icon: "i-settings", href: "/admin/school-settings" },
      { label: "Audit Logs", hint: "Security", icon: "i-book", href: "/admin/audit-logs" },
      { label: "Warning Logs", hint: "Integrity", icon: "i-alert", href: "/admin/warning-logs" },
      { label: "Licence & Cloud Backups", hint: "Cloud Account", icon: "i-key", href: "/admin/cloud" },
      { label: "Edit My Profile", hint: "Name & Password", icon: "i-settings", run: () => openProfileModal() },
      { label: "Switch Light / Dark Theme", hint: "Appearance", icon: "i-moon", run: () => toggleCtTheme() },
    ];
  }, [role, teacherHasCeAccess, teacherStudentRegMode, meUser, displayUser]);

  const filteredCmds = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) => c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q)
    );
  }, [commands, paletteQuery]);

  const runCmd = (cmd: PaletteCommand) => {
    setPaletteOpen(false);
    if (cmd.run) cmd.run();
    else if (cmd.href) router.push(cmd.href);
  };

  return (
    <>
      <div className="ct-toasts" id="ctToasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`ct-toast ct-toast--${t.tone === "bad" ? "bad" : t.tone === "warn" ? "warn" : "ok"}`}>
            <CtIco name={t.tone === "bad" ? "i-alert" : "i-check-circle"} className="ct-ico--sm" />
            <span>{t.message}</span>
          </div>
        ))}
      </div>

      {drawerOpen && (
        <div
          className="ct-scrim is-open"
          style={{ display: "block", opacity: 1, pointerEvents: "auto" }}
          onClick={() => setDrawerOpen(false)}
        />
      )}

      {paletteOpen && (
        <div
          className="ct-palette is-open"
          style={{ display: "flex" }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPaletteOpen(false);
          }}
        >
          <div className="ct-palette__box" role="dialog" aria-label="Quick command palette">
            <div className="ct-palette__input">
              <CtIco name="i-search" />
              <input
                ref={palInputRef}
                value={paletteQuery}
                onChange={(e) => {
                  setPaletteQuery(e.target.value);
                  setPaletteIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setPaletteIdx((i) => Math.min(filteredCmds.length - 1, i + 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setPaletteIdx((i) => Math.max(0, i - 1));
                  } else if (e.key === "Enter" && filteredCmds[paletteIdx]) {
                    e.preventDefault();
                    runCmd(filteredCmds[paletteIdx]);
                  }
                }}
                placeholder={
                  role === "admin"
                    ? "Jump to exams, common entrance, students, or settings..."
                    : "Jump to exams, analytics, support, or imports..."
                }
                autoComplete="off"
                spellCheck={false}
                aria-label="Search commands"
              />
              <kbd className="ct-kbd">Esc</kbd>
            </div>
            <ul className="ct-palette__list" role="listbox">
              {filteredCmds.length === 0 ? (
                <li style={{ padding: "14px 16px", fontSize: 13, color: "var(--ct-ink-3)" }}>
                  No matching pages or actions
                </li>
              ) : (
                filteredCmds.map((cmd, idx) => (
                  <li key={cmd.label}>
                    <button
                      type="button"
                      className={`ct-palette__item${idx === paletteIdx ? " is-active" : ""}`}
                      onMouseEnter={() => setPaletteIdx(idx)}
                      onClick={() => runCmd(cmd)}
                      style={{
                        width: "100%",
                        textAlign: "left",
                        background: idx === paletteIdx ? "var(--ct-surface-2)" : "transparent",
                        border: "none",
                        cursor: "pointer",
                      }}
                    >
                      <CtIco name={cmd.icon} className="ct-ico--sm" />
                      <span className="ct-palette__label">{cmd.label}</span>
                      <span className="ct-palette__hint">{cmd.hint}</span>
                    </button>
                  </li>
                ))
              )}
            </ul>
            <div className="ct-palette__foot">
              <span><kbd className="ct-kbd">Up</kbd><kbd className="ct-kbd">Down</kbd> Navigate</span>
              <span><kbd className="ct-kbd">Enter</kbd> Open</span>
              <span><kbd className="ct-kbd">Ctrl</kbd><kbd className="ct-kbd">K</kbd> Toggle</span>
            </div>
          </div>
        </div>
      )}

      {profileOpen && (
        <div
          className="ct-palette is-open"
          style={{ display: "flex", zIndex: 90 }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !profSaving) setProfileOpen(false);
          }}
        >
          <div
            className="ct-palette__box"
            role="dialog"
            aria-modal="true"
            aria-label="Edit Profile"
            style={{ maxWidth: 460, width: "100%", padding: 0 }}
          >
            <div
              style={{
                padding: "16px 20px",
                borderBottom: "1px solid var(--ct-line, rgba(148,163,184,0.2))",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div>
                <strong style={{ display: "block", fontSize: 15 }}>Edit Profile</strong>
                <span style={{ fontSize: 12, color: "var(--ct-ink-3)" }}>
                  {roleBadgeLabel} · {schoolName}
                </span>
              </div>
              <button
                type="button"
                className="ct-iconbtn ct-iconbtn--ghost"
                onClick={() => setProfileOpen(false)}
                disabled={profSaving}
                aria-label="Close profile dialog"
              >
                <CtIco name="i-x" />
              </button>
            </div>
            <form onSubmit={handleSaveProfile} style={{ padding: 20, display: "grid", gap: 14 }}>
              <div className="af-field">
                <label className="af-label">
                  <span>
                    {role === "admin" && meUser?.is_super_admin ? "School Name" : "Full Name"}
                    <span className="af-req">*</span>
                  </span>
                </label>
                <input
                  className="af-input"
                  value={profFullName}
                  onChange={(e) => setProfFullName(e.target.value)}
                  minLength={2}
                  maxLength={140}
                  required
                  placeholder={
                    role === "admin" && meUser?.is_super_admin
                      ? "e.g. Greenfield International Academy"
                      : "e.g. Mrs. Ngozi Adeyemi"
                  }
                />
                <span style={{ fontSize: 11.5, color: "var(--ct-ink-3)", marginTop: 4, display: "block" }}>
                  {role === "admin" && meUser?.is_super_admin
                    ? "As the primary Super Admin, updating this name updates your School Name across the portal."
                    : "Updates only your personal display name — the school name remains unchanged."}
                </span>
              </div>

              {!(role === "admin" && meUser?.is_super_admin && !meUser?.username) && (
                <div className="af-field">
                  <label className="af-label">
                    <span>Username</span>
                  </label>
                  <input
                    className="af-input"
                    value={profUsername}
                    onChange={(e) => setProfUsername(e.target.value)}
                    minLength={3}
                    maxLength={80}
                    placeholder="Login username"
                  />
                </div>
              )}

              <div
                style={{
                  borderTop: "1px solid var(--ct-line, rgba(148,163,184,0.18))",
                  paddingTop: 12,
                  display: "grid",
                  gap: 12,
                }}
              >
                <span style={{ fontSize: 12, fontWeight: 600, color: "var(--ct-ink-2)" }}>
                  Change Password (optional)
                </span>
                <div className="af-field">
                  <label className="af-label">
                    <span>Current Password</span>
                  </label>
                  <input
                    type="password"
                    className="af-input"
                    value={profCurrentPw}
                    onChange={(e) => setProfCurrentPw(e.target.value)}
                    placeholder="Required only if setting a new password"
                    autoComplete="current-password"
                  />
                </div>
                <div className="af-field">
                  <label className="af-label">
                    <span>New Password</span>
                  </label>
                  <input
                    type="password"
                    className="af-input"
                    value={profNewPw}
                    onChange={(e) => setProfNewPw(e.target.value)}
                    placeholder="Leave blank to keep current password"
                    autoComplete="new-password"
                  />
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, paddingTop: 6 }}>
                <button
                  type="button"
                  className="tc-btn tc-btn--secondary"
                  onClick={() => setProfileOpen(false)}
                  disabled={profSaving}
                >
                  Cancel
                </button>
                <button type="submit" className="tc-btn tc-btn--primary" disabled={profSaving}>
                  {profSaving ? "Saving..." : "Save Profile"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <div className="ct-shell">
        <aside
          className={`ct-sidebar${drawerOpen ? " is-open" : ""}`}
          aria-label={role === "admin" ? "Admin navigation" : "Teacher navigation"}
        >
          <div className="ct-sidebar__brand">
            <Link href={role === "admin" ? "/admin" : "/teacher"} aria-label={`CogniTara ${role} home`} onClick={() => setDrawerOpen(false)}>
              <CtBrandMark />
              <CtWordmark />
            </Link>
            <span className="ct-brand-tag">{role === "admin" ? "Admin" : "Teacher"}</span>
            <button
              type="button"
              className="ct-iconbtn ct-iconbtn--ghost ct-sidebar__close"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close navigation"
            >
              <CtIco name="i-x" />
            </button>
          </div>

          <div className="ct-sidebar__scroll">
            {role === "admin" ? (
              <Link className="ct-school" href="/admin/school-settings" title="Edit school profile and logo" onClick={() => setDrawerOpen(false)}>
                <span className="ct-school__crest">
                  {school?.school_logo_b64 ? (
                    <img src={school.school_logo_b64} alt={`${schoolName} logo`} />
                  ) : (
                    schoolInitials
                  )}
                </span>
                <span className="ct-school__txt">
                  <strong>{schoolName}</strong>
                  <em>{schoolTerm}, {schoolSession}</em>
                </span>
              </Link>
            ) : (
              <div className="ct-school">
                <span className="ct-school__crest">
                  {school?.school_logo_b64 ? (
                    <img src={school.school_logo_b64} alt={`${schoolName} logo`} />
                  ) : (
                    schoolInitials
                  )}
                </span>
                <span className="ct-school__txt">
                  <strong>{schoolName}</strong>
                  <em>{schoolTerm}, {schoolSession}</em>
                </span>
              </div>
            )}

            {role === "admin" ? (
              <>
                <nav className="ct-nav" aria-label="Workspace">
                  <span className="ct-nav__label">Workspace</span>
                  <Link className={`ct-nav__link${active === "overview" ? " is-active" : ""}`} href="/admin" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-home" /><span className="ct-nav__text">Overview</span>
                  </Link>
                  <Link className={`ct-nav__link${active === "exams" ? " is-active" : ""}`} href="/admin#sec-exams" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-doc" /><span className="ct-nav__text">Exams</span>
                    {Boolean(counts?.exams_count) && <span className="ct-nav__badge">{counts?.exams_count}</span>}
                  </Link>
                  <Link className={`ct-nav__link${active === "control" ? " is-active" : ""}`} href="/admin/exams-management" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-live" /><span className="ct-nav__text">Exam Control Center</span>
                  </Link>
                  <Link className={`ct-nav__link${active === "jamb_cbt" ? " is-active" : ""}`} href="/admin/jamb-cbt" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-layers" /><span className="ct-nav__text">JAMB CBT</span>
                  </Link>
                  <Link className={`ct-nav__link${active === "common_entrance" ? " is-active" : ""}`} href="/admin/common-entrance" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-grad" /><span className="ct-nav__text">Common Entrance</span>
                  </Link>
                  <Link className={`ct-nav__link${active === "support" ? " is-active" : ""}`} href="/admin/support" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-activity" /><span className="ct-nav__text">Live Support &amp; Pause</span>
                    {Boolean(counts?.live_count) && <span className="ct-nav__badge">{counts?.live_count}</span>}
                  </Link>
                </nav>

                <nav className="ct-nav" aria-label="People">
                  <span className="ct-nav__label">People</span>
                  <Link className={`ct-nav__link${active === "teachers" ? " is-active" : ""}`} href="/admin/teachers" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-teacher" /><span className="ct-nav__text">Teachers</span>
                  </Link>
                  <Link className={`ct-nav__link${active === "students" ? " is-active" : ""}`} href="/admin/students" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-users" /><span className="ct-nav__text">Students</span>
                  </Link>
                  <Link className={`ct-nav__link${active === "approvals" ? " is-active" : ""}`} href="/admin/pending-students" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-clock" /><span className="ct-nav__text">Approvals</span>
                    {Boolean(counts?.pending_count) && (
                      <span className="ct-nav__badge ct-nav__badge--warn">{counts?.pending_count}</span>
                    )}
                  </Link>
                  <Link className={`ct-nav__link${active === "add_admin" ? " is-active" : ""}`} href="/admin/add-admin" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-shield" /><span className="ct-nav__text">Administrators</span>
                  </Link>
                </nav>

                <nav className="ct-nav" aria-label="Reports and settings">
                  <span className="ct-nav__label">Reports &amp; Settings</span>
                  <Link className={`ct-nav__link${active === "results" ? " is-active" : ""}`} href="/admin/results" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-chart" /><span className="ct-nav__text">Results</span>
                  </Link>
                  <Link className={`ct-nav__link${active === "analytics" ? " is-active" : ""}`} href="/admin/school-analytics" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-trend" /><span className="ct-nav__text">School Analytics</span>
                  </Link>
                  <Link className={`ct-nav__link${active === "usage_insights" ? " is-active" : ""}`} href="/admin/usage-insights" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-activity" /><span className="ct-nav__text">Usage &amp; Adoption</span>
                  </Link>
                  <Link className={`ct-nav__link${active === "attempts" ? " is-active" : ""}`} href="/admin/exam-attempts" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-layers" /><span className="ct-nav__text">Exam Attempts</span>
                  </Link>
                  <Link className={`ct-nav__link${active === "settings" ? " is-active" : ""}`} href="/admin/school-settings" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-settings" /><span className="ct-nav__text">School Settings</span>
                  </Link>
                  <Link className={`ct-nav__link${active === "logs" ? " is-active" : ""}`} href="/admin/audit-logs" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-book" /><span className="ct-nav__text">Audit Logs</span>
                  </Link>
                  <Link className={`ct-nav__link${active === "warnings" ? " is-active" : ""}`} href="/admin/warning-logs" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-alert" /><span className="ct-nav__text">Warning Logs</span>
                  </Link>
                </nav>

                <nav className="ct-nav" aria-label="Cloud and account">
                  <span className="ct-nav__label">Cloud &amp; Account</span>
                  <Link className={`ct-nav__link${active === "cloud_licence" ? " is-active" : ""}`} href="/admin/cloud?tab=licence" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-key" /><span className="ct-nav__text">Licence &amp; Billing</span>
                  </Link>
                  <Link className={`ct-nav__link${active === "cloud_backups" ? " is-active" : ""}`} href="/admin/cloud?tab=backups" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-server" /><span className="ct-nav__text">Cloud Backups</span>
                  </Link>
                </nav>
              </>
            ) : (
              <>
                <nav className="ct-nav" aria-label="Teaching">
                  <span className="ct-nav__label">Teaching</span>
                  <Link className={`ct-nav__link${active === "dashboard" ? " is-active" : ""}`} href="/teacher" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-home" /><span className="ct-nav__text">Dashboard</span>
                  </Link>
                  <Link className={`ct-nav__link${active === "control" ? " is-active" : ""}`} href="/teacher/exams-management" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-live" /><span className="ct-nav__text">Exam Control Center</span>
                  </Link>
                  <Link className={`ct-nav__link${active === "add_exam" ? " is-active" : ""}`} href="/teacher/create-exam" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-file-plus" /><span className="ct-nav__text">Create Exam</span>
                  </Link>
                  <Link className={`ct-nav__link${active === "jamb_cbt" ? " is-active" : ""}`} href="/teacher/jamb-cbt" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-layers" /><span className="ct-nav__text">JAMB CBT</span>
                  </Link>
                  <Link className={`ct-nav__link${active === "import" ? " is-active" : ""}`} href="/teacher/import-exam" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-upload" /><span className="ct-nav__text">Import Exam</span>
                  </Link>
                  <Link className={`ct-nav__link${active === "support" ? " is-active" : ""}`} href="/teacher/support" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-activity" /><span className="ct-nav__text">Live Support</span>
                    {Boolean(counts?.live_count) && <span className="ct-nav__badge">{counts?.live_count}</span>}
                  </Link>
                  {teacherHasCeAccess && (
                    <Link className={`ct-nav__link${active === "common_entrance" ? " is-active" : ""}`} href="/teacher/common-entrance" onClick={() => setDrawerOpen(false)}>
                      <CtIco name="i-grad" /><span className="ct-nav__text">Common Entrance</span>
                    </Link>
                  )}
                  {teacherStudentRegMode !== "disabled" && (
                    <Link className={`ct-nav__link${active === "add_student" ? " is-active" : ""}`} href="/teacher/add-student" onClick={() => setDrawerOpen(false)}>
                      <CtIco name="i-users" /><span className="ct-nav__text">Register Student</span>
                    </Link>
                  )}
                </nav>

                <nav className="ct-nav" aria-label="Insights">
                  <span className="ct-nav__label">Insights</span>
                  <Link className={`ct-nav__link${active === "analytics" ? " is-active" : ""}`} href="/teacher/analytics" onClick={() => setDrawerOpen(false)}>
                    <CtIco name="i-chart" /><span className="ct-nav__text">Class Analytics</span>
                  </Link>
                  {(isClassTeacher ?? true) && (
                    <Link className={`ct-nav__link${active === "progression" ? " is-active" : ""}`} href="/teacher/progression" onClick={() => setDrawerOpen(false)}>
                      <CtIco name="i-trend" /><span className="ct-nav__text">Student Progression</span>
                    </Link>
                  )}
                </nav>
              </>
            )}
          </div>

          <div className="ct-sidebar__foot">
            {role === "admin" ? (
              <Link className="ct-btn ct-btn--soft ct-btn--sm ct-btn--block" href="/admin/exams-management" onClick={() => setDrawerOpen(false)}>
                <CtIco name="i-live" /><span className="ct-hide-collapsed">Exam Control</span>
              </Link>
            ) : (
              <Link className="ct-btn ct-btn--primary ct-btn--sm ct-btn--block" href="/teacher/create-exam" onClick={() => setDrawerOpen(false)}>
                <CtIco name="i-plus" /><span className="ct-hide-collapsed">New Exam</span>
              </Link>
            )}
          </div>
        </aside>

        <div className="ct-main">
          <header className="ct-topbar">
            <button
              type="button"
              className="ct-iconbtn ct-iconbtn--ghost ct-topbar__menu"
              onClick={() => setDrawerOpen((v) => !v)}
              aria-label="Open navigation"
            >
              <CtIco name="i-menu" />
            </button>
            <button
              type="button"
              className="ct-iconbtn ct-iconbtn--ghost ct-topbar__collapse"
              onClick={toggleSidebarCollapse}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <CtIco name="i-sidebar" />
            </button>

            <nav className="ct-crumbs" aria-label="Breadcrumb">
              <Link href={parentHref}>{parentLabel}</Link>
              <CtIco name="i-chevron-right" />
              <strong>{crumb}</strong>
            </nav>

            <div className="ct-topbar__actions">
              <button
                type="button"
                className="ct-search-trigger"
                onClick={() => {
                  setPaletteOpen(true);
                  setPaletteQuery("");
                  setPaletteIdx(0);
                }}
                aria-label="Open command palette (Ctrl+K)"
              >
                <CtIco name="i-search" className="ct-ico--sm" />
                <span>{role === "admin" ? "Jump to page or action..." : "Jump to action..."}</span>
                <kbd className="ct-kbd">Ctrl K</kbd>
              </button>

              <button
                type="button"
                id="ctCopilotTopbarBtn"
                className="ct-cop-trigger"
                data-ct-copilot-toggle="true"
                data-ct-copilot-role={role}
                data-ct-copilot-user={displayUser}
                data-ct-copilot-school={schoolName}
                aria-pressed={copilot.open}
                aria-label="Open CogniTara Copilot (Ctrl+J)"
                title="CogniTara Copilot (Ctrl+J)"
                onClick={copilot.toggle}
              >
                <CopilotEmblem size="sm" state={copilot.busy ? "thinking" : copilot.emblemState} />
                <span className="ct-cop-trigger__label">Copilot</span>
              </button>

              <CtThemeToggle variant="ct" />

              {role === "admin" && (
                <Link
                  className="ct-iconbtn"
                  href="/admin/pending-students"
                  title="Pending student approvals"
                  aria-label="Pending student approvals"
                >
                  <CtIco name="i-bell" />
                  {Boolean(counts?.pending_count) && (
                    <b className="ct-iconbtn__badge">{counts?.pending_count}</b>
                  )}
                </Link>
              )}

              <div className={`ct-dropdown${userMenuOpen ? " is-open" : ""}`} ref={userMenuRef}>
                <button
                  type="button"
                  className="ct-userpill"
                  onClick={() => setUserMenuOpen((v) => !v)}
                  aria-haspopup="menu"
                  aria-expanded={userMenuOpen}
                >
                  <span className="ct-avatar ct-avatar--xs ct-avatar--person">
                    {meUser?.photo_url ? (
                      <img
                        src={meUser.photo_url}
                        alt={displayUser}
                        style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%" }}
                      />
                    ) : (
                      <svg className="ct-avatar__glyph" viewBox="0 0 24 24" aria-hidden="true">
                        <use href="/static/icons/cognitara-icons.svg#i-person-avatar" />
                      </svg>
                    )}
                  </span>
                  <span className="ct-userpill__name">{displayUser}</span>
                  <CtIco name="i-chevron-down" />
                </button>
                <div className="ct-menu" role="menu">
                  <div className="ct-menu__head">
                    <strong>{displayUser}</strong>
                    <span>{subtitle || `${roleBadgeLabel} · ${schoolName}`}</span>
                  </div>
                  <button
                    type="button"
                    className="ct-menu__item"
                    role="menuitem"
                    onClick={openProfileModal}
                    style={{ width: "100%", border: "none", background: "transparent", cursor: "pointer", textAlign: "left" }}
                  >
                    <CtIco name="i-settings" />Edit Profile
                  </button>
                  {role === "admin" ? (
                    <>
                      <Link className="ct-menu__item" role="menuitem" href="/admin" onClick={() => setUserMenuOpen(false)}>
                        <CtIco name="i-home" />Admin Dashboard
                      </Link>
                      <Link className="ct-menu__item" role="menuitem" href="/admin/school-settings" onClick={() => setUserMenuOpen(false)}>
                        <CtIco name="i-settings" />School Settings
                      </Link>
                      <Link className="ct-menu__item" role="menuitem" href="/admin/add-admin" onClick={() => setUserMenuOpen(false)}>
                        <CtIco name="i-shield" />Manage Administrators
                      </Link>
                      <Link className="ct-menu__item" role="menuitem" href="/admin/cloud?tab=licence" onClick={() => setUserMenuOpen(false)}>
                        <CtIco name="i-key" />Licence &amp; Cloud Backups
                      </Link>
                    </>
                  ) : (
                    <>
                      <Link className="ct-menu__item" role="menuitem" href="/teacher" onClick={() => setUserMenuOpen(false)}>
                        <CtIco name="i-home" />Dashboard
                      </Link>
                      <Link className="ct-menu__item" role="menuitem" href="/teacher/exams-management" onClick={() => setUserMenuOpen(false)}>
                        <CtIco name="i-live" />Exam Control Center
                      </Link>
                      <Link className="ct-menu__item" role="menuitem" href="/teacher/analytics" onClick={() => setUserMenuOpen(false)}>
                        <CtIco name="i-chart" />Analytics
                      </Link>
                    </>
                  )}
                  <div className="ct-menu__sep" />
                  <button
                    type="button"
                    className="ct-menu__item ct-menu__item--danger"
                    role="menuitem"
                    onClick={handleLogout}
                    style={{ width: "100%", border: "none", background: "transparent", cursor: "pointer", textAlign: "left" }}
                  >
                    <CtIco name="i-logout" />Log out
                  </button>
                </div>
              </div>
            </div>
          </header>

          <main className="ct-content ct-enter" id="main" data-nav-active={active}>
            {children}
            <footer className="ct-foot">
              CogniTara Online Examination Server · {schoolName}
              {school?.school_code ? ` · School ID ${school.school_code}` : ""}
            </footer>
          </main>
        </div>
      </div>
    </>
  );
}

export function AdminShell({
  active,
  crumb,
  parentHref = "/admin",
  parentLabel = "Admin",
  school,
  username,
  counts,
  children,
}: {
  active: string;
  crumb: string;
  parentHref?: string;
  parentLabel?: string;
  school?: OfflineSchoolMeta | null;
  username?: string;
  counts?: OfflineNavCounts;
  children: React.ReactNode;
}) {
  return (
    <OfflineShellBase
      role="admin"
      active={active}
      crumb={crumb}
      parentHref={parentHref}
      parentLabel={parentLabel}
      school={school}
      username={username}
      counts={counts}
    >
      {children}
    </OfflineShellBase>
  );
}

export function TeacherShell({
  active,
  crumb,
  parentHref = "/teacher",
  parentLabel = "Teacher",
  school,
  username,
  subtitle,
  counts,
  isClassTeacher = true,
  children,
}: {
  active: string;
  crumb: string;
  parentHref?: string;
  parentLabel?: string;
  school?: OfflineSchoolMeta | null;
  username?: string;
  subtitle?: string;
  counts?: OfflineNavCounts;
  isClassTeacher?: boolean;
  children: React.ReactNode;
}) {
  return (
    <OfflineShellBase
      role="teacher"
      active={active}
      crumb={crumb}
      parentHref={parentHref}
      parentLabel={parentLabel}
      school={school}
      username={username}
      subtitle={subtitle}
      counts={counts}
      isClassTeacher={isClassTeacher}
    >
      {children}
    </OfflineShellBase>
  );
}
