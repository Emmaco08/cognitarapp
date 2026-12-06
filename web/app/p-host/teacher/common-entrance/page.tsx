"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CtIco } from "@/components/portal/CtIco";
import { OfflineSchoolMeta, showCtToast, TeacherShell } from "@/components/portal/OfflineShell";
import { useCopilot } from "@/components/portal/CopilotContext";

type TeacherCeTab = "exams" | "candidates" | "settings";

const TIER_RANK: Record<string, number> = {
  questions_only: 1,
  exam_manager: 2,
  full_access: 3,
  admin: 4,
};

function tierLabel(level: string): string {
  if (level === "full_access") return "Full Access";
  if (level === "exam_manager") return "Exam Manager";
  return "Questions Only";
}

export default function TeacherCommonEntrancePage() {
  const router = useRouter();
  const copilot = useCopilot();

  const [school, setSchool] = useState<OfflineSchoolMeta | null>(null);
  const [classes, setClasses] = useState<string[]>(["JSS 1", "JSS 2", "JSS 3", "SS 1", "SS 2", "SS 3"]);
  const [isGlobalCeAdmin, setIsGlobalCeAdmin] = useState(false);
  const [tab, setTab] = useState<TeacherCeTab>("exams");
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [busy, setBusy] = useState(false);

  const [exams, setExams] = useState<any[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<number>(0);
  const [sections, setSections] = useState<any[]>([]);
  const [questions, setQuestions] = useState<any[]>([]);
  const [candidates, setCandidates] = useState<any[]>([]);
  const [attempts, setAttempts] = useState<any[]>([]);
  const [settings, setSettings] = useState<Record<string, any>>({});

  // Create CE Exam (only for global full_access)
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newExamName, setNewExamName] = useState("");
  const [newExamClass, setNewExamClass] = useState("JSS 1");
  const [newExamDuration, setNewExamDuration] = useState(60);
  const [newExamPassScore, setNewExamPassScore] = useState(50);

  // Add Question state
  const [qSectionId, setQSectionId] = useState<number>(0);
  const [qStem, setQStem] = useState("");
  const [qOpt1, setQOpt1] = useState("");
  const [qOpt2, setQOpt2] = useState("");
  const [qOpt3, setQOpt3] = useState("");
  const [qOpt4, setQOpt4] = useState("");
  const [qAns, setQAns] = useState<"A" | "B" | "C" | "D">("A");
  const [qDiff, setQDiff] = useState<"easy" | "medium" | "hard">("medium");
  const [newSectionName, setNewSectionName] = useState("");

  // Candidate registration state (for full_access)
  const [candName, setCandName] = useState("");
  const [candEmail, setCandEmail] = useState("");
  const [candPhone, setCandPhone] = useState("");

  const loadWorkspace = useCallback(
    async (examIdOverride?: number) => {
      try {
        const targetId = examIdOverride !== undefined ? examIdOverride : selectedExamId;
        const qs = targetId > 0 ? `?exam_local_id=${targetId}` : "";
        const res = await fetch(`/api/v1/portal/common-entrance${qs}`, { credentials: "include" });
        if (res.status === 401) {
          router.replace("/");
          return;
        }
        if (res.status === 403) {
          setForbidden(true);
          return;
        }
        const json = await res.json();
        if (!json?.ok) return;
        setForbidden(false);
        setSchool(json.school || null);
        setIsGlobalCeAdmin(Boolean(json.is_global_ce_admin));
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
        if (json.settings) setSettings(json.settings);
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

  const selectedRank = selectedExam ? TIER_RANK[String(selectedExam.effective_permission || "questions_only")] || 1 : 0;
  const canManageSelected = selectedRank >= 2;
  const canFullSelected = selectedRank >= 3;
  const hasAnyManagerExam = useMemo(
    () => exams.some((e) => (TIER_RANK[String(e.effective_permission || "")] || 0) >= 2),
    [exams]
  );

  useEffect(() => {
    const id = "online-teacher-ce";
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

  return (
    <div className="ct-app tc-studio">
      <TeacherShell active="common_entrance" crumb="Common Entrance" school={school}>
        <header className="tc-head ct-animate-rise">
          <div className="tc-head__txt">
            <span className="tc-eyebrow">Delegated Access</span>
            <h1>Common Entrance Workspace</h1>
            <p style={{ margin: "4px 0 0", color: "var(--tc-ink-2)", fontSize: 14 }}>
              Contribute entrance questions and manage delegated entrance examinations according to your assigned permission tier.
            </p>
          </div>
          <div className="tc-head__actions" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {selectedExam && (
              <button
                type="button"
                className="tc-btn tc-btn--secondary"
                onClick={() =>
                  copilot.openWithPrompt(
                    `Generate 10 balanced multiple-choice entrance questions for Common Entrance "${selectedExam.name}" (${selectedExam.target_class})`
                  )
                }
              >
                <CtIco name="i-sparkle" className="ct-ico--sm" />
                Draft with Copilot
              </button>
            )}
            {isGlobalCeAdmin && (
              <button type="button" className="tc-btn tc-btn--primary" onClick={() => setShowCreateModal(true)}>
                <CtIco name="i-plus" className="ct-ico--sm" />
                New Entrance Exam
              </button>
            )}
          </div>
        </header>

        {loading ? (
          <div className="tc-card" style={{ padding: 36, textAlign: "center", color: "var(--tc-ink-3)" }}>
            Loading Common Entrance Workspace...
          </div>
        ) : forbidden ? (
          <div className="tc-card" style={{ padding: 36, textAlign: "center" }}>
            <h2 style={{ margin: "0 0 8px", fontSize: 17 }}>No Common Entrance Access Delegated</h2>
            <p style={{ margin: 0, color: "var(--tc-ink-2)", fontSize: 14 }}>
              Ask your school administrator to grant you Common Entrance access under Common Entrance &rarr; Delegated Staff.
            </p>
          </div>
        ) : (
          <>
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
              <button
                type="button"
                className={`tc-btn ${tab === "exams" ? "tc-btn--primary" : "tc-btn--secondary"} tc-btn--sm`}
                onClick={() => setTab("exams")}
              >
                <CtIco name="i-doc" className="ct-ico--xs" />
                Assigned Exams &amp; Questions
              </button>
              {hasAnyManagerExam && (
                <button
                  type="button"
                  className={`tc-btn ${tab === "candidates" ? "tc-btn--primary" : "tc-btn--secondary"} tc-btn--sm`}
                  onClick={() => setTab("candidates")}
                >
                  <CtIco name="i-users" className="ct-ico--xs" />
                  Applicants &amp; Attempts
                </button>
              )}
              {isGlobalCeAdmin && (
                <button
                  type="button"
                  className={`tc-btn ${tab === "settings" ? "tc-btn--primary" : "tc-btn--secondary"} tc-btn--sm`}
                  onClick={() => setTab("settings")}
                >
                  <CtIco name="i-settings" className="ct-ico--xs" />
                  Global CE Settings
                </button>
              )}
            </div>

            {showCreateModal && isGlobalCeAdmin && (
              <section className="tc-card" style={{ padding: 20, marginBottom: 18 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                  <h2 style={{ fontSize: 16, margin: 0 }}>Create Common Entrance Exam</h2>
                  <button type="button" className="tc-btn tc-btn--secondary tc-btn--sm" onClick={() => setShowCreateModal(false)}>
                    Close
                  </button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
                  <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                    <span>Exam Title</span>
                    <input className="ct-input" value={newExamName} onChange={(e) => setNewExamName(e.target.value)} placeholder="2026/2027 JSS 1 Entrance" />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                    <span>Target Class</span>
                    <select className="ct-input" value={newExamClass} onChange={(e) => setNewExamClass(e.target.value)}>
                      {classes.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                    <span>Duration (mins)</span>
                    <input type="number" className="ct-input" min={10} max={360} value={newExamDuration} onChange={(e) => setNewExamDuration(Number(e.target.value || 60))} />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                    <span>Cutoff (%)</span>
                    <input type="number" className="ct-input" min={1} max={100} value={newExamPassScore} onChange={(e) => setNewExamPassScore(Number(e.target.value || 50))} />
                  </label>
                </div>
                <div style={{ marginTop: 14, display: "flex", justifyContent: "flex-end" }}>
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

            {tab === "exams" ? (
              <div style={{ display: "grid", gap: 18 }}>
                <section className="tc-card" style={{ padding: 18 }}>
                  <h2 style={{ fontSize: 16, margin: "0 0 12px" }}>Assigned Entrance Examinations</h2>
                  {exams.length === 0 ? (
                    <p style={{ fontSize: 13.5, color: "var(--tc-ink-3)", margin: 0 }}>No Common Entrance exams are available under your current grants yet.</p>
                  ) : (
                    <div className="tc-table-wrap ct-table-wrap">
                      <table className="tc-table">
                        <thead>
                          <tr>
                            <th>Entrance Paper</th>
                            <th>Target Class</th>
                            <th>Your Permission</th>
                            <th>Questions</th>
                            <th>Status</th>
                            <th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {exams.map((ex) => {
                            const rank = TIER_RANK[String(ex.effective_permission || "questions_only")] || 1;
                            const isSelected = Number(ex.local_id) === Number(selectedExamId);
                            return (
                              <tr key={ex.local_id} style={isSelected ? { background: "var(--tc-surface-2)" } : undefined}>
                                <td>
                                  <button
                                    type="button"
                                    style={{ background: "none", border: "none", padding: 0, font: "inherit", fontWeight: 650, cursor: "pointer", color: "inherit", textAlign: "left" }}
                                    onClick={() => {
                                      setSelectedExamId(Number(ex.local_id));
                                      void loadWorkspace(Number(ex.local_id));
                                    }}
                                  >
                                    {ex.name}
                                  </button>
                                </td>
                                <td>{ex.target_class}</td>
                                <td>
                                  <span className="tc-pill">{tierLabel(String(ex.effective_permission || "questions_only"))}</span>
                                </td>
                                <td className="tc-mono">{ex.question_count || 0}</td>
                                <td>
                                  <span className={`tc-badge ${ex.active ? "tc-badge--live" : "tc-badge--draft"}`}>
                                    {ex.active ? "Active" : "Paused"}
                                  </span>
                                </td>
                                <td style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                                  <button
                                    type="button"
                                    className="tc-btn tc-btn--secondary tc-btn--sm"
                                    onClick={() => {
                                      setSelectedExamId(Number(ex.local_id));
                                      void loadWorkspace(Number(ex.local_id));
                                    }}
                                  >
                                    Manage Questions
                                  </button>
                                  {rank >= 2 && (
                                    <button
                                      type="button"
                                      className="tc-btn tc-btn--secondary tc-btn--sm"
                                      disabled={busy}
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
                                  )}
                                  {isGlobalCeAdmin && Number(ex.attempt_count || 0) === 0 && (
                                    <button
                                      type="button"
                                      className="tc-btn tc-btn--danger-soft tc-btn--sm"
                                      disabled={busy}
                                      onClick={() => void postAction({ action: "delete_exam", exam_local_id: ex.local_id })}
                                    >
                                      Delete
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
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
                          Tier: {tierLabel(String(selectedExam.effective_permission || "questions_only"))} · {sections.length} section(s) · {questions.length} question(s)
                        </p>
                      </div>
                      {canManageSelected && (
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <input
                            className="ct-input"
                            style={{ width: 190 }}
                            placeholder="New section name"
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
                      )}
                    </div>

                    <div style={{ padding: 14, borderRadius: 12, border: "1px solid var(--tc-border, var(--ct-border))", marginBottom: 16 }}>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10, marginBottom: 10 }}>
                        <select className="ct-input" value={qSectionId} onChange={(e) => setQSectionId(Number(e.target.value))}>
                          {sections.map((s) => (
                            <option key={s.local_id} value={s.local_id}>{s.section_name}</option>
                          ))}
                        </select>
                        <select className="ct-input" value={qAns} onChange={(e) => setQAns(e.target.value as any)}>
                          <option value="A">Correct Answer: A</option>
                          <option value="B">Correct Answer: B</option>
                          <option value="C">Correct Answer: C</option>
                          <option value="D">Correct Answer: D</option>
                        </select>
                        <select className="ct-input" value={qDiff} onChange={(e) => setQDiff(e.target.value as any)}>
                          <option value="easy">Difficulty: Easy</option>
                          <option value="medium">Difficulty: Medium</option>
                          <option value="hard">Difficulty: Hard</option>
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
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8, marginBottom: 10 }}>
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
                              difficulty: qDiff,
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
                          Add Question
                        </button>
                      </div>
                    </div>

                    {questions.length === 0 ? (
                      <p style={{ fontSize: 13, color: "var(--tc-ink-3)", margin: 0 }}>
                        No questions in this entrance exam yet.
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
                                Q{idx + 1} ({q.section_name} · {String(q.difficulty || "medium").toUpperCase()}): {q.question}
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
                {canFullSelected && selectedExam && (
                  <section className="tc-card" style={{ padding: 18 }}>
                    <h2 style={{ fontSize: 16, margin: "0 0 12px" }}>Register Candidate for {selectedExam.name}</h2>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
                      <input className="ct-input" placeholder="Applicant Full Name" value={candName} onChange={(e) => setCandName(e.target.value)} />
                      <input className="ct-input" placeholder="Email (optional)" value={candEmail} onChange={(e) => setCandEmail(e.target.value)} />
                      <input className="ct-input" placeholder="Phone (optional)" value={candPhone} onChange={(e) => setCandPhone(e.target.value)} />
                      <button
                        type="button"
                        className="tc-btn tc-btn--primary"
                        disabled={busy || !candName.trim()}
                        onClick={async () => {
                          const r = await postAction({
                            action: "register_candidate",
                            exam_local_id: selectedExam.local_id,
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
                )}
                <section className="tc-card" style={{ padding: 18 }}>
                  <h2 style={{ fontSize: 16, margin: "0 0 12px" }}>Candidate Attempts ({attempts.length})</h2>
                  {attempts.length === 0 ? (
                    <p style={{ fontSize: 13.5, color: "var(--tc-ink-3)", margin: 0 }}>No candidate attempts yet for your delegated exams.</p>
                  ) : (
                    <div className="tc-table-wrap ct-table-wrap">
                      <table className="tc-table">
                        <thead>
                          <tr>
                            <th>Candidate</th>
                            <th>Exam</th>
                            <th>Score</th>
                            <th>Status</th>
                            <th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {attempts.map((a) => {
                            const ex = exams.find((e) => Number(e.local_id) === Number(a.exam_local_id));
                            const canApprove = (TIER_RANK[String(ex?.effective_permission || "")] || 0) >= 3;
                            return (
                              <tr key={a.id}>
                                <td>
                                  <strong>{a.full_name || a.username}</strong>
                                </td>
                                <td>{a.exam_name || `Exam #${a.exam_local_id}`}</td>
                                <td className="tc-mono">{a.score}/{a.total} ({Math.round(Number(a.percentage || 0))}%)</td>
                                <td><span className="tc-pill">{String(a.status || "pending")}</span></td>
                                <td style={{ display: "flex", gap: 6 }}>
                                  {canApprove && String(a.status || "pending") === "pending" ? (
                                    <>
                                      <button
                                        type="button"
                                        className="tc-btn tc-btn--ok tc-btn--sm"
                                        disabled={busy}
                                        onClick={() => void postAction({ action: "approve_candidates", attempt_ids: [a.id] })}
                                      >
                                        Approve
                                      </button>
                                      <button
                                        type="button"
                                        className="tc-btn tc-btn--danger-soft tc-btn--sm"
                                        disabled={busy}
                                        onClick={() => void postAction({ action: "reject_candidates", attempt_ids: [a.id] })}
                                      >
                                        Reject
                                      </button>
                                    </>
                                  ) : (
                                    <span style={{ fontSize: 12, color: "var(--tc-ink-3)" }}>View only</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            ) : (
              <section className="tc-card" style={{ padding: 20 }}>
                <h2 style={{ fontSize: 16, margin: "0 0 14px" }}>Global Common Entrance Settings</h2>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
                  <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                    <span>Portal Title</span>
                    <input className="ct-input" value={settings.portal_title || ""} onChange={(e) => setSettings({ ...settings, portal_title: e.target.value })} />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
                    <span>Admission Session</span>
                    <input className="ct-input" value={settings.admission_session || ""} onChange={(e) => setSettings({ ...settings, admission_session: e.target.value })} />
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
                    Save Settings
                  </button>
                </div>
              </section>
            )}
          </>
        )}
      </TeacherShell>
    </div>
  );
}
