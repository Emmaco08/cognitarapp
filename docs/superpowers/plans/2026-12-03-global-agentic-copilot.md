# CogniTara Global Agentic Copilot (v2.12.0) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the question-only Copilot with a calm, Gemini-inspired monochrome Global Agentic Copilot accessible from the top bar on every Teacher and Admin page across Offline CogniTara Studio and the Online Cloud Portal, featuring a custom 4-state animated Prism Star emblem, natural multi-turn chat, live results and item-difficulty intelligence, and confirmed Teacher/Admin task execution with Undo.

**Architecture:** One unified global Copilot shell mounted once in `_ct_shell.html` (Offline Studio) and `OfflineShell.tsx` + `p-host/layout.tsx` (Online Cloud Portal) talks via optional NDJSON streaming (`application/x-ndjson`, plain JSON fallback) to mirrored 3-tier engines in Python/SQLite and TypeScript/Neon Postgres: (1) instant offline local fast-path, (2) provider-agnostic JSON multi-step read-tool loop (max 3 rounds, delegating semantic question edits cross-page to the existing `ai_question_copilot` engine), and (3) server-validated 1-click confirmed write actions with audit logging and Undo. Offline Studio schools without local BYOK keys call a locked-down server-prompted HQ relay (`/api/v1/ai/copilot-chat`) rate-limited per user turn.

**Tech Stack:** Python 3.11/3.12 (Flask, SQLite3, stdlib `urllib.request`, Waitress WSGI), TypeScript / Next.js 15 App Router (React 19, `@neondatabase/serverless`, KaTeX), pure CSS monochrome design tokens (`--tc-*` / `--ct-*`), `pytest`, Playwright.

**Spec:** [2026-12-03-global-agentic-copilot-design.md](file:///home/antigravity/Emmaco08/cognitarapp/docs/superpowers/specs/2026-12-03-global-agentic-copilot-design.md)

## Global Constraints

- Zero banned long hyphens (`U+2014`, `U+2013`, or their HTML entities) anywhere in code, copy, comments, tests, or docs.
- Pure monochrome palette (`--tc-*` / `--ct-*`) in both Light and Dark mode; zero rainbow gradients or neon glows.
- `static/css/cognitara-teacher-studio.css` and `web/public/static/css/cognitara-teacher-studio.css` must stay byte-identical; bump `?v=2.12.0` in `web/app/p-host/layout.tsx`.
- Never create `web/middleware.ts`; never commit dirty `exam.db`; never add Python `pip` dependencies; never change `ENGINE_RUNTIME_ABI = "py311-v2"`.
- Keep Copilot completely absent from all Student pages and exam rooms; enforce role and ownership strictly server-side (`401`/`403`).
- Preserve all backwards-compatible endpoints (`/teacher/api/ai_copilot_questions`, `/api/v1/ai/copilot-questions`), React/JS export names (`StagedQuestionCopilotBar`, `SavedSectionCopilotModal`, `openLiveAiCopilot`, `CogniTaraAiCopilot`), and existing tests in `tests/test_ai_question_copilot.py`.

## Review Focus

- **RBAC boundary bypass**: A teacher requests item difficulty or toggles another teacher's exam, calls an Admin-only tool (`approve_pending_students`, `get_audit_logs`), or a student posts to `/api/copilot/chat` or `/api/v1/ai/copilot-agent` -> server rejects with `401`/`403` and leaks zero unauthorized rows (pinned in Tasks 1, 2, 4).
- **Offline-synced exams with empty `answers_json` on Online Portal**: A teacher asks for the hardest question on an exam synced from Offline Studio where `portal_attempts.answers_json` is `{}` -> `get_exam_item_difficulty` returns `item_data_unavailable_reason` plus overall score stats with zero NaN/division-by-zero errors (pinned in Task 4).
- **Plain-text or malformed LLM reply on free-tier models**: NVIDIA/Gemini/Groq/OpenRouter returns conversational Markdown instead of the JSON envelope -> parser returns a clean `final` Markdown turn instead of throwing a 502 error (pinned in Tasks 2, 3).
- **Admin PJAX navigation & XSS in rendered Markdown/KaTeX**: Navigating Admin pages via `cognitara-pjax.js` keeps the Copilot drawer alive without duplicating listeners, and `<script>` / `<img onerror=...>` payloads in student names or model replies are escaped before Markdown/KaTeX rendering (pinned in Task 6).
- **Deactivating an exam with live in-progress student attempts + Undo**: `deactivate_exam` sets `active = 0, deactivated = 1` without auto-submitting in-progress attempts, reports live attempt count, and Undo restores prior `active`/`deactivated` flags cleanly (pinned in Tasks 1, 4).

## File Structure

- `cognitara/services/copilot_tools.py` (new): SQLite RBAC helpers, 13 read tools, 14 confirmed write/Undo executors, `audit_logs` writer.
- `cognitara/services/ai_agent_copilot.py` (new): Python 3-tier orchestrator (instant local fast-path + offline fallback, multi-step JSON tool loop, cross-page `delegate_question_copilot`, NDJSON step generator, BYOK/HQ relay client).
- `cognitara/routes/copilot.py` (new) + `cognitara/routes/__init__.py` (modify): Flask `copilot_bp` (`POST /api/copilot/chat`, `POST /api/copilot/execute`).
- `web/lib/copilot-agent-prompt.ts` (new): Server-owned CogniTara agent system prompt, role-filtered tool catalog, JSON/prose step parser, single-step free AI waterfall runner.
- `web/app/api/v1/ai/copilot-chat/route.ts` (new): Locked-down server-prompted HQ relay for Offline Studio (Ed25519 lease / portal / HQ auth, per-`turn_id` quota 60/hr free, 250/hr BYOK).
- `web/lib/copilot-tools.ts` (new): Neon Postgres RBAC + `school_id` scoped 13 read tools & 14 confirmed write/Undo executors + `portal_audit_logs`.
- `web/lib/ai-agent-copilot.ts` (new): TypeScript 3-tier orchestrator matching Python contract 1-to-1.
- `web/app/api/v1/ai/copilot-agent/route.ts` & `web/app/api/v1/ai/copilot-execute/route.ts` (new): Online Cloud Portal agent (NDJSON/JSON) & confirmed action execution routes.
- `static/css/cognitara-teacher-studio.css` & `web/public/static/css/cognitara-teacher-studio.css` (modify, byte-identical): Gemini-inspired monochrome companion pane (`420px` / `680px` expanded), 4-state GPU-composited Prism Star emblem keyframes, topbar pill button, max-3 borderless starters, Markdown/KaTeX styles, confirmation cards, pill composer.
- `static/js/cognitara-ai-copilot.js` (modify): Unified Offline Studio Global Copilot (`window.CTCopilot` + backwards-compatible `window.CogniTaraAiCopilot`), NDJSON stream reader, safe Markdown + lazy KaTeX, cross-page question diff + action cards, `sessionStorage` thread, `Ctrl+J`/`Esc`, PJAX awareness.
- `templates/_ct_shell.html`, `templates/exam_questions.html`, `templates/import_exam.html` (modify): Topbar Copilot button on all Admin & Teacher pages, script mount in `shell_end`, question/importer context bridge.
- `web/components/portal/CopilotEmblem.tsx`, `web/components/portal/CopilotContext.tsx`, `web/components/portal/GlobalCopilotDrawer.tsx` (new) + `web/components/portal/AiQuestionCopilotPanel.tsx`, `web/components/portal/OfflineShell.tsx`, `web/app/p-host/layout.tsx` (modify): Online Cloud Portal unified Copilot matching Offline Studio pixel-for-pixel.
- `tests/test_global_agentic_copilot.py` (new): Comprehensive unit, RBAC, streaming, write/Undo, and static guard tests.

---

### Task 1: Offline Studio RBAC, 13 Read Tools & 14 Write/Undo Executors

**Files:**
- Create: `cognitara/services/copilot_tools.py`
- Test: `tests/test_global_agentic_copilot.py`

**Interfaces:**
- Consumes: SQLite `conn` (tables `exams`, `exam_sections`, `questions`, `scores`, `exam_question_responses`, `students`, `teachers`, `pending_registrations`, `warning_logs`, `audit_logs`, `classes`, `school_settings`), `cognitara.security.passwords.hash_password` (if creating users), `cognitara.services.ai_question_copilot.resolve_stored_answer_letter`.
- Produces:
  - `ActorContext(role: str, user_id: int, username: str, display_name: str)`
  - `READ_TOOL_META: Dict[str, Dict[str, Any]]` (name, allowed roles, progress label template)
  - `WRITE_ACTION_META: Dict[str, Dict[str, Any]]` (name, allowed roles, reversible bool)
  - `get_teacher_assigned_classes(conn, teacher_id: int) -> List[str]`
  - `can_actor_access_exam(conn, actor: ActorContext, exam_row: Dict[str, Any]) -> bool`
  - `run_read_tool(conn, actor: ActorContext, tool_name: str, args: Dict[str, Any]) -> Dict[str, Any]`
  - `execute_write_action(conn, actor: ActorContext, action_type: str, params: Dict[str, Any], undo: bool = False, undo_payload: Optional[Dict[str, Any]] = None) -> Dict[str, Any]`

- [ ] **Step 1: Write failing unit tests for RBAC, `get_exam_item_difficulty`, read tools, and write+Undo executors**

Create `tests/test_global_agentic_copilot.py` with an in-memory/temp SQLite fixture containing: 1 admin, 2 teachers (`teacher1` assigned `SS 2`, `teacher2` assigned `SS 3`), 3 exams (`exam1` owned by `teacher1` in `SS 2`, `exam2` admin-created `teacher_id=None` in `SS 2`, `exam3` owned by `teacher2` in `SS 3`), 3 questions on `exam1`, 4 students (`SS 2` & `SS 3`), `scores` (3 completed + 1 `in_progress`), `exam_question_responses` (Q2 missed by 3/3 students all choosing option C; Q1 got right by 3/3), 2 `pending_registrations`, `warning_logs`, `audit_logs`, and `classes`. Add tests:
- `test_rbac_teacher_exam_and_student_scoping`: `teacher1` accesses `exam1` and unassigned `exam2` (`SS 2`), is denied `exam3` (`teacher2`), is denied `list_pending_students` and `get_audit_logs` (`PermissionError`), and `search_students` never returns `SS 3` students.
- `test_item_difficulty_hardest_question_and_wrong_distractor`: `run_read_tool(..., "get_exam_item_difficulty", {"exam_id": 1})` ranks Q2 first (`accuracy_pct == 0.0`, `wrong_pct == 100.0`, `most_common_wrong_option` equals option C text, `avg_time_sec > 0`).
- `test_write_actions_and_undo_invariants`:
  - `toggle_exam_active` + Undo flips `exams.active` and writes `audit_logs`.
  - `deactivate_exam` on an exam with 1 `in_progress` row sets `active=0, deactivated=1`, returns `live_attempts_untouched >= 1`, leaves the `in_progress` score untouched, and Undo restores exact prior flags (pins Review Focus #5).
  - `approve_pending_students` moves pending rows into `students` (`status='approved'`) and removes/marks them from `pending_registrations`; teacher calling it raises `PermissionError`.
  - `create_exam` creates exam + default `Section A`, and Undo deletes the empty exam; `add_class` + Undo adds/removes class; `create_student` & `create_teacher` create hashed accounts and Undo removes empty accounts; `reset_student_attempt` deletes target attempt.

- [ ] **Step 2: Run tests to verify they fail**

Run: `python3 -m pytest tests/test_global_agentic_copilot.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'cognitara.services.copilot_tools'`

- [ ] **Step 3: Implement `cognitara/services/copilot_tools.py`**

Implement `ActorContext`, strict RBAC (`exam.teacher_id == teacher_id or (exam.teacher_id is None and exam.class in assigned_classes)`), all 13 read tools capped at 30 rows / 12 KB, and all 14 write actions (excluding Cloud-only `toggle_online_portal` which returns a clear offline-only message) with atomic commits, `audit_logs` insertion, and Undo support. Ensure zero banned long hyphens.

- [ ] **Step 4: Run tests to verify they pass**

Run: `python3 -m pytest tests/test_global_agentic_copilot.py -v`
Expected: PASS (all Task 1 tests green)

- [ ] **Step 5: Commit**

```bash
git add cognitara/services/copilot_tools.py tests/test_global_agentic_copilot.py
git commit -m "feat(copilot): add SQLite RBAC read tools and confirmed write executors"
```

---

### Task 2: Offline Studio 3-Tier Agent Loop & Flask Blueprint

**Files:**
- Create: `cognitara/services/ai_agent_copilot.py`
- Create: `cognitara/routes/copilot.py`
- Modify: `cognitara/routes/__init__.py:1-34`
- Test: `tests/test_global_agentic_copilot.py`

**Interfaces:**
- Consumes: `cognitara.services.copilot_tools` (`ActorContext`, `READ_TOOL_META`, `WRITE_ACTION_META`, `run_read_tool`, `execute_write_action`), `cognitara.services.ai_question_copilot` (`try_run_deterministic_copilot`, `run_question_copilot`, `normalize_copilot_questions`), `cognitara.services.document_parser` (`_http_post_json`, `AI_PROVIDER_DEFAULTS`, `NVIDIA_FALLBACK_TEXT_MODELS`, `normalize_nvidia_model`, `repair_latex_json`).
- Produces:
  - `parse_agent_step(raw_text: str) -> Dict[str, Any]` (parses `tool_calls` / `final` / `delegate_question_copilot`; falls back to `{"type": "final", "reply_markdown": raw_text}` on plain prose)
  - `run_agent_copilot_stream(conn, actor: ActorContext, message: str, history: List[Dict[str, str]], page_context: Dict[str, Any], ai_ctx: Dict[str, Any]) -> Iterator[Dict[str, Any]]` (yields `{"event": "status", "label": ...}` and terminal `{"event": "done", "payload": ...}`)
  - `copilot_bp` registered in `ALL_BLUEPRINTS`:
    - `POST /api/copilot/chat` (NDJSON when `Accept` contains `application/x-ndjson`, else JSON)
    - `POST /api/copilot/execute` (executes confirmed write action or Undo)

- [ ] **Step 1: Add failing tests for agent loop, plain-prose fallback, cross-page question delegation, NDJSON streaming, and Flask route auth**

Append tests to `tests/test_global_agentic_copilot.py`:
- `test_parse_agent_step_handles_plain_prose_and_code_fences`: verifies conversational Markdown without JSON returns `{"type": "final", "reply_markdown": ...}` (pins Review Focus #3).
- `test_agent_multi_step_tool_loop_and_offline_fallback`: mocks LLM step 1 returning `{"type": "tool_calls", "calls": [{"tool": "get_exam_item_difficulty", "args": {"exam_id": 1}}]}` and step 2 returning `{"type": "final", "reply_markdown": "Q2 is hardest...", "followups": ["Fix Q2"]}`; asserts `status` events precede `done`, `tool_trace` records the tool, and when all AI providers raise network errors, local offline fallback still answers `"what is the most difficult question"` using SQLite!
- `test_agent_cross_page_question_delegation`: mocks LLM returning `{"type": "delegate_question_copilot", "prompt": "remove all explanations", "target_mode": "live", "exam_id": 1}`; asserts `question_patch` includes `target_exam_id=1`, `target_section_id`, `ops`, and deterministic local execution without extra LLM cost.
- `test_flask_copilot_routes_auth_ndjson_and_execute`: uses Flask test client against temp DB to verify:
  - Unauthenticated & Student sessions get `401`/`403` on `/api/copilot/chat` and `/api/copilot/execute` (pins Review Focus #1).
  - Teacher session with `Accept: application/x-ndjson` receives newline-delimited `status` + `done` events; with `Accept: application/json` receives plain JSON.
  - Admin `POST /api/copilot/execute` runs `toggle_exam_active` and Undo; Teacher calling `approve_pending_students` gets `403`.

- [ ] **Step 2: Run new tests to verify they fail**

Run: `python3 -m pytest tests/test_global_agentic_copilot.py -k "agent or flask_copilot" -v`
Expected: FAIL with `ModuleNotFoundError`

- [ ] **Step 3: Implement `cognitara/services/ai_agent_copilot.py`, `cognitara/routes/copilot.py`, and register `copilot_bp` in `cognitara/routes/__init__.py`**

Implement:
- Tier 1 fast-path: deterministic staged/live question edits + offline-only direct analytics fallback when no AI provider/relay succeeds.
- Tier 2 loop: max 3 tool rounds; calls direct BYOK (`nvidia`/`gemini`/`groq`/`openrouter`) if configured, otherwise calls `{cloud_base}/api/v1/ai/copilot-chat` with `x-cognitara-license-lease` and structured `{role, page_context, history, message, tool_observations, turn_id}` (never sending raw system prompts).
- Cross-page `delegate_question_copilot`: resolves single-section exam automatically, checks `can_actor_access_exam`, loads questions, runs `run_question_copilot`, and wraps result into `question_patch` with target metadata.
- Flask routes in `copilot_bp`: uses `Response(stream_with_context(...), mimetype="application/x-ndjson")` for NDJSON and `jsonify` for plain JSON; closes DB connections cleanly inside generators.

- [ ] **Step 4: Run tests to verify they pass**

Run: `python3 -m pytest tests/test_global_agentic_copilot.py tests/test_ai_question_copilot.py -v`
Expected: PASS (and `python3 scripts/validate_architecture.py` passes)

- [ ] **Step 5: Commit**

```bash
git add cognitara/services/ai_agent_copilot.py cognitara/routes/copilot.py cognitara/routes/__init__.py tests/test_global_agentic_copilot.py
git commit -m "feat(copilot): add offline 3-tier agent loop and Flask NDJSON endpoints"
```

---

### Task 3: Online Cloud Portal Prompt Engine, Free AI Waterfall & Locked-Down HQ Relay

**Files:**
- Create: `web/lib/copilot-agent-prompt.ts`
- Create: `web/app/api/v1/ai/copilot-chat/route.ts`

**Interfaces:**
- Consumes: `web/lib/ai-question-parser.ts` (`AiProviderSpec`, `buildProviderPoolFromSettings`, `normalizeNvidiaModel`, `repairLatexJson`), `web/lib/portal-auth.ts` (`requirePortalAccess`), `web/lib/crypto.ts` (`verifyLicenseLeaseEnvelope`, `decryptSecret`), `web/lib/rate-limit.ts` (`checkRateLimit`, `getClientIp`), `web/lib/platform.ts` (`ensureV290Schema`, `getPlatformSettings`).
- Produces:
  - `AgentRole = "admin" | "teacher"`
  - `AgentStep = { type: "tool_calls"; calls: Array<{ tool: string; args: Record<string, unknown> }> } | { type: "delegate_question_copilot"; prompt: string; target_mode: "staged" | "live"; exam_id?: number; section_id?: number } | { type: "final"; reply_markdown: string; proposed_actions?: ProposedAction[]; followups?: string[] }`
  - `buildCopilotSystemPrompt(role: AgentRole, pageContext: Record<string, unknown>): string`
  - `parseCopilotAgentStep(rawText: string): AgentStep`
  - `runSingleAgentStepWithWaterfall(params: { pool: AiProviderSpec[]; role: AgentRole; pageContext: Record<string, unknown>; history: Array<{ role: string; content: string }>; message: string; toolObservations: Array<{ tool: string; result: unknown }> }): Promise<{ provider: string; provider_label: string; model: string; step: AgentStep }>`
  - `POST /api/v1/ai/copilot-chat`: Server-prompted relay rejecting arbitrary client `system` prompts and enforcing per-`turn_id` quota (60 turns/hr HQ free pool, 250 turns/hr BYOK, max 4 steps per `turn_id`).

- [ ] **Step 1: Write unit verification script for `parseCopilotAgentStep` and per-turn quota logic**

Create a lightweight verification command (using `npx tsx` or Node test runner in `web/`) asserting:
- Plain prose without JSON returns `{ type: "final", reply_markdown: ... }` (pins Review Focus #3).
- `<think>...</think>` wrapped JSON with LaTeX backslashes (`\frac{1}{2}`) parses cleanly into `tool_calls` or `final`.
- Teacher system prompt excludes Admin-only tools (`approve_pending_students`, `get_audit_logs`, `list_teachers`, `reset_student_attempt`).

- [ ] **Step 2: Implement `web/lib/copilot-agent-prompt.ts` and `web/app/api/v1/ai/copilot-chat/route.ts`**

Implement server-owned prompt builder, OpenAI-compatible + Gemini JSON/prose caller across `NVIDIA -> Gemini -> Groq -> OpenRouter` (disabling thinking tokens for NVIDIA Nemotron speed, just like `ai-question-copilot.ts`), and `/api/v1/ai/copilot-chat` with Ed25519 lease / portal / HQ auth plus per-`turn_id` in-memory turn ledger (tracking seen `turn_id` up to 4 steps before charging a new rate-limit hit).

- [ ] **Step 3: Run TypeScript check and unit assertions**

Run: `npx --prefix web tsc --noEmit -p web && node --input-type=module -e "..."` (running the step-parser assertions via tsx/tsc)
Expected: Zero TS errors and all parser assertions pass.

- [ ] **Step 4: Commit**

```bash
git add web/lib/copilot-agent-prompt.ts web/app/api/v1/ai/copilot-chat/route.ts
git commit -m "feat(cloud): add server-prompted Copilot agent prompt engine and secure HQ relay"
```

---

### Task 4: Online Cloud Portal Postgres Read/Write Tools, Agent Loop & Portal APIs

**Files:**
- Create: `web/lib/copilot-tools.ts`
- Create: `web/lib/ai-agent-copilot.ts`
- Create: `web/app/api/v1/ai/copilot-agent/route.ts`
- Create: `web/app/api/v1/ai/copilot-execute/route.ts`

**Interfaces:**
- Consumes: `web/lib/db.ts` (`getSql`), `web/lib/portal-auth.ts` (`requirePortalAccess`), `web/lib/portal-audit.ts` (audit logger), `web/lib/werkzeug-password.ts` (password hashing for `create_student`/`create_teacher`), `web/lib/ai-question-copilot.ts` (`tryRunDeterministicCopilot`, `runAiQuestionCopilotWaterfall`, `normalizeCopilotQuestions`, `resolveStoredAnswerLetter`), `web/lib/copilot-agent-prompt.ts`.
- Produces:
  - `PortalActor = { schoolId: string; role: "admin" | "teacher"; localId: number; username: string; displayName: string }`
  - `runPortalReadTool(actor: PortalActor, toolName: string, args: Record<string, unknown>): Promise<Record<string, unknown>>`
  - `executePortalWriteAction(actor: PortalActor, actionType: string, params: Record<string, unknown>, undo?: boolean, undoPayload?: Record<string, unknown>): Promise<Record<string, unknown>>`
  - `runPortalAgentCopilot(params): AsyncGenerator<AgentStreamEvent>`
  - `POST /api/v1/ai/copilot-agent` (NDJSON stream via `ReadableStream` when `Accept` contains `application/x-ndjson`, plain JSON otherwise)
  - `POST /api/v1/ai/copilot-execute` (confirmed action + Undo)

- [ ] **Step 1: Implement `web/lib/copilot-tools.ts`**

Implement all 13 Neon Postgres read tools and all 14 confirmed write/Undo executors (including `toggle_online_portal` on `schools`), matching Python's exact schemas and RBAC rules:
- Teacher exam access: `teacher_local_id = actor.localId OR (teacher_local_id IS NULL AND exam_class = ANY(assignedClasses))`; strict deny on other teachers' exams.
- Teacher student/analytics scoping: strictly `student_class = ANY(assignedClasses)` or attempts on accessible exams (never dumps entire school if `assignedClasses` is empty).
- `get_exam_item_difficulty`: computes accuracy, wrong %, and `most_common_wrong_option` across `portal_attempts.answers_json` (`submitted = TRUE`), sets `avg_time_sec: null`, and if `submitted > 0` yet zero attempts have keys in `answers_json`, returns `item_data_unavailable_reason` + overall exam stats without NaN/division-by-zero (pins Review Focus #2).
- `deactivate_exam`: updates `portal_exams SET active = FALSE, deactivated = TRUE` without touching `portal_attempts`, returning `live_attempts_untouched` and exact Undo flags (pins Review Focus #5).

- [ ] **Step 2: Implement `web/lib/ai-agent-copilot.ts`, `web/app/api/v1/ai/copilot-agent/route.ts`, and `web/app/api/v1/ai/copilot-execute/route.ts`**

Mirror Python's 3-tier orchestrator (Tier 1 instant deterministic question edits + offline/rate-limit local read fallback, Tier 2 max-3-round tool loop + cross-page `delegate_question_copilot`, NDJSON `ReadableStream` with `Cache-Control: no-cache` and plain JSON fallback).

- [ ] **Step 3: Verify TypeScript compilation, item-difficulty helper edge cases (empty `answers_json`), and RBAC guards**

Run: `npx --prefix web tsc --noEmit -p web` and run pure unit checks on the item-difficulty calculator (confirming empty `answers_json` returns `item_data_unavailable_reason` and zero NaNs, and teacher access helper blocks cross-teacher exams & admin tools).
Expected: PASS with zero TS errors.

- [ ] **Step 4: Commit**

```bash
git add web/lib/copilot-tools.ts web/lib/ai-agent-copilot.ts web/app/api/v1/ai/copilot-agent/route.ts web/app/api/v1/ai/copilot-execute/route.ts
git commit -m "feat(cloud): add Postgres Copilot tools, agent loop, and NDJSON APIs"
```

---

### Task 5: Shared Monochrome Gemini UI & Animated Prism Star Emblem CSS

**Files:**
- Modify: `static/css/cognitara-teacher-studio.css` (rewrite the `.ct-cop-*` section at the bottom of the file)
- Modify: `web/public/static/css/cognitara-teacher-studio.css` (exact byte-for-byte mirror via `cp`)

**Interfaces:**
- Produces CSS classes consumed identically by Task 6 (Vanilla JS + `_ct_shell.html`) and Task 7 (React + `OfflineShell.tsx`):
  - `.ct-cop-trigger` (topbar pill button, `height: 34px`, monochrome capsule, icon-only below `640px`, `[aria-pressed="true"]` active state)
  - `.ct-cop-emblem` (`[data-state="idle" | "thinking" | "done"]`, `[data-size="sm" | "md" | "lg"]`, GPU-composited `transform`/`opacity` keyframes for outer aperture arcs, central concave astroid star, breathing inner diamond, and orbital satellite dots; `@media (prefers-reduced-motion: reduce)` disables continuous motion cleanly)
  - `.ct-cop-root` (`[data-open="true"]`, `[data-wide="true"]`), `.ct-cop-drawer` (`420px` default, `680px` when `data-wide="true"`, `100vw x 100dvh` below `768px`), `body.ct-cop-docked` / `body.ct-cop-docked.ct-cop-wide` workspace push padding on `.ct-main` (`>= 1200px`)
  - `.ct-cop-dhead` (52px single quiet row), `.ct-cop-empty` (centered generous whitespace, `44px` emblem + soft monochrome halo, `22px` personal greeting, max 3 `.ct-cop-starter` borderless icon+text rows)
  - `.ct-cop-thread`, `.ct-cop-msg--user` (pill bubble), `.ct-cop-msg--ai` (borderless editorial prose), `.ct-cop-md` (clean Markdown headings, lists, code, responsive tables, KaTeX spacing), `.ct-cop-status` (live streamed tool shimmer)
  - `.ct-cop-action` (crisp monochrome Action Confirmation card with details list, `Confirm` / `Cancel`, executed checkmark + `Undo`, cautionary variant via subtle border/icon)
  - `.ct-cop-card`, `.ct-cop-audit`, `.ct-cop-change`, `.ct-cop-delta` (refined spacious monochrome Question Diff cards preserving `.ct-bs` `!important` overrides)
  - `.ct-cop-capsule` (Gemini-inspired floating rounded pill composer `border-radius: 26px`, `+` menu trigger, borderless auto-growing textarea, circular Send/Stop button, single quiet disclaimer line below)

- [ ] **Step 1: Replace the `.ct-cop-*` CSS block in `static/css/cognitara-teacher-studio.css` and mirror to `web/public/static/css/cognitara-teacher-studio.css`**

Keep every token strictly monochrome (`var(--tc-*)` / `var(--ct-*)`), verify zero banned long hyphens, preserve legacy `.ct-bs` textarea/label overrides, and copy verbatim to `web/public/static/css/cognitara-teacher-studio.css`.

- [ ] **Step 2: Verify CSS mirror parity and typography guard**

Run: `cmp static/css/cognitara-teacher-studio.css web/public/static/css/cognitara-teacher-studio.css && echo SAME && python3 -m pytest tests/test_ai_question_copilot.py::test_static_copilot_wiring_and_typography_guards -v`
Expected: `SAME` and test PASS.

- [ ] **Step 3: Commit**

```bash
git add static/css/cognitara-teacher-studio.css web/public/static/css/cognitara-teacher-studio.css
git commit -m "style(copilot): redesign Gemini-inspired monochrome pane and Prism Star animations"
```

---

### Task 6: Offline Studio Unified Global Copilot JS & Shell Wiring

**Files:**
- Modify: `static/js/cognitara-ai-copilot.js`
- Modify: `templates/_ct_shell.html`
- Modify: `templates/exam_questions.html`
- Modify: `templates/import_exam.html`
- Test: `tests/test_global_agentic_copilot.py`

**Interfaces:**
- Consumes: `POST /api/copilot/chat` (NDJSON stream), `POST /api/copilot/execute`, `POST /teacher/exam_section/<id>/apply_ai_ops`, CSS classes from Task 5.
- Produces:
  - `window.CTCopilot`: `{ open(opts?), close(), toggle(), registerPageContext(ctx), clearPageContext(id?), openQuestionContext(opts) }`
  - `window.CogniTaraAiCopilot`: backwards-compatible wrapper (`openSavedModal`, `mountStaged`) routing cleanly into the single unified `CTCopilot` pane so `exam_questions.html` and `import_exam.html` work with zero duplicate drawers!
  - `_ct_shell.html`: animated monochrome Prism Star trigger button `#ctCopilotTopbarBtn` inside `.ct-topbar__actions` of `admin_shell_start` and `teacher_shell_start` (never `student_topbar`), `data-ct-copilot-user` / `data-ct-copilot-role` / `data-ct-copilot-school` attributes on `#ctCopilotTopbarBtn`, and `<script src="{{ url_for('static', filename='js/cognitara-ai-copilot.js') }}"></script>` inside `shell_end`.

- [ ] **Step 1: Add failing static & security tests for global shell wiring, student exclusion, and XSS-safe Markdown escaping**

Add to `tests/test_global_agentic_copilot.py`:
- `test_offline_shell_mounts_copilot_for_admin_teacher_not_student`: verifies `_ct_shell.html` renders `ctCopilotTopbarBtn` inside `admin_shell_start` and `teacher_shell_start`, loads `js/cognitara-ai-copilot.js` in `shell_end`, and does NOT include Copilot inside `student_topbar`.
- `test_js_syntax_and_markdown_xss_guard`: runs `node --check static/js/cognitara-ai-copilot.js` and invokes its exported/tested Markdown helper in Node against `<script>alert(1)</script>` and `<img src=x onerror=alert(1)>`, verifying raw `<script` and `onerror=` never appear unescaped in output (pins Review Focus #4).

- [ ] **Step 2: Run tests to verify they fail**

Run: `python3 -m pytest tests/test_global_agentic_copilot.py -k "offline_shell or markdown_xss" -v`
Expected: FAIL

- [ ] **Step 3: Rewrite `static/js/cognitara-ai-copilot.js` and wire `_ct_shell.html`, `exam_questions.html`, `import_exam.html`**

Key behaviors in `static/js/cognitara-ai-copilot.js`:
- Idempotent singleton init (safe if script tag appears in both `shell_end` and `exam_questions.html` / `import_exam.html`, AND safe across Admin PJAX swaps via `#main` `MutationObserver` without binding duplicate document listeners; pins Review Focus #4).
- Renders the custom Prism Star SVG emblem (`idle` / `thinking` / `done`), personal greeting (`What can I help with, <FirstName>?`), max 3 context-aware borderless starters, Expand/Compact button, New Chat button, Close button, sculptural pill composer with `+` menu & Stop button.
- Streams `application/x-ndjson` events from `/api/copilot/chat` via `fetch` + `ReadableStream.getReader()`, updating the live status text in real time; falls back gracefully to plain JSON if response is `application/json`.
- Safe Markdown renderer (escapes HTML first, supports bold/italic/code/headings/lists/tables) + lazy loads `/static/vendor/katex/katex.min.css`, `katex.min.js`, and `auto-render.min.js` on demand if a reply contains `$` or `\(`.
- Renders monochrome Action Confirmation cards (POST `/api/copilot/execute` on Confirm, Undo button on reversible actions, soft page refresh / PJAX reload when relevant) AND cross-page or page-bound Question Diff cards (POST `/teacher/exam_section/<target_section_id>/apply_ai_ops` or staged callback + live DOM sync when viewing that section).
- Persists thread messages and `wide` toggle in `sessionStorage` keyed by role+username; supports `Ctrl+J`/`Cmd+J` toggle and capture-phase `Esc` close.

- [ ] **Step 4: Run tests to verify they pass**

Run: `python3 -m pytest tests/test_global_agentic_copilot.py tests/test_ai_question_copilot.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add static/js/cognitara-ai-copilot.js templates/_ct_shell.html templates/exam_questions.html templates/import_exam.html tests/test_global_agentic_copilot.py
git commit -m "feat(offline): wire Gemini-style Global Agentic Copilot across all Teacher and Admin pages"
```

---

### Task 7: Online Cloud Portal Unified Global Copilot React UI & Shell Wiring

**Files:**
- Create: `web/components/portal/CopilotEmblem.tsx`
- Create: `web/components/portal/CopilotContext.tsx`
- Create: `web/components/portal/GlobalCopilotDrawer.tsx`
- Modify: `web/components/portal/AiQuestionCopilotPanel.tsx`
- Modify: `web/components/portal/OfflineShell.tsx`
- Modify: `web/app/p-host/layout.tsx`

**Interfaces:**
- Consumes: `POST /api/v1/ai/copilot-agent` (NDJSON), `POST /api/v1/ai/copilot-execute`, `POST /api/v1/portal/exams/<examId>/questions/bulk`, `web/components/portal/MathText.tsx`, `web/components/portal/OfflineShell.tsx` (`showCtToast`), CSS classes from Task 5.
- Produces:
  - `CopilotEmblem({ size?: "sm" | "md" | "lg"; state?: "idle" | "thinking" | "done"; className?: string })`
  - `CopilotProvider`, `useCopilot()` (`open`, `setOpen`, `toggle`, `wide`, `setWide`, `registerShellMeta`, `registerPageBinding`, `openWithPrompt`), mounted in `web/app/p-host/layout.tsx`.
  - `GlobalCopilotDrawer` rendered once inside `CopilotProvider` (only active when an Admin or Teacher `OfflineShell` is mounted, never on Student or Auth pages).
  - Backwards-compatible `StagedQuestionCopilotBar` and `SavedSectionCopilotModal` in `AiQuestionCopilotPanel.tsx` bridged cleanly into `CopilotContext` (zero duplicate drawers, exact same prop interfaces so `questions/page.tsx`, `SmartDocumentImportModal.tsx`, and `import-exam/page.tsx` keep working cleanly).

- [ ] **Step 1: Implement `CopilotEmblem.tsx`, `CopilotContext.tsx`, and `GlobalCopilotDrawer.tsx`**

Match Offline Studio's DOM structure, `.ct-cop-*` classes, Prism Star SVG geometry, max-3 borderless starters, NDJSON streaming status reader, safe React Markdown + `MathText` KaTeX renderer, Action Confirmation cards + Undo, cross-page & staged Question Diff cards + Undo, `sessionStorage` thread persistence, `Ctrl+J`/`Cmd+J` & `Esc` handling, and soft route refresh (`router.refresh()` + bound `onReloadQuestions` callback) pixel-for-pixel.

- [ ] **Step 2: Bridge `AiQuestionCopilotPanel.tsx`, add top-bar trigger to `OfflineShell.tsx`, mount `CopilotProvider` in `web/app/p-host/layout.tsx`, and bump CSS `?v=2.12.0`**

Keep `SavedCopilotQuestionRow`, `resolveClientAnswerLetter`, `applyCopilotOpsToStagedList`, `StagedQuestionCopilotBar`, and `SavedSectionCopilotModal` exported from `AiQuestionCopilotPanel.tsx`. Register active `role`, `displayUser`, `schoolName`, and `pathname` from `OfflineShellBase` into `CopilotContext`, and add the animated `.ct-cop-trigger` pill button in `.ct-topbar__actions`.

- [ ] **Step 3: Verify TypeScript, Next.js build, and static typography/wiring tests**

Run: `npx --prefix web tsc --noEmit -p web && npm --prefix web run build && python3 -m pytest tests/test_ai_question_copilot.py tests/test_global_agentic_copilot.py -v`
Expected: Zero TS errors, clean Next.js build, all tests PASS.

- [ ] **Step 4: Commit**

```bash
git add web/components/portal/CopilotEmblem.tsx web/components/portal/CopilotContext.tsx web/components/portal/GlobalCopilotDrawer.tsx web/components/portal/AiQuestionCopilotPanel.tsx web/components/portal/OfflineShell.tsx web/app/p-host/layout.tsx
git commit -m "feat(cloud): add Gemini-style Global Agentic Copilot across Online Cloud Portal"
```

---

### Task 8: Playwright Visual QA, Showcase Artifact & v2.12.0 Release

**Files:**
- Modify (version bump matching `deb052a`): `cognitara/security/license_guard.py`, `desktop/installer/generate_installer_assets.py`, `desktop/package.json`, `desktop/package-lock.json`, `desktop/setup/src-tauri/Cargo.toml`, `desktop/setup/src-tauri/Cargo.lock`, `desktop/setup/ui/index.html`, `desktop/src/renderer/index.html`, `desktop/src/renderer/studio-desktop.js`, `tests/test_v2103_updater_and_window_controls.py`, `web/app/api/v1/updates/policy/route.ts`, `web/lib/releases.ts`, `web/lib/site-content.ts`
- Artifacts: `<artifact_dir>/ai_copilot_v3_qa/*.png`, `<artifact_dir>/ai_copilot_v3_showcase.md`, `<artifact_dir>/CogniTara Studio 2.12.0 Windows Release.url.json`

- [ ] **Step 1: Run full Playwright visual & interactive QA across Offline Studio AND Online Cloud Portal**

Verify and screenshot Light + Dark at 1440px (docked `420px` + expanded `680px`) and 390px mobile:
1. Topbar animated Prism Star button on Admin Dashboard, Teacher Dashboard, Results, and Questions pages (and verify ZERO Copilot button on Student Dashboard/Exam).
2. Calm Gemini empty state (centered emblem, personal greeting, max 3 borderless starters, pill composer).
3. General chat + item-difficulty query (`"What is the most difficult question?"`) with Markdown table + KaTeX math + live tool status.
4. Admin confirmed write action (`Approve pending students` / `Deactivate exam`) + Confirm + 1-click Undo.
5. Cross-page & Question page diff edit + Apply + Undo + Admin PJAX navigation persistence.
Inspect every screenshot with `view_file` and fix any visual or console/page defect before proceeding.

- [ ] **Step 2: Run full test & architecture verification suite**

Run:
- `python3 -m pytest -q tests --ignore=tests/test_concurrent_load_50.py --ignore=tests/test_pilot_concurrency_benchmark.py --ignore=tests/test_browser_phase4_3.py`
- `python3 scripts/validate_architecture.py`
- `git checkout -- exam.db`
- `cmp static/css/cognitara-teacher-studio.css web/public/static/css/cognitara-teacher-studio.css`
- Banned hyphen grep across all modified/created files
- `npm --prefix web run build` and `npm --prefix desktop run build`
Expected: All pass cleanly.

- [ ] **Step 3: Bump CogniTara Studio to v2.12.0, push `main` + tag `v2.12.0`, wait for GitHub Actions Windows build, update Neon `platform_settings`, verify live production**

Update `web/lib/site-content.ts` changelog for `v2.12.0`, commit release bump, push `main` and `v2.12.0`, watch Windows installer & delta patch build (`gh run watch`), verify live `https://portal.cognitara.net/static/css/cognitara-teacher-studio.css?v=2.12.0` and `https://cognitara.net/api/v1/updates/policy`, update Neon `platform_settings` (`latest_desktop_version = '2.12.0'`), create showcase artifact `ai_copilot_v3_showcase.md` and `CogniTara Studio 2.12.0 Windows Release.url.json`.
