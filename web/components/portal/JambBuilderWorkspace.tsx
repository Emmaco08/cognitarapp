"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AdminShell, TeacherShell, OfflineSchoolMeta, showCtToast } from "./OfflineShell";
import { CtIco } from "./CtIco";

interface ExamBodyInfo {
  id: number;
  code: string;
  name: string;
  subtitle?: string;
  logo_url?: string;
  question_count: number;
}

interface SubjectInfo {
  id: number;
  code: string;
  name: string;
  compulsory: boolean;
  default_questions: number;
  default_minutes?: number | null;
  available_questions: number;
  min_year?: number;
  max_year?: number;
  years_count?: number;
}

interface TopicInfo {
  id: number;
  name: string;
  question_count: number;
}

interface BlueprintSec {
  key: string;
  label: string;
  count: number;
}

interface AssignedJambExam {
  id: number;
  name: string;
  class: string;
  duration: number;
  active: boolean;
  subject_tag: string;
  specialisation_tag: string;
  exam_body: string;
  teacher_name: string;
  completed_count: number;
  live_count: number;
  avg_score: number | null;
  std_config?: {
    mode?: string;
    score_scale?: number;
    subjects?: Array<{ name: string; count: number }>;
  };
}

const NOVEL_OPTIONS = [
  { key: "lekki", label: "The Lekki Headmaster (Current 2025+ JAMB Novel)" },
  { key: "life changer", label: "The Life Changer" },
  { key: "sweet sixteen", label: "Sweet Sixteen" },
  { key: "in dependence", label: "In Dependence" },
  { key: "forcados", label: "The Last Days at Forcados High School" },
];

export function JambBuilderWorkspace({ role }: { role: "teacher" | "admin" }) {
  const isAdmin = role === "admin";

  const [school, setSchool] = useState<OfflineSchoolMeta | null>(null);
  const [username, setUsername] = useState(isAdmin ? "Administrator" : "Teacher");
  const [loading, setLoading] = useState(true);
  const [examBodies, setExamBodies] = useState<ExamBodyInfo[]>([]);
  const [subjects, setSubjects] = useState<SubjectInfo[]>([]);
  const [years, setYears] = useState<number[]>([]);
  const [englishBlueprint, setEnglishBlueprint] = useState<BlueprintSec[]>([]);
  const [totalBankQuestions, setTotalBankQuestions] = useState(0);
  const [classes, setClasses] = useState<string[]>([]);
  const [specByClass, setSpecByClass] = useState<Record<string, string[]>>({});
  const [assignedExams, setAssignedExams] = useState<AssignedJambExam[]>([]);

  // Builder state (Teacher)
  const [mode, setMode] = useState<"full_mock" | "subject" | "topic" | "custom">("full_mock");
  const [examName, setExamName] = useState("");
  const [targetClass, setTargetClass] = useState("");
  const [specialisation, setSpecialisation] = useState("General");
  const [duration, setDuration] = useState(120);

  // Full mock: English (id=1) compulsory + 3 electives
  const [mockElectives, setMockElectives] = useState<number[]>([2, 3, 4]);
  // Subject-by-subject or Topic-by-topic single subject
  const [singleSubjectId, setSingleSubjectId] = useState<number>(1);
  const [singleCount, setSingleCount] = useState<number>(60);
  // Topic picker
  const [topics, setTopics] = useState<TopicInfo[]>([]);
  const [topicsLoading, setTopicsLoading] = useState(false);
  const [topicSearch, setTopicSearch] = useState("");
  const [selectedTopicIds, setSelectedTopicIds] = useState<number[]>([]);
  // Custom rows
  const [customRows, setCustomRows] = useState<Array<{ subject_id: number; count: number }>>([
    { subject_id: 1, count: 30 },
    { subject_id: 2, count: 20 },
  ]);

  const [yearMode, setYearMode] = useState<"random" | "recent" | "specific">("random");
  const [targetYear, setTargetYear] = useState<number>(2024);
  const [englishNovel, setEnglishNovel] = useState("lekki");
  const [paperMode, setPaperMode] = useState<"per_student" | "shared">("per_student");
  const [difficultyMode, setDifficultyMode] = useState<"off" | "balanced_auto">("balanced_auto");
  const [allowCalc, setAllowCalc] = useState(true);
  const [showExplanations, setShowExplanations] = useState(true);
  const [activateNow, setActivateNow] = useState(true);
  const [creating, setCreating] = useState(false);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const [meRes, catRes, exRes] = await Promise.all([
        fetch("/api/v1/portal/auth/me", { credentials: "include" }),
        fetch("/api/v1/portal/standardized/catalog?exam_body=JAMB", { credentials: "include" }),
        fetch("/api/v1/portal/standardized/exams", { credentials: "include" }),
      ]);
      const [me, cat, ex] = await Promise.all([
        meRes.json().catch(() => ({})),
        catRes.json().catch(() => ({})),
        exRes.json().catch(() => ({})),
      ]);
      if (me?.ok) {
        if (me.school) setSchool(me.school);
        if (me.user?.full_name || me.user?.username) {
          setUsername(me.user.full_name || me.user.username);
        }
      }
      if (cat?.ok) {
        setExamBodies(Array.isArray(cat.exam_bodies) ? cat.exam_bodies : []);
        const subjs: SubjectInfo[] = Array.isArray(cat.subjects) ? cat.subjects : [];
        setSubjects(subjs);
        setYears(Array.isArray(cat.years) ? cat.years : []);
        setEnglishBlueprint(Array.isArray(cat.english_blueprint) ? cat.english_blueprint : []);
        setTotalBankQuestions(Number(cat.total_questions || 0));
        if (Array.isArray(cat.years) && cat.years.length > 0) setTargetYear(Number(cat.years[0]));

        // Default 3 non-English electives from available subjects
        const nonEng = subjs.filter((s) => s.code !== "eng");
        if (nonEng.length >= 3) {
          setMockElectives(nonEng.slice(0, 3).map((s) => s.id));
        }

        const cls: string[] = Array.isArray(cat.classes) ? cat.classes : [];
        setClasses(cls);
        setSpecByClass(cat.specialisations_by_class || {});
        if (cls.length && !targetClass) setTargetClass(cls[0]);
      }
      if (ex?.ok) {
        setAssignedExams(Array.isArray(ex.exams) ? ex.exams : []);
      }
    } catch {
      showCtToast("Could not load JAMB CBT bank catalog.", "bad");
    } finally {
      setLoading(false);
    }
  }, [targetClass]);

  useEffect(() => {
    void loadWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load topics when in topic mode and subject changes
  useEffect(() => {
    if (mode !== "topic" || !singleSubjectId) return;
    let alive = true;
    setTopicsLoading(true);
    fetch(`/api/v1/portal/standardized/catalog?exam_body=JAMB&subject_id=${singleSubjectId}`, {
      credentials: "include",
    })
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        setTopics(Array.isArray(d?.topics) ? d.topics : []);
        setSelectedTopicIds([]);
      })
      .catch(() => {
        if (alive) setTopics([]);
      })
      .finally(() => {
        if (alive) setTopicsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [mode, singleSubjectId]);

  const subjectById = useMemo(() => {
    const m = new Map<number, SubjectInfo>();
    for (const s of subjects) m.set(s.id, s);
    return m;
  }, [subjects]);

  const engSubject = useMemo(() => subjects.find((s) => s.code === "eng") || subjects[0], [subjects]);

  const handleModeSwitch = (next: "full_mock" | "subject" | "topic" | "custom") => {
    setMode(next);
    if (next === "full_mock") {
      setDuration(120);
    } else if (next === "subject") {
      const s = subjectById.get(singleSubjectId) || engSubject;
      const isEng = s?.code === "eng";
      setSingleCount(isEng ? 60 : 40);
      setDuration(isEng ? 60 : 40);
    } else if (next === "topic") {
      setSingleCount(25);
      setDuration(30);
    } else {
      setDuration(60);
    }
  };

  const handleSingleSubjectChange = (sid: number) => {
    setSingleSubjectId(sid);
    const s = subjectById.get(sid);
    if (mode === "subject") {
      const isEng = s?.code === "eng";
      setSingleCount(isEng ? 60 : 40);
      setDuration(isEng ? 60 : 40);
    }
  };

  const toggleMockElective = (sid: number) => {
    setMockElectives((prev) => {
      if (prev.includes(sid)) return prev.filter((id) => id !== sid);
      if (prev.length >= 3) {
        showCtToast("Full JAMB UTME Mock takes Use of English plus 3 elective subjects.", "warn");
        return prev;
      }
      return [...prev, sid];
    });
  };

  const previewSubjects = useMemo(() => {
    if (mode === "full_mock") {
      const list: Array<{ subject_id: number; name: string; code: string; count: number }> = [];
      if (engSubject) list.push({ subject_id: engSubject.id, name: engSubject.name, code: engSubject.code, count: 60 });
      for (const id of mockElectives) {
        const s = subjectById.get(id);
        if (s && s.code !== "eng") list.push({ subject_id: s.id, name: s.name, code: s.code, count: 40 });
      }
      return list;
    }
    if (mode === "subject" || mode === "topic") {
      const s = subjectById.get(singleSubjectId) || engSubject;
      return s ? [{ subject_id: s.id, name: s.name, code: s.code, count: singleCount }] : [];
    }
    return customRows
      .map((r) => {
        const s = subjectById.get(r.subject_id);
        return s ? { subject_id: s.id, name: s.name, code: s.code, count: r.count } : null;
      })
      .filter((x): x is { subject_id: number; name: string; code: string; count: number } => Boolean(x));
  }, [mode, engSubject, mockElectives, subjectById, singleSubjectId, singleCount, customRows]);

  const totalPreviewQuestions = previewSubjects.reduce((acc, s) => acc + s.count, 0);
  const previewScoreScale = Math.max(1, previewSubjects.length) * 100;
  const includesEnglish = previewSubjects.some((s) => s.code === "eng");

  const filteredTopics = useMemo(() => {
    const q = topicSearch.trim().toLowerCase();
    if (!q) return topics;
    return topics.filter((t) => t.name.toLowerCase().includes(q));
  }, [topics, topicSearch]);

  const classSpecs = useMemo(() => {
    const list = specByClass[targetClass] || ["General"];
    return list.includes("General") ? list : ["General", ...list];
  }, [specByClass, targetClass]);

  const handleCreateExam = async () => {
    if (isAdmin) return;
    if (!targetClass) {
      showCtToast("Please select a target class.", "bad");
      return;
    }
    if (mode === "full_mock" && mockElectives.length !== 3) {
      showCtToast("Select exactly 3 elective subjects alongside Use of English for Full JAMB Mock.", "bad");
      return;
    }
    if (mode === "topic" && selectedTopicIds.length === 0) {
      showCtToast("Select at least one syllabus topic for Topic-by-Topic mode.", "bad");
      return;
    }
    if (previewSubjects.length === 0) {
      showCtToast("Select at least one subject.", "bad");
      return;
    }

    setCreating(true);
    try {
      const payload = {
        exam_body: "jamb",
        mode,
        name: examName.trim(),
        target_class: targetClass,
        specialisation,
        duration_minutes: duration,
        subjects: previewSubjects.map((s) => ({ subject_id: s.subject_id, count: s.count })),
        topic_ids: mode === "topic" ? selectedTopicIds : [],
        year_mode: yearMode,
        target_year: yearMode === "specific" ? targetYear : null,
        english_novel: englishNovel,
        paper_mode: paperMode,
        difficulty_balance_mode: difficultyMode,
        allow_calculator: allowCalc,
        show_explanations: showExplanations,
        active: activateNow,
      };
      const res = await fetch("/api/v1/portal/standardized/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        showCtToast(data.error || "Could not create JAMB CBT exam.", "bad");
        return;
      }
      showCtToast(`Created "${data.name}" (${data.total_questions} Qs, ${data.duration} min).`, "ok");
      setExamName("");
      const exRes = await fetch("/api/v1/portal/standardized/exams", { credentials: "include" });
      const exJson = await exRes.json().catch(() => ({}));
      if (exJson?.ok) setAssignedExams(exJson.exams || []);
    } catch {
      showCtToast("Network error while creating JAMB CBT exam.", "bad");
    } finally {
      setCreating(false);
    }
  };

  const toggleExamActive = async (ex: AssignedJambExam) => {
    try {
      const res = await fetch("/api/v1/portal/standardized/exams", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ exam_id: ex.id, active: !ex.active }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        showCtToast(data.error || "Could not toggle exam status.", "bad");
        return;
      }
      setAssignedExams((prev) => prev.map((e) => (e.id === ex.id ? { ...e, active: Boolean(data.active) } : e)));
      showCtToast(`"${ex.name}" is now ${data.active ? "Active" : "Paused"}.`, "ok");
    } catch {
      showCtToast("Could not update exam status.", "bad");
    }
  };

  const Shell = isAdmin ? AdminShell : TeacherShell;

  return (
    <Shell
      active="jamb_cbt"
      crumb={isAdmin ? "JAMB CBT Oversight" : "JAMB CBT Builder"}
      parentHref={isAdmin ? "/admin" : "/teacher"}
      parentLabel={isAdmin ? "Admin" : "Teacher"}
      school={school}
      username={username}
    >
      <style>{`
        .jb-b-grid { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 20px; align-items: start; }
        .jb-b-bodies { display: grid; grid-template-columns: repeat(auto-fit, minmax(188px, 1fr)); gap: 10px; margin-bottom: 18px; }
        .jb-b-body {
          border: 1.5px solid var(--ct-line-2); border-radius: 12px; padding: 12px 14px;
          background: var(--ct-surface); display: flex; align-items: center; gap: 11px;
        }
        .jb-b-body.is-active { border-color: #0b6b3a; box-shadow: 0 0 0 1px #0b6b3a; }
        .jb-b-body.is-soon { opacity: 0.65; border-style: dashed; }
        .jb-b-body img { width: 38px; height: 38px; border-radius: 50%; background: #fff; padding: 2px; border: 1.5px solid #d4a017; object-fit: contain; flex-shrink: 0; }
        .jb-b-modes { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-bottom: 16px; }
        .jb-b-mode {
          padding: 11px 12px; border: 1.5px solid var(--ct-line-2); border-radius: 10px;
          background: var(--ct-surface); color: var(--ct-ink); text-align: left; cursor: pointer;
        }
        .jb-b-mode strong { display: block; font-size: 13px; margin-bottom: 2px; }
        .jb-b-mode span { display: block; font-size: 11.5px; color: var(--ct-ink-3); }
        .jb-b-mode.is-active { background: #0b6b3a; border-color: #074f2a; color: #fff; }
        .jb-b-mode.is-active span { color: #d1fae5; }
        .jb-b-subjs { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 8px; }
        .jb-b-subj {
          border: 1px solid var(--ct-line-2); border-radius: 9px; padding: 9px 11px;
          background: var(--ct-surface); color: var(--ct-ink); text-align: left; cursor: pointer;
          display: flex; flex-direction: column; gap: 2px;
        }
        .jb-b-subj strong { font-size: 12.5px; }
        .jb-b-subj small { font-size: 11px; color: var(--ct-ink-3); font-family: var(--ct-mono); }
        .jb-b-subj.is-sel { background: #0b6b3a; border-color: #074f2a; color: #fff; }
        .jb-b-subj.is-sel small { color: #d1fae5; }
        .jb-b-topics {
          max-height: 240px; overflow-y: auto; border: 1px solid var(--ct-line-2); border-radius: 10px;
          padding: 8px; display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
          gap: 6px; background: var(--ct-surface-2, var(--ct-surface));
        }
        .jb-b-topic {
          display: flex; align-items: center; justify-content: space-between; gap: 8px;
          padding: 7px 10px; border-radius: 7px; border: 1px solid var(--ct-line-2);
          background: var(--ct-surface); font-size: 12.5px; cursor: pointer;
        }
        .jb-b-bp-row { display: flex; justify-content: space-between; font-size: 12.5px; padding: 6px 0; border-bottom: 1px solid var(--ct-line-2); }
        .jb-b-bp-row:last-child { border-bottom: none; }
        @media (max-width: 1040px) {
          .jb-b-grid { grid-template-columns: 1fr; }
          .jb-b-modes { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
      `}</style>

      <div className="ct-page-head">
        <div>
          <h1 className="ct-page-title">
            {isAdmin ? "Standardized & JAMB CBT Oversight" : "JAMB UTME CBT Exam Builder"}
          </h1>
          <p className="ct-page-sub">
            {isAdmin
              ? "Monitor school-wide JAMB UTME CBT exams and mirrored question bank coverage. Teachers assign papers for their assigned classes."
              : "Assign authentic Full JAMB Mocks (180 Qs, 2 hrs), Subject-by-Subject drills, Topic tests, or Custom UTME papers from our mirrored bank."}
          </p>
        </div>
        <div className="ct-page-actions">
          <Link
            href={isAdmin ? "/admin/exams-management" : "/teacher/exams-management"}
            className="ct-btn ct-btn--soft ct-btn--sm"
          >
            <CtIco name="i-live" className="ct-ico--sm" />
            <span>Exam Control Center</span>
          </Link>
        </div>
      </div>

      {/* Extensible Exam Body Strip (JAMB Active, WAEC / NECO / JUPEB / BECE Ready) */}
      <div className="jb-b-bodies">
        {examBodies.map((b) => {
          const isJamb = b.code === "JAMB";
          return (
            <div
              key={b.id}
              className={`jb-b-body${isJamb ? " is-active" : b.question_count === 0 ? " is-soon" : ""}`}
            >
              {isJamb ? (
                <img src="/img/exam-bodies/jamb-logo.png" alt="JAMB logo" />
              ) : (
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: "50%",
                    border: "1px solid var(--ct-border)",
                    display: "grid",
                    placeItems: "center",
                    fontWeight: 800,
                    fontSize: 12,
                    flexShrink: 0,
                  }}
                >
                  {b.code.slice(0, 4)}
                </div>
              )}
              <div style={{ minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <strong style={{ fontSize: 13.5 }}>{b.name}</strong>
                  <span className={`ct-badge ${isJamb ? "ct-badge--ok" : ""}`}>
                    {isJamb ? "Active" : b.question_count > 0 ? "Bank Ready" : "Ready Soon"}
                  </span>
                </div>
                <div style={{ fontSize: 11.5, color: "var(--ct-ink-3)", marginTop: 2 }}>
                  {b.question_count > 0
                    ? `${b.question_count.toLocaleString()} questions mirrored`
                    : "Schema ready for future upload"}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {loading ? (
        <div className="ct-card" style={{ padding: 32, textAlign: "center", color: "var(--ct-ink-3)" }}>
          Loading mirrored JAMB UTME question bank ({totalBankQuestions.toLocaleString()} items)...
        </div>
      ) : (
        <>
          {!isAdmin && (
            <div className="jb-b-grid" style={{ marginBottom: 24 }}>
              <div className="ct-card" style={{ padding: 20 }}>
                <div className="jb-b-modes" role="tablist" aria-label="JAMB assignment modes">
                  {[
                    { id: "full_mock" as const, title: "Full JAMB Mock", sub: "Eng (60) + 3 Subjs (40) = 180 Qs" },
                    { id: "subject" as const, title: "Subject-by-Subject", sub: "Eng 60 Qs / 60m or 40 Qs / 40m" },
                    { id: "topic" as const, title: "Topic-by-Topic", sub: "Targeted JAMB syllabus topics" },
                    { id: "custom" as const, title: "Custom Builder", sub: "Pick 1-4 subjects, counts & time" },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      role="tab"
                      aria-selected={mode === m.id}
                      className={`jb-b-mode${mode === m.id ? " is-active" : ""}`}
                      onClick={() => handleModeSwitch(m.id)}
                    >
                      <strong>{m.title}</strong>
                      <span>{m.sub}</span>
                    </button>
                  ))}
                </div>

                {/* Title, Class, Specialisation, Duration */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, marginBottom: 18 }}>
                  <div className="ct-field">
                    <label className="ct-label">Exam Title (optional)</label>
                    <input
                      className="ct-input"
                      value={examName}
                      onChange={(e) => setExamName(e.target.value)}
                      placeholder="e.g. SS 3 Term 2 JAMB Full Mock"
                    />
                  </div>
                  <div className="ct-field">
                    <label className="ct-label">Target Class</label>
                    <select
                      className="ct-select"
                      value={targetClass}
                      onChange={(e) => setTargetClass(e.target.value)}
                    >
                      {classes.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div className="ct-field">
                    <label className="ct-label">Specialisation</label>
                    <select
                      className="ct-select"
                      value={specialisation}
                      onChange={(e) => setSpecialisation(e.target.value)}
                    >
                      {classSpecs.map((sp) => (
                        <option key={sp} value={sp}>{sp}</option>
                      ))}
                    </select>
                  </div>
                  <div className="ct-field">
                    <label className="ct-label">Duration (minutes)</label>
                    <input
                      type="number"
                      min={5}
                      max={240}
                      className="ct-input"
                      value={duration}
                      onChange={(e) => setDuration(Math.max(5, Math.min(240, Number(e.target.value) || 60)))}
                    />
                  </div>
                </div>

                {/* Mode-Specific Subject / Topic Selection */}
                {mode === "full_mock" && (
                  <div style={{ marginBottom: 18 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
                      Use of English (60 Qs, Compulsory) + Select 3 Electives (40 Qs each):{" "}
                      <span style={{ color: "#0b6b3a" }}>{mockElectives.length} / 3 selected</span>
                    </div>
                    <div className="jb-b-subjs">
                      {subjects.map((s) => {
                        const isEng = s.code === "eng";
                        const isSel = isEng || mockElectives.includes(s.id);
                        return (
                          <button
                            key={s.id}
                            type="button"
                            className={`jb-b-subj${isSel ? " is-sel" : ""}`}
                            onClick={() => !isEng && toggleMockElective(s.id)}
                          >
                            <strong>{s.name}{isEng ? " (Required)" : ""}</strong>
                            <small>{s.available_questions.toLocaleString()} Qs | {isEng ? "60" : "40"} drawn</small>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {mode === "subject" && (
                  <div style={{ marginBottom: 18 }}>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 160px", gap: 12, marginBottom: 12 }}>
                      <div className="ct-field">
                        <label className="ct-label">Select Subject</label>
                        <select
                          className="ct-select"
                          value={singleSubjectId}
                          onChange={(e) => handleSingleSubjectChange(Number(e.target.value))}
                        >
                          {subjects.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.available_questions.toLocaleString()} Qs)
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="ct-field">
                        <label className="ct-label">Questions</label>
                        <input
                          type="number"
                          min={5}
                          max={100}
                          className="ct-input"
                          value={singleCount}
                          onChange={(e) => setSingleCount(Math.max(5, Math.min(100, Number(e.target.value) || 40)))}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {mode === "topic" && (
                  <div style={{ marginBottom: 18 }}>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 150px", gap: 12, marginBottom: 10 }}>
                      <div className="ct-field">
                        <label className="ct-label">Subject</label>
                        <select
                          className="ct-select"
                          value={singleSubjectId}
                          onChange={(e) => handleSingleSubjectChange(Number(e.target.value))}
                        >
                          {subjects.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.available_questions.toLocaleString()} Qs)
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="ct-field">
                        <label className="ct-label">Questions</label>
                        <input
                          type="number"
                          min={5}
                          max={100}
                          className="ct-input"
                          value={singleCount}
                          onChange={(e) => setSingleCount(Math.max(5, Math.min(100, Number(e.target.value) || 25)))}
                        />
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8 }}>
                      <input
                        className="ct-input"
                        style={{ maxWidth: 300 }}
                        placeholder="Search syllabus topics..."
                        value={topicSearch}
                        onChange={(e) => setTopicSearch(e.target.value)}
                      />
                      <span style={{ fontSize: 12, fontWeight: 700, color: "#0b6b3a" }}>
                        {selectedTopicIds.length} topic(s) selected
                      </span>
                    </div>
                    <div className="jb-b-topics">
                      {topicsLoading ? (
                        <div style={{ padding: 12, fontSize: 12.5, color: "var(--ct-ink-3)" }}>Loading topics...</div>
                      ) : filteredTopics.length === 0 ? (
                        <div style={{ padding: 12, fontSize: 12.5, color: "var(--ct-ink-3)" }}>No matching syllabus topics.</div>
                      ) : (
                        filteredTopics.map((t) => {
                          const checked = selectedTopicIds.includes(t.id);
                          return (
                            <label key={t.id} className="jb-b-topic">
                              <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setSelectedTopicIds((prev) =>
                                      prev.includes(t.id) ? prev.filter((id) => id !== t.id) : [...prev, t.id]
                                    )
                                  }
                                />
                                <span>{t.name}</span>
                              </span>
                              <small style={{ fontFamily: "var(--ct-mono)", color: "var(--ct-ink-3)" }}>
                                {t.question_count}
                              </small>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                {mode === "custom" && (
                  <div style={{ marginBottom: 18 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                      <strong style={{ fontSize: 13 }}>Custom Subjects (1 to 4)</strong>
                      {customRows.length < 4 && (
                        <button
                          type="button"
                          className="ct-btn ct-btn--soft ct-btn--sm"
                          onClick={() => {
                            const used = new Set(customRows.map((r) => r.subject_id));
                            const nextS = subjects.find((s) => !used.has(s.id));
                            if (nextS) setCustomRows((prev) => [...prev, { subject_id: nextS.id, count: 20 }]);
                          }}
                        >
                          + Add Subject
                        </button>
                      )}
                    </div>
                    {customRows.map((row, idx) => (
                      <div
                        key={idx}
                        style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8, flexWrap: "wrap" }}
                      >
                        <select
                          className="ct-select"
                          style={{ flex: 1, minWidth: 200 }}
                          value={row.subject_id}
                          onChange={(e) => {
                            const sid = Number(e.target.value);
                            setCustomRows((prev) => prev.map((r, i) => (i === idx ? { ...r, subject_id: sid } : r)));
                          }}
                        >
                          {subjects.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.available_questions.toLocaleString()} Qs)
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={5}
                          max={100}
                          className="ct-input"
                          style={{ width: 96 }}
                          value={row.count}
                          onChange={(e) => {
                            const cnt = Math.max(5, Math.min(100, Number(e.target.value) || 20));
                            setCustomRows((prev) => prev.map((r, i) => (i === idx ? { ...r, count: cnt } : r)));
                          }}
                        />
                        {customRows.length > 1 && (
                          <button
                            type="button"
                            className="ct-btn ct-btn--ghost ct-btn--sm"
                            onClick={() => setCustomRows((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Year Mode, Novel, Paper Mode, Difficulty, Toggles */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12, paddingTop: 14, borderTop: "1px solid var(--ct-border)" }}>
                  <div className="ct-field">
                    <label className="ct-label">Year Selection</label>
                    <select
                      className="ct-select"
                      value={yearMode}
                      onChange={(e) => setYearMode(e.target.value as "random" | "recent" | "specific")}
                    >
                      <option value="random">Random Mix (1978 - 2025)</option>
                      <option value="recent">Recent Years (2020 - 2025)</option>
                      <option value="specific">Specific Past Year (Silent Backfill)</option>
                    </select>
                  </div>
                  {yearMode === "specific" && (
                    <div className="ct-field">
                      <label className="ct-label">Target Year</label>
                      <select
                        className="ct-select"
                        value={targetYear}
                        onChange={(e) => setTargetYear(Number(e.target.value))}
                      >
                        {years.map((y) => (
                          <option key={y} value={y}>{y}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {includesEnglish && (
                    <div className="ct-field">
                      <label className="ct-label">JAMB English Novel</label>
                      <select
                        className="ct-select"
                        value={englishNovel}
                        onChange={(e) => setEnglishNovel(e.target.value)}
                      >
                        {NOVEL_OPTIONS.map((n) => (
                          <option key={n.key} value={n.key}>{n.label}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="ct-field">
                    <label className="ct-label">Paper Mode</label>
                    <select
                      className="ct-select"
                      value={paperMode}
                      onChange={(e) => setPaperMode(e.target.value as "per_student" | "shared")}
                    >
                      <option value="per_student">Unique Fair Paper per Student</option>
                      <option value="shared">Shared Identical Class Paper</option>
                    </select>
                  </div>
                  <div className="ct-field">
                    <label className="ct-label">Difficulty Balance</label>
                    <select
                      className="ct-select"
                      value={difficultyMode}
                      onChange={(e) => setDifficultyMode(e.target.value as "off" | "balanced_auto")}
                    >
                      <option value="balanced_auto">Balanced Auto (Hidden from Students)</option>
                      <option value="off">Standard Random Draw</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginTop: 14, fontSize: 13 }}>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
                    <input type="checkbox" checked={allowCalc} onChange={(e) => setAllowCalc(e.target.checked)} />
                    Allow Basic 4-Function JAMB Calculator
                  </label>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
                    <input type="checkbox" checked={showExplanations} onChange={(e) => setShowExplanations(e.target.checked)} />
                    Show Worked Explanations on Result Slip
                  </label>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
                    <input type="checkbox" checked={activateNow} onChange={(e) => setActivateNow(e.target.checked)} />
                    Activate Immediately for Students
                  </label>
                </div>

                <div style={{ marginTop: 18, display: "flex", justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    className="ct-btn ct-btn--primary"
                    disabled={creating}
                    onClick={() => void handleCreateExam()}
                    style={{ background: "#0b6b3a", borderColor: "#074f2a" }}
                  >
                    <CtIco name="i-plus" className="ct-ico--sm" />
                    <span>{creating ? "Assembling & Saving..." : "Assign JAMB CBT Exam"}</span>
                  </button>
                </div>
              </div>

              {/* RIGHT LIVE BLUEPRINT SUMMARY */}
              <div className="ct-card" style={{ padding: 18, position: "sticky", top: 76 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
                  <img
                    src="/img/exam-bodies/jamb-logo.png"
                    alt="JAMB crest"
                    style={{ width: 34, height: 34, borderRadius: "50%", background: "#fff", padding: 2, border: "1.5px solid #d4a017" }}
                  />
                  <div>
                    <strong style={{ display: "block", fontSize: 14 }}>Paper Blueprint Preview</strong>
                    <small style={{ color: "var(--ct-ink-3)", fontSize: 11.5 }}>
                      {totalPreviewQuestions} Questions | {duration} min | /{previewScoreScale} UTME scale
                    </small>
                  </div>
                </div>

                <div style={{ marginBottom: 14 }}>
                  {previewSubjects.map((s) => (
                    <div key={s.subject_id} className="jb-b-bp-row">
                      <span>{s.name}</span>
                      <strong style={{ fontFamily: "var(--ct-mono)" }}>{s.count} Qs</strong>
                    </div>
                  ))}
                </div>

                {includesEnglish && englishBlueprint.length > 0 && (
                  <div style={{ paddingTop: 10, borderTop: "1px solid var(--ct-border)" }}>
                    <div style={{ fontSize: 11.5, fontWeight: 800, textTransform: "uppercase", color: "#0b6b3a", marginBottom: 6 }}>
                      Authentic Use of English Structure
                    </div>
                    {englishBlueprint.map((sec) => (
                      <div key={sec.key} className="jb-b-bp-row" style={{ fontSize: 12 }}>
                        <span>{sec.label}</span>
                        <span style={{ fontFamily: "var(--ct-mono)", color: "var(--ct-ink-3)" }}>{sec.count}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ marginTop: 14, padding: 10, borderRadius: 8, background: "var(--ct-surface-2)", fontSize: 12, color: "var(--ct-ink-2)", lineHeight: 1.5 }}>
                  <strong>Silent Backfill Active:</strong> If any chosen year or section has fewer questions than required, matching non-duplicate items are silently filled from random years with zero year indicators shown to students.
                </div>
              </div>
            </div>
          )}

          {/* ASSIGNED JAMB EXAMS TABLE */}
          <div className="ct-card" style={{ padding: 20 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14, gap: 10, flexWrap: "wrap" }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 16 }}>
                  {isAdmin ? "School-Wide JAMB CBT Examinations" : "Your Assigned JAMB CBT Examinations"}
                </h2>
                <p style={{ margin: "2px 0 0", fontSize: 12.5, color: "var(--ct-ink-3)" }}>
                  {assignedExams.length} standardized exam{assignedExams.length === 1 ? "" : "s"} configured
                </p>
              </div>
              <span className="ct-badge ct-badge--ok">
                {totalBankQuestions.toLocaleString()} Mirrored Questions Ready
              </span>
            </div>

            {assignedExams.length === 0 ? (
              <div style={{ padding: 28, textAlign: "center", color: "var(--ct-ink-3)", fontSize: 13.5 }}>
                {isAdmin
                  ? "No teachers have assigned a JAMB CBT examination yet."
                  : "No JAMB CBT exams assigned yet. Use the builder above to assign a Full Mock, Subject Practice, or Topic Test."}
              </div>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table className="ct-table">
                  <thead>
                    <tr>
                      <th>Exam Title</th>
                      <th>Class</th>
                      <th>Mode &amp; Duration</th>
                      {isAdmin && <th>Teacher</th>}
                      <th>Submissions</th>
                      <th>Avg Score</th>
                      <th>Status</th>
                      <th style={{ textAlign: "right" }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {assignedExams.map((ex) => {
                      const scale = Number(ex.std_config?.score_scale || 400);
                      return (
                        <tr key={ex.id}>
                          <td>
                            <strong>{ex.name}</strong>
                            <div style={{ fontSize: 11.5, color: "var(--ct-ink-3)" }}>{ex.subject_tag}</div>
                          </td>
                          <td>{ex.class}</td>
                          <td style={{ fontFamily: "var(--ct-mono)", fontSize: 12.5 }}>
                            {String(ex.std_config?.mode || "jamb").replace("_", " ")} | {ex.duration}m
                          </td>
                          {isAdmin && <td>{ex.teacher_name}</td>}
                          <td style={{ fontFamily: "var(--ct-mono)" }}>
                            {ex.completed_count} done{ex.live_count > 0 ? ` (${ex.live_count} live)` : ""}
                          </td>
                          <td style={{ fontFamily: "var(--ct-mono)" }}>
                            {ex.avg_score != null ? `${ex.avg_score} / ${scale}` : "-"}
                          </td>
                          <td>
                            <span className={`ct-badge ${ex.active ? "ct-badge--ok" : "ct-badge--warn"}`}>
                              {ex.active ? "Active" : "Paused"}
                            </span>
                          </td>
                          <td style={{ textAlign: "right" }}>
                            <button
                              type="button"
                              className="ct-btn ct-btn--soft ct-btn--sm"
                              onClick={() => void toggleExamActive(ex)}
                            >
                              {ex.active ? "Pause" : "Activate"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </Shell>
  );
}
