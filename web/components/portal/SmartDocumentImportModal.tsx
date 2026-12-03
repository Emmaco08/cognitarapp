"use client";

import React, { useRef, useState } from "react";
import { CtIco } from "./CtIco";
import { MathText } from "./MathText";
import { showCtToast } from "./OfflineShell";
import { StagedQuestionCopilotBar } from "./AiQuestionCopilotPanel";
import {
  LocalDocParseResult,
  ParsedDocQuestion,
  parsePastedExamTextInBrowser,
  parseTeacherDocumentInBrowser,
  runCloudAiRescueOnResult,
} from "@/lib/document-parser";

interface SmartDocumentImportModalProps {
  open: boolean;
  sectionLabel: string;
  onClose: () => void;
  onInsertQuestions: (questions: ParsedDocQuestion[]) => Promise<void>;
  onFillSingleQuestion?: (q: ParsedDocQuestion) => void;
}

const SAMPLE_CSV = [
  "section,question,option_a,option_b,option_c,option_d,correct_answer,explanation,mandatory",
  `"Section A: Algebra","Solve for $x$: $2x + 6 = 14$","3","4","5","6","B","Subtract 6 to get $2x = 8$, then divide by 2.","no"`,
  `"Section A: Algebra","Factorize $x^2 - 9$ completely.","$(x - 3)(x + 3)$","$(x - 3)^2$","$(x + 3)^2$","$x(x - 9)$","A","Difference of two squares: $a^2 - b^2 = (a - b)(a + b)$.","yes"`,
  `"Section B: Science","What is the chemical formula for water?","$\\ce{CO2}$","$\\ce{H2O}$","$\\ce{NaCl}$","$\\ce{O2}$","B","Water consists of two hydrogen atoms and one oxygen atom.","no"`,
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
  "4. Set mandatory to yes or no.",
].join("\n");

function sourceBadgeText(res: LocalDocParseResult | null): string {
  if (!res) return "";
  if (res.aiUsed) {
    return `AI Rescue · ${res.aiProvider || "Free AI"}${res.aiModel ? ` (${res.aiModel})` : ""}`;
  }
  const map: Record<string, string> = {
    local_docx: "Word (.docx) · Parsed locally ($0)",
    local_pdf: "PDF · Parsed locally ($0)",
    local_xlsx: "Excel (.xlsx) · Parsed locally ($0)",
    local_csv: "CSV · Parsed locally ($0)",
    local_rtf: "RTF · Parsed locally ($0)",
    local_text: "Text · Parsed locally ($0)",
    scan_needs_ai: "Scanned document / photo",
  };
  return map[res.sourceMode] || "Parsed locally";
}

export function SmartDocumentImportModal({
  open,
  sectionLabel,
  onClose,
  onInsertQuestions,
  onFillSingleQuestion,
}: SmartDocumentImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [tab, setTab] = useState<"upload" | "paste" | "prompt">("upload");
  const [dragging, setDragging] = useState(false);
  const [busyMsg, setBusyMsg] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [result, setResult] = useState<LocalDocParseResult | null>(null);
  const [questions, setQuestions] = useState<ParsedDocQuestion[]>([]);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [inserting, setInserting] = useState(false);

  if (!open) return null;

  async function handleFile(file: File | undefined | null) {
    if (!file) return;
    setErrorMsg("");
    setEditingIdx(null);
    setBusyMsg(`Reading ${file.name}...`);
    try {
      const parsed = await parseTeacherDocumentInBrowser(file, { defaultSection: sectionLabel || "Section A" });
      setResult(parsed);
      setQuestions(parsed.questions);
      if (parsed.aiError && !parsed.questions.length) {
        setErrorMsg(parsed.aiError);
      } else if (!parsed.questions.length) {
        setErrorMsg("No multiple-choice questions were detected. Try clicking 'AI Clean-Up / Solve Answers' or paste the text directly.");
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not read this file.");
    } finally {
      setBusyMsg("");
    }
  }

  function handlePasteParse(text: string) {
    setPasteText(text);
    setErrorMsg("");
    if (!text.trim()) {
      setResult(null);
      setQuestions([]);
      return;
    }
    const parsed = parsePastedExamTextInBrowser(text, sectionLabel || "Section A");
    setResult(parsed);
    setQuestions(parsed.questions);
  }

  async function handleAiEnhance() {
    const base: LocalDocParseResult = result || {
      filename: "pasted.txt",
      questions,
      sections: [sectionLabel || "Section A"],
      confidence: 0,
      needsAiRescue: true,
      missingAnswersCount: 0,
      diagramsCount: 0,
      sourceMode: "local_text",
      rawText: pasteText.slice(0, 24000),
      imagesForAi: [],
    };
    if (!base.rawText.trim() && !base.imagesForAi.length) {
      setErrorMsg("Upload a file or paste question text first.");
      return;
    }
    setErrorMsg("");
    setBusyMsg("Running free AI Clean-Up & Answer Detection...");
    try {
      const enhanced = await runCloudAiRescueOnResult(
        base,
        "Clean formatting, convert math equations to KaTeX $...$ notation, and solve any missing correct answers with brief explanations."
      );
      setResult(enhanced);
      if (enhanced.questions.length) {
        setQuestions(enhanced.questions);
        showCtToast(`AI extracted ${enhanced.questions.length} question(s) via ${enhanced.aiProvider || "Free AI"}.`, "ok");
      }
      if (enhanced.aiError) {
        setErrorMsg(enhanced.aiError);
      }
    } finally {
      setBusyMsg("");
    }
  }

  function updateQuestion(idx: number, patch: Partial<ParsedDocQuestion>) {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  }

  function removeQuestion(idx: number) {
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
    if (editingIdx === idx) setEditingIdx(null);
  }

  async function handleInsertAll() {
    const valid = questions.filter((q) => q.question.trim() && (q.option1.trim() || q.option2.trim()));
    if (!valid.length) {
      setErrorMsg("There are no valid questions with options ready to insert.");
      return;
    }
    setInserting(true);
    try {
      await onInsertQuestions(valid);
      setResult(null);
      setQuestions([]);
      setPasteText("");
      setEditingIdx(null);
      setErrorMsg("");
    } finally {
      setInserting(false);
    }
  }

  function copyPrompt() {
    navigator.clipboard
      ?.writeText(AI_PROMPT)
      .then(() => showCtToast("AI prompt copied. Paste it into Gemini or ChatGPT.", "ok"))
      .catch(() => showCtToast("Could not copy automatically.", "bad"));
  }

  function downloadSampleCsv() {
    const blob = new Blob([SAMPLE_CSV], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cognitara_sample_questions.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const missingAnsCount = questions.filter((q) => !q.answer_detected).length;
  const diagramsCount = questions.filter((q) => Boolean(q.image_data)).length;

  return (
    <div
      className="es-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="smartDocModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !inserting) onClose();
      }}
    >
      <div className="es-modal es-modal--wide" style={{ maxWidth: 960 }}>
        <div className="es-modal__head">
          <div className="es-modal__title-wrap">
            <div className="es-modal__ico">
              <CtIco name="i-upload" className="ct-ico--sm" />
            </div>
            <div>
              <h3 id="smartDocModalTitle">Smart Document &amp; CSV Importer</h3>
              <p>Upload PDF, Word (.docx), Excel (.xlsx), CSV, TXT, or a photo. Questions drop straight into {sectionLabel || "this section"}.</p>
            </div>
          </div>
          <button
            type="button"
            className="es-modal__close"
            onClick={onClose}
            disabled={inserting}
            aria-label="Close"
          >
            <CtIco name="i-close" className="ct-ico--sm" />
          </button>
        </div>

        <div className="es-modal__body" style={{ display: "grid", gap: 14, maxHeight: "72vh", overflowY: "auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div style={{ display: "inline-flex", padding: 3, borderRadius: 10, background: "var(--tc-surface-2, var(--ct-surface-2))", border: "1px solid var(--tc-line, var(--ct-line))", gap: 4 }}>
              <button
                type="button"
                className={`es-btn ${tab === "upload" ? "es-btn--primary" : "es-btn--secondary"}`}
                style={{ minHeight: 30, padding: "4px 12px", fontSize: 12 }}
                onClick={() => setTab("upload")}
              >
                Upload Any File
              </button>
              <button
                type="button"
                className={`es-btn ${tab === "paste" ? "es-btn--primary" : "es-btn--secondary"}`}
                style={{ minHeight: 30, padding: "4px 12px", fontSize: 12 }}
                onClick={() => setTab("paste")}
              >
                Paste Questions / CSV
              </button>
              <button
                type="button"
                className={`es-btn ${tab === "prompt" ? "es-btn--primary" : "es-btn--secondary"}`}
                style={{ minHeight: 30, padding: "4px 12px", fontSize: 12 }}
                onClick={() => setTab("prompt")}
              >
                Sample CSV &amp; Prompt
              </button>
            </div>

            {result || pasteText.trim() ? (
              <button
                type="button"
                className="es-btn es-btn--secondary"
                style={{ minHeight: 32, padding: "5px 12px", fontSize: 12 }}
                disabled={Boolean(busyMsg)}
                onClick={() => void handleAiEnhance()}
              >
                <CtIco name="i-star" className="ct-ico--xs" />
                {busyMsg ? "Working..." : "AI Clean-Up / Solve Answers"}
              </button>
            ) : null}
          </div>

          {tab === "upload" ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                void handleFile(e.dataTransfer.files?.[0]);
              }}
              onClick={() => fileInputRef.current?.click()}
              style={{
                border: `1.5px dashed ${dragging ? "var(--ct-primary)" : "var(--tc-line-2, var(--ct-line-2))"}`,
                borderRadius: 12,
                padding: "22px 16px",
                textAlign: "center",
                cursor: "pointer",
                background: dragging ? "var(--tc-surface, var(--ct-surface))" : "var(--tc-surface-2, var(--ct-surface-2))",
                display: "grid",
                gap: 6,
                justifyItems: "center",
              }}
            >
              <CtIco name="i-upload" className="ct-ico--md" />
              <div style={{ fontSize: 13.5, fontWeight: 650, color: "var(--tc-ink, var(--ct-ink))" }}>
                {result?.filename ? `Loaded: ${result.filename} (click to upload another)` : "Drop a question paper here or click to browse"}
              </div>
              <div style={{ fontSize: 12, color: "var(--tc-ink-2, var(--ct-ink-2))", maxWidth: 560 }}>
                Supports <strong>PDF</strong> (typed &amp; scanned), <strong>Word (.docx)</strong> with equations &amp; diagrams, <strong>Excel (.xlsx)</strong>, <strong>CSV</strong>, <strong>TXT/RTF</strong>, and <strong>JPG/PNG photos</strong>.
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.xlsx,.csv,.txt,.md,.rtf,.png,.jpg,.jpeg,.webp,image/*"
                style={{ display: "none" }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  void handleFile(f);
                }}
              />
            </div>
          ) : tab === "paste" ? (
            <div style={{ display: "grid", gap: 6 }}>
              <label className="es-label">
                Paste numbered exam questions (from Word, Google Docs, WhatsApp, or PDF) or raw CSV rows
              </label>
              <textarea
                rows={7}
                value={pasteText}
                onChange={(e) => handlePasteParse(e.target.value)}
                placeholder={"1. What is the SI unit of Force?\nA. Joule\nB. Watt\nC. Newton\nD. Pascal\nAnswer: C"}
                style={{
                  width: "100%",
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid var(--tc-line-2, var(--ct-line-2))",
                  background: "var(--tc-surface-2, var(--ct-surface-2))",
                  color: "var(--tc-ink, var(--ct-ink))",
                  fontFamily: "var(--ct-mono)",
                  fontSize: 12,
                  lineHeight: 1.5,
                  resize: "vertical",
                }}
              />
            </div>
          ) : (
            <div style={{ display: "grid", gap: 10, padding: 14, borderRadius: 12, background: "var(--tc-surface-2, var(--ct-surface-2))", border: "1px solid var(--tc-line, var(--ct-line))" }}>
              <div style={{ fontSize: 13, color: "var(--tc-ink-2, var(--ct-ink-2))", lineHeight: 1.55 }}>
                Need to generate brand-new questions with ChatGPT or Gemini? Copy our CogniTara prompt or download the CSV template, then upload or paste it back here.
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" className="es-btn es-btn--primary" onClick={copyPrompt}>
                  <CtIco name="i-copy" className="ct-ico--xs" /> Copy AI Prompt
                </button>
                <button type="button" className="es-btn es-btn--secondary" onClick={downloadSampleCsv}>
                  <CtIco name="i-download" className="ct-ico--xs" /> Download Sample CSV
                </button>
              </div>
            </div>
          )}

          {busyMsg ? (
            <div style={{ padding: "11px 14px", borderRadius: 10, background: "var(--tc-surface-2, var(--ct-surface-2))", border: "1px solid var(--tc-line-2, var(--ct-line-2))", fontSize: 13, fontWeight: 600, color: "var(--tc-ink, var(--ct-ink))" }}>
              {busyMsg}
            </div>
          ) : null}

          {errorMsg ? (
            <div style={{ padding: "11px 14px", borderRadius: 10, background: "var(--tc-surface-2, var(--ct-surface-2))", border: "1px solid var(--ct-primary)", fontSize: 12.5, color: "var(--tc-ink, var(--ct-ink))", lineHeight: 1.5 }}>
              {errorMsg}
            </div>
          ) : null}

          {tab !== "prompt" ? (
            <StagedQuestionCopilotBar
              questions={questions}
              defaultSection={sectionLabel || "Section A"}
              onApplyQuestions={(next) => {
                setQuestions(next);
                setEditingIdx(null);
              }}
            />
          ) : null}

          {questions.length > 0 ? (
            <div style={{ display: "grid", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: 13.5, color: "var(--tc-ink, var(--ct-ink))" }}>
                    {questions.length} question{questions.length === 1 ? "" : "s"} ready
                  </strong>
                  {result ? (
                    <span style={{ fontSize: 11, fontFamily: "var(--ct-mono)", padding: "3px 8px", borderRadius: 999, background: "var(--tc-surface-2, var(--ct-surface-2))", border: "1px solid var(--tc-line-2, var(--ct-line-2))", color: "var(--tc-ink-2, var(--ct-ink-2))" }}>
                      {sourceBadgeText(result)}
                    </span>
                  ) : null}
                  {diagramsCount > 0 ? (
                    <span style={{ fontSize: 11, fontFamily: "var(--ct-mono)", padding: "3px 8px", borderRadius: 999, background: "var(--tc-surface-2, var(--ct-surface-2))", border: "1px solid var(--tc-line-2, var(--ct-line-2))", color: "var(--tc-ink, var(--ct-ink))" }}>
                      {diagramsCount} diagram{diagramsCount === 1 ? "" : "s"} attached
                    </span>
                  ) : null}
                  {missingAnsCount > 0 ? (
                    <span style={{ fontSize: 11, fontFamily: "var(--ct-mono)", padding: "3px 8px", borderRadius: 999, background: "var(--tc-surface-2, var(--ct-surface-2))", border: "1px solid var(--ct-primary)", color: "var(--tc-ink, var(--ct-ink))" }}>
                      {missingAnsCount} answer{missingAnsCount === 1 ? "" : "s"} defaulted to A (click option or AI Clean-Up)
                    </span>
                  ) : null}
                </div>
                <span style={{ fontSize: 11.5, color: "var(--tc-ink-3, var(--ct-ink-3))" }}>Click A/B/C/D on any card to set the correct answer</span>
              </div>

              <div style={{ display: "grid", gap: 9, maxHeight: 380, overflowY: "auto", paddingRight: 2 }}>
                {questions.map((q, idx) => {
                  const isEditing = editingIdx === idx;
                  const opts: Array<{ letter: "A" | "B" | "C" | "D"; key: "option1" | "option2" | "option3" | "option4"; val: string }> = [
                    { letter: "A", key: "option1", val: q.option1 },
                    { letter: "B", key: "option2", val: q.option2 },
                    { letter: "C", key: "option3", val: q.option3 },
                    { letter: "D", key: "option4", val: q.option4 },
                  ];
                  return (
                    <div
                      key={idx}
                      style={{
                        padding: "11px 13px",
                        borderRadius: 11,
                        border: "1px solid var(--tc-line, var(--ct-line))",
                        background: "var(--tc-surface-2, var(--ct-surface-2))",
                        display: "grid",
                        gap: 8,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 11, fontFamily: "var(--ct-mono)", color: "var(--tc-ink-3, var(--ct-ink-3))" }}>
                          Q{idx + 1} · {q.section || sectionLabel} · Ans: <strong style={{ color: "var(--tc-ink, var(--ct-ink))" }}>{q.answer}</strong>
                          {!q.answer_detected ? " (verify)" : ""}
                        </span>
                        <div style={{ display: "flex", gap: 6 }}>
                          {onFillSingleQuestion ? (
                            <button
                              type="button"
                              className="es-btn es-btn--secondary"
                              style={{ minHeight: 24, padding: "2px 8px", fontSize: 11 }}
                              onClick={() => onFillSingleQuestion(q)}
                            >
                              Load into Box
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="es-btn es-btn--secondary"
                            style={{ minHeight: 24, padding: "2px 8px", fontSize: 11 }}
                            onClick={() => setEditingIdx(isEditing ? null : idx)}
                          >
                            {isEditing ? "Done" : "Edit"}
                          </button>
                          <button
                            type="button"
                            className="es-btn es-btn--secondary"
                            style={{ minHeight: 24, padding: "2px 8px", fontSize: 11 }}
                            onClick={() => removeQuestion(idx)}
                          >
                            Remove
                          </button>
                        </div>
                      </div>

                      {isEditing ? (
                        <div style={{ display: "grid", gap: 7 }}>
                          <textarea
                            rows={2}
                            value={q.question}
                            onChange={(e) => updateQuestion(idx, { question: e.target.value })}
                            style={{ width: "100%", padding: "7px 9px", borderRadius: 8, border: "1px solid var(--tc-line-2, var(--ct-line-2))", background: "var(--tc-surface, var(--ct-surface))", color: "var(--tc-ink, var(--ct-ink))", fontSize: 12.5 }}
                          />
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 6 }}>
                            {opts.map((o) => (
                              <input
                                key={o.letter}
                                value={o.val}
                                placeholder={`Option ${o.letter}`}
                                onChange={(e) => updateQuestion(idx, { [o.key]: e.target.value } as Partial<ParsedDocQuestion>)}
                                style={{ padding: "6px 8px", borderRadius: 7, border: "1px solid var(--tc-line-2, var(--ct-line-2))", background: "var(--tc-surface, var(--ct-surface))", color: "var(--tc-ink, var(--ct-ink))", fontSize: 12 }}
                              />
                            ))}
                          </div>
                          <input
                            value={q.explanation}
                            placeholder="Optional explanation..."
                            onChange={(e) => updateQuestion(idx, { explanation: e.target.value })}
                            style={{ padding: "6px 8px", borderRadius: 7, border: "1px solid var(--tc-line-2, var(--ct-line-2))", background: "var(--tc-surface, var(--ct-surface))", color: "var(--tc-ink, var(--ct-ink))", fontSize: 12 }}
                          />
                        </div>
                      ) : (
                        <>
                          <div style={{ fontSize: 13.5, fontWeight: 560, color: "var(--tc-ink, var(--ct-ink))", lineHeight: 1.45 }}>
                            <MathText text={q.question} />
                          </div>
                          {q.image_data ? (
                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                              <img
                                src={q.image_data}
                                alt={`Diagram for Q${idx + 1}`}
                                style={{ maxHeight: 96, maxWidth: 220, borderRadius: 8, border: "1px solid var(--tc-line, var(--ct-line))" }}
                              />
                              <button
                                type="button"
                                className="es-btn es-btn--secondary"
                                style={{ minHeight: 24, padding: "2px 8px", fontSize: 11 }}
                                onClick={() => updateQuestion(idx, { image_data: null })}
                              >
                                Remove image
                              </button>
                            </div>
                          ) : null}
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 6 }}>
                            {opts.map((o) => {
                              if (!o.val && (o.letter === "C" || o.letter === "D")) return null;
                              const active = q.answer === o.letter;
                              return (
                                <button
                                  key={o.letter}
                                  type="button"
                                  onClick={() => updateQuestion(idx, { answer: o.letter, answer_detected: true })}
                                  style={{
                                    textAlign: "left",
                                    padding: "6px 9px",
                                    borderRadius: 7,
                                    border: active ? "1.5px solid var(--ct-primary)" : "1px solid var(--tc-line, var(--ct-line))",
                                    background: "var(--tc-surface, var(--ct-surface))",
                                    color: active ? "var(--tc-ink, var(--ct-ink))" : "var(--tc-ink-2, var(--ct-ink-2))",
                                    fontWeight: active ? 650 : 450,
                                    fontSize: 12,
                                    cursor: "pointer",
                                  }}
                                >
                                  <strong>{o.letter}.</strong> <MathText text={o.val || "(empty)"} />
                                </button>
                              );
                            })}
                          </div>
                          {q.explanation ? (
                            <div style={{ fontSize: 11.5, color: "var(--tc-ink-3, var(--ct-ink-3))" }}>
                              <strong>Explanation:</strong> <MathText text={q.explanation} />
                            </div>
                          ) : null}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>

        <div className="es-modal__foot" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <button type="button" className="es-btn es-btn--secondary" onClick={onClose} disabled={inserting}>
            Cancel
          </button>
          <button
            type="button"
            className="es-btn es-btn--primary"
            disabled={!questions.length || inserting || Boolean(busyMsg)}
            onClick={() => void handleInsertAll()}
          >
            {inserting
              ? "Inserting..."
              : `Insert ${questions.length} Question${questions.length === 1 ? "" : "s"}`}
          </button>
        </div>
      </div>
    </div>
  );
}
