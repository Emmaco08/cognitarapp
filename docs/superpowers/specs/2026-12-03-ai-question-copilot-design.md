# AI Question Copilot Design Spec (Approach A: Hybrid Instant-Local + Structured AI Patch Engine)

**Date:** 2026-12-03
**Status:** Approved by user ("proceed with Approach A")

## 1. Intent & Why
Teachers uploading exam papers or managing existing question banks need an advanced, conversational AI assistant to refine, audit, and edit questions using natural instructions such as *"remove all explanations"*, *"remove question 10"*, *"check if every answer is correct and fix wrong ones"*, *"rewrite Q4 to be clearer"*, or *"add 5 similar questions"*.

Re-extracting the entire document on every prompt is slow, wastes free NVIDIA/Gemini API quota, risks truncating 40+ question exams, and threatens attached diagrams (`image_data`). A hybrid Instant-Local + Structured AI Patch architecture delivers instant zero-quota deterministic actions alongside fast, verified AI operations with per-question diff review and 1-click Undo.

## 2. Goals, Non-Goals & Anti-Goals
- **Goals:**
  - Work identically in **both** the Smart Document Importer (Section Import modal + Bulk Import Exam page) **and** the live Exam Questions page (already-saved questions), across **both** Offline Studio (Flask) and Online Cloud Portal (Next.js).
  - Execute deterministic edits locally in <5 ms at \$0 API quota (`remove explanations`, `remove Q10` / ranges, `keep first N`, `remove duplicates`, `mark/unmark mandatory`, `set QN answer to X`, `shuffle options`, `swap options`).
  - Execute reasoning/semantic prompts via the existing free AI waterfall (NVIDIA Nemotron 3.5 Lightning -> Gemini -> Groq -> OpenRouter, respecting School BYOK keys first) returning compact structured JSON operations (`update`, `remove`, `add`) + per-question `verifications` (`correct`, `wrong`, `ambiguous`).
  - Present a clear review card with per-change checkboxes, verification badges, **Apply**, and **Undo**, never destructively mutating saved exams without confirmation.
  - Preserve all attached diagrams (`image_data` / `image`) across every edit.
- **Non-Goals:**
  - Replacing manual question editing or the formula builder.
  - Adding paid AI APIs or breaking zero-cost offline parsing.
  - Bumping `ENGINE_RUNTIME_ABI` (must remain `"py311-v2"`).
- **Anti-Goals:**
  - Silently truncating or dropping untouched questions on 40+ question exams.
  - Erasing diagram images when an AI patch updates a question's answer or explanation.
  - Storing letter `"B"` instead of canonical option text in SQLite/Postgres `questions.answer`.

## 3. Global Constraints
- Pure monochrome CogniTara aesthetic (`#FFFFFF` / `#F7F7F5` light, `#0B0B0A` / `#131312` dark) with crisp high contrast and KaTeX math preview.
- Zero banned long hyphens (`U+2014`, `U+2013`, `&mdash;`, `&ndash;`) anywhere in code, copy, or docs.
- Never create `web/middleware.ts`.
- Never commit dirty `exam.db` or print secrets/API keys.
- Preserve 100% route parity for all 201 baseline Flask routes (`scripts/validate_architecture.py`).

## 4. Approaches Considered
- **Approach A (Selected): Hybrid Instant-Local + Structured AI Patch Engine.** Deterministic commands execute instantaneously at \$0 quota; complex prompts return compact JSON patches & verification flags with diff preview, checkboxes, and Undo; atomic bulk endpoints persist saved exam changes.
- **Approach B (Rejected): Full-List LLM Rewrite.** Wastes quota on trivial operations, risks truncating long exams, runs 3-5x slower, and provides no verification badges or diagram protection.
- **Approach C (Rejected): Fixed Utility Buttons Only.** Cannot handle free-form teacher prompts like rewriting, verifying answers, translating, or generating new questions.

## 5. Unified Action Contract
- Request: `{ prompt, questions: [{ index, id?, section, question, option1..4, answer ("A"-"D"), explanation, mandatory, has_image }], context: { exam_name?, section_name?, default_section? } }`
- Response: `{ ok, mode ("local"|"ai"|"hybrid"), provider, provider_label, model, summary, ops: [UpdateOp | RemoveOp | AddOp], verifications: [{ index, id?, status, current_answer, suggested_answer, note }], stats }`
- Auto-batching: Exams with >25 questions are chunked cleanly for AI audit/edit calls while preserving global 1-based `index` numbers.
- Saved Exam Bulk Persistence:
  - Next.js: `POST /api/v1/portal/exams/[examId]/questions/bulk` (`{ updates, remove_ids, additions, section_local_id }`)
  - Flask: `GET /teacher/exam_section/<section_id>/questions_json` and `POST /teacher/exam_section/<section_id>/apply_ai_ops`
