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
import { SmartDocumentImportModal } from "@/components/portal/SmartDocumentImportModal";
import { SavedSectionCopilotModal } from "@/components/portal/AiQuestionCopilotPanel";
import { ParsedDocQuestion } from "@/lib/document-parser";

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
  difficulty?: string;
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
  ansIdx: number;
  explanation: string;
  mandatory: boolean;
}

const SECTION_CSV_TEMPLATE = [
  "question,option_a,option_b,option_c,option_d,correct_answer,explanation,mandatory",
  `"Solve for $x$: $\\frac{x}{2} + 5 = 11$","10","12","14","16","B","Subtract 5: $\\frac{x}{2} = 6 \\implies x = 12$","no"`,
  `"What is the derivative of $f(x) = \\sqrt{x}$?","$\\frac{1}{2\\sqrt{x}}$","$\\frac{1}{\\sqrt{x}}$","$2\\sqrt{x}$","$\\frac{1}{2x}$","A","Using power rule: $\\frac{d}{dx} x^{1/2} = \\frac{1}{2\\sqrt{x}}$","yes"`,
  `"Balance chemical reaction: $\\ce{H2 + O2 -> H2O}$","2, 1, 2","1, 1, 1","2, 2, 1","1, 2, 2","A","2 molecules of hydrogen react with 1 molecule of oxygen","no"`,
].join("\n");

const SECTION_AI_PROMPT = [
  "Generate multiple-choice exam questions in valid CSV format for CogniTara CBT.",
  "Return ONLY raw CSV inside a single code block with this exact header row:",
  "question,option_a,option_b,option_c,option_d,correct_answer,explanation,mandatory",
  "",
  "Rules:",
  '1. Wrap every field containing commas or math in double quotes ("...").',
  "2. Set correct_answer to A, B, C, or D.",
  '3. Use LaTeX inside $...$ for math formulas (e.g. "$\\frac{3}{4}$") and $\\ce{...}$ for chemistry (e.g. "$\\ce{H2O}$").',
  "4. Set mandatory to yes or no.",
  "",
  "Sample row:",
  "question,option_a,option_b,option_c,option_d,correct_answer,explanation,mandatory",
  '"Solve for $x$: $2x + 6 = 14$","3","4","5","6","B","Subtract 6 to get $2x = 8$, then divide by 2.","no"',
  "",
  "Now generate [NUMBER] questions on [SUBJECT / TOPIC] for [CLASS LEVEL]:",
].join("\n");

function normalizeCsvLatex(val: string): string {
  return String(val || "").replace(
    /\\\\(frac|dfrac|tfrac|sqrt|ce|times|div|pm|mp|cdot|sum|int|lim|sin|cos|tan|sec|csc|cot|log|ln|pi|theta|alpha|beta|gamma|delta|lambda|mu|sigma|omega|infty|le|leq|ge|geq|ne|neq|approx|equiv|implies|Rightarrow|Leftarrow|rightarrow|leftarrow|leftrightarrow|to|left|right|text|mathbf|mathrm|vec|hat|bar|overline|underline|binom|begin|end|matrix|pmatrix|bmatrix|vmatrix|cases|quad|qquad|circ|angle|triangle|perp|parallel)/g,
    "\\$1"
  );
}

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
  const col = { q: 0, a: 1, b: 2, c: 3, d: 4, ans: 5, exp: 6, mand: -1 };
  if (hasHdr) {
    hdr.forEach((h, idx) => {
      if (h.includes("question") || h === "q") col.q = idx;
      else if (["option_a", "option1", "opt_a", "opt1", "a"].includes(h) || h.includes("option_1")) col.a = idx;
      else if (["option_b", "option2", "opt_b", "opt2", "b"].includes(h) || h.includes("option_2")) col.b = idx;
      else if (["option_c", "option3", "opt_c", "opt3", "c"].includes(h) || h.includes("option_3")) col.c = idx;
      else if (["option_d", "option4", "opt_d", "opt4", "d"].includes(h) || h.includes("option_4")) col.d = idx;
      else if (h.includes("answer") || h.includes("correct") || h.includes("ans")) col.ans = idx;
      else if (h.includes("explanation") || h.includes("exp") || h.includes("hint")) col.exp = idx;
      else if (h.includes("mandatory") || h.includes("required")) col.mand = idx;
    });
  }

  return dataRows
    .map((r) => {
      const get = (idx: number) => (idx >= 0 && idx < r.length ? normalizeCsvLatex(r[idx].trim()) : "");
      const question = get(col.q);
      const option1 = get(col.a);
      const option2 = get(col.b);
      const option3 = get(col.c);
      const option4 = get(col.d);
      const ansRaw = get(col.ans);
      const clean = ansRaw.toUpperCase().replace("OPTION ", "").replace("OPT ", "").trim();
      let ansIdx = 1;
      if (clean === "2" || clean === "B" || (option2 && ansRaw.toLowerCase() === option2.toLowerCase())) ansIdx = 2;
      else if (clean === "3" || clean === "C" || (option3 && ansRaw.toLowerCase() === option3.toLowerCase())) ansIdx = 3;
      else if (clean === "4" || clean === "D" || (option4 && ansRaw.toLowerCase() === option4.toLowerCase())) ansIdx = 4;
      const opts = [option1, option2, option3, option4];
      const mandRaw = col.mand >= 0 && col.mand < r.length ? r[col.mand].trim().toLowerCase() : "";
      return {
        question,
        option1,
        option2,
        option3,
        option4,
        answer: opts[ansIdx - 1] || option1,
        ansIdx,
        explanation: get(col.exp),
        mandatory: mandRaw === "yes" || mandRaw === "true" || mandRaw === "1" || mandRaw === "y",
      };
    })
    .filter((item) => item.question && (item.option1 || item.option2));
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
  const [prefillDraft, setPrefillDraft] = useState<ComposerQuestionDraft | null>(null);
  const [savingQuestion, setSavingQuestion] = useState(false);

  // Smart Document / CSV Import Modal + AI Copilot Modal state
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [csvMode, setCsvMode] = useState<"file" | "paste">("file");
  const [csvFileName, setCsvFileName] = useState("");
  const [csvDragOver, setCsvDragOver] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [csvError, setCsvError] = useState("");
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

  const activeSectionAllQuestions = useMemo(
    () =>
      activeSection
        ? questions.filter((q) => Number(q.section_local_id) === Number(activeSection.local_id))
        : questions,
    [questions, activeSection]
  );

  const sectionQuestions = useMemo(() => {
    const base = activeSectionAllQuestions;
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
  }, [activeSectionAllQuestions, searchQ]);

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

  const copySectionAiPrompt = async () => {
    try {
      await navigator.clipboard.writeText(SECTION_AI_PROMPT);
      showCtToast("AI prompt copied. Paste it into Gemini or ChatGPT.", "ok");
    } catch {
      const ta = document.createElement("textarea");
      ta.value = SECTION_AI_PROMPT;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      showCtToast("AI prompt copied.", "ok");
    }
  };

  const downloadSectionCsvTemplate = () => {
    const blob = new Blob([SECTION_CSV_TEMPLATE], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cognitara_section_questions_template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const parseCsvAndSet = (raw: string) => {
    setCsvText(raw);
    if (!raw.trim()) {
      setCsvParsed([]);
      setCsvError("");
      return;
    }
    const items = parseCsvIntoQuestions(raw);
    setCsvParsed(items);
    if (!items.length) {
      setCsvError(
        "No valid questions detected. Ensure each row has question, option_a, option_b, option_c, option_d, and correct_answer."
      );
    } else {
      setCsvError("");
    }
  };

  const handleCsvFilePick = async (file?: File) => {
    if (!file) return;
    setCsvFileName(file.name);
    const text = await file.text();
    parseCsvAndSet(text);
  };

  const submitCsvImport = async () => {
    if (!csvParsed.length) {
      setCsvError("Please load or paste valid CSV questions first.");
      return;
    }
    setCsvImporting(true);
    setCsvError("");
    try {
      const res = await fetch(`/api/v1/portal/exams/${examId}/questions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          section_local_id: activeSection ? Number(activeSection.local_id) : null,
          questions: csvParsed.map((item) => ({
            question: item.question,
            option1: item.option1,
            option2: item.option2,
            option3: item.option3,
            option4: item.option4,
            answer: item.answer,
            explanation: item.explanation,
            mandatory: item.mandatory,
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
        setCsvFileName("");
        setCsvError("");
        setCsvParsed([]);
        showCtToast(json.message || `Imported ${csvParsed.length} questions.`, "ok");
      } else {
        setCsvError(json.message || "CSV import failed.");
        showCtToast(json.message || "CSV import failed.", "bad");
      }
    } finally {
      setCsvImporting(false);
    }
  };

  const handleInsertSmartQuestions = async (items: ParsedDocQuestion[]) => {
    const res = await fetch(`/api/v1/portal/exams/${examId}/questions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        section_local_id: activeSection ? Number(activeSection.local_id) : null,
        questions: items.map((item) => {
          const ansMap: Record<string, string> = {
            A: item.option1,
            B: item.option2,
            C: item.option3,
            D: item.option4,
          };
          return {
            question: item.question,
            option1: item.option1,
            option2: item.option2,
            option3: item.option3,
            option4: item.option4,
            answer: ansMap[item.answer] || item.option1,
            explanation: item.explanation || "",
            mandatory: Boolean(item.mandatory),
            image_data: item.image_data || "",
            section_local_id: activeSection ? Number(activeSection.local_id) : null,
          };
        }),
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
      showCtToast(json.message || `Added ${items.length} question(s) into section.`, "ok");
    } else {
      showCtToast(json.message || "Could not insert imported questions.", "bad");
      throw new Error(json.message || "Import failed.");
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
              <p>Author questions with live KaTeX math preview, diagrams, or upload any PDF, Word, Excel, CSV, or photo.</p>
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
                aria-pressed={copilotOpen}
                onClick={() => setCopilotOpen((v) => !v)}
              >
                <CtIco name="i-sparkle" className="ct-ico--sm" />
                Copilot
              </button>
              <button
                type="button"
                className="es-btn es-btn--secondary"
                onClick={() => setCsvModalOpen(true)}
              >
                <CtIco name="i-upload" className="ct-ico--sm" />
                Import Document / CSV
              </button>
              <button
                type="button"
                className="es-btn es-btn--primary"
                onClick={() => {
                  setEditingQuestion(null);
                  setPrefillDraft(null);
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
                <p>Click &quot;Add Question&quot; to author your first question, generate with AI Copilot, or import from PDF, Word, Excel, CSV, or photo.</p>
                <div style={{ marginTop: 14, display: "flex", justifyContent: "center", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="es-btn es-btn--primary"
                    onClick={() => {
                      setEditingQuestion(null);
                      setPrefillDraft(null);
                      setComposerOpen(true);
                    }}
                  >
                    <CtIco name="i-plus" className="ct-ico--sm" />
                    Add Question
                  </button>
                  <button
                    type="button"
                    className="es-btn es-btn--secondary"
                    onClick={() => setCopilotOpen(true)}
                  >
                    <CtIco name="i-sparkle" className="ct-ico--sm" />
                    Copilot
                  </button>
                  <button
                    type="button"
                    className="es-btn es-btn--secondary"
                    onClick={() => setCsvModalOpen(true)}
                  >
                    <CtIco name="i-upload" className="ct-ico--sm" />
                    Import Document / CSV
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
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        {q.difficulty && (
                          <span className="stat-chip" style={{ textTransform: "capitalize" }}>
                            {String(q.difficulty)}
                          </span>
                        )}
                        {q.mandatory && <span className="stat-chip deactivated-badge">Mandatory</span>}
                      </div>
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
                  difficulty: (editingQuestion.difficulty === "easy" || editingQuestion.difficulty === "hard"
                    ? editingQuestion.difficulty
                    : "medium"),
                  group_local_id: editingQuestion.group_local_id,
                  image_data: editingQuestion.image_data || "",
                }
              : prefillDraft
          }
          groups={sectionGroups}
          saving={savingQuestion}
          onClose={() => {
            setComposerOpen(false);
            setEditingQuestion(null);
            setPrefillDraft(null);
          }}
          onSubmit={handleSaveQuestion}
        />

        {/* Smart Document & CSV Importer Modal (PDF, Word, Excel, CSV, TXT, Photo + Free AI Rescue) */}
        <SmartDocumentImportModal
          open={csvModalOpen}
          sectionLabel={activeSection?.section_name || examTitle || "Section A"}
          onClose={() => setCsvModalOpen(false)}
          onInsertQuestions={handleInsertSmartQuestions}
          onFillSingleQuestion={(docQ) => {
            const ansMap: Record<string, string> = {
              A: docQ.option1,
              B: docQ.option2,
              C: docQ.option3,
              D: docQ.option4,
            };
            setEditingQuestion(null);
            setPrefillDraft({
              question: docQ.question,
              option1: docQ.option1,
              option2: docQ.option2,
              option3: docQ.option3,
              option4: docQ.option4,
              answer: ansMap[docQ.answer] || docQ.option1,
              explanation: docQ.explanation || "",
              mandatory: Boolean(docQ.mandatory),
              group_local_id: null,
              image_data: docQ.image_data || "",
            });
            setCsvModalOpen(false);
            setComposerOpen(true);
            showCtToast("Question loaded into the Question Box. Review and click Save.", "ok");
          }}
        />

        {/* AI Question Copilot Modal (Instant local edits + free AI answer audits & generation) */}
        <SavedSectionCopilotModal
          open={copilotOpen}
          onClose={() => setCopilotOpen(false)}
          examId={examId}
          examName={examTitle}
          sectionId={activeSection ? Number(activeSection.local_id) : null}
          sectionName={activeSection?.section_name || examTitle || "Section A"}
          questions={activeSectionAllQuestions}
          onReloadQuestions={loadAll}
        />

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
