"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { CtIco } from "@/components/portal/CtIco";
import { OfflineSchoolMeta, showCtToast, TeacherShell } from "@/components/portal/OfflineShell";
import { PortalConfirmModal } from "@/components/portal/PortalConfirmModal";

interface SectionRow {
  local_id: number;
  section_name: string;
  questions_to_show: number;
  randomize: boolean;
  section_order: number;
  active: boolean;
  question_count: number;
  group_count?: number;
}

interface SectionDraft {
  section_name: string;
  questions_to_show: number;
  randomize: boolean;
}

function formatSubjectTag(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/\s+/g, "_")
    .replace(/[^A-Z0-9_]/g, "")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

export default function TeacherExamSettingsPage() {
  const params = useParams();
  const router = useRouter();
  const examId = Number(params?.examId || 0);

  const [school, setSchool] = useState<OfflineSchoolMeta | null>(null);
  const [teacherName, setTeacherName] = useState("Teacher");
  const [classes, setClasses] = useState<string[]>([]);
  const [specByClass, setSpecByClass] = useState<Record<string, string[]>>({});
  const [subjects, setSubjects] = useState<Array<{ local_id: number; name: string; code: string; department: string }>>([]);
  const [archivedSubject, setArchivedSubject] = useState<{ local_id: number; name: string; code: string; department: string } | null>(null);
  const [schoolPolicy, setSchoolPolicy] = useState({ max_warnings: 5, anti_cheating_profile: "medium" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // General Settings form fields (exact offline parity)
  const [name, setName] = useState("");
  const [examClass, setExamClass] = useState("");
  const [specialisation, setSpecialisation] = useState("General");
  const [subjectTag, setSubjectTag] = useState("General");
  const [duration, setDuration] = useState(60);
  const [calculatorType, setCalculatorType] = useState<"none" | "simple" | "advanced">("none");
  const [active, setActive] = useState(false);
  const [resultsReleased, setResultsReleased] = useState(true);
  const [difficultyBalanceMode, setDifficultyBalanceMode] = useState<"balanced_auto" | "custom_mix" | "off">("balanced_auto");
  const [mixEasy, setMixEasy] = useState(30);
  const [mixMedium, setMixMedium] = useState(50);
  const [mixHard, setMixHard] = useState(20);

  // Sections accordion state
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [sectionDrafts, setSectionDrafts] = useState<Record<number, SectionDraft>>({});
  const [busySectionId, setBusySectionId] = useState<number | null>(null);

  // Add Section composer bar
  const [newSecName, setNewSecName] = useState("");
  const [newSecShow, setNewSecShow] = useState(0);
  const [newSecRand, setNewSecRand] = useState<"1" | "0">("1");
  const [addingSection, setAddingSection] = useState(false);

  // Monochrome Delete Confirmation Modal
  const [pendingDeleteSection, setPendingDeleteSection] = useState<SectionRow | null>(null);
  const [deletingSection, setDeletingSection] = useState(false);

  const syncDraftsFromSections = (list: SectionRow[]) => {
    const next: Record<number, SectionDraft> = {};
    for (const s of list) {
      next[s.local_id] = {
        section_name: s.section_name,
        questions_to_show: Number(s.questions_to_show || 0),
        randomize: Boolean(s.randomize),
      };
    }
    setSectionDrafts(next);
  };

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
      if (detail.ok && detail.exam) {
        const ex = detail.exam;
        setName(ex.name || "");
        setExamClass(ex.exam_class || "");
        setSpecialisation(ex.specialisation || "General");
        setSubjectTag(ex.subject_tag || "General");
        if (Array.isArray(detail.subjects)) setSubjects(detail.subjects);
        setArchivedSubject(detail.current_archived_subject || null);
        setDuration(Number(ex.duration || 60));
        const calc = String(ex.calculator_type || "none").toLowerCase();
        setCalculatorType(
          calc === "simple" || calc === "basic"
            ? "simple"
            : calc === "advanced" || calc === "scientific"
            ? "advanced"
            : "none"
        );
        setActive(Boolean(ex.active));
        setResultsReleased(Boolean(ex.results_released ?? true));
        const dm = String(ex.difficulty_balance_mode || "balanced_auto");
        setDifficultyBalanceMode(dm === "custom_mix" || dm === "off" ? dm : "balanced_auto");
        setMixEasy(Number(ex.difficulty_mix_easy ?? 30));
        setMixMedium(Number(ex.difficulty_mix_medium ?? 50));
        setMixHard(Number(ex.difficulty_mix_hard ?? 20));
        setClasses(detail.classes || []);
        setSpecByClass(detail.specialisations_by_class || {});
        if (detail.school_policy) {
          setSchoolPolicy({
            max_warnings: Number(detail.school_policy.max_warnings || 5),
            anti_cheating_profile: String(detail.school_policy.anti_cheating_profile || "medium"),
          });
        }
        const secs: SectionRow[] = (detail.sections || []).map((s: SectionRow) => ({
          ...s,
          local_id: Number(s.local_id),
          questions_to_show: Number(s.questions_to_show || 0),
          randomize: Boolean(s.randomize),
          active: s.active !== false,
          question_count: Number(s.question_count || 0),
          group_count: Number(s.group_count || 0),
        }));
        setSections(secs);
        syncDraftsFromSections(secs);
        setExpandedId((prev) => (prev && secs.some((s) => s.local_id === prev) ? prev : secs[0]?.local_id ?? null));
      }
    } finally {
      setLoading(false);
    }
  }, [examId, router]);

  useEffect(() => {
    if (examId) void loadAll();
  }, [examId, loadAll]);

  const availableSpecs = useMemo(() => {
    const list = examClass && specByClass[examClass] ? specByClass[examClass] : ["General"];
    const set = new Set<string>(list.length ? list : ["General"]);
    if (specialisation) set.add(specialisation);
    return Array.from(set);
  }, [examClass, specByClass, specialisation]);

  const handleClassChange = (nextClass: string) => {
    setExamClass(nextClass);
    const list = specByClass[nextClass];
    const nextSpecs = Array.isArray(list) && list.length ? list : ["General"];
    if (!nextSpecs.includes(specialisation)) {
      setSpecialisation(nextSpecs[0]);
    }
  };

  const saveGeneralSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const cleanSubj = subjectTag.trim() || "General";
      setSubjectTag(cleanSubj);
      const res = await fetch(`/api/v1/portal/exams/${examId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "update_settings",
          name: name.trim(),
          exam_class: examClass,
          specialisation: specialisation || "General",
          subject_tag: cleanSubj,
          duration: Math.max(1, Number(duration || 60)),
          calculator_type: calculatorType,
          active,
          results_released: resultsReleased,
          difficulty_balance_mode: difficultyBalanceMode,
          difficulty_mix_easy: mixEasy,
          difficulty_mix_medium: mixMedium,
          difficulty_mix_hard: mixHard,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        showCtToast(json.message || "Exam settings saved.", "ok");
      } else {
        showCtToast(json.message || "Could not save settings.", "bad");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAddSection = async () => {
    if (!newSecName.trim()) {
      showCtToast("Please enter a section name.", "bad");
      return;
    }
    setAddingSection(true);
    try {
      const res = await fetch(`/api/v1/portal/exams/${examId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "add_section",
          section_name: newSecName.trim(),
          questions_to_show: Math.max(0, Number(newSecShow || 0)),
          randomize: newSecRand === "1",
        }),
      });
      const json = await res.json();
      if (json.ok && json.section) {
        const added: SectionRow = {
          ...json.section,
          local_id: Number(json.section.local_id),
          questions_to_show: Number(json.section.questions_to_show || 0),
          randomize: Boolean(json.section.randomize),
          active: true,
          question_count: 0,
          group_count: 0,
        };
        setSections((prev) => [...prev, added]);
        setSectionDrafts((prev) => ({
          ...prev,
          [added.local_id]: {
            section_name: added.section_name,
            questions_to_show: added.questions_to_show,
            randomize: added.randomize,
          },
        }));
        setExpandedId(added.local_id);
        setNewSecName("");
        setNewSecShow(0);
        setNewSecRand("1");
        showCtToast(json.message || "Section added.", "ok");
      } else {
        showCtToast(json.message || "Could not add section.", "bad");
      }
    } finally {
      setAddingSection(false);
    }
  };

  const handleUpdateSection = async (secId: number) => {
    const draft = sectionDrafts[secId];
    if (!draft || !draft.section_name.trim()) {
      showCtToast("Please enter a section name.", "bad");
      return;
    }
    setBusySectionId(secId);
    try {
      const res = await fetch(`/api/v1/portal/exams/${examId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action: "update_section",
          section_local_id: secId,
          section_name: draft.section_name.trim(),
          questions_to_show: Math.max(0, Number(draft.questions_to_show || 0)),
          randomize: draft.randomize,
        }),
      });
      const json = await res.json();
      if (json.ok) {
        setSections((prev) =>
          prev.map((s) =>
            s.local_id === secId
              ? {
                  ...s,
                  section_name: draft.section_name.trim(),
                  questions_to_show: Math.max(0, Number(draft.questions_to_show || 0)),
                  randomize: draft.randomize,
                }
              : s
          )
        );
        showCtToast(json.message || "Section updated.", "ok");
      } else {
        showCtToast(json.message || "Could not update section.", "bad");
      }
    } finally {
      setBusySectionId(null);
    }
  };

  const handleToggleSectionActive = async (secId: number) => {
    setBusySectionId(secId);
    try {
      const res = await fetch(`/api/v1/portal/exams/${examId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "toggle_section_active", section_local_id: secId }),
      });
      const json = await res.json();
      if (json.ok) {
        const nextActive = Boolean(json.active);
        setSections((prev) => prev.map((s) => (s.local_id === secId ? { ...s, active: nextActive } : s)));
        showCtToast(json.message || "Section status updated.", "ok");
      } else {
        showCtToast(json.message || "Could not update section.", "bad");
      }
    } finally {
      setBusySectionId(null);
    }
  };

  const confirmDeleteSection = async () => {
    if (!pendingDeleteSection) return;
    const targetId = pendingDeleteSection.local_id;
    setDeletingSection(true);
    try {
      const res = await fetch(`/api/v1/portal/exams/${examId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "delete_section", section_local_id: targetId }),
      });
      const json = await res.json();
      if (json.ok) {
        setPendingDeleteSection(null);
        setSections((prev) => prev.filter((s) => s.local_id !== targetId));
        if (expandedId === targetId) setExpandedId(null);
        showCtToast(json.message || "Section deleted.", "ok");
      } else {
        showCtToast(json.message || "Failed to delete section.", "bad");
      }
    } finally {
      setDeletingSection(false);
    }
  };

  return (
    <div className="ct-app tc-studio">
      <TeacherShell active="control" crumb="Exam Settings" school={school} username={teacherName}>
        <div className="es-wrap">
          <header className="es-head">
            <div className="es-head__copy">
              <span className="es-head__eyebrow">Exam Configuration</span>
              <h1>{name || "Exam Settings"}</h1>
              <p>Manage paper settings, sections, randomization, and question groups</p>
            </div>
            <div className="es-head__actions">
              <Link href={`/teacher/exam/${examId}/analytics`} className="es-btn es-btn--secondary">
                <CtIco name="i-chart" className="ct-ico--sm" />
                Analytics
              </Link>
              <Link href="/teacher/exams-management" className="es-btn es-btn--secondary">
                <CtIco name="i-sliders" className="ct-ico--sm" />
                Control Center
              </Link>
              <Link href="/teacher" className="es-btn es-btn--secondary">
                <CtIco name="i-arrow-left" className="ct-ico--sm" />
                Back to Dashboard
              </Link>
            </div>
          </header>

          {loading ? (
            <section className="es-card">
              <div className="es-card__body" style={{ textAlign: "center", color: "var(--ct-ink-3)", padding: 40 }}>
                Loading exam configuration...
              </div>
            </section>
          ) : (
            <>
              {/* Card 1: General Settings (Exact Clone of Offline teacher_exam_settings.html, zero Smart Override, zero gradients) */}
              <section className="es-card">
                <div className="es-card__head">
                  <div className="es-card__title">
                    <CtIco name="i-settings" className="ct-ico--sm" />
                    <h2>General Settings</h2>
                  </div>
                  <span className="es-card__meta">Exam #{examId}</span>
                </div>
                <div className="es-card__body">
                  <form onSubmit={saveGeneralSettings}>
                    <div className="es-grid-2">
                      <div className="es-field">
                        <label className="es-label" htmlFor="examNameInput">Exam Name</label>
                        <input
                          id="examNameInput"
                          type="text"
                          className="es-input"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="e.g., Mathematics Final Exam"
                          required
                        />
                      </div>
                      <div className="es-field">
                        <label className="es-label" htmlFor="targetClass">Target Class</label>
                        <select
                          id="targetClass"
                          className="es-input"
                          value={examClass}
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
                        <label className="es-label" htmlFor="durationInput">Duration (min)</label>
                        <input
                          id="durationInput"
                          type="number"
                          className="es-input tc-mono"
                          value={duration}
                          min={1}
                          max={360}
                          onChange={(e) => setDuration(Number(e.target.value))}
                          required
                        />
                      </div>
                      <div className="es-field">
                        <label className="es-label" htmlFor="specialisationTag">Specialisation</label>
                        <select
                          id="specialisationTag"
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
                        <span className="es-hint">Only specialisations assigned to you</span>
                      </div>
                      <div className="es-field">
                        <label className="es-label" htmlFor="subjectTag">Registered Subject</label>
                        <select
                          id="subjectTag"
                          className="es-input"
                          value={subjectTag}
                          onChange={(e) => setSubjectTag(e.target.value)}
                          required
                        >
                          {archivedSubject && (
                            <option value={archivedSubject.name}>
                              {archivedSubject.name} (Archived)
                            </option>
                          )}
                          {subjects.length > 0 ? (
                            subjects.map((s) => (
                              <option key={s.local_id} value={s.name}>
                                {s.name} ({s.code}) · {s.department}
                              </option>
                            ))
                          ) : (
                            <option value={subjectTag || "General"}>{subjectTag || "General"}</option>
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
                          Max {schoolPolicy.max_warnings} violations managed in School Settings
                        </span>
                      </div>
                      <div className="es-field">
                        <label className="es-label" htmlFor="calcTypeSelect">Calculator</label>
                        <select
                          id="calcTypeSelect"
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

                    <div style={{ marginTop: 14 }}>
                      <label className="es-check-row" style={{ maxWidth: 420 }}>
                        <input
                          type="checkbox"
                          checked={resultsReleased}
                          onChange={(e) => setResultsReleased(e.target.checked)}
                        />
                        <span>Release results immediately after submission</span>
                      </label>
                    </div>

                    <div
                      style={{
                        marginTop: 18,
                        padding: "14px 16px",
                        border: "1px solid var(--ct-line)",
                        borderRadius: 14,
                        background: "var(--ct-well)",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
                        <span className="es-label" style={{ margin: 0 }}>Fair Difficulty Distribution (Teacher Only)</span>
                        <span className="es-hint" style={{ margin: 0 }}>Balances Easy, Medium, and Hard questions fairly per student without showing difficulty labels.</span>
                      </div>
                      <div className="es-grid-3" style={{ alignItems: "end" }}>
                        <div className="es-field">
                          <label className="es-label" htmlFor="onlineDiffMode">Balancing Mode</label>
                          <select
                            id="onlineDiffMode"
                            className="es-input"
                            value={difficultyBalanceMode}
                            onChange={(e) => setDifficultyBalanceMode(e.target.value as "balanced_auto" | "custom_mix" | "off")}
                          >
                            <option value="balanced_auto">Auto-Proportional Balance (Recommended)</option>
                            <option value="custom_mix">Custom Easy / Medium / Hard % Mix</option>
                            <option value="off">Off (Plain Random Shuffle)</option>
                          </select>
                        </div>
                        {difficultyBalanceMode === "custom_mix" && (
                          <div style={{ gridColumn: "span 2", display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
                            <div className="es-field">
                              <label className="es-label" htmlFor="onlineMixEasy">Easy %</label>
                              <input id="onlineMixEasy" type="number" min={0} max={100} className="es-input" value={mixEasy} onChange={(e) => setMixEasy(Number(e.target.value))} />
                            </div>
                            <div className="es-field">
                              <label className="es-label" htmlFor="onlineMixMed">Medium %</label>
                              <input id="onlineMixMed" type="number" min={0} max={100} className="es-input" value={mixMedium} onChange={(e) => setMixMedium(Number(e.target.value))} />
                            </div>
                            <div className="es-field">
                              <label className="es-label" htmlFor="onlineMixHard">Hard %</label>
                              <input id="onlineMixHard" type="number" min={0} max={100} className="es-input" value={mixHard} onChange={(e) => setMixHard(Number(e.target.value))} />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="es-form-foot">
                      <button type="submit" className="es-btn es-btn--primary" disabled={saving}>
                        <CtIco name="i-save" className="ct-ico--sm" />
                        {saving ? "Saving..." : "Save Settings"}
                      </button>
                    </div>
                  </form>
                </div>
              </section>

              {/* Card 2: Exam Sections Accordion (Exact Clone of Offline teacher_exam_settings.html) */}
              <section className="es-card">
                <div className="es-card__head">
                  <div className="es-card__title">
                    <CtIco name="i-layers" className="ct-ico--sm" />
                    <h2>Exam Sections</h2>
                  </div>
                  <span className="es-card__meta">
                    {sections.length} {sections.length === 1 ? "section" : "sections"}
                  </span>
                </div>
                <div className="es-card__body">
                  {/* Inline Add Section Composer Bar (.es-add-bar) */}
                  <div className="es-add-bar">
                    <div className="es-field">
                      <label className="es-label" htmlFor="newSectionName">Section Name</label>
                      <input
                        id="newSectionName"
                        type="text"
                        className="es-input"
                        placeholder="e.g., Comprehension, Algebra"
                        value={newSecName}
                        onChange={(e) => setNewSecName(e.target.value)}
                      />
                    </div>
                    <div className="es-field">
                      <label className="es-label" htmlFor="newQuestionsToShow">Questions to Show</label>
                      <input
                        id="newQuestionsToShow"
                        type="number"
                        className="es-input tc-mono"
                        placeholder="0 = All"
                        value={newSecShow}
                        min={0}
                        onChange={(e) => setNewSecShow(Number(e.target.value))}
                      />
                    </div>
                    <div className="es-field">
                      <label className="es-label" htmlFor="newRandomize">Randomize Order</label>
                      <select
                        id="newRandomize"
                        className="es-input"
                        value={newSecRand}
                        onChange={(e) => setNewSecRand(e.target.value as "1" | "0")}
                      >
                        <option value="1">Yes, Randomize</option>
                        <option value="0">No, Keep Order</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      className="es-btn es-btn--primary"
                      disabled={addingSection}
                      onClick={() => void handleAddSection()}
                    >
                      <CtIco name="i-plus" className="ct-ico--xs" />
                      {addingSection ? "Adding..." : "Add Section"}
                    </button>
                  </div>

                  {/* Sections Accordion List */}
                  <div className="sections-list">
                    {sections.length === 0 ? (
                      <div className="empty-sections">
                        <CtIco name="i-layers" className="ct-ico--lg" />
                        <h4>No Sections Created Yet</h4>
                        <p>Add your first section above to start adding questions</p>
                      </div>
                    ) : (
                      sections.map((section) => {
                        const isExpanded = expandedId === section.local_id;
                        const draft = sectionDrafts[section.local_id] || {
                          section_name: section.section_name,
                          questions_to_show: section.questions_to_show,
                          randomize: section.randomize,
                        };
                        const isBusy = busySectionId === section.local_id;
                        return (
                          <div
                            key={section.local_id}
                            className={`section-card${!section.active ? " deactivated" : ""}${isExpanded ? " expanded" : ""}`}
                          >
                            <div
                              className="section-header"
                              onClick={() => setExpandedId((cur) => (cur === section.local_id ? null : section.local_id))}
                            >
                              <div className="section-title">
                                <CtIco name="i-folder" className="ct-ico--sm" />
                                <h4>{section.section_name}</h4>
                              </div>
                              <div className="section-stats">
                                {!section.active && <span className="stat-chip deactivated-badge">Deactivated</span>}
                                <span className="stat-chip">{section.question_count} Questions</span>
                                <span className="stat-chip">
                                  Showing: {section.questions_to_show > 0 ? section.questions_to_show : "All"}
                                </span>
                                <span className="stat-chip">Randomize: {section.randomize ? "Yes" : "No"}</span>
                              </div>
                              <div className="section-toggle" aria-hidden="true">
                                <CtIco name="i-chev-down" className="ct-ico--xs" />
                              </div>
                            </div>

                            {isExpanded && (
                              <div className="section-body">
                                <div className="edit-section-form">
                                  <div className="edit-section-grid">
                                    <div className="es-field">
                                      <label className="es-label">Section Name</label>
                                      <input
                                        type="text"
                                        className="es-input"
                                        value={draft.section_name}
                                        onChange={(e) =>
                                          setSectionDrafts((prev) => ({
                                            ...prev,
                                            [section.local_id]: { ...draft, section_name: e.target.value },
                                          }))
                                        }
                                      />
                                    </div>
                                    <div className="es-field">
                                      <label className="es-label">Questions to Show</label>
                                      <input
                                        type="number"
                                        className="es-input tc-mono"
                                        min={0}
                                        value={draft.questions_to_show}
                                        onChange={(e) =>
                                          setSectionDrafts((prev) => ({
                                            ...prev,
                                            [section.local_id]: {
                                              ...draft,
                                              questions_to_show: Number(e.target.value),
                                            },
                                          }))
                                        }
                                      />
                                    </div>
                                    <div className="es-field">
                                      <label className="es-label">Randomize Order</label>
                                      <select
                                        className="es-input"
                                        value={draft.randomize ? "1" : "0"}
                                        onChange={(e) =>
                                          setSectionDrafts((prev) => ({
                                            ...prev,
                                            [section.local_id]: {
                                              ...draft,
                                              randomize: e.target.value === "1",
                                            },
                                          }))
                                        }
                                      >
                                        <option value="1">Yes, Randomize</option>
                                        <option value="0">No, Keep Order</option>
                                      </select>
                                    </div>
                                    <button
                                      type="button"
                                      className="es-btn es-btn--primary"
                                      disabled={isBusy}
                                      onClick={() => void handleUpdateSection(section.local_id)}
                                    >
                                      <CtIco name="i-save" className="ct-ico--xs" />
                                      {isBusy ? "Saving..." : "Update"}
                                    </button>
                                  </div>
                                </div>

                                <div className="section-actions">
                                  <button
                                    type="button"
                                    className="es-btn es-btn--subtle"
                                    disabled={isBusy}
                                    onClick={() => void handleToggleSectionActive(section.local_id)}
                                  >
                                    <CtIco name={section.active ? "i-pause" : "i-check-circle"} className="ct-ico--xs" />
                                    {section.active ? "Deactivate Section" : "Activate Section"}
                                  </button>
                                  <div className="section-actions__right">
                                    <Link
                                      href={`/teacher/exam/${examId}/questions?section=${section.local_id}`}
                                      className="es-btn es-btn--primary"
                                    >
                                      <CtIco name="i-plus" className="ct-ico--xs" />
                                      Manage Questions
                                    </Link>
                                    <Link
                                      href={`/teacher/exam/${examId}/groups?section=${section.local_id}`}
                                      className="es-btn es-btn--secondary"
                                    >
                                      <CtIco name="i-layers" className="ct-ico--xs" />
                                      Question Groups
                                      {section.group_count ? ` (${section.group_count})` : ""}
                                    </Link>
                                    <button
                                      type="button"
                                      className="es-btn es-btn--danger"
                                      disabled={isBusy}
                                      onClick={() => setPendingDeleteSection(section)}
                                    >
                                      <CtIco name="i-trash" className="ct-ico--xs" />
                                      Delete Section
                                    </button>
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </section>
            </>
          )}
        </div>

        <PortalConfirmModal
          open={Boolean(pendingDeleteSection)}
          title="Delete section"
          subtitle="This permanently removes the section and its questions"
          targetLabel={pendingDeleteSection?.section_name || "Section"}
          points={[
            "All questions in this section will be deleted.",
            "All attached reading passage groups will be removed.",
            "This action cannot be undone.",
          ]}
          confirmLabel="Delete Section"
          busy={deletingSection}
          onCancel={() => setPendingDeleteSection(null)}
          onConfirm={() => void confirmDeleteSection()}
        />
      </TeacherShell>
    </div>
  );
}
