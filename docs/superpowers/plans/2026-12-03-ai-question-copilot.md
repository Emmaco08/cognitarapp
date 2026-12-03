# AI Question Copilot Implementation Plan

**Goal:** Ship a Hybrid Instant-Local + Structured AI Patch Copilot across both the Smart Document Importer and live Exam Questions pages in both Offline Studio (Flask) and Online Cloud Portal (Next.js).

**Architecture:** Deterministic teacher prompts execute locally in <5 ms at \$0 quota; semantic prompts call the existing free AI waterfall (NVIDIA Nemotron 3.5 Lightning / Gemini / Groq / OpenRouter) and return compact structured JSON patches (`update`, `remove`, `add`) + per-question `verifications` (`correct`, `wrong`, `ambiguous`) without transmitting or losing diagram `image_data`. Teachers review proposed diffs with checkboxes, apply atomically, and can Undo.

**Tech Stack:** Python 3.12 + Flask + SQLite (Offline Studio), TypeScript + Next.js 15 App Router + Neon Postgres (Online Cloud Portal), KaTeX, vanilla JS (`static/js/cognitara-ai-copilot.js`), React (`AiQuestionCopilotPanel.tsx`).

**Spec:** `docs/superpowers/specs/2026-12-03-ai-question-copilot-design.md`

## Global Constraints
- Zero banned long hyphens anywhere in code, UI copy, or docs.
- Never create `web/middleware.ts`, never commit dirty `exam.db`, never change `ENGINE_RUNTIME_ABI`.
- Preserve all attached diagrams (`image_data` / `image`) across updates.
- Always store canonical option text (matching `option1..option4`) in SQLite `questions.answer` and Postgres `portal_questions.answer`.

## Review Focus
1. **Diagram preservation:** Updating an answer or clearing an explanation on a question with a diagram must keep `image_data` / `image` intact in both staged and saved modes.
2. **Invalid AI index defense:** Out-of-bounds indices (`0`, `-1`, `999`) or empty option overwrites returned by an LLM must be sanitized out safely.
3. **Shuffle options correctness:** Shuffling options locally must track the moved correct option text so `answer` letter stays 100% accurate and empty options stay at the end.
4. **Canonical answer resolution on simultaneous edit:** Updating both `option2` and `answer: "B"` in one op must persist the NEW `option2` text as `answer` in SQLite/Postgres.
5. **Offline Studio + Online Portal auth & quota:** Local deterministic prompts must bypass rate limits and work offline even when no API key is configured; AI prompts must authenticate via portal session, Ed25519 desktop lease, or school BYOK.

---

### Task 1: Python Hybrid Copilot Engine (`cognitara/services/ai_question_copilot.py`)
- Create `cognitara/services/ai_question_copilot.py` exporting:
  - `try_run_deterministic_copilot(prompt, questions)` (handles clear explanations, remove by number/range/last/duplicates, keep first N, set answer, mandatory flags, shuffle/swap options, strip numbering, compound clauses).
  - `parse_copilot_ai_response(raw_text, questions, default_section)` (strips `<think>`, uses `repair_latex_json`, validates indices, resolves answer letters, builds stats).
  - `call_byok_copilot_directly(...)`, `call_cloud_copilot_proxy(...)`, `run_question_copilot(...)`.
- Add unit tests in `tests/test_ai_question_copilot.py` covering deterministic commands, compound commands, AI JSON parsing + invalid index stripping, BYOK mock call, and diagram preservation.

### Task 2: Offline Flask API Routes (`cognitara/routes/teacher.py`)
- Add `POST /teacher/api/ai_copilot_questions` (runs `run_question_copilot` with `_get_offline_ai_context`).
- Add `GET /teacher/exam_section/<int:section_id>/questions_json` (returns live section questions with letter `answer` + `has_image`).
- Add `POST /teacher/exam_section/<int:section_id>/apply_ai_ops` (atomic SQLite transaction applying `updates`, `remove_ids`, `additions` while preserving `image` and canonical option text).
- Add Flask route tests in `tests/test_ai_question_copilot.py`.

### Task 3: TypeScript Hybrid Copilot Engine + Next.js API Routes (`web/`)
- Create `web/lib/ai-question-copilot.ts` mirroring Task 1 (`tryRunDeterministicCopilot`, `parseCopilotAiResponse`, `runAiQuestionCopilotWaterfall` with auto-chunking >25 questions and shared `buildProviderPoolFromSettings`).
- Create `web/app/api/v1/ai/copilot-questions/route.ts` (triple auth: Portal session / Desktop Ed25519 lease / HQ admin; local zero-quota fast path + rate-limited AI waterfall).
- Create `web/app/api/v1/portal/exams/[examId]/questions/bulk/route.ts` (atomic Neon bulk `updates`, `remove_ids`, `additions` preserving `image_data` and setting `created_online = TRUE`).

### Task 4: Online Cloud Portal UI (`AiQuestionCopilotPanel.tsx` + Integrations)
- Create `web/components/portal/AiQuestionCopilotPanel.tsx` supporting `staged` (inline bar inside importer) and `saved` (full modal on live Exam Questions page), with quick chips, free-text prompt input, live progress state, per-change checkboxes, `Verified` / `Wrong Answer` badges, **Apply**, and **Undo**.
- Integrate into:
  - `web/components/portal/SmartDocumentImportModal.tsx`
  - `web/app/p-host/teacher/import-exam/page.tsx`
  - `web/app/p-host/teacher/exam/[examId]/questions/page.tsx` ("AI Copilot" toolbar button + live modal + Undo).

### Task 5: Offline Studio UI (`static/js/cognitara-ai-copilot.js` + Templates)
- Create `static/js/cognitara-ai-copilot.js` + styles in `static/css/cognitara-teacher-studio.css` providing identical UX (quick chips, free-text prompt, verification badges, diff checkboxes, Apply, Undo, KaTeX rendering) in Light & Dark modes.
- Integrate into:
  - `templates/exam_questions.html` (both inside Smart Import modal AND as **"AI Copilot"** button + modal on live saved Section Question Bank).
  - `templates/import_exam.html` (inside Bulk Import Exam preview panel).

### Task 6: Full Verification, Visual QA (Light & Dark), Commit, Deploy & Sync
- Run full pytest suite (`tests/test_ai_question_copilot.py` + `tests/test_document_question_importer.py` + `tests/test_v2102_fixes.py` + `tests/test_v2103_updater_and_window_controls.py`), `scripts/validate_architecture.py`, `npm --prefix web run build`, and Playwright visual screenshots in Light & Dark modes on both Offline Studio & Online Portal.
- Verify live NVIDIA NIM Copilot prompt end-to-end (answer checking + explanation removal + Q removal) without printing any keys.
- Commit, push to GitHub (auto-deploys Vercel online portal), and check whether user wants a desktop release (`v2.11.2` delta patch) pushed right after or immediately!
