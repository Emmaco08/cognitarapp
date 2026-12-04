# CogniTara Copilot v2.17.0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship CogniTara Copilot `v2.17.0` (Approach 1) across Offline Studio (Python/Flask/SQLite/Vanilla JS) and Online Cloud Portal (Next.js 15/TypeScript/Neon Postgres/React TSX), fixing all 4 live mobile bugs, overhauling the Add-Question review card UI, upgrading conversational follow-ups, and delivering the complete Teacher & Admin Superpowers suite with exhaustive unit, live AI, and Playwright UI verification.

**Architecture:** Maintain strict 1-to-1 behavioral parity between the Python Offline Copilot stack (`cognitara/services/`) and TypeScript Online Copilot stack (`web/lib/`), sharing a byte-identical monochrome CSS stylesheet (`static/css/cognitara-teacher-studio.css` mirrored to `web/public/static/css/cognitara-teacher-studio.css` at `?v=2.17.0`). New EdTech analytics, deterministic SVG/PNG STEM diagrams, autonomous Plan Cards, and two-way Memory/Playbook sync build cleanly on existing SQLite and Neon tables without modifying student exam-room templates or breaking `ENGINE_RUNTIME_ABI = "py311-v2"`.

**Tech Stack:** Python 3.11+ / Flask / SQLite3 / Pillow (`PIL`), TypeScript / Next.js 15 / Neon Postgres (`@neondatabase/serverless`), Vanilla JS + React 19 TSX + KaTeX (`trust: false`), Pytest, `tsx`, Playwright.

**Spec:** [2026-12-04-copilot-v217-teacher-admin-perfection-design.md](file:///home/antigravity/Emmaco08/cognitarapp/docs/superpowers/specs/2026-12-04-copilot-v217-teacher-admin-perfection-design.md)

## Global Constraints

- Preserve `ENGINE_RUNTIME_ABI = "py311-v2"` so `v2.17.0` ships as a small Windows Studio delta patch.
- Maintain Python 3.11 AST compatibility across all `cognitara/` modules (no PEP 701 backslashes inside f-string `{...}` expressions).
- Zero literal banned long dashes (`U+2014`, `U+2013`, and HTML em/en dash entities) anywhere in code, prompts, tests, UI strings, or release notes.
- Zero third-party AI vendor names or model identifiers anywhere in user-facing UI, prompts exposed to users, error strings, or release notes.
- Strict 0-DOM exclusion and HTTP 403/401 enforcement for Students on every Copilot UI surface and API endpoint.
- Maintain byte-identical CSS mirror between `static/css/cognitara-teacher-studio.css` and `web/public/static/css/cognitara-teacher-studio.css` (`?v=2.17.0`).
- Preserve `Permissions-Policy: microphone=()`, KaTeX `trust: false`, HMAC-SHA256 expiring Undo tokens, Same-Origin checks, and cryptographic per-request nonce-fenced `<untrusted_data>` wrapping.
- Never write raw `.svg` files to Offline `static/images/` or Online `portal_questions.image_data`; persist rasterized PNG only (`questions.image` on SQLite, `portal_questions.image_data` on Neon).
- Keep student exam-delivery templates untouched (`group_type` normalizes `"passage"`/`"case_study"` -> `"comprehension"` and `"instruction"` -> `"normal"`).

## Review Focus

1. **Short exam name vs longer inferred subject (`Testing` vs `CHEMISTRY`) and unspecified fallback non-poisoning:** Explicit user-typed exam names in `cleanMsg` must beat inferred `spec.subject`, `spec.topic`, and wrong LLM-guessed `spec.exam_id`, and unspecified fallbacks must never overwrite `working_state.active_exam_id` (pinned in Task 1).
2. **Mid-plan execution failure and unauthorized step injection in `stage_plan` / `execute_plan`:** Teachers must be blocked pre-staging if any step requires Admin role, and if step `k` fails during execution after step `1..k-1` succeeded, prior reversible steps must roll back cleanly leaving zero orphan exams (pinned in Task 3).
3. **Malicious diagram labels and raw SVG persistence attempts in STEM diagrams:** XML-escape all labels (`<script>`, `onload=`, quotes), strip forbidden SVG elements, and reject non-PNG writes on persistence endpoints while enforcing the 350 KB PNG cap (pinned in Task 5).
4. **Two-way Memory Sync tombstone preservation and Playbook vs Personal precedence:** A memory deleted on Online Portal (`deleted_at` set) must not be resurrected by an older Desktop snapshot push, and a teacher's personal memory must override a conflicting Admin School Style Playbook rule (pinned in Task 6).
5. **Mobile `390x844` Add-Question card interactivity (1-tap answer switch + inline Edit + sticky footer):** Tapping an option `A`-`D` must update `op.question.answer` without toggling the card's selection checkbox; inline edits to stem/options must persist into the saved payload on **Add**; the sticky footer must stay reachable without clipping cards (pinned in Tasks 7 & 8).

---

## File Structure Overview

- **New Modules:**
  - `cognitara/services/copilot_diagrams.py` & `web/lib/copilot-diagrams.ts` (deterministic 6-type STEM SVG renderer + Python Pillow PNG renderer + strict SVG/PNG validator)
  - `cognitara/services/copilot_forensics.py` & `web/lib/copilot-forensics.ts` (non-invasive collusion/timing/risk forensics + class remediation engine + syllabus coverage matrix)
  - `web/app/api/v1/ai/copilot-playbooks/route.ts` & `web/app/api/v1/ai/copilot-saved-prompts/route.ts` (Online REST endpoints for School Playbooks and Saved Prompts)
- **Modified Core Modules:**
  - `cognitara/services/copilot_schemas.py` & `web/lib/copilot-schemas.ts` (target-exam scoring ladder, smarter conversational follow-ups + deduplication, new tool/action schemas including `stage_plan`, `create_question_group`, `search_question_bank`, `move_questions_between_sections`, `delete_exam_questions`, `analyze_syllabus_coverage`, `get_grading_scales`, `update_grading_scale`, `generate_stem_diagram`, `attach_question_diagram`, `get_exam_integrity_forensics`, `generate_parallel_exam_forms`, `get_class_remediation_plan`)
  - `cognitara/services/ai_agent_copilot.py`, `web/lib/copilot-agent-prompt.ts`, `web/lib/ai-agent-copilot.ts` (instant Quick-Form short-circuit, clean target-exam binding, parallel-form & passage generation, `stage_plan` wiring, playbook prompt injection, sanitizer hardening)
  - `cognitara/services/copilot_tools_v2.py` & `web/lib/copilot-tools-v2.ts` (new read/write handlers, `execute_plan` + composite Undo, question group / bank / move / delete / grading scale / diagram attach handlers)
  - `cognitara/services/copilot_edtech.py` & `web/lib/copilot-edtech.ts` (visual blocks for forensics, remediation, syllabus coverage, and `diagram_preview`; printable reteach sheet)
  - `cognitara/services/copilot_uploads.py` & `web/lib/copilot-uploads.ts` (`MAX_ATTACHMENTS = 5`, cross-photo stem deduplication)
  - `cognitara/services/copilot_memory.py`, `web/lib/copilot-memory.ts`, `web/lib/portal-schema.ts`, `cognitara/services/copilot_history.py`, `web/lib/portal-sync.ts`, `cognitara/routes/internal_desktop.py`, `desktop/src/main/cloud-auth.ts` (`deleted_at` tombstones, School Playbooks, Saved Prompts, `plan_card_json` persistence, two-way LWW sync)
  - `cognitara/routes/copilot.py`, `web/app/api/v1/ai/copilot-execute/route.ts`, `web/app/api/v1/ai/copilot-agent/route.ts` (new Flask routes + `execute_plan` + working-state updates)
  - `static/css/cognitara-teacher-studio.css` & `web/public/static/css/cognitara-teacher-studio.css` (mirrored `?v=2.17.0` styles)
  - `static/js/cognitara-ai-copilot.js` & `web/components/portal/GlobalCopilotDrawer.tsx` (redesigned Add-Question card, Plan Card UI, SVG diagram preview + PNG canvas rasterizer, 2-tab Memory/Playbook drawer, Saved Prompts, Copy Plain Text, 5-file drag-and-drop, new slash commands, `Ctrl/Cmd+K`)

---

### Task 1: Target Exam Resolution Fix, Instant Quick-Form Short-Circuit & Smarter Conversational Follow-Ups (Python + TS)

**Files:**
- Modify: `cognitara/services/copilot_schemas.py`
- Modify: `cognitara/services/ai_agent_copilot.py`
- Modify: `web/lib/copilot-schemas.ts`
- Modify: `web/lib/copilot-agent-prompt.ts`
- Modify: `web/lib/ai-agent-copilot.ts`
- Create: `tests/test_copilot_v217_core_fixes.py`
- Create: `web/scripts/eval-copilot-v217.ts`

**Interfaces:**
- Produces:
  - Python: `resolve_target_exam_from_context(prompt, history, accessible_exams, page_context, explicit_exam_name="", explicit_exam_id=None, working_state=None) -> dict` with `mode` in `"existing"|"new"|"unspecified"` and `explicit_match: bool`
  - Python: `normalize_followups_v2(..., working_state=None, actor_profile=None, recent_prompts=None, reply_markdown="") -> dict`
  - TS: `resolveTargetExamFromContext({ prompt, history, accessibleExams, pageContext, explicitExamName, explicitExamId, workingState }) -> TargetExamResolution`
  - TS: `normalizeFollowupsV2({ ..., workingState, actorProfile, recentPrompts, replyMarkdown }) -> { followup_mode, closing_question, followups }`

- [ ] **Step 1: Write failing Python & TS tests covering all 4 core screenshot bugs + Review Focus #1**

```python
# tests/test_copilot_v217_core_fixes.py
def test_explicit_short_exam_name_testing_beats_longer_subject_chemistry():
    exams = [
        {"id": 10, "name": "CHEMISTRY", "class_name": "Grade 11", "sections": [{"id": 101, "name": "Redox and Electrolysis"}]},
        {"id": 20, "name": "Testing", "class_name": "Grade 11", "sections": [{"id": 201, "name": "Section A"}]},
    ]
    res = resolve_target_exam_from_context(
        prompt="Generate 10 multiple-choice questions for Testing",
        accessible_exams=exams,
        explicit_exam_name="Testing",
        explicit_exam_id=10,  # wrong LLM-guessed ID must be overridden by explicit user prompt
    )
    assert res["mode"] == "existing"
    assert res["exam_id"] == 20
    assert res["exam_name"] == "Testing"
    assert res["section_name"] == "Section A"

def test_unspecified_fallback_never_poisons_working_state():
    # Calling generate_exam_questions with no exam name in prompt/history/page/ws returns unspecified
    # and does NOT overwrite active_exam_id in working_state
    ...

def test_quick_form_short_circuits_with_zero_leaked_instruction_or_ascii_form():
    # Staging create_exam with missing name/class short-circuits immediately in 1 round,
    # emits input_card, has followup_mode == "none", and reply_markdown does NOT contain
    # "Write one brief sentence" or "Exam Name: ___" or "- [ ]"
    ...

def test_conversational_who_are_you_returns_grounded_followups_and_deduplicates_recent_turns():
    out = normalize_followups_v2(
        role="teacher",
        followup_mode="",
        raw_followups=[],
        context_hint="general",
        actor_profile={"subjects": ["Chemistry"], "accessible_exams": [{"id": 20, "name": "Testing"}]},
        working_state={"active_exam_id": 20, "active_exam_name": "Testing"},
        recent_prompts=["Who are you"],
    )
    assert out["followup_mode"] == "cards"
    assert len(out["followups"]) == 2
    assert any("Testing" in f["prompt"] or "Create" in f["label"] for f in out["followups"])
```

Mirror the exact same assertions in `web/scripts/eval-copilot-v217.ts`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_copilot_v217_core_fixes.py -v && npx --prefix web tsx web/scripts/eval-copilot-v217.ts`
Expected: FAIL on `Testing` vs `CHEMISTRY` mismatch, Quick-Form leak/round count, and empty conversational follow-ups.

- [ ] **Step 3: Implement strict target-exam scoring ladder, Quick-Form short-circuit, sanitizer cleanup, and conversational follow-ups in Python & TypeScript**

  - In `copilot_schemas.py` & `copilot-schemas.ts`: implement word-boundary + preposition-bonus (`for|to|into|in|on|exam`) exam-name scoring on `cleanMsg` FIRST (never mixing `spec.subject`, `spec.topic`, or `spec.class_name` into exam-name resolution). In `handle_generate_questions` / `handleGenerateQuestions`, pass `cleanMsg` (not `${spec.subject}`) and only call `record_ws` / `recordWs` when `targetMeta.mode == "existing"` and `targetMeta.exam_id` was explicitly or contextually matched (never for `mode == "unspecified"`).
  - In `ai_agent_copilot.py` & `ai-agent-copilot.ts`: remove `"Write one brief sentence inviting the user to fill the form below and finish now."`; when `try_stage_action` / `tryStageAction` produces `input_card`, immediately yield/return `done` with a crisp deterministic 1-sentence prompt tailored to `action_type` (`create_exam`, `rename_exam_section`, `add_exam_section`, `duplicate_exam`, `create_student`, `create_teacher`, `create_ce_exam`), `followup_mode: "none"`, `followups: []`. Add defense-in-depth regex stripping for leaked instruction echoes and ASCII forms in `sanitize_copilot_markdown` / `sanitizeCopilotMarkdown`.
  - Upgrade `finish_response` prompt guidance and `normalize_followups_v2` / `normalizeFollowupsV2`: keep conversational follow-ups alive on general turns, anchor fallback continuations to `working_state.active_exam_name` / `actor_profile`, deduplicate against `recent_prompts` (last 3 turns), and respect Permanent Memory explanation bans.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/test_copilot_v217_core_fixes.py tests/test_copilot_v216_core.py tests/test_copilot_v216_review_fixes.py -v && npx --prefix web tsx web/scripts/eval-copilot-v217.ts`
Expected: PASS across all Python and TS tests.

- [ ] **Step 5: Commit**

```bash
git add cognitara/services/copilot_schemas.py cognitara/services/ai_agent_copilot.py web/lib/copilot-schemas.ts web/lib/copilot-agent-prompt.ts web/lib/ai-agent-copilot.ts tests/test_copilot_v217_core_fixes.py web/scripts/eval-copilot-v217.ts
git commit -m "fix(copilot): resolve Testing vs subject target hijack, instant Quick-Form short-circuit & conversational follow-ups"
```

---

### Task 2: Exam Integrity Forensics (`/forensics`), Parallel Anti-Cheat Forms (`/forms`), Class Remediation (`/remediate`) & Parent/Principal Briefs (Python + TS)

**Files:**
- Create: `cognitara/services/copilot_forensics.py`
- Create: `web/lib/copilot-forensics.ts`
- Modify: `cognitara/services/copilot_schemas.py`
- Modify: `cognitara/services/copilot_edtech.py`
- Modify: `cognitara/services/copilot_tools_v2.py`
- Modify: `cognitara/services/ai_agent_copilot.py`
- Modify: `web/lib/copilot-schemas.ts`
- Modify: `web/lib/copilot-edtech.ts`
- Modify: `web/lib/copilot-tools-v2.ts`
- Modify: `web/lib/ai-agent-copilot.ts`
- Create: `tests/test_copilot_v217_forensics_remediation.py`
- Modify: `web/scripts/eval-copilot-v217.ts`

**Interfaces:**
- Produces:
  - Python: `tool_get_exam_integrity_forensics(actor, args, db_path) -> dict`, `tool_get_class_remediation_plan(actor, args, db_path) -> dict`, `handle_generate_parallel_forms(spec, ...) -> dict`
  - TS: `runPortalIntegrityForensics(actor, args) -> Promise<Record<string, unknown>>`, `runPortalClassRemediation(actor, args) -> Promise<Record<string, unknown>>`, `handleGenerateParallelForms(...)`
  - Visual blocks: `kpi_strip` + `bar_chart` for both forensics & remediation, plus `printable_card` (`kind: "reteach_sheet"`) for remediation.

- [ ] **Step 1: Write failing tests for `/forensics`, `/forms`, and `/remediate` in Python & TS**

  - `test_forensics_detects_wrong_answer_collusion_pair_and_rapid_guessing`: seeds 6 submitted attempts where Students A & B share 4 identical wrong answers (`>= 60%` overlap), Student C answers 80% of items in 1-2s with 20% score (rapid guessing), Student D answers in 2s with 95% score + 4 warnings (speed/pre-knowledge anomaly). Asserts `collusion_pairs` catches `(A, B)`, `flagged_students` ranks risk scores `0..100`, `visual_blocks` emits `kpi_strip` + `bar_chart`.
  - `test_forensics_cohort_under_three_skips_collusion_cleanly` and `test_forensics_blocks_cross_teacher_access` (403).
  - `test_parallel_exam_forms_returns_new_exam_question_patch_without_explanations_by_default`: asserts `source_mode == "parallel_form"`, `default_target == "__new__"`, `requested_new_name == "<Exam> - Form B"`, `explanation == ""` by default.
  - `test_remediation_segments_mastery_tiers_and_builds_printable_reteach_sheet`: asserts `needs_reteach` (`< 50%`), `borderline` (`50-69%`), `extension` (`>= 70%`), top missed items with dominant wrong option, and `printable_card.kind == "reteach_sheet"`.
  - `test_principal_digest_tool_rejects_teacher_role`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_copilot_v217_forensics_remediation.py -v && npx --prefix web tsx web/scripts/eval-copilot-v217.ts`
Expected: FAIL with missing module/function errors.

- [ ] **Step 3: Implement `copilot_forensics.py` / `copilot-forensics.ts` and wire schemas, dispatcher, visual blocks & prompt rules**

  - Implement collusion pairwise scan (capped at 250 submitted attempts, top 10 pairs), timing anomalies (SQLite per-question `exam_question_responses.time_spent`; Neon attempt elapsed seconds `completed_at - started_at` vs `duration * 60`), prior-exam score spike (`>= +30` points over `>= 2` prior exams), and `0-100` composite risk scoring.
  - Implement `generate_parallel_exam_forms` tool calling the question generator with an isomorphic sibling system prompt preserving topic/section/difficulty/Bloom while changing numbers, contexts, and correct-option distribution, respecting Permanent Memory explanation defaults.
  - Implement `get_class_remediation_plan` producing mastery tier buckets, misconception analysis (dominant wrong option per missed item), `visual_blocks`, and `printable_card` (`kind: "reteach_sheet"`).
  - Add `/brief-parent` (plain-text copyable parent brief prompt guidance) and Admin-only `/principal` executive digest guidance.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/test_copilot_v217_forensics_remediation.py -v && npx --prefix web tsx web/scripts/eval-copilot-v217.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add cognitara/services/copilot_forensics.py web/lib/copilot-forensics.ts cognitara/services/copilot_schemas.py cognitara/services/copilot_edtech.py cognitara/services/copilot_tools_v2.py cognitara/services/ai_agent_copilot.py web/lib/copilot-schemas.ts web/lib/copilot-edtech.ts web/lib/copilot-tools-v2.ts web/lib/ai-agent-copilot.ts tests/test_copilot_v217_forensics_remediation.py web/scripts/eval-copilot-v217.ts
git commit -m "feat(copilot): add Integrity Forensics (/forensics), Parallel Anti-Cheat Forms (/forms) & Class Remediation (/remediate)"
```

---

### Task 3: Multi-Step Autonomous Plan Cards (`stage_plan` / `execute_plan` + Composite Undo) (Python + TS)

**Files:**
- Modify: `cognitara/services/copilot_schemas.py`
- Modify: `cognitara/services/copilot_tools_v2.py`
- Modify: `cognitara/services/ai_agent_copilot.py`
- Modify: `cognitara/services/copilot_history.py`
- Modify: `cognitara/routes/copilot.py`
- Modify: `web/lib/copilot-schemas.ts`
- Modify: `web/lib/copilot-tools-v2.ts`
- Modify: `web/lib/ai-agent-copilot.ts`
- Modify: `web/lib/portal-schema.ts`
- Modify: `web/lib/copilot-history.ts`
- Modify: `web/app/api/v1/ai/copilot-execute/route.ts`
- Modify: `web/app/api/v1/ai/copilot-agent/route.ts`
- Create: `tests/test_copilot_v217_plans.py`
- Modify: `web/scripts/eval-copilot-v217.ts`

**Interfaces:**
- Consumes: existing `validate_staged_action_params` / `validatePortalV2StagedAction`, `execute_v2_action` / `executePortalV2Action`, and `copilot_undo_snapshots` / `portal_copilot_undo_snapshots`.
- Produces:
  - Agent tool `stage_plan({ title, summary?, steps: Array<{ action_type, title, params }> })` returning `plan_card` (`{ plan_id, title, summary, steps, reversible }`)
  - `/execute` action `execute_plan` + `undo_plan` with composite HMAC-signed Undo snapshot and `$prev_exam` step linking
  - Thread message persistence column `plan_card_json` (`TEXT NOT NULL DEFAULT ''` in SQLite, `JSONB` in Neon).

- [ ] **Step 1: Write failing tests covering multi-step execution, `$prev_exam` resolution, composite Undo, and Review Focus #2 (RBAC rejection + mid-plan failure rollback)**

  - `test_stage_plan_validates_all_steps_and_blocks_teacher_admin_step`: Teacher staging a plan containing `update_school_settings` or `update_grading_scale` fails pre-staging with 403/denied.
  - `test_stage_plan_missing_create_exam_name_falls_back_to_input_card`: Missing `name` on step 1 emits `create_exam` `input_card` instead of a broken plan.
  - `test_execute_plan_resolves_prev_exam_and_composite_undo_reverses_all_steps`: Runs 3 steps (`create_exam` -> `add_exam_section` with `$prev_exam` -> `update_exam_settings` with `$prev_exam`), verifies exam + 2 sections + settings exist, then executes composite Undo and verifies clean full reversal.
  - `test_execute_plan_mid_step_failure_rolls_back_prior_steps`: Step 1 creates an exam, Step 2 intentionally fails validation/constraint -> asserts Step 1's exam is rolled back automatically leaving zero orphan exams.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_copilot_v217_plans.py -v && npx --prefix web tsx web/scripts/eval-copilot-v217.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `stage_plan`, `execute_plan`, rollback-on-failure, composite HMAC Undo, and `plan_card_json` persistence in Python & TypeScript**

  - Enforce `2 <= len(steps) <= 5` and strict allowlist of step `action_type`s.
  - Suppress follow-ups while `plan_card` is pending (`has_pending_cards = True`), and attach exam-scoped `post_followups` upon successful `execute_plan`.
  - Update `working_state_json` with the final created/modified exam & sections.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/test_copilot_v217_plans.py -v && npx --prefix web tsx web/scripts/eval-copilot-v217.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add cognitara/services/copilot_schemas.py cognitara/services/copilot_tools_v2.py cognitara/services/ai_agent_copilot.py cognitara/services/copilot_history.py cognitara/routes/copilot.py web/lib/copilot-schemas.ts web/lib/copilot-tools-v2.ts web/lib/ai-agent-copilot.ts web/lib/portal-schema.ts web/lib/copilot-history.ts web/app/api/v1/ai/copilot-execute/route.ts web/app/api/v1/ai/copilot-agent/route.ts tests/test_copilot_v217_plans.py web/scripts/eval-copilot-v217.ts
git commit -m "feat(copilot): add Multi-Step Autonomous Plan Cards with \$prev_exam linking, rollback-on-error & composite Undo"
```

---

### Task 4: Comprehension Passages, Cross-Exam Question Bank, Move/Delete Questions, Syllabus Coverage & Admin Grading Scales (Python + TS)

**Files:**
- Modify: `cognitara/services/copilot_schemas.py`
- Modify: `cognitara/services/copilot_tools_v2.py`
- Modify: `cognitara/services/copilot_tools.py`
- Modify: `cognitara/services/copilot_forensics.py`
- Modify: `cognitara/services/copilot_edtech.py`
- Modify: `cognitara/services/ai_agent_copilot.py`
- Modify: `web/lib/copilot-schemas.ts`
- Modify: `web/lib/copilot-tools-v2.ts`
- Modify: `web/lib/copilot-tools.ts`
- Modify: `web/lib/copilot-forensics.ts`
- Modify: `web/lib/copilot-edtech.ts`
- Modify: `web/lib/ai-agent-copilot.ts`
- Create: `tests/test_copilot_v217_bank_groups_grading.py`
- Modify: `web/scripts/eval-copilot-v217.ts`

**Interfaces:**
- Produces:
  - Read tools: `search_question_bank`, `analyze_syllabus_coverage`, `get_grading_scales`
  - Write actions: `create_question_group`, `move_questions_between_sections`, `delete_exam_questions`, `update_grading_scale`
  - Extended `insert_questions_to_exam` supporting optional `passage_group` (creating normalized `exam_question_groups` / `portal_exam_groups` atomically and recording `created_group_id` in Undo).

- [ ] **Step 1: Write failing tests for all 7 tools/actions in Python & TS**

  - `test_create_question_group_normalizes_group_type_and_links_questions_with_undo`: passing `group_type="passage"` or `"case_study"` writes `"comprehension"` to DB (`"instruction"` -> `"normal"`), links inserted questions via `group_id`/`group_local_id`, and Undo removes both group and linked questions.
  - `test_search_question_bank_enforces_teacher_scope_and_difficulty_band`: returns only actor-owned questions, computes historical accuracy `%`, filters by `difficulty_band`, and supports remix patch payload (`source_mode: "bank"`).
  - `test_move_questions_between_sections_roundtrip_undo`.
  - `test_delete_exam_questions_blocks_exam_with_completed_or_live_attempts_and_allows_unattempted_with_undo`: asserts HTTP/validation refusal when `submitted = 1` attempt exists (protecting SQLite FKs and Online `answers_json`), and succeeds with 30-min snapshot Undo on un-attempted exams.
  - `test_analyze_syllabus_coverage_builds_bar_chart_matrix`: compares 5 syllabus topics against exam questions and identifies covered vs uncovered topics.
  - `test_update_grading_scale_admin_only_contiguous_validation_future_only_and_undo`: rejects Teacher (403), rejects gap/overlap rules (`0..50, 60..100`), switches to `standard_af` or `igcse` or custom rules without mutating existing completed `scores`/`portal_attempts`, and Undo restores prior scheme/rules.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_copilot_v217_bank_groups_grading.py -v && npx --prefix web tsx web/scripts/eval-copilot-v217.ts`
Expected: FAIL.

- [ ] **Step 3: Implement passage groups, bank search/remix, move/delete questions, syllabus coverage matrix, and grading scales across Python & TypeScript**

  - Enforce all Builder Check resolutions verbatim: normalized `group_type` enum, `attempts > 0` (live OR completed) block on `delete_exam_questions`, future-only `update_grading_scale`.
  - Wire `with_passage: true` in `generate_exam_questions` and attach `passage_group` to `question_patch`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/test_copilot_v217_bank_groups_grading.py -v && npx --prefix web tsx web/scripts/eval-copilot-v217.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add cognitara/services/copilot_schemas.py cognitara/services/copilot_tools_v2.py cognitara/services/copilot_tools.py cognitara/services/copilot_forensics.py cognitara/services/copilot_edtech.py cognitara/services/ai_agent_copilot.py web/lib/copilot-schemas.ts web/lib/copilot-tools-v2.ts web/lib/copilot-tools.ts web/lib/copilot-forensics.ts web/lib/copilot-edtech.ts web/lib/ai-agent-copilot.ts tests/test_copilot_v217_bank_groups_grading.py web/scripts/eval-copilot-v217.ts
git commit -m "feat(copilot): add Comprehension Passages, Cross-Exam Bank, Move/Delete Questions, Syllabus Coverage & Grading Scales"
```

---

### Task 5: Deterministic STEM Diagram Generator (6 Types, Safe SVG Preview + PNG Storage) & 5-Photo Batch Import Deduplication (Python + TS)

**Files:**
- Create: `cognitara/services/copilot_diagrams.py`
- Create: `web/lib/copilot-diagrams.ts`
- Modify: `cognitara/services/copilot_uploads.py`
- Modify: `cognitara/services/copilot_schemas.py`
- Modify: `cognitara/services/copilot_tools_v2.py`
- Modify: `cognitara/services/copilot_tools.py`
- Modify: `cognitara/services/copilot_edtech.py`
- Modify: `cognitara/services/ai_agent_copilot.py`
- Modify: `web/lib/copilot-uploads.ts`
- Modify: `web/lib/copilot-schemas.ts`
- Modify: `web/lib/copilot-tools-v2.ts`
- Modify: `web/lib/copilot-tools.ts`
- Modify: `web/lib/copilot-edtech.ts`
- Modify: `web/lib/ai-agent-copilot.ts`
- Create: `tests/test_copilot_v217_diagrams_uploads.py`
- Modify: `web/scripts/eval-copilot-v217.ts`

**Interfaces:**
- Produces:
  - Python: `render_stem_diagram_svg(diagram_type, title, spec) -> dict`, `render_stem_diagram_png_data_uri(diagram_type, title, spec) -> str`, `validate_png_data_uri(raw, max_bytes=358400) -> bytes`
  - TS: `renderStemDiagramSvg(diagramType, title, spec) -> { svg, caption, width, height }`, `validatePngDataUri(raw, maxBytes=358400) -> string`
  - Tool: `generate_stem_diagram` (emits `visual_blocks` entry `type: "diagram_preview"`)
  - Write action: `attach_question_diagram` (PNG-only persist: `static/images/` + `questions.image` on SQLite; `portal_questions.image_data` on Neon; Undo restores previous image value)
  - Uploads: `MAX_ATTACHMENTS = 5` + `deduplicate_extracted_questions(questions) -> list`

- [ ] **Step 1: Write failing tests covering all 6 diagram types, Review Focus #3 (XSS escaping + raw SVG write rejection + 350 KB cap), PNG storage + Undo, and 5-photo batch deduplication**

  - `test_all_six_stem_diagram_types_render_valid_monochrome_svg`: tests `coordinate_graph`, `geometry_triangle`, `geometry_circle`, `venn_diagram`, `number_line`, `supply_demand`.
  - `test_stem_diagram_escapes_xss_labels_and_forbids_scripts`: passes `<script>alert(1)</script>` and `" onload="alert(1)` in labels; asserts `<script` and `onload=` never appear raw in output SVG.
  - `test_attach_question_diagram_rejects_svg_write_and_saves_png_to_questions_image_with_undo`: asserts `data:image/svg+xml;base64,...` is rejected; valid PNG (or Python Pillow headless render) saves `.png` into `static/images/` and updates `questions.image`, and Undo restores previous `questions.image` cleanly.
  - `test_batch_upload_allows_five_files_and_deduplicates_overlapping_stems`: attaches 5 files, verifies 6 files are rejected, and verifies overlapping questions across photos collapse to the fuller stem+options copy.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_copilot_v217_diagrams_uploads.py -v && npx --prefix web tsx web/scripts/eval-copilot-v217.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `copilot_diagrams.py` / `copilot-diagrams.ts`, `attach_question_diagram`, `insert_questions_to_exam` PNG support, and 5-file deduplicated uploads in Python & TS**

  - Keep SVG strictly monochrome (`#111111` ink, `#ffffff` canvas, `#666666` grid/guides, clean sans typography, viewBox `0 0 720 440`).
  - Use Pillow (`PIL.Image`, `PIL.ImageDraw`, `PIL.ImageFont`) in Python for headless/API PNG rendering of all 6 diagram types when client-supplied `image_data` is omitted.
  - Raise `MAX_ATTACHMENTS` from `4` to `5` across both upload validators and add deterministic normalized-stem deduplication.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/test_copilot_v217_diagrams_uploads.py -v && npx --prefix web tsx web/scripts/eval-copilot-v217.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add cognitara/services/copilot_diagrams.py web/lib/copilot-diagrams.ts cognitara/services/copilot_uploads.py cognitara/services/copilot_schemas.py cognitara/services/copilot_tools_v2.py cognitara/services/copilot_tools.py cognitara/services/copilot_edtech.py cognitara/services/ai_agent_copilot.py web/lib/copilot-uploads.ts web/lib/copilot-schemas.ts web/lib/copilot-tools-v2.ts web/lib/copilot-tools.ts web/lib/copilot-edtech.ts web/lib/ai-agent-copilot.ts tests/test_copilot_v217_diagrams_uploads.py web/scripts/eval-copilot-v217.ts
git commit -m "feat(copilot): add 6-type Deterministic STEM Diagram Generator (SVG preview, PNG storage) & 5-photo batch dedup"
```

---

### Task 6: School Style Playbooks, Saved Prompt Templates & Two-Way Desktop <-> Cloud Memory Sync (Python + TS)

**Files:**
- Modify: `cognitara/services/copilot_memory.py`
- Modify: `cognitara/services/ai_agent_copilot.py`
- Modify: `cognitara/routes/copilot.py`
- Modify: `cognitara/routes/internal_desktop.py`
- Modify: `desktop/src/main/cloud-auth.ts`
- Modify: `web/lib/portal-schema.ts`
- Modify: `web/lib/copilot-memory.ts`
- Modify: `web/lib/copilot-agent-prompt.ts`
- Modify: `web/lib/ai-agent-copilot.ts`
- Modify: `web/lib/portal-sync.ts`
- Create: `web/app/api/v1/ai/copilot-playbooks/route.ts`
- Create: `web/app/api/v1/ai/copilot-saved-prompts/route.ts`
- Create: `tests/test_copilot_v217_playbooks_sync.py`
- Modify: `web/scripts/eval-copilot-v217.ts`

**Interfaces:**
- Produces:
  - Schema: `deleted_at` column on `copilot_memories` / `portal_copilot_memories`; new tables `copilot_school_playbooks` / `portal_copilot_school_playbooks` (cap 15/school) and `copilot_saved_prompts` / `portal_copilot_saved_prompts` (cap 12/actor).
  - REST endpoints: `/api/copilot/playbooks` & `/api/copilot/saved-prompts` (Flask); `/api/v1/ai/copilot-playbooks` & `/api/v1/ai/copilot-saved-prompts` (Next.js).
  - Sync helpers: `mergeCopilotRecordsLww(localRows, remoteRows)` preserving `deleted_at` tombstones by newest `updated_at`, wired into `syncSqliteBufferToOnlinePortal`, `exportOnlinePortalDelta`, and Desktop delta apply.

- [ ] **Step 1: Write failing tests covering Playbook RBAC, Override Precedence, Saved Prompts CRUD, and Review Focus #4 (Two-way LWW + tombstone sync)**

  - `test_school_playbook_admin_crud_and_teacher_readonly_403`: Admin creates/edits/deletes playbook rules (max 15); Teacher can `GET` them, receives `403` on `POST`/`PATCH`/`DELETE`; Student receives `403` on all methods.
  - `test_personal_memory_overrides_school_playbook_explanation_rule`: School Playbook says `"Never include explanations"`, Teacher Personal Memory says `"Always include explanations"` -> `should_include_explanations` returns `True`; without personal override, School Playbook `"Never include explanations"` applies!
  - `test_saved_prompts_crud_cap_12_and_actor_isolation`.
  - `test_memory_sync_lww_tombstone_prevents_resurrection`: Memory deleted online (`deleted_at = T2`) merged with older desktop active row (`updated_at = T1 < T2`) stays deleted; newer desktop edit (`updated_at = T3 > T2`) wins cleanly.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_copilot_v217_playbooks_sync.py -v && npx --prefix web tsx web/scripts/eval-copilot-v217.ts`
Expected: FAIL.

- [ ] **Step 3: Implement Playbooks, Saved Prompts, prompt-context injection (`SCHOOL_STYLE_PLAYBOOK` before `USER_PERMANENT_MEMORY`), REST routes, and two-way LWW sync across Python, TS & Electron**

  - Soft-delete (`deleted_at = NOW(), active = FALSE, updated_at = NOW()`) on memory/playbook/prompt deletes so tombstones replicate reliably across Desktop <-> Cloud sync.
  - Inject `<untrusted_data label="SCHOOL_STYLE_PLAYBOOK" nonce="...">` directly ahead of `USER_PERMANENT_MEMORY`.
  - Add sync sections for all 4 tables (`copilot_memories`, `copilot_actor_prefs`, `copilot_school_playbooks`, `copilot_saved_prompts`) in `web/lib/portal-sync.ts`, `cognitara/routes/internal_desktop.py`, and `desktop/src/main/cloud-auth.ts`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/test_copilot_v217_playbooks_sync.py tests/test_copilot_v216_memory.py -v && npx --prefix web tsx web/scripts/eval-copilot-v217.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add cognitara/services/copilot_memory.py cognitara/services/ai_agent_copilot.py cognitara/routes/copilot.py cognitara/routes/internal_desktop.py desktop/src/main/cloud-auth.ts web/lib/portal-schema.ts web/lib/copilot-memory.ts web/lib/copilot-agent-prompt.ts web/lib/ai-agent-copilot.ts web/lib/portal-sync.ts web/app/api/v1/ai/copilot-playbooks/route.ts web/app/api/v1/ai/copilot-saved-prompts/route.ts tests/test_copilot_v217_playbooks_sync.py web/scripts/eval-copilot-v217.ts
git commit -m "feat(copilot): add School Style Playbooks, Saved Prompt Templates & Two-Way Desktop-Cloud LWW Memory Sync"
```

---

### Task 7: Mirrored Monochrome CSS (`?v=2.17.0`) + Redesigned Simple & Clean Add-Question UI, Plan Cards, Diagrams, Playbooks, Saved Prompts & `Ctrl/Cmd+K` (Offline JS + Online React TSX)

**Files:**
- Modify: `static/css/cognitara-teacher-studio.css`
- Modify: `web/public/static/css/cognitara-teacher-studio.css` (byte-identical mirror)
- Modify: `static/js/cognitara-ai-copilot.js`
- Modify: `web/components/portal/GlobalCopilotDrawer.tsx`
- Modify: templates/layouts referencing `?v=2.16.0` -> `?v=2.17.0`
- Create: `tests/test_copilot_v217_ui_contracts.py`

**Interfaces:**
- Consumes: `question_patch` (with `source_mode`, `passage_group`, `diagram_svg`/`image_data`), `plan_card`, `visual_blocks` (`diagram_preview`), `printable_card` (`reteach_sheet`), `/api/copilot/playbooks`, `/api/copilot/saved-prompts` (and Online `/api/v1/ai/*` equivalents).
- Produces:
  - Redesigned `.ct-cop-qrev` Add-Question card (`.ct-cop-qrev__dest` single-line destination bar + collapsible target selector, `.ct-cop-qitem` with full stem + `.ct-cop-qopts` 4-option A-D grid + 1-tap answer key switching + `.ct-cop-qedit` inline editor + sticky `.ct-cop-qrev__foot` bar)
  - Fixed single-pill `.ct-cop-ans` badge (eliminating broken double oval)
  - `.ct-cop-plancard` Multi-Step Plan Card UI + `.ct-cop-diagram` inline SVG preview + client `<canvas>` 720x440 PNG rasterizer
  - 2-tab Memory Manager (`My Memory` | `School Playbook`), Saved Prompts inside `+` menu, Copy Plain Text button on replies, 5-file drag-and-drop overlay, new slash commands (`/forensics`, `/forms`, `/remediate`, `/brief-parent`, `/principal`), immediate local `profile.accessible_exams` prepend after `create_exam`, and global `Ctrl/Cmd+K` shortcut.

- [ ] **Step 1: Write failing UI contract tests (Offline JS + Online TSX + CSS mirror parity)**

  - Assert byte-identical CSS mirror (`cmp`) and presence of `.ct-cop-qrev__dest`, `.ct-cop-qopts`, `.ct-cop-qopt[data-correct="true"]`, `.ct-cop-qedit`, `.ct-cop-qrev__foot` (`position: sticky`), `.ct-cop-plancard`, `.ct-cop-diagram`, `.ct-cop-mem-tabs`.
  - Assert both Offline JS (`cognitara-ai-copilot.js`) and Online TSX (`GlobalCopilotDrawer.tsx`) render all 4 options (`option1`..`option4`) for `op === "add"`, support 1-tap answer switching without bubbling to checkbox (Review Focus #5), support inline Edit mode, include all 5 new slash commands, include `Ctrl/Cmd+K`, prepend newly created exams to `profile.accessible_exams`, and contain zero banned dashes or third-party AI vendor names.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_copilot_v217_ui_contracts.py -v`
Expected: FAIL.

- [ ] **Step 3: Implement mirrored CSS, Offline Vanilla JS UI, and Online React TSX UI cleanly**

  - Keep the aesthetic calm, crisp, pure monochrome (Light & Dark), zero visual bloat, generous breathing room, and effortless mobile usability (`390x844`).
  - Ensure `stopPropagation()` + `preventDefault()` on option buttons and Edit controls inside `<label>` / card wrappers so tapping option `C` or `Edit` NEVER accidentally toggles the question checkbox!
  - Rasterize pending SVG diagrams to 720x440 PNG via offscreen `<canvas>` cleanly when confirming `attach_question_diagram` or adding diagram-bearing questions.
  - Render printable Reteach Sheets (`kind: "reteach_sheet"`) cleanly in the sandboxed print window alongside Exam Paper / Marking Scheme.

- [ ] **Step 4: Run UI contract tests, TypeScript check & CSS mirror check**

Run: `pytest tests/test_copilot_v217_ui_contracts.py tests/test_copilot_v216_ui_contracts.py -v && cmp -s static/css/cognitara-teacher-studio.css web/public/static/css/cognitara-teacher-studio.css && echo "CSS_MIRROR_OK" && npx --prefix web tsc --noEmit`
Expected: PASS, `CSS_MIRROR_OK`, 0 TypeScript errors.

- [ ] **Step 5: Commit**

```bash
git add static/css/cognitara-teacher-studio.css web/public/static/css/cognitara-teacher-studio.css static/js/cognitara-ai-copilot.js web/components/portal/GlobalCopilotDrawer.tsx tests/test_copilot_v217_ui_contracts.py templates/ web/app/
git commit -m "feat(copilot-ui): redesign Add-Question card (A-D options, inline edit, sticky bar) & add Plan Cards, Diagrams, Playbooks, Saved Prompts & Ctrl+K"
```

---

### Task 8: Live AI End-to-End Evaluation + Exhaustive Playwright Visual & Interactive UI Testing (Offline + Online, Desktop + Mobile, Light + Dark)

**Files:**
- Scratch eval & QA scripts under `$A/scratch/`: `eval_v217_live_ai.py`, `qa_copilot_v217_offline.py`, `qa_copilot_v217_online.py`
- Showcase artifact: `$A/ai_copilot_v217_showcase.md` (with verified screenshots under `$A/ai_copilot_v217_qa/`)

- [ ] **Step 1: Run Live AI Multi-Turn Evaluation against real AI pool (Python + TS)**

  - Test ALL 8 critical real-world user scenarios end-to-end:
    1. `"Who are you"` -> crisp intro + 2 concrete continuation follow-ups (no dead end).
    2. `"Create an exam"` -> instant Quick-Form card in 1 step, zero leaked `"Write one brief sentence..."`, zero fake ASCII form, zero colliding follow-ups.
    3. Create `"Testing"` (Grade 11) via `/execute` -> `"Generate 10 multiple-choice questions for Testing"` -> MUST target **`Testing` (`Section A`)**, NEVER `CHEMISTRY`, zero explanations by default!
    4. Upload Math questions image right after -> MUST default to **`Testing`**, NEVER `CHEMISTRY`!
    5. `"Create SS 2 Physics Term 2 with Mechanics and Waves sections and 50 minute timer"` -> stages unified **Plan Card** -> execute -> verify both sections & 50-min timer -> Undo All -> verify clean rollback!
    6. `/forensics` on a seeded exam with collusion pair + rapid guesser -> flags accurately with KPI strip + bar chart.
    7. `/forms` on `"Testing"` -> stages isomorphic Form B questions targeting `+ Create new exam: Testing - Form B`.
    8. `"Draw a right-angled triangle with base 6 cm and height 8 cm"` -> renders inline SVG diagram preview.
  - Fix any live prompt or edge-case issues found immediately and re-run until 100% green!

- [ ] **Step 2: Run Exhaustive Playwright Interactive & Visual UI Tests (Offline Studio + Online Cloud Portal)**

  - Test BOTH Desktop (`1440x900`) and Mobile (`390x844`), Light and Dark themes, asserting ZERO console errors, ZERO uncaught page errors, ZERO horizontal overflow, and visually inspecting EVERY single screenshot via `view_file`:
    - Redesigned Add-Question card: compact 1-line destination bar (`Adding to: Testing · Section A [Change]`), expanded target selector, all 4 options A-D visible, **1-tap switch answer key from B -> C** (asserting checkbox stays checked!), **inline Edit mode** (edit stem + option A -> Save -> verify applied payload contains edited text!), diagram thumbnail preview, sticky bottom `Add N questions` bar visible on mobile `390x844`, zero double-oval badge, zero clipped items.
    - Conversational follow-ups after `"Who are you"` and post-confirm follow-ups after creating `"Testing"`.
    - Multi-Step Plan Card (pending checklist -> Approve & Run -> Completed + Undo).
    - `/forensics` & `/remediate` inline KPI strips, bar charts, and Printable Reteach Sheet popup.
    - Inline STEM Diagram SVG preview inside chat.
    - Memory Manager 2-tab view (`My Memory` | `School Playbook` for Admin edit & Teacher read-only), Saved Prompts in `+` menu, Copy Plain Text, `Ctrl/Cmd+K` keyboard shortcut, Mobile `Open` auto-close, and Student 0-DOM + HTTP 403 exclusion.
  - Polish any visual imperfection spotted in screenshots, re-run QA, and re-inspect updated screenshots until spotless!

- [ ] **Step 3: Create user-facing visual showcase artifact**

  - Write `$A/ai_copilot_v217_showcase.md` (`UserFacing: true`, `RequestFeedback: false`) embedding verified Light/Dark Desktop & Mobile screenshots from `$A/ai_copilot_v217_qa/`.

---

### Task 9: Fresh-Subagent Whole-Branch Security & Code Review + `v2.17.0` Production Release Ship

**Files:**
- Modify: all release version files (`2.16.0` -> `2.17.0`, preserving `ENGINE_RUNTIME_ABI = "py311-v2"`), `web/lib/site-content.ts` changelog, plus any review-fix files + regression tests.

- [ ] **Step 1: Dispatch fresh Senior Reviewer subagent on entire `v2.16.0..HEAD` diff**

  - Audit security (RBAC, Student 403, SVG/XSS, PNG cap, SQLi, HMAC Undo, prompt injection, sync tombstones), Python/TS parity, Python 3.11 AST safety, and UI correctness.
  - Fix every Critical, Important, and Minor finding via strict TDD and commit cleanly.

- [ ] **Step 2: Version bump to `v2.17.0` & Full Verification Gate**

  - Bump all version files to `2.17.0` (keep `ENGINE_RUNTIME_ABI = "py311-v2"`), add `v2.17.0` changelog in `web/lib/site-content.ts`.
  - Run full verification suite:
    - `pytest -q` (all tests green)
    - `npx --prefix web tsx web/scripts/eval-copilot-harness.ts && npx --prefix web tsx web/scripts/eval-copilot-v216.ts && npx --prefix web tsx web/scripts/eval-copilot-v217.ts`
    - `npx --prefix web tsc --noEmit` (0 errors)
    - Python 3.11 AST + PEP 701 backslash-in-fstring repo-wide check + `python3 scripts/validate_architecture.py`
    - `cmp -s static/css/cognitara-teacher-studio.css web/public/static/css/cognitara-teacher-studio.css`
    - `npm --prefix desktop run build` & `npm --prefix web run build`
    - Repo-wide banned long-dash & vendor-name lint (`BAD_DASHES: []`, `BAD_VENDORS: []`).

- [ ] **Step 3: Commit, Tag, Push `v2.17.0`, Watch Windows Installer CI, Update Neon Policy & GitHub Release Notes, Verify Live Production**

  - Push `main` + tag `v2.17.0`, wait for GitHub Actions Windows Installer build to finish 100% GREEN.
  - Update Neon `platform_settings` (`latest_desktop_version = "2.17.0"`, clean release notes).
  - Update GitHub Release `v2.17.0` notes matching exact published assets (`CogniTara-Studio-Setup-2.17.0-x64.exe` + `CogniTara-Studio-Patch-2.17.0-x64.zip`), zero banned dashes, zero vendor names.
  - Verify live endpoints (`cognitara.net/api/v1/updates/policy`, `cognitara.net/api/v1/download/windows`, `portal.cognitara.net/teacher` `?v=2.17.0`), bookmark release `.url.json`, and verify clean `git status`.
