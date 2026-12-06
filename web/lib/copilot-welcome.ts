/**
 * Dynamic Time-of-Day & Page-Aware AI Welcome Personalizer (Online Cloud Portal + Offline Cloud-Lease Relay).
 *
 * Security & quota invariants:
 * - Zero student PII ever leaves the DB (only aggregate counts, exam titles, actor role/subjects, and recent thread titles).
 * - 15-minute TTL cache keyed by (actorKey, stateFingerprint) + 90-second refresh throttle + dedicated 12/hr rate bucket.
 * - Strict sanitization strips third-party AI vendor names, long dashes, unallowlisted icons, and Admin-only starters for Teachers.
 * - Never blocks or throws on AI timeout (4.5s): falls back seamlessly to deterministic time-of-day + live-state generator.
 */

import crypto from "crypto";
import { getSql } from "./db";
import { AiProviderSpec } from "./ai-question-parser";
import { sanitizeCopilotMarkdown } from "./copilot-agent-prompt";
import { isAdminForbiddenSuggestion } from "./copilot-schemas";
import { PortalActor, buildPortalActorProfile } from "./copilot-tools";

export const ALLOWED_STARTER_ICONS = [
  "spark",
  "shield",
  "users",
  "edit",
  "clock",
  "chart",
  "bolt",
  "check",
  "layers",
] as const;

export type StarterIcon = (typeof ALLOWED_STARTER_ICONS)[number];

export interface WelcomeStarter {
  icon: StarterIcon;
  label: string;
  prompt: string;
}

export interface WelcomePayload {
  ok: true;
  greeting_lead: string;
  greeting_name: string;
  starters: WelcomeStarter[];
  source: "ai" | "local";
  cached: boolean;
}

export interface WelcomeSnapshot {
  role: "teacher" | "admin";
  display_name: string;
  local_hour: number;
  time_bucket: string;
  page_type: string;
  current_exam_name: string;
  subjects: string[];
  assigned_classes: string[];
  total_exams: number;
  active_exams: number;
  active_exam_names: string[];
  empty_exams: string[];
  live_attempts_count: number;
  paused_attempts_count: number;
  unreleased_exams: string[];
  pending_approvals_count: number;
  recent_thread_titles: string[];
}

const ALLOWED_ICON_SET = new Set<string>(ALLOWED_STARTER_ICONS);
const ADMIN_ONLY_STARTER_RE =
  /\b(?:pending\s+students?|pending\s+approvals?|approve\s+(?:all\s+)?(?:pending\s+)?students?|audit\s+logs?|all\s+teachers|teacher\s+workload|add\s+(?:a\s+)?teachers?|add\s+(?:a\s+)?students?|promote\s+students?|school\s+settings|online\s+portal|deactivate\s+exams?|reset\s+(?:student\s+)?attempts?|delete\s+class(?:es)?)\b/i;

const CACHE_TTL_MS = 15 * 60 * 1000;
const REFRESH_THROTTLE_MS = 90 * 1000;
const AI_TIMEOUT_MS = 4500;

const _welcomeCache = new Map<string, { expiresAt: number; payload: WelcomePayload }>();
const _lastRefreshAt = new Map<string, number>();
const _rotationCounter = new Map<string, number>();

const TIME_GREETINGS: Record<string, string[]> = {
  early_bird: ["Early bird mode,", "Fresh morning start,", "Up before the bell,", "Good morning,"],
  morning: ["Good morning,", "Morning focus,", "Ready for today,", "What can I help with,"],
  afternoon: ["Good afternoon,", "Afternoon check-in,", "How can I help,", "Midday momentum,"],
  evening: ["Good evening,", "Evening prep,", "Wrapping up today,", "Planning ahead,"],
  late_night: ["Burning the midnight oil,", "Late-night prep,", "Quiet hours focus,", "Still at it,"],
};

const WELCOME_SYSTEM_PROMPT = [
  "You craft short, warm, personalized welcome headers and 4 smart starter actions for a school Teacher or Administrator opening CogniTara CBT Copilot.",
  "Return ONLY valid JSON (no markdown fences, no commentary) with this exact shape:",
  '{"greeting_lead":"<2-5 word greeting ending with comma or nothing, e.g. Good afternoon,>","starters":[{"icon":"<one of: spark,shield,users,edit,clock,chart,bolt,check,layers>","label":"<concise 2-6 word button label>","prompt":"<complete self-contained action prompt>"}]}',
  "Rules:",
  "1. Vary greeting_lead naturally using local_hour and time_bucket (e.g. 'Early bird mode,', 'Good afternoon,', 'Evening prep,'). Do NOT include the user's name inside greeting_lead.",
  "2. Generate 3 or 4 starters tailored to the user's CURRENT live needs.",
  "3. STRICT RBAC: If role is 'teacher', NEVER suggest Admin-only tasks (pending student approvals, audit logs, teacher lists, school settings, promoting students, Common Entrance, or deactivating exams). If role is 'admin', NEVER suggest creating regular class exams, drafting regular class quizzes, report-card remarks, parent progress briefs, or remediation quizzes - Admins author Common Entrance exams ONLY and oversee school operations.",
  "4. Never mention any AI vendor names. Never use long dashes (em-dash or en-dash); use commas or ASCII hyphens.",
  "5. Keep each starter label <= 44 characters and each prompt <= 150 characters.",
].join("\n");

export function getTimeBucket(localHour: number): string {
  const h = ((Math.floor(Number(localHour) || 0) % 24) + 24) % 24;
  if (h >= 4 && h <= 7) return "early_bird";
  if (h >= 8 && h <= 11) return "morning";
  if (h >= 12 && h <= 16) return "afternoon";
  if (h >= 17 && h <= 20) return "evening";
  return "late_night";
}

export function sanitizeRelayedWelcomeSnapshot(raw: unknown): WelcomeSnapshot | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const role: "teacher" | "admin" = String(r.role || "").toLowerCase() === "admin" ? "admin" : "teacher";
  const localHour = ((Math.floor(Number(r.local_hour ?? 12) || 0) % 24) + 24) % 24;
  const pageType = String(r.page_type || "dashboard").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 32) || "dashboard";
  const strArr = (v: unknown, maxItems: number, maxLen: number) =>
    Array.isArray(v)
      ? v
          .map((x) => String(x || "").trim().slice(0, maxLen))
          .filter(Boolean)
          .slice(0, maxItems)
      : [];
  return {
    role,
    display_name: String(r.display_name || (role === "admin" ? "Administrator" : "Teacher")).trim().slice(0, 60),
    local_hour: localHour,
    time_bucket: getTimeBucket(localHour),
    page_type: pageType,
    current_exam_name: String(r.current_exam_name || "").trim().slice(0, 80),
    subjects: strArr(r.subjects, 4, 40),
    assigned_classes: strArr(r.assigned_classes, 6, 32),
    total_exams: Math.max(0, Math.min(500, Math.floor(Number(r.total_exams || 0) || 0))),
    active_exams: Math.max(0, Math.min(500, Math.floor(Number(r.active_exams || 0) || 0))),
    active_exam_names: strArr(r.active_exam_names, 2, 70),
    empty_exams: strArr(r.empty_exams, 3, 70),
    live_attempts_count: Math.max(0, Math.min(10000, Math.floor(Number(r.live_attempts_count || 0) || 0))),
    paused_attempts_count: Math.max(0, Math.min(10000, Math.floor(Number(r.paused_attempts_count || 0) || 0))),
    unreleased_exams: strArr(r.unreleased_exams, 2, 70),
    pending_approvals_count: role === "admin" ? Math.max(0, Math.min(10000, Math.floor(Number(r.pending_approvals_count || 0) || 0))) : 0,
    recent_thread_titles: strArr(r.recent_thread_titles, 3, 60),
  };
}

function stateFingerprint(snapshot: WelcomeSnapshot): string {
  const payload = JSON.stringify({
    r: snapshot.role,
    tb: snapshot.time_bucket,
    pt: snapshot.page_type,
    ex: snapshot.current_exam_name,
    te: snapshot.total_exams,
    ae: snapshot.active_exams,
    ee: snapshot.empty_exams,
    la: snapshot.live_attempts_count,
    ue: snapshot.unreleased_exams,
    pa: snapshot.pending_approvals_count,
  });
  return crypto.createHash("sha256").update(payload).digest("hex").slice(0, 16);
}

const WELCOME_VENDOR_RE =
  /\b(?:google\s+gemini|gemini(?:\s+\d+(?:\.\d+)*)?|nvidia(?:\s*nim)?|openrouter|groq|openai|meta\s+llama|llama\s*\d*|nemotron|anthropic|claude)\b/gi;

function scrubWelcomeText(raw: string): string {
  return sanitizeCopilotMarkdown(String(raw || ""))
    .replace(WELCOME_VENDOR_RE, "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/^[\s,;:.\-]+/, "")
    .trim();
}

function cleanGreetingLead(raw: string, displayName: string, fallback: string): string {
  let s = scrubWelcomeText(raw);
  if (displayName) {
    const escaped = displayName.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    s = s.replace(new RegExp(`[,\\s]*${escaped}[!\\.\\s]*$`, "i"), "").trim();
  }
  s = s.slice(0, 52).trim();
  return s.length >= 3 ? s : fallback;
}

export function buildDeterministicWelcome(snapshot: WelcomeSnapshot, rotationIdx = 0): WelcomePayload {
  const isAdmin = snapshot.role === "admin";
  const leads = TIME_GREETINGS[snapshot.time_bucket] || TIME_GREETINGS.morning;
  const greetingLead = leads[Math.abs(rotationIdx) % leads.length];
  const greetingName = scrubWelcomeText(snapshot.display_name || "") || (isAdmin ? "Administrator" : "Teacher");

  const techRe = /^(?:ce_|test_|tmp_|debug_|sample_)/i;
  const rawEmpty = Array.isArray(snapshot.empty_exams) ? snapshot.empty_exams.map((s) => String(s || "").trim()).filter(Boolean) : [];
  const rawUnreleased = Array.isArray(snapshot.unreleased_exams) ? snapshot.unreleased_exams.map((s) => String(s || "").trim()).filter(Boolean) : [];
  const rawActive = Array.isArray(snapshot.active_exam_names) ? snapshot.active_exam_names.map((s) => String(s || "").trim()).filter(Boolean) : [];
  const hasRealAny = [...rawEmpty, ...rawUnreleased, ...rawActive].some((n) => !techRe.test(n));
  const emptyExams = hasRealAny ? rawEmpty.filter((n) => !techRe.test(n)) : rawEmpty;
  const unreleasedExams = hasRealAny ? rawUnreleased.filter((n) => !techRe.test(n)) : rawUnreleased;
  const activeExamNames = hasRealAny ? rawActive.filter((n) => !techRe.test(n)) : rawActive;
  const subjects = Array.isArray(snapshot.subjects) ? snapshot.subjects : [];
  const assignedClasses = Array.isArray(snapshot.assigned_classes) ? snapshot.assigned_classes : [];

  const starters: WelcomeStarter[] = [];
  const seen = new Set<string>();

  const add = (icon: string, label: string, prompt: string) => {
    const ic: StarterIcon = ALLOWED_ICON_SET.has(icon) ? (icon as StarterIcon) : "spark";
    const lbl = scrubWelcomeText(label).slice(0, 46);
    const prm = scrubWelcomeText(prompt).slice(0, 160);
    if (!lbl || !prm) return;
    if (!isAdmin && (ADMIN_ONLY_STARTER_RE.test(lbl) || ADMIN_ONLY_STARTER_RE.test(prm))) return;
    if (isAdmin && isAdminForbiddenSuggestion(lbl, prm)) return;
    const key = lbl.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    starters.push({ icon: ic, label: lbl, prompt: prm });
  };

  const curExam = String(snapshot.current_exam_name || "");
  const curStudent = String((snapshot as unknown as Record<string, unknown>).current_student_name || "").trim();
  const curClass = String((snapshot as unknown as Record<string, unknown>).current_class || "").trim();

  if (isAdmin) {
    if (snapshot.page_type === "common_entrance") {
      add("spark", "Draft 10 CE questions", "Generate 10 Common Entrance multiple-choice questions for JSS 1");
      add("chart", "Simulate CE cutoff", "Simulate a 60% vs 70% Common Entrance admission cutoff");
      add("users", "Review CE candidates", "List all Common Entrance candidates and pending admissions");
      add("layers", "Print CE merit list", "Export a printable Common Entrance merit list");
    } else if (snapshot.page_type === "exam_results" || snapshot.page_type === "results" || snapshot.page_type === "exam_analytics" || snapshot.page_type === "analytics") {
      const ref = curExam || "our latest exam";
      add("shield", "Run integrity forensics", `Run exam integrity forensics on ${ref}`);
      add("layers", "Print class broadsheet", `Export a printable class master broadsheet for ${curClass || assignedClasses[0] || "SS 1"}`);
      add("chart", "Compare all classes", "Compare exam performance across all classes");
      add("bolt", "Release pending results", "Show graded exams with withheld results ready for release");
    } else if (snapshot.page_type === "live_support") {
      add("clock", "Monitor live & paused exams", "Show all live in-progress exam attempts, paused timers, and resume requests");
      add("shield", "Check integrity warnings", "Show recent anti-cheat warning logs across active exams");
      add("bolt", "Live CE invigilation", "List Common Entrance candidates currently in progress");
      add("chart", "Executive daily briefing", "Give me today's school-wide daily briefing");
    } else if (snapshot.page_type === "logs") {
      add("shield", "Recent admin audit logs", "Show the latest administrative audit log entries");
      add("clock", "Integrity warning logs", "Show recent anti-cheat warning logs across exams");
      add("check", "Database & cloud health", "Check database health and Online Cloud Portal sync status");
      add("spark", "School operations audit", "Run a 360-degree school operations and readiness audit");
    }

    if (snapshot.pending_approvals_count > 0) {
      const n = snapshot.pending_approvals_count;
      add("users", `Review ${n} pending approval${n === 1 ? "" : "s"}`, "Show pending student registrations ready for approval");
    }
    if (snapshot.live_attempts_count > 0) {
      const n = snapshot.live_attempts_count;
      add("clock", `Monitor ${n} live attempt${n === 1 ? "" : "s"}`, "Check live in-progress exam attempts and any paused students");
    }
    if (unreleasedExams.length) {
      const exU = unreleasedExams[0];
      const shortU = exU.length <= 20 ? exU : `${exU.slice(0, 17).trimEnd()}...`;
      add("bolt", `Release ${shortU} results`, `Release results for ${exU}`);
    }
    if (emptyExams.length) {
      const exE = emptyExams[0];
      const shortE = exE.length <= 20 ? exE : `${exE.slice(0, 17).trimEnd()}...`;
      add("shield", `Audit empty exam ${shortE}`, `Run a pre-exam readiness check on ${exE}`);
    }

    add("shield", "School operations audit", "Run a 360-degree school operations and readiness audit");
    add("chart", "Feature usage insights", "Show our automatic school feature usage insights and unused tools");
    add("layers", "Subject catalog", "List all registered school subjects in our catalog");
    add("users", "CE staff permissions", "List teachers with delegated Common Entrance permissions");
    add("spark", "Principal executive digest", "Give me the Principal executive digest");
    add("edit", "Common Entrance studio", "List all Common Entrance exams and candidate pass rates");
    add("layers", "Teacher coverage matrix", "Analyze class and teacher curriculum coverage across the school");
  } else {
    if (snapshot.page_type === "exam_questions" || snapshot.page_type === "questions") {
      const ref = curExam || "this exam";
      add("check", `Audit ${ref.slice(0, 26)}`, `Audit answer keys and formatting in ${ref}`);
      add("edit", "Remove explanations", `Remove explanations from all questions in ${ref}`);
      add("spark", "Draft 5 new MCQs", `Generate 5 original multiple-choice questions for ${ref}`);
      add("layers", "Export printable paper", `Export printable exam paper for ${ref}`);
    } else if (snapshot.page_type === "import" || snapshot.page_type === "import_exam") {
      add("check", "Verify staged answer keys", "Check all staged questions for answer accuracy and formatting");
      add("layers", "Fix math and LaTeX", "Clean up math formulas with KaTeX across all staged questions");
      add("edit", "Strip numbering", "Remove manual numbering prefixes from all staged questions");
      add("spark", "Draft 5 extra questions", "Generate 5 additional MCQs matching these staged questions");
    } else if (snapshot.page_type === "exam_results" || snapshot.page_type === "results") {
      const ref = curExam || "my latest exam";
      add("shield", "Run Item Doctor", `/doctor on ${ref}`);
      add("edit", "Draft report remarks", `/remarks for top and struggling students in ${ref}`);
      add("layers", "Export marking scheme", `Export printable exam paper with marking scheme for ${ref}`);
      if (unreleasedExams.length) {
        add("bolt", `Release ${unreleasedExams[0].slice(0, 24)} results`, `Release results for ${unreleasedExams[0]}`);
      } else {
        add("users", "Find at-risk students", `Find students who scored below 50% in ${ref}`);
      }
    } else if (snapshot.page_type === "exam_analytics" || snapshot.page_type === "analytics") {
      const ref = curExam || "my latest exam";
      add("shield", "Diagnose weak items", `/doctor on ${ref}`);
      add("chart", "Hardest exam questions", `Which questions were missed most in ${ref}?`);
      add("users", "Find at-risk students", "Find students who scored below 50% or had integrity warnings");
      add("spark", "Compare class averages", "Compare class average scores across my exams");
    } else if (snapshot.page_type === "live_support") {
      add("clock", "Check paused & live exams", "Show all live in-progress exam attempts, paused timers, and resume requests");
      add("shield", "Check integrity warnings", "Show recent warning logs across active exams");
      add("bolt", "Manage active exams", "List currently active exams and live student counts");
      add("chart", "Today's briefing", "Give me today's daily briefing");
    } else if (snapshot.page_type === "student_profile") {
      const stRef = curStudent || "this student";
      add("edit", "Draft report-card remark", `/remarks for ${stRef}`);
      add("chart", "Analyze score trend", `Summarize exam performance and weak topics for ${stRef}`);
      add("spark", "Draft remediation quiz", `Generate 5 targeted practice questions for ${stRef}'s weakest topics`);
      add("users", "Compare class average", "Compare class average scores across my exams");
    } else if (snapshot.page_type === "exam_settings") {
      const ref = curExam || "this exam";
      add("shield", "Run readiness audit", `Run a pre-exam readiness check on ${ref}`);
      add("layers", "Build Bloom's blueprint", `/blueprint for ${ref}`);
      add("edit", "Manage sections", `Show sections for ${ref}`);
      add("bolt", "Duplicate exam", `Duplicate ${ref} for a makeup session`);
    } else if (snapshot.page_type === "class_analytics") {
      const clsRef = curClass || assignedClasses[0] || "my class";
      add("chart", `Summarize ${clsRef.slice(0, 22)}`, `Show class analytics for ${clsRef}`);
      add("users", "Find at-risk students", `Find students scoring below 50% in ${clsRef}`);
      add("spark", "Compare all classes", "Compare exam performance across classes");
      add("edit", "Draft class remarks", `/remarks for students in ${clsRef}`);
    }

    if (snapshot.live_attempts_count > 0) {
      const n = snapshot.live_attempts_count;
      add("clock", `Monitor ${n} live attempt${n === 1 ? "" : "s"}`, "Check live in-progress exam attempts and any paused students");
    }
    if (emptyExams.length) {
      const ex0 = emptyExams[0];
      const shortEx = ex0.length <= 22 ? ex0 : `${ex0.slice(0, 19).trimEnd()}...`;
      add("edit", `Add questions to ${shortEx}`, `Generate 5 original multiple-choice questions for ${ex0}`);
    }
    if (unreleasedExams.length) {
      const exU = unreleasedExams[0];
      const shortU = exU.length <= 20 ? exU : `${exU.slice(0, 17).trimEnd()}...`;
      add("bolt", `Release ${shortU} results`, `Release results for ${exU}`);
    }
    if (activeExamNames.length) {
      const exA = activeExamNames[0];
      const shortA = exA.length <= 22 ? exA : `${exA.slice(0, 19).trimEnd()}...`;
      add("shield", `Check ${shortA} status`, `Summarize live attempts and results for ${exA}`);
    }

    const subj = subjects[0] || "";
    const cls = assignedClasses[0] || "";
    if (subj && cls) {
      add("spark", `Draft ${cls} ${subj} quiz`, `Generate 5 multiple-choice questions on ${subj} for ${cls}`);
    } else if (subj) {
      add("spark", `Draft 5 ${subj} MCQs`, `Generate 5 original ${subj} multiple-choice questions`);
    } else if (cls) {
      add("edit", `Create exam for ${cls}`, `Create a new 30-minute exam for ${cls}`);
    }

    add("chart", "My daily class briefing", "Give me my daily briefing for my assigned classes");
    add("users", "Find at-risk students", "Find at-risk students in my classes who need support");
    add("shield", "Audit exam readiness", "Check which of my exams need questions or fixes before going live");
    add("bolt", "Manage my exams", "Show my exams and which ones are currently active");
  }

  return {
    ok: true,
    greeting_lead: greetingLead,
    greeting_name: greetingName,
    starters: starters.slice(0, 4),
    source: "local",
    cached: false,
  };
}

function parseWelcomeJson(raw: string): Record<string, unknown> | null {
  const cleaned = String(raw || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const m = cleaned.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const parsed = JSON.parse(m[0]);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function sanitizeAiWelcome(rawAi: Record<string, unknown>, snapshot: WelcomeSnapshot, fallback: WelcomePayload): WelcomePayload {
  const isAdmin = snapshot.role === "admin";
  const lead = cleanGreetingLead(String(rawAi.greeting_lead || ""), snapshot.display_name, fallback.greeting_lead);

  const cleaned: WelcomeStarter[] = [];
  const seen = new Set<string>();
  const rawList = Array.isArray(rawAi.starters) ? rawAi.starters : [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const rawIcon = String(obj.icon || "spark").trim().toLowerCase();
    const icon: StarterIcon = ALLOWED_ICON_SET.has(rawIcon) ? (rawIcon as StarterIcon) : "spark";
    const lbl = scrubWelcomeText(String(obj.label || "")).slice(0, 46);
    const prm = scrubWelcomeText(String(obj.prompt || lbl)).slice(0, 160);
    if (!lbl || lbl.length < 3 || !prm) continue;
    if (!isAdmin && (ADMIN_ONLY_STARTER_RE.test(lbl) || ADMIN_ONLY_STARTER_RE.test(prm))) continue;
    if (isAdmin && isAdminForbiddenSuggestion(lbl, prm)) continue;
    const key = lbl.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push({ icon, label: lbl, prompt: prm });
    if (cleaned.length >= 4) break;
  }

  for (const fb of fallback.starters) {
    if (cleaned.length >= 3) break;
    if (!seen.has(fb.label.toLowerCase())) {
      seen.add(fb.label.toLowerCase());
      cleaned.push(fb);
    }
  }

  return {
    ok: true,
    greeting_lead: lead,
    greeting_name: snapshot.display_name || fallback.greeting_name,
    starters: cleaned.slice(0, 4),
    source: "ai",
    cached: false,
  };
}

async function callWelcomeAiWithWaterfall(
  pool: AiProviderSpec[],
  snapshot: WelcomeSnapshot
): Promise<Record<string, unknown> | null> {
  const userMsg = `Personalize the greeting and 4 starters for this live workspace snapshot:\n${JSON.stringify(snapshot)}`;
  for (const spec of pool.slice(0, 2)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
    try {
      if (spec.id === "gemini") {
        const model = spec.textModel || "gemini-2.5-flash";
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": spec.apiKey },
            body: JSON.stringify({
              system_instruction: { parts: [{ text: WELCOME_SYSTEM_PROMPT }] },
              contents: [{ role: "user", parts: [{ text: userMsg }] }],
              generationConfig: {
                temperature: 0.6,
                maxOutputTokens: 320,
                responseMimeType: "application/json",
              },
            }),
            signal: controller.signal,
          }
        );
        if (!res.ok) continue;
        const data = (await res.json()) as any;
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const rawText = parts.map((p: any) => String(p?.text || "")).join("");
        const parsed = parseWelcomeJson(rawText);
        if (parsed) return parsed;
      } else {
        const endpoints: Record<string, string> = {
          nvidia: "https://integrate.api.nvidia.com/v1/chat/completions",
          groq: "https://api.groq.com/openai/v1/chat/completions",
          openrouter: "https://openrouter.ai/api/v1/chat/completions",
        };
        const url = endpoints[spec.id];
        if (!url) continue;
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          Authorization: `Bearer ${spec.apiKey}`,
        };
        if (spec.id === "openrouter") {
          headers["HTTP-Referer"] = "https://cognitara.net";
          headers["X-Title"] = "CogniTara Copilot";
        }
        const payload: Record<string, unknown> = {
          model: spec.textModel,
          messages: [
            { role: "system", content: WELCOME_SYSTEM_PROMPT },
            { role: "user", content: userMsg },
          ],
          temperature: 0.6,
          max_tokens: 320,
        };
        if (spec.id === "nvidia") {
          payload.chat_template_kwargs = { enable_thinking: false };
        }
        const res = await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        if (!res.ok) continue;
        const data = (await res.json()) as any;
        const rawText = String(data?.choices?.[0]?.message?.content || "");
        const parsed = parseWelcomeJson(rawText);
        if (parsed) return parsed;
      }
    } catch {
      continue;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

export async function generateWelcomeFromSnapshot(params: {
  actorKey: string;
  snapshot: WelcomeSnapshot;
  pool: AiProviderSpec[];
  forceRefresh?: boolean;
  allowAi?: boolean | (() => boolean);
}): Promise<WelcomePayload> {
  const now = Date.now();
  if (_welcomeCache.size > 500) {
    for (const [k, v] of _welcomeCache.entries()) {
      if (v.expiresAt <= now) _welcomeCache.delete(k);
    }
  }

  const fp = stateFingerprint(params.snapshot);
  const cacheKey = `${params.actorKey}:${fp}`;
  const cached = _welcomeCache.get(cacheKey);

  if (cached && cached.expiresAt > now) {
    if (!params.forceRefresh) {
      return { ...cached.payload, cached: true };
    }
    const lastTs = _lastRefreshAt.get(params.actorKey) || 0;
    if (now - lastTs < REFRESH_THROTTLE_MS) {
      const nextRot = (_rotationCounter.get(params.actorKey) || 0) + 1;
      _rotationCounter.set(params.actorKey, nextRot);
      const leads = TIME_GREETINGS[params.snapshot.time_bucket] || TIME_GREETINGS.morning;
      return {
        ...cached.payload,
        greeting_lead: leads[nextRot % leads.length],
        cached: true,
      };
    }
  }

  let rot = _rotationCounter.get(params.actorKey) || 0;
  if (params.forceRefresh) {
    rot += 1;
    _rotationCounter.set(params.actorKey, rot);
  }
  const fallback = buildDeterministicWelcome(params.snapshot, rot);

  let result = fallback;
  _lastRefreshAt.set(params.actorKey, now);
  const aiAllowed = typeof params.allowAi === "function" ? params.allowAi() : params.allowAi !== false;
  if (aiAllowed && params.pool.length) {
    const rawAi = await callWelcomeAiWithWaterfall(params.pool, params.snapshot).catch(() => null);
    if (rawAi && (rawAi.greeting_lead || rawAi.starters)) {
      result = sanitizeAiWelcome(rawAi, params.snapshot, fallback);
    }
  }

  _welcomeCache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, payload: result });
  return result;
}

export async function collectPortalWelcomeSnapshot(params: {
  actor: PortalActor;
  localHour: number;
  pageType?: string;
  examId?: number | null;
}): Promise<WelcomeSnapshot> {
  const profile = await buildPortalActorProfile(params.actor);
  const accessible = Array.isArray(profile.accessible_exams) ? profile.accessible_exams : [];
  const accessibleIds = accessible.map((e) => Number(e.id)).filter((n) => Number.isFinite(n) && n > 0);
  const curExam = params.examId ? accessible.find((e) => Number(e.id) === Number(params.examId)) : null;

  const emptyExams: string[] = [];
  let unreleasedExams: string[] = [];
  const activeExamNames: string[] = [];
  let liveAttempts = 0;
  let pausedAttempts = 0;
  let recentTitles: string[] = [];

  const sql = getSql();
  if (accessibleIds.length) {
    const [qRows, liveRows, unrelRows] = await Promise.all([
      sql`
        SELECT exam_local_id, COUNT(*)::int AS cnt
        FROM portal_questions
        WHERE school_id = ${params.actor.schoolId}::uuid AND exam_local_id = ANY(${accessibleIds}::int[])
        GROUP BY exam_local_id
      `.catch(() => []),
      sql`
        SELECT COUNT(*)::int AS cnt,
               SUM(CASE WHEN is_paused = TRUE THEN 1 ELSE 0 END)::int AS paused_cnt
        FROM portal_attempts
        WHERE school_id = ${params.actor.schoolId}::uuid
          AND exam_local_id = ANY(${accessibleIds}::int[])
          AND submitted = FALSE AND status = 'in_progress'
      `.catch(() => []),
      sql`
        SELECT DISTINCT e.name
        FROM portal_exams e
        JOIN portal_attempts a ON a.school_id = e.school_id AND a.exam_local_id = e.local_id AND a.submitted = TRUE
        WHERE e.school_id = ${params.actor.schoolId}::uuid
          AND e.local_id = ANY(${accessibleIds}::int[])
          AND e.results_released = FALSE
        LIMIT 2
      `.catch(() => []),
    ]);

    const qCountMap = new Map<number, number>();
    for (const r of qRows as Array<Record<string, any>>) {
      qCountMap.set(Number(r.exam_local_id), Number(r.cnt || 0));
    }
    const techExamRe = /^(?:ce_|test_|tmp_|debug_|sample_)/i;
    const candidateExams = accessible.slice(0, 25);
    const hasNonTech = candidateExams.some((x) => !techExamRe.test(String(x.name || "").trim()));
    const orderedExams = [...candidateExams].sort((a, b) => {
      const aTech = techExamRe.test(String(a.name || "").trim()) ? 1 : 0;
      const bTech = techExamRe.test(String(b.name || "").trim()) ? 1 : 0;
      if (aTech !== bTech) return aTech - bTech;
      const aOwn = a.owned_by_actor === false ? 1 : 0;
      const bOwn = b.owned_by_actor === false ? 1 : 0;
      return aOwn - bOwn;
    });
    for (const ex of orderedExams) {
      const eid = Number(ex.id);
      const ename = String(ex.name || "").trim().slice(0, 70);
      if (!ename) continue;
      if (hasNonTech && techExamRe.test(ename)) continue;
      if (ex.active) activeExamNames.push(ename);
      if ((qCountMap.get(eid) || 0) === 0 && emptyExams.length < 3) {
        emptyExams.push(ename);
      }
    }
    if ((liveRows as any[]).length) {
      liveAttempts = Number((liveRows as any[])[0]?.cnt || 0);
      pausedAttempts = Number((liveRows as any[])[0]?.paused_cnt || 0);
    }
    unreleasedExams = (unrelRows as Array<Record<string, any>>)
      .map((r) => String(r.name || "").trim().slice(0, 70))
      .filter(Boolean);
  }

  try {
    const tRows = (await sql`
      SELECT title FROM portal_copilot_threads
      WHERE school_id = ${params.actor.schoolId}::uuid
        AND actor_role = ${params.actor.role}
        AND actor_local_id = ${params.actor.localId}
      ORDER BY updated_at DESC LIMIT 3
    `) as Array<Record<string, any>>;
    recentTitles = tRows
      .map((r) => String(r.title || "").trim().slice(0, 60))
      .filter((t) => t && !["new conversation", "general conversation"].includes(t.toLowerCase()));
  } catch {
    recentTitles = [];
  }

  const cleanHour = ((Math.floor(Number(params.localHour) || 0) % 24) + 24) % 24;
  const cleanPage =
    String(params.pageType || "dashboard")
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "")
      .slice(0, 32) || "dashboard";

  return {
    role: params.actor.role,
    display_name: String(profile.display_name || params.actor.displayName || params.actor.username).trim().slice(0, 60),
    local_hour: cleanHour,
    time_bucket: getTimeBucket(cleanHour),
    page_type: cleanPage,
    current_exam_name: String(curExam?.name || "").trim().slice(0, 80),
    subjects: (profile.subjects || []).slice(0, 4).map((s) => String(s).trim().slice(0, 40)),
    assigned_classes: (profile.assigned_classes || []).slice(0, 6).map((c) => String(c).trim().slice(0, 32)),
    total_exams: Number(profile.exam_count || accessible.length),
    active_exams: Number(profile.active_exam_count || activeExamNames.length),
    active_exam_names: activeExamNames.slice(0, 2),
    empty_exams: emptyExams,
    live_attempts_count: liveAttempts,
    paused_attempts_count: pausedAttempts,
    unreleased_exams: unreleasedExams,
    pending_approvals_count: params.actor.role === "admin" ? Number(profile.pending_approvals_count || 0) : 0,
    recent_thread_titles: recentTitles,
  };
}
