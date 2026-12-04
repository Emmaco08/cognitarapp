# CogniTara Copilot v2.15.0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship CogniTara Copilot `v2.15.0` with exact Gemini 2-mode contextual follow-ups above the toolbar, true multi-turn conversation memory + automatic upload target exam resolution, a clean dynamic empty state (no class/subject subtitle, single-line `"Ask Copilot"` placeholder, cached AI-personalized greetings & starters), smart AI chat titles, and unmistakably obvious 👍/👎 click states with optional dislike reasons reporting exclusively to Developer HQ (`/hq`).

**Architecture:** Implement 1-to-1 parity across Offline Studio (Flask + SQLite + vanilla JS) and Online Cloud Portal (Next.js 15 + Neon Postgres + React) plus a new Developer HQ (`/hq`) **Copilot feedback** triage tab. Keep empty-state opens zero-lag via instant local time-of-day rendering enhanced by a 15-minute cached, page-aware `/welcome` personalizer (with its own dedicated rate-limit bucket), emit `thread_title` and Gemini 2-mode `followup_mode`/`followups` in the same AI turn response, key feedback reports by `(message_id, revision)` so Regenerate preserves prior dislikes, and sync Offline Studio feedback quietly via an Ed25519-authenticated SQLite outbox queue.

**Tech Stack:** Python 3.11+ / Flask / SQLite, TypeScript / Next.js 15 / React / Neon Postgres (`@neondatabase/serverless`), Ed25519 licence leases, Pytest, `tsx`, Playwright.

**Spec:** [docs/superpowers/specs/2026-12-04-copilot-gemini-ux-memory-hq-feedback-design.md](file:///home/antigravity/Emmaco08/cognitarapp/docs/superpowers/specs/2026-12-04-copilot-gemini-ux-memory-hq-feedback-design.md)

## Global Constraints

- **Zero banned long dashes** (U+2014, U+2013, or HTML long-dash entities) across all code, tests, UI copy, commits, and release notes.
- **Zero third-party AI vendor branding** in user-facing UI, replies, payloads, errors, or release notes.
- **Developer HQ (`/hq`) ONLY for feedback reporting:** zero feedback reporting UI or routes exposed to School Admins (`/admin`) or Students.
- **Security invariants unchanged:** `Permissions-Policy: microphone=()` locked in both stacks, KaTeX `trust: false`, HTML escaping for user-supplied dislike comments in `/hq`, Ed25519 `verifyLicenseLeaseEnvelope` required on `/api/v1/ai/copilot-feedback/ingest` and Offline relay `/api/v1/ai/copilot-welcome`, and `ENGINE_RUNTIME_ABI = "py311-v2"` preserved.
- **Byte-identical CSS mirror:** `static/css/cognitara-teacher-studio.css` == `web/public/static/css/cognitara-teacher-studio.css` with cache-bust query bumped `?v=2.14.0` -> `?v=2.15.0`.

## Review Focus

1. **Disliked reply followed by Regenerate -> Liked reply:** Must increment message `revision` so `/hq` retains the original 👎 failure report (`:r1`) while recording the new 👍 on `:r2` instead of overwriting why the user regenerated. *(Pinned in Tasks 2 & 4.)*
2. **Legacy `string[]` follow-ups stored in pre-v2.15.0 history threads:** Loading old threads with `followups: ["A", "B", "C"]` must normalize cleanly to max 2 `{ label, prompt }` items without crashing or rendering 3 legacy pills. *(Pinned in Tasks 1, 6 & 7.)*
3. **Anaphoric upload right after `create_exam` before profile reloads:** If a user confirms `create_exam` ("CogniTara") and immediately uploads an image saying *"Add these questions to the exam I just told you to create"*, the server resolves `"CogniTara"` from live DB + history and the client injects it into the dropdown if absent so it never defaults to `"Create a new exam"`. *(Pinned in Tasks 2, 6 & 7.)*
4. **User manually renames a chat titled `"hi"` before turn 2:** Setting `title_locked = true` on manual rename prevents turn 2's AI `thread_title` from overwriting the user's custom title. *(Pinned in Task 2.)*
5. **Sensitive secrets/base64 inside prompt or reply on 👍/👎 click, or Offline Studio disconnected from internet:** Feedback serializer strips base64 data URIs, Bearer tokens, API keys, and passwords before storage; Offline Studio enqueues to SQLite `copilot_feedback_outbox` and returns HTTP 200 immediately without hanging when offline. *(Pinned in Tasks 1 & 4.)*

---

## File Structure Map

- **Shared logic & schemas:**
  - Modify `cognitara/services/copilot_schemas.py` & `web/lib/copilot-schemas.ts`
  - Modify `web/lib/copilot-agent-prompt.ts` & `web/app/api/v1/ai/copilot-chat/route.ts`
- **Memory, upload targeting & tools:**
  - Modify `cognitara/services/copilot_tools.py`, `cognitara/services/copilot_tools_v2.py`, `web/lib/copilot-tools.ts`, `web/lib/copilot-tools-v2.ts`
  - Modify `cognitara/services/copilot_history.py`, `web/lib/copilot-history.ts`, `web/lib/portal-schema.ts`
  - Modify `cognitara/services/ai_agent_copilot.py`, `web/lib/ai-agent-copilot.ts`
- **Dynamic AI welcome personalizer:**
  - Create `cognitara/services/copilot_welcome.py` & `web/lib/copilot-welcome.ts`
  - Create `web/app/api/v1/ai/copilot-welcome/route.ts`
  - Modify `cognitara/routes/copilot.py`
- **HQ-only feedback ingestion & `/hq` dashboard:**
  - Modify `web/lib/platform.ts` (add `copilot_feedback_reports` table in `ensureV290Schema`)
  - Create `web/app/api/v1/ai/copilot-feedback/ingest/route.ts`
  - Modify `web/app/api/v1/ai/copilot-feedback/route.ts` & `cognitara/routes/copilot.py`
  - Create `web/app/api/v1/hq/copilot-feedback/route.ts` & `web/components/hq/HqCopilotFeedbackTab.tsx`
  - Modify `web/app/api/v1/hq/overview/route.ts` & `web/app/hq/page.tsx`
- **Frontend UI & mirrored CSS:**
  - Modify `static/css/cognitara-teacher-studio.css` & mirror to `web/public/static/css/cognitara-teacher-studio.css`
  - Modify `templates/_ct_shell.html`, `templates/exam_questions.html`, `templates/import_exam.html`, `web/app/p-host/layout.tsx`
  - Modify `static/js/cognitara-ai-copilot.js` & `web/components/portal/GlobalCopilotDrawer.tsx`
- **Tests:**
  - Create `tests/test_copilot_v215.py`
  - Expand `web/scripts/eval-copilot-harness.ts`

---

### Task 1: Shared Schemas, Gemini 2-Mode Follow-Ups, Smart Titles, Upload Target Resolver & Feedback Sanitizer (Python + TS)

**Files:**
- Modify: `cognitara/services/copilot_schemas.py`
- Modify: `web/lib/copilot-schemas.ts`
- Modify: `web/lib/copilot-agent-prompt.ts`
- Create: `tests/test_copilot_v215.py`
- Modify: `web/scripts/eval-copilot-harness.ts`

**Interfaces:**
- Produces (Python in `cognitara/services/copilot_schemas.py`):
  - `ALLOWED_FEEDBACK_REASONS: Tuple[str, ...]` (`"wrong_answer"`, `"ignored_instructions"`, `"forgot_context"`, `"tool_action_issue"`, `"incomplete"`, `"formatting_math"`)
  - `normalize_followups_v2(*, role: str, followup_mode: str = "", closing_question: str = "", raw_followups: Any = None, context_hint: str = "") -> Dict[str, Any]` returning `{"followup_mode": "cards"|"yes_no"|"none", "closing_question": str, "followups": List[Dict[str, str]]}` (each item `{"label": str, "prompt": str}`, max 2)
  - `is_generic_thread_title(title: str) -> bool`
  - `normalize_thread_title(raw_title: str, fallback_prompt: str = "") -> str`
  - `resolve_target_exam_from_context(prompt: str, history: List[Dict[str, Any]], accessible_exams: List[Dict[str, Any]], page_context: Optional[Dict[str, Any]] = None) -> Dict[str, Any]` returning `{"mode": "existing"|"new"|"unspecified", "exam_id": Optional[int], "exam_name": str, "section_id": Optional[int], "section_name": str, "requested_new_name": str}`
  - `sanitize_feedback_text(raw: str, max_len: int = 1200) -> str`
- Produces (TypeScript in `web/lib/copilot-schemas.ts`, exact 1-to-1 parity):
  - `ALLOWED_FEEDBACK_REASONS`, `FollowupItem`, `FollowupMode`, `normalizeFollowupsV2(...)`, `isGenericThreadTitle(...)`, `normalizeThreadTitle(...)`, `resolveTargetExamFromContext(...)`, `sanitizeFeedbackText(...)`

- [ ] **Step 1: Write failing unit tests in `tests/test_copilot_v215.py` and `web/scripts/eval-copilot-harness.ts`**

Test cases to assert:
- `test_normalize_followups_v2_cards_mode_caps_at_two_and_never_pads_daily_briefing`: passing 3 general-topic follow-ups (e.g., Ronaldo) returns `followup_mode == "cards"`, `closing_question == ""`, `len(followups) == 2`, and `"daily briefing"` never appears; passing legacy `string[]` normalizes each to `{"label", "prompt"}`.
- `test_normalize_followups_v2_yes_no_mode`: passing `followup_mode="yes_no"` + `closing_question="Want to compare their stats?"` returns `followup_mode == "yes_no"`, `len(followups) == 1`, `followups[0]["label"] == "Yes"`, and `followups[0]["prompt"]` contains concrete non-empty instruction.
- `test_normalize_followups_v2_strips_admin_only_for_teacher`: admin-only follow-ups like `"Approve pending students"` are stripped for `role="teacher"`.
- `test_thread_title_normalization_and_generic_greeting_detection`: `"hi"`, `"Hello!"`, `"New conversation"` return `is_generic_thread_title(...) is True`; `normalize_thread_title("Cristiano Ronaldo Career Overview.")` strips trailing period and vendor strings; empty AI title on `"hi"` falls back to `"General conversation"`.
- `test_resolve_target_exam_from_context_anaphoric_after_create_exam`: prompt `"Add these questions to the exam i just told you to create"` with history containing `"[Completed action: create_exam -> Created exam 'CogniTara' (ID 42, Section A)]"` and `accessible_exams` containing `{id: 42, name: "CogniTara", sections: [{id: 420, name: "Section A"}]}` resolves `mode == "existing"`, `exam_id == 42`, `section_id == 420`.
- `test_resolve_target_exam_explicit_name_and_explicit_new`: `"Add these to SS 2 Physics"` resolves existing exam; `"Create a new exam called Organic Chem"` resolves `mode == "new"`, `requested_new_name == "Organic Chem"`.
- `test_sanitize_feedback_text_strips_base64_and_secrets`: strips `data:image/png;base64,...`, `Bearer eyJ...`, `sk-...`, `gsk_...`, `nvapi-...`, and enforces `max_len`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `python3 -m pytest tests/test_copilot_v215.py -v`
Expected: FAIL with `ImportError` for new helpers.

- [ ] **Step 3: Implement helpers and update `finish_response` + system prompt instructions in Python & TypeScript**

- Implement the exact helpers in `cognitara/services/copilot_schemas.py` and `web/lib/copilot-schemas.ts`.
- Keep `ensure_followups` / `ensureFollowups` delegating to `normalize_followups_v2` / `normalizeFollowupsV2` (returning max 2 items, zero unrelated hardcoded filler!).
- Update `finish_response` tool declaration and `build_copilot_system_prompt` / `buildCopilotSystemPrompt` in `copilot_schemas.py`, `copilot-schemas.ts`, and `web/lib/copilot-agent-prompt.ts` to instruct the AI to always emit:
  - `thread_title` (3-6 word summary of the overall conversation),
  - `followup_mode` (`"cards"` for 2 distinct explorations OR `"yes_no"` for 1 closing question with single `[Yes]` action),
  - `closing_question` (only for `"yes_no"`),
  - `followups` (max 2 contextual `{ label, prompt }` items strictly about what the user just asked).

- [ ] **Step 4: Run tests to verify they pass**

Run: `python3 -m pytest tests/test_copilot_v215.py tests/test_copilot_harness_v2.py -v && npx --prefix web tsx web/scripts/eval-copilot-harness.ts`
Expected: PASS (update any legacy test asserting `len(followups) == 3` if pinned to old cap).

- [ ] **Step 5: Commit**

```bash
git add cognitara/services/copilot_schemas.py web/lib/copilot-schemas.ts web/lib/copilot-agent-prompt.ts tests/test_copilot_v215.py web/scripts/eval-copilot-harness.ts
git commit -m "feat(copilot): add Gemini 2-mode followups, smart titles, upload exam resolver, and feedback sanitizer"
```

---

### Task 2: Multi-Turn Action-Aware Memory, Revision Tracking, Smart Titles & Upload Target Resolution (Python + TS)

**Files:**
- Modify: `cognitara/services/copilot_tools.py`, `cognitara/services/copilot_tools_v2.py`
- Modify: `web/lib/copilot-tools.ts`, `web/lib/copilot-tools-v2.ts`
- Modify: `cognitara/services/copilot_history.py`, `web/lib/copilot-history.ts`, `web/lib/portal-schema.ts`
- Modify: `cognitara/services/ai_agent_copilot.py`, `web/lib/ai-agent-copilot.ts`, `web/app/api/v1/ai/copilot-chat/route.ts`
- Modify: `cognitara/routes/copilot.py`, `web/app/api/v1/ai/copilot-agent/route.ts`
- Test: `tests/test_copilot_v215.py`, `web/scripts/eval-copilot-harness.ts`

**Interfaces:**
- Consumes: Task 1 helpers (`normalize_followups_v2`, `is_generic_thread_title`, `normalize_thread_title`, `resolve_target_exam_from_context`, and TS equivalents).
- Produces:
  - `create_exam` and `duplicate_exam` execute responses include `created_exam_id`, `created_exam_name`, `created_section_id`, `created_section_name`.
  - `copilot_threads` / `portal_copilot_threads`: idempotent `title_locked` column (set `true` on manual rename).
  - `copilot_messages` / `portal_copilot_messages`: idempotent `revision` (default `1`, incremented `+1` on Regenerate), `followup_mode` (default `'cards'`), `feedback_reasons_json`, `feedback_comment`.
  - `load_thread_history_for_agent(conn, actor, thread_id, limit=10)` / `loadPortalThreadHistoryForAgent(actor, threadId, limit=10)` returning action-outcome-annotated `{ role, content }` turns.
  - `done` payload includes `followup_mode`, `followups` (`Array<{label, prompt}>`, max 2), `closing_question`, `thread_title`, and `revision`.

- [ ] **Step 1: Write failing tests in `tests/test_copilot_v215.py`**

Test cases:
- `test_create_exam_returns_created_ids_and_upload_targets_it_from_history`: execute `create_exam` for `"CogniTara"` -> verify response has `created_exam_id`, `created_exam_name == "CogniTara"`, `created_section_id` -> run agent with attached CSV + prompt `"Add these questions to the exam i just told you to create"` + thread history -> assert `question_patch["target_exam_id"] == created_exam_id`, `question_patch["exam_name"] == "CogniTara"`, and `"or create a new exam"` is NOT in `reply_markdown`.
- `test_greeting_first_title_auto_upgrades_on_turn_two_unless_locked`: Turn 1 `"hi"` creates thread -> Turn 2 `"Who is Ronaldo?"` with AI `thread_title="Cristiano Ronaldo Overview"` updates thread title to `"Cristiano Ronaldo Overview"`. Manual `rename_thread` sets `title_locked=1`, and Turn 3 AI `thread_title` does NOT overwrite the user's title.
- `test_regenerate_increments_revision_and_resets_feedback`: Turn 1 rated `down` with reason `["wrong_answer"]` -> Regenerate (`replace_message_id`) increments `revision` from `1` to `2` and resets `feedback == ""`, `feedback_reasons == []`, `feedback_comment == ""`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `python3 -m pytest tests/test_copilot_v215.py -k "create_exam or title_auto or regenerate" -v`
Expected: FAIL.

- [ ] **Step 3: Implement memory, revision, title upgrade, and upload target resolver across Python & TypeScript**

- Return `created_exam_id`, `created_exam_name`, `created_section_id`, `created_section_name` from `create_exam` and `duplicate_exam` in both stacks.
- Add idempotent `ALTER TABLE` migrations for `title_locked`, `revision`, `followup_mode`, `feedback_reasons_json`, `feedback_comment` in `copilot_history.py`, `portal-schema.ts`, and `copilot-history.ts`.
- Persist `followup_mode` + structured `followups` + AI `thread_title` auto-upgrade (respecting `title_locked`) + `revision = revision + 1` on `replace_message_id`.
- Add server-side `load_thread_history_for_agent` / `loadPortalThreadHistoryForAgent` (up to 10 turns, appending persisted confirmed action summaries like `[Completed action: Created exam 'CogniTara' (ID 42, Section A)]`) and pass into the agent loop AND upload/generation target exam resolver.
- In `ai_agent_copilot.py` & `ai-agent-copilot.ts` (and `copilot-chat/route.ts`), parse `thread_title` and `followup_mode` from `finish_response` / JSON fallback, normalize with `normalize_followups_v2` / `normalizeFollowupsV2`, and wire `resolve_target_exam_from_context` / `resolveTargetExamFromContext` into both the upload extraction branch and `generate_exam_questions` branch (tailoring `reply_markdown` when a target exam is resolved!).

- [ ] **Step 4: Run tests to verify they pass**

Run: `python3 -m pytest tests/test_copilot_v215.py tests/test_copilot_harness_v2.py tests/test_peak_gemini_copilot.py -v && npx --prefix web tsx web/scripts/eval-copilot-harness.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add cognitara/services/ cognitara/routes/copilot.py web/lib/ web/app/api/v1/ai/copilot-chat/route.ts web/app/api/v1/ai/copilot-agent/route.ts tests/test_copilot_v215.py web/scripts/eval-copilot-harness.ts
git commit -m "feat(copilot): add multi-turn action memory, revision tracking, smart titles, and upload exam targeting"
```

---

### Task 3: Dynamic Time-of-Day & Page-Aware AI Welcome Personalizer (`/welcome` Endpoints)

**Files:**
- Create: `cognitara/services/copilot_welcome.py`
- Create: `web/lib/copilot-welcome.ts`
- Create: `web/app/api/v1/ai/copilot-welcome/route.ts`
- Modify: `cognitara/routes/copilot.py`
- Test: `tests/test_copilot_v215.py`, `web/scripts/eval-copilot-harness.ts`

**Interfaces:**
- Produces (Python `cognitara/services/copilot_welcome.py`):
  - `build_welcome_payload(conn: sqlite3.Connection, actor: ActorContext, *, local_hour: int, page_type: str = "dashboard", exam_id: Optional[int] = None, force_refresh: bool = False) -> Dict[str, Any]` returning `{"ok": True, "greeting_lead": str, "greeting_name": str, "starters": List[{"icon": str, "label": str, "prompt": str}], "source": "ai"|"local", "cached": bool}`
- Produces (HTTP endpoints):
  - `GET /api/copilot/welcome?local_hour=14&page_type=dashboard&exam_id=&refresh=0` (Offline Studio, teacher/admin only)
  - `GET /api/v1/ai/copilot-welcome?local_hour=14&page_type=dashboard&exam_id=&refresh=0` (Online Portal session, teacher/admin only)
  - `POST /api/v1/ai/copilot-welcome` (Offline Studio Cloud-Lease relay authenticated via `x-cognitara-license-lease` + `verifyLicenseLeaseEnvelope`, dedicated `welcome:<actorKey>` rate-limit bucket of 12/hr, never touching chat quota!)

- [ ] **Step 1: Write failing tests in `tests/test_copilot_v215.py`**

Test cases:
- `test_welcome_endpoint_rbac_blocks_student`: Student receives 401/403 on `/api/copilot/welcome`.
- `test_welcome_time_buckets_and_live_school_state_signals`: `local_hour=6` vs `14` vs `20` produces distinct time-aware greetings with actor's name; an exam with 0 questions produces a starter targeting that empty exam; Teacher never receives Admin-only starters like `"pending student approvals"`.
- `test_welcome_page_aware_starters_and_cache_isolation`: `page_type="exam_questions"` produces authoring starters distinct from `page_type="dashboard"`; second identical call returns `cached is True` without re-calling AI; `refresh=1` throttles rapid calls within 90s.
- `test_welcome_sanitizes_ai_output_and_strips_vendor_names_and_dashes`: mocked AI returning vendor string or em-dash is sanitized cleanly and falls back gracefully if AI times out.

- [ ] **Step 2: Run tests to verify they fail**

Run: `python3 -m pytest tests/test_copilot_v215.py -k "welcome" -v`
Expected: FAIL.

- [ ] **Step 3: Implement `copilot_welcome.py`, `copilot-welcome.ts`, and both HTTP routes**

- Build lightweight live-state snapshot (strictly aggregate counts + exam titles + actor subjects/classes + `page_type` + last 3 thread titles; zero student PII).
- Implement 15-minute TTL cache keyed by `(actor_key, state_fingerprint)` plus 90-second `refresh=1` throttle and separate `12/hr` AI rate-limit bucket.
- Allowlist starter icons (`spark`, `shield`, `users`, `edit`, `clock`, `chart`, `bolt`, `check`, `layers`).
- Wire Offline Studio to call local BYOK if configured, else relay sanitized snapshot via Ed25519 lease to `POST https://cognitara.net/api/v1/ai/copilot-welcome`, else fall back seamlessly to deterministic rotating time-of-day + live-state generator.

- [ ] **Step 4: Run tests to verify they pass**

Run: `python3 -m pytest tests/test_copilot_v215.py -v && npx --prefix web tsc --noEmit`
Expected: PASS, 0 TypeScript errors.

- [ ] **Step 5: Commit**

```bash
git add cognitara/services/copilot_welcome.py cognitara/routes/copilot.py web/lib/copilot-welcome.ts web/app/api/v1/ai/copilot-welcome/route.ts tests/test_copilot_v215.py
git commit -m "feat(copilot): add cached page-aware AI welcome personalizer for greetings and dynamic starters"
```

---

### Task 4: HQ-Only Feedback Storage, Offline SQLite Outbox Sync & Developer HQ (`/hq`) Copilot Feedback Tab

**Files:**
- Modify: `cognitara/services/copilot_history.py`, `cognitara/routes/copilot.py`
- Modify: `web/lib/platform.ts`, `web/lib/copilot-history.ts`, `web/app/api/v1/ai/copilot-feedback/route.ts`
- Create: `web/app/api/v1/ai/copilot-feedback/ingest/route.ts`
- Create: `web/app/api/v1/hq/copilot-feedback/route.ts`
- Modify: `web/app/api/v1/hq/overview/route.ts`
- Create: `web/components/hq/HqCopilotFeedbackTab.tsx`
- Modify: `web/app/hq/page.tsx`
- Test: `tests/test_copilot_v215.py`, `web/scripts/eval-copilot-harness.ts`

**Interfaces:**
- Consumes: `ALLOWED_FEEDBACK_REASONS`, `sanitize_feedback_text` / `sanitizeFeedbackText` (Task 1); message `revision` column (Task 2).
- Produces:
  - `POST /api/copilot/feedback` and `POST /api/v1/ai/copilot-feedback` accept `{ message_id, feedback: "up"|"down"|"", reasons?: string[], comment?: string, page_type?: string }`.
  - `copilot_feedback_outbox` SQLite table + `enqueue_feedback_outbox` / `flush_feedback_outbox` (non-blocking daemon thread POSTing to `POST /api/v1/ai/copilot-feedback/ingest` with `x-cognitara-license-lease`).
  - `copilot_feedback_reports` Neon table (keyed by `source_key UNIQUE`, preserving pre-regenerate `:r1` dislikes when `:r2` is later rated).
  - `GET / PATCH / DELETE /api/v1/hq/copilot-feedback` (`requireHqAdmin` ONLY - 403 for non-HQ callers) returning `{ ok, summary: { total, likes, dislikes, helpful_pct, open_dislikes, with_reasons, top_reasons }, reports }`.
  - `/api/v1/hq/overview` exposes `metrics.copilot_dislikes_new`; `/hq` sidebar shows **Copilot feedback** tab under `App control` with live badge.

- [ ] **Step 1: Write failing tests in `tests/test_copilot_v215.py` and `web/scripts/eval-copilot-harness.ts`**

Test cases:
- `test_offline_feedback_saves_reasons_comment_and_enqueues_outbox_without_blocking`: POST `/api/copilot/feedback` with `feedback="down"`, `reasons=["wrong_answer", "forgot_context", "invalid_hack"]`, `comment="Missed my exam"`, plus secret string inside message reply -> returns HTTP 200 immediately even if cloud URL unreachable; SQLite stores filtered reasons `["wrong_answer", "forgot_context"]`, comment, and enqueues sanitized `copilot_feedback_outbox` row with `source_key` ending in `:r1` and zero raw secrets.
- `test_offline_feedback_toggle_off_updates_outbox_and_regenerate_preserves_r1`: toggling `feedback=""` enqueues withdrawal; regenerating message increments to `:r2` so `:r1` dislike and `:r2` like get distinct `source_key`s.
- `test_school_admin_has_no_feedback_report_route`: verifying School Admin `/admin` templates and Flask routes expose zero Copilot feedback dashboard.
- TS eval test: verify `copilot-feedback/ingest` rejects missing/tampered Ed25519 lease and `/api/v1/hq/copilot-feedback` enforces `requireHqAdmin`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `python3 -m pytest tests/test_copilot_v215.py -k "feedback" -v`
Expected: FAIL.

- [ ] **Step 3: Implement SQLite outbox, Neon table, ingestion & HQ APIs, and `HqCopilotFeedbackTab.tsx`**

- Add `copilot_feedback_outbox` table + `enqueue_feedback_outbox` + `flush_feedback_outbox` (daemon thread, 4s timeout, caps 10 items per flush, exponential backoff capped at 5 attempts).
- Add `copilot_feedback_reports` table + indexes in `web/lib/platform.ts` (`ensureV290Schema`).
- Implement `web/app/api/v1/ai/copilot-feedback/ingest/route.ts` with `verifyLicenseLeaseEnvelope`, `60/min` rate limit, strict allowlisted reasons, and upsert/delete on `source_key`.
- Update `web/app/api/v1/ai/copilot-feedback/route.ts` to upsert/delete directly in `copilot_feedback_reports` with sanitized `prompt_text`, `reply_markdown`, `tool_trace_json`, school name, and actor metadata.
- Implement `web/app/api/v1/hq/copilot-feedback/route.ts`, expose `copilot_dislikes_new` in `web/app/api/v1/hq/overview/route.ts`, build `web/components/hq/HqCopilotFeedbackTab.tsx` (following `HqErrorReportsTab.tsx` monochrome light/dark styling with KPI strip, clickable top-reason chips, filters, detail panel, status triage, HQ note, delete), and register the tab + live badge in `web/app/hq/page.tsx`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `python3 -m pytest tests/test_copilot_v215.py -v && npx --prefix web tsc --noEmit && npx --prefix web tsx web/scripts/eval-copilot-harness.ts`
Expected: PASS, 0 TypeScript errors.

- [ ] **Step 5: Commit**

```bash
git add cognitara/services/copilot_history.py cognitara/routes/copilot.py web/lib/platform.ts web/lib/copilot-history.ts web/app/api/v1/ai/copilot-feedback/ web/app/api/v1/hq/copilot-feedback/ web/app/api/v1/hq/overview/route.ts web/components/hq/HqCopilotFeedbackTab.tsx web/app/hq/page.tsx tests/test_copilot_v215.py web/scripts/eval-copilot-harness.ts
git commit -m "feat(hq): add HQ-only Copilot feedback reports, offline Ed25519 outbox sync, and /hq triage tab"
```

---

### Task 5: Mirrored Monochrome CSS for Gemini 2-Mode Follow-Ups, Obvious Filled 👍/👎 Pills & Optional Dislike Card (`?v=2.15.0`)

**Files:**
- Modify: `static/css/cognitara-teacher-studio.css`
- Mirror: `web/public/static/css/cognitara-teacher-studio.css`
- Modify: `templates/_ct_shell.html`, `templates/exam_questions.html`, `templates/import_exam.html`, `web/app/p-host/layout.tsx`
- Modify: any test pinning `?v=2.14.0`

**Interfaces:**
- Produces CSS classes (Light & Dark + 390px mobile + `prefers-reduced-motion`):
  - `.ct-cop-fup-head`, `.ct-cop-fup-cards` (2-col grid `repeat(2, minmax(0, 1fr))`), `.ct-cop-fup-card` (16px radius, flex-col `justify-content: space-between`, curved arrow bottom-left)
  - `.ct-cop-fup-yesno`, `.ct-cop-fup-pill` (single right-aligned rounded pill with curved arrow)
  - `.ct-cop-tbtn--fb[data-active="true"]` (solid inverted pill `background: var(--cop-cta); color: var(--cop-cta-ink); width: auto; padding: 0 11px 0 9px; gap: 5px; font-weight: 600;` + `@keyframes ctCopThumbPop`)
  - `.ct-cop-fbcard`, `.ct-cop-fbcard__head`, `.ct-cop-fbcard__chips`, `.ct-cop-fbchip[data-selected="true"]`, `.ct-cop-fbcard__input`, `.ct-cop-fbcard__foot`, `.ct-cop-fbstatus`
  - Single-line vertical-center polish on `.ct-cop-composer__input` so `"Ask Copilot"` sits crisply centered on mobile.

- [ ] **Step 1: Add CSS rules to `static/css/cognitara-teacher-studio.css`, mirror byte-identically to `web/public/static/css/cognitara-teacher-studio.css`, and bump `?v=2.14.0` -> `?v=2.15.0`**

- [ ] **Step 2: Verify CSS mirror parity and pinned template tests**

Run: `cmp static/css/cognitara-teacher-studio.css web/public/static/css/cognitara-teacher-studio.css && python3 -m pytest tests/test_copilot_harness_v2.py tests/test_peak_gemini_copilot.py -v`
Expected: `cmp` exits 0, all tests PASS.

- [ ] **Step 3: Commit**

```bash
git add static/css/cognitara-teacher-studio.css web/public/static/css/cognitara-teacher-studio.css templates/_ct_shell.html templates/exam_questions.html templates/import_exam.html web/app/p-host/layout.tsx tests/
git commit -m "style(copilot): add Gemini 2-mode follow-up cards, obvious filled feedback pills, and optional dislike card CSS"
```

---

### Task 6: Offline Studio Copilot JS Upgrade (`static/js/cognitara-ai-copilot.js`)

**Files:**
- Modify: `static/js/cognitara-ai-copilot.js`
- Test: `tests/test_copilot_v215.py`

**Interfaces:**
- Consumes: Task 2 `done` payload (`followup_mode`, `followups`, `closing_question`, `thread_title`, `created_exam_*`), Task 3 `GET /api/copilot/welcome`, Task 4 `POST /api/copilot/feedback` (`reasons`, `comment`), Task 5 CSS classes.

- [ ] **Step 1: Implement all 6 UX/memory upgrades + obvious feedback UI in `static/js/cognitara-ai-copilot.js`**

Exact changes:
1. Remove `.ct-cop-greet__sub` from empty-state HTML.
2. Change composer placeholder to `"Ask Copilot"`.
3. Add solid filled SVGs (`thumbUpFill`, `thumbDownFill`) + additional dynamic starter icons (`clock`, `bolt`, `check`, `layers`).
4. Add zero-lag local time-of-day rotating greeting pool + background cached `fetchWelcomePersonalization(forceRefresh)` calling `/api/copilot/welcome?local_hour=...&page_type=...&exam_id=...` (updating idle empty state smoothly, rotating on New Chat).
5. Render Gemini 2-mode follow-ups **ABOVE** `.ct-cop-toolbar` (Mode A: `"To explore this further:"` + 2 side-by-side `.ct-cop-fup-card` buttons; Mode B: `.ct-cop-closing-q` + single right-aligned `.ct-cop-fup-pill` sending `item.prompt`; normalize legacy `string[]` cleanly and cap at 2).
6. Expand client `history` window to last 10 turns including completed action/patch summaries; refresh `loadProfileAndThreads("", true)` right after exam-mutating confirmed actions; inject `patch.target_exam_id` / `patch.exam_name` into dropdown options if missing so pre-selected created exams never fall back to `__new__`.
7. Live-update `state.threads` item title whenever `done` returns a refreshed `thread_title`.
8. Upgrade 👍/👎 buttons to `.ct-cop-tbtn--fb` with filled thumb icon + inline `"Helpful"` / `"Disliked"` label + `aria-pressed`, and expand optional inline `.ct-cop-fbcard` on 👎 with 6 multi-select reason chips + optional textarea + `Skip` / `Send feedback` / `Edit reason`.

- [ ] **Step 2: Syntax-check JS and run Python test suite**

Run: `node --check static/js/cognitara-ai-copilot.js && python3 -m pytest tests/test_copilot_v215.py tests/test_copilot_harness_v2.py -v`
Expected: `node --check` exits 0, all tests PASS.

- [ ] **Step 3: Commit**

```bash
git add static/js/cognitara-ai-copilot.js tests/test_copilot_v215.py
git commit -m "feat(offline-copilot): implement Gemini followups, dynamic AI welcome, memory refresh, and obvious feedback UI"
```

---

### Task 7: Online Cloud Portal React Copilot Upgrade (`web/components/portal/GlobalCopilotDrawer.tsx`)

**Files:**
- Modify: `web/components/portal/GlobalCopilotDrawer.tsx`

**Interfaces:**
- Consumes: Task 2 `done` payload, Task 3 `GET /api/v1/ai/copilot-welcome`, Task 4 `POST /api/v1/ai/copilot-feedback`, Task 5 CSS classes.
- 1-to-1 React parity with Task 6.

- [ ] **Step 1: Implement all 6 UX/memory upgrades + obvious feedback UI in `web/components/portal/GlobalCopilotDrawer.tsx`**

Exact 1-to-1 parity with Task 6:
1. Remove `.ct-cop-greet__sub` from empty state; set composer placeholder to `"Ask Copilot"`.
2. Add filled `thumbUpFill` / `thumbDownFill` + dynamic starter icons (`clock`, `bolt`, `check`, `layers`).
3. Add instant local time-of-day greeting + cached `/api/v1/ai/copilot-welcome?local_hour=...&page_type=...&exam_id=...` background refresh + New Chat rotation.
4. Render Gemini 2-mode follow-ups **ABOVE** `.ct-cop-toolbar` (max 2 cards under `"To explore this further:"` OR 1 closing question + single right-aligned `[ ↪ Yes ]` pill; supports legacy `string[]`).
5. Send last 10 turns with completed action/patch summaries; refresh `loadProfileAndThreads("", true)` after exam-mutating actions; honor `patch.target_exam_id` by injecting into target exam options if not yet present in `profile.accessible_exams`.
6. Live-update Chat History title from `done.thread_title`.
7. Upgrade 👍/👎 buttons with solid filled active pill (`Helpful` / `Disliked`), `aria-pressed`, and optional inline *"What went wrong?"* reason chips + comment card (`Skip`, `Send feedback`, `Edit reason`).

- [ ] **Step 2: Typecheck and production-build `web/`**

Run: `npx --prefix web tsc --noEmit && npm --prefix web run build`
Expected: 0 TypeScript errors, clean Next.js build.

- [ ] **Step 3: Commit**

```bash
git add web/components/portal/GlobalCopilotDrawer.tsx
git commit -m "feat(online-copilot): implement 1-to-1 Gemini followups, dynamic AI welcome, memory refresh, and obvious feedback UI"
```

---

### Task 8: Live AI Eval, Playwright Visual QA (Offline + Online + `/hq`), Security Audit & `v2.15.0` Release Ship

**Files:**
- Modify (13 version bump files): `cognitara/security/license_guard.py`, `desktop/installer/generate_installer_assets.py`, `desktop/package-lock.json`, `desktop/package.json`, `desktop/setup/src-tauri/Cargo.lock`, `desktop/setup/src-tauri/Cargo.toml`, `desktop/setup/ui/index.html`, `desktop/src/renderer/index.html`, `desktop/src/renderer/studio-desktop.js`, `tests/test_v2103_updater_and_window_controls.py`, `web/app/api/v1/updates/policy/route.ts`, `web/lib/releases.ts`, `web/lib/site-content.ts`
- Create artifacts: `$A/ai_copilot_v7_showcase.md`, `$A/CogniTara Studio 2.15.0 Windows Release.url.json`

- [ ] **Step 1: Run full deterministic test suite & parity checks**

Run: `python3 -m pytest -q tests --ignore=tests/test_concurrent_load_50.py --ignore=tests/test_pilot_concurrency_benchmark.py --ignore=tests/test_browser_phase4_3.py && python3 scripts/validate_architecture.py && npx --prefix web tsx web/scripts/eval-copilot-harness.ts && cmp static/css/cognitara-teacher-studio.css web/public/static/css/cognitara-teacher-studio.css`
Expected: 100% PASS.

- [ ] **Step 2: Run Live AI Model Eval against real configured Neon provider pool**

Verify:
1. `"who is ronaldo"` -> descriptive `thread_title` (not `"who is ronaldo"`), max 2 topic-relevant follow-ups (zero `"daily briefing"`), zero vendor leaks, zero long dashes.
2. Turn 1 `"hi"` -> Turn 2 `"Create an exam called CogniTara"` -> Turn 3 upload image `"Add these questions to the exam I just told you to create"` -> auto-targets `"CogniTara"`, does NOT ask to create a new exam, upgrades `"hi"` title to descriptive title.
3. Dynamic `/welcome` AI call returns valid personalized time-aware greeting + 3-4 contextual starters & allowlisted icons.

- [ ] **Step 3: Run Playwright Visual & E2E QA across Offline Studio, Online Cloud Portal, and `/hq` (Light, Dark, 390px Mobile)**

Inspect every captured screenshot visually with `view_file` (zero console/page errors, zero mobile overflow, clean empty state without class/subject subtitle, single-line `"Ask Copilot"` placeholder, Gemini 2-mode follow-ups ABOVE toolbar, obvious filled 👍/👎 pills + optional dislike card, smart chat titles, `/hq` **Copilot feedback** tab with badge/KPIs/drawer, 0-DOM Student exclusion, 0 School Admin feedback UI) and publish `$A/ai_copilot_v7_showcase.md`.

- [ ] **Step 4: Whole-branch security, vendor-leak & zero-dash audit**

Verify 0 banned long dashes across all changed files, 0 third-party vendor leaks, `Permissions-Policy: microphone=()` intact, KaTeX `trust: false` intact, Ed25519 lease verification on `/ingest` & `/welcome`, and `requireHqAdmin` on `/api/v1/hq/copilot-feedback`.

- [ ] **Step 5: Bump all 13 release files to `v2.15.0`, build Desktop & Web, push tag `v2.15.0`, watch Windows CI, update Neon `platform_settings` & GitHub Release notes, and verify live production**

- Restore `exam.db` (`git checkout -- exam.db`), verify spotless `git status`, commit & tag `v2.15.0`, push `origin main v2.15.0`.
- Monitor GitHub Actions Windows Installer CI until green, clean up GitHub Release notes, update Neon `platform_settings` (`latest_desktop_version = '2.15.0'`), verify live `https://cognitara.net/api/v1/updates/policy` and `https://portal.cognitara.net/static/css/cognitara-teacher-studio.css?v=2.15.0`, and bookmark `$A/CogniTara Studio 2.15.0 Windows Release.url.json`.
