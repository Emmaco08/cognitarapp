"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MathText } from "./MathText";
import { JambResultData, JambResultSlip } from "./JambResultSlip";
import { getInitials } from "./CtIco";

export interface StudentStdQuestion {
  index: number;
  subject_number: number;
  question_id: string;
  subject_id: number;
  subject_code: string;
  subject_name: string;
  section_label: string;
  section_instruction: string;
  passage: { id: string; title: string; body: string } | null;
  body: string;
  options: Array<{ key: string; text: string }>;
  image_url?: string;
}

export interface StudentStdPaper {
  exam_body: string;
  mode: string;
  duration_minutes: number;
  score_scale: number;
  per_subject_scale: number;
  allow_calculator: boolean;
  subjects: Array<{
    subject_id: number;
    code: string;
    name: string;
    question_count: number;
    target_count: number;
  }>;
  total_questions: number;
  questions: StudentStdQuestion[];
}

export interface JambAttemptMeta {
  id: string;
  exam_local_id: number;
  exam_name: string;
  exam_class: string;
  duration_minutes: number;
  calculator_type: string;
  max_warnings: number;
  anti_cheating_profile: string;
  warnings_count: number;
  remaining_seconds: number;
  authoritative_deadline: string;
  is_paused: boolean;
  answers: Record<string, string>;
}

function formatJambTimer(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function BasicJambCalculator({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [display, setDisplay] = useState("0");
  const [stored, setStored] = useState<number | null>(null);
  const [op, setOp] = useState<string | null>(null);
  const [waitingNext, setWaitingNext] = useState(false);

  const calc = (a: number, b: number, operator: string): number => {
    if (operator === "+") return a + b;
    if (operator === "-") return a - b;
    if (operator === "*") return a * b;
    if (operator === "/") return b === 0 ? NaN : a / b;
    return b;
  };

  const formatNum = (v: number): string => {
    if (!Number.isFinite(v)) return "Error";
    return String(Math.round(v * 1e10) / 1e10).slice(0, 14);
  };

  const inputDigit = (d: string) => {
    if (display === "Error") {
      setDisplay(d === "." ? "0." : d);
      setWaitingNext(false);
      return;
    }
    if (waitingNext) {
      setDisplay(d === "." ? "0." : d);
      setWaitingNext(false);
      return;
    }
    if (d === "." && display.includes(".")) return;
    setDisplay(display === "0" && d !== "." ? d : (display + d).slice(0, 14));
  };

  const chooseOp = (nextOp: string) => {
    const val = parseFloat(display);
    if (Number.isNaN(val)) return;
    if (stored === null) {
      setStored(val);
    } else if (op && !waitingNext) {
      const res = calc(stored, val, op);
      setStored(Number.isFinite(res) ? res : null);
      setDisplay(formatNum(res));
    }
    setOp(nextOp);
    setWaitingNext(true);
  };

  const evaluate = () => {
    if (op === null || stored === null) return;
    const val = parseFloat(display);
    const res = calc(stored, val, op);
    setDisplay(formatNum(res));
    setStored(null);
    setOp(null);
    setWaitingNext(true);
  };

  const clearAll = () => {
    setDisplay("0");
    setStored(null);
    setOp(null);
    setWaitingNext(false);
  };

  const backspace = () => {
    if (waitingNext || display === "Error") {
      setDisplay("0");
      setWaitingNext(false);
      return;
    }
    setDisplay(display.length <= 1 ? "0" : display.slice(0, -1));
  };

  const toggleSign = () => {
    const val = parseFloat(display);
    if (!Number.isNaN(val) && val !== 0) setDisplay(formatNum(-val));
  };

  const percent = () => {
    const val = parseFloat(display);
    if (!Number.isNaN(val)) setDisplay(formatNum(val / 100));
  };

  if (!open) return null;

  return (
    <div className="jb-calc is-open" role="dialog" aria-label="JAMB Basic Calculator">
      <div className="jb-calc__head">
        <span>JAMB Basic Calculator</span>
        <button
          type="button"
          onClick={onClose}
          style={{ background: "transparent", border: "none", color: "#fff", fontWeight: 800, fontSize: 16 }}
          aria-label="Close calculator"
        >
          x
        </button>
      </div>
      <div className="jb-calc__screen">
        <div className="jb-calc__expr">{stored !== null && op ? `${formatNum(stored)} ${op}` : "\u00A0"}</div>
        <div className="jb-calc__val">{display}</div>
      </div>
      <div className="jb-calc__grid">
        <button type="button" className="jb-ck jb-ck--fn" onClick={clearAll}>C</button>
        <button type="button" className="jb-ck jb-ck--fn" onClick={backspace}>DEL</button>
        <button type="button" className="jb-ck jb-ck--fn" onClick={percent}>%</button>
        <button type="button" className="jb-ck jb-ck--op" onClick={() => chooseOp("/")}>/</button>

        <button type="button" className="jb-ck" onClick={() => inputDigit("7")}>7</button>
        <button type="button" className="jb-ck" onClick={() => inputDigit("8")}>8</button>
        <button type="button" className="jb-ck" onClick={() => inputDigit("9")}>9</button>
        <button type="button" className="jb-ck jb-ck--op" onClick={() => chooseOp("*")}>x</button>

        <button type="button" className="jb-ck" onClick={() => inputDigit("4")}>4</button>
        <button type="button" className="jb-ck" onClick={() => inputDigit("5")}>5</button>
        <button type="button" className="jb-ck" onClick={() => inputDigit("6")}>6</button>
        <button type="button" className="jb-ck jb-ck--op" onClick={() => chooseOp("-")}>-</button>

        <button type="button" className="jb-ck" onClick={() => inputDigit("1")}>1</button>
        <button type="button" className="jb-ck" onClick={() => inputDigit("2")}>2</button>
        <button type="button" className="jb-ck" onClick={() => inputDigit("3")}>3</button>
        <button type="button" className="jb-ck jb-ck--op" onClick={() => chooseOp("+")}>+</button>

        <button type="button" className="jb-ck jb-ck--fn" onClick={toggleSign}>+/-</button>
        <button type="button" className="jb-ck" onClick={() => inputDigit("0")}>0</button>
        <button type="button" className="jb-ck" onClick={() => inputDigit(".")}>.</button>
        <button type="button" className="jb-ck jb-ck--eq" onClick={evaluate}>=</button>
      </div>
    </div>
  );
}

export function JambExamRoom({
  student,
  attempt,
  paper,
  initialSubmittedResult,
  initialResultsReleased = true,
}: {
  student: { full_name: string; username: string; student_class: string };
  attempt: JambAttemptMeta | null;
  paper: StudentStdPaper | null;
  initialSubmittedResult?: JambResultData | null;
  initialResultsReleased?: boolean;
}) {
  const subjects = useMemo(() => paper?.subjects || [], [paper]);
  const questions = useMemo(() => paper?.questions || [], [paper]);

  const [activeSubjectId, setActiveSubjectId] = useState<number>(() => subjects[0]?.subject_id || 0);
  const [currentIdxBySubject, setCurrentIdxBySubject] = useState<Record<number, number>>({});
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    const base: Record<string, string> = { ...(attempt?.answers || {}) };
    if (attempt?.id && typeof window !== "undefined") {
      try {
        const cached = localStorage.getItem(`ct_jamb_ans_${attempt.id}`);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed && typeof parsed === "object") Object.assign(base, parsed);
        }
      } catch {
        // ignore
      }
    }
    return base;
  });
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [passageCollapsed, setPassageCollapsed] = useState(false);

  const [remainingSec, setRemainingSec] = useState<number>(Number(attempt?.remaining_seconds || 0));
  const [isPaused, setIsPaused] = useState<boolean>(Boolean(attempt?.is_paused));
  const [warningsCount, setWarningsCount] = useState<number>(Number(attempt?.warnings_count || 0));
  const [saveState, setSaveState] = useState<"saved" | "saving" | "offline">("saved");
  const [calcOpen, setCalcOpen] = useState(false);
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const [submittedState, setSubmittedState] = useState<{
    released: boolean;
    jambResult: JambResultData | null;
  } | null>(() =>
    initialSubmittedResult !== undefined
      ? { released: initialResultsReleased, jambResult: initialSubmittedResult }
      : null
  );

  const dirtyRef = useRef(false);
  const answerVersionRef = useRef(0);
  const deadlineAtMsRef = useRef<number>(Date.now() + Math.max(0, Number(attempt?.remaining_seconds || 0)) * 1000);
  const answersRef = useRef<Record<string, string>>(answers);
  const warningsRef = useRef(warningsCount);
  const submittedRef = useRef(Boolean(submittedState));
  const lastWarnAtRef = useRef(0);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);
  useEffect(() => {
    warningsRef.current = warningsCount;
  }, [warningsCount]);
  useEffect(() => {
    if (subjects.length && !subjects.some((s) => s.subject_id === activeSubjectId)) {
      setActiveSubjectId(subjects[0].subject_id);
    }
  }, [subjects, activeSubjectId]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((c) => (c === msg ? "" : c)), 3200);
  }, []);

  const questionsBySubject = useMemo(() => {
    const map = new Map<number, StudentStdQuestion[]>();
    for (const s of subjects) map.set(s.subject_id, []);
    for (const q of questions) {
      if (!map.has(q.subject_id)) map.set(q.subject_id, []);
      map.get(q.subject_id)!.push(q);
    }
    return map;
  }, [subjects, questions]);

  const activeQuestions = useMemo(
    () => questionsBySubject.get(activeSubjectId) || [],
    [questionsBySubject, activeSubjectId]
  );
  const curSubjPos = Math.min(
    Math.max(0, currentIdxBySubject[activeSubjectId] || 0),
    Math.max(0, activeQuestions.length - 1)
  );
  const currentQ = activeQuestions[curSubjPos] || null;

  const setSubjPos = useCallback(
    (nextPos: number) => {
      const clamped = Math.max(0, Math.min(activeQuestions.length - 1, nextPos));
      setCurrentIdxBySubject((prev) => ({ ...prev, [activeSubjectId]: clamped }));
      setPassageCollapsed(false);
    },
    [activeSubjectId, activeQuestions.length]
  );

  const syncWithServer = useCallback(
    async (opts?: { force?: boolean; warningEvent?: { type: string; message: string } }) => {
      if (!attempt || submittedRef.current) return;
      if (!opts?.force && !dirtyRef.current && !opts?.warningEvent) return;
      const syncVersion = answerVersionRef.current;
      setSaveState("saving");
      try {
        const res = await fetch(`/api/v1/portal/student/attempts/${attempt.id}/sync`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            answers: answersRef.current,
            warnings_count: warningsRef.current,
            warning_event: opts?.warningEvent || undefined,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          setSaveState("offline");
          return;
        }
        if (answerVersionRef.current === syncVersion) {
          dirtyRef.current = false;
        }
        setSaveState("saved");
        if (data.submitted && data.result) {
          submittedRef.current = true;
          try {
            localStorage.removeItem(`ct_jamb_ans_${attempt.id}`);
          } catch {
            // ignore
          }
          setSubmittedState({
            released: Boolean(data.result.results_released),
            jambResult: (data.result.jamb_result as JambResultData) || null,
          });
          return;
        }
        if (typeof data.is_paused === "boolean") setIsPaused(data.is_paused);
        if (typeof data.remaining_seconds === "number") {
          const nextRem = Math.max(0, data.remaining_seconds);
          deadlineAtMsRef.current = Date.now() + nextRem * 1000;
          setRemainingSec(nextRem);
        }
        if (typeof data.warnings_count === "number") setWarningsCount(data.warnings_count);
      } catch {
        setSaveState("offline");
      }
    },
    [attempt]
  );

  const submitExam = useCallback(
    async (autoSubmitted = false) => {
      if (!attempt || submittedRef.current) return;
      submittedRef.current = true;
      setSubmitModalOpen(false);
      setSubmitting(true);
      try {
        const res = await fetch(`/api/v1/portal/student/attempts/${attempt.id}/submit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            answers: answersRef.current,
            warnings_count: warningsRef.current,
            auto_submitted: autoSubmitted,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (data.ok && data.result) {
          try {
            localStorage.removeItem(`ct_jamb_ans_${attempt.id}`);
          } catch {
            // ignore
          }
          setSubmitting(false);
          setSubmittedState({
            released: Boolean(data.result.results_released),
            jambResult: (data.result.jamb_result as JambResultData) || null,
          });
        } else {
          submittedRef.current = false;
          setSubmitting(false);
          showToast(data.message || "Could not submit examination. Please try again.");
        }
      } catch {
        submittedRef.current = false;
        setSubmitting(false);
        showToast("Connection error while submitting. Please tap Submit again.");
      }
    },
    [attempt, showToast]
  );

  const selectAnswer = useCallback(
    (qid: string, key: string) => {
      if (isPaused || submittedRef.current) return;
      const cleanKey = key.toUpperCase().slice(0, 1);
      answerVersionRef.current += 1;
      setAnswers((prev) => {
        const next = { ...prev, [qid]: cleanKey };
        answersRef.current = next;
        dirtyRef.current = true;
        if (attempt?.id) {
          try {
            localStorage.setItem(`ct_jamb_ans_${attempt.id}`, JSON.stringify(next));
          } catch {
            // ignore
          }
        }
        return next;
      });
    },
    [attempt?.id, isPaused]
  );

  const toggleFlag = useCallback((qid: string) => {
    setFlagged((prev) => ({ ...prev, [qid]: !prev[qid] }));
  }, []);

  // Authoritative wall-clock countdown (immune to mobile/background setInterval throttling)
  useEffect(() => {
    if (!attempt || isPaused || submittedState || submitting) return;
    if (deadlineAtMsRef.current <= 0) {
      deadlineAtMsRef.current = Date.now() + Math.max(0, remainingSec) * 1000;
    }
    const tick = () => {
      const next = Math.max(0, Math.ceil((deadlineAtMsRef.current - Date.now()) / 1000));
      setRemainingSec(next);
      if (next <= 0) {
        void submitExam(true);
      }
    };
    const id = setInterval(tick, 1000);
    const onVisResync = () => {
      if (document.visibilityState === "visible") {
        tick();
        void syncWithServer({ force: true });
      }
    };
    document.addEventListener("visibilitychange", onVisResync);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisResync);
    };
  }, [attempt, isPaused, submittedState, submitting, submitExam, syncWithServer]);

  // Periodic low-frequency sync (every 35s or 15s when paused)
  useEffect(() => {
    if (!attempt || submittedState) return;
    const intervalMs = isPaused ? 15_000 : 35_000;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        void syncWithServer({ force: true });
      }
    }, intervalMs);
    return () => clearInterval(id);
  }, [attempt, isPaused, submittedState, syncWithServer]);

  // Flush on pagehide
  useEffect(() => {
    if (!attempt) return;
    const onHide = () => {
      if (dirtyRef.current && !submittedRef.current) {
        const blob = new Blob(
          [JSON.stringify({ answers: answersRef.current, warnings_count: warningsRef.current })],
          { type: "application/json" }
        );
        navigator.sendBeacon?.(`/api/v1/portal/student/attempts/${attempt.id}/sync`, blob);
      }
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [attempt]);

  // Anti-cheat monitoring
  useEffect(() => {
    if (!attempt || submittedState || attempt.anti_cheating_profile === "none") return;
    const recordWarning = (type: string, message: string) => {
      if (submittedRef.current || isPaused) return;
      const now = Date.now();
      if (now - lastWarnAtRef.current < 2500) return;
      lastWarnAtRef.current = now;
      const next = warningsRef.current + 1;
      setWarningsCount(next);
      warningsRef.current = next;
      showToast(`Warning ${next}/${attempt.max_warnings}: ${message}`);
      if (next >= attempt.max_warnings) {
        void submitExam(true);
      } else {
        void syncWithServer({ force: true, warningEvent: { type, message } });
      }
    };
    const onVis = () => {
      if (document.hidden) recordWarning("tab_switch", "Leaving the JAMB exam window is not allowed.");
    };
    const onContext = (e: MouseEvent) => {
      e.preventDefault();
      recordWarning("right_click", "Right-click is disabled during examination.");
    };
    const onCopy = (e: ClipboardEvent) => {
      e.preventDefault();
      recordWarning("copy_paste", "Copying exam content is not allowed.");
    };
    document.addEventListener("visibilitychange", onVis);
    document.addEventListener("contextmenu", onContext);
    document.addEventListener("copy", onCopy);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      document.removeEventListener("contextmenu", onContext);
      document.removeEventListener("copy", onCopy);
    };
  }, [attempt, isPaused, submittedState, showToast, submitExam, syncWithServer]);

  // Official JAMB 8-key keyboard navigation: A, B, C, D, N, P, R, S, Y, Esc
  useEffect(() => {
    if (submittedState || submitting || isPaused) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = ((e.target as HTMLElement)?.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toUpperCase();

      if (submitModalOpen) {
        if (key === "Y") {
          e.preventDefault();
          void submitExam(false);
        } else if (e.key === "Escape") {
          e.preventDefault();
          setSubmitModalOpen(false);
        }
        return;
      }

      if (e.key === "Escape" && calcOpen) {
        e.preventDefault();
        setCalcOpen(false);
        return;
      }
      if (calcOpen) return;

      if (["A", "B", "C", "D"].includes(key) && currentQ) {
        const hasOpt = currentQ.options.some((o) => o.key === key);
        if (hasOpt) {
          e.preventDefault();
          selectAnswer(currentQ.question_id, key);
        }
      } else if (key === "N" || e.key === "ArrowRight") {
        e.preventDefault();
        if (curSubjPos < activeQuestions.length - 1) {
          setSubjPos(curSubjPos + 1);
        } else {
          const sIdx = subjects.findIndex((s) => s.subject_id === activeSubjectId);
          if (sIdx >= 0 && sIdx < subjects.length - 1) {
            setActiveSubjectId(subjects[sIdx + 1].subject_id);
          }
        }
      } else if (key === "P" || e.key === "ArrowLeft") {
        e.preventDefault();
        if (curSubjPos > 0) {
          setSubjPos(curSubjPos - 1);
        } else {
          const sIdx = subjects.findIndex((s) => s.subject_id === activeSubjectId);
          if (sIdx > 0) {
            setActiveSubjectId(subjects[sIdx - 1].subject_id);
          }
        }
      } else if (key === "R" && currentQ) {
        e.preventDefault();
        toggleFlag(currentQ.question_id);
      } else if (key === "S") {
        e.preventDefault();
        setSubmitModalOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    submittedState,
    submitting,
    isPaused,
    submitModalOpen,
    calcOpen,
    currentQ,
    curSubjPos,
    activeQuestions.length,
    subjects,
    activeSubjectId,
    selectAnswer,
    setSubjPos,
    toggleFlag,
    submitExam,
  ]);

  if (submittedState) {
    return (
      <JambResultSlip
        examName={attempt?.exam_name || "JAMB UTME CBT Examination"}
        studentName={student.full_name || student.username}
        studentUsername={student.username}
        studentClass={student.student_class}
        result={submittedState.jambResult}
        resultsReleased={submittedState.released}
      />
    );
  }

  const totalAnsweredAll = questions.filter((q) => Boolean(answers[q.question_id])).length;
  const activeAnswered = activeQuestions.filter((q) => Boolean(answers[q.question_id])).length;
  const activePct = activeQuestions.length ? Math.round((activeAnswered / activeQuestions.length) * 100) : 0;
  const activeSubjObj = subjects.find((s) => s.subject_id === activeSubjectId) || subjects[0];
  const timerState = remainingSec <= 120 ? "is-danger" : remainingSec <= 600 ? "is-warn" : "";
  const initials = getInitials(student.full_name || student.username, "ST");

  return (
    <div className="jb-root">
      <style>{`
        .jb-root {
          --jamb-green: #0b6b3a;
          --jamb-green-dark: #074f2a;
          --jamb-green-soft: #e9f5ee;
          --jamb-gold: #d4a017;
          --jamb-red: #b91c1c;
          --jamb-red-dark: #991b1b;
          --jamb-blue: #1d4ed8;
          --jamb-bg: #f3f6f4;
          --jamb-surface: #ffffff;
          --jamb-border: #d5dfd9;
          --jamb-ink: #111827;
          --jamb-muted: #4b5563;
          --jamb-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          min-height: 100vh;
          background: var(--jamb-bg);
          color: var(--jamb-ink);
          font-family: "Segoe UI", system-ui, -apple-system, Roboto, Helvetica, Arial, sans-serif;
        }
        .jb-root * { box-sizing: border-box; }
        .jb-root button { font-family: inherit; cursor: pointer; }
        .jb-header {
          position: sticky;
          top: 0;
          z-index: 40;
          background: linear-gradient(180deg, var(--jamb-green) 0%, var(--jamb-green-dark) 100%);
          color: #ffffff;
          border-bottom: 3px solid var(--jamb-gold);
          box-shadow: 0 2px 10px rgba(7, 79, 42, 0.22);
        }
        .jb-header__top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
          padding: 10px 18px;
          flex-wrap: wrap;
        }
        .jb-brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
        .jb-brand__logo {
          width: 46px; height: 46px; border-radius: 50%; background: #fff;
          padding: 3px; border: 2px solid var(--jamb-gold); object-fit: contain; flex-shrink: 0;
        }
        .jb-brand__org { font-size: 13px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; line-height: 1.15; }
        .jb-brand__sub { font-size: 11.5px; color: #d1fae5; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 420px; }
        .jb-controls { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
        .jb-cand {
          display: flex; align-items: center; gap: 9px;
          background: rgba(255, 255, 255, 0.12); border: 1px solid rgba(255, 255, 255, 0.24);
          border-radius: 8px; padding: 5px 10px;
        }
        .jb-cand__avatar {
          width: 30px; height: 30px; border-radius: 50%; background: #fff;
          color: var(--jamb-green-dark); font-weight: 800; font-size: 12px;
          display: grid; place-items: center; flex-shrink: 0;
        }
        .jb-cand__name { font-size: 12.5px; font-weight: 700; color: #fff; line-height: 1.2; }
        .jb-cand__id { font-size: 11px; color: #d1fae5; font-family: var(--jamb-mono); }
        .jb-timer {
          display: flex; align-items: center; gap: 7px; background: #fff; color: var(--jamb-green-dark);
          border: 2px solid var(--jamb-gold); border-radius: 8px; padding: 6px 12px;
          font-family: var(--jamb-mono); font-size: 18px; font-weight: 800;
          font-variant-numeric: tabular-nums; min-width: 116px; justify-content: center;
        }
        .jb-timer.is-warn { background: #fef3c7; color: #92400e; border-color: #f59e0b; }
        .jb-timer.is-danger { background: #fee2e2; color: #991b1b; border-color: #ef4444; }
        .jb-hdr-btn {
          height: 38px; padding: 0 13px; border-radius: 7px; font-size: 12.5px; font-weight: 700;
          border: 1px solid rgba(255, 255, 255, 0.3); background: rgba(255, 255, 255, 0.14);
          color: #fff; display: inline-flex; align-items: center; gap: 6px;
        }
        .jb-hdr-btn:hover { background: rgba(255, 255, 255, 0.24); }
        .jb-hdr-btn--submit { background: var(--jamb-red); border-color: #fca5a5; padding: 0 16px; }
        .jb-hdr-btn--submit:hover { background: var(--jamb-red-dark); }
        .jb-subj-bar {
          background: #e7efe9; border-bottom: 1px solid var(--jamb-border); padding: 0 18px;
          display: flex; align-items: center; justify-content: space-between; gap: 10px; overflow-x: auto;
        }
        .jb-subj-tabs { display: flex; align-items: stretch; gap: 4px; padding-top: 6px; }
        .jb-subj-tab {
          border: 1px solid #bfd1c6; border-bottom: none; background: #f6faf7; color: #1f2937;
          padding: 9px 15px; border-radius: 8px 8px 0 0; font-size: 12.5px; font-weight: 700;
          text-transform: uppercase; letter-spacing: 0.02em; white-space: nowrap;
          display: inline-flex; align-items: center; gap: 8px;
        }
        .jb-subj-tab:hover { background: #fff; }
        .jb-subj-tab.is-active { background: var(--jamb-green); color: #fff; border-color: var(--jamb-green-dark); }
        .jb-subj-tab__cnt {
          font-family: var(--jamb-mono); font-size: 11px; padding: 1px 6px; border-radius: 99px;
          background: rgba(11, 107, 58, 0.12); color: var(--jamb-green-dark);
        }
        .jb-subj-tab.is-active .jb-subj-tab__cnt { background: rgba(255, 255, 255, 0.22); color: #fff; }
        .jb-save-pill {
          font-size: 11.5px; font-weight: 600; color: var(--jamb-green-dark); white-space: nowrap;
          padding: 4px 10px; border-radius: 99px; background: #fff; border: 1px solid var(--jamb-border);
        }
        .jb-workspace {
          max-width: 1380px; margin: 0 auto; padding: 16px 18px 28px;
          display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 16px; align-items: start;
        }
        .jb-card {
          background: var(--jamb-surface); border: 1px solid var(--jamb-border);
          border-radius: 10px; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
        }
        .jb-instr {
          background: var(--jamb-green-soft); border-bottom: 1px solid #c3e2cf; padding: 10px 18px;
          border-radius: 10px 10px 0 0; display: flex; align-items: baseline; justify-content: space-between;
          gap: 12px; flex-wrap: wrap;
        }
        .jb-instr__tag { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: var(--jamb-green-dark); }
        .jb-instr__text { font-size: 13px; color: #1f2937; margin: 2px 0 0; }
        .jb-passage {
          margin: 14px 18px 0; border: 1px solid #cbd5e1; border-left: 4px solid var(--jamb-green);
          border-radius: 8px; background: #f8faf9;
        }
        .jb-passage__head {
          padding: 8px 14px; display: flex; align-items: center; justify-content: space-between;
          border-bottom: 1px solid #e2e8f0; font-size: 12px; font-weight: 700;
          color: var(--jamb-green-dark); text-transform: uppercase; letter-spacing: 0.04em;
        }
        .jb-passage__toggle {
          border: 1px solid #cbd5e1; background: #fff; color: #374151; font-size: 11.5px;
          font-weight: 600; padding: 2px 9px; border-radius: 5px;
        }
        .jb-passage__body {
          padding: 12px 16px; max-height: 220px; overflow-y: auto;
          font-size: 14.5px; line-height: 1.65; color: #111827; white-space: pre-wrap;
        }
        .jb-q-head {
          padding: 14px 18px 10px; display: flex; align-items: center; justify-content: space-between;
          gap: 10px; border-bottom: 1px solid #edf2ef;
        }
        .jb-q-num { font-size: 15px; font-weight: 800; color: var(--jamb-green-dark); }
        .jb-q-sub { font-size: 12px; color: var(--jamb-muted); margin-left: 8px; font-weight: 600; }
        .jb-flag-btn {
          border: 1px solid #cbd5e1; background: #fff; color: #374151; font-size: 12px; font-weight: 700;
          padding: 5px 11px; border-radius: 6px; display: inline-flex; align-items: center; gap: 6px;
        }
        .jb-flag-btn.is-flagged { background: #eff6ff; border-color: var(--jamb-blue); color: var(--jamb-blue); }
        .jb-q-body { padding: 18px 20px 10px; font-size: 16.5px; line-height: 1.62; color: #0f172a; white-space: pre-wrap; }
        .jb-q-img-wrap { padding: 4px 20px 12px; }
        .jb-q-img { max-width: 100%; max-height: 300px; border: 1px solid var(--jamb-border); border-radius: 8px; background: #fff; padding: 6px; display: block; }
        .jb-options { padding: 8px 20px 18px; display: flex; flex-direction: column; gap: 10px; }
        .jb-opt {
          width: 100%; text-align: left; display: flex; align-items: flex-start; gap: 13px;
          padding: 12px 15px; border: 1.5px solid #d1dbd5; border-radius: 8px; background: #fff;
          color: #111827; font-size: 15.5px; line-height: 1.5; transition: border-color 120ms ease, background 120ms ease;
        }
        .jb-opt:hover { border-color: var(--jamb-green); background: #f6fbf8; }
        .jb-opt.is-selected { border-color: var(--jamb-green); background: #e6f6ec; box-shadow: inset 0 0 0 1px var(--jamb-green); }
        .jb-opt__key {
          width: 30px; height: 30px; border-radius: 50%; border: 2px solid #94a3b8; background: #fff;
          color: #1f2937; font-family: var(--jamb-mono); font-size: 13px; font-weight: 800;
          display: grid; place-items: center; flex-shrink: 0; margin-top: 1px;
        }
        .jb-opt.is-selected .jb-opt__key { background: var(--jamb-green); border-color: var(--jamb-green-dark); color: #fff; }
        .jb-opt__txt { flex: 1; padding-top: 2px; }
        .jb-nav-bar {
          padding: 14px 20px; border-top: 1px solid #e5ece8; background: #f9fbfa;
          border-radius: 0 0 10px 10px; display: flex; align-items: center; justify-content: space-between;
          gap: 10px; flex-wrap: wrap;
        }
        .jb-nav-btns { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
        .jb-btn {
          height: 40px; padding: 0 18px; border-radius: 7px; font-size: 13.5px; font-weight: 700;
          border: 1.5px solid #cbd5e1; background: #fff; color: #111827;
          display: inline-flex; align-items: center; gap: 7px;
        }
        .jb-btn:hover:not(:disabled) { background: #f1f5f9; }
        .jb-btn:disabled { opacity: 0.45; cursor: not-allowed; }
        .jb-btn--primary { background: var(--jamb-green); border-color: var(--jamb-green-dark); color: #fff; }
        .jb-btn--primary:hover:not(:disabled) { background: var(--jamb-green-dark); }
        .jb-btn--danger { background: var(--jamb-red); border-color: var(--jamb-red-dark); color: #fff; }
        .jb-btn--danger:hover:not(:disabled) { background: var(--jamb-red-dark); }
        .jb-kbd-strip { font-size: 11.5px; color: var(--jamb-muted); display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .jb-kbd {
          display: inline-block; min-width: 20px; text-align: center; padding: 1px 5px;
          border-radius: 4px; border: 1px solid #cbd5e1; background: #fff;
          font-family: var(--jamb-mono); font-size: 11px; font-weight: 800; color: #0f172a;
        }
        .jb-side { display: flex; flex-direction: column; gap: 12px; position: sticky; top: 126px; }
        .jb-side__head { padding: 12px 14px; border-bottom: 1px solid #e5ece8; display: flex; align-items: center; justify-content: space-between; }
        .jb-side__title { font-size: 13px; font-weight: 800; color: var(--jamb-green-dark); text-transform: uppercase; letter-spacing: 0.04em; }
        .jb-side__stat { font-family: var(--jamb-mono); font-size: 12px; font-weight: 700; color: #374151; }
        .jb-progress-bar { height: 6px; background: #e5ece8; margin: 10px 14px; border-radius: 99px; overflow: hidden; }
        .jb-progress-fill { height: 100%; background: var(--jamb-green); transition: width 180ms ease; }
        .jb-palette { padding: 4px 14px 14px; display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; max-height: 360px; overflow-y: auto; }
        .jb-qbtn {
          height: 34px; border-radius: 6px; border: 1.5px solid #cbd5e1; background: #fff; color: #1f2937;
          font-family: var(--jamb-mono); font-size: 12px; font-weight: 700; display: grid; place-items: center;
        }
        .jb-qbtn.is-answered { background: #15803d; border-color: #166534; color: #fff; }
        .jb-qbtn.is-flagged { border-color: var(--jamb-blue); box-shadow: inset 0 0 0 1.5px var(--jamb-blue); }
        .jb-qbtn.is-current { background: #d97706; border-color: #92400e; color: #fff; box-shadow: 0 0 0 2px rgba(217, 119, 6, 0.32); }
        .jb-legend { padding: 10px 14px 12px; border-top: 1px solid #e5ece8; display: grid; grid-template-columns: 1fr 1fr; gap: 6px; font-size: 11.5px; color: #374151; }
        .jb-leg-item { display: flex; align-items: center; gap: 6px; }
        .jb-dot { width: 12px; height: 12px; border-radius: 3px; border: 1px solid #cbd5e1; display: inline-block; }
        .jb-dot--ans { background: #15803d; border-color: #166534; }
        .jb-dot--cur { background: #d97706; border-color: #92400e; }
        .jb-dot--flg { background: #eff6ff; border: 2px solid var(--jamb-blue); }
        .jb-dot--un { background: #fff; }
        .jb-keys-card { padding: 12px 14px; font-size: 12px; }
        .jb-keys-card h4 { margin: 0 0 8px; font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--jamb-green-dark); }
        .jb-keys-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 5px 10px; color: #374151; }
        .jb-calc {
          position: fixed; right: 20px; bottom: 20px; width: 264px; background: #1f2937; color: #fff;
          border-radius: 12px; border: 2px solid var(--jamb-gold); box-shadow: 0 18px 40px rgba(0, 0, 0, 0.32);
          z-index: 90; overflow: hidden;
        }
        .jb-calc__head { padding: 8px 12px; background: var(--jamb-green-dark); display: flex; align-items: center; justify-content: space-between; font-size: 12px; font-weight: 700; }
        .jb-calc__screen { background: #111827; padding: 10px 12px; text-align: right; font-family: var(--jamb-mono); }
        .jb-calc__expr { font-size: 11px; color: #9ca3af; }
        .jb-calc__val { font-size: 24px; font-weight: 800; color: #ecfdf5; overflow: hidden; text-overflow: ellipsis; }
        .jb-calc__grid { padding: 10px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
        .jb-ck { height: 40px; border-radius: 7px; border: none; background: #374151; color: #fff; font-size: 15px; font-weight: 700; }
        .jb-ck:hover { background: #4b5563; }
        .jb-ck--fn { background: #4b5563; color: #fde68a; font-size: 12.5px; }
        .jb-ck--op { background: var(--jamb-green); color: #fff; }
        .jb-ck--eq { background: var(--jamb-gold); color: #111827; font-weight: 900; }
        .jb-modal-bg {
          position: fixed; inset: 0; background: rgba(15, 23, 42, 0.62); z-index: 120;
          display: flex; align-items: center; justify-content: center; padding: 16px;
        }
        .jb-modal {
          width: 100%; max-width: 520px; background: #fff; border-radius: 12px;
          border-top: 5px solid var(--jamb-green); overflow: hidden; box-shadow: 0 24px 60px rgba(0,0,0,0.28);
        }
        .jb-modal__head { padding: 16px 20px; border-bottom: 1px solid #e5ece8; display: flex; align-items: center; justify-content: space-between; }
        .jb-modal__head h3 { margin: 0; font-size: 17px; color: var(--jamb-green-dark); }
        .jb-modal__body { padding: 16px 20px; }
        .jb-sum-table { width: 100%; border-collapse: collapse; font-size: 13.5px; margin-bottom: 12px; }
        .jb-sum-table th, .jb-sum-table td { padding: 8px 10px; border-bottom: 1px solid #e5ece8; text-align: left; }
        .jb-sum-table th { font-size: 11.5px; text-transform: uppercase; color: var(--jamb-muted); background: #f8fbf9; }
        .jb-modal__foot { padding: 14px 20px; background: #f9fbfa; border-top: 1px solid #e5ece8; display: flex; justify-content: flex-end; gap: 10px; }
        .jb-toast {
          position: fixed; top: 82px; right: 18px; z-index: 130; background: #7f1d1d; color: #fff;
          padding: 10px 14px; border-radius: 8px; font-size: 13px; font-weight: 700;
          box-shadow: 0 10px 26px rgba(0,0,0,0.26); max-width: 360px;
        }
        @media (max-width: 960px) {
          .jb-workspace { grid-template-columns: 1fr; padding: 12px 12px 24px; }
          .jb-side { position: static; }
          .jb-palette { grid-template-columns: repeat(8, minmax(0, 1fr)); max-height: 220px; }
        }
        @media (max-width: 600px) {
          .jb-header__top { padding: 8px 12px; }
          .jb-brand__org { font-size: 11.5px; }
          .jb-brand__sub { max-width: 210px; }
          .jb-cand { display: none; }
          .jb-timer { font-size: 15px; min-width: 96px; padding: 5px 9px; }
          .jb-palette { grid-template-columns: repeat(6, minmax(0, 1fr)); }
        }
      `}</style>

      {toastMsg && <div className="jb-toast" role="alert">{toastMsg}</div>}

      <header className="jb-header">
        <div className="jb-header__top">
          <div className="jb-brand">
            <img src="/img/exam-bodies/jamb-logo.png" alt="JAMB Official Logo" className="jb-brand__logo" />
            <div style={{ minWidth: 0 }}>
              <div className="jb-brand__org">Joint Admissions and Matriculation Board</div>
              <div className="jb-brand__sub">
                UTME CBT | {attempt?.exam_name || "Examination"}
              </div>
            </div>
          </div>

          <div className="jb-controls">
            <div className="jb-cand">
              <div className="jb-cand__avatar">{initials}</div>
              <div>
                <div className="jb-cand__name">{student.full_name || student.username}</div>
                <div className="jb-cand__id">
                  {student.username}
                  {student.student_class ? ` | ${student.student_class}` : ""}
                </div>
              </div>
            </div>

            <div className={`jb-timer ${timerState}`} aria-live="polite" title="Remaining Time">
              {formatJambTimer(remainingSec)}
            </div>

            {paper?.allow_calculator && (
              <button
                type="button"
                className="jb-hdr-btn"
                onClick={() => setCalcOpen((v) => !v)}
              >
                Calculator
              </button>
            )}

            <button
              type="button"
              className="jb-hdr-btn jb-hdr-btn--submit"
              onClick={() => setSubmitModalOpen(true)}
            >
              Submit (S)
            </button>
          </div>
        </div>

        <div className="jb-subj-bar">
          <div className="jb-subj-tabs" role="tablist" aria-label="JAMB Examination Subjects">
            {subjects.map((subj) => {
              const sQs = questionsBySubject.get(subj.subject_id) || [];
              const ansCnt = sQs.filter((q) => Boolean(answers[q.question_id])).length;
              const isAct = subj.subject_id === activeSubjectId;
              return (
                <button
                  key={subj.subject_id}
                  type="button"
                  role="tab"
                  aria-selected={isAct}
                  className={`jb-subj-tab${isAct ? " is-active" : ""}`}
                  onClick={() => {
                    setActiveSubjectId(subj.subject_id);
                    setPassageCollapsed(false);
                  }}
                >
                  <span>{subj.name}</span>
                  <span className="jb-subj-tab__cnt">
                    {ansCnt}/{sQs.length}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="jb-save-pill">
            {saveState === "saving"
              ? "Saving..."
              : saveState === "offline"
                ? "Saved locally (offline)"
                : `Saved | ${totalAnsweredAll}/${questions.length} answered`}
          </div>
        </div>
      </header>

      <main className="jb-workspace">
        {/* LEFT QUESTION STAGE */}
        <section className="jb-card" aria-label="Question area">
          {currentQ ? (
            <>
              <div className="jb-instr">
                <div>
                  <div className="jb-instr__tag">
                    {currentQ.subject_name}
                    {currentQ.section_label ? ` | ${currentQ.section_label}` : ""}
                  </div>
                  {currentQ.section_instruction && (
                    <p className="jb-instr__text">{currentQ.section_instruction}</p>
                  )}
                </div>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#074f2a", fontFamily: "var(--jamb-mono)" }}>
                  Q {currentQ.subject_number} of {activeQuestions.length}
                </span>
              </div>

              {currentQ.passage && (
                <div className={`jb-passage${passageCollapsed ? " is-collapsed" : ""}`}>
                  <div className="jb-passage__head">
                    <span>{currentQ.passage.title || "Reading Passage"}</span>
                    <button
                      type="button"
                      className="jb-passage__toggle"
                      onClick={() => setPassageCollapsed((v) => !v)}
                    >
                      {passageCollapsed ? "Expand Passage" : "Collapse Passage"}
                    </button>
                  </div>
                  {!passageCollapsed && (
                    <div className="jb-passage__body">
                      <MathText text={currentQ.passage.body} />
                    </div>
                  )}
                </div>
              )}

              <div className="jb-q-head">
                <div>
                  <span className="jb-q-num">Question {currentQ.subject_number}</span>
                  <span className="jb-q-sub">
                    (Paper Item #{currentQ.index} of {questions.length})
                  </span>
                </div>
                <button
                  type="button"
                  className={`jb-flag-btn${flagged[currentQ.question_id] ? " is-flagged" : ""}`}
                  onClick={() => toggleFlag(currentQ.question_id)}
                >
                  {flagged[currentQ.question_id] ? "Flagged for Review (R)" : "Flag for Review (R)"}
                </button>
              </div>

              <div className="jb-q-body">
                <MathText text={currentQ.body} />
              </div>

              {currentQ.image_url && (
                <div className="jb-q-img-wrap">
                  <img
                    src={currentQ.image_url}
                    alt={`Question ${currentQ.subject_number} diagram`}
                    className="jb-q-img"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = "none";
                    }}
                  />
                </div>
              )}

              <div className="jb-options" role="radiogroup" aria-label="Answer options">
                {currentQ.options.map((opt) => {
                  const selected = answers[currentQ.question_id] === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`jb-opt${selected ? " is-selected" : ""}`}
                      onClick={() => selectAnswer(currentQ.question_id, opt.key)}
                    >
                      <span className="jb-opt__key">{opt.key}</span>
                      <span className="jb-opt__txt">
                        <MathText text={opt.text} />
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="jb-nav-bar">
                <div className="jb-nav-btns">
                  <button
                    type="button"
                    className="jb-btn"
                    disabled={curSubjPos <= 0 && subjects.findIndex((s) => s.subject_id === activeSubjectId) <= 0}
                    onClick={() => {
                      if (curSubjPos > 0) setSubjPos(curSubjPos - 1);
                      else {
                        const sIdx = subjects.findIndex((s) => s.subject_id === activeSubjectId);
                        if (sIdx > 0) setActiveSubjectId(subjects[sIdx - 1].subject_id);
                      }
                    }}
                  >
                    Previous (P)
                  </button>
                  <button
                    type="button"
                    className="jb-btn jb-btn--primary"
                    onClick={() => {
                      if (curSubjPos < activeQuestions.length - 1) setSubjPos(curSubjPos + 1);
                      else {
                        const sIdx = subjects.findIndex((s) => s.subject_id === activeSubjectId);
                        if (sIdx >= 0 && sIdx < subjects.length - 1) {
                          setActiveSubjectId(subjects[sIdx + 1].subject_id);
                        } else {
                          setSubmitModalOpen(true);
                        }
                      }
                    }}
                  >
                    {curSubjPos < activeQuestions.length - 1
                      ? "Next (N)"
                      : subjects.findIndex((s) => s.subject_id === activeSubjectId) < subjects.length - 1
                        ? "Next Subject (N)"
                        : "Finish & Submit (S)"}
                  </button>
                </div>

                <div className="jb-kbd-strip">
                  <span><kbd className="jb-kbd">A</kbd>-<kbd className="jb-kbd">D</kbd> Answer</span>
                  <span><kbd className="jb-kbd">P</kbd> Prev</span>
                  <span><kbd className="jb-kbd">N</kbd> Next</span>
                  <span><kbd className="jb-kbd">R</kbd> Flag</span>
                  <span><kbd className="jb-kbd">S</kbd> Submit</span>
                </div>
              </div>
            </>
          ) : (
            <div style={{ padding: 32, textAlign: "center", color: "#4b5563" }}>
              No questions loaded for this subject.
            </div>
          )}
        </section>

        {/* RIGHT QUESTION PALETTE */}
        <aside className="jb-side" aria-label="Question navigator">
          <div className="jb-card">
            <div className="jb-side__head">
              <span className="jb-side__title">{activeSubjObj?.name || "Subject"}</span>
              <span className="jb-side__stat">
                {activeAnswered}/{activeQuestions.length} ({activePct}%)
              </span>
            </div>
            <div className="jb-progress-bar">
              <div className="jb-progress-fill" style={{ width: `${activePct}%` }} />
            </div>
            <div className="jb-palette">
              {activeQuestions.map((q, idx) => {
                const isCur = idx === curSubjPos;
                const isAns = Boolean(answers[q.question_id]);
                const isFlg = Boolean(flagged[q.question_id]);
                return (
                  <button
                    key={q.question_id}
                    type="button"
                    className={`jb-qbtn${isCur ? " is-current" : isAns ? " is-answered" : ""}${isFlg ? " is-flagged" : ""}`}
                    onClick={() => setSubjPos(idx)}
                    aria-label={`Question ${q.subject_number}${isAns ? ", answered" : ""}${isFlg ? ", flagged" : ""}`}
                  >
                    {q.subject_number}
                  </button>
                );
              })}
            </div>
            <div className="jb-legend">
              <div className="jb-leg-item"><span className="jb-dot jb-dot--ans" /> Answered</div>
              <div className="jb-leg-item"><span className="jb-dot jb-dot--cur" /> Current</div>
              <div className="jb-leg-item"><span className="jb-dot jb-dot--flg" /> Flagged</div>
              <div className="jb-leg-item"><span className="jb-dot jb-dot--un" /> Unanswered</div>
            </div>
          </div>

          <div className="jb-card jb-keys-card">
            <h4>JAMB 8-Key Controls</h4>
            <div className="jb-keys-grid">
              <div><kbd className="jb-kbd">A</kbd> <kbd className="jb-kbd">B</kbd> <kbd className="jb-kbd">C</kbd> <kbd className="jb-kbd">D</kbd> Select</div>
              <div><kbd className="jb-kbd">N</kbd> Next Q</div>
              <div><kbd className="jb-kbd">P</kbd> Prev Q</div>
              <div><kbd className="jb-kbd">R</kbd> Flag</div>
              <div><kbd className="jb-kbd">S</kbd> Submit</div>
              <div><kbd className="jb-kbd">Y</kbd> / <kbd className="jb-kbd">Esc</kbd> Confirm</div>
            </div>
          </div>
        </aside>
      </main>

      <BasicJambCalculator open={calcOpen} onClose={() => setCalcOpen(false)} />

      {/* PAUSE OVERLAY */}
      {isPaused && (
        <div className="jb-modal-bg" role="dialog" aria-modal="true">
          <div className="jb-modal">
            <div className="jb-modal__head">
              <h3>Examination Paused by Invigilator</h3>
            </div>
            <div className="jb-modal__body">
              <p style={{ margin: 0, fontSize: 14, color: "#374151", lineHeight: 1.6 }}>
                Your timer is safely frozen at <strong>{formatJambTimer(remainingSec)}</strong> and all answered questions are saved. Wait for your invigilator to resume your session.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* SUBMIT SUMMARY MODAL */}
      {submitModalOpen && (
        <div
          className="jb-modal-bg"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSubmitModalOpen(false);
          }}
        >
          <div className="jb-modal">
            <div className="jb-modal__head">
              <h3>Confirm JAMB CBT Submission</h3>
              <button
                type="button"
                onClick={() => setSubmitModalOpen(false)}
                style={{ background: "transparent", border: "none", fontSize: 18, fontWeight: 800, color: "#4b5563" }}
              >
                x
              </button>
            </div>
            <div className="jb-modal__body">
              <p style={{ margin: "0 0 12px", fontSize: 13.5, color: "#374151" }}>
                Review your subject completion below before final submission. Press <kbd className="jb-kbd">Y</kbd> to submit now or <kbd className="jb-kbd">Esc</kbd> to return.
              </p>
              <table className="jb-sum-table">
                <thead>
                  <tr>
                    <th>Subject</th>
                    <th>Answered</th>
                    <th>Unanswered</th>
                  </tr>
                </thead>
                <tbody>
                  {subjects.map((s) => {
                    const sQs = questionsBySubject.get(s.subject_id) || [];
                    const ans = sQs.filter((q) => Boolean(answers[q.question_id])).length;
                    return (
                      <tr key={s.subject_id}>
                        <td style={{ fontWeight: 700 }}>{s.name}</td>
                        <td style={{ color: "#15803d", fontWeight: 700 }}>{ans} / {sQs.length}</td>
                        <td style={{ color: sQs.length - ans > 0 ? "#b91c1c" : "#4b5563", fontWeight: 700 }}>
                          {sQs.length - ans}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#074f2a" }}>
                Total Completed: {totalAnsweredAll} / {questions.length} ({questions.length - totalAnsweredAll} unanswered)
              </div>
            </div>
            <div className="jb-modal__foot">
              <button type="button" className="jb-btn" onClick={() => setSubmitModalOpen(false)}>
                Return to Exam (Esc)
              </button>
              <button
                type="button"
                className="jb-btn jb-btn--danger"
                disabled={submitting}
                onClick={() => void submitExam(false)}
              >
                {submitting ? "Submitting..." : "Submit Examination (Y)"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
