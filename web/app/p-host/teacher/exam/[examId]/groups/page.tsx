"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { CtIco } from "@/components/portal/CtIco";
import { MathText } from "@/components/portal/MathText";
import { OfflineSchoolMeta, showCtToast, TeacherShell } from "@/components/portal/OfflineShell";
import {
  ComposerQuestionDraft,
  OfflineQuestionComposerModal,
} from "@/components/portal/OfflineQuestionComposerModal";
import { PortalConfirmModal } from "@/components/portal/PortalConfirmModal";

interface SectionRow {
  local_id: number;
  section_name: string;
}

interface GroupRow {
  local_id: number;
  section_local_id: number | null;
  group_name: string;
  group_type: string;
  group_content: string;
  instruction_text: string;
  group_image_data?: string;
}

interface QuestionRow {
  local_id: number;
  section_local_id: number | null;
  group_local_id: number | null;
  question: string;
  option1: string;
  option2: string;
  option3: string;
  option4: string;
  answer: string;
  explanation?: string;
  image_data?: string;
  mandatory?: boolean;
}

async function compressGroupImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image format."));
      img.onload = () => {
        const scale = Math.min(1, 960 / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(String(reader.result || ""));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

function TeacherExamGroupsInner() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const examId = Number(params?.examId || 0);
  const querySectionId = Number(searchParams?.get("section") || 0) || null;

  const [school, setSchool] = useState<OfflineSchoolMeta | null>(null);
  const [teacherName, setTeacherName] = useState("Teacher");
  const [examTitle, setExamTitle] = useState("Examination");
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [activeSectionId, setActiveSectionId] = useState<number | null>(querySectionId);
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Add / Edit Group Modal state
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<GroupRow | null>(null);
  const [grpName, setGrpName] = useState("");
  const [grpType, setGrpType] = useState("comprehension");
  const [grpInstr, setGrpInstr] = useState("");
  const [grpContent, setGrpContent] = useState("");
  const [grpImageData, setGrpImageData] = useState("");
  const [grpRemoveImg, setGrpRemoveImg] = useState(false);
  const [savingGroup, setSavingGroup] = useState(false);

  // Add / Edit Question Inside Group Modal
  const [qModalOpen, setQModalOpen] = useState(false);
  const [targetGroupId, setTargetGroupId] = useState<number | null>(null);
  const [editingQuestion, setEditingQuestion] = useState<QuestionRow | null>(null);
  const [savingQuestion, setSavingQuestion] = useState(false);

  // Delete Group Modal
  const [pendingDeleteGroup, setPendingDeleteGroup] = useState<GroupRow | null>(null);
  const [deletingGroup, setDeletingGroup] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [metaRes, detailRes] = await Promise.all([
        fetch("/api/v1/portal/exams", { credentials: "include" }),
        fetch(`/api/v1/portal/exams/${examId}`, { credentials: "include" }),
      ]);
      if (detailRes.status === 401 || detailRes.status === 403) {
        router.replace("/");
        return;
      }
      const meta = metaRes.ok ? await metaRes.json() : null;
      const detail = await detailRes.json();
      if (meta?.ok) {
        setSchool(meta.school);
        setTeacherName(meta.teacher?.full_name || meta.teacher?.username || "Teacher");
      }
      if (detail.ok) {
        setExamTitle(detail.exam?.name || "Examination");
        const secs: SectionRow[] = detail.sections || [];
        setSections(secs);
        setGroups(detail.groups || []);
        setQuestions(detail.questions || []);
        setActiveSectionId((cur) => {
          if (querySectionId && secs.some((s) => Number(s.local_id) === querySectionId)) return querySectionId;
          if (cur && secs.some((s) => Number(s.local_id) === cur)) return cur;
          return secs[0] ? Number(secs[0].local_id) : null;
        });
      }
    } finally {
      setLoading(false);
    }
  }, [examId, querySectionId, router]);

  useEffect(() => {
    if (examId) void loadAll();
  }, [examId, loadAll]);

  const activeSection = useMemo(
    () => sections.find((s) => Number(s.local_id) === Number(activeSectionId)) || sections[0] || null,
    [sections, activeSectionId]
  );

  const visibleGroups = useMemo(
    () =>
      groups.filter(
        (g) => !activeSection || g.section_local_id == null || Number(g.section_local_id) === Number(activeSection.local_id)
      ),
    [groups, activeSection]
  );

  const openCreateGroupModal = () => {
    setEditingGroup(null);
    setGrpName("");
    setGrpType("comprehension");
    setGrpInstr("");
    setGrpContent("");
    setGrpImageData("");
    setGrpRemoveImg(false);
    setGroupModalOpen(true);
  };

  const openEditGroupModal = (g: GroupRow) => {
    setEditingGroup(g);
    setGrpName(g.group_name);
    setGrpType(g.group_type || "comprehension");
    setGrpInstr(g.instruction_text || "");
    setGrpContent(g.group_content || "");
    setGrpImageData(g.group_image_data || "");
    setGrpRemoveImg(false);
    setGroupModalOpen(true);
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grpName.trim()) {
      showCtToast("Enter a group name.", "bad");
      return;
    }
    setSavingGroup(true);
    try {
      const isEdit = Boolean(editingGroup);
      const res = await fetch(`/api/v1/portal/exams/${examId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(
          isEdit
            ? {
                action: "update_group",
                group_local_id: editingGroup!.local_id,
                group_name: grpName.trim(),
                group_type: grpType,
                instruction_text: grpInstr.trim(),
                group_content: grpContent.trim(),
                group_image_data: grpImageData,
                remove_image: grpRemoveImg,
              }
            : {
                action: "add_group",
                section_local_id: activeSection ? Number(activeSection.local_id) : null,
                group_name: grpName.trim(),
                group_type: grpType,
                instruction_text: grpInstr.trim(),
                group_content: grpContent.trim(),
                group_image_data: grpImageData,
              }
        ),
      });
      const json = await res.json();
      if (json.ok) {
        if (isEdit && json.group) {
          setGroups((prev) => prev.map((g) => (g.local_id === editingGroup!.local_id ? json.group : g)));
        } else if (json.group) {
          setGroups((prev) => [...prev, json.group]);
        } else {
          await loadAll();
        }
        setGroupModalOpen(false);
        showCtToast(json.message || "Question group saved.", "ok");
      } else {
        showCtToast(json.message || "Could not save group.", "bad");
      }
    } finally {
      setSavingGroup(false);
    }
  };

  const confirmDeleteGroup = async () => {
    if (!pendingDeleteGroup) return;
    const gid = pendingDeleteGroup.local_id;
    setDeletingGroup(true);
    try {
      const res = await fetch(`/api/v1/portal/exams/${examId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "delete_group", group_local_id: gid }),
      });
      const json = await res.json();
      if (json.ok) {
        setPendingDeleteGroup(null);
        setGroups((prev) => prev.filter((g) => g.local_id !== gid));
        setQuestions((prev) => prev.map((q) => (q.group_local_id === gid ? { ...q, group_local_id: null } : q)));
        showCtToast("Question group deleted.", "ok");
      } else {
        showCtToast(json.message || "Could not delete group.", "bad");
      }
    } finally {
      setDeletingGroup(false);
    }
  };

  const detachQuestionFromGroup = async (qid: number) => {
    const res = await fetch(`/api/v1/portal/exams/${examId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ action: "remove_question_from_group", question_local_id: qid }),
    });
    const json = await res.json();
    if (json.ok) {
      setQuestions((prev) => prev.map((q) => (q.local_id === qid ? { ...q, group_local_id: null } : q)));
      showCtToast("Question detached from group.", "ok");
    }
  };

  const handleSaveGroupQuestion = async (draft: ComposerQuestionDraft): Promise<boolean> => {
    setSavingQuestion(true);
    try {
      const isEdit = Boolean(draft.local_id);
      const res = await fetch(`/api/v1/portal/exams/${examId}/questions`, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          ...draft,
          section_local_id: activeSection ? Number(activeSection.local_id) : null,
          group_local_id: targetGroupId,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        showCtToast(json.message || "Could not save question.", "bad");
        return false;
      }
      if (isEdit && json.question) {
        setQuestions((prev) => prev.map((q) => (q.local_id === Number(draft.local_id) ? { ...q, ...json.question } : q)));
        showCtToast("Question updated.", "ok");
      } else if (json.question) {
        setQuestions((prev) => [...prev, json.question]);
        showCtToast("Question added to group.", "ok");
      } else {
        await loadAll();
      }
      return true;
    } finally {
      setSavingQuestion(false);
    }
  };

  return (
    <div className="ct-app tc-studio">
      <TeacherShell active="control" crumb="Question Groups" school={school} username={teacherName}>
        <div className="eq-wrap">
          <header className="eq-head">
            <div className="eq-head__copy">
              <span className="eq-eyebrow">
                Reading Passages &amp; Groups
                <span className="eq-count-pill">
                  {visibleGroups.length} {visibleGroups.length === 1 ? "group" : "groups"}
                </span>
              </span>
              <h1>{activeSection ? `${activeSection.section_name} · Groups` : `${examTitle} · Groups`}</h1>
              <p>Create comprehension passages, instructions, or sequential question groups for this section.</p>
            </div>
            <div className="eq-head__actions">
              <Link href={`/teacher/exam/${examId}/settings`} className="es-btn es-btn--secondary">
                <CtIco name="i-arrow-left" className="ct-ico--sm" />
                Back to Settings
              </Link>
              <Link
                href={`/teacher/exam/${examId}/questions${activeSection ? `?section=${activeSection.local_id}` : ""}`}
                className="es-btn es-btn--secondary"
              >
                <CtIco name="i-doc" className="ct-ico--sm" />
                Manage Questions
              </Link>
              <button type="button" className="es-btn es-btn--primary" onClick={openCreateGroupModal}>
                <CtIco name="i-plus" className="ct-ico--sm" />
                Add Question Group
              </button>
            </div>
          </header>

          {loading ? (
            <section className="es-card">
              <div className="es-card__body" style={{ textAlign: "center", color: "var(--ct-ink-3)", padding: 40 }}>
                Loading question groups...
              </div>
            </section>
          ) : visibleGroups.length === 0 ? (
            <section className="es-card">
              <div className="es-card__body">
                <div className="empty-sections" style={{ border: "none", background: "transparent" }}>
                  <CtIco name="i-layers" className="ct-ico--lg" />
                  <h4>No Question Groups Yet</h4>
                  <p>Create a comprehension passage or sequential group to keep related questions together.</p>
                  <div style={{ marginTop: 14 }}>
                    <button type="button" className="es-btn es-btn--primary" onClick={openCreateGroupModal}>
                      <CtIco name="i-plus" className="ct-ico--sm" />
                      Add Question Group
                    </button>
                  </div>
                </div>
              </div>
            </section>
          ) : (
            <div style={{ display: "grid", gap: 16 }}>
              {visibleGroups.map((group) => {
                const groupQs = questions.filter((q) => Number(q.group_local_id) === Number(group.local_id));
                const typeLabel =
                  group.group_type === "sequence"
                    ? "Sequential"
                    : group.group_type === "normal"
                    ? "Normal"
                    : "Comprehension";
                return (
                  <article key={group.local_id} className="es-card">
                    <div className="es-card__head">
                      <div className="es-card__title">
                        <CtIco name="i-book" className="ct-ico--sm" />
                        <h2>{group.group_name}</h2>
                      </div>
                      <span className="stat-chip">{typeLabel}</span>
                    </div>
                    <div className="es-card__body" style={{ display: "grid", gap: 12 }}>
                      {group.instruction_text && (
                        <div className="eq-qcard__exp">
                          <strong style={{ color: "var(--ct-ink)" }}>Instruction: </strong>
                          <MathText text={group.instruction_text} />
                        </div>
                      )}
                      {group.group_content && (
                        <div
                          style={{
                            padding: "12px 14px",
                            borderRadius: 10,
                            background: "var(--ct-surface-2)",
                            border: "1px solid var(--ct-line)",
                            fontSize: 13.5,
                            lineHeight: 1.65,
                            color: "var(--ct-ink)",
                            whiteSpace: "pre-wrap",
                          }}
                        >
                          <MathText text={group.group_content} />
                        </div>
                      )}
                      {group.group_image_data && (
                        <img src={group.group_image_data} alt={group.group_name} className="eq-qcard__img" />
                      )}

                      <div style={{ display: "grid", gap: 8, paddingTop: 6, borderTop: "1px solid var(--ct-line)" }}>
                        <strong style={{ fontSize: 12.5, color: "var(--ct-ink-2)" }}>
                          Attached Questions ({groupQs.length})
                        </strong>
                        {groupQs.length === 0 ? (
                          <span className="es-hint">No questions attached to this passage yet.</span>
                        ) : (
                          groupQs.map((q, i) => {
                            const ansKey =
                              q.answer === q.option1
                                ? "A"
                                : q.answer === q.option2
                                ? "B"
                                : q.answer === q.option3
                                ? "C"
                                : "D";
                            return (
                              <div
                                key={q.local_id}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: 10,
                                  padding: "10px 12px",
                                  borderRadius: 10,
                                  border: "1px solid var(--ct-line)",
                                  background: "var(--ct-surface-2)",
                                }}
                              >
                                <div style={{ minWidth: 0, flex: 1, fontSize: 13 }}>
                                  <strong>{i + 1}. </strong>
                                  <MathText text={q.question} />
                                  <div style={{ marginTop: 4, display: "flex", gap: 6, flexWrap: "wrap" }}>
                                    <span className="stat-chip">Ans: {ansKey}</span>
                                    {q.mandatory && <span className="stat-chip deactivated-badge">Mandatory</span>}
                                  </div>
                                </div>
                                <div style={{ display: "flex", gap: 6, flex: "none" }}>
                                  <button
                                    type="button"
                                    className="es-btn es-btn--secondary"
                                    style={{ height: 30, padding: "0 10px", fontSize: 12 }}
                                    onClick={() => {
                                      setTargetGroupId(group.local_id);
                                      setEditingQuestion(q);
                                      setQModalOpen(true);
                                    }}
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    className="es-btn es-btn--subtle"
                                    style={{ height: 30, padding: "0 10px", fontSize: 12 }}
                                    onClick={() => void detachQuestionFromGroup(q.local_id)}
                                  >
                                    Detach
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>

                      <div className="section-actions" style={{ borderTop: "1px solid var(--ct-line)", paddingTop: 12 }}>
                        <span className="es-hint">Passage Group #{group.local_id}</span>
                        <div className="section-actions__right">
                          <button
                            type="button"
                            className="es-btn es-btn--primary"
                            onClick={() => {
                              setTargetGroupId(group.local_id);
                              setEditingQuestion(null);
                              setQModalOpen(true);
                            }}
                          >
                            <CtIco name="i-plus" className="ct-ico--xs" />
                            Add Question
                          </button>
                          <button
                            type="button"
                            className="es-btn es-btn--secondary"
                            onClick={() => openEditGroupModal(group)}
                          >
                            <CtIco name="i-edit" className="ct-ico--xs" />
                            Edit Group
                          </button>
                          <button
                            type="button"
                            className="es-btn es-btn--danger"
                            onClick={() => setPendingDeleteGroup(group)}
                          >
                            <CtIco name="i-trash" className="ct-ico--xs" />
                            Delete Group
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Add / Edit Question Group Modal (Pure Monochrome) */}
        {groupModalOpen && (
          <div
            className="es-modal-overlay"
            role="dialog"
            aria-modal="true"
            aria-labelledby="groupModalTitle"
            onClick={(e) => {
              if (e.target === e.currentTarget && !savingGroup) setGroupModalOpen(false);
            }}
          >
            <div className="es-modal es-modal--wide" style={{ maxWidth: 680 }}>
              <div className="es-modal__head">
                <div className="es-modal__title-wrap">
                  <div className="es-modal__ico">
                    <CtIco name="i-layers" className="ct-ico--sm" />
                  </div>
                  <div>
                    <h3 id="groupModalTitle">{editingGroup ? "Edit Question Group" : "Add Question Group"}</h3>
                    <p>Attach a shared comprehension passage, instruction, or diagram to questions.</p>
                  </div>
                </div>
                <button
                  type="button"
                  className="es-modal__close"
                  onClick={() => setGroupModalOpen(false)}
                  disabled={savingGroup}
                  aria-label="Close"
                >
                  <CtIco name="i-close" className="ct-ico--sm" />
                </button>
              </div>
              <form onSubmit={handleSaveGroup} style={{ display: "contents" }}>
                <div className="es-modal__body">
                  <div className="es-grid-2">
                    <div className="es-field">
                      <label className="es-label">Group Name *</label>
                      <input
                        className="es-input"
                        value={grpName}
                        onChange={(e) => setGrpName(e.target.value)}
                        placeholder="e.g., Passage I: The Solar System"
                        required
                      />
                    </div>
                    <div className="es-field">
                      <label className="es-label">Group Type</label>
                      <select className="es-input" value={grpType} onChange={(e) => setGrpType(e.target.value)}>
                        <option value="comprehension">Comprehension Passage</option>
                        <option value="sequence">Sequential Questions</option>
                        <option value="normal">Normal Group</option>
                      </select>
                    </div>
                  </div>
                  <div className="es-field">
                    <label className="es-label">Instruction Text (optional)</label>
                    <input
                      className="es-input"
                      value={grpInstr}
                      onChange={(e) => setGrpInstr(e.target.value)}
                      placeholder="e.g., Read the passage carefully and answer questions 1 to 5"
                    />
                  </div>
                  <div className="es-field">
                    <label className="es-label">Passage / Group Content</label>
                    <textarea
                      rows={5}
                      className="eq-textarea"
                      value={grpContent}
                      onChange={(e) => setGrpContent(e.target.value)}
                      placeholder="Paste full reading passage here..."
                    />
                  </div>
                  <div className="es-field">
                    <label className="es-label">Group Diagram / Image (optional)</label>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <input
                        type="file"
                        accept="image/*"
                        className="es-input"
                        style={{ paddingTop: 7, flex: 1 }}
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          try {
                            const data = await compressGroupImage(f);
                            setGrpImageData(data);
                            setGrpRemoveImg(false);
                          } catch {
                            showCtToast("Could not load image.", "bad");
                          }
                        }}
                      />
                      {grpImageData && (
                        <button
                          type="button"
                          className="es-btn es-btn--secondary"
                          onClick={() => {
                            setGrpImageData("");
                            setGrpRemoveImg(true);
                          }}
                        >
                          Remove Image
                        </button>
                      )}
                    </div>
                    {grpImageData && <img src={grpImageData} alt="Group preview" className="eq-qcard__img" />}
                  </div>
                </div>
                <div className="es-modal__foot">
                  <button
                    type="button"
                    className="es-btn es-btn--secondary"
                    disabled={savingGroup}
                    onClick={() => setGroupModalOpen(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="es-btn es-btn--primary" disabled={savingGroup}>
                    <CtIco name="i-save" className="ct-ico--xs" />
                    {savingGroup ? "Saving..." : editingGroup ? "Update Group" : "Create Group"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Reuse Exact Offline Composer Modal for Group Questions */}
        <OfflineQuestionComposerModal
          open={qModalOpen}
          title={editingQuestion ? "Edit Group Question" : "Add Question to Group"}
          initialQuestion={
            editingQuestion
              ? {
                  local_id: editingQuestion.local_id,
                  question: editingQuestion.question,
                  option1: editingQuestion.option1,
                  option2: editingQuestion.option2,
                  option3: editingQuestion.option3,
                  option4: editingQuestion.option4,
                  answer: editingQuestion.answer,
                  explanation: editingQuestion.explanation || "",
                  mandatory: Boolean(editingQuestion.mandatory),
                  group_local_id: targetGroupId,
                  image_data: editingQuestion.image_data || "",
                }
              : null
          }
          lockedGroupId={targetGroupId}
          saving={savingQuestion}
          onClose={() => {
            setQModalOpen(false);
            setEditingQuestion(null);
          }}
          onSubmit={handleSaveGroupQuestion}
        />

        <PortalConfirmModal
          open={Boolean(pendingDeleteGroup)}
          title="Delete question group?"
          subtitle="Attached questions will remain in the section as standalone questions"
          targetLabel={pendingDeleteGroup?.group_name || "Question Group"}
          points={["The reading passage and its instruction will be removed.", "This action cannot be undone."]}
          confirmLabel="Delete Group"
          busy={deletingGroup}
          onCancel={() => setPendingDeleteGroup(null)}
          onConfirm={() => void confirmDeleteGroup()}
        />
      </TeacherShell>
    </div>
  );
}

export default function TeacherExamGroupsPage() {
  return (
    <Suspense fallback={<div style={{ padding: 40, textAlign: "center" }}>Loading question groups...</div>}>
      <TeacherExamGroupsInner />
    </Suspense>
  );
}
