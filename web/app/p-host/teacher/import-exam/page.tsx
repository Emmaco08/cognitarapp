"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CtIco } from "@/components/portal/CtIco";
import { MathText } from "@/components/portal/MathText";
import { OfflineSchoolMeta, showCtToast, TeacherShell } from "@/components/portal/OfflineShell";

interface ParsedQuestion {
  question: string;
  option1: string;
  option2: string;
  option3: string;
  option4: string;
  answer: string;
  explanation?: string;
  section_name?: string;
}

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
  "1. Wrap every field containing commas or math in double quotes (\"...\").",
  "2. Set correct_answer to A, B, C, or D.",
  "3. Use LaTeX inside $...$ for math formulas (e.g. \"$\\frac{3}{4}$\") and $\\ce{...}$ for chemistry (e.g. \"$\\ce{H2O}$\").",
  "4. Group questions by section name in the first column (e.g. \"Section A: Algebra\").",
  "5. Set mandatory to yes or no.",
  "",
  "Sample rows:",
  "section,question,option_a,option_b,option_c,option_d,correct_answer,explanation,mandatory",
  `"Section A: Algebra","Solve for $x$: $2x + 6 = 14$","3","4","5","6","B","Subtract 6 to get $2x = 8$, then divide by 2.","no"`,
  "",
  "Now generate [NUMBER] questions on [SUBJECT / TOPIC] for [CLASS LEVEL]:",
].join("\n");

function stripCodeFence(raw: string): string {
  const t = raw.trim();
  if (!t.startsWith("```")) return t;
  const lines = t.split(/\r?\n/);
  if (lines.length && lines[0].trim().startsWith("```")) lines.shift();
  if (lines.length && lines[lines.length - 1].trim().startsWith("```")) lines.pop();
  return lines.join("\n").trim();
}

function parseCsvRows(raw: string): string[][] {
  const text = stripCodeFence(raw);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.trim() || row.length) {
    row.push(cell.trim());
    if (row.some((c) => c !== "")) rows.push(row);
  }
  return rows;
}

function resolveAnswerLetter(raw: string, o1: string, o2: string, o3: string, o4: string): string {
  const clean = raw.trim().toUpperCase().replace(/^OPTION\s+/, "").replace(/^OPT\s+/, "");
  if (clean === "2" || clean === "B" || (o2 && raw.trim().toLowerCase() === o2.trim().toLowerCase())) return "B";
  if (clean === "3" || clean === "C" || (o3 && raw.trim().toLowerCase() === o3.trim().toLowerCase())) return "C";
  if (clean === "4" || clean === "D" || (o4 && raw.trim().toLowerCase() === o4.trim().toLowerCase())) return "D";
  return "A";
}

export default function TeacherImportExamPage() {
  const router = useRouter();
  const [school, setSchool] = useState<OfflineSchoolMeta | null>(null);
  const [teacherName, setTeacherName] = useState("Teacher");
  const [classes, setClasses] = useState<string[]>(["JSS 1", "JSS 2", "JSS 3", "SS 1", "SS 2", "SS 3"]);

  const [examName, setExamName] = useState("");
  const [examClass, setExamClass] = useState("");
  const [subjectTag, setSubjectTag] = useState("General");
  const [duration, setDuration] = useState(45);
  const [calculatorType, setCalculatorType] = useState<"none" | "basic" | "scientific">("none");
  const [active, setActive] = useState(false);

  const [inputMode, setInputMode] = useState<"file" | "paste">("file");
  const [csvPasteText, setCsvPasteText] = useState("");
  const [fileName, setFileName] = useState("");
  const [sections, setSections] = useState<Array<{ section_name: string; questions_to_show?: number; randomize?: boolean }>>([]);
  const [questions, setQuestions] = useState<ParsedQuestion[]>([]);
  const [parseErr, setParseErr] = useState("");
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
      })
      .catch(() => {});
  }, [router]);

  const parseCsvString = (text: string, fallbackTitle?: string) => {
    setParseErr("");
    if (!text.trim()) {
      setQuestions([]);
      setSections([]);
      return;
    }
    try {
      const rows = parseCsvRows(text);
      if (rows.length < 1) throw new Error("CSV appears to be empty.");
      const header = rows[0].map((h) => h.toLowerCase().replace(/\s+/g, "_"));
      const hasHdr = header.some((h) => h.includes("question") || h === "q");
      const dataRows = hasHdr ? rows.slice(1) : rows;
      const idxOf = (...keys: string[]) => header.findIndex((h) => keys.some((k) => h === k || h.includes(k)));
      const secIdx = hasHdr ? idxOf("section", "part", "topic") : -1;
      const qIdx = hasHdr ? Math.max(0, idxOf("question")) : 0;
      const aIdx = hasHdr ? idxOf("option_a", "option1", "opt_a", "opt1") : 1;
      const bIdx = hasHdr ? idxOf("option_b", "option2", "opt_b", "opt2") : 2;
      const cIdx = hasHdr ? idxOf("option_c", "option3", "opt_c", "opt3") : 3;
      const dIdx = hasHdr ? idxOf("option_d", "option4", "opt_d", "opt4") : 4;
      const ansIdx = hasHdr ? idxOf("correct_answer", "answer", "correct", "ans") : 5;
      const expIdx = hasHdr ? idxOf("explanation", "exp", "hint") : 6;

      const parsed: ParsedQuestion[] = dataRows
        .map((r) => {
          const o1 = r[aIdx >= 0 ? aIdx : 1] || "";
          const o2 = r[bIdx >= 0 ? bIdx : 2] || "";
          const o3 = r[cIdx >= 0 ? cIdx : 3] || "";
          const o4 = r[dIdx >= 0 ? dIdx : 4] || "";
          const ansRaw = r[ansIdx >= 0 ? ansIdx : 5] || "A";
          return {
            question: r[qIdx] || "",
            option1: o1,
            option2: o2,
            option3: o3,
            option4: o4,
            answer: resolveAnswerLetter(ansRaw, o1, o2, o3, o4),
            explanation: expIdx >= 0 ? r[expIdx] || "" : "",
            section_name: secIdx >= 0 && r[secIdx] ? r[secIdx] : "Section A",
          };
        })
        .filter((q) => q.question && q.option1 && q.option2);

      if (!parsed.length) throw new Error("No valid question rows parsed from CSV.");
      if (!examName && fallbackTitle) setExamName(fallbackTitle);
      const secNames = Array.from(new Set(parsed.map((p) => p.section_name || "Section A")));
      setSections(secNames.map((section_name) => ({ section_name, randomize: true })));
      setQuestions(parsed);
    } catch (e: unknown) {
      setQuestions([]);
      setSections([]);
      setParseErr(e instanceof Error ? e.message : "Could not parse CSV content.");
    }
  };

  const handleFile = async (file: File) => {
    setParseErr("");
    setFileName(file.name);
    const text = await file.text();
    const cleanTitle = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
    if (file.name.toLowerCase().endsWith(".json")) {
      try {
        const obj = JSON.parse(text);
        const rawQs: Record<string, unknown>[] = Array.isArray(obj)
          ? obj
          : Array.isArray(obj.questions)
            ? obj.questions
            : [];
        if (obj && !Array.isArray(obj)) {
          if (obj.name || obj.exam_name) setExamName(String(obj.name || obj.exam_name));
          if (obj.exam_class || obj.class) setExamClass(String(obj.exam_class || obj.class));
          if (obj.duration) setDuration(Number(obj.duration) || 45);
          if (obj.subject_tag) setSubjectTag(String(obj.subject_tag));
          if (Array.isArray(obj.sections)) setSections(obj.sections);
        }
        const parsed: ParsedQuestion[] = rawQs
          .map((q) => ({
            question: String(q.question || q.text || "").trim(),
            option1: String(q.option1 || q.a || q.A || "").trim(),
            option2: String(q.option2 || q.b || q.B || "").trim(),
            option3: String(q.option3 || q.c || q.C || "").trim(),
            option4: String(q.option4 || q.d || q.D || "").trim(),
            answer: String(q.answer || q.correct || "A").trim(),
            explanation: String(q.explanation || "").trim(),
            section_name: String(q.section_name || q.section || "Section A").trim(),
          }))
          .filter((q) => q.question && q.option1 && q.option2);
        if (!parsed.length) throw new Error("No valid questions found in JSON file.");
        setQuestions(parsed);
      } catch (e: unknown) {
        setQuestions([]);
        setParseErr(e instanceof Error ? e.message : "Could not parse uploaded JSON file.");
      }
    } else {
      parseCsvString(text, cleanTitle);
    }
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
      showCtToast("Upload or paste a CSV containing questions first.", "bad");
      return;
    }
    setImporting(true);
    try {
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
          questions,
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

  return (
    <div className="ct-app tc-studio">
      <TeacherShell active="import" crumb="Import Exam (CSV)" school={school} username={teacherName}>
        <header className="tc-head">
          <div className="tc-head__txt">
            <span className="tc-eyebrow">AI-Ready CSV Exam Import</span>
            <h1>Import Exam from CSV</h1>
            <p>Give our sample CSV to Gemini or ChatGPT to generate questions, then upload or paste the CSV to create a complete exam instantly.</p>
          </div>
          <div className="tc-head__actions">
            <button type="button" className="tc-btn tc-btn--secondary" onClick={() => void copyAiPrompt()}>
              <CtIco name="i-copy" className="ct-ico--sm" />
              Copy AI Prompt (Gemini / ChatGPT)
            </button>
            <button type="button" className="tc-btn tc-btn--primary" onClick={downloadSampleCsv}>
              <CtIco name="i-download" className="ct-ico--sm" />
              Download Sample CSV
            </button>
          </div>
        </header>

        <section
          className="tc-card"
          style={{ marginBottom: 20, padding: "16px 20px", display: "grid", gap: 10 }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
            <div>
              <strong style={{ display: "block", fontSize: 14.5, color: "var(--tc-ink)" }}>
                How to generate questions with Gemini or ChatGPT
              </strong>
              <span style={{ fontSize: 13, color: "var(--tc-ink-2)" }}>
                Copy the AI Prompt or download the sample CSV, ask Gemini or ChatGPT to fill your subject questions, then upload or paste the CSV below.
              </span>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <span className="tc-pill">Supports LaTeX Math ($...$)</span>
              <span className="tc-pill">Multi-Section CSV</span>
            </div>
          </div>
          <div
            style={{
              fontFamily: "var(--ct-mono)",
              fontSize: 12,
              padding: "9px 12px",
              borderRadius: 8,
              border: "1px solid var(--tc-line)",
              background: "var(--tc-surface-2)",
              color: "var(--tc-ink-2)",
              overflowX: "auto",
              whiteSpace: "nowrap",
            }}
          >
            section,question,option_a,option_b,option_c,option_d,correct_answer,explanation,mandatory
          </div>
        </section>

        <div className="tc-grid-form">
          <section className="tc-card">
            <div className="tc-card__head">
              <div className="tc-card__title">
                <h2>Upload or Paste CSV &amp; Configure</h2>
                <p>CSV is the primary format. Legacy .json files are also supported.</p>
              </div>
              <div style={{ display: "inline-flex", gap: 4, padding: 3, borderRadius: 9, background: "var(--tc-surface-2)", border: "1px solid var(--tc-line)" }}>
                <button
                  type="button"
                  className={`tc-btn tc-btn--sm ${inputMode === "file" ? "tc-btn--primary" : "tc-btn--ghost"}`}
                  onClick={() => setInputMode("file")}
                >
                  Upload CSV
                </button>
                <button
                  type="button"
                  className={`tc-btn tc-btn--sm ${inputMode === "paste" ? "tc-btn--primary" : "tc-btn--ghost"}`}
                  onClick={() => setInputMode("paste")}
                >
                  Paste CSV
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
                      accept=".csv,.json,text/csv"
                      style={{ display: "none" }}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleFile(f);
                      }}
                    />
                    <div style={{ display: "grid", gap: 8, justifyItems: "center" }}>
                      <CtIco name="i-upload" className="ct-ico--lg" />
                      <strong style={{ fontSize: 14.5 }}>
                        {fileName ? `Selected: ${fileName}` : "Click or drag your .csv exam file here"}
                      </strong>
                      <span style={{ fontSize: 12.5, color: "var(--tc-ink-3)" }}>
                        Columns: section, question, option_a, option_b, option_c, option_d, correct_answer, explanation, mandatory
                      </span>
                    </div>
                  </label>
                ) : (
                  <div className="tc-field">
                    <label className="tc-label">Paste CSV output from Gemini, ChatGPT, or Excel</label>
                    <textarea
                      rows={6}
                      className="tc-input tc-mono"
                      style={{ paddingTop: 10, minHeight: 140, fontSize: 12 }}
                      placeholder={SAMPLE_CSV}
                      value={csvPasteText}
                      onChange={(e) => {
                        setCsvPasteText(e.target.value);
                        parseCsvString(e.target.value);
                      }}
                    />
                  </div>
                )}

                {parseErr && (
                  <div className="ed-alert" role="alert">
                    <CtIco name="i-alert" className="ct-ico--sm" />
                    <span>{parseErr}</span>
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
                    <label className="tc-label">Subject Tag</label>
                    <input
                      type="text"
                      className="tc-input tc-input--lg"
                      value={subjectTag}
                      onChange={(e) => setSubjectTag(e.target.value)}
                    />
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
                  <button type="submit" className="tc-btn tc-btn--primary tc-btn--lg" disabled={importing || !questions.length}>
                    <CtIco name="i-upload" className="ct-ico--sm" />
                    {importing ? "Importing..." : `Import ${questions.length || ""} Questions`}
                  </button>
                </div>
              </form>
            </div>
          </section>

          <aside style={{ display: "grid", gap: 18 }}>
            <section className="tc-card">
              <div className="tc-card__head">
                <div className="tc-card__title">
                  <h3>Parsed Preview</h3>
                  <p>
                    {questions.length
                      ? `${sections.length} section${sections.length === 1 ? "" : "s"} detected (showing first ${Math.min(questions.length, 10)})`
                      : "Upload or paste CSV to inspect rendered math & options before saving"}
                  </p>
                </div>
                <span className="tc-pill">
                  {questions.length} question{questions.length === 1 ? "" : "s"}
                </span>
              </div>
              <div className="tc-card__body" style={{ display: "grid", gap: 10, maxHeight: 640, overflowY: "auto" }}>
                {questions.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 13, color: "var(--tc-ink-3)" }}>
                    Upload a CSV file or paste CSV rows from Gemini or ChatGPT to inspect parsed questions before saving.
                  </p>
                ) : (
                  questions.slice(0, 10).map((q, idx) => {
                    const ansUpper = String(q.answer || "A").trim().toUpperCase();
                    const opts = [
                      { k: "A", v: q.option1 },
                      { k: "B", v: q.option2 },
                      { k: "C", v: q.option3 },
                      { k: "D", v: q.option4 },
                    ].filter((o) => o.v);
                    return (
                      <div
                        key={idx}
                        style={{
                          padding: "12px 14px",
                          borderRadius: 11,
                          border: "1px solid var(--tc-line)",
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
                            Q{idx + 1}
                            {q.section_name ? ` · ${q.section_name}` : ""}
                          </span>
                          <span>Answer: {ansUpper}</span>
                        </div>
                        <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--tc-ink)", lineHeight: 1.55, overflowX: "auto" }}>
                          <MathText text={q.question} />
                        </div>
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                            gap: 6,
                          }}
                        >
                          {opts.map((o) => {
                            const isCorrect =
                              ansUpper === o.k ||
                              String(q.answer || "").trim().toLowerCase() === o.v.trim().toLowerCase();
                            return (
                              <div
                                key={o.k}
                                style={{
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
                              </div>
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
                  })
                )}
              </div>
            </section>
          </aside>
        </div>
      </TeacherShell>
    </div>
  );
}
