"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CtIco } from "@/components/portal/CtIco";
import { AdminShell, OfflineSchoolMeta, showCtToast } from "@/components/portal/OfflineShell";

export default function AdminAddAdminPage() {
  const router = useRouter();
  const [school, setSchool] = useState<OfflineSchoolMeta | null>(null);
  const [admins, setAdmins] = useState<any[]>([]);
  const [currentAdminLocalId, setCurrentAdminLocalId] = useState<number | null>(null);
  const [currentAdminIsSuper, setCurrentAdminIsSuper] = useState(false);

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [saving, setSaving] = useState(false);

  const [editTarget, setEditTarget] = useState<any | null>(null);
  const [editFullName, setEditFullName] = useState("");
  const [editUsername, setEditUsername] = useState("");
  const [editPassword, setEditPassword] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  const loadData = useCallback(async () => {
    const [cRes, rRes] = await Promise.all([
      fetch("/api/v1/portal/control", { credentials: "include" }),
      fetch("/api/v1/portal/roster", { credentials: "include" }),
    ]);
    if (rRes.status === 401 || rRes.status === 403) {
      router.replace("/");
      return;
    }
    const c = cRes.ok ? await cRes.json() : null;
    const r = await rRes.json();
    if (c?.ok) setSchool(c.school);
    if (r?.ok) {
      setAdmins(r.admins || []);
      setCurrentAdminLocalId(r.current_admin_local_id ?? null);
      setCurrentAdminIsSuper(Boolean(r.current_admin_is_super));
    }
  }, [router]);

  useEffect(() => {
    void loadData();
    const onProfileUpdated = () => void loadData();
    window.addEventListener("ct:profile-updated", onProfileUpdated);
    return () => {
      window.removeEventListener("ct:profile-updated", onProfileUpdated);
    };
  }, [loadData]);

  const createAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 2) {
      showCtToast("Enter the administrator's full name.", "bad");
      return;
    }
    if (password.length < 6) {
      showCtToast("Password must be at least 6 characters.", "bad");
      return;
    }
    if (password !== confirmPw) {
      showCtToast("Passwords do not match.", "bad");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/v1/portal/roster", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          kind: "admin",
          full_name: fullName.trim(),
          username: username.trim(),
          password,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        showCtToast(json.message || "Could not create administrator.", "bad");
        return;
      }
      showCtToast(json.message || "Administrator created.", "ok");
      setFullName("");
      setUsername("");
      setPassword("");
      setConfirmPw("");
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (adm: any) => {
    setEditTarget(adm);
    setEditFullName(String(adm.full_name || adm.username || ""));
    setEditUsername(String(adm.username || ""));
    setEditPassword("");
  };

  const saveEditAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    if (editFullName.trim().length < 2) {
      showCtToast("Name must be at least 2 characters.", "bad");
      return;
    }
    if (editUsername.trim().length < 3) {
      showCtToast("Username must be at least 3 characters.", "bad");
      return;
    }
    if (editPassword.length > 0 && editPassword.length < 6) {
      showCtToast("New password must be at least 6 characters.", "bad");
      return;
    }
    setEditSaving(true);
    try {
      const payload: Record<string, unknown> = {
        kind: "admin",
        local_id: editTarget.local_id,
        full_name: editFullName.trim(),
        username: editUsername.trim(),
      };
      if (editPassword.length > 0) {
        payload.password = editPassword;
      }
      const res = await fetch("/api/v1/portal/roster", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        showCtToast(json.message || "Could not update administrator.", "bad");
        return;
      }
      showCtToast(json.message || "Administrator updated.", "ok");
      const editedSelfOrSuper =
        Number(editTarget.local_id) === Number(currentAdminLocalId) || Boolean(editTarget.is_super_admin);
      setEditTarget(null);
      await loadData();
      if (editedSelfOrSuper) {
        window.dispatchEvent(new CustomEvent("ct:profile-updated"));
      }
    } finally {
      setEditSaving(false);
    }
  };

  const deleteAdmin = async (adm: any) => {
    if (adm.is_super_admin) {
      showCtToast("The primary desktop Super Admin account cannot be removed.", "bad");
      return;
    }
    if (!window.confirm(`Remove administrator "${adm.full_name || adm.username}" (@${adm.username})?`)) return;
    const res = await fetch(`/api/v1/portal/roster?kind=admin&local_id=${adm.local_id}`, {
      method: "DELETE",
      credentials: "include",
    });
    const json = await res.json();
    if (res.ok && json.ok) {
      showCtToast("Administrator removed.", "ok");
      await loadData();
    } else {
      showCtToast(json.message || "Could not delete administrator.", "bad");
    }
  };

  return (
    <div className="ct-app ad-studio">
      <AdminShell active="add_admin" crumb="Administrators" school={school}>
        <header className="tc-head">
          <div className="tc-head__txt">
            <span className="tc-eyebrow">Access Control &amp; Governance</span>
            <h1>School Administrators</h1>
            <p>
              Provision delegated exam officers with their own personal full name and credentials. Only the primary
              desktop-registered Super Admin represents the school identity.
            </p>
          </div>
        </header>

        <div className="adm-grid">
          <section className="af-card">
            <div className="af-head">
              <h2>Create Administrator</h2>
              <p>Each co-administrator signs in with their own personal name and username.</p>
            </div>
            <form onSubmit={createAdmin}>
              <div style={{ padding: 20, display: "grid", gap: 14 }}>
                <div className="af-field">
                  <label className="af-label">
                    <span>
                      Full Name<span className="af-req">*</span>
                    </span>
                  </label>
                  <input
                    className="af-input"
                    placeholder="e.g. Mrs. Ngozi Adeyemi"
                    minLength={2}
                    maxLength={140}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                  />
                </div>
                <div className="af-field">
                  <label className="af-label">
                    <span>
                      Admin Username<span className="af-req">*</span>
                    </span>
                  </label>
                  <input
                    className="af-input"
                    placeholder="e.g. exam_officer"
                    minLength={3}
                    maxLength={80}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                  />
                </div>
                <div className="af-field">
                  <label className="af-label">
                    <span>
                      Password<span className="af-req">*</span>
                    </span>
                  </label>
                  <input
                    type="password"
                    className="af-input"
                    placeholder="Minimum 6 characters"
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="af-field">
                  <label className="af-label">
                    <span>
                      Confirm Password<span className="af-req">*</span>
                    </span>
                  </label>
                  <input
                    type="password"
                    className="af-input"
                    placeholder="Repeat password"
                    value={confirmPw}
                    onChange={(e) => setConfirmPw(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div className="af-foot">
                <button type="submit" className="tc-btn tc-btn--primary" disabled={saving}>
                  <CtIco name="i-shield" className="ct-ico--sm" />
                  {saving ? "Creating..." : "Create Administrator"}
                </button>
              </div>
            </form>
          </section>

          <section className="tc-card">
            <div className="tc-card__head">
              <div className="tc-card__title">
                <h2>Active Administrators ({admins.length})</h2>
                <p>The primary Super Admin account is protected and cannot be removed.</p>
              </div>
            </div>
            <div className="tc-table-wrap">
              <table className="tc-table ad-dash-table">
                <thead>
                  <tr>
                    <th>Full Name</th>
                    <th>Username</th>
                    <th>Role</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {admins.map((a) => {
                    const isSuper = Boolean(a.is_super_admin);
                    const isSelf = currentAdminLocalId !== null && Number(a.local_id) === Number(currentAdminLocalId);
                    const canEdit = !isSuper || currentAdminIsSuper;
                    return (
                      <tr key={a.local_id}>
                        <td>
                          <strong>{a.full_name || a.username}</strong>
                          {isSelf && (
                            <span style={{ marginLeft: 6, fontSize: 11.5, color: "var(--ct-ink-3)" }}>(You)</span>
                          )}
                        </td>
                        <td className="tc-mono">@{a.username}</td>
                        <td>
                          {isSuper ? (
                            <span className="tc-pill tc-pill--ok">
                              <CtIco name="i-shield" className="ct-ico--xs" />
                              Super Admin
                            </span>
                          ) : (
                            <span className="tc-pill">Administrator</span>
                          )}
                        </td>
                        <td>
                          <div className="tc-actions" style={{ justifyContent: "flex-end", gap: 6 }}>
                            {canEdit && (
                              <button
                                type="button"
                                className="tc-btn tc-btn--secondary tc-btn--sm"
                                onClick={() => openEditModal(a)}
                                title={isSuper ? "Edit Super Admin" : "Edit administrator"}
                              >
                                Edit
                              </button>
                            )}
                            {!isSuper && (
                              <button
                                type="button"
                                className="tc-btn tc-btn--ghost tc-btn--icon"
                                style={{ color: "var(--tc-bad)" }}
                                disabled={admins.length <= 1 || isSelf}
                                onClick={() => void deleteAdmin(a)}
                                title={isSelf ? "You cannot remove your own active account" : "Remove administrator"}
                              >
                                <CtIco name="i-trash" className="ct-ico--sm" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {editTarget && (
          <div
            className="ct-palette is-open"
            style={{ display: "flex", zIndex: 85 }}
            onClick={(e) => {
              if (e.target === e.currentTarget && !editSaving) setEditTarget(null);
            }}
          >
            <div
              className="ct-palette__box"
              role="dialog"
              aria-modal="true"
              aria-label="Edit Administrator"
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
                  <strong style={{ display: "block", fontSize: 15 }}>
                    {editTarget.is_super_admin ? "Edit Super Admin" : "Edit Administrator"}
                  </strong>
                  <span style={{ fontSize: 12, color: "var(--ct-ink-3)" }}>@{editTarget.username}</span>
                </div>
                <button
                  type="button"
                  className="ct-iconbtn ct-iconbtn--ghost"
                  onClick={() => setEditTarget(null)}
                  disabled={editSaving}
                  aria-label="Close modal"
                >
                  <CtIco name="i-x" />
                </button>
              </div>
              <form onSubmit={saveEditAdmin} style={{ padding: 20, display: "grid", gap: 14 }}>
                <div className="af-field">
                  <label className="af-label">
                    <span>
                      {editTarget.is_super_admin ? "School Name" : "Full Name"}
                      <span className="af-req">*</span>
                    </span>
                  </label>
                  <input
                    className="af-input"
                    value={editFullName}
                    onChange={(e) => setEditFullName(e.target.value)}
                    minLength={2}
                    maxLength={140}
                    required
                  />
                  {editTarget.is_super_admin && (
                    <span style={{ fontSize: 11.5, color: "var(--ct-ink-3)", marginTop: 4, display: "block" }}>
                      Updating the Super Admin display name updates the School Name across the portal.
                    </span>
                  )}
                </div>
                <div className="af-field">
                  <label className="af-label">
                    <span>
                      Username<span className="af-req">*</span>
                    </span>
                  </label>
                  <input
                    className="af-input"
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value)}
                    minLength={3}
                    maxLength={80}
                    required
                  />
                </div>
                <div className="af-field">
                  <label className="af-label">
                    <span>New Password (optional)</span>
                  </label>
                  <input
                    type="password"
                    className="af-input"
                    value={editPassword}
                    onChange={(e) => setEditPassword(e.target.value)}
                    placeholder="Leave blank to keep current password"
                    autoComplete="new-password"
                  />
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, paddingTop: 6 }}>
                  <button
                    type="button"
                    className="tc-btn tc-btn--secondary"
                    onClick={() => setEditTarget(null)}
                    disabled={editSaving}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="tc-btn tc-btn--primary" disabled={editSaving}>
                    {editSaving ? "Saving..." : "Save Changes"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </AdminShell>
    </div>
  );
}
