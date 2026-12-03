# CogniTara Global Agentic Copilot (v2.12.0) Design Specification

Date: 2026-12-03
Status: Approved (2026-12-03)
Target Platforms: Offline CogniTara Studio (Flask + SQLite + Electron/Windows delta) and Online Cloud Portal (Next.js + Neon Postgres)

---

## 1. Intent and Why

CogniTara shipped an AI Question Copilot in v2.11.2 and a docked companion pane in v2.11.3. While teachers liked the editing capability, three real problems remained:

1. **Visual clutter and density**: The v2.11.3 pane feels cramped and heavy (boxed starter cards with two-line subcaptions, a prompt menu, a scope pill, a lock notice, and a footer disclaimer stacked into 440px). The user wants the calm, generous negative space and restraint of the modern Gemini interface, rendered strictly in CogniTara's monochrome Light and Dark palette.
2. **Question-only tunnel vision**: Today Copilot rejects normal conversation and analytical questions (such as *"What is the most difficult question?"*, *"Why are students failing Q4?"*, or general teaching questions) because the backend only accepts `questions[]` and only knows how to output question edit patches.
3. **Locked to one page and one role**: Copilot only lives on the exam questions page and document importers. Both **Teachers** and **Admins** want a single animated Copilot button available on **every** page so they can chat, inspect exam results and item difficulty, or delegate real portal tasks from anywhere.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **One global Copilot across all Teacher and Admin pages** in both Offline Studio (`templates/_ct_shell.html`) and Online Cloud Portal (`web/components/portal/OfflineShell.tsx` + `web/app/p-host/layout.tsx`).
- **Calm, Gemini-inspired monochrome UI** inside a right-docked companion panel (420px default, expandable to 680px wide mode on desktop; full-screen sheet on mobile) with a bespoke animated monochrome CogniTara Copilot emblem, a personal greeting (`What can I help with, <Name>?`), at most 3 borderless context-aware suggestion lines, and one sculptural rounded pill composer at the bottom.
- **True general chatbot + school data analyst + agentic task runner**:
  - Natural multi-turn conversation (pedagogy, concept explanations, syllabus drafting, CogniTara help) with Markdown (headings, lists, bold, code, tables) and rendered KaTeX math.
  - Cross-page read tools for exam results, per-question item difficulty (pass rate, most missed question, top wrong distractor, average time), student profiles, class analytics, pending approvals, warning logs, audit logs, and exam status.
  - Safe agentic write tools for Teachers (question editing/auditing/generation with per-change checkboxes + Undo, creating exams/sections, activating/deactivating exams, toggling result release, pausing/resuming live attempts) and Admins (all teacher tools plus approving/rejecting pending students, bulk-approving pending students, resetting exam attempts, adding classes, creating teachers/students, toggling online portal access).
- **100% free AI cost model preserved**: Instant local deterministic engine (<5 ms, offline, zero API calls) + free AI waterfall (School BYOK NVIDIA NIM / Gemini / Groq / OpenRouter first, then CogniTara HQ free pool via Ed25519 desktop lease or portal session).
- **Safe by default**: Read tools execute autonomously inside the agent turn; every state-changing write action renders a concise monochrome confirmation card (or question diff card) and executes only when the user clicks Confirm/Apply, with 1-click Undo wherever reversible.

### Non-Goals
- No Student-facing Copilot. Student dashboards, exam rooms, and Common Entrance exam screens must NEVER load or render Copilot, so exam integrity stays airtight.
- **Common Entrance (`ce_*` tables) deferred (Builder-check call)**: On Offline Studio CE Admin pages, the global Copilot button still works for general chat and regular school exams/students/analytics, while CE-specific read/write tools against the 7 `ce_*` tables are out of scope for v2.12.0 (Copilot clearly states this if asked about Common Entrance records).
- No voice input / speech-to-text microphone or audio playback in this release (the Gemini screenshot's mic/waveform button is replaced by a clean Send / Stop control and a subtle `+` context/prompt popover if needed).
- No database-stored permanent chat history table across devices/logins. Conversation threads live in browser `sessionStorage` (surviving navigation and admin PJAX swaps within a session, cleared on logout or New Chat).
- No new Python `pip` dependencies, no changes to `portal-sync.ts` backup sync format, and no changes to `ENGINE_RUNTIME_ABI = "py311-v2"` so the Windows desktop release remains a small delta patch (~5 MB).

### Anti-Goals (What Would Make This a Failure)
- Cluttered boxed suggestion cards, noisy status banners, multiple stacked badges, or cramped spacing inside the pane.
- Rainbow/multi-color Gemini gradients or neon glows. The UI and animated emblem must stay strictly within CogniTara's monochrome tokens (`--tc-*` / `--ct-*`) in both Light and Dark mode.
- Executing destructive or state-changing DB mutations without user confirmation, or allowing a Teacher to read/modify another teacher's unowned exam or run Admin-only actions.
- Breaking existing question editing workflows (Smart Document Import, Bulk Import, Live Section Question Diff Review, diagram `image`/`image_data` preservation, atomic Undo) or existing unit tests.

---

## 3. Hard Project Constraints

- **Typography rule**: Zero banned long hyphens (`U+2014`, `U+2013`, and their HTML entities) anywhere in code, copy, comments, tests, or docs.
- **CSS mirror parity**: `static/css/cognitara-teacher-studio.css` and `web/public/static/css/cognitara-teacher-studio.css` (plus any shared CSS file modified) must remain byte-identical; bump `?v=` query parameter in `web/app/p-host/layout.tsx` whenever CSS changes.
- **No `web/middleware.ts`**: Preserve Next.js `p-host` rewrite architecture.
- **No dirty `exam.db` commits**, no secrets logged or printed.
- **Offline Studio compatibility**: Must work cleanly on Python 3.11/3.12 stdlib HTTP (`urllib.request`, no `requests` dependency), SQLite3, Flask CSRF header injection (`X-CSRFToken`), Waitress WSGI streaming, and Admin PJAX (`static/js/cognitara-pjax.js`) without breaking or duplicating DOM listeners across PJAX swaps.
- **Existing test invariants**: Preserve `tests/test_ai_question_copilot.py` static wiring checks (`js/cognitara-ai-copilot.js`, `openLiveAiCopilot()`, `id="secCopilotMount"`, `id="bulkCopilotMount"`, `StagedQuestionCopilotBar`, `SavedSectionCopilotModal`) and `tests/test_v2103_updater_and_window_controls.py` version/ABI invariants.

---

## 4. Approaches Considered and Selection

### Approach A: Full Multi-Tool Agentic Copilot with 1-Click Confirmations *(Selected)*
- **Summary**: Global docked Gemini-style Copilot mounted once in both shells (`_ct_shell.html` and `OfflineShell.tsx` / `p-host/layout.tsx`), backed by a mirrored 3-tier engine (instant local fast-path + autonomous multi-step JSON read-tool loop + confirmed write actions with Undo) in Python (SQLite) and TypeScript (Neon Postgres).
- **Trade-offs**: Touches both Flask and Next.js backends and keeps tool schemas mirrored across two languages; multi-step AI turns take 2 to 5 seconds on the free AI waterfall. In return, users get genuine cross-page intelligence (ask *"what is the most difficult question in SS 2 Physics?"* from any page), natural chat, offline local shortcuts, and safe Admin + Teacher automation.

### Approach B: Page-Scoped Single-Shot Assistant *(Rejected)*
- **Summary**: Same UI, but only pre-fetches data from the active URL in one LLM call with no tool loop.
- **Why rejected**: Cannot answer cross-page questions (e.g., inspecting results from the Admin Dashboard) or combine lookups with actions, falling short of true agentic behavior.

### Approach C: Zero-Click Auto-Executing Agent *(Rejected)*
- **Summary**: Same multi-tool loop, but mutates DB records immediately without a confirmation card.
- **Why rejected**: High blast radius on live exams, student attempts, and registrations if a free-tier LLM misreads an ambiguous prompt.

---

## 5. UX, Visual, and Motion Specification

### 5.1 Global Top-Bar Copilot Button (Every Teacher & Admin Page)
- Placement: Inside `.ct-topbar__actions` in both `_ct_shell.html` (`admin_shell_start` and `teacher_shell_start`) and `OfflineShell.tsx`, directly beside the `Ctrl K` search trigger and theme toggle.
- Visual form: Compact monochrome pill button (`height: 34px`, rounded capsule) featuring the **custom animated CogniTara Copilot emblem** (`18px`) + label `Copilot` (label hides below `640px` so mobile topbar stays clean, keeping the animated icon button).
- Active state: Subtle elevated monochrome border + emblem shifts to active state when the pane is open (`aria-pressed="true"`).
- Keyboard shortcut: `Ctrl+J` / `Cmd+J` (or `Alt+C` fallback) toggles the pane; `Escape` closes the pane without closing underlying page modals.
- Question page / Importer integration:
  - Existing header button on `exam_questions.html` and `web/app/p-host/teacher/exam/[examId]/questions/page.tsx` opens the **same unified global Copilot pane** pre-bound to the active section's live questions.
  - Smart Document Import modal and Bulk Import page keep a compact, quiet launcher pill (`Ask Copilot to review these N questions...`) that opens the same unified pane bound to the staged questions list (and seamlessly switches context back to the page when the import modal closes).

### 5.2 Custom Animated CogniTara Copilot Emblem ("The CogniTara Prism Star")
Instead of a generic static 4-point sparkle, build a bespoke inline SVG mark (`.ct-cop-emblem`) used in the topbar button, the empty-state centerpiece (`44px`), and assistant turn avatars (`22px`):
- **Geometry**: A precision monochrome composition consisting of:
  1. An outer subtle orbital aperture ring (2 opposing hairline arcs with rounded caps).
  2. A central sculpted 4-pointed astroid star with slightly concave cubic curves (inspired by precision optical lenses, matching CogniTara's crisp geometric brand language).
  3. An inner breathing core diamond (inverted polarity or subtle translucent facet) plus two tiny orbital satellite dots along the aperture arcs.
- **4 Distinct Choreographed Motion States** (100% GPU-composited `transform` and `opacity` only, honoring `prefers-reduced-motion: reduce`):
  1. **Idle (Hero & Topbar)**: Slow, hypnotic breathing on the inner core (`4.5s ease-in-out`) and gentle micro-counter-rotation on the outer hairline arcs (`18s linear` at subtle low opacity) so it feels alive without distracting.
  2. **Hover / Press**: Springy magnetic focus (`cubic-bezier(0.22, 1, 0.36, 1)`) where the outer arcs snap 45 degrees inward toward the star and the core brightens crisply.
  3. **Thinking / Tool Running**: Fluid orbital choreography (`1.6s` cycle): the outer arcs accelerate into a smooth asymmetric sweep, the central astroid performs a gentle 90-degree elastic pulse, and the satellite dots trace the perimeter.
  4. **Done / Confirmation Pulse**: Single crisp settle-pulse (`420ms`) snapping back into calm idle alignment.
- **Strict Monochrome**: Uses `currentColor` and monochrome alpha steps (`var(--tc-ink)`, `var(--tc-surface)`, `var(--tc-ink-3)`) so it looks sculptural and razor-sharp in both pure Light (deep ink on paper) and pure Dark (crisp alabaster on obsidian).

### 5.3 Docked Gemini-Inspired Companion Panel Layout
- **Geometry**:
  - Desktop (`>= 1200px`): Docked on the right edge (`width: 420px` default; expands to `width: 680px` when the user clicks the Expand button in the pane header). Smoothly pushes `.ct-main` (`padding-right`) and shifts Bootstrap/custom modals so page content stays visible beside it.
  - Tablet (`768px` to `1199px`): Overlays from the right (`width: 420px`) with a quiet translucent scrim.
  - Mobile (`< 768px`): Full-viewport sheet (`100vw x 100dvh`) with safe-area bottom padding.
- **Minimal Top Chrome (Single Quiet Row, 52px)**:
  - Left: Small animated emblem + title `Copilot` + subtle inline context dot/label only when bound to a specific exam/section/import (e.g. `SS 2 Maths · Section A`, truncated cleanly, never wrapping).
  - Right: Only 3 quiet icon buttons: **New chat** (pencil/plus), **Expand / Compact** (desktop only), **Close** (`X`). No noisy badges or multi-row headers.
- **Calm Gemini Empty State (Centered Vertical Breathing Room)**:
  - Generous whitespace above and below.
  - Centered `44px` animated CogniTara Prism Star emblem (with a whisper-quiet monochrome radial surface halo, zero color).
  - Clean two-line personal greeting in `--ct-font-sans` (`22px`, weight 500, tight tracking `-0.02em`):
    `What can I help with,`
    `<FirstName or SchoolName>?`
  - **Maximum 3 borderless starter rows** directly below (matching the Gemini screenshot: clean `18px` line icon + single-line prompt text, zero card borders, zero subtitles, subtle hover pill highlight).
  - Context-aware 3 starters (auto-selected by current page and role):
    - *Question / Import page*: (1) `Check if every answer key is correct`, (2) `Which question is the hardest or unclear?`, (3) `Remove all explanations`
    - *Results / Analytics page*: (1) `What is the most difficult question?`, (2) `Summarize student performance and weak spots`, (3) `Which students need extra help?`
    - *Admin pages (Overview / Approvals / Control)*: (1) `Show pending approvals and active exams`, (2) `What were the hardest questions across exams?`, (3) `Check recent warning and audit logs`
    - *General Teacher pages*: (1) `Summarize my exam results and scores`, (2) `Which question did students miss most?`, (3) `Draft 5 practice questions on a topic`
- **Conversation Thread**:
  - **User turn**: Right-aligned soft monochrome pill bubble (`border-radius: 20px`, generous padding, max-width 84%).
  - **Assistant turn**: Full-width calm editorial typography (no heavy outer box around prose, just like Gemini):
    - Small `20px` emblem header + live streamed per-tool working status line (`Checking exam results...` -> `Analyzing 25 questions...` with subtle monochrome shimmer, streamed via NDJSON `status` events while the agent loop executes).
    - Clean rendered Markdown (paragraphs, bullet/numbered lists, compact responsive tables for rankings/difficulty breakdowns, inline code) + rendered KaTeX math (`$...$` and `$$...$$`).
    - When proposing **Question Edits** (`question_patch`): Renders the refined, spacious monochrome Audit Summary + per-change checkboxes + before/after preview + `Apply N changes` / `Discard` + `Undo` after apply. Works both on active Question/Import pages AND cross-page (displaying the target `Exam · Section` header when editing from another page).
    - When proposing **Agent Actions** (`proposed_actions`, e.g., approve students, activate exam, reset attempt, create exam): Renders a crisp, minimal **Action Confirmation Card** showing:
      - Action icon + plain-English title (e.g., `Approve 4 pending students`)
      - Key details list (affected names/exam/class, clearly readable)
      - Primary monochrome button `Confirm` + ghost button `Cancel`
      - After execution: crisp checkmark state + result message + `Undo` button if reversible + automatic soft refresh of the active page's visible data when relevant!
    - Optional compact inline follow-up chips (maximum 2 quiet pills after a completed turn, never crowding the screen).
- **Sculptural Bottom Pill Composer (Gemini-Inspired)**:
  - Single floating rounded capsule (`border-radius: 26px`, subtle 1px border + soft shadow, expands gracefully up to 5 lines as you type).
  - Inside the capsule:
    - Left: Quiet `+` button (opens a tiny clean menu for quick context info or inserting a starter prompt, replacing the clumsy bulky toolbar).
    - Center: Clean borderless auto-growing textarea (`Message Copilot...`).
    - Right: Circular monochrome **Send** arrow button (morphs into a crisp monochrome **Stop** square button while generating).
  - Below the capsule: Single ultra-quiet centered line (`11px`, muted ink): `Copilot can make mistakes. Actions wait for your confirmation.` (No second lock banner, no stacked pills.)

---

## 6. Backend Architecture (Mirrored Offline + Online)

### 6.1 Endpoints and Dual Transport (NDJSON Stream + Plain JSON)

**Transport Call (Builder-check call):** Both `/api/copilot/chat` (Flask) and `/api/v1/ai/copilot-agent` (Next.js) inspect the `Accept` header:
- When `Accept` includes `application/x-ndjson` (used by the Copilot UI): returns a streamed `application/x-ndjson` response emitting newline-delimited JSON events as each step runs:
  - `{"event": "status", "label": "Checking item difficulty for SS 2 Physics..."}`
  - `{"event": "done", "payload": { ...standard response JSON... }}`
  - `{"event": "error", "message": "..."}`
- Otherwise (default `application/json`, used by tests and direct API callers): returns the final `payload` JSON directly with HTTP 200.

#### Offline Studio (Flask)
1. `POST /api/copilot/chat` (available to authenticated `teacher_id` or `admin_id`; rejects students/guests with 401):
   - Request JSON:
     ```json
     {
       "message": "What is the most difficult question in SS 2 Physics?",
       "history": [
         {"role": "user", "content": "..."},
         {"role": "assistant", "content": "..."}
       ],
       "page_context": {
         "role": "teacher",
         "route": "/teacher/exam/12/results",
         "page_type": "exam_results",
         "exam_id": 12,
         "section_id": null,
         "student_id": null,
         "class_name": "SS 2",
         "staged_questions": []
       }
     }
     ```
   - Final Response Payload JSON:
     ```json
     {
       "ok": true,
       "mode": "local | ai",
       "provider": "local | nvidia | gemini | groq | openrouter",
       "provider_label": "Instant | NVIDIA NIM | ...",
       "reply_markdown": "Question 7 was the most difficult...",
       "tool_trace": [{"tool": "get_exam_item_difficulty", "label": "Checked item difficulty for SS 2 Physics"}],
       "question_patch": null,
       "proposed_actions": [],
       "followups": ["Fix Q7 distractors", "Show students who missed Q7"]
     }
     ```
     When `question_patch` is present, it includes `{target_mode: "staged | live", target_exam_id, target_section_id, exam_name, section_name, summary, ops, verifications, stats}` so the global Copilot pane can apply and undo question patches both on the active question page and cross-page from any other screen!
2. `POST /api/copilot/execute` (executes confirmed write action(s) or Undo token):
   - Request JSON: `{"action_type": "...", "params": {...}, "undo": false, "undo_payload": {...}}`
   - Re-checks role (`admin` vs `teacher`) and record ownership on the server before touching SQLite; writes to `audit_logs`; returns `{ok, message, undo_payload, refresh_hint}`.
3. Existing `POST /teacher/api/ai_copilot_questions` stays untouched and fully backwards-compatible for existing tests and legacy callers.

#### Online Cloud Portal (Next.js)
1. `POST /api/v1/ai/copilot-agent` (authenticated via `requirePortalAccess(req, ["teacher", "admin"])`):
   - Exact same request, NDJSON/JSON transport, and response contract as Flask `/api/copilot/chat`, executing read tools directly against Neon Postgres (`portal_*` tables scoped strictly to `session.schoolId` and teacher RBAC).
2. `POST /api/v1/ai/copilot-execute` (authenticated via `requirePortalAccess(req, ["teacher", "admin"])`):
   - Exact same contract as Flask `/api/copilot/execute`, executing confirmed actions against Neon Postgres (`portal_*` tables + `portal_audit_logs`) with strict RBAC and `school_id` scoping.
3. `POST /api/v1/ai/copilot-chat` (secure server-prompted agent relay for Offline Studio schools without local BYOK keys):
   - **Security & Quota Call (Builder-check call)**: Does NOT accept arbitrary client-supplied `system` prompt strings (prevents open-relay abuse of HQ's free keys). Instead, the server constructs the fixed CogniTara Copilot system prompt from validated `{ role, page_context, history, message, tool_observations, turn_id }` and runs one step of the HQ free AI waterfall (`NVIDIA -> Gemini -> Groq -> OpenRouter`), returning the parsed structured step `{ok, provider, provider_label, model, step}`.
   - Authenticated via `x-cognitara-license-lease` (Ed25519 verified) or portal session/HQ admin.
   - **Per-turn quota**: Rate-limited per **user turn** (`turn_id`, max 3 tool rounds + 1 final step per `turn_id` without re-charging quota) at 60 turns/hour on the HQ free pool (250 turns/hour when School BYOK is configured).
4. Existing `POST /api/v1/ai/copilot-questions` stays untouched and backwards-compatible.

### 6.2 Three-Tier Agent Execution Pipeline

#### Tier 1: Instant Local Fast-Path (<5 ms, $0 quota, works 100% offline)
Before spending any LLM call:
- **Question edit commands** (when `staged_questions` or active `section_id` questions are in context): If the prompt matches existing deterministic question edit rules (`remove explanations`, `remove question 10`, `delete Q3-Q6`, `keep first 20`, `remove duplicates`, `set Q4 answer to C`, `shuffle options`, `swap options A and B`, `mark mandatory`, `strip numbering`), execute locally and return `question_patch` immediately.
- **Direct local analytics/status fallback** (works even when 100% offline with zero API keys):
  - When online with AI configured, natural/open-ended analytics questions proceed to Tier 2 so Copilot gives rich explanations alongside exact DB numbers.
  - When offline or if all AI providers fail/rate-limit, deterministic local shortcuts handle common queries directly against SQLite/Postgres (`pending students`, `active exams`, `most difficult question` on active or named exam, `school overview`) so teachers and admins still get immediate grounded answers.

#### Tier 2: Multi-Step Tool-Calling Agent Loop (Provider-Agnostic JSON Protocol)
Free-tier providers (NVIDIA NIM Nemotron, Gemini 2.5 Flash, Groq Llama 4, OpenRouter) vary widely in native OpenAI `tools` support and reliability. To guarantee **rock-solid reliability across all 4 providers**, the agent uses a strict JSON envelope protocol:
- The server-owned system prompt gives the model the user's verified role (`teacher` or `admin`), current page context, available read tools, and available write actions, and instructs it to output a single JSON object matching one of 3 schemas:
  1. **Call read tool(s)**:
     `{"type": "tool_calls", "calls": [{"tool": "get_exam_item_difficulty", "args": {"exam_id": 12}}]}`
  2. **Final answer (with optional proposed write actions)**:
     `{"type": "final", "reply_markdown": "...", "proposed_actions": [...], "followups": ["...", "..."]}`
  3. **Delegate to specialized Question Patch Engine (Cross-Page Capable, Builder-check call)**:
     `{"type": "delegate_question_copilot", "prompt": "...", "target_mode": "staged | live", "exam_id": 12, "section_id": 34}`
     - Works both when the user is on a Question Bank / Import modal AND cross-page (e.g., clicking `"Fix Q7 distractors"` from the Results page).
     - If `exam_id` has a single section, `section_id` is resolved automatically; if multiple sections exist and the target question is unambiguous (e.g. by question ID/stem) it resolves automatically, otherwise Copilot asks which section to edit.
     - Delegates to the battle-tested batching, verification, diagram-preserving `ai_question_copilot` engine and attaches target metadata (`target_exam_id`, `target_section_id`, `exam_name`, `section_name`) to `question_patch`. Applying from any page posts directly to the section bulk-ops endpoint and triggers live DOM sync if the user happens to be viewing that section!
- **Loop guardrails**:
  - Maximum **3 tool-call rounds** per user message (typically 1 round for 90% of queries: e.g. fetch item difficulty -> answer).
  - Tool outputs are compactly formatted and capped (e.g., top 30 rows / 12 KB max) so context stays fast and never blows free-tier token limits.
  - If the LLM outputs plain text instead of JSON on a pure chat prompt, gracefully treat it as `{"type": "final", "reply_markdown": raw_text}` so general chat NEVER fails with a JSON parse error!
  - Multi-turn memory: accepts last **10 messages** from client `history` (truncated cleanly per message) so follow-ups like *"Why did students pick option C on that one?"* or *"Now deactivate that exam"* resolve naturally.

#### Tier 3: Complete Role-Scoped Tool Catalog

##### Read Tools (Auto-Executed, Zero Mutation)
| Tool Name | Roles | What It Queries (SQLite & Postgres) |
|---|---|---|
| `get_school_overview` | Admin, Teacher | Counts of exams (active/inactive/deactivated), students (approved/pending), teachers, completed attempts, average score, recent warnings (teacher sees scoped summary of their classes/exams). |
| `list_exams` | Admin, Teacher | Lists exams (`id`, `name`, `class`, `subject_tag`, `active`, `deactivated`, `duration`, `question_count`, `attempt_count`, `avg_score`). Filterable by `class_name`, `query`, or `active_only`. Teacher scoped per Section 6.3. |
| `get_exam_results_summary` | Admin, Teacher | Given `exam_id` (or `exam_name` fuzzy match): attempt count, average/median/highest/lowest score, pass rate (`>= 50%`), grade distribution, top 5 students, and bottom 5 struggling students. |
| `get_exam_item_difficulty` | Admin, Teacher | Given `exam_id` (or `exam_name`): computes per-question stats (`question_index`, `question_id`, `section_id`, `question_text`, `attempts`, `correct_count`, `accuracy_pct`, `wrong_pct`, `most_common_wrong_option`, plus `avg_time_sec` on SQLite and `null` on Postgres) sorted hardest-first or easiest-first. **Online Portal call (Builder-check call)**: reads `portal_attempts.answers_json` for online attempts without altering `portal-sync.ts`; if an exam only has offline-synced summary attempts (`answers_json = {}`), returns `item_data_unavailable_reason` alongside overall exam score stats so Copilot states this transparently instead of inventing numbers. |
| `get_exam_questions` | Admin, Teacher | Loads questions for an exam/section (`index`, `id`, `section_id`, `question`, `options A-D`, `answer`, `explanation`, `has_image`) so Copilot can discuss, explain, or critique specific questions in normal chat. |
| `search_students` | Admin, Teacher | Searches students by name, username, class, or status (`approved` / `pending`), returning recent exam averages. Teacher scoped per Section 6.3. |
| `get_student_performance` | Admin, Teacher | Detailed exam history, average vs class average, best/worst subjects, and warnings for a specific student. |
| `get_class_analytics` | Admin, Teacher | Class-level performance breakdown across exams, average score, pass rate, and weakest subjects/exams. |
| `list_pending_students` | Admin | Lists pending student registrations (`id`, `full_name`, `username`, `class`, `specialisation`, `registered_at`). |
| `list_teachers` | Admin | Lists teachers (`id`, `full_name`, `username`, `teaching_classes`, `class_teacher_of`, `exam_count`). |
| `get_warning_logs` | Admin, Teacher | Recent integrity/anti-cheat warnings (filterable by `exam_id` or `student_name`). Teacher scoped per Section 6.3. |
| `get_audit_logs` | Admin | Recent administrative audit trail entries. |
| `get_live_attempts` | Admin, Teacher | Currently in-progress/paused student attempts (`student_name`, `exam_name`, `progress`, `warnings_count`, `is_paused`, `resume_requested`). |

##### Write Actions (Rendered as 1-Click Confirmation Cards, Server-Validated on Execute)
| Action Type | Roles | What It Does | Reversible / Undo? |
|---|---|---|---|
| `question_ops` | Admin, Teacher | Edit, audit-fix, add, or remove questions in active section, cross-page target section, or staged import (uses existing diff review checkboxes). | Yes (atomic 1-click Undo) |
| `toggle_exam_active` | Admin, Teacher | Activate or stop an exam (`active = true/false`). | Yes (Undo flips back) |
| `deactivate_exam` / `reactivate_exam` | Admin | **Safe Undo Parity Call (Builder-check call)**: Sets `active = 0, deactivated = 1` (with optional note) WITHOUT auto-submitting or erasing live student attempts (matching Cloud Portal behavior on both platforms). If live attempts exist, the confirmation card displays a warning count; Undo restores prior `active` and `deactivated` flags cleanly. | Yes (Undo restores exact prior flags) |
| `toggle_result_release` | Admin, Teacher (if allowed) | Release or hide student results for an exam. | Yes (Undo flips back) |
| `create_exam` | Admin, Teacher | Create a new exam (`name`, `class_name`, `duration`, `subject_tag`, `specialisation`, `calculator_type`, `max_warnings`) with default `Section A`, returning a link to open it. | Yes (Undo deletes empty exam if zero attempts) |
| `pause_or_resume_attempt` | Admin, Teacher | Pause or resume a live student attempt or all live attempts on an exam. | Yes |
| `approve_pending_students` | Admin | Approve one, selected, or all pending student registrations (with optional class filter). | No (clearly labeled in card) |
| `reject_pending_student` | Admin | Reject a pending student registration. | No (marked cautionary) |
| `reset_student_attempt` | Admin | Reset a student's exam attempt so they can retake it. | No (marked cautionary) |
| `add_class` | Admin | Add a new class (e.g. `SS 1`, `JSS 3`) to School Settings. | Yes (Undo removes class if empty) |
| `create_student` | Admin | Register an approved student account (`full_name`, `username`, `class_name`, `specialisation`, temporary password shown once). | Yes (if zero attempts) |
| `create_teacher` | Admin | Create a teacher account (`full_name`, `username`, `teaching_classes`, temporary password shown once). | Yes (if zero exams) |
| `toggle_online_portal` | Admin (Cloud Portal) | Enable/disable Online Portal, teacher online access, or student online access, or set portal notice banner. | Yes (Undo restores previous flags) |
| `navigate` | Admin, Teacher | Soft navigation suggestion button (e.g. `Open SS 2 Physics Results` or `Open Pending Approvals`) rendered as a clean action link, never forces page jump without click. | N/A |

### 6.3 Security and RBAC Invariants
- **Role enforcement is strictly server-side**: Never trust `page_context.role` from the client. Flask reads `session["admin_id"]` / `session["teacher_id"]`; Next.js reads `gate.session.role` and `gate.session.schoolId` from the signed portal cookie.
- **Exact Teacher Scoping Policy (Builder-check call)**:
  - **Exams (read & write)**: Accessible to a Teacher iff `exam.teacher_id == current_teacher_id` OR (`exam.teacher_id IS NULL` AND `exam.class IN teacher_assigned_classes`). Another teacher's exam (`teacher_id IS NOT NULL AND teacher_id != current_teacher_id`) is strictly denied.
  - **Students, Results & Class Analytics (read)**: Scoped strictly to students in `teacher_assigned_classes` OR students who attempted an exam accessible to `current_teacher_id`. If a teacher has zero assigned classes, never fall back to dumping the whole school; return only records linked to their own exams.
  - **Admin-only tools & actions**: Strictly blocked for teachers (`403` server-side + omitted from the teacher prompt's tool catalog).
- **Student isolation**: Student routes do not include the Copilot button, script, or provider, and both `/api/copilot/*` and `/api/v1/ai/copilot-*` return HTTP `401`/`403` for student sessions.
- **Prompt-injection hardening**: Database content (student names, question text, warning messages) returned by read tools is passed inside clearly delimited data blocks, and write actions NEVER auto-execute without explicit human click on Confirm.

### 6.4 Page Context Bridge & Cross-Navigation Persistence
- **Offline Studio**:
  - `_ct_shell.html` renders the global topbar Copilot button and loads `static/js/cognitara-ai-copilot.js` (now upgraded into the unified Global Agentic Copilot + Question Bridge) on every Admin and Teacher page, exposing `window.CTCopilot.open(...)`, `window.CTCopilot.toggle()`, and `window.CTCopilot.registerPageContext(ctx)` (while keeping `window.CogniTaraAiCopilot` backwards-compatible!).
  - Auto-detects route context from `window.location.pathname` (e.g., `/teacher/exam/<id>/...`, `/admin/results`, `/admin/pending_students`, `/admin/student_profile/<id>`) plus explicit registrations from `exam_questions.html` and `import_exam.html` (which bind live section questions or staged import arrays + DOM sync callbacks).
  - Hooks into `cognitara-pjax.js` swap event (`ct:pjax:loaded` or `MutationObserver` on `#main`) so the docked pane stays open across Admin PJAX transitions while automatically updating its page context pill!
  - Persists active thread messages + pane width preference in `sessionStorage` (keyed by role + user) so normal Flask page navigations preserve the conversation.
- **Online Cloud Portal**:
  - New `CopilotProvider` mounted in `web/app/p-host/layout.tsx` (activates only when on `/admin/*` or `/teacher/*` shells via `OfflineShell.tsx`, never on `/student/*`, `/exam/*`, `/login`, or `/register`).
  - Pages like `questions/page.tsx`, `SmartDocumentImportModal.tsx`, and `import-exam/page.tsx` register their live/staged question callbacks into `useCopilotPageContext(...)`, so clicking the topbar Copilot button OR an inline importer button opens the exact same unified Gemini-style pane with zero duplicate drawers.

---

## 7. What Is Left to the Builder

The builder has full freedom on:
- Exact SVG path coordinates, bezier curves, keyframe timings, and micro-easing values for the custom CogniTara Prism Star animated emblem (within the monochrome, GPU-composited, 4-state spec above).
- Internal module decomposition (for example, splitting Python read tools, write executors, and agent loop into cohesive helper modules under `cognitara/services/` and TypeScript modules under `web/lib/`).
- Exact Markdown parser implementation (lightweight zero-dependency sanitizer/renderer in vanilla JS for Offline Studio + matching React Markdown+KaTeX renderer in Online Cloud Portal, with strict XSS escaping).
- Exact test file structure and Playwright visual verification scenarios (must verify Light + Dark, Desktop 1440 normal + expanded, Mobile 390, Offline Studio + Online Cloud Portal, general chat, item difficulty question, question edit + Undo, and Admin action confirm + Undo).

---

## 8. Release & Verification Plan (Post-Build)

1. Unit & integration tests: Python `pytest` (including all existing `tests/test_ai_question_copilot.py` tests + new tests for read tools, item difficulty calculation, RBAC enforcement, confirmed write execution, and Undo) + `python3 scripts/validate_architecture.py` + `npx tsc --noEmit` + `npm --prefix web run build` + `npm --prefix desktop run build`.
2. Playwright visual & interactive QA across Offline Studio and Online Cloud Portal (Light + Dark, 1440px docked + expanded, 390px mobile) with screenshot inspection before claiming completion.
3. Bump CogniTara Studio to **v2.12.0** (unchanged `ENGINE_RUNTIME_ABI = "py311-v2"`), push `main` and tag `v2.12.0`, verify Vercel production deployment and GitHub Actions Windows delta release, update Neon `platform_settings` to `2.12.0`, and present a visual showcase artifact.
