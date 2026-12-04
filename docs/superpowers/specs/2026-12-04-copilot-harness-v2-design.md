# CogniTara Copilot Harness v2 & Full-App Agentic Suite Design (`v2.14.0`)

**Date:** 2026-12-04
**Status:** Draft (pending Builder Check & user approval)
**Target Release:** CogniTara Studio & Cloud Portal `v2.14.0` (1-to-1 Offline SQLite + Online Neon Postgres parity)

---

## 1. Intent & Why

Live teacher testing of `v2.13.0` on `portal.cognitara.net/teacher` (Mrs Makinde) exposed four critical failures in the Copilot agent harness:

1. **"Maximum tool lookup steps" loop on simple tasks:** Asking `"turn on all exams"`, then `"yes"`, then `"Mathematics Multiple Choice Quiz"` repeatedly returned *"I reached the maximum tool lookup steps for this message. Please specify a single exam or class."* Root causes:
   - Write actions had no parameter schemas in the prompt and were not separated from read tools via native tool calling, causing the model to call `toggle_exam_active` as a read tool and hit `"Unknown read tool"` until the loop cap expired.
   - No bulk exam action (`bulk_toggle_exams`) existed.
   - No tool-call deduplication or write-in-read-slot auto-promotion existed.
   - Even on the final round, the prompt still invited `"either another tool_calls or final"`, letting a stubborn model hit the hard exit message.
2. **Empty-promise narration ("Let me fetch that for you") doing nothing:** Asking `"how many student are in the school"` and `"how many student are doing exam currently"` replied *"I need to check the school overview... Let me fetch that data for you"* and exited without calling any tool. Root causes:
   - The harness relied on raw text JSON prompting without native function calling (`functionDeclarations` / OpenAI `tools`) or strict JSON mode.
   - Replaying past assistant turns in `history` as plain Markdown caused in-context drift by turn 3-4 so the model stopped outputting JSON.
   - `parseCopilotAgentStep` / `parse_agent_step` wrapped any plain text as `type: "final"`, with no anti-narration recovery guard.
3. **Missing Teacher vs Admin RBAC refusals:** When teachers asked for admin-only data or actions, the prompt lacked an explicit permission boundary, and `sanitizeProposedActions` silently stripped unauthorized action cards while allowing the LLM's affirmative prose ("Click confirm below!") to reach the user.
4. **Missing Gemini-style `↳` follow-ups:** `followups` was optional and dropped to `[]` whenever the model drifted out of JSON or omitted the field, with no guaranteed follow-up synthesis.

Beyond fixing these failures permanently, the goal is to elevate CogniTara Copilot to its highest possible standard: deep knowledge of the entire CogniTara app, full Teacher & Admin agentic task coverage, proactive one-click smart workflows, strict security/RBAC + Undo, and a rigorous automated + live-model evaluation harness so regressions cannot ship.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **Rock-solid Harness v2:** Native tool calling (`functionDeclarations` on Gemini, `tools` on Groq/NVIDIA/OpenRouter) with automatic JSON-mode fallback, proper multi-turn tool-call/tool-result transcripts, anti-narration retry guard, write-tool-in-read-slot auto-promotion, duplicate-call deduplication, and forced final synthesis (`tool_choice: "none"` on the final round) so `"maximum tool lookup steps"` is eliminated.
- **Unbreakable RBAC & Honest Refusals:** Explicit role permission matrix in the server-owned prompt, explicit `scope` metadata on teacher-scoped read results, hard server-side refusal injection if a model ever attempts or proposes an admin-only action for a teacher, and HTTP 403 enforcement on every execute/read endpoint.
- **Guaranteed `↳` Follow-Ups:** Every successful assistant reply returns 2-3 context-aware, role-safe follow-up pills (and optional `closing_question`), using model output when present and a deterministic context-aware fallback generator whenever omitted.
- **Full-App Knowledge Base:** Server-owned, role-filtered CogniTara App Knowledge Map covering Offline Studio vs Online Cloud Portal, every Teacher & Admin screen/route, workflows, anti-cheat rules, calculator modes, KaTeX math, result release policies, and role limits.
- **Complete Teacher & Admin Agentic Suite (21 Read Tools + 34 Confirmed Write / Generation Actions):** Covers bulk exam controls, live invigilation controls, exam readiness audits, at-risk student analytics, longitudinal student progression, prompt-based question generation (no upload needed), exam duplication, section controls, and Admin-only roster/promotion/settings/teacher-workload operations. All mutating actions remain confirmation-gated with 1-click Undo where reversible.
- **Proactive Smart Workflows (Option B):** Clean monochrome `/` slash command palette and `+` Smart Workflows section (Daily Briefing, Pre-Exam Readiness Audit, At-Risk Students Report, Generate Exam Questions, Live Exam Control, Compare Classes, plus Admin-only Pending Approvals & Promote Class).
- **1-to-1 Dual-Stack Parity:** Exact behavioral, schema, security, and visual parity across Offline Studio (Flask + SQLite + vanilla JS) and Online Cloud Portal (Next.js 15 + Neon Postgres + React).
- **Real Automated + Live-Model Eval Harness:** 40+ deterministic/adversarial unit & integration tests (Python + TypeScript) PLUS a live-provider evaluation script testing Mrs Makinde's exact 5 prompts, RBAC refusals, bulk actions, question generation, and follow-ups against the live AI waterfall before release.

### Non-Goals
- Common Entrance (`ce_*`) tables remain explicitly out of scope (Copilot politely explains this if asked).
- Autonomous silent database mutations without user confirmation (every write action MUST render a confirmation card or reviewable question-patch card first).
- Changing CogniTara's monochrome Light+Dark visual language, adding third-party AI vendor branding, or breaking `ENGINE_RUNTIME_ABI` (`py311-v2`).

### Anti-Goals (Failure Conditions)
- Copilot ever replying *"I reached the maximum tool lookup steps"* on any normal or multi-step prompt.
- Copilot ever replying *"Let me check / fetch that for you"* without actually executing a tool.
- Copilot ever pretending to perform an Admin-only task for a Teacher, or silently dropping an unauthorized card while leaving an affirmative reply.
- Copilot ever omitting `↳` follow-up pills on normal turns, leaking raw JSON / internal tool names / vendor names, or emitting banned long dashes.

---

## 3. Approaches Considered

| Approach | Summary | Tradeoffs | Verdict |
|---|---|---|---|
| **Prompt-only patch on current text-JSON loop** | Keep raw text JSON prompting, add write-action schemas to prompt, raise `MAX_TOOL_ROUNDS`. | Still vulnerable to plain-text history drift by turn 3-4, still relies on brittle regex JSON recovery, still fails on empty-promise narration. | Rejected |
| **Option A: Native-Tool Harness + Complete Teacher/Admin Tool Suite** | Rebuild core engine on native function calling + JSON-mode fallback, anti-narration guard, RBAC refusal engine, guaranteed follow-ups, App Knowledge Map, 35+ tools, and full eval suite. | Fixes every harness failure and adds full capabilities, but users must know what to type to discover new analytics/briefing/generation workflows. | Strong baseline |
| **Option B: Option A + Proactive Smart Copilot Workflows (Selected)** | Everything in Option A PLUS `/` slash command palette and `+` Smart Workflows (Daily Briefing, Pre-Exam Readiness Audit, At-Risk Students Report, Topic Question Generator, Live Invigilation, Compare Classes, Admin Approvals/Promote). | Slightly larger frontend scope (~1 extra task across JS + TSX + CSS mirror), zero extra visual clutter at rest, maximum discoverability and daily value for teachers & admins. | **Selected by user** |

---

## 4. Technical Architecture

### 4.1 Rebuilt Agent Harness v2 (`web/lib/copilot-agent-prompt.ts`, `web/lib/ai-agent-copilot.ts`, `cognitara/services/ai_agent_copilot.py`, `web/app/api/v1/ai/copilot-chat/route.ts`)

#### A. Native Function Calling + Automatic JSON-Mode Fallback
Every provider step receives typed tool declarations built server-side from the actor's role:
- **Read Tools (direct native functions):** Each permitted tool in `READ_TOOL_CATALOG` is declared with strict JSON Schema `parameters` (exact types, enums, descriptions).
- **Action Staging Tool (`stage_action`):** A single native function for proposing confirmed write actions:
  ```json
  {
    "name": "stage_action",
    "parameters": {
      "action_type": "<enum of role-permitted WRITE_ACTION_CATALOG keys>",
      "title": "Short plain-English action card title (<= 100 chars)",
      "details": ["Bullet 1", "Bullet 2"],
      "cautionary": false,
      "params": { "...exact action parameters..." }
    }
  }
  ```
  Why `stage_action` as a native tool?
  - Models naturally invoke tools when asked to *do* something ("turn on all exams", "add 10 minutes", "create an exam").
  - `stage_action` **never mutates the database** during the agent loop. Instead, the harness immediately:
    1. Checks `WRITE_ACTION_CATALOG[action_type]` and `actor.role` (hard RBAC gate).
    2. Validates & enriches `params` against live DB scope (e.g., resolves `exam_name` -> `exam_id`, verifies teacher owns every target exam in `bulk_toggle_exams`, rejects `/admin/*` navigation for teachers).
    3. Appends the validated confirmation card to `stagedActions[]` (capped at 6 per turn, deduplicated by `(action_type, canonical_params)`).
    4. Returns `{ "staged": true, "card_title": "...", "note": "Confirmation card queued for the user. Do NOT say it has already executed; summarize clearly and tell the user to click Confirm below." }` as a tool result (or `{ "staged": false, "forbidden": true, "error": "..." }` if RBAC fails).
- **Question Delegation & Generation Tools (native functions):**
  - `edit_exam_questions(prompt, target_mode, exam_id?, section_id?, exam_name?)` -> routes to Question Copilot (`delegate_question_copilot`), returns a reviewable `question_patch` diff card.
  - `generate_exam_questions(topic, count, class_name?, subject?, difficulty?, exam_id?, section_id?, exam_name?, instructions?)` -> generates 1-25 fresh curriculum-aligned MCQs (with KaTeX `$...$` formulas, 4 options, verified answer A-D, and 1-sentence explanation) and returns a reviewable `question_patch` (`source_mode: "generated"`) with Target Exam/Section Picker + inline Create New Exam + atomic HMAC-signed Undo!
- **Terminal Structured Response Tool (`finish_response` - optional fast-path):**
  - Declared as `finish_response(reply_markdown, closing_question?, followups[])` so native-tool models can deliver clean Markdown + `closing_question` + 2-3 `followups[]` in one structured call.
  - If the model responds with normal text directly instead of calling `finish_response`, the harness accepts it smoothly (after running the Anti-Narration Guard) and synthesizes guaranteed `followups[]`.
- **Provider Transport Mapping:**
  - **Gemini (`generativelanguage.googleapis.com`):** Uses `tools: [{ functionDeclarations }]` + `toolConfig: { functionCallingConfig: { mode: "AUTO" | "ANY" | "NONE" } }`. Proper multi-turn `contents` with `model` `functionCall` parts and `user` `functionResponse` parts.
  - **Groq / NVIDIA / OpenRouter (OpenAI-compatible):** Uses `tools: [{ type: "function", function: { name, description, parameters } }]` + `tool_choice: "auto" | "required" | "none"`. Proper multi-turn `assistant` `tool_calls` and `tool` (`tool_call_id`) messages.
  - **Automatic JSON-Mode Fallback:** If a specific provider/model rejects `tools` (HTTP 400/422 mentioning tool/function calling unsupported), the call transparently retries that model with `response_format: { type: "json_object" }` (or Gemini `responseMimeType: "application/json"`) using our compact structured envelope (with write-action parameter schemas explicitly included and prior assistant history wrapped inside a single structured conversation summary so plain-text history drift cannot occur).

#### B. Loop Resilience & State Machine Guards (Both Online & Offline)
1. **`MAX_TOOL_ROUNDS = 5` (with forced synthesis on the final round):**
   - Rounds `0..4`: tools enabled (`mode: "AUTO"` / `tool_choice: "auto"`).
   - Round `5` (final round): **tools disabled (`mode: "NONE"` / `tool_choice: "none"`)** with explicit instruction: *"Synthesize a clear, helpful final answer from the verified data already gathered. Do not ask to call more tools."*
   - Result: `"I reached the maximum tool lookup steps"` is **architecturally impossible** when any provider responds.
2. **HQ Relay Compatibility (`web/app/api/v1/ai/copilot-chat/route.ts`):**
   - Raise per-turn sub-step limit from `4` to `7` (`peekTurnSubstep`: `existing.count >= 7`) to comfortably cover up to 5 tool rounds + 1 anti-narration retry + 1 final synthesis under 1 single hourly turn credit.
   - Accept optional `tool_choice_mode?: "auto" | "required" | "none"` and `staged_actions_count?: number` in the relay request body (strictly allowlisted enum, never arbitrary prompt text), and reconstruct real multi-turn `tool_calls` / `tool` response messages from `tool_observations` (each observation carries `call_id`, `tool`, `args`, `result`/`error`).
3. **Write-Action-in-Read-Slot Auto-Promotion:**
   - If a model (especially in JSON fallback mode) emits a write action name (e.g., `toggle_exam_active` or `bulk_toggle_exams`) as a direct tool call instead of calling `stage_action`, the harness automatically routes it through `stage_action` (running full RBAC + param validation!) instead of throwing `"Unknown read tool"`.
4. **Duplicate Tool-Call Deduplication:**
   - Normalize `(tool_name, canonical_sorted_args_json)` into a `seenCalls` set per turn.
   - If a model repeats an identical call, skip re-querying DB and return `{ already_fetched: true, note: "You already have this exact result above. Use it to stage an action or give your final answer now." }`. If an entire round consists solely of duplicate calls, immediately flip `forceFinal = true` for the next step.
5. **Anti-Narration / Empty-Promise Guard (Max 1 Retry):**
   - Triggered ONLY if `round === 0`, `toolObservations.length === 0`, `stagedActions.length === 0`, `retriedNarration === false`, and the returned text matches an unfulfilled lookup/action promise regex (e.g., `/(?:let me|i(?:'ll| will| need to| am going to))\s+(?:check|fetch|look\s*up|pull|retrieve|inspect|gather|query|find\s+out|verify)\b/i`) while lacking concrete numbers/tables/refusal/clarification.
   - Automatically triggers one retry with `tool_choice_mode = "required"` (Gemini `mode: "ANY"`) and nudge *"Do not narrate that you will check data. Call the required tool immediately, or refuse clearly if the request requires Administrator access."*
6. **Hard RBAC Refusal Guard (Defense-in-Depth):**
   - **Layer 1 (Prompt):** Dedicated `ROLE PERMISSION BOUNDARY` block in the system prompt explicitly states whether the user is a Teacher or Administrator, enumerates every Admin-only capability, and commands immediate, polite refusal + safe teacher alternative whenever a Teacher requests any Admin-only read or write.
   - **Layer 2 (Deterministic Pre-Check / Tool Denial):** If a Teacher calls or stages an Admin-only tool/action (or targets another teacher's exam/unassigned class), the tool layer records `deniedAttempts.push({ name, reason })` and returns `{ forbidden: true, error: reason }`.
   - **Layer 3 (Post-Check on Final Reply):** If `deniedAttempts.length > 0` and `stagedActions.length === 0` and the final text accidentally claims an action was prepared or succeeded (e.g., *"Click Confirm below"* or *"Done"* without mentioning permission/administrator), the harness replaces/prepends a crisp, accurate RBAC refusal explaining that Administrator access is required.
   - **Layer 4 (Execution Gate):** `/api/copilot/execute` and `/api/v1/ai/copilot-execute` continue to enforce strict server-side role & ownership checks (HTTP 403) plus HMAC-SHA256 Undo signatures.
7. **Guaranteed Follow-Up Synthesis (`ensureFollowups`):**
   - Every successful `final` payload passes through `ensureFollowups(role, pageContext, toolTrace, stagedActions, replyMarkdown, modelFollowups)`.
   - If the model provided 2-3 valid role-safe follow-ups (filtered to remove any Admin-only suggestion for Teachers, vendor names, or long dashes), use them.
   - If the model returned fewer than 2 follow-ups, fill up to 3 crisp, contextual follow-ups derived from the tools executed, staged actions, actor role, and page context (e.g., after `bulk_toggle_exams` -> `"Run pre-exam readiness check"`, `"Show live exam attempts"`, `"Compare my classes"`; after `get_live_attempts` -> `"Check integrity warnings"`, `"Show my active exams"`, `"Find at-risk students"`; after RBAC refusal -> permitted teacher equivalents).
   - Also guarantees `followups` on `delegate_question_copilot`, `generate_exam_questions`, local fast-paths, and upload extraction turns.

---

### 4.2 Full-App Knowledge Base (`COGNITARA_APP_KNOWLEDGE`)

Embedded server-side inside `buildCopilotSystemPrompt` / `build_agent_system_prompt` (concise ~450 tokens, role-filtered so teachers never see admin route links):
- **Deployment Modes:** Offline Studio (desktop LAN server, SQLite WAL, works without internet, syncs to Cloud when online) vs Online Cloud Portal (`portal.cognitara.net`, Neon Postgres, school code login, controlled via Cloud & Online Portal Control).
- **Exact Navigation Routes (Platform-Aware via `pageContext.platform` or default):**
  - *Online Portal Teacher:* `/teacher` (Dashboard), `/teacher/exams-management` (Exam Control Center), `/teacher/create-exam` (Create Exam), `/teacher/import-exam` (Smart Document Importer), `/teacher/exam/<id>/questions` (Question Bank & Sections), `/teacher/support` (Live Technical Support), `/teacher/analytics` (Class Analytics), `/teacher/progression` (Student Progression), `/teacher/results/<id>` (Exam Results).
  - *Offline Studio Teacher:* `/teacher` (Dashboard), `/teacher/exams-management`, `/teacher/create_exam`, `/teacher/exam/<id>/questions`, `/teacher/exam/<id>/settings`, `/teacher/technical_support`, `/teacher/analytics`, `/teacher/progression`.
  - *Online Portal Admin:* `/admin`, `/admin/exams-management`, `/admin/add-exam`, `/admin/results`, `/admin/school-analytics`, `/admin/support`, `/admin/exam-attempts`, `/admin/pending-students`, `/admin/students`, `/admin/add-student`, `/admin/teachers`, `/admin/add-teacher`, `/admin/school-settings`, `/admin/cloud`, `/admin/audit-logs`, `/admin/warning-logs`, `/admin/add-admin`.
  - *Offline Studio Admin:* `/admin`, `/admin/exams-management`, `/admin/add_exam`, `/admin/results`, `/admin/school_analytics`, `/admin/technical_support`, `/admin/pending_students`, `/admin/students`, `/admin/add_student`, `/admin/teachers`, `/admin/add_teacher`, `/admin/school-settings`, `/admin/audit_logs`, `/admin/warning_logs`, `/admin/add_admin`.
- **Feature Semantics:** Exam Active vs Deactivated (only Admin can deactivate/reactivate; Teacher can start/stop own exams), Result Release Policy (`allow_teacher_release` controls whether Teachers can toggle result visibility), Anti-Cheat Warnings & Auto-Pause / Resume Requests, Calculator modes (`none`, `simple`, `advanced`), Smart Document Importer formats (`.docx`, `.pdf`, `.xlsx`, `.csv`, `.txt`, photos), KaTeX math (`$...$`) & chemistry (`$\ce{...}$`), Common Entrance is out of Copilot scope.
- **Strict Role Boundary Summary:**
  - *Teacher CAN:* Inspect and manage their own exams (and unassigned-class exams in their assigned classes), toggle/bulk-toggle active state, release results (if school allows), edit exam settings, manage sections, duplicate/delete empty own exams, edit/audit/generate questions, monitor & invigilate live attempts on their exams (pause, resume, approve resume, add/subtract time, reset warnings, force-submit), view analytics/progression/at-risk students for their assigned classes/exams.
  - *Teacher CANNOT (MUST REFUSE IMMEDIATELY):* View school-wide totals outside assigned classes, list all teachers, view teacher workload, view audit logs, view/approve/reject pending student registrations, create/edit/delete students or teachers or classes, promote students across classes, change school settings, toggle Online Portal access, reset completed student attempts, deactivate/reactivate exams, clear warning logs, or access another teacher's exams.

---

### 4.3 Complete Read Tool & Write Action Catalog (1-to-1 SQLite + Postgres Parity)

#### Read Tools (21 Total)
| # | Tool Name | Roles | Purpose & Key Args |
|---|---|---|---|
| 1 | `get_daily_briefing` *(NEW)* | Admin, Teacher | Single-call executive snapshot: active/inactive exams, live attempts, pending resume requests, recent warnings (24h), unreleased graded exams, at-risk student count, plus Admin pending approvals & online portal state. |
| 2 | `get_school_overview` *(upgraded)* | Admin, Teacher | Scoped overview with explicit `scope: "school" | "teacher"`, `school_wide_access` bool, student counts, exam counts, live attempts, average score, warnings, assigned classes. |
| 3 | `list_exams` *(upgraded)* | Admin, Teacher | Accessible exams with `id`, `name`, `class`, `subject_tag`, `duration`, `active`, `deactivated`, `results_released`, `calculator_type`, `max_warnings`, `question_count`, `completed_attempts`, `avg_score_pct`, `sections[]`. Args: `class_name?`, `query?`, `active_only?`, `inactive_only?`. |
| 4 | `get_exam_sections` *(NEW)* | Admin, Teacher | Lists sections for an exam with `id`, `name`, `active`, `question_count`, `questions_to_show`, `randomize`. Args: `exam_id?`, `exam_name?`. |
| 5 | `get_exam_readiness_audit` *(NEW)* | Admin, Teacher | Pre-exam health check: total questions, empty sections, missing options/answers, duplicate question stems, minutes-per-question ratio, enrolled students in target class, active/deactivated status, actionable warnings list & readiness score (`ready` / `needs_attention` / `blocked`). Args: `exam_id?`, `exam_name?`. |
| 6 | `get_exam_results_summary` | Admin, Teacher | Attempts, avg, median, high, low, pass rate, grade distribution, top 5 & struggling 5 students. Args: `exam_id?`, `exam_name?`. |
| 7 | `get_exam_item_difficulty` | Admin, Teacher | Per-question accuracy, wrong rate, top distractor (`order: "hardest" | "easiest"`). Args: `exam_id?`, `exam_name?`, `order?`. |
| 8 | `get_exam_questions` | Admin, Teacher | Loads questions, options A-D, answer, explanation. Args: `exam_id?`, `exam_name?`, `section_id?`, `limit?`. |
| 9 | `search_students` | Admin, Teacher | Accessible students filtered by `query?`, `class_name?`, `status?`. |
| 10 | `get_student_performance` | Admin, Teacher | One student's exam history, average vs class average, best/worst scores, warnings. Args: `student_id?`, `student_name?`. |
| 11 | `get_student_progression` *(NEW)* | Admin, Teacher | Chronological score trajectory across exams (delta from earliest to latest, trend `improving | steady | declining`) for one student or top movers in a class. Args: `student_id?`, `student_name?`, `class_name?`. |
| 12 | `get_at_risk_students` *(NEW)* | Admin, Teacher | Finds students averaging below `threshold_pct` (default `50`) OR with `>= 3` warnings across accessible exams/classes, sorted by risk severity. Args: `class_name?`, `exam_id?`, `exam_name?`, `threshold_pct?`. |
| 13 | `get_class_analytics` | Admin, Teacher | Per-class average, pass rate, weakest exams. Args: `class_name?`. |
| 14 | `compare_classes` | Admin, Teacher | Ranked comparison across accessible classes. |
| 15 | `get_live_attempts` *(upgraded)* | Admin, Teacher | Currently in-progress or paused attempts with `attempt_id`, `student_name`, `exam_name`, `remaining_time_sec`, `warnings_count`, `is_paused`, `resume_requested`. Args: `exam_id?`, `exam_name?`, `paused_only?`, `resume_requested_only?`. |
| 16 | `get_warning_logs` | Admin, Teacher | Recent anti-cheat warning logs. Args: `exam_id?`, `exam_name?`, `student_name?`, `limit?`. |
| 17 | `get_school_settings` *(NEW)* | Admin, Teacher | Admin: full non-secret school settings (`school_name`, `current_term`, `academic_session`, `classes`, `allow_teacher_release`, `allow_student_review`, `default_result_visibility`, `max_warnings`, `anti_cheating_profile`, online portal flags). Teacher: safe calendar & policy subset (`school_name`, `current_term`, `academic_session`, `allow_teacher_release`, `allow_student_review`). |
| 18 | `list_pending_students` | **Admin only** | Pending student registrations awaiting approval. Args: `class_name?`. |
| 19 | `list_teachers` | **Admin only** | All teachers, assigned classes, form class, exam counts. |
| 20 | `get_teacher_workload` *(NEW)* | **Admin only** | Per-teacher summary: exams created, active exams, total questions authored, graded attempts. |
| 21 | `get_audit_logs` | **Admin only** | Recent administrative audit log entries. Args: `limit?`. |

#### Confirmed Write Actions & Question Generators (34 Total)
- **Teacher (scoped) & Admin Reversible Write Actions:**
  - `toggle_exam_active` (`exam_id` or `exam_name`, `active: bool`)
  - `bulk_toggle_exams` *(NEW)* (`active: bool`, `exam_ids?: int[]`, `class_name?: string`, `scope?: "all_inactive" | "all_active" | "all"`). Resolves target exams strictly within actor scope (max 30 per batch), snapshots exact `prev_active` per ID, returns signed/verified atomic Undo!
  - `toggle_result_release` (`exam_id` or `exam_name`, `released: bool`) - respects `allow_teacher_release` for teachers
  - `bulk_release_results` *(NEW)* (`released: bool`, `exam_ids?: int[]`, `class_name?: string`, `scope?: "all_unreleased" | "all_released" | "all"`). Respects `allow_teacher_release` for teachers, atomic Undo!
  - `create_exam` (`name`, `class_name`, `duration?`, `subject_tag?`, `specialisation?`, `calculator_type?`, `max_warnings?`)
  - `duplicate_exam` *(NEW)* (`source_exam_id` or `source_exam_name`, `new_name`, `target_class?`). Copies exam metadata, sections, and questions (max 250 questions) in a transaction. Undo deletes cloned exam if 0 attempts!
  - `update_exam_settings` *(upgraded)* (`exam_id` or `exam_name`, optional `name`, `duration`, `calculator_type`, `max_warnings`, `subject_tag`, `specialisation`). Atomic Undo restores exact previous fields!
  - `add_exam_section` *(NEW)* (`exam_id` or `exam_name`, `section_name`, `questions_to_show?`, `randomize?`). Atomic Undo removes section if 0 questions!
  - `toggle_section_active` *(NEW)* (`exam_id` or `exam_name`, `section_id` or `section_name`, `active: bool`). Atomic Undo!
  - `insert_questions_to_exam` (existing, HMAC-signed Undo)
  - `pause_or_resume_attempt` (`mode: "pause" | "resume"`, `attempt_id?`, `student_name?`, `exam_id?`, `exam_name?`, `all_live?: bool`). Atomic Undo!
  - `extend_attempt_time` *(NEW)* (`minutes: int` in `[-60, 120]` non-zero, `attempt_id?`, `student_name?`, `exam_id?`, `exam_name?`). Updates BOTH `remaining_time` (clamped `>= 30s`) and `authoritative_deadline` (when not paused) matching `support/route.ts` and `teacher.py`. Atomic HMAC-verified Undo restores exact previous remaining seconds!
  - `reset_attempt_warnings` *(NEW)* (`attempt_id?`, `student_name?`, `exam_id?`, `exam_name?`). Resets `warnings_count = 0` on matching live attempt(s) with audit record (`warning_reset_audit` + `audit_logs` / `portal_audit_logs`). Atomic HMAC-verified Undo restores previous `warnings_count`!
  - `approve_resume_request` *(NEW)* (`attempt_id?`, `student_name?`, `exam_id?`, `exam_name?`). Clears `is_paused` & `resume_requested` and resets `authoritative_deadline` on live attempts requesting resume. Atomic HMAC-verified Undo!
- **Teacher (scoped) & Admin Cautionary / Non-Reversible Actions:**
  - `force_submit_attempt` *(NEW, cautionary)* (`attempt_id?`, `student_name?`, `exam_id?`, `exam_name?`). Force-submits live attempt(s) cleanly (calls `finalizePortalAttempt` on Online Postgres and sets `force_submit = 1` / finalizes on Offline SQLite).
  - `delete_exam` *(NEW, cautionary)* (`exam_id` or `exam_name`). Allowed ONLY when the exam has `0` attempts; teachers can only delete exams where `teacher_id == actor.id`.
  - `navigate` (`href`: validated relative path; `/admin/*` blocked for teachers).
- **Teacher (scoped) & Admin Question Generation & Editing (Reviewable `question_patch` Card):**
  - `edit_exam_questions` (`delegate_question_copilot`)
  - `generate_exam_questions` *(NEW)* (`topic`, `count` clamped `1..25`, `class_name?`, `subject?`, `difficulty?`, `exam_id?`, `section_id?`, `exam_name?`, `instructions?`). Calls the AI question generator with strict JSON array output (with KaTeX `$...$` formatting, verified answers A-D, 1-sentence explanations), returns `question_patch` (`source_mode: "generated"`, `ops: [{ op: "add", question: ... }]`) wired straight into the existing Target Exam/Section Picker + inline Create New Exam + atomic HMAC-signed Undo!
- **Strictly Admin-Only Write Actions (Server-Enforced 403 for Teachers):**
  - `deactivate_exam`, `reactivate_exam` (existing, reversible)
  - `approve_pending_students`, `reject_pending_student`, `reset_student_attempt` (existing, cautionary)
  - `add_class` (existing, reversible)
  - `delete_class` *(NEW, reversible)* (`class_name` - blocked if any students are enrolled in it)
  - `create_student` (existing, reversible)
  - `update_student` *(NEW, reversible for profile fields)* (`student_id` or `student_name`, optional `full_name`, `class_name`, `specialisation`, `reset_password?: bool` -> generates temp password `CT-XXXXXX`)
  - `create_teacher` (existing, reversible)
  - `update_teacher` *(NEW, reversible for profile fields)* (`teacher_id` or `teacher_name`, optional `full_name`, `teaching_classes?: string[]`, `class_teacher_of?: string`, `reset_password?: bool`)
  - `promote_students` *(NEW, reversible - builder call: strictly Admin-only in Copilot for cross-platform safety parity)* (`from_class`, `to_class`, `student_ids?: int[]`). Moves approved students from `from_class` to `to_class`, snapshots exact moved `student_ids` + `from_class` for 1-click HMAC-verified Undo!
  - `update_school_settings` *(NEW, reversible)* (optional `school_name`, `current_term`, `academic_session`, `allow_teacher_release?: bool`, `allow_student_review?: bool`, `default_result_visibility?: "immediate" | "withheld"` [accepts `"manual"` alias -> `"withheld"`], `max_warnings?: int` in `[1, 20]`). Atomic HMAC-verified Undo restores exact previous settings snapshot!
  - `toggle_online_portal` (existing, reversible)
  - `clear_warning_logs` *(NEW, cautionary)* (`exam_id?`, `exam_name?`, `all?: bool`). Clears warning logs with audit trail entry.

*Note on Offline Studio vs Online Portal parity & security:*
- Offline Studio `toggle_online_portal` stays gracefully handled (admin-only, returns helpful note if run offline without Cloud link).
- Offline Studio `result_release` / `school_settings` update `school_settings`, `exams.results_released`, and `scores.results_released` matching `cognitara/routes/admin/settings.py`.
- A single unified HMAC-SHA256 Undo token signer (`signCopilotUndoPayload` / `_sign_copilot_undo_payload`, 30-min expiry, bound to `schoolId|role|localId|actionType|canonicalPayload`) protects ALL batch and sensitive Undo actions (`insert_questions_to_exam`, `bulk_toggle_exams`, `bulk_release_results`, `duplicate_exam`, `promote_students`, `update_school_settings`, `extend_attempt_time`, `reset_attempt_warnings`, `approve_resume_request`).

---

### 4.4 Proactive Smart Workflows UI (Option B - 1-to-1 Offline JS + Online React + Shared CSS)

1. **Slash Command Palette (`/`) in Composer:**
   - Typing `/` at the start of the composer opens a crisp monochrome floating menu above the capsule (reusing `.ct-cop-pop` styling tokens, strictly Light + Dark compatible, zero extra borders/seams).
   - Keyboard navigable (`ArrowUp`, `ArrowDown`, `Enter`/`Tab`, `Escape`).
   - Role-filtered commands:
     - `/brief` - Daily briefing (live status, active exams, warnings, pending items)
     - `/readiness` - Pre-exam readiness audit (checks questions, answers, pacing, enrollment)
     - `/at-risk` - Find at-risk & struggling students (exportable CSV table)
     - `/generate` - Generate exam questions from a topic (pre-fills `/generate ` or opens guided prompt `"Generate 5 multiple-choice questions on "` with cursor ready!)
     - `/invigilate` - Live exam monitor & invigilation controls
     - `/compare` - Compare class performance
     - `/approvals` *(Admin only)* - Review & approve pending students
     - `/promote` *(Admin only)* - Promote students to next class
2. **`+` Menu Upgrade:**
   - Keeps the two Attach actions (`Upload photo or take picture`, `Upload file`), followed by a compact `Smart Workflows` group (4 role-relevant workflows) replacing generic low-value prompts.
3. **Calm Welcome State:**
   - Keeps the clean Gemini welcome with 4 high-signal role/page-contextual starter pills (including Daily Briefing & Generate Questions).
4. **Generated Questions Card:**
   - Reuses the exact `QuestionPatchBlock` / offline `renderPatchHtml` with header `"Review generated questions"`, Target Exam/Section Picker + inline `+ Create new exam...`, per-question checkboxes, KaTeX rendering, 1-click Apply, and 1-click HMAC-verified Undo!
5. **Guaranteed `↳` Follow-Up Pills:**
   - Rendered beneath the reply toolbar on the latest assistant turn in BOTH Offline Studio and Online Cloud Portal. Clicking any `↳` pill sends it immediately.

---

### 4.5 Automated & Live-Model Verification Harness

1. **Deterministic Harness & Tool Unit/Integration Tests:**
   - Python (`tests/test_copilot_harness_v2.py`) + TypeScript (`web/scripts/eval-copilot-harness.ts` run via `npx tsx` / `node`):
     - Replays mocked provider responses for EVERY failure mode:
       - Mrs Makinde's exact 5-turn flow (`turn on all exams` -> `bulk_toggle_exams` card -> `yes` -> `Mathematics Multiple Choice Quiz` -> `how many student are in the school` -> `how many student are doing exam currently`).
       - Native function calling (`functionCall` on Gemini, `tool_calls` on OpenAI-compatible) AND JSON-mode fallback when a provider rejects `tools`.
       - Anti-narration retry when model says *"Let me fetch that data for you"* without calling a tool.
       - Write-action-in-read-slot auto-promotion (`toggle_exam_active` in read slot -> staged action card).
       - Duplicate call dedup + forced final synthesis (`tool_choice: "none"`) guaranteeing `"maximum tool lookup steps"` NEVER appears.
       - Teacher RBAC refusal suite (all 13 Admin-only tasks refused cleanly, zero leaked admin cards, HTTP 403 on direct execute bypass).
       - Every new read tool & write action + atomic Undo + HMAC signature tamper rejection.
       - `generate_exam_questions` -> Target Exam/Section Picker -> `insert_questions_to_exam` -> Undo.
       - Guaranteed `↳` follow-ups on every response, zero vendor names, zero internal tool names, zero long dashes.
2. **Live AI Model End-to-End Eval (`scratch/eval_live_copilot_v2.mjs`):**
   - Runs real end-to-end prompts through the live configured AI provider pool (Gemini / Groq / NVIDIA) against a sandboxed school dataset (Teacher + Admin sessions) and scores:
     - Tool selection accuracy (did it call the right tool on Turn 1?)
     - Zero narration failures
     - Zero max-step failures
     - 100% Teacher RBAC refusal accuracy on Admin-only prompts
     - Valid confirmation card parameters on bulk & single actions
     - Valid `↳` follow-up pills on every turn
     - Zero vendor leaks, JSON leaks, or long dashes
3. **Dual-Stack Playwright Visual QA (Offline + Online, Light + Dark, Desktop + Mobile):**
   - Verifies `/` slash command menu, Daily Briefing, Bulk Toggle Confirm + Undo, Topic Question Generator card + Apply + Undo, Teacher RBAC refusal, `↳` follow-ups visible & clickable, zero console/page errors, zero mobile horizontal seam.

---

## 5. Decisions Left to the Builder

- Exact helper function boundaries and internal file splits (e.g., placing tool JSON Schemas and the App Knowledge Map in a clean shared module `web/lib/copilot-schemas.ts` / `cognitara/services/copilot_schemas.py` to keep prompt files readable and maintainable).
- Exact deterministic follow-up templates per tool category.
- Release version bump to `v2.14.0` across all 13 release files, changelog, GitHub Release, and Neon `platform_settings` after every test, live eval, and Playwright QA gate passes cleanly.
