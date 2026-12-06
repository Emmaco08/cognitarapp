"use client";

import React, { useEffect, useRef, useState } from "react";
import { CtIco } from "./CtIco";
import { MathText } from "./MathText";

export interface ComposerQuestionDraft {
  local_id?: number;
  question: string;
  option1: string;
  option2: string;
  option3: string;
  option4: string;
  answer: string; // "1" | "2" | "3" | "4"
  explanation: string;
  mandatory: boolean;
  difficulty?: "easy" | "medium" | "hard";
  group_local_id: number | null;
  image_data: string;
  remove_image?: boolean;
}

export interface ComposerGroupOption {
  local_id: number;
  group_name: string;
}

type FieldKey = "question" | "option1" | "option2" | "option3" | "option4" | "explanation";
type FormulaTab = "fraction" | "root" | "power" | "subscript" | "chemistry" | "general";

const MATH_OPERATORS = ["+", "-", "×", "÷", "±", "=", "≈", "≠", "<", ">", "≤", "≥"];
const GREEK_SYMBOLS = ["α", "β", "γ", "θ", "λ", "μ", "π", "σ", "φ", "ω", "Δ", "Σ"];
const EXTRA_SYMBOLS = ["∠", "°", "∞", "%", "→", "⇌"];
const CHEM_PRESETS = [
  { label: "H₂O", latex: "$\\ce{H2O}$" },
  { label: "CO₂", latex: "$\\ce{CO2}$" },
  { label: "NaCl", latex: "$\\ce{NaCl}$" },
  { label: "CaCO₃ →", latex: "$\\ce{CaCO3 -> CaO + CO2}$" },
  { label: "2H₂ + O₂ →", latex: "$\\ce{2H2 + O2 -> 2H2O}$" },
  { label: "H⁺ + OH⁻ ⇌", latex: "$\\ce{H+ + OH- <=> H2O}$" },
];

async function compressImageToDataUri(file: File, maxDim = 960): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Unsupported image format."));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result || ""));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const out = canvas.toDataURL("image/jpeg", 0.82);
        if (out.length > 460_000) {
          resolve(canvas.toDataURL("image/jpeg", 0.65));
        } else {
          resolve(out);
        }
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

function answerValueToIndex(q?: Partial<ComposerQuestionDraft> | null): "1" | "2" | "3" | "4" | "" {
  if (!q) return "";
  const raw = String(q.answer || "").trim();
  if (!raw) return "";
  const up = raw.toUpperCase();
  if (up === "1" || up === "A" || (q.option1 && raw === q.option1.trim())) return "1";
  if (up === "2" || up === "B" || (q.option2 && raw === q.option2.trim())) return "2";
  if (up === "3" || up === "C" || (q.option3 && raw === q.option3.trim())) return "3";
  if (up === "4" || up === "D" || (q.option4 && raw === q.option4.trim())) return "4";
  return "";
}

export function OfflineQuestionComposerModal({
  open,
  title,
  initialQuestion,
  groups = [],
  lockedGroupId = null,
  saving = false,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title?: string;
  initialQuestion?: Partial<ComposerQuestionDraft> | null;
  groups?: ComposerGroupOption[];
  lockedGroupId?: number | null;
  saving?: boolean;
  onClose: () => void;
  onSubmit: (draft: ComposerQuestionDraft, addNext: boolean) => Promise<boolean>;
}) {
  const [question, setQuestion] = useState("");
  const [option1, setOption1] = useState("");
  const [option2, setOption2] = useState("");
  const [option3, setOption3] = useState("");
  const [option4, setOption4] = useState("");
  const [answerIdx, setAnswerIdx] = useState<"1" | "2" | "3" | "4" | "">("");
  const [explanation, setExplanation] = useState("");
  const [mandatory, setMandatory] = useState(false);
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [groupId, setGroupId] = useState<string>("");
  const [imageData, setImageData] = useState("");
  const [removeImage, setRemoveImage] = useState(false);
  const [errMsg, setErrMsg] = useState("");

  const [activeField, setActiveField] = useState<FieldKey>("question");
  const [mathTrayOpen, setMathTrayOpen] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [builderTab, setBuilderTab] = useState<FormulaTab>("fraction");

  // Formula builder fields
  const [fbWhole, setFbWhole] = useState("");
  const [fbNum, setFbNum] = useState("a");
  const [fbDen, setFbDen] = useState("b");
  const [fbRootDeg, setFbRootDeg] = useState("");
  const [fbRadicand, setFbRadicand] = useState("x");
  const [fbBase, setFbBase] = useState("x");
  const [fbExp, setFbExp] = useState("2");
  const [fbSub, setFbSub] = useState("i");
  const [fbChem, setFbChem] = useState("H2O");
  const [fbLatex, setFbLatex] = useState("\\frac{a}{b}");

  const fieldRefs = useRef<Record<FieldKey, HTMLTextAreaElement | null>>({
    question: null,
    option1: null,
    option2: null,
    option3: null,
    option4: null,
    explanation: null,
  });

  const resetBlank = () => {
    setQuestion("");
    setOption1("");
    setOption2("");
    setOption3("");
    setOption4("");
    setAnswerIdx("");
    setExplanation("");
    setMandatory(false);
    setDifficulty("medium");
    setGroupId(lockedGroupId ? String(lockedGroupId) : "");
    setImageData("");
    setRemoveImage(false);
    setErrMsg("");
    setMathTrayOpen(false);
    setBuilderOpen(false);
    setActiveField("question");
    setTimeout(() => fieldRefs.current.question?.focus(), 60);
  };

  useEffect(() => {
    if (!open) return;
    if (initialQuestion && initialQuestion.local_id) {
      setQuestion(initialQuestion.question || "");
      setOption1(initialQuestion.option1 || "");
      setOption2(initialQuestion.option2 || "");
      setOption3(initialQuestion.option3 || "");
      setOption4(initialQuestion.option4 || "");
      setAnswerIdx(answerValueToIndex(initialQuestion));
      setExplanation(initialQuestion.explanation || "");
      setMandatory(Boolean(initialQuestion.mandatory));
      const d = String(initialQuestion.difficulty || "medium").toLowerCase();
      setDifficulty(d === "easy" || d === "hard" ? d : "medium");
      setGroupId(
        lockedGroupId
          ? String(lockedGroupId)
          : initialQuestion.group_local_id
          ? String(initialQuestion.group_local_id)
          : ""
      );
      setImageData(initialQuestion.image_data || "");
      setRemoveImage(false);
      setErrMsg("");
      setMathTrayOpen(false);
      setBuilderOpen(false);
    } else {
      resetBlank();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialQuestion, lockedGroupId]);

  const getFieldValue = (k: FieldKey): string => {
    if (k === "question") return question;
    if (k === "option1") return option1;
    if (k === "option2") return option2;
    if (k === "option3") return option3;
    if (k === "option4") return option4;
    return explanation;
  };

  const setFieldValue = (k: FieldKey, v: string) => {
    if (k === "question") setQuestion(v);
    else if (k === "option1") setOption1(v);
    else if (k === "option2") setOption2(v);
    else if (k === "option3") setOption3(v);
    else if (k === "option4") setOption4(v);
    else setExplanation(v);
  };

  const insertIntoActiveField = (snippet: string, wrapTag?: [string, string]) => {
    const el = fieldRefs.current[activeField];
    const cur = getFieldValue(activeField);
    if (!el) {
      setFieldValue(activeField, wrapTag ? `${cur}${wrapTag[0]}${snippet}${wrapTag[1]}` : `${cur}${snippet}`);
      return;
    }
    const start = el.selectionStart ?? cur.length;
    const end = el.selectionEnd ?? cur.length;
    const selected = cur.slice(start, end);
    const inserted = wrapTag ? `${wrapTag[0]}${selected || snippet}${wrapTag[1]}` : snippet;
    const next = cur.slice(0, start) + inserted + cur.slice(end);
    setFieldValue(activeField, next);
    setTimeout(() => {
      el.focus();
      const pos = start + inserted.length;
      el.setSelectionRange(pos, pos);
    }, 15);
  };

  const openBuilder = (tab: FormulaTab, preset?: string) => {
    setBuilderTab(tab);
    if (tab === "chemistry" && preset) setFbChem(preset);
    if (tab === "root" && preset) setFbRootDeg(preset);
    if (tab === "power" && preset) setFbExp(preset);
    if (tab === "general" && preset) setFbLatex(preset);
    setBuilderOpen(true);
  };

  const builtLatex = (): string => {
    if (builderTab === "fraction") {
      const w = fbWhole.trim();
      return `${w ? `${w}` : ""}\\frac{${fbNum || "a"}}{${fbDen || "b"}}`;
    }
    if (builderTab === "root") {
      return fbRootDeg.trim() ? `\\sqrt[${fbRootDeg.trim()}]{${fbRadicand || "x"}}` : `\\sqrt{${fbRadicand || "x"}}`;
    }
    if (builderTab === "power") {
      return `${fbBase || "x"}^{${fbExp || "2"}}`;
    }
    if (builderTab === "subscript") {
      return `${fbBase || "x"}_{${fbSub || "i"}}`;
    }
    if (builderTab === "chemistry") {
      return `\\ce{${fbChem || "H2O"}}`;
    }
    return fbLatex.trim() || "x";
  };

  const handleImagePick = async (file?: File) => {
    if (!file) return;
    try {
      const compressed = await compressImageToDataUri(file);
      setImageData(compressed);
      setRemoveImage(false);
    } catch (e: unknown) {
      setErrMsg(e instanceof Error ? e.message : "Could not process image.");
    }
  };

  const submitForm = async (addNext: boolean) => {
    setErrMsg("");
    if (!question.trim()) {
      setErrMsg("Please enter a question.");
      return;
    }
    if (!option1.trim() || !option2.trim() || !option3.trim() || !option4.trim()) {
      setErrMsg("Please fill all four options (A, B, C, and D).");
      return;
    }
    if (!answerIdx) {
      setErrMsg("Click 'Mark correct' on the right answer option.");
      return;
    }
    const ok = await onSubmit(
      {
        local_id: initialQuestion?.local_id,
        question: question.trim(),
        option1: option1.trim(),
        option2: option2.trim(),
        option3: option3.trim(),
        option4: option4.trim(),
        answer: answerIdx,
        explanation: explanation.trim(),
        mandatory,
        difficulty,
        group_local_id: lockedGroupId ?? (groupId ? Number(groupId) : null),
        image_data: imageData,
        remove_image: removeImage,
      },
      addNext
    );
    if (ok) {
      if (addNext && !initialQuestion?.local_id) {
        resetBlank();
      } else {
        onClose();
      }
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) {
        if (builderOpen) setBuilderOpen(false);
        else onClose();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !saving) {
        e.preventDefault();
        void submitForm(!initialQuestion?.local_id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, saving, builderOpen, question, option1, option2, option3, option4, answerIdx, explanation, mandatory, difficulty, groupId, imageData]);

  if (!open) return null;

  const isEditing = Boolean(initialQuestion?.local_id);
  const optConfigs: Array<{ key: FieldKey; label: string; val: "1" | "2" | "3" | "4"; value: string; set: (v: string) => void }> = [
    { key: "option1", label: "A", val: "1", value: option1, set: setOption1 },
    { key: "option2", label: "B", val: "2", value: option2, set: setOption2 },
    { key: "option3", label: "C", val: "3", value: option3, set: setOption3 },
    { key: "option4", label: "D", val: "4", value: option4, set: setOption4 },
  ];

  return (
    <div
      className="es-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="composerModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="es-modal es-modal--wide">
        <div className="es-modal__head">
          <div className="es-modal__title-wrap">
            <div className="es-modal__ico">
              <CtIco name={isEditing ? "i-edit" : "i-plus"} className="ct-ico--sm" />
            </div>
            <div>
              <h3 id="composerModalTitle">{title || (isEditing ? "Edit Question" : "Add New Question")}</h3>
              <p>Format text, insert KaTeX math or chemistry formulas, attach a diagram, and preview live.</p>
            </div>
          </div>
          <button type="button" className="es-modal__close" onClick={onClose} disabled={saving} aria-label="Close">
            <CtIco name="i-close" className="ct-ico--sm" />
          </button>
        </div>

        <div className="es-modal__body">
          {/* Shared Formatting & Formula Toolbar (Exact Offline Parity) */}
          <div className="eq-toolbar">
            <div className="eq-tgroup">
              <button type="button" className="eq-tbtn" title="Bold" onClick={() => insertIntoActiveField("bold", ["<strong>", "</strong>"])}>
                <strong>B</strong>
              </button>
              <button type="button" className="eq-tbtn" title="Italic" onClick={() => insertIntoActiveField("italic", ["<em>", "</em>"])}>
                <em>I</em>
              </button>
              <button type="button" className="eq-tbtn" title="Underline" onClick={() => insertIntoActiveField("text", ["<u>", "</u>"])}>
                <u>U</u>
              </button>
            </div>
            <div className="eq-tgroup">
              <button type="button" className="eq-tbtn" title="Superscript" onClick={() => insertIntoActiveField("2", ["<sup>", "</sup>"])}>
                x<sup>2</sup>
              </button>
              <button type="button" className="eq-tbtn" title="Subscript" onClick={() => insertIntoActiveField("2", ["<sub>", "</sub>"])}>
                x<sub>2</sub>
              </button>
            </div>
            <div className="eq-tgroup">
              <button type="button" className="eq-tbtn" onClick={() => openBuilder("fraction")}>a/b</button>
              <button type="button" className="eq-tbtn" onClick={() => openBuilder("root")}>√x</button>
              <button type="button" className="eq-tbtn" onClick={() => openBuilder("power")}>xⁿ</button>
              <button type="button" className="eq-tbtn" onClick={() => openBuilder("chemistry", "H2O")}>H₂O</button>
              <button
                type="button"
                className={`eq-tbtn${builderOpen ? " is-on" : ""}`}
                onClick={() => setBuilderOpen((v) => !v)}
              >
                Formula Builder
              </button>
            </div>
            <div className="eq-tgroup">
              <button
                type="button"
                className={`eq-tbtn${mathTrayOpen ? " is-on" : ""}`}
                onClick={() => setMathTrayOpen((v) => !v)}
                title="More Math & Science Symbols"
              >
                Ω Symbols
              </button>
            </div>
          </div>

          {/* Visual Formula Builder Inline Studio */}
          {builderOpen && (
            <div
              style={{
                padding: 14,
                borderRadius: 12,
                border: "1px solid var(--ct-line-2)",
                background: "var(--ct-surface-2)",
                display: "grid",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                  {(
                    [
                      ["fraction", "Fraction"],
                      ["root", "Root"],
                      ["power", "Power"],
                      ["subscript", "Subscript"],
                      ["chemistry", "Chemistry"],
                      ["general", "Custom LaTeX"],
                    ] as Array<[FormulaTab, string]>
                  ).map(([t, lbl]) => (
                    <button
                      key={t}
                      type="button"
                      className={`eq-tbtn${builderTab === t ? " is-on" : ""}`}
                      onClick={() => setBuilderTab(t)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <button type="button" className="eq-tbtn" onClick={() => setBuilderOpen(false)}>
                  Close
                </button>
              </div>

              {builderTab === "fraction" && (
                <div className="es-grid-3">
                  <div className="es-field">
                    <label className="es-label">Whole (optional)</label>
                    <input className="es-input" value={fbWhole} onChange={(e) => setFbWhole(e.target.value)} placeholder="e.g., 2" />
                  </div>
                  <div className="es-field">
                    <label className="es-label">Numerator</label>
                    <input className="es-input" value={fbNum} onChange={(e) => setFbNum(e.target.value)} placeholder="a" />
                  </div>
                  <div className="es-field">
                    <label className="es-label">Denominator</label>
                    <input className="es-input" value={fbDen} onChange={(e) => setFbDen(e.target.value)} placeholder="b" />
                  </div>
                </div>
              )}

              {builderTab === "root" && (
                <div className="es-grid-2">
                  <div className="es-field">
                    <label className="es-label">Degree (blank for square root)</label>
                    <input className="es-input" value={fbRootDeg} onChange={(e) => setFbRootDeg(e.target.value)} placeholder="e.g., 3" />
                  </div>
                  <div className="es-field">
                    <label className="es-label">Expression inside root</label>
                    <input className="es-input" value={fbRadicand} onChange={(e) => setFbRadicand(e.target.value)} placeholder="x + 1" />
                  </div>
                </div>
              )}

              {builderTab === "power" && (
                <div className="es-grid-2">
                  <div className="es-field">
                    <label className="es-label">Base</label>
                    <input className="es-input" value={fbBase} onChange={(e) => setFbBase(e.target.value)} placeholder="x" />
                  </div>
                  <div className="es-field">
                    <label className="es-label">Exponent</label>
                    <input className="es-input" value={fbExp} onChange={(e) => setFbExp(e.target.value)} placeholder="2" />
                  </div>
                </div>
              )}

              {builderTab === "subscript" && (
                <div className="es-grid-2">
                  <div className="es-field">
                    <label className="es-label">Base</label>
                    <input className="es-input" value={fbBase} onChange={(e) => setFbBase(e.target.value)} placeholder="x" />
                  </div>
                  <div className="es-field">
                    <label className="es-label">Subscript</label>
                    <input className="es-input" value={fbSub} onChange={(e) => setFbSub(e.target.value)} placeholder="1" />
                  </div>
                </div>
              )}

              {builderTab === "chemistry" && (
                <div className="es-field">
                  <label className="es-label">Chemical formula or equation</label>
                  <input
                    className="es-input"
                    value={fbChem}
                    onChange={(e) => setFbChem(e.target.value)}
                    placeholder="e.g., 2H2 + O2 -> 2H2O"
                  />
                </div>
              )}

              {builderTab === "general" && (
                <div className="es-field">
                  <label className="es-label">Raw LaTeX expression</label>
                  <input
                    className="es-input tc-mono"
                    value={fbLatex}
                    onChange={(e) => setFbLatex(e.target.value)}
                    placeholder="\\int_{a}^{b} f(x)\\,dx"
                  />
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  padding: "10px 14px",
                  borderRadius: 9,
                  background: "var(--ct-surface)",
                  border: "1px solid var(--ct-line)",
                }}
              >
                <div style={{ fontSize: 16 }}>
                  <MathText text={`$${builtLatex()}$`} />
                </div>
                <button
                  type="button"
                  className="es-btn es-btn--primary"
                  onClick={() => {
                    insertIntoActiveField(`$${builtLatex()}$`);
                    setBuilderOpen(false);
                  }}
                >
                  Insert into {activeField === "question" ? "Question" : activeField.replace("option", "Option ")}
                </button>
              </div>
            </div>
          )}

          {/* Expandable Math & Chemistry Symbols Tray */}
          {mathTrayOpen && (
            <div className="eq-math-tray">
              <span className="eq-math-label">Operators</span>
              {MATH_OPERATORS.map((sym) => (
                <button key={sym} type="button" className="eq-mbtn" onClick={() => insertIntoActiveField(sym)}>
                  {sym}
                </button>
              ))}
              <span className="eq-math-label">Greek</span>
              {GREEK_SYMBOLS.map((sym) => (
                <button key={sym} type="button" className="eq-mbtn" onClick={() => insertIntoActiveField(sym)}>
                  {sym}
                </button>
              ))}
              <span className="eq-math-label">Geometry &amp; Symbols</span>
              {EXTRA_SYMBOLS.map((sym) => (
                <button key={sym} type="button" className="eq-mbtn" onClick={() => insertIntoActiveField(sym)}>
                  {sym}
                </button>
              ))}
              <span className="eq-math-label">Chemistry &amp; Reactions</span>
              {CHEM_PRESETS.map((p) => (
                <button key={p.label} type="button" className="eq-mbtn" onClick={() => insertIntoActiveField(p.latex)}>
                  {p.label}
                </button>
              ))}
            </div>
          )}

          {errMsg && (
            <div
              role="alert"
              style={{
                padding: "10px 12px",
                borderRadius: 9,
                border: "1px solid var(--ct-primary)",
                background: "var(--ct-surface-2)",
                fontSize: 13,
                fontWeight: 600,
                color: "var(--ct-ink)",
              }}
            >
              {errMsg}
            </div>
          )}

          {/* Question Stem */}
          <div className="es-field">
            <label className="es-label" htmlFor="composerQuestionField">Question</label>
            <textarea
              id="composerQuestionField"
              ref={(el) => {
                fieldRefs.current.question = el;
              }}
              rows={3}
              className="eq-textarea"
              placeholder="Type your question here, click Formula Builder above, or wrap math in $...$"
              value={question}
              onFocus={() => setActiveField("question")}
              onChange={(e) => setQuestion(e.target.value)}
            />
          </div>

          {/* Question Image Upload (compressed client-side for instant offline & online sync) */}
          <div className="es-grid-2">
            <div className="es-field">
              <label className="es-label">Question Image (optional diagram)</label>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <input
                  type="file"
                  accept="image/*"
                  className="es-input"
                  style={{ paddingTop: 7, flex: 1, minWidth: 180 }}
                  onChange={(e) => void handleImagePick(e.target.files?.[0])}
                />
                {imageData && (
                  <button
                    type="button"
                    className="es-btn es-btn--secondary"
                    onClick={() => {
                      setImageData("");
                      setRemoveImage(true);
                    }}
                  >
                    Remove Image
                  </button>
                )}
              </div>
            </div>

            {groups.length > 0 && !lockedGroupId && (
              <div className="es-field">
                <label className="es-label" htmlFor="composerGroupSelect">Reading Passage Group (optional)</label>
                <select
                  id="composerGroupSelect"
                  className="es-input"
                  value={groupId}
                  onChange={(e) => setGroupId(e.target.value)}
                >
                  <option value="">None (Standalone question)</option>
                  {groups.map((g) => (
                    <option key={g.local_id} value={String(g.local_id)}>
                      {g.group_name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* 2x2 Visual 1-Click Option Cards (Exact Offline Alignment & Contrast) */}
          <div className="es-field">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span className="es-label">Answer Options</span>
              <span className="es-hint">Click &quot;Mark correct&quot; on the right answer</span>
            </div>
            <div className="eq-opts-2x2">
              {optConfigs.map((opt) => {
                const isCorrect = answerIdx === opt.val;
                return (
                  <div key={opt.val} className={`eq-opt-card${isCorrect ? " is-correct" : ""}`}>
                    <div className="eq-opt-card__head">
                      <span className="eq-opt-keycap">{opt.label}</span>
                      <button
                        type="button"
                        className="eq-mark-btn"
                        onClick={() => setAnswerIdx(opt.val)}
                      >
                        <CtIco name="i-check" className="ct-ico--xs" />
                        <span>{isCorrect ? "Correct answer" : "Mark correct"}</span>
                      </button>
                    </div>
                    <textarea
                      ref={(el) => {
                        fieldRefs.current[opt.key] = el;
                      }}
                      rows={2}
                      className="eq-textarea"
                      placeholder={`Type option ${opt.label}...`}
                      value={opt.value}
                      onFocus={() => setActiveField(opt.key)}
                      onChange={(e) => opt.set(e.target.value)}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live Student Preview Card */}
          <div className="eq-preview-card">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span className="es-label">Live Student Preview</span>
              <span className="es-hint">Auto-rendered math &amp; chemistry</span>
            </div>
            <div className="eq-preview-stage">
              <div style={{ fontWeight: 620, fontSize: 14.5, lineHeight: 1.55 }}>
                {question.trim() ? <MathText text={question} /> : <span style={{ color: "var(--ct-ink-3)" }}>Question text will appear here...</span>}
              </div>
              {imageData && <img src={imageData} alt="Question preview" className="eq-qcard__img" />}
              <div className="eq-qcard__opts">
                {optConfigs.map((opt) => (
                  <div key={opt.val} className={`eq-qopt${answerIdx === opt.val ? " is-correct" : ""}`}>
                    <span className="eq-qopt__letter">{opt.label}.</span>
                    <span>
                      {opt.value.trim() ? <MathText text={opt.value} /> : `Option ${opt.label}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Synced Correct Answer Select + Mandatory + Optional Explanation */}
          <div className="es-grid-2">
            <div className="es-field">
              <label className="es-label" htmlFor="composerCorrectSelect">Correct Answer (synced with option cards above)</label>
              <select
                id="composerCorrectSelect"
                className="es-input"
                value={answerIdx}
                onChange={(e) => setAnswerIdx(e.target.value as "1" | "2" | "3" | "4" | "")}
              >
                <option value="">Select correct option...</option>
                <option value="1">Option A</option>
                <option value="2">Option B</option>
                <option value="3">Option C</option>
                <option value="4">Option D</option>
              </select>
            </div>
            <div className="es-field">
              <label className="es-label" htmlFor="composerDifficultySelect">Difficulty (Teacher Only)</label>
              <select
                id="composerDifficultySelect"
                className="es-input"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as "easy" | "medium" | "hard")}
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
            <div className="es-field">
              <label className="es-label">Randomization Priority</label>
              <label className="es-check-row">
                <input type="checkbox" checked={mandatory} onChange={(e) => setMandatory(e.target.checked)} />
                <span>Mandatory question (always included)</span>
              </label>
            </div>
          </div>

          <div className="es-field">
            <label className="es-label" htmlFor="composerExplanationField">Explanation (optional, shown during script review)</label>
            <textarea
              id="composerExplanationField"
              ref={(el) => {
                fieldRefs.current.explanation = el;
              }}
              rows={2}
              className="eq-textarea"
              placeholder="Explain why the correct answer is right..."
              value={explanation}
              onFocus={() => setActiveField("explanation")}
              onChange={(e) => setExplanation(e.target.value)}
            />
          </div>
        </div>

        <div className="es-modal__foot" style={{ justifyContent: "space-between" }}>
          <span className="es-hint">Tip: press Ctrl+Enter to save &amp; add next</span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="es-btn es-btn--secondary" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            {!isEditing && (
              <button
                type="button"
                className="es-btn es-btn--secondary"
                disabled={saving}
                onClick={() => void submitForm(true)}
              >
                {saving ? "Saving..." : "Save & Add Next"}
              </button>
            )}
            <button
              type="button"
              className="es-btn es-btn--primary"
              disabled={saving}
              onClick={() => void submitForm(false)}
            >
              {saving ? "Saving..." : isEditing ? "Update Question" : "Save Question"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
