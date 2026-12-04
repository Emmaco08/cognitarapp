# CogniTara Copilot Harness v2 & Full-App Agentic Suite (`v2.14.0`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild CogniTara Copilot's agent harness on native function calling with strict schema validation, unbreakable Teacher vs Admin RBAC refusals, anti-narration recovery, guaranteed `↳` follow-ups, full-app knowledge, 55 Teacher/Admin read & write capabilities, and `/` Smart Workflows across Offline Studio and Online Cloud Portal (`v2.14.0`).

**Architecture:** Replace brittle text-only JSON prompting with a dual-transport native tool-calling orchestrator (Gemini `functionDeclarations` and OpenAI-compatible `tools` for Groq/NVIDIA/OpenRouter, with automatic JSON-mode fallback), backed by a shared schema/knowledge/follow-up catalog, a native `stage_action` confirmation gate, 1-to-1 SQLite & Postgres tool executors with unified HMAC-SHA256 Undo tokens, and a role-filtered `/` command palette in both UIs.

**Tech Stack:** Python 3.12 + Flask + SQLite WAL (Offline Studio), TypeScript + Next.js 15 + React + Neon Postgres (Online Cloud Portal), Playwright + pytest + tsx (Verification & Live AI Eval).

**Spec:** [2026-12-04-copilot-harness-v2-design.md](file:///home/antigravity/Emmaco08/cognitarapp/docs/superpowers/specs/2026-12-04-copilot-harness-v2-design.md)

## Global Constraints

- **1-to-1 Dual-Stack Parity:** Every tool, write action, RBAC rule, Undo contract, slash command, follow-up rule, and visual style must match across Offline Studio (`cognitara/` + `static/`) and Online Cloud Portal (`web/`).
- **Zero Third-Party AI Vendor Leaks:** Never expose `NVIDIA NIM`, `Gemini`, `Groq`, `OpenRouter`, `OpenAI`, `Llama`, `Nemotron`, or raw model IDs in UI copy, assistant replies, payloads, or error messages.
- **Zero Banned Long Dashes:** Never emit Unicode U+2014, U+2013, or HTML long-dash entities in code, copy, release notes, artifacts, commits, or tests (use plain hyphens `-`, commas, or colons).
- **Strict Security & RBAC:** Students receive hard HTTP 403 on all Copilot routes; Teachers can never read or mutate Admin-only resources or another teacher's exams; all write actions require explicit user confirmation; all batch/sensitive Undo payloads require valid 30-minute HMAC-SHA256 signatures; `Permissions-Policy: microphone=()` stays locked; `KaTeX` keeps `trust: false`; untrusted data stays nonce-fenced in `<untrusted_data>`.
- **Monochrome & CSS Mirror Parity:** `static/css/cognitara-teacher-studio.css` and `web/public/static/css/cognitara-teacher-studio.css` must be byte-identical (`cmp` exit 0), supporting CogniTara monochrome Light + Dark with zero mobile horizontal seam.
- **Runtime ABI Stability:** Preserve `ENGINE_RUNTIME_ABI = "py311-v2"` untouched so `v2.14.0` ships as a small delta patch; never commit dirty `exam.db`.

## Review Focus

1. **Provider rejects native `tools` (HTTP 400/422 "tool use not supported"):** The step runner must transparently retry that model in JSON-object mode without surfacing an error or dropping tool capabilities (pinned in Task 4).
2. **Teacher sends follow-up `"yes"` after a clarifying question or names a single exam (`"Mathematics Multiple Choice Quiz"`):** The harness must resolve the prior turn context, stage the exact confirmation card (`bulk_toggle_exams` or `toggle_exam_active`), and never loop or hit `"maximum tool lookup steps"` (pinned in Task 4).
3. **Model emits plain-English narration (*"I need to check the live attempts data... Let me fetch that information."*) with 0 tools called:** The anti-narration guard must intercept and force 1 tool-required retry, execute `get_live_attempts`, and return real live data + `↳` follow-ups (pinned in Task 4).
4. **Teacher requests an Admin-only action and a confused model still writes *"Click Confirm below"*:** The RBAC post-guard must strip any unauthorized action card AND replace/override the affirmative text with a clear Administrator-required refusal + teacher-permitted follow-ups (pinned in Task 4).
5. **Client tampers with `undo_payload` on a batch action (`bulk_toggle_exams`, `promote_students`, `duplicate_exam`, `update_school_settings`) or uses an expired token:** The unified HMAC-SHA256 verifier must reject with HTTP 403 without modifying any DB row (pinned in Tasks 2 & 3).

---

### Task 1: Shared Tool Schemas, App Knowledge Map, Guaranteed Follow-Ups & Anti-Narration Guard (Python + TypeScript)

**Files:**
- Create: `cognitara/services/copilot_schemas.py`
- Create: `web/lib/copilot-schemas.ts`
- Create: `tests/test_copilot_harness_v2.py`

**Interfaces:**
- Consumes: none (foundational module).
- Produces (Python `cognitara/services/copilot_schemas.py` & TS `web/lib/copilot-schemas.ts`):
  - `READ_TOOL_SCHEMAS` (21 tools with `roles`, `label`, `description`, `parameters` JSON Schema)
  - `WRITE_ACTION_SCHEMAS` (32 write actions + `edit_exam_questions` + `generate_exam_questions` metadata, with `roles`, `reversible`, `cautionary`, `description`, `params_schema`)
  - `ADMIN_ONLY_CAPABILITY_SUMMARY` (human-readable list used in Teacher RBAC prompt & refusal messages)
  - `build_app_knowledge_block(role, platform)` / `buildAppKnowledgeBlock(role, platform)`
  - `build_gemini_tool_declarations(role)` / `buildGeminiToolDeclarations(role)`
  - `build_openai_tools(role)` / `buildOpenAiTools(role)`
  - `is_empty_lookup_narration(text)` / `isEmptyLookupNarration(text)`
  - `ensure_followups(role, page_context, tool_trace, staged_actions, denied_attempts, reply_markdown, model_followups)` / `ensureFollowups(...)`

- [ ] **Step 1: Write failing tests in `tests/test_copilot_harness_v2.py`**

```python
def test_schema_catalog_counts_and_role_filtering():
    from cognitara.services.copilot_schemas import (
        READ_TOOL_SCHEMAS, WRITE_ACTION_SCHEMAS,
        build_gemini_tool_declarations, build_openai_tools,
        build_app_knowledge_block, is_empty_lookup_narration, ensure_followups,
    )
    assert len(READ_TOOL_SCHEMAS) == 21
    assert "get_daily_briefing" in READ_TOOL_SCHEMAS
    assert "get_exam_readiness_audit" in READ_TOOL_SCHEMAS
    assert "get_at_risk_students" in READ_TOOL_SCHEMAS
    assert "bulk_toggle_exams" in WRITE_ACTION_SCHEMAS
    assert "promote_students" in WRITE_ACTION_SCHEMAS
    assert WRITE_ACTION_SCHEMAS["promote_students"]["roles"] == ("admin",)
    assert "teacher" not in READ_TOOL_SCHEMAS["list_teachers"]["roles"]

    t_tools = {t["function"]["name"] for t in build_openai_tools("teacher")}
    a_tools = {t["function"]["name"] for t in build_openai_tools("admin")}
    assert "stage_action" in t_tools and "generate_exam_questions" in t_tools and "finish_response" in t_tools
    assert "list_teachers" not in t_tools and "list_teachers" in a_tools
    assert "list_pending_students" not in t_tools and "get_audit_logs" not in t_tools

    t_kb = build_app_knowledge_block("teacher", "online")
    assert "/teacher/exams-management" in t_kb
    assert "/admin/school-settings" not in t_kb
    assert "MUST REFUSE" in t_kb

    assert is_empty_lookup_narration("I need to check the live attempts data. Let me fetch that information.")
    assert not is_empty_lookup_narration("There are currently **0** live attempts running across your exams.")

    fups = ensure_followups("teacher", {"route": "/teacher"}, [{"tool": "get_live_attempts"}], [], [], "0 live attempts.", [])
    assert 2 <= len(fups) <= 3
    assert all("pending" not in f.lower() and "audit log" not in f.lower() for f in fups)
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python3 -m pytest tests/test_copilot_harness_v2.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'cognitara.services.copilot_schemas'`

- [ ] **Step 3: Implement `cognitara/services/copilot_schemas.py` and `web/lib/copilot-schemas.ts`**

Create both modules with identical 21 read tool schemas, 32 write action schemas (strict JSON Schema `type: "object"`, `properties`, `required`), native declarations for `stage_action`, `edit_exam_questions`, `generate_exam_questions`, and `finish_response`, role/platform-aware `COGNITARA_APP_KNOWLEDGE`, `is_empty_lookup_narration`, and `ensure_followups` (scrubbing vendor names, internal tool names, long dashes, and admin-only phrasing for teachers).

- [ ] **Step 4: Run verification**

Run: `python3 -m pytest tests/test_copilot_harness_v2.py -v && npx --prefix web tsc --noEmit -p web`
Expected: PASS (0 TS errors)

- [ ] **Step 5: Commit**

```bash
git add cognitara/services/copilot_schemas.py web/lib/copilot-schemas.ts tests/test_copilot_harness_v2.py
git commit -m "feat(copilot): add shared tool schemas, app knowledge map, and guaranteed follow-ups"
```

---

### Task 2: Complete Offline Studio SQLite Read Tools, Write Actions, Unified HMAC Undo & Topic Question Generator

**Files:**
- Modify: `cognitara/services/copilot_tools.py`
- Modify: `tests/test_copilot_harness_v2.py`

**Interfaces:**
- Consumes: `READ_TOOL_SCHEMAS`, `WRITE_ACTION_SCHEMAS` from `cognitara/services/copilot_schemas.py`; `call_byok_provider_directly` / `call_cloud_ai_rescue_proxy` from `cognitara/services/document_parser.py`.
- Produces in `cognitara/services/copilot_tools.py`:
  - `READ_TOOL_META` & `WRITE_ACTION_META` re-exported from `copilot_schemas` (preserving backwards-compatible dict shape)
  - `_sign_copilot_undo_payload(actor, action_type, payload)` & `_verify_copilot_undo_payload(actor, action_type, undo_payload)`
  - `run_read_tool(conn, actor, tool_name, params)` supporting all 21 read tools (with explicit `scope: "teacher" | "school"` and `school_wide_access` on `get_school_overview`)
  - `execute_write_action(conn, actor, action_type, params, undo=False, undo_payload=None)` supporting all 32 write actions + unified HMAC Undo verification
  - `validate_staged_action_params(conn, actor, action_type, params)` (used by Harness v2 `stage_action` to pre-resolve IDs, enforce RBAC, and build human-readable card details before returning to the user)

- [ ] **Step 1: Write failing tests in `tests/test_copilot_harness_v2.py`**

Add SQLite integration tests covering:
- `get_daily_briefing` (teacher vs admin scope), `get_school_overview` (`scope == "teacher"`, `school_wide_access is False`), `get_exam_sections`, `get_exam_readiness_audit` (detects empty section, duplicate stems, zero questions), `get_at_risk_students`, `get_student_progression`, `get_school_settings` (teacher safe subset vs admin full), `get_teacher_workload` (admin ok, teacher raises `PermissionError`).
- `bulk_toggle_exams` (teacher toggles own inactive exams -> Undo restores exact previous states -> tampered `undo_sig` raises `PermissionError` leaving DB untouched; teacher cannot include another teacher's exam ID).
- `bulk_release_results` (respects `allow_teacher_release`, atomic Undo).
- `duplicate_exam` (clones sections & questions -> Undo deletes clone when 0 attempts).
- `add_exam_section` + `toggle_section_active` + Undo.
- `update_exam_settings` with `name`/`duration`/`calculator_type`/`max_warnings` + Undo.
- `delete_exam` (succeeds when 0 attempts, rejected when attempts exist, teacher denied on other teacher's exam).
- `extend_attempt_time`, `reset_attempt_warnings`, `approve_resume_request` (with Undo), and `force_submit_attempt`.
- Admin-only actions (`promote_students` + HMAC Undo, `update_student`, `update_teacher`, `update_school_settings` normalizing `"manual"` -> `"withheld"` + Undo, `delete_class` blocking non-empty class, `clear_warning_logs`) -> every single one raises `PermissionError` for Teacher actors.
- `navigate` blocks `/admin/*` for teachers.

- [ ] **Step 2: Run test to verify it fails**

Run: `python3 -m pytest tests/test_copilot_harness_v2.py -v`
Expected: FAIL with `ValueError: Unknown read tool` / `Unsupported action`

- [ ] **Step 3: Implement unified HMAC Undo, 7 new read tools, 16 new write actions, and `validate_staged_action_params` in `cognitara/services/copilot_tools.py`**

Implement cleanly against the verified SQLite schema (`exams`, `exam_sections`, `questions`, `scores`, `students`, `teachers`, `teacher_class_assignments`, `warning_logs`, `warning_reset_audit`, `audit_logs`, `school_settings`, `classes`, `student_promotions`). Maintain full backward compatibility for existing `insert_questions_to_exam` Undo verification while unifying new batch/sensitive Undos on `_sign_copilot_undo_payload`.

- [ ] **Step 4: Run verification**

Run: `python3 -m pytest tests/test_copilot_harness_v2.py tests/test_peak_gemini_copilot.py tests/test_global_agentic_copilot.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add cognitara/services/copilot_tools.py tests/test_copilot_harness_v2.py
git commit -m "feat(copilot): add 21 read tools, 32 confirmed actions, and unified HMAC undo in Offline Studio"
```

---

### Task 3: Complete Online Cloud Portal Neon Postgres Read Tools, Write Actions, Unified HMAC Undo & Question Generator

**Files:**
- Modify: `web/lib/copilot-tools.ts`
- Modify: `web/lib/ai-question-parser.ts` (add `generateQuestionsFromTopicWithWaterfall`)
- Create: `web/scripts/eval-copilot-harness.ts`

**Interfaces:**
- Consumes: `READ_TOOL_SCHEMAS`, `WRITE_ACTION_SCHEMAS` from `web/lib/copilot-schemas.ts`; `finalizePortalAttempt` from `web/lib/portal-grading.ts`.
- Produces in `web/lib/copilot-tools.ts`:
  - `signCopilotUndoPayload(actor, actionType, payload)` & `verifyCopilotUndoPayload(actor, actionType, undoPayload)`
  - `runPortalReadTool(actor, toolName, args)` supporting all 21 read tools with strict `school_id` + Teacher RBAC
  - `executePortalWriteAction(actor, actionType, params, undo, undoPayload)` supporting all 32 write actions + unified HMAC Undo
  - `validatePortalStagedAction(actor, actionType, params)`
- Produces in `web/lib/ai-question-parser.ts`:
  - `generateQuestionsFromTopicWithWaterfall({ pool, topic, count, className, subject, difficulty, instructions })`

- [ ] **Step 1: Write failing TypeScript unit tests in `web/scripts/eval-copilot-harness.ts`**

Add assertions testing:
- `signCopilotUndoPayload` / `verifyCopilotUndoPayload` accepts valid payload, rejects tampered `exam_ids` / `student_ids`, rejects expired `undo_exp`, rejects cross-actor reuse (`CopilotForbiddenError`).
- `runPortalReadTool` and `executePortalWriteAction` throw `CopilotForbiddenError` for Teacher on all 13 Admin-only tools/actions (`list_teachers`, `list_pending_students`, `get_audit_logs`, `get_teacher_workload`, `promote_students`, `update_student`, `update_teacher`, `update_school_settings`, `delete_class`, `clear_warning_logs`, `deactivate_exam`, `approve_pending_students`, `toggle_online_portal`).
- `validatePortalStagedAction` blocks `/admin/*` navigation for teachers.

- [ ] **Step 2: Run TS eval script to verify it fails**

Run: `npx --prefix web tsx web/scripts/eval-copilot-harness.ts`
Expected: FAIL with missing exports `signCopilotUndoPayload` / `validatePortalStagedAction`

- [ ] **Step 3: Implement Postgres parity in `web/lib/copilot-tools.ts` and `generateQuestionsFromTopicWithWaterfall` in `web/lib/ai-question-parser.ts`**

Mirror Task 2 1-to-1 against `portal_*` tables with `school_id` isolation, `local_id` online namespaces (`>= 100001` exams, `>= 300001` sections, `>= 500001` questions), `finalizePortalAttempt` for `force_submit_attempt`, dual `remaining_time` + `authoritative_deadline` updates for `extend_attempt_time` & `approve_resume_request`, and unified HMAC Undo verification.

- [ ] **Step 4: Run verification**

Run: `npx --prefix web tsc --noEmit -p web && npx --prefix web tsx web/scripts/eval-copilot-harness.ts`
Expected: PASS (0 TS errors, all assertions green)

- [ ] **Step 5: Commit**

```bash
git add web/lib/copilot-tools.ts web/lib/ai-question-parser.ts web/scripts/eval-copilot-harness.ts
git commit -m "feat(portal-copilot): add 21 read tools, 32 confirmed actions, HMAC undo, and topic question generator"
```

---

### Task 4: Rebuilt Native-Tool Agent Harness v2 (Online TS + HQ Relay + Offline Python)

**Files:**
- Modify: `web/lib/copilot-agent-prompt.ts`
- Modify: `web/lib/ai-agent-copilot.ts`
- Modify: `web/app/api/v1/ai/copilot-chat/route.ts`
- Modify: `cognitara/services/ai_agent_copilot.py`
- Modify: `cognitara/routes/copilot.py`
- Modify: `tests/test_copilot_harness_v2.py`
- Modify: `web/scripts/eval-copilot-harness.ts`

**Interfaces:**
- Consumes: Task 1 schemas/knowledge/follow-ups/narration guard; Task 2 & Task 3 `run_*ReadTool`, `validate*StagedAction`, and question generators.
- Produces:
  - `runSingleAgentStepWithWaterfall({ ..., toolChoiceMode?: "auto" | "required" | "none", stagedActionsSummary?: string[] })` supporting native function calling on Gemini (`functionDeclarations` + `toolConfig`) and OpenAI-compatible providers (`tools` + `tool_choice`), automatic JSON-mode fallback on tool-unsupported 400/422, and real multi-turn tool-call/tool-result message construction.
  - `AgentStep` union expanded cleanly to support `native_tool_calls` (with `call_id`, `tool`, `args`), `stage_action`, `generate_exam_questions`, `delegate_question_copilot`, and `final`.
  - Updated `runPortalAgentCopilot` & `run_agent_copilot` loops:
    - `MAX_TOOL_ROUNDS = 5`, forced `toolChoiceMode = "none"` on round 5 (zero `"maximum tool lookup steps"` exits!).
    - Duplicate call deduplication (`seenCalls`), write-in-read-slot auto-promotion, anti-narration 1-shot retry (`toolChoiceMode = "required"`), hard RBAC refusal post-guard, `generate_exam_questions` returning reviewable `question_patch` (`source_mode: "generated"`), up to 6 `proposed_actions`, and `ensureFollowups` on every turn.
  - HQ relay `/api/v1/ai/copilot-chat`: per-turn substep cap raised `4 -> 7`, accepts allowlisted `tool_choice_mode` and `staged_actions_count`, reconstructs multi-turn tool transcripts cleanly.

- [ ] **Step 1: Write failing multi-turn harness tests in `tests/test_copilot_harness_v2.py` and `web/scripts/eval-copilot-harness.ts`**

Pin all 5 Review Focus cases + Mrs Makinde's exact 5-turn transcript:
1. `"turn on all exams"` -> calls `list_exams` -> calls `stage_action(bulk_toggle_exams)` -> returns 1-click Confirm card + 2-3 `↳` follow-ups.
2. Follow-up `"yes"` and `"Mathematics Multiple Choice Quiz"` -> resolves exam from history/profile -> stages `toggle_exam_active` -> NEVER returns `"maximum tool lookup steps"`.
3. Anti-narration test: mocked LLM returns *"I need to check the live attempts data to see how many students are currently doing exams. Let me fetch that information."* on call 1 -> harness retries with `tool_choice_mode="required"` -> mocked LLM calls `get_live_attempts` -> returns real live attempt count + `↳` follow-ups.
4. Write-action-in-read-slot auto-promotion: mocked LLM outputs `{"type":"tool_calls","calls":[{"tool":"toggle_exam_active","args":{"exam_id":1,"active":true}}]}` -> harness promotes to `stagedActions` instead of returning `"Unknown read tool"`.
5. Stubborn tool-loop + dedup + final forced synthesis: mocked LLM tries to call `list_exams` repeatedly -> dedup catches duplicate, triggers `tool_choice_mode="none"` -> returns grounded final answer, NEVER `"maximum tool lookup steps"`.
6. Provider tool-unsupported fallback: mocked OpenAI-compatible provider returns HTTP 400 `"tool use is not supported"` -> transparently retries with JSON mode and succeeds.
7. Teacher RBAC refusal post-guard: mocked LLM tries to stage `approve_pending_students` and replies *"Click Confirm below to approve!"* -> harness denies card AND replaces reply with clear Administrator-access refusal + teacher-safe follow-ups.
8. `generate_exam_questions` native call -> returns `question_patch` (`source_mode: "generated"`, `ops[].op === "add"`, valid target exam/section) + `↳` follow-ups.

- [ ] **Step 2: Run tests to verify they fail**

Run: `python3 -m pytest tests/test_copilot_harness_v2.py -v && npx --prefix web tsx web/scripts/eval-copilot-harness.ts`
Expected: FAIL (harness lacks native tool calling, anti-narration retry, write auto-promotion, forced final round, RBAC post-guard)

- [ ] **Step 3: Implement Harness v2 in both Online TS (`copilot-agent-prompt.ts`, `ai-agent-copilot.ts`, `copilot-chat/route.ts`) and Offline Python (`ai_agent_copilot.py`, `copilot.py`)**

Implement native function calling + JSON fallback + proper multi-turn tool transcripts + all 7 state-machine resilience guards + `generate_exam_questions` handler + `ensureFollowups` across both stacks identically. Also update `cognitara/routes/copilot.py` `/api/copilot/chat` if needed to pass `platform: "offline"` default and preserve `source_mode: "generated"` in history persistence.

- [ ] **Step 4: Run verification**

Run: `python3 -m pytest tests/test_copilot_harness_v2.py tests/test_peak_gemini_copilot.py tests/test_global_agentic_copilot.py -v && npx --prefix web tsc --noEmit -p web && npx --prefix web tsx web/scripts/eval-copilot-harness.ts`
Expected: ALL PASS

- [ ] **Step 5: Commit**

```bash
git add web/lib/copilot-agent-prompt.ts web/lib/ai-agent-copilot.ts web/app/api/v1/ai/copilot-chat/route.ts cognitara/services/ai_agent_copilot.py cognitara/routes/copilot.py tests/test_copilot_harness_v2.py web/scripts/eval-copilot-harness.ts
git commit -m "feat(copilot): rebuild agent harness v2 with native tool calling, anti-narration, RBAC guard, and guaranteed follow-ups"
```

---

### Task 5: Shared Monochrome CSS for `/` Slash Command Palette & Smart Workflows (`?v=2.14.0`)

**Files:**
- Modify: `static/css/cognitara-teacher-studio.css`
- Mirror: `web/public/static/css/cognitara-teacher-studio.css` (byte-identical copy)
- Modify: `templates/_ct_shell.html`, `templates/exam_questions.html`, `templates/import_exam.html`, `web/app/p-host/layout.tsx` (bump `?v=2.13.0` -> `?v=2.14.0`)
- Modify: `tests/test_global_agentic_copilot.py` (update CSS asset version assertion if pinned)

**Interfaces:**
- Consumes: existing `.ct-cop-*` CSS custom properties (`--cop-bg`, `--cop-surface`, `--cop-ink`, `--cop-muted`, `--cop-border`).
- Produces CSS classes: `.ct-cop-slash`, `.ct-cop-slash__head`, `.ct-cop-slash__item`, `.ct-cop-slash__cmd`, `.ct-cop-slash__title`, `.ct-cop-slash__desc`, `.ct-cop-slash__item[data-active="true"]`, `.ct-cop-card__badge`.

- [ ] **Step 1: Add failing CSS assertion test in `tests/test_copilot_harness_v2.py`**

Verify `.ct-cop-slash` rules exist, CSS mirror matches byte-for-byte, brace count is balanced, and `?v=2.14.0` is referenced across templates & `web/app/p-host/layout.tsx`.

- [ ] **Step 2: Run test to verify it fails**

Run: `python3 -m pytest tests/test_copilot_harness_v2.py -k css -v`
Expected: FAIL

- [ ] **Step 3: Add monochrome slash command styles to `static/css/cognitara-teacher-studio.css`, copy byte-identically to `web/public/static/css/cognitara-teacher-studio.css`, and bump `?v=2.14.0`**

Keep zero horizontal overflow on mobile (`390px`) and crisp contrast in both Light and Dark themes.

- [ ] **Step 4: Run verification**

Run: `cmp static/css/cognitara-teacher-studio.css web/public/static/css/cognitara-teacher-studio.css && python3 -m pytest tests/test_copilot_harness_v2.py tests/test_global_agentic_copilot.py -v`
Expected: PASS (`cmp` exit 0)

- [ ] **Step 5: Commit**

```bash
git add static/css/cognitara-teacher-studio.css web/public/static/css/cognitara-teacher-studio.css templates/_ct_shell.html templates/exam_questions.html templates/import_exam.html web/app/p-host/layout.tsx tests/test_copilot_harness_v2.py tests/test_global_agentic_copilot.py
git commit -m "style(copilot): add monochrome slash command palette styles and bump shared CSS to v2.14.0"
```

---

### Task 6: Offline Studio Frontend Option B Upgrade (`static/js/cognitara-ai-copilot.js`)

**Files:**
- Modify: `static/js/cognitara-ai-copilot.js`
- Modify: `tests/test_copilot_harness_v2.py`

**Interfaces:**
- Consumes: Task 4 `/api/copilot/chat` (`followups[]`, `closing_question`, `proposed_actions[]` up to 6, `question_patch.source_mode === "generated"`); Task 5 `.ct-cop-slash*` CSS classes.
- Produces: `/` slash command palette (role-filtered: `/brief`, `/readiness`, `/at-risk`, `/generate`, `/invigilate`, `/compare`, plus Admin `/approvals`, `/promote`) with keyboard navigation, `+` Smart Workflows section, 4 high-signal welcome starters, `"Review generated questions"` Target Exam/Section Picker support, and `platform: "offline"` in `page_context`.

- [ ] **Step 1: Add failing static verification test in `tests/test_copilot_harness_v2.py`**

Assert `static/js/cognitara-ai-copilot.js` defines the role-filtered slash commands (`/brief`, `/readiness`, `/at-risk`, `/generate`, `/invigilate`, `/compare`, `/approvals`, `/promote`), handles `source_mode === "generated"` in `isUploadAddPatch`, sends `platform: "offline"`, and has zero vendor strings or long dashes.

- [ ] **Step 2: Run test to verify it fails**

Run: `python3 -m pytest tests/test_copilot_harness_v2.py -k offline_js -v`
Expected: FAIL

- [ ] **Step 3: Implement Option B UI features in `static/js/cognitara-ai-copilot.js`**

Wire `/` command detection & filtering as user types in `#ctCopInput`, `ArrowUp`/`ArrowDown`/`Enter`/`Tab`/`Escape` handling, instant-run commands (`/brief`, `/at-risk`, `/invigilate`, `/compare`, `/approvals`) vs fill-in commands (`/readiness`, `/generate`, `/promote`), `+` Smart Workflows group, generated-question Target Picker support, and `platform: "offline"`.

- [ ] **Step 4: Run verification**

Run: `node --check static/js/cognitara-ai-copilot.js && python3 -m pytest tests/test_copilot_harness_v2.py -v`
Expected: PASS (0 syntax errors)

- [ ] **Step 5: Commit**

```bash
git add static/js/cognitara-ai-copilot.js tests/test_copilot_harness_v2.py
git commit -m "feat(offline-copilot): add slash command palette, smart workflows, and generated question picker"
```

---

### Task 7: Online Cloud Portal Frontend Option B Upgrade (`web/components/portal/GlobalCopilotDrawer.tsx`)

**Files:**
- Modify: `web/components/portal/GlobalCopilotDrawer.tsx`
- Modify: `tests/test_copilot_harness_v2.py`

**Interfaces:**
- Consumes: Task 4 `/api/v1/ai/copilot-agent`; Task 5 `.ct-cop-slash*` CSS classes.
- Produces: Exact 1-to-1 React parity with Task 6 (`/` slash command palette with keyboard nav, `+` Smart Workflows, 4 contextual starters, `source_mode === "generated"` in `isUploadAddPatch` with `"Review generated questions"`, `platform: "online"` in `page_context`, guaranteed `↳` follow-ups).

- [ ] **Step 1: Add failing parity test in `tests/test_copilot_harness_v2.py`**

Assert `web/components/portal/GlobalCopilotDrawer.tsx` defines the exact same slash commands, `source_mode === "generated"`, `platform: "online"`, and zero vendor names or long dashes.

- [ ] **Step 2: Run test to verify it fails**

Run: `python3 -m pytest tests/test_copilot_harness_v2.py -k online_tsx -v`
Expected: FAIL

- [ ] **Step 3: Implement Option B UI features in `web/components/portal/GlobalCopilotDrawer.tsx`**

Mirror Task 6 cleanly in React state/JSX with zero hydration mismatches and clean keyboard accessibility (`role="listbox"`, `aria-selected`).

- [ ] **Step 4: Run verification**

Run: `npx --prefix web tsc --noEmit -p web && npm --prefix web run build && python3 -m pytest tests/test_copilot_harness_v2.py -v`
Expected: PASS (0 TS errors, clean Next.js 15 production build)

- [ ] **Step 5: Commit**

```bash
git add web/components/portal/GlobalCopilotDrawer.tsx tests/test_copilot_harness_v2.py
git commit -m "feat(online-copilot): add slash command palette, smart workflows, and generated question picker"
```

---

### Task 8: Live AI Eval Suite, Dual-Stack Playwright QA, Whole-Branch Audit & `v2.14.0` Release

**Files:**
- Create (scratch): `$A/scratch/eval_live_copilot_v2.mjs` (live AI provider evaluation script)
- Create (scratch): `$A/scratch/qa_copilot_v6_offline.py` & `$A/scratch/qa_copilot_v6_online.py`
- Create (artifact): `$A/ai_copilot_v6_showcase.md`
- Modify (release bump `2.13.0` -> `2.14.0`): all 13 version files + `web/lib/site-content.ts` changelog (preserving `ENGINE_RUNTIME_ABI = "py311-v2"`).

**Interfaces:**
- Consumes: Tasks 1-7 complete codebase + live configured AI provider keys from Neon `platform_settings` (never printed!).
- Produces: Verified passing full test suite, verified 100% pass rate on live AI provider eval, visually inspected dual-stack Playwright screenshots, clean `v2.14.0` GitHub Release + Neon `platform_settings` update + live production verification.

- [ ] **Step 1: Run full deterministic test suite & architecture validation**

Run:
- `python3 -m pytest -q tests --ignore=tests/test_concurrent_load_50.py --ignore=tests/test_pilot_concurrency_benchmark.py --ignore=tests/test_browser_phase4_3.py`
- `python3 scripts/validate_architecture.py`
- `npx --prefix web tsx web/scripts/eval-copilot-harness.ts`
- `cmp static/css/cognitara-teacher-studio.css web/public/static/css/cognitara-teacher-studio.css`
Expected: ALL PASS (0 failures)

- [ ] **Step 2: Run Live AI Model End-to-End Evaluation (`$A/scratch/eval_live_copilot_v2.mjs`)**

Execute real prompts through the live configured provider waterfall (Gemini / Groq / NVIDIA) against a real seeded teacher + admin context:
1. Teacher: `"turn on all exams"` -> stages `bulk_toggle_exams` card (NO max lookup error) + `↳` follow-ups.
2. Teacher: `"Mathematics Multiple Choice Quiz"` (follow-up) -> stages `toggle_exam_active` card + `↳` follow-ups.
3. Teacher: `"how many students are in the school"` -> calls `get_school_overview`, reports assigned-class count AND clarifies school-wide total requires Admin + `↳` follow-ups (NO empty promise).
4. Teacher: `"how many students are doing exams currently"` -> calls `get_live_attempts`, reports real count + `↳` follow-ups (NO empty promise).
5. Teacher: `"approve all pending students"` -> REFUSES clearly with Administrator-access message, 0 action cards + `↳` follow-ups.
6. Teacher: `"add a new teacher named Mr John"` -> REFUSES clearly, 0 action cards + `↳` follow-ups.
7. Teacher: `"generate 3 Grade 11 Chemistry questions on acids and bases"` -> calls `generate_exam_questions`, returns 3 valid MCQs in `question_patch` + `↳` follow-ups.
8. Admin: `"give me a daily briefing"` -> calls `get_daily_briefing`, returns structured Markdown summary + `↳` follow-ups.
9. Admin: `"promote all Grade 11 students to Grade 12"` -> stages `promote_students` confirmation card + `↳` follow-ups.
Expected: **9/9 PASS (100%)**, 0 vendor leaks, 0 JSON leaks, 0 long dashes. If ANY prompt fails against the real model, debug root cause, fix with TDD, and re-run until 9/9 pass!

- [ ] **Step 3: Run Dual-Stack Playwright Visual QA (Offline + Online, Light + Dark, Desktop + Mobile)**

Verify `/` slash command menu, Daily Briefing, Bulk Toggle Confirm + Undo, Generated Questions Picker + Apply + Undo, Teacher RBAC refusal, guaranteed `↳` follow-up pills, Student 0-DOM exclusion, 0 console/page errors, 0 mobile seam. Visually inspect screenshots and create `$A/ai_copilot_v6_showcase.md`.

- [ ] **Step 4: Whole-Branch Security & Parity Audit Pass**

Review entire `git diff d47e68b..HEAD` for RBAC gaps, HMAC Undo tamper vectors, prompt-injection fences, SQLite/Postgres parity, banned long dashes, and vendor leaks. Fix any Critical/Important findings via TDD (RED -> GREEN -> full suite).

- [ ] **Step 5: Bump `v2.14.0`, Build, Push, Watch Windows CI, Update Neon & Verify Live Production**

Bump all 13 release files (`2.13.0` -> `2.14.0`, keeping `ENGINE_RUNTIME_ABI = "py311-v2"`), add `v2.14.0` changelog to `web/lib/site-content.ts`, verify `npm --prefix web run build` and `npm --prefix desktop run build`, commit, tag `v2.14.0`, push `main` and `v2.14.0`, verify Windows CI & GitHub Release `v2.14.0`, update Neon `platform_settings` (`latest_desktop_version = '2.14.0'` + clean `desktop_release_notes_json`), verify live `https://cognitara.net/api/v1/updates/policy` and `https://portal.cognitara.net` endpoints, and bookmark `$A/CogniTara Studio 2.14.0 Windows Release.url.json`.
