"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CtIco } from "@/components/portal/CtIco";
import { AdminShell, OfflineSchoolMeta, showCtToast } from "@/components/portal/OfflineShell";
import { useCopilot } from "@/components/portal/CopilotContext";

type CeTab = "exams" | "candidates" | "simulator" | "delegated" | "settings";

export default function AdminCommonEntrancePage() {
  const router = useRouter();
  const copilot = useCopilot();

  const [school, setSchool] = useState<OfflineSchoolMeta | null>(null);
  const [classes, setClasses] = useState<string[]>(["JSS 1", "JSS 2", "JSS 3", "SS 1", "SS 2", "SS 3"]);
  const [tab, setTab] = useState<CeTab>("exams");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [exams, setExams] = useState<any[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<number>(0);
  const [sections, setSections] = useState<any[]>([]);
  const [questions, setQuestions] = useState<any[]>([]);
  const [candidates, setCandidates] = useState<any[]>([]);
  const [attempts, setAttempts] = useState<any[]>([]);
  const [cePermissions, setCePermissions] = useState<any[]>([]);
  const [teachers, setTeachers] = useState<any[]>([]);
  const [grantTeacherId, setGrantTeacherId] = useState<string>("");
  const [grantExamId, setGrantExamId] = useState<string>("");
  const [grantLevel, setGrantLevel] = useState<"questions_only" | "exam_manager" | "full_access">("questions_only");
  const [settings, setSettings] = useState<Record<string, any>>({
    portal_title: "Entrance Examination Portal",
    institution_name: "",
    admission_session: "2026/2027",
    admission_batch: "Batch A",
    registration_open: true,
    result_visibility: "hidden",
    default_passing_score: 50,
    anti_cheating_profile: "medium",
  });

  // Create CE Exam form state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newExamName, setNewExamName] = useState("");
  const [newExamClass, setNewExamClass] = useState("JSS 1");
  const [newExamDuration, setNewExamDuration] = useState(60);
  const [newExamPassScore, setNewExamPassScore] = useState(50);

  // Add Question form state
  const [qSectionId, setQSectionId] = useState<number>(0);
  const [qStem, setQStem] = useState("");
  const [qOpt1, setQOpt1] = useState("");
  const [qOpt2, setQOpt2] = useState("");
  const [qOpt3, setQOpt3] = useState("");
  const [qOpt4, setQOpt4] = useState("");
  const [qAns, setQAns] = useState<"A" | "B" | "C" | "D">("A");
  const [newSectionName, setNewSectionName] = useState("");

  // Candidate registration state
  const [candName, setCandName] = useState("");
  const [candEmail, setCandEmail] = useState("");
  const [candPhone, setCandPhone] = useState("");
  const [candFilter, setCandFilter] = useState("all");

  // Simulator state
  const [simCutoff, setSimCutoff] = useState(50);
  const [simCapacity, setSimCapacity] = useState(50);

  const loadWorkspace = useCallback(
    async (examIdOverride?: number) => {
      try {
        const targetId = examIdOverride !== undefined ? examIdOverride : selectedExamId;
        const qs = targetId > 0 ? `?exam_local_id=${targetId}` : "";
        const res = await fetch(`/api/v1/portal/common-entrance${qs}`, { credentials: "include" });
        if (res.status === 401 || res.status === 403) {
          router.replace("/");
          return;
        }
        const json = await res.json();
        if (!json?.ok) return;
        setSchool(json.school || null);
        if (Array.isArray(json.classes) && json.classes.length) setClasses(json.classes);
        setExams(json.exams || []);
        const resolvedId = Number(json.selected_exam_id || 0);
        setSelectedExamId(resolvedId);
        const secs = json.sections || [];
        setSections(secs);
        if (secs.length && !qSectionId) setQSectionId(Number(secs[0].local_id));
        setQuestions(json.questions || []);
        setCandidates(json.candidates || []);
        setAttempts(json.attempts || []);
        setCePermissions(json.ce_permissions || []);
        setTeachers(json.teachers || []);
        if (json.settings) setSettings((prev) => ({ ...prev, ...json.settings }));
      } catch {
        // ignore transient network errors
      } finally {
        setLoading(false);
      }
    },
    [router, selectedExamId, qSectionId]
  );

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const selectedExam = useMemo(
    () => exams.find((e) => Number(e.local_id) === Number(selectedExamId)) || null,
    [exams, selectedExamId]
  );

  useEffect(() => {
    const id = "online-admin-ce";
    copilot.registerPageBinding({
      id,
      mode: "live",
      examId: selectedExam ? Number(selectedExam.local_id) : null,
      examName: selectedExam ? String(selectedExam.name) : undefined,
      onReloadQuestions: async () => {
        await loadWorkspace(selectedExamId);
      },
    });
    return () => copilot.clearPageBinding(id);
  }, [copilot, selectedExam, selectedExamId, loadWorkspace]);

  const postAction = async (payload: Record<string, any>) => {
    setBusy(true);
    try {
      const res = await fetch("/api/v1/portal/common-entrance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json?.ok) {
        showCtToast(json?.message || "Action failed.", "bad");
        return null;
      }
      showCtToast(json.message || "Saved.", "ok");
      await loadWorkspace(payload.exam_local_id || selectedExamId);
      return json;
    } catch {
      showCtToast("Network error while saving.", "bad");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const simStats = useMemo(() => {
    const completed = attempts.filter(
      (a) =>
        (!selectedExamId || Number(a.exam_local_id) === Number(selectedExamId)) &&
        String(a.status || "pending") !== "in_progress"
    );
    const total = completed.length;
    const qualified = completed.filter((a) => Number(a.percentage || 0) >= simCutoff);
    const borderline = completed.filter(
      (a) => Number(a.percentage || 0) >= simCutoff - 3 && Number(a.percentage || 0) < simCutoff
    );
    const avg = total
      ? Math.round((completed.reduce((s, a) => s + Number(a.percentage || 0), 0) / total) * 10) / 10
      : 0;
    return {
      total,
      qualifiedCount: qualified.length,
      passRate: total ? Math.round((qualified.length / total) * 1000) / 10 : 0,
      borderline,
      admittedWithinCap: Math.min(simCapacity, qualified.length),
      avg,
    };
  }, [attempts, selectedExamId, simCutoff, simCapacity]);

  const filteredAttempts = useMemo(() => {
    return attempts.filter((a) => {
      if (selectedExamId && Number(a.exam_local_id) !== Number(selectedExamId)) return false;
      if (candFilter !== "all" && String(a.status || "pending") !== candFilter) return false;
      return true;
    });
  }, [attempts, selectedExamId, candFilter]);

  const totalPendingReviews = useMemo(
    () => attempts.filter((a) => String(a.status || "pending") === "pending" && a.completed_at).length,
    [attempts]
  );

  return (
    <div className="ct-app ad-studio">
      <AdminShell active="common_entrance" crumb="Common Entrance" school={school}>
        <header className="tc-head ct-animate-rise">
          <div className="tc-head__txt">
            <h1>Common Entrance &amp; Admissions</h1>
            <p style={{ margin: "4px 0 0", color: "var(--tc-ink-2)", fontSize: 14 }}>
              Author entrance examinations, simulate admission cutoffs, and enroll qualified applicants directly into classes.
            </p>
          </div>
          <div className="tc-head__actions" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="tc-btn tc-btn--secondary"
              onClick={() =>
                copilot.openWithPrompt(
                  selectedExam
                    ? `Generate 10 multiple-choice entrance questions for ${selectedExam.name} (${selectedExam.target_class})`
                    : "Create a new Common Entrance exam for JSS 1 and generate 10 entrance questions"
                )
              }
            >
              <CtIco name="i-sparkle" className="ct-ico--sm" />
              Draft with Copilot
            </button>
            <button type="button" className="tc-btn tc-btn--primary" onClick={() => setShowCreateModal(true)}>
              <CtIco name="i-plus" className="ct-ico--sm" />
              New Entrance Exam
            </button>
          </div>
        </header>

        {/* KPI Strip */}
        <section className="ecc-kpis" style={{ marginBottom: 18 }}>
          <div className="ecc-kpi is-active" style={{ cursor: "default" }}>
            <span className="ecc-kpi__lbl">Entrance Exams</span>
            <strong className="ecc-kpi__val">{exams.length}</strong>
          </div>
          <div className="ecc-kpi" style={{ cursor: "default" }}>
            <span className="ecc-kpi__lbl">Registered Applicants</span>
            <strong className="ecc-kpi__val">{candidates.length}</strong>
          </div>
          <div className="ecc-kpi" style={{ cursor: "default" }}>
            <span className="ecc-kpi__lbl">Completed Attempts</span>
            <strong className="ecc-kpi__val">{attempts.length}</strong>
          </div>
          <div className="ecc-kpi" style={{ cursor: "default" }}>
            <span className="ecc-kpi__lbl">Pending Decisions</span>
            <strong className="ecc-kpi__val">{totalPendingReviews}</strong>
          </div>
        </section>

        {/* Tab Navigation */}
        <div
          style={{
            display: "flex",
            gap: 8,
            flexWrap: "wrap",
            borderBottom: "1px solid var(--tc-border, var(--ct-border))",
            paddingBottom: 10,
            marginBottom: 18,
          }}
        >
          {(
            [
              { id: "exams", label: "Entrance Exams & Questions", icon: "i-doc" },
              { id: "candidates", label: "Applicants & Admissions", icon: "i-users" },
              { id: "simulator", label: "Cutoff Simulator", icon: "i-target" },
              { id: "delegated", label: `Delegated Staff (${cePermissions.length})`, icon: "i-teacher" },
              { id: "settings", label: "Portal Settings", icon: "i-settings" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              className={`tc-btn ${tab === t.id ? "tc-btn--primary" : "tc-btn--secondary"} tc-btn--sm`}
              onClick={() => setTab(t.id)}
            >
              <CtIco name={t.icon} className="ct-ico--xs" />
              {t.label}
            </button>
          ))}
        </div>

        {showCreateModal && (
          <section className="tc-card" style={{ padding: 20, marginBottom: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h2 style={{ fontSize: 16, margin: 0 }}>Create Common Entrance Exam</h2>
              <button type="button" className="tc-btn tc-btn--secondary tc-btn--sm" onClick={() => setShowCreateModal(false)}>
                Close
              </button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                <span>Entrance Exam Title</span>
                <input
                  className="ct-input"
                  value={newExamName}
                  onChange={(e) => setNewExamName(e.target.value)}
                  placeholder="2026/2027 JSS 1 Common Entrance (Batch A)"
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                <span>Target Admission Class</span>
                <select className="ct-input" value={newExamClass} onChange={(e) => setNewExamClass(e.target.value)}>
                  {classes.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                <span>Duration (mins)</span>
                <input
                  type="number"
                  className="ct-input"
                  min={10}
                  max={360}
                  value={newExamDuration}
                  onChange={(e) => setNewExamDuration(Number(e.target.value || 60))}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                <span>Cutoff / Pass Mark (%)</span>
                <input
                  type="number"
                  className="ct-input"
                  min={1}
                  max={100}
                  value={newExamPassScore}
                  onChange={(e) => setNewExamPassScore(Number(e.target.value || 50))}
                />
              </label>
            </div>
            <div style={{ marginTop: 14, display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button
                type="button"
                className="tc-btn tc-btn--primary"
                disabled={busy}
                onClick={async () => {
                  const res = await postAction({
                    action: "create_exam",
                    name: newExamName,
                    target_class: newExamClass,
                    duration: newExamDuration,
                    passing_score: newExamPassScore,
                  });
                  if (res?.exam_local_id) {
                    setNewExamName("");
                    setShowCreateModal(false);
                    setSelectedExamId(Number(res.exam_local_id));
                  }
                }}
              >
                Create Entrance Exam
              </button>
            </div>
          </section>
        )}

        {loading ? (
          <div className="tc-card" style={{ padding: 36, textAlign: "center", color: "var(--tc-ink-3)" }}>
            Loading Common Entrance Studio...
          </div>
        ) : tab === "exams" ? (
          <div style={{ display: "grid", gap: 18 }}>
            <section className="tc-card" style={{ padding: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
                <h2 style={{ fontSize: 16, margin: 0 }}>Entrance Examinations</h2>
                {exams.length > 0 && (
                  <select
                    className="ad-filter-select"
                    value={selectedExamId}
                    onChange={(e) => {
                      const nxt = Number(e.target.value);
                      setSelectedExamId(nxt);
                      void loadWorkspace(nxt);
                    }}
                  >
                    {exams.map((ex) => (
                      <option key={ex.local_id} value={ex.local_id}>
                        {ex.name} ({ex.target_class} - {ex.question_count || 0} Qs)
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {exams.length === 0 ? (
                <div className="tc-empty">
                  <span className="tc-empty__ico">
                    <CtIco name="i-grad" />
                  </span>
                  <strong>No Common Entrance exams yet</strong>
                  <p>Create your first entrance paper above or ask Admin Copilot to generate a full multi-section entrance exam.</p>
                </div>
              ) : (
                <div className="tc-table-wrap ct-table-wrap">
                  <table className="tc-table">
                    <thead>
                      <tr>
                        <th>Entrance Paper</th>
                        <th>Target Class</th>
                        <th>Duration</th>
                        <th>Cutoff</th>
                        <th>Questions</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {exams.map((ex) => (
                        <tr key={ex.local_id}>
                          <td>
                            <button
                              type="button"
                              style={{ background: "none", border: "none", padding: 0, font: "inherit", fontWeight: 600, cursor: "pointer", color: "inherit", textAlign: "left" }}
                              onClick={() => {
                                setSelectedExamId(Number(ex.local_id));
                                void loadWorkspace(Number(ex.local_id));
                              }}
                            >
                              {ex.name}
                            </button>
                          </td>
                          <td>{ex.target_class}</td>
                          <td>{ex.duration}m</td>
                          <td>{ex.passing_score}%</td>
                          <td>{ex.question_count || 0}</td>
                          <td>
                            <span className={`tc-badge ${ex.active ? "tc-badge--live" : "tc-badge--draft"}`}>
                              {ex.active ? "Active" : "Paused"}
                            </span>
                          </td>
                          <td style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              className="tc-btn tc-btn--secondary tc-btn--sm"
                              onClick={() =>
                                void postAction({
                                  action: "toggle_exam",
                                  exam_local_id: ex.local_id,
                                  active: !ex.active,
                                })
                              }
                            >
                              {ex.active ? "Pause" : "Activate"}
                            </button>
                            {Number(ex.attempt_count || 0) === 0 && (
                              <button
                                type="button"
                                className="tc-btn tc-btn--secondary tc-btn--sm"
                                onClick={() =>
                                  void postAction({
                                    action: "delete_exam",
                                    exam_local_id: ex.local_id,
                                  })
                                }
                              >
                                Delete
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {selectedExam && (
              <section className="tc-card" style={{ padding: 18 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
                  <div>
                    <h2 style={{ fontSize: 16, margin: 0 }}>Question Bank: {selectedExam.name}</h2>
                    <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "var(--tc-ink-3)" }}>
                      {sections.length} section(s) · {questions.length} question(s)
                    </p>
                  </div>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <input
                      className="ct-input"
                      style={{ width: 190 }}
                      placeholder="New section (e.g. Quantitative)"
                      value={newSectionName}
                      onChange={(e) => setNewSectionName(e.target.value)}
                    />
                    <button
                      type="button"
                      className="tc-btn tc-btn--secondary tc-btn--sm"
                      disabled={busy || !newSectionName.trim()}
                      onClick={async () => {
                        const r = await postAction({
                          action: "add_section",
                          exam_local_id: selectedExam.local_id,
                          section_name: newSectionName,
                        });
                        if (r) setNewSectionName("");
                      }}
                    >
                      + Section
                    </button>
                  </div>
                </div>

                {/* Quick Question Composer */}
                <div style={{ padding: 14, borderRadius: 12, border: "1px solid var(--tc-border, var(--ct-border))", marginBottom: 16 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, marginBottom: 10 }}>
                    <select
                      className="ct-input"
                      value={qSectionId}
                      onChange={(e) => setQSectionId(Number(e.target.value))}
                    >
                      {sections.map((s) => (
                        <option key={s.local_id} value={s.local_id}>
                          {s.section_name}
                        </option>
                      ))}
                    </select>
                    <select className="ct-input" value={qAns} onChange={(e) => setQAns(e.target.value as any)}>
                      <option value="A">Correct Answer: A</option>
                      <option value="B">Correct Answer: B</option>
                      <option value="C">Correct Answer: C</option>
                      <option value="D">Correct Answer: D</option>
                    </select>
                  </div>
                  <textarea
                    className="ct-input"
                    rows={2}
                    style={{ width: "100%", marginBottom: 10 }}
                    placeholder="Type entrance question stem..."
                    value={qStem}
                    onChange={(e) => setQStem(e.target.value)}
                  />
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8, marginBottom: 10 }}>
                    <input className="ct-input" placeholder="Option A" value={qOpt1} onChange={(e) => setQOpt1(e.target.value)} />
                    <input className="ct-input" placeholder="Option B" value={qOpt2} onChange={(e) => setQOpt2(e.target.value)} />
                    <input className="ct-input" placeholder="Option C" value={qOpt3} onChange={(e) => setQOpt3(e.target.value)} />
                    <input className="ct-input" placeholder="Option D" value={qOpt4} onChange={(e) => setQOpt4(e.target.value)} />
                  </div>
                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      className="tc-btn tc-btn--primary tc-btn--sm"
                      disabled={busy}
                      onClick={async () => {
                        const r = await postAction({
                          action: "add_questions",
                          exam_local_id: selectedExam.local_id,
                          section_local_id: qSectionId || undefined,
                          question: qStem,
                          option1: qOpt1,
                          option2: qOpt2,
                          option3: qOpt3,
                          option4: qOpt4,
                          answer: qAns,
                        });
                        if (r) {
                          setQStem("");
                          setQOpt1("");
                          setQOpt2("");
                          setQOpt3("");
                          setQOpt4("");
                        }
                      }}
                    >
                      Add Entrance Question
                    </button>
                  </div>
                </div>

                {questions.length === 0 ? (
                  <p style={{ fontSize: 13, color: "var(--tc-ink-3)", margin: 0 }}>
                    No questions added to this entrance exam yet. Add one above or click &ldquo;Draft with Copilot&rdquo;.
                  </p>
                ) : (
                  <div style={{ display: "grid", gap: 10 }}>
                    {questions.map((q, idx) => (
                      <div
                        key={q.local_id}
                        style={{
                          padding: "12px 14px",
                          borderRadius: 10,
                          border: "1px solid var(--tc-border, var(--ct-border))",
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 12,
                          alignItems: "flex-start",
                        }}
                      >
                        <div style={{ fontSize: 13.5 }}>
                          <div style={{ fontWeight: 600, marginBottom: 4 }}>
                            Q{idx + 1} ({q.section_name}): {q.question}
                          </div>
                          <div style={{ fontSize: 12.5, color: "var(--tc-ink-2)" }}>
                            A. {q.option1} · B. {q.option2} · C. {q.option3} · D. {q.option4} (Ans: {q.answer})
                          </div>
                        </div>
                        <button
                          type="button"
                          className="tc-btn tc-btn--secondary tc-btn--sm"
                          onClick={() => void postAction({ action: "delete_question", question_local_id: q.local_id })}
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        ) : tab === "candidates" ? (
          <div style={{ display: "grid", gap: 18 }}>
            <section className="tc-card" style={{ padding: 18 }}>
              <h2 style={{ fontSize: 16, margin: "0 0 12px" }}>Register Walk-In Applicant</h2>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10 }}>
                <input className="ct-input" placeholder="Applicant Full Name" value={candName} onChange={(e) => setCandName(e.target.value)} />
                <input className="ct-input" placeholder="Parent Email (optional)" value={candEmail} onChange={(e) => setCandEmail(e.target.value)} />
                <input className="ct-input" placeholder="Parent Phone (optional)" value={candPhone} onChange={(e) => setCandPhone(e.target.value)} />
                <button
                  type="button"
                  className="tc-btn tc-btn--primary"
                  disabled={busy || !candName.trim()}
                  onClick={async () => {
                    const r = await postAction({
                      action: "register_candidate",
                      exam_local_id: selectedExamId || undefined,
                      full_name: candName,
                      email: candEmail,
                      phone: candPhone,
                    });
                    if (r) {
                      setCandName("");
                      setCandEmail("");
                      setCandPhone("");
                    }
                  }}
                >
                  Register Candidate
                </button>
              </div>
            </section>

            <section className="tc-card" style={{ padding: 18 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
                <h2 style={{ fontSize: 16, margin: 0 }}>Admissions Review Queue</h2>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <select className="ad-filter-select" value={candFilter} onChange={(e) => setCandFilter(e.target.value)}>
                    <option value="all">All Statuses</option>
                    <option value="pending">Pending Decision</option>
                    <option value="approved">Approved &amp; Enrolled</option>
                    <option value="rejected">Rejected</option>
                  </select>
                  <button
                    type="button"
                    className="tc-btn tc-btn--secondary tc-btn--sm"
                    onClick={() =>
                      copilot.openWithPrompt(
                        selectedExam
                          ? `Export printable Common Entrance merit list for ${selectedExam.name}`
                          : "List all Common Entrance candidates and pending admissions"
                      )
                    }
                  >
                    Print Merit List via Copilot
                  </button>
                </div>
              </div>

              {filteredAttempts.length === 0 ? (
                <p style={{ fontSize: 13, color: "var(--tc-ink-3)", margin: 0 }}>No candidate attempts match this filter yet.</p>
              ) : (
                <div className="tc-table-wrap ct-table-wrap">
                  <table className="tc-table">
                    <thead>
                      <tr>
                        <th>Applicant</th>
                        <th>Entrance Paper</th>
                        <th>Score</th>
                        <th>Status</th>
                        <th>Decision</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredAttempts.map((a) => (
                        <tr key={a.id}>
                          <td>
                            <strong>{a.full_name || a.username}</strong>
                            <div style={{ fontSize: 12, color: "var(--tc-ink-3)" }}>@{a.username}</div>
                          </td>
                          <td>{a.exam_name || "Common Entrance"}</td>
                          <td>
                            {a.score}/{a.total} ({Math.round(Number(a.percentage || 0))}%)
                          </td>
                          <td>{String(a.status || "pending").toUpperCase()}</td>
                          <td style={{ display: "flex", gap: 6 }}>
                            {String(a.status || "pending") === "pending" && (
                              <>
                                <button
                                  type="button"
                                  className="tc-btn tc-btn--primary tc-btn--sm"
                                  onClick={() => void postAction({ action: "approve_candidates", attempt_ids: [a.id] })}
                                >
                                  Approve &amp; Enroll
                                </button>
                                <button
                                  type="button"
                                  className="tc-btn tc-btn--secondary tc-btn--sm"
                                  onClick={() => void postAction({ action: "reject_candidates", attempt_ids: [a.id] })}
                                >
                                  Reject
                                </button>
                              </>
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
        ) : tab === "simulator" ? (
          <section className="tc-card" style={{ padding: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 16 }}>
              <div>
                <h2 style={{ fontSize: 16, margin: 0 }}>Interactive Admissions Cutoff Simulator</h2>
                <p style={{ margin: "2px 0 0", fontSize: 13, color: "var(--tc-ink-2)" }}>
                  Preview yield, pass rate, and borderline candidates before approving admissions.
                </p>
              </div>
              <button
                type="button"
                className="tc-btn tc-btn--secondary tc-btn--sm"
                onClick={() =>
                  copilot.openWithPrompt(
                    selectedExam
                      ? `Simulate Common Entrance admissions for ${selectedExam.name} at ${simCutoff}% cutoff with capacity ${simCapacity}`
                      : `Simulate Common Entrance admissions at ${simCutoff}% cutoff`
                  )
                }
              >
                <CtIco name="i-sparkle" className="ct-ico--xs" />
                Analyze in Copilot
              </button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14, marginBottom: 18 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                <span>Cutoff Score: {simCutoff}%</span>
                <input
                  type="range"
                  min={20}
                  max={95}
                  value={simCutoff}
                  style={{ accentColor: "var(--tc-ink, currentColor)", cursor: "pointer" }}
                  onChange={(e) => setSimCutoff(Number(e.target.value))}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                <span>Target Seat Capacity</span>
                <input
                  type="number"
                  className="ct-input"
                  min={1}
                  max={1000}
                  value={simCapacity}
                  onChange={(e) => setSimCapacity(Number(e.target.value || 50))}
                />
              </label>
            </div>
            <div className="ecc-kpis" style={{ marginBottom: 16 }}>
              <div className="ecc-kpi is-active" style={{ cursor: "default" }}>
                <span className="ecc-kpi__lbl">Qualified (&ge; {simCutoff}%)</span>
                <strong className="ecc-kpi__val">{simStats.qualifiedCount}</strong>
              </div>
              <div className="ecc-kpi" style={{ cursor: "default" }}>
                <span className="ecc-kpi__lbl">Pass Rate</span>
                <strong className="ecc-kpi__val">{simStats.passRate}%</strong>
              </div>
              <div className="ecc-kpi" style={{ cursor: "default" }}>
                <span className="ecc-kpi__lbl">Borderline (within 3%)</span>
                <strong className="ecc-kpi__val">{simStats.borderline.length}</strong>
              </div>
              <div className="ecc-kpi" style={{ cursor: "default" }}>
                <span className="ecc-kpi__lbl">Seats Filled</span>
                <strong className="ecc-kpi__val">
                  {simStats.admittedWithinCap} / {simCapacity}
                </strong>
              </div>
            </div>
            {selectedExamId > 0 && simStats.qualifiedCount > 0 && (
              <button
                type="button"
                className="tc-btn tc-btn--primary"
                disabled={busy}
                onClick={() =>
                  void postAction({
                    action: "approve_candidates",
                    exam_local_id: selectedExamId,
                    min_score_pct: simCutoff,
                  })
                }
              >
                Approve &amp; Enroll All Candidates &ge; {simCutoff}%
              </button>
            )}
          </section>
        ) : tab === "delegated" ? (
          <div style={{ display: "grid", gap: 18 }}>
            <section className="tc-card" style={{ padding: 20 }}>
              <h2 style={{ fontSize: 16, margin: "0 0 6px" }}>Delegate Common Entrance Access to a Teacher</h2>
              <p style={{ margin: "0 0 14px", fontSize: 13, color: "var(--tc-ink-2)" }}>
                Choose whether a teacher can only add questions, manage exam sections and status, or hold full Common Entrance access.
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                  <span>Teacher</span>
                  <select className="ct-input" value={grantTeacherId} onChange={(e) => setGrantTeacherId(e.target.value)}>
                    <option value="">Select a teacher...</option>
                    {teachers.map((t) => (
                      <option key={t.local_id} value={t.local_id}>
                        {t.full_name || t.username} (@{t.username})
                      </option>
                    ))}
                  </select>
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                  <span>Scope</span>
                  <select className="ct-input" value={grantExamId} onChange={(e) => setGrantExamId(e.target.value)}>
                    <option value="">All Common Entrance Exams (Global)</option>
                    {exams.map((ex) => (
                      <option key={ex.local_id} value={ex.local_id}>
                        {ex.name} ({ex.target_class})
                      </option>
                    ))}
                  </select>
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                  <span>Permission Tier</span>
                  <select
                    className="ct-input"
                    value={grantLevel}
                    onChange={(e) => setGrantLevel(e.target.value as any)}
                  >
                    <option value="questions_only">Questions Only (Add / Edit / Delete Qs)</option>
                    <option value="exam_manager">Exam Manager (+ Sections, Settings, Toggle)</option>
                    <option value="full_access">Full Access (+ Candidates &amp; Admissions)</option>
                  </select>
                </label>
              </div>
              <div style={{ marginTop: 14, display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className="tc-btn tc-btn--primary tc-btn--sm"
                  disabled={busy || !grantTeacherId}
                  onClick={async () => {
                    const r = await postAction({
                      action: "grant_ce_permission",
                      teacher_local_id: Number(grantTeacherId),
                      ce_exam_local_id: grantExamId ? Number(grantExamId) : null,
                      permission_level: grantLevel,
                    });
                    if (r) setGrantTeacherId("");
                  }}
                >
                  Grant Access
                </button>
              </div>
            </section>

            <section className="tc-card" style={{ padding: 20 }}>
              <h2 style={{ fontSize: 16, margin: "0 0 12px" }}>Active Delegated Staff ({cePermissions.length})</h2>
              {cePermissions.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13.5, color: "var(--tc-ink-3)" }}>
                  No teachers currently have delegated Common Entrance access.
                </p>
              ) : (
                <div className="tc-table-wrap ct-table-wrap">
                  <table className="tc-table">
                    <thead>
                      <tr>
                        <th>Teacher</th>
                        <th>Scope</th>
                        <th>Permission Tier</th>
                        <th>Granted By</th>
                        <th style={{ textAlign: "right" }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cePermissions.map((p) => (
                        <tr key={p.sync_uid}>
                          <td>
                            <strong>{p.teacher_name || p.teacher_username || `Teacher #${p.teacher_local_id}`}</strong>
                            {p.teacher_username && (
                              <span className="tc-mono" style={{ display: "block", fontSize: 11.5, color: "var(--tc-ink-3)" }}>
                                @{p.teacher_username}
                              </span>
                            )}
                          </td>
                          <td>{p.exam_name || (p.ce_exam_local_id ? `Exam #${p.ce_exam_local_id}` : "All Common Entrance Exams")}</td>
                          <td>
                            <span className="tc-pill">
                              {p.permission_level === "full_access"
                                ? "Full Access"
                                : p.permission_level === "exam_manager"
                                ? "Exam Manager"
                                : "Questions Only"}
                            </span>
                          </td>
                          <td>{p.granted_by || "admin"}</td>
                          <td style={{ textAlign: "right" }}>
                            <button
                              type="button"
                              className="tc-btn tc-btn--danger-soft tc-btn--sm"
                              disabled={busy}
                              onClick={() => void postAction({ action: "revoke_ce_permission", sync_uid: p.sync_uid })}
                            >
                              Revoke
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        ) : (
          <section className="tc-card" style={{ padding: 20 }}>
            <h2 style={{ fontSize: 16, margin: "0 0 14px" }}>Entrance Portal Settings</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                <span>Portal Title</span>
                <input
                  className="ct-input"
                  value={settings.portal_title || ""}
                  onChange={(e) => setSettings({ ...settings, portal_title: e.target.value })}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                <span>Admission Session</span>
                <input
                  className="ct-input"
                  value={settings.admission_session || ""}
                  onChange={(e) => setSettings({ ...settings, admission_session: e.target.value })}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                <span>Admission Batch</span>
                <input
                  className="ct-input"
                  value={settings.admission_batch || ""}
                  onChange={(e) => setSettings({ ...settings, admission_batch: e.target.value })}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                <span>Default Cutoff (%)</span>
                <input
                  type="number"
                  className="ct-input"
                  min={1}
                  max={100}
                  value={settings.default_passing_score ?? 50}
                  onChange={(e) => setSettings({ ...settings, default_passing_score: Number(e.target.value || 50) })}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                <span>Result Visibility</span>
                <select
                  className="ct-input"
                  value={settings.result_visibility || "hidden"}
                  onChange={(e) => setSettings({ ...settings, result_visibility: e.target.value })}
                >
                  <option value="hidden">Hidden (School Review Only)</option>
                  <option value="after_review">After Admission Decision</option>
                  <option value="immediate">Immediate Score Slip</option>
                </select>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, paddingTop: 22 }}>
                <input
                  type="checkbox"
                  checked={Boolean(settings.registration_open)}
                  onChange={(e) => setSettings({ ...settings, registration_open: e.target.checked })}
                />
                <span>Public Applicant Registration Open</span>
              </label>
            </div>
            <div style={{ marginTop: 16, display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                className="tc-btn tc-btn--primary"
                disabled={busy}
                onClick={() => void postAction({ action: "update_settings", ...settings })}
              >
                Save Portal Settings
              </button>
            </div>
          </section>
        )}
      </AdminShell>
    </div>
  );
}
