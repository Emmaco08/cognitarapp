"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { MathText } from "./MathText";

export interface JambSubjectBreakdown {
  subject_id: number;
  code: string;
  name: string;
  total_questions: number;
  answered_count: number;
  correct_count: number;
  jamb_score: number;
  percentage: number;
}

export interface JambReviewItem {
  index: number;
  subject_number: number;
  question_id: string;
  subject_id: number;
  subject_name: string;
  section_label?: string;
  passage?: { id: string; title: string; body: string } | null;
  body: string;
  options: Array<{ key: string; text: string }>;
  image_url?: string;
  user_answer: string;
  correct_answer: string;
  is_correct: boolean;
  explanation?: string;
}

export interface JambResultData {
  exam_body?: string;
  mode?: string;
  jamb_aggregate: number;
  jamb_max_score: number;
  raw_correct: number;
  raw_total: number;
  raw_answered: number;
  percentage: number;
  remark: string;
  subjects: JambSubjectBreakdown[];
  review?: JambReviewItem[];
}

export function JambResultSlip({
  examName,
  studentName,
  studentUsername,
  studentClass,
  schoolName,
  result,
  resultsReleased = true,
  backHref = "/student",
}: {
  examName: string;
  studentName: string;
  studentUsername?: string;
  studentClass?: string;
  schoolName?: string;
  result: JambResultData | null;
  resultsReleased?: boolean;
  backHref?: string;
}) {
  const [showReview, setShowReview] = useState(false);
  const [reviewSubj, setReviewSubj] = useState<string>("ALL");
  const [reviewFilter, setReviewFilter] = useState<"all" | "wrong" | "correct">("all");

  const reviewItems = useMemo(() => {
    const raw = Array.isArray(result?.review) ? result!.review! : [];
    return raw.filter((item) => {
      if (reviewSubj !== "ALL" && String(item.subject_id) !== reviewSubj) return false;
      if (reviewFilter === "wrong" && item.is_correct) return false;
      if (reviewFilter === "correct" && !item.is_correct) return false;
      return true;
    });
  }, [result, reviewSubj, reviewFilter]);

  return (
    <div className="jb-slip-page">
      <style>{`
        .jb-slip-page {
          min-height: 100vh;
          background: #eef3f0;
          color: #111827;
          font-family: "Segoe UI", system-ui, -apple-system, Roboto, Helvetica, Arial, sans-serif;
          padding: 24px 16px 48px;
        }
        .jb-slip-wrap {
          max-width: 920px;
          margin: 0 auto;
        }
        .jb-slip-card {
          background: #ffffff;
          border: 1.5px solid #cbd9d0;
          border-radius: 12px;
          overflow: hidden;
          box-shadow: 0 10px 30px rgba(7, 79, 42, 0.08);
        }
        .jb-slip-head {
          background: linear-gradient(180deg, #0b6b3a 0%, #074f2a 100%);
          color: #ffffff;
          border-bottom: 4px solid #d4a017;
          padding: 18px 22px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
          flex-wrap: wrap;
        }
        .jb-slip-brand {
          display: flex;
          align-items: center;
          gap: 14px;
        }
        .jb-slip-logo {
          width: 58px;
          height: 58px;
          border-radius: 50%;
          background: #ffffff;
          border: 2px solid #d4a017;
          padding: 4px;
          object-fit: contain;
          flex-shrink: 0;
        }
        .jb-slip-org {
          font-size: 14px;
          font-weight: 800;
          letter-spacing: 0.04em;
          text-transform: uppercase;
        }
        .jb-slip-title {
          font-size: 18px;
          font-weight: 800;
          margin-top: 2px;
        }
        .jb-slip-sub {
          font-size: 12px;
          color: #d1fae5;
          margin-top: 2px;
        }
        .jb-slip-body {
          padding: 22px;
        }
        .jb-slip-cand {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
          gap: 12px;
          padding: 14px 16px;
          border: 1px solid #d5dfd9;
          border-radius: 10px;
          background: #f8fbf9;
          margin-bottom: 18px;
        }
        .jb-slip-field span {
          display: block;
          font-size: 11px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: #4b5563;
        }
        .jb-slip-field strong {
          display: block;
          font-size: 14.5px;
          font-weight: 700;
          color: #0f172a;
          margin-top: 2px;
        }
        .jb-slip-hero {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 18px;
          flex-wrap: wrap;
          padding: 18px 20px;
          border-radius: 10px;
          background: #e9f5ee;
          border: 1.5px solid #9bd1b2;
          margin-bottom: 20px;
        }
        .jb-slip-score {
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
          font-size: 40px;
          font-weight: 900;
          color: #074f2a;
          line-height: 1;
        }
        .jb-slip-score small {
          font-size: 18px;
          font-weight: 700;
          color: #166534;
        }
        .jb-slip-remark {
          font-size: 15px;
          font-weight: 800;
          color: #074f2a;
        }
        .jb-slip-meta {
          font-size: 13px;
          color: #374151;
          margin-top: 4px;
        }
        .jb-slip-table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 20px;
          font-size: 14px;
        }
        .jb-slip-table th {
          background: #0b6b3a;
          color: #ffffff;
          text-align: left;
          padding: 10px 12px;
          font-size: 12px;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }
        .jb-slip-table td {
          padding: 10px 12px;
          border-bottom: 1px solid #e5ece8;
        }
        .jb-slip-table tr:nth-child(even) td {
          background: #f9fbfa;
        }
        .jb-slip-table tfoot td {
          background: #e9f5ee !important;
          font-weight: 800;
          color: #074f2a;
          border-top: 2px solid #0b6b3a;
        }
        .jb-slip-actions {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }
        .jb-slip-btn {
          height: 40px;
          padding: 0 16px;
          border-radius: 8px;
          font-size: 13.5px;
          font-weight: 700;
          border: 1.5px solid #cbd5e1;
          background: #ffffff;
          color: #111827;
          text-decoration: none;
          display: inline-flex;
          align-items: center;
          gap: 7px;
          cursor: pointer;
        }
        .jb-slip-btn--primary {
          background: #0b6b3a;
          border-color: #074f2a;
          color: #ffffff;
        }
        .jb-slip-btn--primary:hover { background: #074f2a; }
        .jb-slip-btn:hover { filter: brightness(0.97); }
        .jb-review-box {
          margin-top: 22px;
          border-top: 2px solid #e5ece8;
          padding-top: 18px;
        }
        .jb-review-controls {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
          margin-bottom: 14px;
        }
        .jb-chip-row {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
        }
        .jb-chip {
          border: 1px solid #cbd5e1;
          background: #ffffff;
          color: #374151;
          padding: 5px 11px;
          border-radius: 99px;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
        }
        .jb-chip.is-active {
          background: #0b6b3a;
          border-color: #074f2a;
          color: #ffffff;
        }
        .jb-rev-item {
          border: 1px solid #d5dfd9;
          border-radius: 10px;
          padding: 14px 16px;
          margin-bottom: 12px;
          background: #ffffff;
        }
        .jb-rev-item.is-ok { border-left: 4px solid #15803d; }
        .jb-rev-item.is-bad { border-left: 4px solid #b91c1c; }
        .jb-rev-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          margin-bottom: 8px;
          font-size: 12.5px;
          font-weight: 700;
          color: #374151;
        }
        .jb-rev-badge {
          padding: 2px 9px;
          border-radius: 99px;
          font-size: 11.5px;
          font-weight: 800;
        }
        .jb-rev-badge--ok { background: #dcfce7; color: #166534; }
        .jb-rev-badge--bad { background: #fee2e2; color: #991b1b; }
        .jb-rev-opts {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
          gap: 6px;
          margin-top: 10px;
          font-size: 13.5px;
        }
        .jb-rev-opt {
          padding: 7px 10px;
          border-radius: 6px;
          border: 1px solid #e2e8f0;
          background: #f8fafc;
        }
        .jb-rev-opt.is-right {
          background: #dcfce7;
          border-color: #16a34a;
          font-weight: 700;
        }
        .jb-rev-opt.is-picked-wrong {
          background: #fee2e2;
          border-color: #dc2626;
        }
        .jb-rev-exp {
          margin-top: 10px;
          padding: 10px 12px;
          border-radius: 8px;
          background: #f0fdf4;
          border: 1px solid #bbf7d0;
          font-size: 13px;
          color: #14532d;
          line-height: 1.55;
        }
        @media print {
          .jb-slip-page { background: #ffffff; padding: 0; }
          .jb-slip-actions, .jb-review-controls { display: none !important; }
          .jb-slip-card { box-shadow: none; border: 1px solid #999; }
        }
      `}</style>

      <div className="jb-slip-wrap">
        <div className="jb-slip-card">
          <div className="jb-slip-head">
            <div className="jb-slip-brand">
              <img
                src="/img/exam-bodies/jamb-logo.png"
                alt="JAMB Official Crest"
                className="jb-slip-logo"
              />
              <div>
                <div className="jb-slip-org">Joint Admissions and Matriculation Board</div>
                <div className="jb-slip-title">UTME CBT Notification of Result</div>
                <div className="jb-slip-sub">
                  {examName}
                  {schoolName ? ` | ${schoolName}` : ""}
                </div>
              </div>
            </div>
            <div style={{ fontSize: 12, fontWeight: 700, background: "rgba(255,255,255,0.14)", padding: "6px 12px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.28)" }}>
              OFFICIAL CBT SLIP
            </div>
          </div>

          <div className="jb-slip-body">
            <div className="jb-slip-cand">
              <div className="jb-slip-field">
                <span>Candidate Name</span>
                <strong>{studentName}</strong>
              </div>
              {studentUsername && (
                <div className="jb-slip-field">
                  <span>Registration / ID</span>
                  <strong style={{ fontFamily: "ui-monospace, monospace" }}>{studentUsername}</strong>
                </div>
              )}
              {studentClass && (
                <div className="jb-slip-field">
                  <span>Class</span>
                  <strong>{studentClass}</strong>
                </div>
              )}
              <div className="jb-slip-field">
                <span>Examination Mode</span>
                <strong style={{ textTransform: "uppercase" }}>
                  {(result?.mode || "UTME CBT").replace("_", " ")}
                </strong>
              </div>
            </div>

            {!resultsReleased || !result ? (
              <div
                style={{
                  textAlign: "center",
                  padding: "32px 18px",
                  border: "1.5px dashed #cbd5e1",
                  borderRadius: 10,
                  background: "#f8faf9",
                  marginBottom: 20,
                }}
              >
                <h2 style={{ margin: "0 0 8px", fontSize: 20, color: "#074f2a" }}>
                  Examination Submitted Successfully
                </h2>
                <p style={{ margin: 0, color: "#4b5563", fontSize: 14 }}>
                  Your JAMB CBT answers have been recorded securely. Your teacher or administrator will release your result slip shortly.
                </p>
              </div>
            ) : (
              <>
                <div className="jb-slip-hero">
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.05em", color: "#166534" }}>
                      Aggregate Score
                    </div>
                    <div className="jb-slip-score">
                      {result.jamb_aggregate}
                      <small> / {result.jamb_max_score}</small>
                    </div>
                  </div>
                  <div style={{ flex: 1, minWidth: 220 }}>
                    <div className="jb-slip-remark">{result.remark}</div>
                    <div className="jb-slip-meta">
                      Raw Accuracy: <strong>{result.raw_correct} / {result.raw_total}</strong> ({result.percentage}%) | Answered: <strong>{result.raw_answered}</strong>
                    </div>
                  </div>
                </div>

                <div style={{ overflowX: "auto" }}>
                  <table className="jb-slip-table">
                    <thead>
                      <tr>
                        <th>Subject</th>
                        <th>Attempted</th>
                        <th>Correct</th>
                        <th>Accuracy</th>
                        <th style={{ textAlign: "right" }}>UTME Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(result.subjects || []).map((s) => (
                        <tr key={s.subject_id}>
                          <td style={{ fontWeight: 700 }}>{s.name}</td>
                          <td>{s.answered_count} / {s.total_questions}</td>
                          <td>{s.correct_count} / {s.total_questions}</td>
                          <td>{s.percentage}%</td>
                          <td style={{ textAlign: "right", fontFamily: "ui-monospace, monospace", fontWeight: 800, color: "#074f2a" }}>
                            {s.jamb_score} / 100
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td>AGGREGATE TOTAL</td>
                        <td>{result.raw_answered} / {result.raw_total}</td>
                        <td>{result.raw_correct} / {result.raw_total}</td>
                        <td>{result.percentage}%</td>
                        <td style={{ textAlign: "right", fontFamily: "ui-monospace, monospace" }}>
                          {result.jamb_aggregate} / {result.jamb_max_score}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </>
            )}

            <div className="jb-slip-actions">
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <Link href={backHref} className="jb-slip-btn jb-slip-btn--primary">
                  Back to Student Dashboard
                </Link>
                {resultsReleased && result && (
                  <button type="button" className="jb-slip-btn" onClick={() => window.print()}>
                    Print Result Slip
                  </button>
                )}
              </div>
              {resultsReleased && result && Array.isArray(result.review) && result.review.length > 0 && (
                <button
                  type="button"
                  className="jb-slip-btn"
                  onClick={() => setShowReview((v) => !v)}
                >
                  {showReview ? "Hide Answer Explanations" : `Review Answers & Explanations (${result.review.length})`}
                </button>
              )}
            </div>

            {showReview && result && Array.isArray(result.review) && result.review.length > 0 && (
              <div className="jb-review-box">
                <div className="jb-review-controls">
                  <div className="jb-chip-row">
                    <button
                      type="button"
                      className={`jb-chip${reviewSubj === "ALL" ? " is-active" : ""}`}
                      onClick={() => setReviewSubj("ALL")}
                    >
                      All Subjects
                    </button>
                    {result.subjects.map((s) => (
                      <button
                        key={s.subject_id}
                        type="button"
                        className={`jb-chip${reviewSubj === String(s.subject_id) ? " is-active" : ""}`}
                        onClick={() => setReviewSubj(String(s.subject_id))}
                      >
                        {s.name}
                      </button>
                    ))}
                  </div>
                  <div className="jb-chip-row">
                    {(["all", "wrong", "correct"] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        className={`jb-chip${reviewFilter === f ? " is-active" : ""}`}
                        onClick={() => setReviewFilter(f)}
                      >
                        {f === "all" ? "All" : f === "wrong" ? "Missed" : "Correct"}
                      </button>
                    ))}
                  </div>
                </div>

                {reviewItems.map((item) => (
                  <div
                    key={item.question_id}
                    className={`jb-rev-item ${item.is_correct ? "is-ok" : "is-bad"}`}
                  >
                    <div className="jb-rev-head">
                      <span>
                        {item.subject_name} | Q{item.subject_number}
                        {item.section_label ? ` (${item.section_label})` : ""}
                      </span>
                      <span className={`jb-rev-badge ${item.is_correct ? "jb-rev-badge--ok" : "jb-rev-badge--bad"}`}>
                        {item.is_correct
                          ? `Correct (${item.correct_answer})`
                          : item.user_answer
                            ? `Picked ${item.user_answer}, Answer: ${item.correct_answer}`
                            : `Unanswered, Answer: ${item.correct_answer}`}
                      </span>
                    </div>
                    <div style={{ fontSize: 14.5, lineHeight: 1.6, color: "#0f172a" }}>
                      <MathText text={item.body} />
                    </div>
                    {item.image_url && (
                      <div style={{ marginTop: 8 }}>
                        <img
                          src={item.image_url}
                          alt="Question diagram"
                          style={{ maxWidth: "100%", maxHeight: 220, borderRadius: 6, border: "1px solid #d5dfd9", padding: 4 }}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = "none";
                          }}
                        />
                      </div>
                    )}
                    <div className="jb-rev-opts">
                      {item.options.map((opt) => {
                        const isRight = opt.key === item.correct_answer;
                        const isWrongPick = opt.key === item.user_answer && !item.is_correct;
                        return (
                          <div
                            key={opt.key}
                            className={`jb-rev-opt${isRight ? " is-right" : isWrongPick ? " is-picked-wrong" : ""}`}
                          >
                            <strong>{opt.key}.</strong> <MathText text={opt.text} />
                          </div>
                        );
                      })}
                    </div>
                    {item.explanation && (
                      <div className="jb-rev-exp">
                        <strong>Explanation: </strong>
                        <MathText text={item.explanation} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
