"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CtIco } from "@/components/portal/CtIco";
import { MathText } from "@/components/portal/MathText";
import { OfflineSchoolMeta, showCtToast, TeacherShell } from "@/components/portal/OfflineShell";
import { StagedQuestionCopilotBar } from "@/components/portal/AiQuestionCopilotPanel";
import {
  LocalDocParseResult,
  ParsedDocQuestion,
  parsePastedExamTextInBrowser,
  parseTeacherDocumentInBrowser,
  runCloudAiRescueOnResult,
} from "@/lib/document-parser";

const SAMPLE_CSV = [
  "section,question,option_a,option_b,option_c,option_d,correct_answer,explanation,mandatory",
  `"Section A: Algebra","Solve for $x$: $2x + 6 = 14$","3","4","5","6","B","Subtract 6 to get $2x = 8$, then divide by 2.","no"`,
  `"Section A: Algebra","Factorize $x^2 - 9$ completely.","$(x - 3)(x + 3)$","$(x - 3)^2$","$(x + 3)^2$","$x(x - 9)$","A","Difference of two squares: $a^2 - b^2 = (a - b)(a + b)$.","yes"`,
  `"Section B: Science","What is the chemical formula for water?","$\\ce{CO2}$","$\\ce{H2O}$","$\\ce{NaCl}$","$\\ce{O2}$","B","Water consists of two hydrogen atoms and one oxygen atom.","no"`,
  `"Section B: Science","What is the SI unit of Force?","Joule","Watt","Newton","Pascal","C","Force is measured in Newtons.","no"`,
].join("\n");

const AI_PROMPT = [
  "Generate multiple-choice exam questions in valid CSV format for CogniTara CBT.",
  "Return ONLY raw CSV inside a single code block with this exact header row:",
  "section,question,option_a,option_b,option_c,option_d,correct_answer,explanation,mandatory",
  "",
  "Rules:",
  '1. Wrap every field containing commas or math in double quotes ("...").',
  "2. Set correct_answer to A, B, C, or D.",
  '3. Use LaTeX inside $...$ for math formulas (e.g. "$\\frac{3}{4}$") and $\\ce{...}$ for chemistry (e.g. "$\\ce{H2O}$").',
  '4. Group questions by section name in the first column (e.g. "Section A: Algebra").',
  "5. Set mandatory to yes or no.",
  "",
  "Sample rows:",
  "section,question,option_a,option_b,option_c,option_d,correct_answer,explanation,mandatory",
  `"Section A: Algebra","Solve for $x$: $2x + 6 = 14$","3","4","5","6","B","Subtract 6 to get $2x = 8$, then divide by 2.","no"`,
  "",
  "Now generate [NUMBER] questions on [SUBJECT / TOPIC] for [CLASS LEVEL]:",
].join("\n");

function sourceBadgeLabel(result: LocalDocParseResult | null): string {
  if (!result) return "";
  if (result.aiUsed) {
    return `AI Rescue (${result.aiProvider || "Free Pool"})`;
  }
  const map: Record<string, string> = {
    local_pdf: "Instant Local PDF",
    local_docx: "Instant Local Word",
    local_xlsx: "Instant Local Excel",
    local_csv: "Instant CSV",
    local_text: "Instant Smart Text",
    local_rtf: "Instant RTF",
    scan_needs_ai: "Scanned Document",
    ai_rescue: "AI Rescue",
  };
  return map[result.sourceMode] || "Local Extract";
}

export default function TeacherImportExamPage() {
  const router = useRouter();
  const [school, setSchool] = useState<OfflineSchoolMeta | null>(null);
  const [teacherName, setTeacherName] = useState("Teacher");
  const [classes, setClasses] = useState<string[]>(["JSS 1", "JSS 2", "JSS 3", "SS 1", "SS 2", "SS 3"]);
  const [subjects, setSubjects] = useState<Array<{ local_id: number; name: string; code: string; department: string }>>([]);

  const [examName, setExamName] = useState("");
  const [examClass, setExamClass] = useState("");
  const [subjectTag, setSubjectTag] = useState("General");
  const [duration, setDuration] = useState(45);
  const [calculatorType, setCalculatorType] = useState<"none" | "basic" | "scientific">("none");
  const [active, setActive] = useState(false);

  const [inputMode, setInputMode] = useState<"file" | "paste">("file");
  const [pasteText, setPasteText] = useState("");
  const [fileName, setFileName] = useState("");
  const [parseResult, setParseResult] = useState<LocalDocParseResult | null>(null);
  const [questions, setQuestions] = useState<ParsedDocQuestion[]>([]);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [showAllPreview, setShowAllPreview] = useState(false);

  const [parsing, setParsing] = useState(false);
  const [aiWorking, setAiWorking] = useState(false);
  const [parseErr, setParseErr] = useState("");
  const [parseNotice, setParseNotice] = useState("");
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    fetch("/api/v1/portal/exams", { credentials: "include" })
      .then(async (res) => {
        if (res.status === 401 || res.status === 403) {
          router.replace("/");
          return null;
        }
        return res.json();
      })
      .then((json) => {
        if (!json?.ok) return;
        setSchool(json.school);
        setTeacherName(json.teacher?.full_name || json.teacher?.username || "Teacher");
        if (Array.isArray(json.classes) && json.classes.length) {
          setClasses(json.classes);
          setExamClass(json.classes[0]);
        }
        if (Array.isArray(json.subjects) && json.subjects.length) {
          setSubjects(json.subjects);
          setSubjectTag(String(json.subjects[0].name || "General"));
        }
      })
      .catch(() => {});
  }, [router]);

  const sections = Array.from(
    new Set(questions.map((q) => (q.section || "Section A").trim() || "Section A"))
  ).map((section_name) => ({ section_name, randomize: true }));

  const applyParsedResult = (res: LocalDocParseResult, fallbackTitle?: string) => {
    setParseResult(res);
    setQuestions(res.questions);
    setEditingIdx(null);
    if (!examName && fallbackTitle) {
      setExamName(fallbackTitle);
    }
    if (res.aiError) {
      setParseNotice(res.aiError);
    } else if (res.missingAnswersCount > 0 && res.questions.length > 0) {
      setParseNotice(
        `${res.missingAnswersCount} question(s) did not have a marked answer in the document. Click any option A-D to set it, or click "AI Clean-Up / Solve Answers".`
      );
    } else if (res.questions.length === 0) {
      setParseErr(
        res.aiError ||
          "No multiple-choice questions were detected yet. Try clicking AI Clean-Up or check that options are labeled A, B, C, D."
      );
    } else {
      setParseNotice("");
      setParseErr("");
    }
  };

  const handleFile = async (file: File) => {
    setParseErr("");
    setParseNotice("");
    setFileName(file.name);
    const cleanTitle = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();

    if (file.name.toLowerCase().endsWith(".json")) {
      setParsing(true);
      try {
        const text = await file.text();
        const obj = JSON.parse(text);
        const rawQs: Record<string, unknown>[] = Array.isArray(obj)
          ? obj
          : Array.isArray(obj.questions)
            ? obj.questions
            : obj.exam && Array.isArray(obj.exam.questions)
              ? obj.exam.questions
              : [];
        if (obj && !Array.isArray(obj)) {
          const meta = obj.exam && typeof obj.exam === "object" ? obj.exam : obj;
          const importedName = String(meta.title || meta.name || meta.exam_name || "").trim();
          const importedClass = String(meta.target_class || meta.exam_class || meta.class_name || meta.class || "").trim();
          const importedDur = Number(meta.duration_minutes ?? meta.duration ?? 0);
          const importedSubj = String(meta.subject || meta.subject_tag || "").trim();
          if (importedName) setExamName(importedName);
          if (importedClass) setExamClass(importedClass);
          if (importedDur > 0) setDuration(importedDur);
          if (importedSubj) {
            const matched = subjects.find((s) => s.name.toLowerCase() === importedSubj.toLowerCase());
            setSubjectTag(matched ? matched.name : importedSubj);
          }
        }
        const parsed: ParsedDocQuestion[] = rawQs
          .map((q) => {
            const o1 = String(q.option1 || q.option_a || q.a || q.A || "").trim();
            const o2 = String(q.option2 || q.option_b || q.b || q.B || "").trim();
            const o3 = String(q.option3 || q.option_c || q.c || q.C || "").trim();
            const o4 = String(q.option4 || q.option_d || q.d || q.D || "").trim();
            const ansRawStr = String(q.answer ?? q.correct_option ?? q.correct_answer ?? q.correct ?? "").trim();
            const ansClean = ansRawStr
              .replace(/^(?:OPTION|OPT|ANSWER|ANS)\s*/i, "")
              .replace(/^[\s()[\].:-]+|[\s()[\].:-]+$/g, "");
            const ansUp = ansClean.toUpperCase();
            const ansLow = ansRawStr.toLowerCase();
            let ans: "A" | "B" | "C" | "D" = "A";
            if (ansUp === "A" || ansUp === "1") ans = "A";
            else if (ansUp === "B" || ansUp === "2") ans = "B";
            else if (ansUp === "C" || ansUp === "3") ans = "C";
            else if (ansUp === "D" || ansUp === "4") ans = "D";
            else if (o1 && ansLow === o1.toLowerCase()) ans = "A";
            else if (o2 && ansLow === o2.toLowerCase()) ans = "B";
            else if (o3 && ansLow === o3.toLowerCase()) ans = "C";
            else if (o4 && ansLow === o4.toLowerCase()) ans = "D";
            else {
              const lead = ansUp.match(/^\(?([A-D])\)?[.):\-\s]+/);
              if (lead) ans = lead[1] as "A" | "B" | "C" | "D";
            }
            return {
              section: String(q.section_name || q.section || "Section A").trim() || "Section A",
              question: String(q.question || q.question_text || q.text || "").trim(),
              option1: o1,
              option2: o2,
              option3: o3,
              option4: o4,
              answer: ans,
              answer_detected: Boolean(ansRawStr),
              explanation: String(q.explanation || "").trim(),
              mandatory: Boolean(q.mandatory),
              image_data: typeof q.image_data === "string" ? q.image_data : null,
            };
          })
          .filter((q) => q.question && q.option1 && q.option2);

        if (!parsed.length) throw new Error("No valid questions found in JSON file.");
        applyParsedResult(
          {
            filename: file.name,
            questions: parsed,
            sections: Array.from(new Set(parsed.map((p) => p.section))),
            confidence: 100,
            needsAiRescue: false,
            missingAnswersCount: 0,
            diagramsCount: parsed.filter((p) => Boolean(p.image_data)).length,
            sourceMode: "local_csv",
            rawText: "",
            imagesForAi: [],
          },
          cleanTitle
        );
      } catch (e: unknown) {
        setQuestions([]);
        setParseResult(null);
        setParseErr(e instanceof Error ? e.message : "Could not parse uploaded JSON file.");
      } finally {
        setParsing(false);
      }
      return;
    }

    setParsing(true);
    try {
      const res = await parseTeacherDocumentInBrowser(file, { defaultSection: "Section A" });
      applyParsedResult(res, cleanTitle);
    } catch (e: unknown) {
      setQuestions([]);
      setParseResult(null);
      setParseErr(e instanceof Error ? e.message : "Could not extract questions from this file.");
    } finally {
      setParsing(false);
    }
  };

  const handlePasteChange = (value: string) => {
    setPasteText(value);
    setParseErr("");
    setParseNotice("");
    if (!value.trim()) {
      setQuestions([]);
      setParseResult(null);
      return;
    }
    const res = parsePastedExamTextInBrowser(value, "Section A");
    setParseResult(res);
    setQuestions(res.questions);
    if (res.missingAnswersCount > 0 && res.questions.length > 0) {
      setParseNotice(
        `${res.missingAnswersCount} question(s) have no marked answer yet. Click A/B/C/D or use AI Clean-Up.`
      );
    }
  };

  const handleAiRescue = async () => {
    if (!parseResult) {
      if (pasteText.trim()) {
        const seed = parsePastedExamTextInBrowser(pasteText, "Section A");
        setParseResult(seed);
        setAiWorking(true);
        setParseErr("");
        setParseNotice("");
        try {
          const upgraded = await runCloudAiRescueOnResult(
            seed,
            "Clean up questions, preserve LaTeX formulas, and determine correct answers."
          );
          applyParsedResult(upgraded);
          if (upgraded.aiUsed) {
            showCtToast(`AI Clean-Up extracted ${upgraded.questions.length} questions.`, "ok");
          }
        } finally {
          setAiWorking(false);
        }
      }
      return;
    }
    setAiWorking(true);
    setParseErr("");
    setParseNotice("");
    try {
      const upgraded = await runCloudAiRescueOnResult(
        parseResult,
        "Clean up all exam questions, format math with $...$ LaTeX, preserve sections, and identify correct answers."
      );
      applyParsedResult(upgraded);
      if (upgraded.aiUsed) {
        showCtToast(`AI Clean-Up ready (${upgraded.questions.length} questions).`, "ok");
      } else if (upgraded.aiError) {
        showCtToast(upgraded.aiError, "bad");
      }
    } finally {
      setAiWorking(false);
    }
  };

  const updateQuestion = (idx: number, patch: Partial<ParsedDocQuestion>) => {
    setQuestions((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item))
    );
  };

  const removeQuestion = (idx: number) => {
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
    if (editingIdx === idx) setEditingIdx(null);
  };

  const downloadSampleCsv = () => {
    const blob = new Blob([SAMPLE_CSV], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cognitara_exam_template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyAiPrompt = async () => {
    try {
      await navigator.clipboard.writeText(AI_PROMPT);
      showCtToast("AI prompt copied. Paste it into Gemini or ChatGPT.", "ok");
    } catch {
      showCtToast("Could not copy automatically. Download the sample CSV instead.", "bad");
    }
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!examName.trim() || !examClass) {
      showCtToast("Enter exam title and target class.", "bad");
      return;
    }
    if (!questions.length) {
      showCtToast("Upload a document or paste questions first.", "bad");
      return;
    }
    setImporting(true);
    try {
      const payloadQuestions = questions.map((q) => ({
        question: q.question,
        option1: q.option1,
        option2: q.option2,
        option3: q.option3,
        option4: q.option4,
        answer: q.answer,
        explanation: q.explanation || "",
        section_name: (q.section || "Section A").trim() || "Section A",
        mandatory: Boolean(q.mandatory),
        image_data: q.image_data || "",
      }));

      const res = await fetch("/api/v1/portal/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: examName.trim(),
          exam_class: examClass,
          subject_tag: subjectTag.trim() || "General",
          duration: Number(duration || 45),
          calculator_type: calculatorType,
          active,
          sections,
          questions: payloadQuestions,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        showCtToast(json.message || "Import failed.", "bad");
        return;
      }
      showCtToast(`Imported "${examName}" with ${json.added_questions} questions.`, "ok");
      router.push(json.redirect || `/teacher/exam/${json.exam.local_id}/settings`);
    } catch {
      showCtToast("Connection error during import.", "bad");
    } finally {
      setImporting(false);
    }
  };

  const missingAnswers = questions.filter((q) => !q.answer_detected).length;
  const diagramCount = questions.filter((q) => Boolean(q.image_data)).length;
  const previewList = showAllPreview ? questions : questions.slice(0, 15);

  return (
    <div className="ct-app tc-studio">
      <TeacherShell active="import" crumb="Smart Document Import" school={school} username={teacherName}>
        <header className="tc-head">
          <div className="tc-head__txt">
            <span className="tc-eyebrow">Smart Document &amp; CSV Exam Importer</span>
            <h1>Import Exam from Any Document</h1>
            <p>
              Upload PDF, Word (.docx), Excel (.xlsx), CSV, TXT, RTF, or phone photos of question papers.
              Typed documents extract instantly in your browser, with optional AI Clean-Up for scanned sheets.
            </p>
          </div>
          <div className="tc-head__actions">
            <button type="button" className="tc-btn tc-btn--secondary" onClick={() => void copyAiPrompt()}>
              <CtIco name="i-copy" className="ct-ico--sm" />
              Copy AI Prompt
            </button>
            <button type="button" className="tc-btn tc-btn--primary" onClick={downloadSampleCsv}>
              <CtIco name="i-download" className="ct-ico--sm" />
              Sample CSV
            </button>
          </div>
        </header>

        <section
          className="tc-card"
          style={{ marginBottom: 20, padding: "14px 18px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}
        >
          <div>
            <strong style={{ display: "block", fontSize: 14, color: "var(--tc-ink)" }}>
              Supported Formats (Zero Formatting Required)
            </strong>
            <span style={{ fontSize: 12.5, color: "var(--tc-ink-2)" }}>
              Word equations convert automatically to KaTeX math, bold/highlighted answers are detected, and embedded diagrams attach directly to questions.
            </span>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <span className="tc-pill">.pdf</span>
            <span className="tc-pill">.docx</span>
            <span className="tc-pill">.xlsx / .csv</span>
            <span className="tc-pill">.txt / .rtf</span>
            <span className="tc-pill">JPG / PNG Scan</span>
          </div>
        </section>

        <div className="tc-grid-form">
          <section className="tc-card">
            <div className="tc-card__head">
              <div className="tc-card__title">
                <h2>Upload Document or Paste Questions</h2>
                <p>Review extracted questions on the right, then save as a complete exam.</p>
              </div>
              <div style={{ display: "inline-flex", gap: 4, padding: 3, borderRadius: 9, background: "var(--tc-surface-2)", border: "1px solid var(--tc-line)" }}>
                <button
                  type="button"
                  className={`tc-btn tc-btn--sm ${inputMode === "file" ? "tc-btn--primary" : "tc-btn--ghost"}`}
                  onClick={() => setInputMode("file")}
                >
                  Upload File
                </button>
                <button
                  type="button"
                  className={`tc-btn tc-btn--sm ${inputMode === "paste" ? "tc-btn--primary" : "tc-btn--ghost"}`}
                  onClick={() => setInputMode("paste")}
                >
                  Paste Text / CSV
                </button>
              </div>
            </div>
            <div className="tc-card__body">
              <form onSubmit={handleImport} className="tc-form-grid">
                {inputMode === "file" ? (
                  <label
                    className={`imp-dropzone${dragging ? " is-drag" : ""}`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragging(false);
                      const f = e.dataTransfer.files?.[0];
                      if (f) void handleFile(f);
                    }}
                  >
                    <input
                      type="file"
                      accept=".pdf,.docx,.xlsx,.csv,.txt,.rtf,.md,.json,.png,.jpg,.jpeg,.webp,application/pdf,image/*"
                      style={{ display: "none" }}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleFile(f);
                        e.target.value = "";
                      }}
                    />
                    <div style={{ display: "grid", gap: 8, justifyItems: "center" }}>
                      <CtIco name="i-upload" className="ct-ico--lg" />
                      <strong style={{ fontSize: 14.5 }}>
                        {parsing
                          ? "Reading document and extracting questions..."
                          : fileName
                            ? `Loaded: ${fileName}`
                            : "Click or drop PDF, Word (.docx), Excel, CSV, TXT, or photo"}
                      </strong>
                      <span style={{ fontSize: 12.5, color: "var(--tc-ink-3)", textAlign: "center" }}>
                        Digital PDFs and Word documents parse locally in under 1 second. Scanned papers use AI Vision automatically.
                      </span>
                    </div>
                  </label>
                ) : (
                  <div className="tc-field">
                    <label className="tc-label">Paste numbered questions (1. ... A. B. C. D.) or CSV rows</label>
                    <textarea
                      rows={7}
                      className="tc-input tc-mono"
                      style={{ paddingTop: 10, minHeight: 160, fontSize: 12 }}
                      placeholder={"1. What is the SI unit of Force?\nA. Joule\nB. Watt\nC. Newton\nD. Pascal\nAnswer: C\n\nOr paste CSV rows directly..."}
                      value={pasteText}
                      onChange={(e) => handlePasteChange(e.target.value)}
                    />
                  </div>
                )}

                {parseErr && (
                  <div className="ed-alert" role="alert">
                    <CtIco name="i-alert" className="ct-ico--sm" />
                    <span>{parseErr}</span>
                  </div>
                )}

                {parseNotice && !parseErr && (
                  <div
                    style={{
                      padding: "10px 12px",
                      borderRadius: 10,
                      border: "1px solid var(--tc-line-2)",
                      background: "var(--tc-surface-2)",
                      fontSize: 12.5,
                      color: "var(--tc-ink-2)",
                      lineHeight: 1.5,
                    }}
                  >
                    {parseNotice}
                  </div>
                )}

                <div className="tc-field">
                  <label className="tc-label">Examination Title</label>
                  <input
                    type="text"
                    className="tc-input tc-input--lg"
                    placeholder="e.g., Physics Term Assessment"
                    value={examName}
                    onChange={(e) => setExamName(e.target.value)}
                    required
                  />
                </div>

                <div className="tc-form-row2">
                  <div className="tc-field">
                    <label className="tc-label">Target Class</label>
                    <select
                      className="tc-select tc-select--lg"
                      value={examClass}
                      onChange={(e) => setExamClass(e.target.value)}
                      required
                    >
                      <option value="">Select class...</option>
                      {classes.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="tc-field">
                    <label className="tc-label">Duration (minutes)</label>
                    <input
                      type="number"
                      className="tc-input tc-input--lg tc-mono"
                      min={1}
                      max={360}
                      value={duration}
                      onChange={(e) => setDuration(Number(e.target.value))}
                      required
                    />
                  </div>
                </div>

                <div className="tc-form-row2">
                  <div className="tc-field">
                    <label className="tc-label">Registered Subject</label>
                    <select
                      className="tc-select tc-select--lg"
                      value={subjectTag}
                      onChange={(e) => setSubjectTag(e.target.value)}
                      required
                    >
                      {subjects.length > 0 ? (
                        subjects.map((s) => (
                          <option key={s.local_id} value={s.name}>
                            {s.name} ({s.code}) · {s.department}
                          </option>
                        ))
                      ) : (
                        <option value="General">General</option>
                      )}
                    </select>
                  </div>
                  <div className="tc-field">
                    <label className="tc-label">Calculator</label>
                    <select
                      className="tc-select tc-select--lg"
                      value={calculatorType}
                      onChange={(e) => setCalculatorType(e.target.value as "none" | "basic" | "scientific")}
                    >
                      <option value="none">Disabled</option>
                      <option value="basic">Simple Calculator</option>
                      <option value="scientific">Scientific Calculator</option>
                    </select>
                  </div>
                </div>

                <label className="tc-switch">
                  <span className="tc-switch__txt">
                    <strong>Activate immediately after import</strong>
                    <span>Leave unchecked to review questions as a draft first.</span>
                  </span>
                  <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
                </label>

                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, paddingTop: 6, borderTop: "1px solid var(--tc-line)" }}>
                  <Link href="/teacher" className="tc-btn tc-btn--ghost">
                    Cancel
                  </Link>
                  <button type="submit" className="tc-btn tc-btn--primary tc-btn--lg" disabled={importing || parsing || !questions.length}>
                    <CtIco name="i-upload" className="ct-ico--sm" />
                    {importing ? "Creating Exam..." : `Create Exam (${questions.length || 0} Questions)`}
                  </button>
                </div>
              </form>
            </div>
          </section>

          <aside style={{ display: "grid", gap: 18 }}>
            <section className="tc-card">
              <div className="tc-card__head" style={{ flexWrap: "wrap", gap: 10 }}>
                <div className="tc-card__title">
                  <h3>Extracted Preview &amp; Quick Editor</h3>
                  <p>
                    {questions.length
                      ? `${sections.length} section${sections.length === 1 ? "" : "s"} · ${diagramCount} diagram${diagramCount === 1 ? "" : "s"}${missingAnswers ? ` · ${missingAnswers} need answer` : ""}`
                      : "Upload any document or paste text to preview rendered math and edit answers"}
                  </p>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  {parseResult && (
                    <span className="tc-pill">{sourceBadgeLabel(parseResult)}</span>
                  )}
                  <span className="tc-pill">
                    {questions.length} Q{questions.length === 1 ? "" : "s"}
                  </span>
                  {(parseResult?.rawText || (parseResult?.imagesForAi?.length ?? 0) > 0 || pasteText.trim()) && (
                    <button
                      type="button"
                      className="tc-btn tc-btn--secondary tc-btn--sm"
                      disabled={aiWorking || parsing}
                      onClick={() => void handleAiRescue()}
                    >
                      <CtIco name="i-star" className="ct-ico--sm" />
                      {aiWorking ? "AI Cleaning..." : "AI Clean-Up / Solve"}
                    </button>
                  )}
                </div>
              </div>

              <div className="tc-card__body" style={{ display: "grid", gap: 10, maxHeight: 760, overflowY: "auto" }}>
                <StagedQuestionCopilotBar
                  questions={questions}
                  defaultSection={sections[0]?.section_name || "Section A"}
                  examName={examName}
                  onApplyQuestions={(next) => {
                    setQuestions(next);
                    setEditingIdx(null);
                    setParseErr("");
                  }}
                />
                {questions.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 13, color: "var(--tc-ink-3)", lineHeight: 1.55 }}>
                    Upload a Word exam paper, PDF past question sheet, Excel workbook, CSV, or phone photo.
                    Extracted questions appear here with rendered KaTeX math so you can toggle correct answers or edit any option before saving.
                  </p>
                ) : (
                  <>
                    {previewList.map((q, idx) => {
                      const isEditing = editingIdx === idx;
                      const opts: Array<{ k: "A" | "B" | "C" | "D"; field: "option1" | "option2" | "option3" | "option4"; v: string }> = [
                        { k: "A", field: "option1", v: q.option1 },
                        { k: "B", field: "option2", v: q.option2 },
                        { k: "C", field: "option3", v: q.option3 },
                        { k: "D", field: "option4", v: q.option4 },
                      ];
                      return (
                        <div
                          key={idx}
                          style={{
                            padding: "12px 14px",
                            borderRadius: 11,
                            border: q.answer_detected ? "1px solid var(--tc-line)" : "1px dashed var(--tc-ink-3)",
                            background: "var(--tc-surface-2)",
                            display: "grid",
                            gap: 8,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 8,
                              fontSize: 11,
                              fontFamily: "var(--ct-mono)",
                              color: "var(--tc-ink-3)",
                            }}
                          >
                            <span>
                              Q{idx + 1} · {q.section || "Section A"}
                              {!q.answer_detected ? " · Confirm answer" : ""}
                            </span>
                            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                              <button
                                type="button"
                                className="tc-btn tc-btn--ghost tc-btn--sm"
                                style={{ padding: "2px 8px", fontSize: 11 }}
                                onClick={() => setEditingIdx(isEditing ? null : idx)}
                              >
                                {isEditing ? "Done" : "Edit"}
                              </button>
                              <button
                                type="button"
                                className="tc-btn tc-btn--ghost tc-btn--sm"
                                style={{ padding: "2px 8px", fontSize: 11 }}
                                onClick={() => removeQuestion(idx)}
                                title="Remove question"
                              >
                                Remove
                              </button>
                            </div>
                          </div>

                          {isEditing ? (
                            <div style={{ display: "grid", gap: 8 }}>
                              <input
                                className="tc-input"
                                style={{ fontSize: 12 }}
                                placeholder="Section name"
                                value={q.section}
                                onChange={(e) => updateQuestion(idx, { section: e.target.value })}
                              />
                              <textarea
                                rows={2}
                                className="tc-input"
                                style={{ fontSize: 12.5, paddingTop: 8 }}
                                value={q.question}
                                onChange={(e) => updateQuestion(idx, { question: e.target.value })}
                              />
                              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                                {opts.map((o) => (
                                  <input
                                    key={o.k}
                                    className="tc-input"
                                    style={{ fontSize: 12 }}
                                    placeholder={`Option ${o.k}`}
                                    value={o.v}
                                    onChange={(e) => updateQuestion(idx, { [o.field]: e.target.value })}
                                  />
                                ))}
                              </div>
                            </div>
                          ) : (
                            <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--tc-ink)", lineHeight: 1.55, overflowX: "auto" }}>
                              <MathText text={q.question} />
                            </div>
                          )}

                          {q.image_data && (
                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                              <img
                                src={q.image_data}
                                alt={`Diagram for Q${idx + 1}`}
                                style={{
                                  maxHeight: 96,
                                  maxWidth: 180,
                                  borderRadius: 8,
                                  border: "1px solid var(--tc-line)",
                                  objectFit: "contain",
                                  background: "#fff",
                                }}
                              />
                              <button
                                type="button"
                                className="tc-btn tc-btn--ghost tc-btn--sm"
                                style={{ fontSize: 11 }}
                                onClick={() => updateQuestion(idx, { image_data: null })}
                              >
                                Remove Diagram
                              </button>
                            </div>
                          )}

                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                              gap: 6,
                            }}
                          >
                            {opts
                              .filter((o) => o.v)
                              .map((o) => {
                                const isCorrect = q.answer === o.k;
                                return (
                                  <button
                                    key={o.k}
                                    type="button"
                                    onClick={() => updateQuestion(idx, { answer: o.k, answer_detected: true })}
                                    title="Click to mark as correct answer"
                                    style={{
                                      textAlign: "left",
                                      cursor: "pointer",
                                      padding: "6px 9px",
                                      borderRadius: 8,
                                      border: isCorrect ? "1.5px solid var(--tc-ink)" : "1px solid var(--tc-line)",
                                      background: isCorrect ? "var(--tc-surface)" : "transparent",
                                      color: isCorrect ? "var(--tc-ink)" : "var(--tc-ink-2)",
                                      fontWeight: isCorrect ? 640 : 450,
                                      fontSize: 12.5,
                                      lineHeight: 1.45,
                                      overflowX: "auto",
                                    }}
                                  >
                                    <strong style={{ marginRight: 5 }}>{o.k}.</strong>
                                    <MathText text={o.v} />
                                  </button>
                                );
                              })}
                          </div>

                          {q.explanation ? (
                            <div
                              style={{
                                fontSize: 12,
                                color: "var(--tc-ink-3)",
                                paddingTop: 4,
                                borderTop: "1px solid var(--tc-line)",
                                lineHeight: 1.5,
                              }}
                            >
                              <strong style={{ color: "var(--tc-ink-2)", marginRight: 4 }}>Note:</strong>
                              <MathText text={q.explanation} />
                            </div>
                          ) : null}
                        </div>
                      );
                    })}

                    {questions.length > 15 && (
                      <button
                        type="button"
                        className="tc-btn tc-btn--secondary tc-btn--sm"
                        onClick={() => setShowAllPreview((v) => !v)}
                      >
                        {showAllPreview ? "Show First 15 Questions" : `Show All ${questions.length} Questions`}
                      </button>
                    )}
                  </>
                )}
              </div>
            </section>
          </aside>
        </div>
      </TeacherShell>
    </div>
  );
}
