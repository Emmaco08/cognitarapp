"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CtIco } from "@/components/portal/CtIco";
import { OfflineSchoolMeta, showCtToast, TeacherShell } from "@/components/portal/OfflineShell";

export default function TeacherAddStudentPage() {
  const router = useRouter();
  const [school, setSchool] = useState<OfflineSchoolMeta | null>(null);
  const [mode, setMode] = useState<"disabled" | "pending_approval" | "direct_approve">("disabled");
  const [allowedClasses, setAllowedClasses] = useState<string[]>([]);
  const [isRestricted, setIsRestricted] = useState(false);
  const [recentStudents, setRecentStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [manualUser, setManualUser] = useState(false);
  const [password, setPassword] = useState("student123");
  const [studentClass, setStudentClass] = useState("");
  const [specialisation, setSpecialisation] = useState("General");
  const [email, setEmail] = useState("");

  const loadData = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/portal/teacher/students", { credentials: "include" });
      if (res.status === 401 || res.status === 403) {
        router.replace("/");
        return;
      }
      const json = await res.json();
      if (json?.ok) {
        setSchool(json.school || null);
        setMode(json.mode || "disabled");
        const cls = Array.isArray(json.allowed_classes) ? json.allowed_classes : [];
        setAllowedClasses(cls);
        if (cls.length && !studentClass) setStudentClass(cls[0]);
        setIsRestricted(Boolean(json.is_restricted));
        setRecentStudents(json.recent_students || []);
      }
    } finally {
      setLoading(false);
    }
  }, [router, studentClass]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/v1/portal/teacher/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          full_name: fullName,
          username,
          password,
          student_class: studentClass,
          specialisation,
          email,
        }),
      });
      const json = await res.json();
      if (res.ok && json?.ok) {
        showCtToast(json.message || "Student saved.", "ok");
        setFullName("");
        setUsername("");
        setManualUser(false);
        setEmail("");
        await loadData();
      } else {
        showCtToast(json?.message || "Could not register student.", "bad");
      }
    } catch {
      showCtToast("Network error while registering student.", "bad");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ct-app tc-studio">
      <TeacherShell active="add_student" crumb="Register Student" school={school}>
        <header className="tc-head ct-animate-rise">
          <div className="tc-head__txt">
            <span className="tc-eyebrow">Student Enrollment</span>
            <h1>Register Student</h1>
            <p style={{ margin: "4px 0 0", color: "var(--tc-ink-2)", fontSize: 14 }}>
              Enroll new students into your assigned classes under your school administrator&apos;s registration policy.
            </p>
          </div>
          <div className="tc-head__actions">
            <Link href="/teacher" className="tc-btn tc-btn--secondary">
              <CtIco name="i-home" className="ct-ico--sm" />
              Dashboard
            </Link>
          </div>
        </header>

        {loading ? (
          <div className="tc-card" style={{ padding: 36, textAlign: "center", color: "var(--tc-ink-3)" }}>
            Loading student registration policy...
          </div>
        ) : mode === "disabled" ? (
          <section className="tc-card" style={{ padding: 32, textAlign: "center" }}>
            <h2 style={{ margin: "0 0 8px", fontSize: 17 }}>Teacher Student Registration Disabled</h2>
            <p style={{ margin: 0, color: "var(--tc-ink-2)", fontSize: 14 }}>
              Your school administrator currently restricts student registration to administrators only.
            </p>
          </section>
        ) : (
          <div style={{ display: "grid", gap: 18 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "14px 16px",
                borderRadius: 12,
                border: "1px solid var(--tc-line-2)",
                background: "var(--tc-surface-2)",
                fontSize: 13.5,
                color: "var(--tc-ink-2)",
                flexWrap: "wrap",
              }}
            >
              {mode === "direct_approve" ? (
                <>
                  <span className="tc-pill tc-pill--ok">
                    <i className="tc-dot" />
                    Direct Enrollment
                  </span>
                  <span>
                    Students you register go <strong>directly to the active Students list</strong> and can log in immediately.
                  </span>
                </>
              ) : (
                <>
                  <span className="tc-pill tc-pill--warn">
                    <i className="tc-dot" />
                    Pending Approval
                  </span>
                  <span>
                    Students you submit enter the <strong>Admin Pending Approvals</strong> queue before taking exams.
                  </span>
                </>
              )}
            </div>

            <section className="tc-card" style={{ padding: 20 }}>
              <h2 style={{ margin: "0 0 14px", fontSize: 16 }}>Student Details</h2>
              <form onSubmit={(e) => void handleSubmit(e)}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 14 }}>
                  <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                    <span style={{ fontWeight: 600 }}>Full Name *</span>
                    <input
                      className="ct-input"
                      required
                      value={fullName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFullName(val);
                        if (!manualUser) {
                          setUsername(
                            val
                              .trim()
                              .toLowerCase()
                              .replace(/[^a-z0-9]+/g, ".")
                              .replace(/^\.+|\.+$/g, "")
                          );
                        }
                      }}
                      placeholder="e.g. Chinedu Eze"
                    />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                    <span style={{ fontWeight: 600 }}>Login Username *</span>
                    <input
                      className="ct-input tc-mono"
                      required
                      value={username}
                      onChange={(e) => {
                        setUsername(e.target.value);
                        setManualUser(Boolean(e.target.value.trim()));
                      }}
                      placeholder="e.g. chinedu.eze"
                    />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                    <span style={{ fontWeight: 600 }}>Temporary Password *</span>
                    <input
                      className="ct-input tc-mono"
                      required
                      minLength={4}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                    <span style={{ fontWeight: 600 }}>Class *</span>
                    <select className="ct-input" required value={studentClass} onChange={(e) => setStudentClass(e.target.value)}>
                      {allowedClasses.map((cls) => (
                        <option key={cls} value={cls}>
                          {cls}
                        </option>
                      ))}
                    </select>
                    {isRestricted && (
                      <span style={{ fontSize: 11.5, color: "var(--tc-ink-3)" }}>Restricted to your assigned classes</span>
                    )}
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                    <span style={{ fontWeight: 600 }}>Academic Track</span>
                    <input
                      className="ct-input"
                      value={specialisation}
                      onChange={(e) => setSpecialisation(e.target.value)}
                      placeholder="General, Science, Arts, Commercial"
                    />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                    <span style={{ fontWeight: 600 }}>Email (Optional)</span>
                    <input
                      className="ct-input"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="student@school.edu"
                    />
                  </label>
                </div>
                <div style={{ marginTop: 16, display: "flex", justifyContent: "flex-end" }}>
                  <button type="submit" className="tc-btn tc-btn--primary" disabled={saving}>
                    <CtIco name="i-plus" className="ct-ico--sm" />
                    {saving
                      ? "Saving..."
                      : mode === "direct_approve"
                      ? "Register & Approve Student"
                      : "Submit for Admin Approval"}
                  </button>
                </div>
              </form>
            </section>

            <section className="tc-card" style={{ padding: 20 }}>
              <h2 style={{ margin: "0 0 12px", fontSize: 16 }}>
                Recent Students You Registered ({recentStudents.length})
              </h2>
              {recentStudents.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13.5, color: "var(--tc-ink-3)" }}>
                  No students registered by you yet.
                </p>
              ) : (
                <div className="tc-table-wrap ct-table-wrap">
                  <table className="tc-table">
                    <thead>
                      <tr>
                        <th>Student</th>
                        <th>Username</th>
                        <th>Class</th>
                        <th>Track</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentStudents.map((stu) => (
                        <tr key={stu.local_id}>
                          <td><strong>{stu.full_name || stu.username}</strong></td>
                          <td className="tc-mono">@{stu.username}</td>
                          <td><span className="tc-pill">{stu.student_class}</span></td>
                          <td>{stu.specialisation || "General"}</td>
                          <td>
                            {stu.status === "pending" ? (
                              <span className="tc-pill tc-pill--warn">
                                <i className="tc-dot" />
                                Pending Approval
                              </span>
                            ) : (
                              <span className="tc-pill tc-pill--ok">
                                <i className="tc-dot" />
                                Approved
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}
      </TeacherShell>
    </div>
  );
}
