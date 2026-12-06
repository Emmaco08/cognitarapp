"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CtIco } from "@/components/portal/CtIco";
import { OfflineSchoolMeta, showCtToast, TeacherShell } from "@/components/portal/OfflineShell";

function formatSubjectTag(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/\s+/g, "_")
    .replace(/[^A-Z0-9_]/g, "")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

export default function TeacherCreateExamPage() {
  const router = useRouter();
  const [school, setSchool] = useState<OfflineSchoolMeta | null>(null);
  const [teacherName, setTeacherName] = useState("Teacher");
  const [classes, setClasses] = useState<string[]>(["JSS 1", "JSS 2", "JSS 3", "SS 1", "SS 2", "SS 3"]);
  const [specByClass, setSpecByClass] = useState<Record<string, string[]>>({});
  const [subjects, setSubjects] = useState<Array<{ local_id: number; name: string; code: string; department: string }>>([]);
  const [schoolPolicy, setSchoolPolicy] = useState<{ max_warnings: number; anti_cheating_profile: string }>({
    max_warnings: 5,
    anti_cheating_profile: "medium",
  });

  const [name, setName] = useState("");
  const [targetClass, setTargetClass] = useState("");
  const [specialisation, setSpecialisation] = useState("General");
  const [subjectTag, setSubjectTag] = useState("General");
  const [duration, setDuration] = useState(60);
  const [calculatorType, setCalculatorType] = useState<"none" | "simple" | "advanced">("none");
  const [active, setActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);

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
        if (json.school_policy) {
          setSchoolPolicy({
            max_warnings: Number(json.school_policy.max_warnings || 5),
            anti_cheating_profile: String(json.school_policy.anti_cheating_profile || "medium"),
          });
        }
        const clsList: string[] = Array.isArray(json.classes) && json.classes.length ? json.classes : classes;
        setClasses(clsList);
        const map: Record<string, string[]> =
          json.specialisations_by_class && typeof json.specialisations_by_class === "object"
            ? json.specialisations_by_class
            : {};
        setSpecByClass(map);
        const firstCls = clsList[0] || "";
        setTargetClass(firstCls);
        const firstSpecs = map[firstCls] && map[firstCls].length ? map[firstCls] : ["General"];
        setSpecialisation(firstSpecs[0]);
        if (Array.isArray(json.subjects) && json.subjects.length) {
          setSubjects(json.subjects);
          setSubjectTag(String(json.subjects[0].name || "General"));
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  const availableSpecs = useMemo(() => {
    if (!targetClass) return ["General"];
    const list = specByClass[targetClass];
    return Array.isArray(list) && list.length ? list : ["General"];
  }, [targetClass, specByClass]);

  const handleClassChange = (nextClass: string) => {
    setTargetClass(nextClass);
    const list = specByClass[nextClass];
    const nextSpecs = Array.isArray(list) && list.length ? list : ["General"];
    setSpecialisation(nextSpecs[0]);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !targetClass) {
      showCtToast("Enter exam name and target class.", "bad");
      return;
    }
    setSubmitting(true);
    try {
      const cleanSubject = subjectTag.trim() || "General";
      const res = await fetch("/api/v1/portal/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: name.trim(),
          target_class: targetClass,
          exam_class: targetClass,
          specialisation_tag: specialisation || "General",
          specialisation: specialisation || "General",
          subject_tag: cleanSubject,
          duration: Math.max(1, Number(duration || 60)),
          calculator_type: calculatorType,
          active,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        showCtToast(json.message || "Could not create exam.", "bad");
        return;
      }
      showCtToast(json.message || `Exam "${name.trim()}" created.`, "ok");
      router.push(json.redirect || `/teacher/exam/${json.exam.local_id}/settings`);
    } catch {
      showCtToast("Connection error while creating exam.", "bad");
    } finally {
      setSubmitting(false);
    }
  };

  const calcLabel =
    calculatorType === "simple"
      ? "Simple Calculator"
      : calculatorType === "advanced"
      ? "Advanced Calculator"
      : "Disabled";

  return (
    <div className="ct-app tc-studio">
      <TeacherShell active="create" crumb="Create Exam" school={school} username={teacherName}>
        <div className="es-wrap">
          <header className="es-head">
            <div className="es-head__copy">
              <span className="es-head__eyebrow">New Assessment</span>
              <h1>Create New Examination</h1>
              <p>Configure class scope, timing, calculator policy, and initial section setup.</p>
            </div>
            <div className="es-head__actions">
              <Link href="/teacher/import-exam" className="es-btn es-btn--secondary">
                <CtIco name="i-upload" className="ct-ico--sm" />
                Import CSV
              </Link>
              <Link href="/teacher" className="es-btn es-btn--secondary">
                <CtIco name="i-arrow-left" className="ct-ico--sm" />
                Back to Dashboard
              </Link>
            </div>
          </header>

          <div className="tc-grid-form">
            <section className="es-card">
              <div className="es-card__head">
                <div className="es-card__title">
                  <CtIco name="i-file-plus" className="ct-ico--sm" />
                  <h2>Exam Configuration</h2>
                </div>
                <span className="es-card__meta">Step 1 of 3</span>
              </div>
              <div className="es-card__body">
                <form onSubmit={handleCreate}>
                  <div className="es-grid-2">
                    <div className="es-field">
                      <label className="es-label" htmlFor="createExamName">Exam Name</label>
                      <input
                        id="createExamName"
                        type="text"
                        className="es-input"
                        placeholder="e.g., Mathematics Mid-Term Assessment"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                      />
                    </div>
                    <div className="es-field">
                      <label className="es-label" htmlFor="createTargetClass">Target Class</label>
                      <select
                        id="createTargetClass"
                        className="es-input"
                        value={targetClass}
                        onChange={(e) => handleClassChange(e.target.value)}
                        required
                      >
                        <option value="">Select class</option>
                        {classes.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="es-grid-3" style={{ marginTop: 16 }}>
                    <div className="es-field">
                      <label className="es-label" htmlFor="createDuration">Duration (min)</label>
                      <input
                        id="createDuration"
                        type="number"
                        className="es-input tc-mono"
                        min={1}
                        max={360}
                        value={duration}
                        onChange={(e) => setDuration(Number(e.target.value))}
                        required
                      />
                    </div>
                    <div className="es-field">
                      <label className="es-label" htmlFor="createSpec">Specialisation</label>
                      <select
                        id="createSpec"
                        className="es-input"
                        value={specialisation}
                        onChange={(e) => setSpecialisation(e.target.value)}
                        required
                      >
                        {availableSpecs.map((sp) => (
                          <option key={sp} value={sp}>
                            {sp}
                          </option>
                        ))}
                      </select>
                      <span className="es-hint">Only specialisations assigned to this class</span>
                    </div>
                    <div className="es-field">
                      <label className="es-label" htmlFor="createSubject">Registered Subject</label>
                      <select
                        id="createSubject"
                        className="es-input"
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
                      <span className="es-hint">Managed in Admin School Settings &gt; Courses &amp; Subjects</span>
                    </div>
                  </div>

                  <div className="es-grid-3" style={{ marginTop: 16 }}>
                    <div className="es-field">
                      <label className="es-label">Anti-Cheating &amp; Warnings</label>
                      <div className="es-readonly">
                        <CtIco name="i-lock" className="ct-ico--xs" />
                        <span>Governed by School Settings</span>
                      </div>
                      <span className="es-hint">
                        Max {schoolPolicy.max_warnings} warnings · {schoolPolicy.anti_cheating_profile} profile
                      </span>
                    </div>
                    <div className="es-field">
                      <label className="es-label" htmlFor="createCalc">Calculator</label>
                      <select
                        id="createCalc"
                        className="es-input"
                        value={calculatorType}
                        onChange={(e) => setCalculatorType(e.target.value as "none" | "simple" | "advanced")}
                      >
                        <option value="none">None</option>
                        <option value="simple">Simple Calculator</option>
                        <option value="advanced">Advanced Calculator</option>
                      </select>
                    </div>
                    <div className="es-field">
                      <label className="es-label">Exam Status</label>
                      <label className="es-check-row">
                        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
                        <span>Active (visible to students)</span>
                      </label>
                    </div>
                  </div>

                  <div className="es-form-foot" style={{ justifyContent: "space-between" }}>
                    <Link href="/teacher" className="es-btn es-btn--secondary">
                      Cancel
                    </Link>
                    <button type="submit" className="es-btn es-btn--primary" disabled={submitting}>
                      <CtIco name="i-plus" className="ct-ico--sm" />
                      {submitting ? "Creating Exam..." : "Create Exam & Configure Sections"}
                    </button>
                  </div>
                </form>
              </div>
            </section>

            {/* Right Rail: Live Audience Visibility Preview & 3-Step Workflow (Exact Offline Parity) */}
            <aside style={{ display: "grid", gap: 16, alignContent: "start" }}>
              <section className="es-card">
                <div className="es-card__head">
                  <div className="es-card__title">
                    <CtIco name="i-eye" className="ct-ico--sm" />
                    <h2>Audience Preview</h2>
                  </div>
                  <span className="stat-chip">{active ? "Live" : "Draft"}</span>
                </div>
                <div className="es-card__body" style={{ display: "grid", gap: 10 }}>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "var(--ct-ink)" }}>
                    {name.trim() || "Untitled Examination"}
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    <span className="stat-chip">{targetClass || "No class"}</span>
                    <span className="stat-chip">{specialisation || "General"}</span>
                    <span className="stat-chip">{formatSubjectTag(subjectTag) || "GENERAL"}</span>
                    <span className="stat-chip">{duration || 60} min</span>
                    <span className="stat-chip">Calc: {calcLabel}</span>
                  </div>
                  <p style={{ margin: 0, fontSize: 12.5, color: "var(--ct-ink-2)", lineHeight: 1.55 }}>
                    {active
                      ? "Students in the selected class and specialisation will see this paper immediately."
                      : "Saved as draft until you finish adding sections and questions, then activate."}
                  </p>
                </div>
              </section>

              <section className="es-card">
                <div className="es-card__head">
                  <div className="es-card__title">
                    <CtIco name="i-layers" className="ct-ico--sm" />
                    <h2>Authoring Workflow</h2>
                  </div>
                </div>
                <div className="es-card__body">
                  <ol style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 9, fontSize: 13, color: "var(--ct-ink-2)" }}>
                    <li>
                      <strong style={{ color: "var(--ct-ink)" }}>Configure exam metadata</strong> and auto-provision your first ready section.
                    </li>
                    <li>
                      <strong style={{ color: "var(--ct-ink)" }}>Manage sections &amp; passages</strong> with per-section randomization and question caps.
                    </li>
                    <li>
                      <strong style={{ color: "var(--ct-ink)" }}>Author or CSV-import questions</strong> with KaTeX math, chemistry, and diagrams.
                    </li>
                  </ol>
                </div>
              </section>
            </aside>
          </div>
        </div>
      </TeacherShell>
    </div>
  );
}
