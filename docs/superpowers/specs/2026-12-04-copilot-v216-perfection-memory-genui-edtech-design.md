# CogniTara Copilot v2.16.0 Design Specification: Perfection, 3-Tier Memory, Generative UI & Deep EdTech Suite

- **Status:** Ready for User Approval (Builder Check Completed)
- **Date:** 2026-12-04
- **Target Release:** `v2.16.0` (Offline Studio Flask/SQLite + Online Cloud Portal Next.js 15/Neon Postgres; unchanged Python runtime ABI `py311-v2`)
- **Chosen Approach:** Approach A (Copilot Perfection + Deep EdTech Suite; Website Concierge & HQ Operator Copilot deferred to `v2.17.0`)

---

## 1. Intent & Why

User testing of `v2.15.0` across real mobile Chrome sessions (12 annotated screenshots) proved the core Copilot experience is genuinely helpful, while exposing 8 critical polish, routing, and reliability flaws:
1. Raw Markdown artifacts (`#### Heading`, `---`, `[Label] /path`) and raw emojis (`🛠️`, `✅`) broke monochrome output polish.
2. Internal metadata (`Thread title:`, `Follow-up mode:`, `[Completed action: ...]`, `Cautionary:`, `[Confirm] [Cancel]`) leaked verbatim into user-visible replies.
3. Renaming `Section A` to `Math Blitz` added a duplicate section instead of renaming in place because `rename_exam_section` did not exist.
4. Asking to remove explanations or clicking `Check answers for accuracy` after uploading 11 questions failed due to a fatal tool-name mismatch (`edit_exam_questions` declared in schemas vs `delegate_question_copilot` checked in the dispatch loop), missing structured working state, and un-scoped follow-up prompts.
5. Saying `"Now create an exam"` without parameters rendered BOTH a broken Confirm card (failing with `"Exam name and class_name are required."`) and a colliding `"Yes, create it"` follow-up pill underneath.
6. Question generation and answer-missing extraction forced explanations on by default instead of keeping explanations off by default and offering them as a follow-up.
7. Teachers lacked cross-chat permanent memory (to remember standing preferences like `"never add explanations"`, `"45 min default"`, or `"WAEC objective phrasing"`) and rich visual/interactive EdTech workflows across all 40+ Teacher and Admin pages.

`v2.16.0` fixes every single root cause permanently across Python and TypeScript, introduces a transparent 3-tier memory system, upgrades the chat canvas with Generative UI inline Quick-Forms and monochrome micro-analytics, and equips teachers and admins with best-in-class assessment superpowers across every Teacher and Admin screen.

---

## 2. Goals, Non-Goals, Anti-Goals & Invariants

### Goals
- **Zero-defect output polish:** Clean `h1` through `h6`, `<hr>`, safe clickable links, zero leaked internal metadata, zero raw UI emojis, zero premature "done" claims prior to Confirm.
- **100% accurate section & cross-page question editing:** Real `rename_exam_section`, `update_exam_section`, `delete_exam_section`, fixed `edit_exam_questions` dispatch, and `bulk_edit_exam_questions` with HMAC-signed Undo.
- **Zero broken Confirm cards & zero Confirm/Follow-Up collision:** Strict pre-staging required-parameter validation across all 36+ write actions; inline Quick-Form cards for missing fields; suppress follow-ups while any Confirm, Quick-Form, or Question Review card is pending, revealing smart post-action follow-ups after confirmation.
- **No explanations by default:** Both topic generation and photo/document extraction omit explanations unless explicitly requested, already present in the source document, or enabled in Permanent Memory; offer `"Add explanations to <Exam>"` as a follow-up.
- **3-Tier Memory (Permanent + Working):** Cross-chat viewable/editable/deletable Permanent User Memory (`copilot_memories` / `portal_copilot_memories`) + structured per-thread `working_state_json` (never injected as assistant text).
- **Generative UI & Deep EdTech Suite:** Inline Quick-Form cards, monochrome inline KPI strips / horizontal bar charts / 0-100 Exam Readiness Ring, `/blueprint` Bloom's exam builder, `/doctor` Psychometric Item & Distractor Doctor, 1-click Printable Exam Sheet & Marking Scheme + Student Report-Card Remarks, deep context bindings across all 40+ Teacher/Admin routes, and Offline Studio Common Entrance support.

### Non-Goals (Deferred to `v2.17.0`)
- Public Website Concierge on `cognitara.net` (`/`, `/guides`, `/faq`, `/download`, `#pricing`, `/support`).
- Developer HQ Operator Copilot inside `/hq`.
- Microphone/voice dictation input (preserving `Permissions-Policy: microphone=()`).

### Anti-Goals
- Never display third-party AI vendor names or model identifiers anywhere in UI, prompts exposed to users, errors, or release notes.
- Never emit literal banned long dashes (`U+2014`, `U+2013`, and HTML em/en dash entities) in code, responses, prompts, or release notes.
- Never expose Copilot or feedback/memory endpoints to Students or Exam Room pages (strict 0-DOM exclusion + HTTP 403).
- Never bypass Teacher RBAC boundaries (Teachers can never touch other teachers' exams or Admin-only tools/actions, including Common Entrance which is Admin-only).
- Never share one teacher's Permanent Memory with another teacher or students.

### Technical Invariants
- Preserve `ENGINE_RUNTIME_ABI = "py311-v2"` so `v2.16.0` ships as a small delta patch for Windows Desktop Studio.
- Preserve `Permissions-Policy: microphone=()`, KaTeX `trust: false`, HMAC-SHA256 expiring Undo tokens, Same-Origin Origin/Referer checks, Ed25519 Cloud-Lease verification, and nonce-fenced `<untrusted_data>` isolation.
- Maintain byte-identical CSS mirror between `static/css/cognitara-teacher-studio.css` and `web/public/static/css/cognitara-teacher-studio.css` (`?v=2.16.0`).

---

## 3. Approaches Considered & Selected

- **Approach A (Selected - Recommended):** Copilot Perfection + Deep EdTech Suite (`v2.16.0`) covering all 12 screenshot fixes, 3-tier memory, Generative UI Quick-Forms & micro-charts, missing section/bulk/CE actions, Bloom's Blueprint, Psychometric Item Doctor, Printable Paper & Report-Card Remarks, and 40+ page deep context across Offline Studio + Online Cloud Portal; Website Concierge & HQ Operator Copilot follow in `v2.17.0`.
- **Approach B (Rejected for single release):** Bundling Public Website Concierge + HQ Operator Copilot into `v2.16.0` triples surface area and security/QA scope in one cycle.
- **Approach C (Rejected):** Bug fixes + memory only would miss the inline Quick-Form UX, visual micro-analytics, and EdTech assessment superpowers the user asked for.

---

## 4. Detailed Architecture & Component Specifications

### 4.1 Module 1: Broadcast-Grade Output, Markdown Parity & Zero-Leak Pipeline

#### 1A. Markdown Renderer Parity (`static/js/cognitara-ai-copilot.js` & `web/components/portal/GlobalCopilotDrawer.tsx`)
Update both `renderMarkdownSafe()` (Offline JS) and `CopilotMarkdown()` (Online TSX) 1-to-1:
- **Headings `h1` to `h6`:** Match `/^(#{1,6})\s+(.+)$/` (render `h1`..`h3` as `<h1>`..`<h3>` and `h4`..`h6` as `<h4>` with crisp semantic styling in CSS). Exclude `/^#{1,6}\s+/` from the paragraph accumulator loop.
- **Horizontal rules:** Match `/^([-*_])\1{2,}\s*$/` (e.g. `---`, `***`, `___`) outside code blocks and render `<hr class="ct-cop-md__hr">` (1px solid `--cop-line`, `12px 0` margin). Exclude horizontal-rule lines from the paragraph accumulator loop.
- **Safe Markdown Links:** Parse `[Label](href)` in inline formatting (`formatInlineMd` / `renderInlineNodes`):
  - Allow strictly relative CogniTara paths starting with `/` (not `//`) or `https://` URLs (reject `javascript:`, `data:`, `vbscript:`).
  - Render relative paths as monochrome inline links (`<a class="ct-cop-md__link" href="...">`) and external `https://` links with `target="_blank" rel="noopener noreferrer"`.
  - **Malformed link auto-repair:** Before rendering (and in server sanitizer), repair `[Label] (/path)` or `[Label] /teacher/...` or `[Label] /admin/...` into proper `[Label](/path)`.
  - **Navigate-card prose deduplication:** If a turn stages a `navigate` action with `params.href`, strip standalone lines in `reply_markdown` that solely echo `[Label] <href>` or `[Label](<href>)` or bare `<href>`, keeping the reply crisp above the `Open <Page> ->` card.
  - **Mobile Navigation Auto-Close (`<= 900px`):** Clicking the `Open ->` button on any `navigate` card, the `Open` button on a completed action/upload card, or any internal CogniTara markdown link inside Copilot on mobile (`window.innerWidth <= 900`) MUST close the Copilot sheet (`open = false`, persisted to storage so it does not immediately reopen on the new route) AND navigate directly to the target page (both Offline Studio `window.location.assign` / PJAX and Online Cloud Portal `router.push`).

#### 1B. Server-Side Anti-Leak & Monochrome Tone Sanitizer (`cognitara/services/ai_agent_copilot.py` & `web/lib/copilot-agent-prompt.ts`)
Upgrade `sanitize_copilot_markdown()` / `sanitizeCopilotMarkdown()` 1-to-1:
1. Strip leaked internal metadata lines/blocks (case-insensitive):
   - `^\s*\*{0,2}(?:Thread\s+title|Follow-?up\s+mode|Closing\s+question|Cautionary|Action\s+type)\*{0,2}\s*:.*$`
   - `^\s*\*{0,2}(?:Title|Details)\*{0,2}\s*:.*$` ONLY when paired with a leaked `[Confirm]`/`[Cancel]` or `Cautionary:` marker in the same reply.
   - Inline or standalone `[Confirm]`, `[Cancel]`, `[Confirm] [Cancel]`.
   - Bracketed action/history annotations: `\[(?:Completed\s+action|Applied\s+questions|System\s+note)\s*:[^\]]*\]`.
   - Premature status headers when actions are still pending confirmation (`hasPendingActions = true`): strip leading `Action Staged`, `Section Renamed`, `Exam Created` banner lines, and prevent claiming past-tense completion before the user clicks Confirm.
2. **Zero UI Emojis:** Strip decorative pictographs and symbol emojis (`U+1F300-U+1FAFF`, `U+2600-U+27BF`, variation selectors `U+FE0F`) from `reply_markdown` (preserving math symbols `<=`, `>=`, `!=`, `->`, KaTeX LaTeX, currency symbols like `₦`, `$`, `€`, `£`, and non-Latin alphabets). Also update system prompt writing-style rules to explicitly ban emojis in replies.
3. **Add `edit_exam_questions`, `save_user_memory`, `delete_user_memory`, `get_exam_item_doctor`, `export_exam_paper`, and CE tool names to `INTERNAL_TOOL_NAMES`** so no tool identifier ever appears in prose.
4. **Dedicated Final-Round Synthesis Prompt (`tool_choice="none"`):** When `toolChoiceMode === "none"` (round 5 or duplicate-call stop), pass a dedicated synthesis instruction block that forbids outputting tool-parameter names (`Thread title:`, `Follow-up mode:`, `stage_action`, `Cautionary:`, `[Confirm]`) and requests clean user-facing Markdown (or clean JSON envelope when in JSON mode).

#### 1C. Fix Offline Admin Navigation Knowledge Map (`cognitara/services/copilot_schemas.py` & `web/lib/copilot-schemas.ts`)
Fix the 3 mismatched Offline Admin routes in `build_app_knowledge_block()` (platform `"offline"`):
- `/admin/school-analytics` (was `/admin/school_analytics`)
- `/admin/exam_technical_support` (was `/admin/technical_support`)
- `/admin/logs` (was `/admin/audit_logs`)
- Add `/admin/exam_attempts` and `/admin/common-entrance` to the Offline Admin route map.

---

### 4.2 Module 2: Fatal Dispatch Fix + New Section, Bulk Question, Admin & Common Entrance Tools/Actions

#### 2A. Fix `edit_exam_questions` <-> `delegate_question_copilot` Dispatch (Python & TS)
- In `cognitara/services/ai_agent_copilot.py` (L2450) and `web/lib/ai-agent-copilot.ts` (L1130), dispatch **BOTH** `tname in ("edit_exam_questions", "delegate_question_copilot")` cleanly to the question-copilot delegate handler!
- Allow `edit_exam_questions` to run **from ANY page** (Dashboard, Exam Control Center, Results, Analytics, Questions, Import) by resolving `exam_id` / `exam_name` / `section_id` / `section_name` in this order:
  1. Explicit tool args (`exam_id`, `exam_name`, `section_id`, `section_name`)
  2. Current `page_context` (`exam_id`, `section_id`)
  3. Thread `working_state` (`active_exam_id`, `active_section_id`)
  4. If the exam has multiple sections and no `section_id` was specified, operate across **all active sections of that exam** (loading up to 120 questions across sections for deterministic operations like remove explanations / shuffle options / remove duplicates, and up to 40 questions per section for AI answer auditing!).
- Update system prompt (`ai_agent_copilot.py` & `copilot-agent-prompt.ts`) to consistently refer to `edit_exam_questions` (matching the native OpenAI/Gemini tool schema name).
- Add fallback formatters in `_synthesize_fallback_reply()` / `synthesizeFallbackReply()` for `get_exam_questions`, `get_exam_readiness_audit`, `get_exam_results_summary`, and `get_exam_item_doctor` so no valid tool run ever falls back to `"need a little more detail"`.

#### 2B. New First-Class Section Actions (Both Python & TS, Teacher + Admin, HMAC Undo)
1. **`rename_exam_section`** (reversible: true, cautionary: false)
   - Required params: `(exam_id or exam_name)`, `(section_id or section_name)`, `new_name` (1-80 chars, unique case-insensitively within the exam).
   - Updates `exam_sections.section_name` (SQLite) / `portal_exam_sections.section_name` (Neon) in place without touching questions or display order.
   - Undo restores `prev_name`. Returns `updated_section_id`, `updated_section_name`, `exam_id`, `exam_name` so client refreshes profile and updates `working_state`.
2. **`update_exam_section`** (reversible: true, cautionary: false)
   - Required params: `(exam_id or exam_name)`, `(section_id or section_name)`, and at least one of `{new_name?, questions_to_show?: 0..500, randomize?: bool, section_order?: int, active?: bool}`.
   - Undo restores previous snapshot of all modified fields.
3. **`delete_exam_section`** (reversible: false, cautionary: true)
   - Required params: `(exam_id or exam_name)`, `(section_id or section_name)`.
   - Safety guard: Blocked if it is the exam's ONLY section, or if the exam already has `> 0` student attempts, or if the section still contains questions unless `force_delete_questions: true` is explicitly passed (and surfaced clearly in card details).

#### 2C. New Cross-Page Bulk Question Action (`bulk_edit_exam_questions`, Teacher + Admin, HMAC Undo)
Provides deterministic, 100% reliable, instant execution from ANY page (even without calling an extra LLM pass) for high-frequency bulk question operations:
- Required params: `(exam_id or exam_name)`, `operation` in `["remove_explanations", "shuffle_options", "strip_numbering", "mark_mandatory", "unmark_mandatory", "remove_duplicates"]`, optional `section_id` / `section_name`.
- Execution:
  - Runs strictly scoped to actor ownership (Teachers can only edit their own exams).
  - Snapshots previous values (e.g. `{question_id: prev_explanation}` or previous option order/answer) into HMAC-signed `undo_payload` (capped safely or stored in server-side undo table/cache if > 4 KB, with direct SQLite/Neon snapshot for up to 150 questions; if `undo_payload` exceeds 8 KB, store snapshot in a compact server-side `copilot_undo_snapshots` table keyed by `snapshot_id` signed inside the HMAC token so Undo NEVER breaks or overflows token size!).
  - **Builder Note:** For `remove_explanations` across an exam with 11-100 questions, a tiny `copilot_undo_snapshots` table (SQLite) / `portal_copilot_undo_snapshots` table (Neon) with 30-minute TTL guarantees atomic 1-click Undo even on large exams!
- Note: Complex AI edits (`add_explanations`, `audit_answers`, `fix_math`, `improve_distractors`, `make_harder`) route through the fixed `edit_exam_questions` tool, which stages the interactive diff-review card (`question_patch`) with per-question checkboxes and Undo.

#### 2D. Additional Missing Admin & Common Entrance Tools/Actions
- **Admin People Management (Python + TS):**
  - `delete_student` (Admin-only, cautionary: true, reversible: false; requires `student_id` or exact `student_name`/`username`; refuses if ambiguous). *(Design call: refuses deletion via Copilot if the student has `> 0` submitted/in-progress attempts so Copilot never irreversibly wipes gradebook history; directs Admin to `/admin/students` if full cascade wipe is intended.)*
  - `delete_teacher` (Admin-only, cautionary: true, reversible: false). *(Design call: refuses if the teacher has active live in-progress attempts right now; supports optional `reassign_to_teacher_id` / `reassign_to_teacher_name` to transfer owned exams before deletion, otherwise unlinks owned exams to `teacher_id = NULL` / `teacher_local_id = NULL` in both SQLite and Neon, surfacing owned-exam count on the cautionary Confirm card.)*
- **Offline Studio Common Entrance (Admin-only, `platform == "offline"` only):**
  - Read tools: `list_ce_exams` (lists `ce_exams` with candidate/attempt/section/question counts), `get_ce_exam_summary` (detailed stats, pass rate, top/struggling candidates, section breakdown for a CE exam).
  - Write actions: `create_ce_exam` (creates `ce_exams` + default `Section A`, reversible Undo), `toggle_ce_exam_active` (starts/stops a CE exam, reversible Undo), `rename_ce_section` (renames a `ce_sections` row, reversible Undo).
  - Strictly Admin-only in Offline Studio (`ce_*` tables do not exist in Online Cloud Portal; Online Portal excludes CE tools cleanly).

---

### 4.3 Module 3: No Explanations by Default + Zero Confirm/Follow-Up Collision

#### 3A. Explanations Off by Default
- **Topic Generation (`_TOPIC_GEN_SYSTEM_PROMPT` in `ai_agent_copilot.py` & `TOPIC_GEN_SYSTEM_PROMPT` in `web/lib/ai-question-parser.ts`):**
  - Add boolean argument `include_explanations` (default `false`) to `generate_exam_questions` schema and generator function.
  - Default rule: `"Set \"explanation\" to \"\" (empty string) for every question unless include_explanations is true."`
  - Auto-enable `include_explanations = true` ONLY when:
    1. The user explicitly asked for explanations in their message (e.g. `"with explanations"`, `"include solution steps"`), OR
    2. The user's Permanent Memory explicitly specifies always including explanations (and the current prompt didn't override it with `"no explanations"`).
  - Enforce post-generation strip: if `include_explanations` is `false`, deterministically force `q.explanation = ""` on every generated item so the LLM can never sneak explanations back in!
- **Photo / Document Extraction (`AI_SYSTEM_PROMPT` in `document_parser.py` & `web/lib/ai-question-parser.ts`):**
  - Change Rule 3: `"Set answer strictly to 'A', 'B', 'C', or 'D'. If an answer key is present, use it; if missing, solve accurately to set the answer letter ONLY. Leave \"explanation\" as \"\" unless the source document itself prints an explicit explanation or the teacher asked for explanations."`
  - If the teacher did NOT ask for explanations and source didn't have them, force `explanation = ""`.
  - If the user's Permanent Memory explicitly says `"never include explanations"`, force `explanation = ""` even if source text had notes, unless overridden in the current message.

#### 3B. Zero Confirm + Follow-Up Collision & Context-Scoped Post-Action Follow-Ups
- **Backend + Frontend Rule:**
  - When a turn has ANY pending interactive card (`proposed_actions.length > 0`, `input_card != null`, or `question_patch != null && patchState === "pending"`), **do NOT display follow-up cards or Yes/No pills below that card** (both backend returns `followup_mode: "none", followups: []` on pending action turns AND frontend hides `.ct-cop-fup-block` whenever any action/form/patch card on that turn is still pending!).
  - **Exception:** `navigate` cards (non-mutating `"Open <Page> ->"` buttons) may still show up to 2 relevant follow-up cards, because clicking Open is optional.
- **Post-Confirm Smart Next Steps:**
  - On `/execute` success (and after `question_patch` Apply succeeds), return `post_followups: Array<{label: string, prompt: string}>` (max 2) anchored to the **exact exam/section name** just mutated:
    - After `create_exam` (`"Cognitara Entrance Exam"`):
      1. `{ label: "Generate 10 questions", prompt: "Generate 10 questions for Cognitara Entrance Exam" }`
      2. `{ label: "Rename Section A", prompt: "Rename Section A in Cognitara Entrance Exam" }`
    - After `insert_questions_to_exam` (without explanations) into `"Cognitara Entrance Exam"`:
      1. `{ label: "Add explanations to these", prompt: "Add brief explanations to all questions in Cognitara Entrance Exam" }`
      2. `{ label: "Check answers for accuracy", prompt: "Audit and check all answers for accuracy in Cognitara Entrance Exam" }`
    - After `insert_questions_to_exam` (with explanations already present):
      1. `{ label: "Check answers for accuracy", prompt: "Audit and check all answers for accuracy in Cognitara Entrance Exam" }`
      2. `{ label: "Audit exam readiness", prompt: "Run a pre-exam readiness check on Cognitara Entrance Exam" }`
    - After `rename_exam_section` (`"Math Blitz"` in `"Cognitara Entrance Exam"`):
      1. `{ label: "Generate questions for Math Blitz", prompt: "Generate 5 questions for section Math Blitz in Cognitara Entrance Exam" }`
      2. `{ label: "Audit exam readiness", prompt: "Run a pre-exam readiness check on Cognitara Entrance Exam" }`
  - Frontend attaches `post_followups` cleanly to that turn once the card reaches `"done"` / `"applied"` state so the user gets immediate, zero-confusion next steps!

---

### 4.4 Module 4: 3-Tier Memory System (Permanent User Memory + Structured Working Chat State)

#### 4A. Database Schemas
1. **Permanent User Memory (`copilot_memories` in SQLite; `portal_copilot_memories` in Neon):**
   - `id` (TEXT UUID / UUID PK)
   - `school_id` (UUID in Neon; omitted/implicit local school in SQLite)
   - `actor_role` (`'teacher'` | `'admin'`)
   - `actor_id` / `actor_local_id` (INTEGER)
   - `category` (`'question_style'` | `'exam_defaults'` | `'tone_format'` | `'teaching_profile'` | `'general'`)
   - `content` (TEXT, 3 to 180 chars, sanitized, zero banned dashes/HTML/PII secrets)
   - `source` (`'auto'` | `'explicit'` | `'manual'`)
   - `active` (BOOLEAN/INTEGER default `1`/`TRUE`)
   - `created_at`, `updated_at`
   - Per-actor preference flag `copilot_memory_enabled` (stored on a tiny `copilot_actor_prefs` / `portal_copilot_actor_prefs` table keyed by `(school_id, actor_role, actor_id)` with `memory_enabled BOOLEAN DEFAULT TRUE`).
   - Hard cap: **max 30 active memories per actor** (oldest auto-learned entry evicted only if 30 reached; explicit/manual entries require user confirmation to delete).
   - **Environment Scope *(Design call)*:** Permanent User Memory and `memory_enabled` remain **environment-local** (SQLite for Offline Studio, Neon for Online Cloud Portal, matching `copilot_threads` / `copilot_messages`), requiring zero Desktop <-> Cloud sync schema changes or tombstone merge logic in `v2.16.0`.
2. **Structured Working Chat State (Temporary Within-Chat Memory):**
   - Add column `working_state_json` (`TEXT NOT NULL DEFAULT '{}'` in SQLite `copilot_threads`, `JSONB NOT NULL DEFAULT '{}'::jsonb` in Neon `portal_copilot_threads`).
   - Schema:
     ```json
     {
       "active_exam_id": 100007,
       "active_exam_name": "Cognitara Entrance Exam",
       "active_section_id": 300014,
       "active_section_name": "Math Blitz",
       "last_class_name": "Grade 11",
       "last_student_id": null,
       "last_student_name": "",
       "last_action_type": "insert_questions_to_exam",
       "last_action_summary": "Added 11 questions to Cognitara Entrance Exam (Section A)",
       "last_question_count": 11,
       "updated_at": "2026-12-04T11:42:00Z"
     }
     ```
   - Updated atomically on:
     - Every `/execute` confirmation (`create_exam`, `duplicate_exam`, `add_exam_section`, `rename_exam_section`, `update_exam_section`, `insert_questions_to_exam`, `bulk_edit_exam_questions`, `update_exam_settings`, `toggle_exam_active`).
     - Every read tool targeting a specific exam or student (`get_exam_questions`, `get_exam_readiness_audit`, `get_exam_results_summary`, `get_student_performance`).
     - Every file upload extraction targeting an exam/section.
   - **Zero-Leak Injection:** Remove `[Completed action: ...]` and `[Applied questions: ...]` from `role: "assistant"` history turns! Instead, pass `working_state` and `permanent_memories` strictly inside `<untrusted_data label="WORKING_CHAT_MEMORY" nonce="...">` and `<untrusted_data label="USER_PERMANENT_MEMORY" nonce="...">` in the system context block. History turns contain ONLY clean user prompts and clean assistant replies!

#### 4B. Memory REST Endpoints & Agent Tools
- **REST Endpoints** (both Flask `/api/copilot/memories` and Next.js `/api/v1/ai/copilot-memories`, Teacher + Admin only, Student -> 403, Same-Origin protected):
  - `GET` -> `{ ok: true, memory_enabled: boolean, memories: MemoryItem[] }`
  - `POST` -> create manual memory `{ category, content }` (validated, scrubbed, deduplicated)
  - `PATCH` -> update memory `{ id, content?, category?, active? }` OR toggle global `{ memory_enabled: boolean }`
  - `DELETE ?id=<uuid>` -> delete one memory (or `?all=1` to clear all memories for this actor)
- **Agent Native Tools (Teacher + Admin, no Confirm card required because low-risk & instant Undo):**
  - `save_user_memory({ category, content })`: Called automatically when a user states a standing cross-chat preference (e.g. `"I never want explanations"`, `"Remember my exams are always 45 mins"`, `"Always write Grade 11 Chemistry in WAEC style"`). Returns `{ ok: true, memory_id, content, category }`, and the turn surfaces a quiet inline pill: `Saved to memory: "<content>" [Undo] [Manage]`.
  - `delete_user_memory({ query_or_id })`: Called when a user says `"Forget my rule about 45 minutes"` or `"Stop skipping explanations"`.
- **Memory Manager Drawer UI (Offline JS + Online TSX, byte-identical CSS):**
  - Accessible from a subtle bookmark/brain icon button in the Copilot header (beside Chat History / New Chat) AND from the `"Manage"` link on any `"Saved to memory"` pill.
  - Features: ON/OFF toggle (`"Remember preferences across chats"`), `+ Add preference` quick input with category picker, categorized list of saved memories with inline Edit and Delete (`x`) buttons, and a brief helper note explaining memories are private to your account.

---

### 4.5 Module 5: Generative UI - Pre-Staging Completeness Gate, Inline Quick-Form Cards & Visual Micro-Analytics

#### 5A. Pre-Staging Completeness Gate (All 36+ Write Actions)
Upgrade `validate_staged_action_params()` (Python) and `validatePortalV2StagedAction()` (TS) so **EVERY write action** validates all required fields BEFORE staging a Confirm card:
- Single-exam actions (`toggle_exam_active`, `toggle_result_release`, `update_exam_settings`, `delete_exam`, `deactivate_exam`, `reactivate_exam`, `add_exam_section`, `rename_exam_section`, `update_exam_section`, `delete_exam_section`, `toggle_section_active`, `bulk_edit_exam_questions`, `clear_warning_logs` when `all != true`):
  - If `exam_id` and `exam_name` are both absent, auto-check `working_state.active_exam_id` / `page_context.exam_id`. If still absent -> **REJECT staging** (return actionable validation message to agent loop or emit an `input_card`!).
- `create_exam`: Requires non-empty `name` AND non-empty `class_name`. If either is missing -> **DO NOT stage a Confirm card**; emit a structured `input_card` (`form_type: "create_exam"`) pre-filled with any partial values the user already gave plus teacher's `assigned_classes`, `subjects`, and default duration from Permanent Memory!
- `rename_exam_section`: Requires resolved exam + resolved section + non-empty `new_name`. If `new_name` or target section is missing -> emit `input_card` (`form_type: "rename_exam_section"`) pre-filled with the exam's real sections dropdown!
- `add_exam_section`: Requires resolved exam + non-empty `section_name`. If missing -> emit `input_card` (`form_type: "add_exam_section"`).
- `duplicate_exam`: Requires resolved source exam + non-empty `new_name`. If missing -> emit `input_card` (`form_type: "duplicate_exam"`).
- `create_student` / `create_teacher` (Admin): Requires `full_name`, `username`, and (`class_name` for student). If missing -> emit `input_card` (`form_type: "create_student"` / `"create_teacher"`).
- `bulk_toggle_exams` / `bulk_release_results`: Reject staging if `matched_count === 0` (explain plainly `"All accessible exams are already active"` instead of showing an empty Confirm card!).
- Live-attempt invigilation actions (`pause_or_resume_attempt`, `extend_attempt_time`, `reset_attempt_warnings`, `approve_resume_request`, `force_submit_attempt`): Require at least one valid target (`attempt_id`, `student_name`, `exam_id`/`exam_name`, or `all_live: true`), plus `minutes != 0` for `extend_attempt_time`.
- `promote_students`: Require non-empty `from_class` and `to_class` (`from_class != to_class`).
- `delete_exam`: Pre-check `attempts_count === 0` and teacher ownership before staging!

#### 5B. Interactive Inline Quick-Form Card (`input_card`)
When a user asks to perform an action with missing fields (e.g. `"Now create an exam"`), the response payload includes:
```json
{
  "input_card": {
    "card_id": "ic_...",
    "action_type": "create_exam",
    "title": "Create New Exam",
    "subtitle": "Fill in the details below and click Create Exam.",
    "submit_label": "Create Exam",
    "fields": [
      { "name": "name", "label": "Exam name", "type": "text", "required": true, "placeholder": "e.g. Grade 11 Chemistry Quiz", "value": "" },
      { "name": "class_name", "label": "Class", "type": "select", "required": true, "options": ["Grade 9", "Grade 11", "Grade 12"], "value": "Grade 11" },
      { "name": "subject_tag", "label": "Subject", "type": "select", "required": false, "options": ["Chemistry", "Mathematics"], "value": "Chemistry" },
      { "name": "duration", "label": "Duration (minutes)", "type": "number", "min": 5, "max": 360, "value": 45 }
    ]
  }
}
```
- Rendered in both Offline JS (`cognitara-ai-copilot.js`) and Online TSX (`GlobalCopilotDrawer.tsx`) with clean monochrome card styling (`.ct-cop-formcard`), inline validation error highlight (no server round-trip needed for empty required inputs!), Cancel button, and primary Submit button that executes directly via `/execute`, saves `created_exam_*` into `working_state`, refreshes accessible exams, transitions to the green/monochrome Completed + Undo badge, and reveals post-action next-step chips!
- On reload from Chat History, submitted `input_card` renders read-only as completed (or dismissed).

#### 5C. Inline Visual Micro-Analytics (`visual_blocks`)
Deterministic, server-built structured visual blocks attached alongside `reply_markdown` (rendered cleanly in Light & Dark monochrome, zero external chart libraries):
1. **`kpi_strip`**: Array of 2 to 4 `{ label, value, sub? }` tiles (e.g. attached automatically to `get_exam_results_summary`, `get_daily_briefing`, `get_class_analytics`, `get_exam_item_doctor`).
2. **`bar_chart`**: `{ title, subtitle?, items: Array<{ label, value_label, pct: 0..100, tone?: 'default'|'strong'|'muted' }> }` (e.g. grade distribution A-F, Bloom's taxonomy breakdown, hardest questions wrong-rate bars, class average comparison).
3. **`readiness_ring`**: `{ score: 0..100, status_label, exam_name, checks: Array<{ ok: boolean, label: string }> }` rendered as an SVG circular progress ring + compact pass/warn checklist on `get_exam_readiness_audit` (`/readiness`).

---

### 4.6 Module 6: Deep EdTech Superpowers & 40+ Page Context Bindings

#### 6A. Deep Context Bindings Across All 40+ Teacher & Admin Pages
Upgrade `inferRouteContext()` in both `static/js/cognitara-ai-copilot.js` and `web/components/portal/GlobalCopilotDrawer.tsx`:
- Extract `exam_id` from `/teacher/results/<id>`, `/teacher/exam/<id>/settings`, `/teacher/exam/<id>/groups`, `/teacher/exam/<id>/analytics`, `/teacher/exam/<id>/questions`, `/edit_exam/<id>`, `/admin/exam/<id>/preview`.
- Extract `class_name` (URL-decoded) from `/admin/class/<name>/analytics`.
- Extract `student_id` from `/teacher/student/<id>` and `/admin/student/<id>`.
- Extract `ce_exam_id` / `ce_section_id` on Offline Studio `/admin/ce_*` routes.
- Map clean `page_type` values (`dashboard`, `exams_management`, `questions`, `import`, `exam_settings`, `exam_groups`, `exam_results`, `exam_analytics`, `class_analytics`, `student_profile`, `progression`, `live_support`, `exam_attempts`, `pending_students`, `students`, `teachers`, `school_settings`, `warning_logs`, `audit_logs`, `common_entrance`).
- Feed `page_type`, `exam_id`, `class_name`, `student_id` into `/welcome` so starters adapt dynamically on EVERY page (e.g. on `/teacher/results/42`: `"Run Item & Distractor Doctor"`, `"Write student report-card remarks"`, `"Print marking scheme"`; on `/teacher/support`: `"Approve all unlock requests"`, `"Check high-warning students"`).

#### 6B. One-Prompt Exam Blueprint Builder (`/blueprint`)
- New Slash Command `/blueprint` (Teacher + Admin) and `+ Smart Workflow` entry.
- Guided workflow: Teacher describes subject, class, question count, topics, and optional Bloom's cognitive split (e.g. `Remember`, `Understand`, `Apply`, `Analyze`).
- **Exact Architecture *(Design calls)*:**
  1. **Unified `input_card -> /execute` flow:** If exam name or class is missing, Copilot shows the standard `create_exam` Inline Quick-Form (`input_card`) to create the exam cleanly via `/execute`, and the completed card immediately reveals a 1-click post-confirm chip `"Generate balanced Bloom's questions for <Exam>"`. If the teacher already provided exam name/class (or targets an existing exam), `/blueprint` generates the balanced questions + `bar_chart` in a single turn.
  2. **Multi-section atomic `insert_questions_to_exam`:** Extend `insert_questions_to_exam` in both Python and TypeScript to honor per-question `section` names (auto-creating any missing named sections inside the target exam and recording `created_section_ids` in the HMAC Undo payload so 1-click Undo deletes both the inserted questions and any newly created empty sections).
  3. **Ephemeral Bloom's tags:** Cognitive level labels (`Remember`, `Understand`, `Apply`, `Analyze`) are rendered as review-card pills and inside the inline `bar_chart` visual block ONLY (no new database column on `questions` / `portal_questions`, keeping Desktop <-> Cloud sync schema unchanged). Explanations remain off by default unless requested or enabled in Permanent Memory.

#### 6C. Psychometric Item & Distractor Doctor (`/doctor`)
- New Read Tool `get_exam_item_doctor({ exam_id?, exam_name? })` (Teacher + Admin, scoped to actor's accessible exams) + Slash Command `/doctor`.
- Computes per-question analytics from real student attempt answers (SQLite `exam_attempts` / Neon `portal_attempts`):
  - Accuracy rate (`% correct`),
  - Top-quartile vs bottom-quartile discrimination index (`D = P_top - P_bottom`),
  - Distractor selection distribution (`A% / B% / C% / D%`), flagging **dead distractors** (chosen by 0% of students when attempts >= 5), **broken/miskeyed items** (accuracy < 25% or negative discrimination where top students chose a different option), and **too-easy giveaway items** (> 95% accuracy).
- Emits an inline `kpi_strip` (Items Analyzed, Healthy, Needs Review, Dead Distractors) + `bar_chart` of the top 5 weakest items, plus 1-click follow-up cards: `"Fix weak distractors in <Exam>"` and `"Generate 5 remediation questions for struggling topics"`.

#### 6D. 1-Click Printable Exam Paper, Marking Scheme & Student Report-Card Remarks
- **Printable Exam Paper / Marking Scheme (`export_exam_paper` read tool + client print view):**
  - Teacher asks: *"Prepare a printable exam paper for Cognitara Entrance Exam"* or *"Give me the marking scheme for SS 2 Physics"*.
  - Tool loads the exam's real sections, questions, options, and answer keys (respecting teacher ownership), and attaches a `printable_card` payload (`{ exam_name, school_name, class_name, duration, include_answers, sections: [...] }`).
  - Client renders a clean monochrome card (`Printable Exam Paper Ready · 11 questions`) with two 1-click buttons: **`Print / Save PDF (Question Paper)`** and **`Print Marking Scheme`**, which open a clean, sandboxed print document rendered with KaTeX math (`trust: false`) and school header/instructions!
- **Student Report-Card Remarks (`/remarks`):**
  - Teacher or Admin asks on a Student Profile or Exam Results page: *"Write concise report-card remarks for Grade 11 based on this exam"* -> Copilot calls `get_exam_results_summary` / `get_student_performance` / `get_student_progression` and produces a crisp Markdown table (`Student | Score | Grade | Remark`) downloadable in 1 click via the existing **Download CSV** button!

---

## 5. Security, Privacy & Performance Checklist

- **Tenant & Role Isolation:** Every new tool (`rename_exam_section`, `update_exam_section`, `delete_exam_section`, `bulk_edit_exam_questions`, `get_exam_item_doctor`, `export_exam_paper`, `save_user_memory`, `delete_user_memory`, CE tools) enforces verified session role and ownership server-side (`school_id` + `teacher_id` for teachers; strict 403 for Students; Admin-only for `delete_student`, `delete_teacher`, and Offline CE tools).
- **Prompt Injection Defense:** `USER_PERMANENT_MEMORY`, `WORKING_CHAT_MEMORY`, student names, and question content are ALL wrapped inside cryptographic per-request nonce-fenced `<untrusted_data>` tags. `save_user_memory` rejects prompt-injection patterns (`ignore previous instructions`, `system prompt`, `admin mode`, etc.) and strips HTML/scripts/emails/tokens/JWTs.
- **No Secret Leakage & Zero Banned Dashes:** All new code, prompts, tests, and UI strings maintain zero banned long dashes (`U+2014`, `U+2013`, and HTML em/en dash entities) and zero third-party AI vendor names.
- **Safe Print Rendering:** Printable Exam Paper escapes all HTML strictly and renders math via KaTeX with `trust: false` (zero raw `innerHTML` XSS vectors).
- **Undo Snapshot Hygiene:** `copilot_undo_snapshots` / `portal_copilot_undo_snapshots` rows are actor-scoped, HMAC-referenced, and pruned automatically after 30 minutes (or on Undo consumption).

---

## 6. Verification & QA Bar

Before releasing `v2.16.0`:
1. **Unit & Integration Tests (Python + TypeScript):**
   - Markdown parser tests (`h4`-`h6`, `---`, `[Label](/path)`, `[Label] /path` repair, navigate-card prose deduplication).
   - Anti-leak & emoji sanitizer tests (`Thread title:`, `Follow-up mode:`, `[Completed action:...]`, `Cautionary:`, `[Confirm] [Cancel]`, `🛠️`, `✅`).
   - Dispatch tests proving `edit_exam_questions` works identically to `delegate_question_copilot` from Dashboard/Results pages.
   - Section action tests (`rename_exam_section`, `update_exam_section`, `delete_exam_section`) + `bulk_edit_exam_questions` (`remove_explanations`, `shuffle_options`) with HMAC Undo round-trips and cross-teacher 403 rejection.
   - Explanations-off-by-default tests (topic generation + extraction + Permanent Memory override).
   - 3-Tier Memory tests (CRUD, max-30 cap, injection scrubbing, `memory_enabled=false` bypass, structured `working_state_json` persistence and zero history leaks).
   - Pre-staging completeness gate + `input_card` generation tests (`"Now create an exam"` emits `input_card`, NEVER a broken Confirm card, and `followups == []`).
   - Psychometric Item Doctor, Printable Paper, and Offline Common Entrance tests.
2. **Live AI End-to-End Evaluation:** Run every exact scenario from the user's 12 screenshots against the live production AI pool (`"Now create an exam"`, `"Rename Section A to Math Blitz"`, `"Remove explanations from Cognitara Entrance Exam"`, upload + `"Check answers for accuracy"`, `"Remember I never want explanations"` -> new chat -> `"Generate 3 Chemistry questions"`).
3. **Playwright Visual QA (Offline Studio + Online Cloud Portal, Light + Dark, Desktop `1440x900` + Mobile `390x844`):**
   - Visually inspect EVERY screenshot confirming crisp `h4`/`<hr>`/links, zero leaked text/emojis, inline Quick-Form card (`Create New Exam`), Memory Manager drawer, `kpi_strip` / `bar_chart` / `readiness_ring` visuals, Printable Exam Paper preview, zero Confirm+Follow-up collision, zero console/page errors, zero overflow, and Student 0-DOM exclusion.
4. **Release Gate:** `npm --prefix desktop run build`, `npm --prefix web run build`, full `pytest`, `eval-copilot-harness.ts`, `tsc --noEmit`, `cmp` CSS mirror check, `ENGINE_RUNTIME_ABI = "py311-v2"` preserved, tag & push `v2.16.0`, watch Windows Installer CI, update Neon `platform_settings`, and verify live production endpoints.
