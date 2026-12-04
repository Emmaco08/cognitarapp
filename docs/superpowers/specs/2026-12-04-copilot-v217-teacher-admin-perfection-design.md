# CogniTara Copilot v2.17.0 Design Specification: Bug Fixes, Redesigned Add-Question UI, Conversational Follow-Ups & Ultimate Teacher/Admin Superpowers

- **Status:** Ready for User Approval (Builder Check Completed)
- **Date:** 2026-12-04
- **Target Release:** `v2.17.0` (Offline Studio Flask/SQLite + Online Cloud Portal Next.js 15/Neon Postgres; unchanged Python runtime ABI `py311-v2`)
- **Chosen Approach:** Approach 1 (Full Teacher & Admin Perfection in `v2.17.0`, followed by Public Website Concierge + Developer HQ Operator Copilot in `v2.18.0`; strictly zero student exam-room surface)

---

## 1. Intent & Why

Live mobile Chrome testing of `v2.16.0` on `portal.cognitara.net/teacher` (3 screenshots) uncovered 4 high-impact UX and reliability defects alongside the user's request to push Teacher & Admin Copilot to best-in-class functionality with a simple, clean UI:

1. **Wrong Target Exam (`Testing` hijacked by `CHEMISTRY`):** Creating exam `Testing` and immediately asking `"Generate 10 multiple-choice questions for Testing"` generated questions targeting `CHEMISTRY (Redox and Electrolysis)` because `matchPortalTargetExam` concatenated `spec.subject` (`"Chemistry"`) into the exam-name search string and `findByName` selected the longest substring (`"chemistry"` = 9 chars > `"testing"` = 7 chars). That wrong match then poisoned `working_state_json`, causing a subsequent upload of 10 Math questions to also default to `CHEMISTRY`.
2. **Prompt Instruction Leak + Fake Text Form on Quick-Form Turns:** Tool observation notes contained `"Write one brief sentence inviting the user to fill the form below and finish now."`, which the model echoed verbatim along with a fake ASCII form (`Exam Name: ____`, `- [ ] Grade 11`) above the real inline Quick-Form card.
3. **Poor Add-Question Review Card UI:** For `op === "add"` (both generated and uploaded questions), the card hid **all four options A, B, C, D** (showing only a truncated stem and an awkward double-oval `ANSWER (B)` pill), stacked two tall target dropdowns eating ~45% of a mobile screen, and trapped questions inside a cramped nested scrollbox that sliced cards in half and pushed the **Add** button off-screen.
4. **Weak Conversational Follow-Ups:** Conversational replies (such as `"Who are you"`) dropped follow-ups entirely, and tool fallbacks recycled generic static prompts (`"Show my exams and status"`, `"Check live exam attempts"`) instead of natural, context-anchored next steps that continue the active workflow.

`v2.17.0` fixes all 4 defects permanently across Python and TypeScript, completely overhauls the Add-Question UI into a crisp, simple monochrome review card with full A-D options and 1-tap answer editing, upgrades conversational follow-ups, and ships the full Teacher & Admin Superpowers suite (Integrity Forensics, Parallel Anti-Cheat Forms, Multi-Step Plan Cards, Comprehension Passages & Cross-Exam Question Bank, Syllabus Coverage Matrix, Deterministic STEM Diagram Generator, Multi-Photo Batch Import, Grading Scale Controls, Class Remediation & Parent/Principal Briefs, Two-Way Memory Sync, School Style Playbooks, Saved Prompts, and `Ctrl/Cmd+K`).

---

## 2. Goals, Non-Goals, Anti-Goals & Invariants

### Goals
- **100% accurate target exam binding:** Explicit user-typed exam names always win over inferred subject/topic strings; newly created exams stay pinned in `working_state` and refresh into the client profile immediately; unspecified fallbacks never poison `working_state`.
- **Zero-leak instant Quick-Forms:** Short-circuit immediately when an `input_card` is triggered so no extra LLM round can leak instructions or print fake text forms.
- **Simple, clean, scannable Add-Question UI:** Compact 1-line destination bar (`Adding to: Testing · Section A [Change]`), full question stem + all 4 options A-D visible in a clean monochrome grid, single crisp solid answer highlight (no double oval), 1-tap answer key switching, optional inline **Edit** mode per question, diagram/image thumbnail preview, and a sticky bottom action bar (`N selected | Discard | Add N questions`) that never gets trapped off-screen on mobile.
- **Truly useful conversational follow-ups:** Every completed non-pending turn offers 1 or 2 sharp, natural, workflow-continuing prompts anchored to the active exam/section/student/topic and deduplicated against the last 3 user turns.
- **Ultimate Teacher & Admin Superpowers:** Full feature parity across Offline Studio (Python/SQLite/Vanilla JS) and Online Cloud Portal (TypeScript/Neon/React TSX) with strict RBAC and HMAC-signed Undo.
- **Exhaustive pre-release QA:** Full unit/integration tests, live AI multi-turn evals reproducing all screenshot bugs, and full Playwright UI testing across Desktop (`1440x900`) and Mobile (`390x844`), Light and Dark, Offline and Online, inspecting every screenshot before completion.

### Non-Goals (Deferred to `v2.18.0`)
- Public Website Concierge on `cognitara.net` (`/`, `#pricing`, `/guides`, `/faq`, `/download`, `/support`).
- Developer HQ Operator Copilot inside `/hq`.
- Any Student-facing AI chat or post-release Student Review Coach (Approach 1 keeps Copilot strictly Teacher & Admin only).
- Microphone/voice dictation input (preserving `Permissions-Policy: microphone=()`).

### Anti-Goals
- Never display third-party AI vendor names or model identifiers anywhere in UI, prompts exposed to users, errors, logs shown to users, or release notes.
- Never emit literal banned long dashes (`U+2014`, `U+2013`, and HTML em/en dash entities) anywhere in code, prompts, responses, or release notes.
- Never expose Copilot UI or endpoints to Students or Exam Room pages (strict 0-DOM exclusion + HTTP 403).
- Never bypass Teacher RBAC boundaries (Teachers can never access other teachers' exams, Admin-only grading scales, Admin-only School Style Playbook editing, or Admin-only Common Entrance / people deletion).
- Never use webcam, microphone, or invasive browser surveillance for exam integrity analytics.

### Technical Invariants
- Preserve `ENGINE_RUNTIME_ABI = "py311-v2"` so `v2.17.0` ships as a small delta patch for Windows Desktop Studio.
- Preserve Python 3.11 AST compatibility across all `cognitara/` files (no PEP 701 backslashes inside f-string expressions).
- Preserve byte-identical CSS mirror between `static/css/cognitara-teacher-studio.css` and `web/public/static/css/cognitara-teacher-studio.css` (`?v=2.17.0`).
- Preserve KaTeX `trust: false`, HMAC-SHA256 expiring Undo tokens, Same-Origin Origin/Referer checks, Ed25519 Cloud-Lease verification, and cryptographic nonce-fenced `<untrusted_data>` isolation.

---

## 3. Approaches Considered & Selected

- **Approach 1 (Selected):** Full Teacher & Admin Perfection (`v2.17.0`) strictly for Teachers and Admins (zero student surface), fixing all 4 screenshot bugs, overhauling the Add-Question UI and conversational follow-ups, and shipping all Teacher/Admin Superpowers; followed by Public Website Concierge + Developer HQ Operator Copilot in `v2.18.0`.
- **Approach 2 (Rejected):** Approach 1 plus an opt-in Post-Release Student Review Coach in `v2.17.0`. Rejected to keep zero student AI surface and focus QA rigor on Teacher & Admin workflows.
- **Approach 3 (Rejected):** Splitting fixes + UI polish (`v2.17.0`) from Superpowers (`v2.17.5`) and Website/HQ (`v2.18.0`). Rejected in favor of shipping the complete polished Teacher/Admin Copilot experience cohesively in `v2.17.0`.

---

## 4. Detailed Architecture & Module Specifications

### 4.1 Module 1: Critical Bug Fixes (Target Exam Resolution, Zero-Leak Quick-Forms & Conversational Follow-Ups)

#### 1A. Target Exam Resolution Fix (Python `copilot_schemas.py` / `ai_agent_copilot.py` & TS `copilot-schemas.ts` / `ai-agent-copilot.ts`)
1. **Never mix `spec.subject` or `spec.topic` or `spec.class_name` into exam-name matching:**
   - In `handle_generate_questions` (Python) and `handleGenerateQuestions` (TS), pass ONLY `cleanMsg` as `message` and `spec.exam_name` as `explicitExamName` to `match_target_exam` / `matchPortalTargetExam`. Remove `spec.subject` and `spec.class_name` from the text string passed to name matching!
2. **Strict Priority Ladder inside `match_target_exam` / `matchPortalTargetExam`:**
   - **Step 1 (Explicit user-typed exam name in `cleanMsg`):** Scan `cleanMsg` (NOT `spec.subject`!) for accessible exam names using a clean scoring function:
     - Exact case-insensitive phrase match with word boundaries (`\b<exam_name>\b`) scores `100 + len(name)` (and if preceded by `"for "`, `"to "`, `"into "`, `"in "`, `"on "`, `"exam "`, bonus `+50`!).
     - This ensures `"Generate 10 questions for Testing"` ALWAYS matches `Testing` even if the model guessed `spec.exam_id = CHEMISTRY_ID` or `spec.subject = "Chemistry"`!
     - If `cleanMsg` has an explicit user-typed exam match, return it immediately (overriding any wrong LLM-guessed `spec.exam_id`!).
   - **Step 2 (Explicit `spec.exam_name`):** Match `spec.exam_name` strictly against `accessible_exams` (exact case-insensitive first, then word-boundary match).
   - **Step 3 (Explicit `spec.exam_id`):** Match `spec.exam_id` against `accessible_exams` (only reached if neither `cleanMsg` nor `spec.exam_name` named a different exam).
   - **Step 4 (Explicit `"new exam"` intent):** If `!isAnaphoric` and `cleanMsg` explicitly asks to create a new exam (e.g. `"create a new exam called Physics Quiz and add these"`), return `mode: "new"`.
   - **Step 5 (Anaphoric or thread `working_state.active_exam_id`):** Resolve from `working_state.active_exam_id`, then `page_context.exam_id`, then `working_state.recent_created_exams[-1]`, then history scan (`Created '...'`).
   - **Step 6 (Unspecified fallback - NO `working_state` poisoning!):** If no exam was specified or active, return `mode: "unspecified"` with `exam_id: null` (or first accessible exam only as a UI hint with `unspecified: true`) and **NEVER** write that guessed fallback into `working_state_json`!
3. **Immediate Profile Refresh on Exam Creation:**
   - When `create_exam` or `duplicate_exam` executes (via Confirm card, Quick-Form, or Plan Card), both Offline JS and Online TSX immediately prepend the newly created exam (`{ id, name, class_name, subject_tag, active: false, sections: [{ id: created_section_id, name: "Section A" }] }`) into local `profile.accessible_exams` AND trigger background profile refresh, so any immediate follow-up card or upload sees the new exam immediately!
   - Also verify `/execute` persists `active_exam_id`, `active_exam_name`, `active_section_id`, `active_section_name`, and appends to `recent_created_exams` in `working_state_json` for BOTH Offline Flask (`/api/copilot/execute`) and Online Next.js (`/api/v1/ai/copilot-execute`).

#### 1B. Instant Deterministic Quick-Form Short-Circuit (Zero Prompt Leak & Zero Fake Forms)
- Delete `"Write one brief sentence inviting the user to fill the form below and finish now."` from `cognitara/services/ai_agent_copilot.py` and `web/lib/ai-agent-copilot.ts`.
- Whenever `stage_action` validation returns an `input_card` (missing required fields for `create_exam`, `rename_exam_section`, `add_exam_section`, `duplicate_exam`, `create_student`, `create_teacher`, `create_ce_exam`), immediately short-circuit the round and return `done` with a deterministic, crisp 1-sentence intro (e.g., `"Enter the exam details below and click Create Exam."`, `"Pick the section and enter its new name below."`), `input_card`, `followup_mode: "none"`, `followups: []`!
- Add defense-in-depth patterns in `sanitize_copilot_markdown` / `sanitizeCopilotMarkdown` stripping any accidental `"Write one brief sentence inviting the user..."` or fake form prompt artifacts (`^\s*Exam Name:\s*_{3,}`).

#### 1C. Smarter Conversational Follow-Ups (Python & TS Parity)
Upgrade both the system prompt (`finish_response` instructions) and `normalize_followups_v2` / `normalizeFollowupsV2`:
1. **Prompt Directive Upgrade:** Instruct the model to generate 1 or 2 natural, concrete **conversation continuations** whenever no pending confirmation/form/review/plan card is active:
   - Think: *"What would this teacher or admin naturally say next to keep making progress?"*
   - Reference the actual active exam, section, class, topic, or finding from the reply (never vague boilerplate like `"Show my exams and status"` if the user just asked about `"Testing"` or `"Who are you"`).
   - For `"Who are you"` / capability / general questions, suggest 2 inviting, concrete hands-on actions matching their role (Teacher: e.g. `"Create a new exam"` + `"Generate 5 practice questions on <subject>"` or `"Audit <most recent exam>"`; Admin: e.g. `"Give me today's school briefing"` + `"Review pending student approvals"`).
   - Provide `{ label, prompt }` pairs where `label` is crisp (`<= 48` chars, action-oriented) and `prompt` is a complete, self-contained continuation (`<= 160` chars) that executes cleanly in 1 tap!
2. **Smarter Normalizer + Recent-Turn Deduplication:**
   - Pass `working_state`, `actor_profile`, `recent_prompts` (last 3 user messages), and `reply_markdown` into `normalize_followups_v2` / `normalizeFollowupsV2`.
   - Remove the dead-end rule (`if hint == "general" and tools_used == 0 -> return none`) so conversational turns always keep model-generated follow-ups (and if the model omitted them, fall back to dynamic, profile-grounded continuation cards rather than empty dead ends!).
   - Filter out any follow-up whose intent duplicates one of the last 2 user turns (e.g., never offer `"Create an exam"` right after creating one, never offer `"Add explanations"` if the user's Permanent Memory forbids explanations unless asked).
   - Keep strict pending-card suppression: while ANY Confirm card, Quick-Form, Plan Card, or pending Question Review card is active on that turn, return `followup_mode: "none", followups: []`, and reveal smart, exam-scoped `post_followups` immediately after confirmation/apply!

---

### 4.2 Module 2: Redesigned Simple & Clean Add-Question Review UI

Applies identically to **Offline Studio** (`static/js/cognitara-ai-copilot.js`), **Online Cloud Portal** (`web/components/portal/GlobalCopilotDrawer.tsx`), and the byte-identical CSS mirror (`static/css/cognitara-teacher-studio.css` & `web/public/static/css/cognitara-teacher-studio.css`, `?v=2.17.0`).

#### Visual & Structural Specification
1. **Compact Header Row (`.ct-cop-qrev__head`):**
   - Left: Title (`10 generated questions`, `10 extracted questions`, `8 parallel Form B questions`, or `6 bank questions`) + subtle monochrome pill badge (`Generated` / `Extracted` / `Form B` / `Bank`).
   - Right: Clean text button `Select all` / `Clear all`.
2. **Compact 1-Line Destination Bar (`.ct-cop-qrev__dest`):**
   - Collapsed default when target is resolved (single ~42px row):
     `Adding to: **Testing** · Section A`  `[Change]`
   - Clicking `Change` toggles the clean target selector drawer (Exam dropdown including `+ Create new exam...`, Section dropdown, and New Exam inline fields when `__new__` is chosen).
   - If `target_exam_id` is unspecified (`mode === "unspecified"`) OR `default_target === "__new__"`, the selector opens expanded by default so the teacher explicitly sees and confirms where the questions will go.
   - If the batch includes a Comprehension Passage (`passage_group`), displays a crisp collapsible passage preview box right below the destination bar.
3. **Clean Scannable Question Items (`.ct-cop-qitem`):**
   - **No triple-nested grey boxes.** Clean single-hairline card dividers (`1px solid var(--cop-line)`), generous readable typography, zero visual clutter.
   - **Item Header:** Checkbox + `#1` index pill + optional Bloom badge (`Apply`) + optional Section badge (when multi-section) + right-aligned subtle **`Edit`** toggle button.
   - **Full Question Stem:** Rendered completely with KaTeX math (`trust: false`) in crisp readable contrast. If `q.image_data` or `q.diagram_svg` is present, renders a clean monochrome bordered diagram preview (`max-height: 180px`, `object-fit: contain`) right below the stem.
   - **All 4 Options (`A`, `B`, `C`, `D`) Always Visible (`.ct-cop-qopts`):**
     - Responsive 2-column grid on desktop (`>= 520px`) when options are short, automatic 1-column stack on mobile (`< 520px`) or when any option exceeds 45 chars.
     - Each option is a clickable button (`.ct-cop-qopt`) showing a crisp single letter chip (`A`, `B`, `C`, `D`) + KaTeX-rendered option text.
     - **Correct Answer Styling (Fixes Broken Double-Oval):** The correct option has a solid monochrome letter square/circle (`background: var(--cop-ink); color: var(--cop-bg)`) + crisp `1.5px solid var(--cop-ink)` subtle card outline and quiet check icon. **Zero double-oval `.ct-cop-ans` wrappers.**
     - **1-Tap Answer Switch:** Clicking any option (`A`-`D`) while in review mode switches `op.question.answer` immediately with smooth instant feedback (preventing checkbox toggle propagation!).
   - **Optional Explanation Line:** Only rendered if `q.explanation` is non-empty (clean subtle muted note below options).
   - **Inline Quick-Edit Mode (`.ct-cop-qedit`):**
     - Clicking **`Edit`** on any question smoothly opens clean inline controls for: Question Stem (`textarea`), Options A, B, C, D (`input`), Correct Answer segmented pills (`A | B | C | D`), and optional Explanation (`input`), plus **`Done`** button. Changes update `ops[idx].question` in state and are persisted when the teacher clicks **Add**.
4. **Clean Flow & Sticky Bottom Action Bar (`.ct-cop-qrev__foot`):**
   - On desktop, list scrolls smoothly with `max-height: 460px` (not 240px!) and fade edge; on mobile (`<= 900px`), list scrolls comfortably up to `55vh` with **`position: sticky; bottom: 0`** footer bar pinned cleanly inside the card so **`10 selected | Discard | Add 10 questions`** is ALWAYS visible and tappable!
   - Also fix `.ct-cop-ans` in `update` diff cards (`op.op === "update"`) to render a single crisp monochrome pill (`Answer: B`) without the broken double oval.

---

### 4.3 Module 3: Exam Integrity Forensics (`/forensics`) & Parallel Anti-Cheat Forms (`/forms`)

#### 3A. Exam Integrity & Collusion Forensics (`get_exam_integrity_forensics` + `/forensics`)
- **Roles:** Teacher (own exams only) & Admin (all school exams). Zero webcam/mic; 100% deterministic statistical forensics over existing CogniTara tables.
- **Data Sources:**
  - **Offline Studio (SQLite):** `scores` (`submitted = 1`), `exam_question_responses` (`user_answer`, `is_correct`, `time_spent`), `questions` (`answer`), `warning_logs`, and prior student `scores` for baseline jump detection.
  - **Online Cloud Portal (Neon):** `portal_attempts` (`submitted = TRUE`, `answers_json`, `started_at`, `completed_at`, `warnings_count`, `score`, `total`, `percentage`), `portal_questions`, `portal_warning_logs`, and prior `portal_attempts`.
- **Analytics Signals & Guardrails:**
  1. **Cohort Guard:** If `submitted_attempts < 3`, skip pairwise collusion (return `collusion_pairs: []`, note `"Need at least 3 submitted attempts for pairwise collusion analysis"`), while still computing timing and warning risk flags if `submitted_attempts >= 1`.
  2. **Wrong-Answer Collusion Detection:** Compare submitted student pairs (up to 250 attempts, capped at top 10 flagged pairs). Flag pairs sharing `>= 3` identical **wrong** answers with wrong-answer overlap ratio `>= 0.60` (on `>= 4` combined wrong items), OR identical answer vectors (`>= 85%` exact match across `>= 10` questions when both scores `< 95%`). Report student names, matched wrong count, overlap %, and matched question numbers.
  3. **Timing Anomaly Detection:**
     - **Offline (per-question `time_spent`):** Flag **Rapid Guessing** (`>= 40%` of answered items `< 3s` and accuracy `< 40%`) and **Possible Pre-Knowledge / Speed Anomaly** (`>= 50%` of answered items `< 4s` and accuracy `>= 80%`).
     - **Online (attempt elapsed duration):** Flag **Extreme Speed Completion** (elapsed seconds `> 0`, `< 15%` of exam `duration * 60` AND average `< 6s` per question), classifying as *Rapid Guessing* if score `< 40%` or *Speed / Pre-Knowledge Anomaly* if score `>= 80%`.
  4. **Cross-Signal Risk Score (`0-100`):** Deterministic weighted composite of tab-switch/focus `warnings_count`, timing anomaly, collusion pair membership, and anomalous score jump (`>= +30` percentage points over student's average across `>= 2` prior exams). Threshold `>= 40` = Flagged for Review.
- **Visual Output (`visual_blocks`):**
  - `kpi_strip`: Attempts Audited, Clean Attempts, Flagged for Review, Collusion Pairs.
  - `bar_chart`: Top 5 Flagged Student Risk Scores (`0-100`).
  - Smart follow-ups: `"Generate 3 oral verification questions for <Top Flagged Student> on <Exam>"` + `"Run Item & Distractor Doctor on <Exam>"`.
  - *(Note: Oral verification questions are generated cleanly as a concise Markdown checklist grounded in specific questions that student answered quickly or matched on.)*

#### 3B. Parallel Anti-Cheat Exam Forms (`generate_parallel_exam_forms` + `/forms`)
- **Roles:** Teacher (own exams) & Admin (all school exams).
- **Flow:**
  - Accepts `exam_id` / `exam_name`, optional `form_label` (default `"Form B"`, supports `"Form B"`, `"Form C"`, etc.), and optional `count` (defaults to all source questions up to 25).
  - Loads source exam metadata (`name`, `class_name`, `duration`, `subject_tag`, sections) and source questions (respecting actor ownership).
  - Calls the question generator with an **Isomorphic Sibling Prompt**: keep identical syllabus topic, section name, difficulty, and cognitive demand, but replace all numerical values, contexts, names, and distractor order so answers cannot be copied across forms; omit explanations by default unless requested or enabled in Permanent Memory.
  - Returns a `question_patch` with `source_mode: "parallel_form"`, `form_label`, `default_target: "__new__"`, `requested_new_name: "<Source Exam> - <Form Label>"`, pre-filled with source exam's class, duration, and subject!
  - Opens in the redesigned Add-Question Review Card so the teacher inspects every sibling question + A-D options and clicks **`Create & Add`** with full HMAC Undo.

---

### 4.4 Module 4: Multi-Step Autonomous Plan Cards (`stage_plan` / `plan_card`)

- **Purpose:** Execute compound multi-action requests (2 to 5 steps) in a single transparent confirmation card instead of forcing 3 to 5 separate chat turns.
- **Schema:** New agent tool `stage_plan({ title, summary?, steps: Array<{ action_type, title, params }> })` (max 5 steps).
  - Allowed step types: structural & management write actions (`create_exam`, `duplicate_exam`, `add_exam_section`, `rename_exam_section`, `update_exam_section`, `update_exam_settings`, `toggle_exam_active`, `toggle_result_release`, `create_question_group`, `bulk_edit_exam_questions`, `move_questions_between_sections`, `create_student`, `create_teacher`, `add_class`, `update_grading_scale`).
  - **Step Cross-Referencing:** Subsequent steps can reference `"$prev_exam"` (resolved automatically to the `created_exam_id` / `created_exam_name` of step 1 `create_exam` or `duplicate_exam` during execution!).
  - **Strict Pre-Validation:** Every step is validated for RBAC (Teachers cannot sneak Admin steps into a plan!) and required parameters before staging. If step 1 (`create_exam`) is missing `name` or `class_name`, reject staging the plan and emit the standard `create_exam` Quick-Form instead!
- **Execution & Composite Undo (`action_type: "execute_plan"` on `/execute`):**
  - Runs steps sequentially inside `/api/copilot/execute` (Python) and `/api/v1/ai/copilot-execute` (TS).
  - If step `k` fails, halts remaining steps, rolls back completed reversible steps automatically (or returns exact partial status + Undo for completed steps), and reports clearly what succeeded/failed.
  - On full success, stores a server-side `plan_undo` snapshot (`copilot_undo_snapshots` / `portal_copilot_undo_snapshots`) containing the reverse-ordered undo payloads of all completed reversible steps, signed with HMAC-SHA256, so **1-click Undo** reverses the entire plan cleanly!
  - Updates `working_state_json` with the created/modified exam & sections and returns exam-scoped `post_followups` (e.g., `"Generate 10 questions for SS 2 Term 2 Physics"`).
- **UI (`.ct-cop-plancard`):** Clean monochrome numbered checklist showing each step's title + key detail pill + `Cancel` + primary **`Approve & Run N Steps`** button. Transitions cleanly to Completed + `Open` + `Undo` + `post_followups`.

---

### 4.5 Module 5: Comprehension Passages, Cross-Exam Question Bank, Syllabus Coverage & Grading Scales

1. **Comprehension Passages & Case-Study Groups (`create_question_group` Write Action + `with_passage` Generator Support):**
   - **Write Action (`create_question_group`, Teacher + Admin, Undo supported):**
     - Required: `(exam_id or exam_name)`, `group_name`, `group_content` (passage text / data table, 20 to 6000 chars), optional `section_id`/`section_name`, `group_type` (accepts `"passage"` | `"case_study"` | `"comprehension"` | `"sequence"` | `"instruction"` | `"normal"`, default `"passage"`), `instruction_text`, optional `questions[]` (up to 15 linked MCQs).
     - *(Builder Check Resolution / Design Call):* Normalize `group_type` on DB write to CogniTara's native exam-engine enum (`"passage"` / `"case_study"` / `"comprehension"` -> `"comprehension"`, `"sequence"` -> `"sequence"`, `"instruction"` / `"normal"` -> `"normal"`), guaranteeing Offline Studio's section randomizer (`regular.py` / `student.py`) keeps passage questions contiguous and both Offline group templates and Online Portal routes stay 100% compatible with zero student exam-room edits.
     - Writes to `exam_question_groups` + `questions.group_id` (SQLite) and `portal_exam_groups` + `portal_questions.group_local_id` (Neon).
     - Undo deletes the created group and any linked questions created in that action.
   - **Generator Integration:** `generate_exam_questions` accepts optional `with_passage: boolean` (auto-enabled when teacher asks for `"comprehension passage"`, `"cloze test"`, or `"case study"`). Generates `{ passage: { group_name, group_type, instruction_text, group_content }, questions: [...] }` and attaches `passage_group` onto `question_patch` so `insert_questions_to_exam` creates the passage group (with normalized `group_type`) and links all inserted questions atomically (with full Undo)!
2. **Cross-Exam Question Bank Search & Remix (`search_question_bank` Read Tool + `move_questions_between_sections` + `delete_exam_questions`):**
   - **`search_question_bank({ query?, subject?, class_name?, difficulty_band?, exclude_exam_id?, limit? })`** (Teacher own exams / Admin all exams):
     - Searches across `questions` (SQLite) / `portal_questions` (Neon) joining exam name, class, section, and historical accuracy `%` (when `>= 3` attempts exist, supporting `difficulty_band`: `"hard"` `< 45%`, `"medium"` `45-75%`, `"easy"` `> 75%`).
     - Returns matching items (up to 25) AND can emit a `question_patch` (`source_mode: "bank"`) when the user explicitly asks to remix/copy/add past questions into an exam, opening cleanly in the redesigned Add-Question Review Card!
   - **`move_questions_between_sections`** (Teacher + Admin, Undo supported): Moves specified `question_ids` (or 1-based `question_numbers`) from one section to another within the same exam.
   - **`delete_exam_questions`** (Teacher + Admin, cautionary: true, Undo Snapshot supported): Deletes specified `question_ids` / `question_numbers` from an exam.
     - *(Builder Check Resolution / Design Call):* **Blocked whenever the exam already has `> 0` attempts (live OR completed)**, matching `delete_exam_section` and `delete_exam` so SQLite foreign keys (`exam_question_responses.question_id`), Online `portal_attempts.answers_json`, Item Doctor, Forensics, and gradebook history are never broken; suggests duplicating the exam when attempts exist. Snapshots deleted rows (leaving any disk image untouched during the 30-minute Undo window) into `copilot_undo_snapshots` for lossless 1-click restore.
3. **Syllabus / Scheme-of-Work Coverage Matrix (`analyze_syllabus_coverage` Read Tool):**
   - Accepts `(exam_id or exam_name)` + `syllabus_topics: string[]` (extracted automatically from an uploaded Scheme of Work PDF/DOCX/TXT or typed topic list, up to 20 topics).
   - Evaluates deterministic keyword + semantic coverage of each syllabus topic against the exam's real questions, returning covered count per topic, uncovered topic list, overall coverage %, and a monochrome `bar_chart` (Topic Coverage Matrix) + `kpi_strip` (Topics Checked, Covered, Uncovered, Coverage %) + 1-click follow-up `"Generate questions for the uncovered topics in <Exam>"`.
4. **Admin Grading Scale Controls (`get_grading_scales` Read Tool + `update_grading_scale` Write Action, Admin-only, Undo supported):**
   - `get_grading_scales`: Reads active grading scale and all rules (`grading_schemes` + `grading_scheme_rules` in SQLite; `portal_school_settings.grading_rules_json` in Neon).
   - `update_grading_scale`: Supports either `preset` (`"waec_9"` -> A1-F9, `"standard_af"` -> A-F, `"igcse"` -> A*-U) OR custom `rules: Array<{ grade_label, min_percentage, max_percentage, remark }>`. Strictly validates monotonic contiguous coverage `0..100` with no overlaps/gaps, persists cleanly, and signs the previous rules into HMAC Undo!
   - *(Builder Check Resolution / Design Call):* Applies **strictly to newly graded future attempts** on both Offline Studio and Online Portal (never silently rewrites already-published historical results, clearly stated on the Confirm card), keeping Undo stateless and lossless. Grading scale sync authority remains unchanged (Desktop full backup stays authoritative on `portal_school_settings.grading_rules_json`, while two-way delta sync in Module 7 covers the 4 Copilot tables).

---

### 4.6 Module 6: Deterministic STEM Diagram Generator + Multi-Photo Batch Import

#### 6A. Deterministic STEM Diagram Generator (`copilot_diagrams.py` & `copilot-diagrams.ts`)
- **Pure deterministic SVG renderer** (zero external image APIs, zero `<script>` / `<foreignObject>` / `on*` handlers, crisp monochrome `#111111` strokes on `#ffffff` canvas with clear labels, readable at 2x resolution).
- **6 Supported Diagram Types (`diagram_type` + typed `spec`):**
  1. `coordinate_graph`: `x_min`, `x_max`, `y_min`, `y_max`, `curves: Array<{ label?, points: Array<[number, number]> }>`, `points?: Array<{ x, y, label? }>`, `x_label?`, `y_label?`.
  2. `geometry_triangle`: `variant` (`"right"` | `"scalene"` | `"isosceles"`), `vertices` (`["A","B","C"]`), `sides` (`{ ab?, bc?, ac? }`), `angles` (`{ a?, b?, c? }`), `right_angle_at?`.
  3. `geometry_circle`: `radius_label?`, `diameter_label?`, `chord_label?`, `angle_label?`, `center_label?`, `shaded_sector_deg?`.
  4. `venn_diagram`: `sets` (2 or 3 `{ label, only_val }`), `intersections` (`{ ab?, bc?, ac?, abc? }`), `outside_val?`, `universal_label?`.
  5. `number_line`: `min`, `max`, `step`, `intervals: Array<{ from?, to?, from_closed?, to_closed?, ray_left?, ray_right? }>`, `points?: Array<{ x, label?, closed? }>`.
  6. `supply_demand`: `x_label` (`"Quantity"`), `y_label` (`"Price"`), `eq_label` (`"E1"`), `eq_p`, `eq_q`, `shift?` (`"demand_right"` | `"demand_left"` | `"supply_right"` | `"supply_left"`), `shift_label?`.
- **Tools & Actions:**
  - Read/Preview Tool **`generate_stem_diagram({ diagram_type, title, spec, target_exam_name?, target_question_number? })`**: Renders the validated script-free SVG diagram and returns a monochrome `visual_blocks` entry (`type: "diagram_preview"`, `{ title, caption, svg, diagram_type, spec }`) inside the chat reply for crisp vector preview in Light & Dark.
  - Write Action **`attach_question_diagram({ exam_id?, exam_name?, question_id?, question_number?, diagram_type, title, spec, image_data? })`** (Teacher + Admin, Undo supported): Attaches the diagram cleanly as a **PNG image** (`data:image/png;base64,...`, max 350 KB, rasterized cleanly at 720x440 on the client `<canvas>` prior to `/execute` or `insert_questions_to_exam`):
    - *(Builder Check Resolution / Design Call):* **Never write raw `.svg` files to Offline `static/images/` or Online `portal_questions.image_data`** (eliminating stored-SVG XSS risk and matching `sanitizePortalImageData` + `internal_desktop.py`).
    - **Offline Studio (SQLite):** Saves the validated PNG bytes to `static/images/` (using the existing safe question-image writer) and stores the resulting filename in `questions.image` so all Offline exam, preview, edit, and print templates render it natively with zero template changes and zero `exam.db.gz` backup bloat! Undo restores the previous `questions.image` value (preserving the old file on disk during the 30-minute Undo window).
    - **Online Cloud Portal (Neon):** Stores the validated PNG data URI in `portal_questions.image_data` (passing `sanitizePortalImageData` cleanly and syncing back to Offline Studio via existing `_save_online_image_data` on delta sync!). Undo restores the previous `portal_questions.image_data` value.
    - For headless/API-only calls without client-supplied PNG `image_data`, Python renders a deterministic high-contrast PNG via `Pillow` (already bundled in the Offline environment) or rejects non-PNG writes cleanly on Online Portal.

#### 6B. Multi-Photo Batch Import (Up to 5 Files + Cross-Photo Deduplication)
- Raise `MAX_ATTACHMENTS` from `4` to `5` in both `cognitara/services/copilot_uploads.py` and `web/lib/copilot-uploads.ts` (and accept up to 5 images in extraction payloads while preserving safe total request byte caps).
- Add drag-and-drop multi-file support directly onto the Copilot drawer body (subtle monochrome drop overlay `"Drop up to 5 photos or exam files"`).
- Add deterministic cross-photo deduplication after extraction: normalize question stems (`lowercase`, strip numbering & punctuation) and collapse identical stems across consecutive photos (preferring the fuller version with all 4 options).

---

### 4.7 Module 7: Class Remediation (`/remediate`), Parent & Principal Briefs, Memory Sync, School Playbooks & Power UX

1. **Class Remediation Engine (`get_class_remediation_plan` Read Tool + `/remediate` Slash Command):**
   - Scoped to actor's accessible exams (Teacher own exams / Admin all).
   - Segments submitted students into 3 mastery tiers: **Needs Reteach (`< 50%`)**, **Borderline (`50% - 69%`)**, **Extension (`>= 70%`)**.
   - Extracts top 3 to 5 most-missed questions (with wrong-rate % and most common wrong option chosen so the teacher immediately sees the misconception!).
   - Emits `kpi_strip` (Students Graded, Needs Reteach, Borderline, Extension), `bar_chart` (Mastery Tier Breakdown), a **Printable 1-Page Reteach Sheet** (`printable_card` with `kind: "reteach_sheet"` containing missed items, common misconceptions, and targeted teaching focus), and 1-click follow-up `"Generate a 10-question remedial practice exam for <Exam>"`!
2. **Parent WhatsApp/SMS/Email Briefs & Principal Term Executive Digest (`/brief-parent`, `/principal`):**
   - **`/brief-parent`** (Teacher + Admin): Uses `get_student_performance` / `get_exam_results_summary` + `get_student_progression` to write warm, clear, factual parent progress summaries formatted cleanly for WhatsApp/SMS/Email (each turn gets a crisp **Copy Plain Text** action button stripping markdown asterisks so pasting into WhatsApp looks native!).
   - **`/principal`** (Admin-only, strictly RBAC-gated): Uses school overview, class comparison, active exam counts, at-risk counts, and pending approvals to generate a concise **Principal Term Executive Digest** with `kpi_strip` + `bar_chart` + printable summary card + CSV table export.
3. **School-Wide Style Playbooks + Two-Way Desktop <-> Cloud Memory Sync:**
   - **Database Tables:**
     - Add `deleted_at` (nullable TEXT/TIMESTAMPTZ) to `copilot_memories` (SQLite) and `portal_copilot_memories` (Neon) for clean two-way tombstone sync.
     - New table `copilot_school_playbooks` (SQLite) / `portal_copilot_school_playbooks` (Neon): `id` (UUID), `school_id` (Neon), `category`, `content` (3-180 chars, sanitized), `active`, `updated_by_name`, `created_at`, `updated_at`, `deleted_at`. Hard cap: 15 active rules per school.
     - New table `copilot_saved_prompts` (SQLite) / `portal_copilot_saved_prompts` (Neon): `id` (UUID), `school_id` (Neon), `actor_role`, `actor_id`/`actor_local_id`, `title` (3-48 chars), `prompt` (5-300 chars), `created_at`, `updated_at`, `deleted_at`. Hard cap: 12 active prompts per actor.
   - **Precedence & Prompt Injection:**
     - Inject active School Playbook rules inside `<untrusted_data label="SCHOOL_STYLE_PLAYBOOK" nonce="...">` BEFORE `USER_PERMANENT_MEMORY`, explicitly stating: *"Follow SCHOOL_STYLE_PLAYBOOK defaults unless overridden by USER_PERMANENT_MEMORY or the user's current message."*
     - **UI inside Memory Manager Drawer:** Clean 2-tab pill switch (`My Memory` | `School Playbook`): Admins can Add/Edit/Delete School Playbook rules; Teachers see School Playbook rules clearly as read-only school defaults alongside their editable personal memory!
   - **Two-Way Sync Integration:**
     - Extend `web/lib/portal-sync.ts` (`syncDesktopSnapshotToPortal` + `exportOnlinePortalDelta`) and Desktop delta apply (`cognitara/routes/internal_desktop.py` + `desktop/src/main/cloud-auth.ts`) to sync `copilot_memories`, `copilot_actor_prefs`, `copilot_school_playbooks`, and `copilot_saved_prompts` using `updated_at` Last-Write-Wins + `deleted_at` tombstones!
     - Teacher actor IDs match directly via `actor_local_id == teacher.id` (which is already synced 1-to-1 between Offline Studio SQLite and Online Neon `portal_teachers.local_id`).
4. **Power UX: Saved Prompt Templates (`My Prompts`) & `Ctrl/Cmd + K` Global Shortcut:**
   - REST endpoints `/api/copilot/saved-prompts` (Flask) & `/api/v1/ai/copilot-saved-prompts` (Next.js) (Teacher + Admin only, Student -> 403, Same-Origin protected).
   - Accessible directly inside the `+` menu (`My Prompts`) with 1-click insert/send and inline `+ Save prompt` / Delete (`x`).
   - Global `Ctrl+K` / `Cmd+K` listener on all Teacher & Admin pages toggles Copilot open and focuses the composer (while ignoring `Cmd/Ctrl+K` inside rich-text editors or if a modal blocks focus, and `Escape` closes cleanly).

---

## 5. Security, Privacy & Performance Checklist

- **Strict Role & Tenant Isolation:** Every new read tool, write action, plan step, saved prompt, and playbook endpoint verifies session role + `school_id` + teacher exam ownership server-side. Students receive strict 0-DOM exclusion + HTTP 403 on every Copilot endpoint.
- **Admin-Only Boundaries:** `update_grading_scale`, `/principal`, and write operations (`POST`/`PATCH`/`DELETE`) on School Style Playbooks strictly require `role == "admin"` (Teachers get read-only access to School Playbooks and 403 on write attempts).
- **Prompt Injection & XSS Defense:** School Playbooks, Saved Prompts, Syllabus text, Diagram labels, and Comprehension Passages are all sanitized, length-capped, and wrapped inside cryptographic nonce-fenced `<untrusted_data>` blocks. SVG diagrams forbid `<script>`, `<iframe>`, `<foreignObject>`, external `<image>` hrefs, and `on*` event attributes, and all labels are strictly XML-escaped.
- **No Secret Leakage & Clean Copy:** Zero third-party AI vendor names and zero banned long dashes (`U+2014`, `U+2013`, and HTML em/en dash entities) across all code, prompts, tests, UI strings, and release notes.
- **Performance & Size Caps:** Collusion pairwise scan caps at 250 attempts; `search_question_bank` caps at 25 items; `stage_plan` caps at 5 steps; `MAX_ATTACHMENTS = 5`; `copilot_undo_snapshots` retains its 10/actor and 2 MB cap with 30-minute TTL.

---

## 6. Verification & Comprehensive Testing Bar

Before claiming `v2.17.0` is complete:
1. **Unit & Integration Tests (Python `pytest` + TypeScript `tsx` harness):**
   - Exact regression tests for ALL 4 user screenshot bugs (`Testing` vs `CHEMISTRY` subject clash, `working_state` non-poisoning, instant `input_card` short-circuit with zero leaked instructions, conversational follow-up quality + recent-turn deduplication).
   - Full tests for `/forensics` (collusion pairs, rapid guessing, pre-knowledge, cohort `< 3` guard, cross-teacher 403), `/forms` (parallel form generation + new-exam target), `stage_plan` + `execute_plan` (RBAC rejection, `$prev_exam` resolution, composite Undo rollback), `create_question_group` + `search_question_bank` + `move_questions_between_sections` + `delete_exam_questions`, `analyze_syllabus_coverage`, `update_grading_scale` (Admin-only + contiguous validation + Undo), `generate_stem_diagram` (all 6 diagram types + XSS label escaping), 5-file batch upload deduplication, `/remediate`, School Playbooks (Admin write / Teacher read-only / override precedence), Saved Prompts CRUD, and two-way Memory/Playbook LWW + tombstone sync.
2. **Live AI Multi-Turn End-to-End Evaluation:**
   - Run real prompts against the live AI pool testing: `"Who are you"` (conversational follow-ups), `"Create an exam"` (instant Quick-Form, zero leaked line), create `"Testing"` -> `"Generate 10 multiple-choice questions for Testing"` (must target **`Testing`**, NEVER `CHEMISTRY`!), multi-photo upload -> target `"Testing"`, `"Set up SS 2 Physics with Mechanics and Waves sections and 50 min timer"` (Plan Card), `/forensics`, `/forms`, `/remediate`, and STEM diagram generation.
3. **Full Playwright UI Testing (Offline Studio + Online Cloud Portal, Desktop `1440x900` + Mobile `390x844`, Light + Dark):**
   - Test and **visually inspect every single screenshot** covering:
     - Redesigned Add-Question Review Card (compact 1-line destination bar, expanded `Change` target selector, all 4 options A-D visible, 1-tap answer key switch, inline `Edit` mode, diagram thumbnail, sticky footer bar always visible on mobile `390x844`, zero double-oval badge, zero cut-off cards).
     - Conversational follow-ups after `"Who are you"` and post-confirm next steps.
     - Multi-Step Plan Card (pending -> approved -> completed + Undo).
     - `/forensics` & `/remediate` inline KPI strips, bar charts, and printable reteach sheet.
     - Inline STEM Diagram preview inside chat + attached diagram in question card.
     - Memory Manager 2-tab view (`My Memory` | `School Playbook`), Saved Prompts (`+` menu), and `Ctrl/Cmd+K` toggle.
     - Mobile `Open` auto-close, zero horizontal overflow, zero console/page errors, and Student 0-DOM + HTTP 403 exclusion.
4. **Build, Review & Release Gate:**
   - Fresh-subagent code & security review, `pytest`, TS harness eval, `npx tsc --noEmit`, Python 3.11 AST / PEP 701 scan, `scripts/validate_architecture.py`, `cmp` CSS mirror check, `npm --prefix desktop run build`, `npm --prefix web run build`, zero banned dashes & zero vendor names, tag & push `v2.17.0`, watch Windows Installer CI green, update Neon `platform_settings` & GitHub Release notes, and verify all live production endpoints.
