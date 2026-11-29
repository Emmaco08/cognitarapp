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

interface SectionRow {
  local_id: number;
  section_name: string;
  question_count?: number;
}

interface GroupRow {
  local_id: number;
  section_local_id: number | null;
  group_name: string;
}

interface ParsedCsvQuestion {
  question: string;
  option1: string;
  option2: string;
  option3: string;
  option4: string;
  answer: string;
  explanation: string;
  mandatory: boolean;
}

const SECTION_CSV_TEMPLATE = [
  "question,option1,option2,option3,option4,answer,explanation,mandatory",
  `"Solve for $x$: $\\frac{x}{2} + 5 = 11$","10","12","14","16","B","Subtract 5: $\\frac{x}{2} = 6 \\implies x = 12$","no"`,
  `"What is the derivative of $f(x) = \\sqrt{x}$?","$\\frac{1}{2\\sqrt{x}}$","$\\frac{1}{\\sqrt{x}}$","$2\\sqrt{x}$","$\\frac{1}{2x}$","A","Using power rule: $\\frac{d}{dx} x^{1/2} = \\frac{1}{2\\sqrt{x}}$","yes"`,
  `"Balance chemical reaction: $\\ce{H2 + O2 -> H2O}$","2, 1, 2","1, 1, 1","2, 2, 1","1, 2, 2","A","2 molecules of hydrogen react with 1 molecule of oxygen","no"`,
].join("\n");

function parseCsvText(raw: string): string[][] {
  let text = raw.trim();
  if (text.startsWith("```")) {
    const lines = text.split(/\r?\n/);
    if (lines.length && lines[0].trim().startsWith("```")) lines.shift();
    if (lines.length && lines[lines.length - 1].trim().startsWith("```")) lines.pop();
    text = lines.join("\n").trim();
  }
  const rows: string[][] = [];
  let row: string[] = [""];
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const next = text[i + 1];
    if (c === '"') {
      if (inQuotes && next === '"') {
        row[row.length - 1] += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (c === "," && !inQuotes) {
      row.push("");
    } else if ((c === "\r" || c === "\n") && !inQuotes) {
      if (c === "\r" && next === "\n") i++;
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [""];
    } else {
      row[row.length - 1] += c;
    }
  }
  if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  return rows;
}

function parseCsvIntoQuestions(text: string): ParsedCsvQuestion[] {
  const rows = parseCsvText(text);
  if (!rows.length) return [];
  const hdr = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const hasHdr = hdr.some((h) => h.includes("question") || h === "q");
  const dataRows = hasHdr ? rows.slice(1) : rows;
  const findCol = (...keys: string[]) => hdr.findIndex((h) => keys.some((k) => h === k || h.includes(k)));
  const qIdx = hasHdr ? Math.max(0, findCol("question", "q")) : 0;
  const aIdx = hasHdr ? findCol("option1", "option_a", "opt1", "opt_a") : 1;
  const bIdx = hasHdr ? findCol("option2", "option_b", "opt2", "opt_b") : 2;
  const cIdx = hasHdr ? findCol("option3", "option_c", "opt3", "opt_c") : 3;
  const dIdx = hasHdr ? findCol("option4", "option_d", "opt4", "opt_d") : 4;
  const ansIdx = hasHdr ? findCol("correct_answer", "answer", "correct", "ans") : 5;
  const expIdx = hasHdr ? findCol("explanation", "exp", "hint") : 6;
  const mandIdx = hasHdr ? findCol("mandatory", "required") : 7;

  return dataRows
    .map((r) => {
      const get = (idx: number, fallback: number) => {
        const k = idx >= 0 ? idx : fallback;
        return k >= 0 && k < r.length ? r[k].trim() : "";
      };
      const mandRaw = mandIdx >= 0 && mandIdx < r.length ? r[mandIdx].trim().toLowerCase() : "";
      return {
        question: get(qIdx, 0),
        option1: get(aIdx, 1),
        option2: get(bIdx, 2),
        option3: get(cIdx, 3),
        option4: get(dIdx, 4),
        answer: get(ansIdx, 5) || "A",
        explanation: expIdx >= 0 && expIdx < r.length ? r[expIdx].trim() : "",
        mandatory: mandRaw === "yes" || mandRaw === "true" || mandRaw === "1",
      };
    })
    .filter((item) => item.question && item.option1 && item.option2);
}

function TeacherExamQuestionsInner() {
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
  const [searchQ, setSearchQ] = useState("");

  // Fast Composer Modal state
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<QuestionRow | null>(null);
  const [savingQuestion, setSavingQuestion] = useState(false);

  // CSV Import Modal state (exact offline parity)
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [csvParsed, setCsvParsed] = useState<ParsedCsvQuestion[]>([]);
  const [csvImporting, setCsvImporting] = useState(false);

  // Monochrome Delete Confirmation Modal
  const [pendingDeleteQ, setPendingDeleteQ] = useState<QuestionRow | null>(null);
  const [deletingQ, setDeletingQ] = useState(false);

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

  const sectionGroups = useMemo(
    () =>
      groups.filter(
        (g) => !activeSection || g.section_local_id == null || Number(g.section_local_id) === Number(activeSection.local_id)
      ),
    [groups, activeSection]
  );

  const groupMap = useMemo(() => new Map(groups.map((g) => [Number(g.local_id), g.group_name])), [groups]);

  const sectionQuestions = useMemo(() => {
    const base = activeSection
      ? questions.filter((q) => Number(q.section_local_id) === Number(activeSection.local_id))
      : questions;
    const term = searchQ.trim().toLowerCase();
    if (!term) return base;
    return base.filter(
      (q) =>
        q.question.toLowerCase().includes(term) ||
        q.option1.toLowerCase().includes(term) ||
        q.option2.toLowerCase().includes(term) ||
        q.option3.toLowerCase().includes(term) ||
        q.option4.toLowerCase().includes(term)
    );
  }, [questions, activeSection, searchQ]);

  const handleSaveQuestion = async (draft: ComposerQuestionDraft): Promise<boolean> => {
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
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        showCtToast(json.message || "Could not save question.", "bad");
        return false;
      }
      if (isEdit && json.question) {
        setQuestions((prev) =>
          prev.map((q) => (q.local_id === Number(draft.local_id) ? { ...q, ...json.question } : q))
        );
        showCtToast("Question updated.", "ok");
      } else if (json.question) {
        setQuestions((prev) => [...prev, json.question]);
        showCtToast("Question added to section.", "ok");
      } else {
        await loadAll();
        showCtToast("Question saved.", "ok");
      }
      return true;
    } catch {
      showCtToast("Network error while saving question.", "bad");
      return false;
    } finally {
      setSavingQuestion(false);
    }
  };

  const confirmDeleteQuestion = async () => {
    if (!pendingDeleteQ) return;
    const qid = pendingDeleteQ.local_id;
    setDeletingQ(true);
    try {
      const res = await fetch(`/api/v1/portal/exams/${examId}/questions?local_id=${qid}`, {
        method: "DELETE",
        credentials: "include",
      });
      const json = await res.json();
      if (json.ok) {
        setPendingDeleteQ(null);
        setQuestions((prev) => prev.filter((q) => q.local_id !== qid));
        showCtToast("Question deleted.", "ok");
      } else {
        showCtToast(json.message || "Could not delete question.", "bad");
      }
    } finally {
      setDeletingQ(false);
    }
  };

  const downloadSectionCsvTemplate = () => {
    const blob = new Blob([SECTION_CSV_TEMPLATE], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "section_questions_template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvFilePick = async (file?: File) => {
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    setCsvParsed(parseCsvIntoQuestions(text));
  };

  const submitCsvImport = async () => {
    if (!csvParsed.length) return;
    setCsvImporting(true);
    try {
      const res = await fetch(`/api/v1/portal/exams/${examId}/questions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          section_local_id: activeSection ? Number(activeSection.local_id) : null,
          questions: csvParsed.map((item) => ({
            ...item,
            section_local_id: activeSection ? Number(activeSection.local_id) : null,
          })),
        }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        if (Array.isArray(json.questions)) {
          setQuestions((prev) => [...prev, ...json.questions]);
        } else {
          await loadAll();
        }
        setCsvModalOpen(false);
        setCsvText("");
        setCsvParsed([]);
        showCtToast(json.message || `Imported ${csvParsed.length} questions.`, "ok");
      } else {
        showCtToast(json.message || "CSV import failed.", "bad");
      }
    } finally {
      setCsvImporting(false);
    }
  };

  return (
    <div className="ct-app tc-studio">
      <TeacherShell active="control" crumb="Manage Questions" school={school} username={teacherName}>
        <div className="eq-wrap">
          <header className="eq-head">
            <div className="eq-head__copy">
              <span className="eq-eyebrow">
                Section Question Bank
                <span className="eq-count-pill">
                  {sectionQuestions.length} {sectionQuestions.length === 1 ? "question" : "questions"}
                </span>
              </span>
              <h1>{activeSection ? activeSection.section_name : examTitle}</h1>
              <p>Author questions with live KaTeX math preview, diagrams, or CSV import.</p>
            </div>
            <div className="eq-head__actions">
              <Link href={`/teacher/exam/${examId}/settings`} className="es-btn es-btn--secondary">
                <CtIco name="i-arrow-left" className="ct-ico--sm" />
                Back to Settings
              </Link>
              {activeSection && (
                <Link
                  href={`/teacher/exam/${examId}/groups?section=${activeSection.local_id}`}
                  className="es-btn es-btn--secondary"
                >
                  <CtIco name="i-layers" className="ct-ico--sm" />
                  Question Groups
                </Link>
              )}
              <button
                type="button"
                className="es-btn es-btn--secondary"
                onClick={() => {
                  setCsvText("");
                  setCsvParsed([]);
                  setCsvModalOpen(true);
                }}
              >
                <CtIco name="i-upload" className="ct-ico--sm" />
                Import CSV
              </button>
              <button
                type="button"
                className="es-btn es-btn--primary"
                onClick={() => {
                  setEditingQuestion(null);
                  setComposerOpen(true);
                }}
              >
                <CtIco name="i-plus" className="ct-ico--sm" />
                Add Question
              </button>
            </div>
          </header>

          {/* Section Switcher Bar (when exam has multiple sections) + Search */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            {sections.length > 1 ? (
              <div className="eq-sec-tabs" role="tablist" aria-label="Exam sections">
                {sections.map((sec) => {
                  const cnt = questions.filter((q) => Number(q.section_local_id) === Number(sec.local_id)).length;
                  const isAct = activeSection && Number(activeSection.local_id) === Number(sec.local_id);
                  return (
                    <button
                      key={sec.local_id}
                      type="button"
                      role="tab"
                      aria-selected={Boolean(isAct)}
                      className={`eq-sec-tab${isAct ? " is-active" : ""}`}
                      onClick={() => {
                        setActiveSectionId(Number(sec.local_id));
                        router.replace(`/teacher/exam/${examId}/questions?section=${sec.local_id}`);
                      }}
                    >
                      <span>{sec.section_name}</span>
                      <span className="tc-mono" style={{ fontSize: 11, opacity: 0.8 }}>
                        ({cnt})
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div style={{ fontSize: 13, color: "var(--ct-ink-3)" }}>{examTitle}</div>
            )}

            <label className="tc-search" style={{ width: 240 }}>
              <CtIco name="i-search" className="ct-ico--sm" />
              <input
                type="search"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Filter questions..."
              />
            </label>
          </div>

          {/* Questions List (Exact Clone of Offline exam_questions.html) */}
          {loading ? (
            <div className="es-card">
              <div className="es-card__body" style={{ textAlign: "center", color: "var(--ct-ink-3)", padding: 40 }}>
                Loading questions...
              </div>
            </div>
          ) : sectionQuestions.length === 0 ? (
            <div className="eq-qcard">
              <div className="empty-sections" style={{ border: "none", background: "transparent" }}>
                <CtIco name="i-doc" className="ct-ico--lg" />
                <h4>No Questions Yet</h4>
                <p>Click &quot;Add Question&quot; to author your first question or import from CSV.</p>
                <div style={{ marginTop: 14, display: "flex", justifyContent: "center", gap: 8 }}>
                  <button
                    type="button"
                    className="es-btn es-btn--primary"
                    onClick={() => {
                      setEditingQuestion(null);
                      setComposerOpen(true);
                    }}
                  >
                    <CtIco name="i-plus" className="ct-ico--sm" />
                    Add Question
                  </button>
                  <button
                    type="button"
                    className="es-btn es-btn--secondary"
                    onClick={() => setCsvModalOpen(true)}
                  >
                    <CtIco name="i-upload" className="ct-ico--sm" />
                    Import CSV
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div style={{ display: "grid", gap: 14 }}>
              {sectionQuestions.map((q, idx) => {
                const opts = [
                  { letter: "A", val: q.option1 },
                  { letter: "B", val: q.option2 },
                  { letter: "C", val: q.option3 },
                  { letter: "D", val: q.option4 },
                ];
                return (
                  <article key={q.local_id} className="eq-qcard">
                    <div className="eq-qcard__head">
                      <div className="eq-qcard__num">
                        <span className="eq-num-badge">{idx + 1}</span>
                        <strong style={{ fontSize: 13.5, color: "var(--ct-ink)" }}>Question {idx + 1}</strong>
                        {q.group_local_id && groupMap.get(Number(q.group_local_id)) && (
                          <span className="stat-chip">Passage: {groupMap.get(Number(q.group_local_id))}</span>
                        )}
                      </div>
                      {q.mandatory && <span className="stat-chip deactivated-badge">Mandatory</span>}
                    </div>

                    <div className="eq-qcard__stem">
                      <MathText text={q.question} />
                    </div>

                    {q.image_data && <img src={q.image_data} alt="Question diagram" className="eq-qcard__img" />}

                    <div className="eq-qcard__opts">
                      {opts.map((o) => {
                        const isCorrect =
                          (o.val || "").trim() === (q.answer || "").trim() ||
                          o.letter === (q.answer || "").trim().toUpperCase();
                        return (
                          <div key={o.letter} className={`eq-qopt${isCorrect ? " is-correct" : ""}`}>
                            <span className="eq-qopt__letter">{o.letter}.</span>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <MathText text={o.val || ""} />
                            </div>
                            {isCorrect && <span className="eq-qopt__tag">Correct</span>}
                          </div>
                        );
                      })}
                    </div>

                    {q.explanation && q.explanation.trim() && (
                      <div className="eq-qcard__exp">
                        <strong style={{ color: "var(--ct-ink)" }}>Explanation: </strong>
                        <MathText text={q.explanation} />
                      </div>
                    )}

                    <div className="eq-qcard__foot">
                      <button
                        type="button"
                        className="es-btn es-btn--secondary"
                        onClick={() => {
                          setEditingQuestion(q);
                          setComposerOpen(true);
                        }}
                      >
                        <CtIco name="i-edit" className="ct-ico--xs" />
                        Edit
                      </button>
                      <button
                        type="button"
                        className="es-btn es-btn--danger"
                        onClick={() => setPendingDeleteQ(q)}
                      >
                        <CtIco name="i-trash" className="ct-ico--xs" />
                        Delete
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Exact Offline Fast Composer Modal (Add / Edit Question) */}
        <OfflineQuestionComposerModal
          open={composerOpen}
          title={editingQuestion ? `Edit Question #${editingQuestion.local_id}` : `Add Question · ${activeSection?.section_name || examTitle}`}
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
                  group_local_id: editingQuestion.group_local_id,
                  image_data: editingQuestion.image_data || "",
                }
              : null
          }
          groups={sectionGroups}
          saving={savingQuestion}
          onClose={() => {
            setComposerOpen(false);
            setEditingQuestion(null);
          }}
          onSubmit={handleSaveQuestion}
        />

        {/* Inline Section CSV Import Modal (Exact Clone of Offline exam_questions.html CSV Modal) */}
        {csvModalOpen && (
          <div
            className="es-modal-overlay"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sectionCsvModalTitle"
            onClick={(e) => {
              if (e.target === e.currentTarget && !csvImporting) setCsvModalOpen(false);
            }}
          >
            <div className="es-modal es-modal--wide">
              <div className="es-modal__head">
                <div className="es-modal__title-wrap">
                  <div className="es-modal__ico">
                    <CtIco name="i-upload" className="ct-ico--sm" />
                  </div>
                  <div>
                    <h3 id="sectionCsvModalTitle">Import Questions from CSV</h3>
                    <p>Add multiple questions directly into {activeSection?.section_name || "this section"}</p>
                  </div>
                </div>
                <button
                  type="button"
                  className="es-modal__close"
                  onClick={() => setCsvModalOpen(false)}
                  disabled={csvImporting}
                  aria-label="Close"
                >
                  <CtIco name="i-close" className="ct-ico--sm" />
                </button>
              </div>
              <div className="es-modal__body">
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    border: "1px solid var(--ct-line-2)",
                    background: "var(--ct-surface-2)",
                    display: "grid",
                    gap: 8,
                  }}
                >
                  <strong style={{ fontSize: 13.5, color: "var(--ct-ink)" }}>KaTeX Formula &amp; Math Support</strong>
                  <p style={{ margin: 0, fontSize: 12.5, color: "var(--ct-ink-2)" }}>
                    Formulas enclosed in <code>$...$</code> or <code>$$...$$</code> (for example <code>$\frac&#123;a&#125;&#123;b&#125;$</code>, <code>$\sqrt&#123;x&#125;$</code>, <code>$\ce&#123;H2O&#125;$</code>) are parsed and rendered automatically.
                  </p>
                  <div>
                    <button type="button" className="es-btn es-btn--secondary" onClick={downloadSectionCsvTemplate}>
                      <CtIco name="i-download" className="ct-ico--xs" />
                      Download CSV Template with Formulas
                    </button>
                  </div>
                </div>

                <div className="es-grid-2">
                  <div className="es-field">
                    <label className="es-label">Select CSV File</label>
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      className="es-input"
                      style={{ paddingTop: 7 }}
                      onChange={(e) => void handleCsvFilePick(e.target.files?.[0])}
                    />
                  </div>
                  <div className="es-field">
                    <label className="es-label">Or Paste CSV Rows</label>
                    <textarea
                      rows={2}
                      className="eq-textarea tc-mono"
                      style={{ fontSize: 12 }}
                      placeholder="question,option1,option2,option3,option4,answer,explanation"
                      value={csvText}
                      onChange={(e) => {
                        setCsvText(e.target.value);
                        setCsvParsed(parseCsvIntoQuestions(e.target.value));
                      }}
                    />
                  </div>
                </div>

                {csvParsed.length > 0 && (
                  <div className="es-field">
                    <span className="es-label">Parsed Questions Preview ({csvParsed.length} questions)</span>
                    <div
                      style={{
                        maxHeight: 240,
                        overflowY: "auto",
                        border: "1px solid var(--ct-line-2)",
                        borderRadius: 10,
                        padding: 10,
                        background: "var(--ct-surface-2)",
                        display: "grid",
                        gap: 8,
                      }}
                    >
                      {csvParsed.map((item, i) => (
                        <div
                          key={i}
                          style={{
                            padding: "10px 12px",
                            borderRadius: 9,
                            background: "var(--ct-surface)",
                            border: "1px solid var(--ct-line)",
                            fontSize: 12.5,
                          }}
                        >
                          <div style={{ fontWeight: 700, marginBottom: 4 }}>
                            #{i + 1}: <MathText text={item.question} />
                          </div>
                          <div style={{ color: "var(--ct-ink-2)", fontSize: 12 }}>
                            <strong>A:</strong> <MathText text={item.option1} /> | <strong>B:</strong> <MathText text={item.option2} /> |{" "}
                            <strong>C:</strong> <MathText text={item.option3} /> | <strong>D:</strong> <MathText text={item.option4} />
                          </div>
                          <div style={{ marginTop: 4, fontSize: 11.5, fontFamily: "var(--ct-mono)" }}>
                            Answer: <MathText text={item.answer} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div className="es-modal__foot">
                <button
                  type="button"
                  className="es-btn es-btn--secondary"
                  disabled={csvImporting}
                  onClick={() => setCsvModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="es-btn es-btn--primary"
                  disabled={csvImporting || csvParsed.length === 0}
                  onClick={() => void submitCsvImport()}
                >
                  <CtIco name="i-check" className="ct-ico--xs" />
                  {csvImporting ? "Importing..." : `Import ${csvParsed.length || ""} Questions`}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Monochrome Delete Confirmation Modal (instant removal without reload) */}
        <PortalConfirmModal
          open={Boolean(pendingDeleteQ)}
          title="Delete question?"
          subtitle="This permanently removes the question from this section"
          targetLabel={
            pendingDeleteQ
              ? pendingDeleteQ.question.replace(/<[^>]+>/g, "").slice(0, 90)
              : ""
          }
          points={["This question and its saved responses will be removed.", "This action cannot be undone."]}
          confirmLabel="Delete Question"
          busy={deletingQ}
          onCancel={() => setPendingDeleteQ(null)}
          onConfirm={() => void confirmDeleteQuestion()}
        />
      </TeacherShell>
    </div>
  );
}

export default function TeacherExamQuestionsPage() {
  return (
    <Suspense fallback={<div style={{ padding: 40, textAlign: "center" }}>Loading section question bank...</div>}>
      <TeacherExamQuestionsInner />
    </Suspense>
  );
}
