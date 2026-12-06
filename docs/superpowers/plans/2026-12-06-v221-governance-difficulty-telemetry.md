# CogniTara v2.21.0 Implementation Plan: Governance, Balanced Difficulty, Course Catalog & Automatic Usage Intelligence

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver all 6 pillars of the approved CogniTara `v2.21.0` upgrade across Offline Desktop Studio (Flask/SQLite), Online Cloud Portal (Next.js/Postgres), Bidirectional Sync, Developer HQ (`/hq`), and Admin + Teacher Copilots.

**Architecture:** Build shared, deterministic Python + TypeScript core engines (`question_balancer`, `subject_catalog`, `usage_telemetry`, and centralized RBAC helpers) backed by idempotent LWW + soft-delete (`deleted_at`) SQLite/Postgres schemas, then wire Offline UI/routes, Online UI/APIs, bidirectional sync, Developer HQ telemetry, and full Admin/Teacher Copilot tooling across 8 independently tested tasks.

**Tech Stack:** Python 3.11+ / Flask / SQLite (`cognitara/`), Next.js App Router / TypeScript / Neon Postgres (`web/`), Electron + Rust Win32 updater (`desktop/`), pytest + Playwright + Vitest/tsx.

**Spec:** [2026-12-06-v221-governance-difficulty-telemetry-design.md](file:///home/antigravity/Emmaco08/cognitarapp/docs/superpowers/specs/2026-12-06-v221-governance-difficulty-telemetry-design.md)

## Global Constraints

- All modified/created `.py` files must parse cleanly under Python 3.11 (`ast.parse(..., feature_version=(3, 11))`).
- Preserve `ENGINE_RUNTIME_ABI = "py311-v2"` in `desktop/scripts/after-pack.cjs` (do not alter frozen binary dependencies).
- Zero banned long dashes (`U+2014`, `U+2013`, `&mdash;`, `&ndash;`) and zero external AI vendor names in UI copy, changelogs, release notes, Copilot replies, or telemetry reports.
- Every SQLite (`cognitara/database/`) and Postgres (`web/lib/portal-schema.ts`, `web/db/schema.sql`) migration must be 100% idempotent on both fresh and pre-existing databases.
- Student-facing exam templates (`exam_page_new.html`, `ce_exam_page.html`) and student exam APIs must NEVER select or serialize the `difficulty` field.
- Usage telemetry rollups sent to Cloud / Developer HQ (`/hq`) must NEVER contain student names, usernames, exam content, or raw PII URLs.

## Review Focus

1. **Sync tombstone preservation:** Revoking a CE teacher permission or removing an exam collaborator online must set `deleted_at` and update `updated_at` so a subsequent Desktop Studio sync never resurrects the revoked access (pinned in Task 6).
2. **Student difficulty isolation & `randomize=0` order preservation:** Regular and CE student exam payloads/HTML must never leak `difficulty`, and sections with `randomize = 0` must keep exact `display_order` even when exam `difficulty_balance_mode = 'balanced_auto'` (pinned in Task 2).
3. **Exam-scoped CE `full_access` isolation:** A teacher with `full_access` scoped to CE Exam A must be rejected (`403`) on CE Exam B, `/admin/ce_settings/update`, and cross-exam bulk routes/Copilot actions (pinned in Task 4 and Task 7).
4. **Teacher student registration collisions & class restrictions:** Duplicate case-insensitive usernames across both `students` and `pending_registrations`, unregistered/unassigned classes, and `disabled` mode bypass attempts must all fail cleanly (pinned in Task 5).
5. **Subject merge & archived subject resilience:** Merging `"Maths"` into `"Mathematics"` must relink all exams cleanly, and editing an existing exam whose subject was later archived must keep that subject selectable as `(Archived)` without failing validation (pinned in Task 3).

---

### Task 1: Dual-Stack Database Schemas, Idempotent Migrations & Subject Auto-Backfill

**Files:**
- Modify: `cognitara/database/bootstrap.py`
- Modify: `cognitara/database/initialization.py`
- Modify: `cognitara/services/legacy_db_import.py`
- Modify: `web/lib/portal-schema.ts`
- Modify: `web/db/schema.sql`
- Test: `tests/test_v221_schemas_and_rbac.py`

**Interfaces:**
- Consumes: `ensure_core_database_initialized(db_path)` in `cognitara/database/initialization.py`; `ensurePortalAuthoringSchema()` in `web/lib/portal-schema.ts`.
- Produces:
  - SQLite tables: `ce_teacher_permissions`, `exam_collaborators`, `subjects`, `usage_feature_daily`.
  - SQLite columns: `school_settings.teacher_student_registration_mode`, `pending_registrations.registered_by_role/registered_by_teacher_id/registered_by_name/updated_at`, `students.registered_by_role/registered_by_teacher_id/registered_by_name/updated_at`, `questions.difficulty`, `ce_questions.difficulty`, `exams.difficulty_balance_mode/difficulty_mix_easy/difficulty_mix_medium/difficulty_mix_hard/subject_id`, `ce_exams.difficulty_balance_mode/difficulty_mix_easy/difficulty_mix_medium/difficulty_mix_hard`.
  - Postgres tables (`portal_ce_teacher_permissions`, `portal_exam_collaborators`, `portal_subjects`, `portal_usage_feature_daily`) and matching columns on `portal_school_settings`, `portal_students`, `portal_questions`, `portal_ce_questions`, `portal_exams`, `portal_ce_exams`.
  - Helper `backfill_school_subjects(conn)` in `cognitara/database/initialization.py` (auto-imports distinct `exams.subject_tag`, backfills `exams.subject_id`, seeds `"General"` when empty).

- [ ] **Step 1: Write failing tests in `tests/test_v221_schemas_and_rbac.py`**
  - Verify fresh DB initialization creates all 4 new SQLite tables with `sync_uid` / `deleted_at` / `source_instance_id` columns and all new columns on existing tables.
  - Verify upgrading a legacy DB containing exams with `subject_tag = 'Physics'` and `'Further Maths'` auto-populates `subjects`, links `exams.subject_id`, and stays idempotent on repeat runs.
  - Verify `web/lib/portal-schema.ts` and `web/db/schema.sql` declare all 4 matching Postgres tables and `source_instance_id` PK on `portal_usage_feature_daily`.
- [ ] **Step 2: Run test to verify RED**
  - Run: `COGNITARA_TESTING_BYPASS_LICENSE=1 pytest tests/test_v221_schemas_and_rbac.py -v`
  - Expected: FAIL (`no such table: subjects` / missing columns).
- [ ] **Step 3: Implement SQLite & Postgres migrations + `backfill_school_subjects(conn)`**
  - Update `cognitara/database/bootstrap.py`, `cognitara/database/initialization.py`, `cognitara/services/legacy_db_import.py` (invoke `backfill_school_subjects(conn)` post-import), `web/lib/portal-schema.ts`, and `web/db/schema.sql`.
- [ ] **Step 4: Run tests to verify GREEN**
  - Run: `COGNITARA_TESTING_BYPASS_LICENSE=1 pytest tests/test_v221_schemas_and_rbac.py -v`
  - Expected: PASS.
- [ ] **Step 5: Commit**
  - Commit message: `feat(db): add v2.21.0 governance, difficulty, subject catalog, and telemetry schemas`

---

### Task 2: Balanced Question Difficulty Algorithm (Python + TypeScript) & Exam Integration

**Files:**
- Create: `cognitara/services/question_balancer.py`
- Create: `web/lib/question-balancer.ts`
- Modify: `cognitara/routes/examinations/regular.py`
- Modify: `cognitara/routes/student.py`
- Modify: `web/app/api/v1/portal/student/exams/[examId]/start/route.ts`
- Modify: `cognitara/routes/teacher.py`
- Modify: `cognitara/routes/admin/common_entrance.py`
- Modify: `cognitara/services/document_parser.py`
- Modify: `web/lib/document-parser.ts`
- Modify: `web/app/api/v1/portal/exams/[examId]/route.ts`
- Modify: `web/app/api/v1/portal/exams/[examId]/questions/route.ts`
- Modify: `web/app/api/v1/portal/exams/[examId]/questions/bulk/route.ts`
- Modify: `templates/exam_questions.html`, `templates/exam_edit_question.html`, `templates/teacher_exam_settings.html`, `templates/exam_settings.html`, `templates/ce_questions.html`, `templates/ce_edit_question.html`, `templates/ce_exam_settings.html`
- Modify: `web/components/portal/OfflineQuestionComposerModal.tsx`, `web/components/portal/QuestionAuthorModal.tsx`, `web/app/p-host/teacher/exam/[examId]/questions/page.tsx`, `web/app/p-host/teacher/exam/[examId]/settings/page.tsx`
- Test: `tests/test_v221_difficulty_balancer.py`

**Interfaces:**
- Consumes: `questions.difficulty`, `ce_questions.difficulty`, `exams.difficulty_balance_mode/difficulty_mix_*`, `ce_exams.difficulty_balance_mode/difficulty_mix_*` from Task 1.
- Produces:
  - `normalize_difficulty(raw: str | None) -> Literal["easy", "medium", "hard"]`
  - `select_balanced_section_items(normal_items, mandatory_items, target_count, balance_mode="balanced_auto", mix=(30, 50, 20), randomize=True, rng=None) -> tuple[list, dict]` in `cognitara/services/question_balancer.py`
  - `preview_section_difficulty_balance(questions, target_count, balance_mode="balanced_auto", mix=(30, 50, 20)) -> dict` in `cognitara/services/question_balancer.py`
  - Exact TypeScript mirrors `normalizeDifficulty`, `selectBalancedSectionItems`, `previewSectionDifficultyBalance` in `web/lib/question-balancer.ts`.

- [ ] **Step 1: Write failing tests in `tests/test_v221_difficulty_balancer.py`**
  - Test `balanced_auto` across 50 simulated student seeds on a 30-question pool (9E/15M/6H, `questions_to_show=10`): every single student receives exactly 3E / 5M / 2H (zero variance in tier counts) while receiving varied question IDs and smooth anti-clustered pacing (first question never Hard when Easy/Medium exist).
  - Test `custom_mix` (e.g. `20/50/30`), nearest-tier deficit fallback (Hard short -> spills to Medium first, then Easy), atomic comprehension/sequence groups (including groups containing a mandatory question staying unsplit), and `randomize=0` preserving exact `display_order` even under `balanced_auto`.
  - Test **Review Focus #2 (Strict Student Isolation):** Render offline regular exam (`regular.py`), offline CE exam (`student.py` / `ce_exam_page`), and inspect online `start/route.ts` SQL projection to confirm `difficulty` NEVER appears in student HTML or JSON responses.
  - Execute `npx tsx` check comparing `web/lib/question-balancer.ts` outputs against Python for identical seeded inputs.
- [ ] **Step 2: Run test to verify RED**
  - Run: `COGNITARA_TESTING_BYPASS_LICENSE=1 pytest tests/test_v221_difficulty_balancer.py -v`
  - Expected: FAIL (`ModuleNotFoundError: No module named 'cognitara.services.question_balancer'`).
- [ ] **Step 3: Implement `question_balancer.py`, `question-balancer.ts`, exam delivery wiring, and teacher/CE difficulty UI**
  - Implement Hamilton apportionment, deficit redistribution, atomic group handling, and Bresenham anti-clustering interleaving in both languages.
  - Wire into `regular.py`, `student.py`, `start/route.ts`, question CRUD/bulk/document importers, and teacher/CE question & settings views with live Fairness Preview bars.
- [ ] **Step 4: Run tests to verify GREEN**
  - Run: `COGNITARA_TESTING_BYPASS_LICENSE=1 pytest tests/test_v221_difficulty_balancer.py -v`
  - Expected: PASS.
- [ ] **Step 5: Commit**
  - Commit message: `feat(exams): add teacher-only balanced difficulty algorithm and Fairness Preview`

---

### Task 3: Admin Course / Subject Catalog Registry & Strict Teacher Picker

**Files:**
- Create: `cognitara/services/subject_service.py`
- Create: `web/lib/subject-catalog.ts`
- Create: `web/app/api/v1/portal/subjects/route.ts`
- Modify: `cognitara/routes/admin/settings.py`, `cognitara/routes/admin/results.py`, `cognitara/routes/teacher.py`
- Modify: `web/app/api/v1/portal/exams/route.ts`, `web/app/api/v1/portal/exams/[examId]/route.ts`, `web/app/api/v1/portal/analytics/route.ts`
- Modify: `templates/admin_school_settings.html`, `templates/teacher_create_exam.html`, `templates/teacher_add_exam.html`, `templates/teacher_exam_settings.html`, `templates/exam_settings.html`, `templates/import_exam.html`, `templates/admin_school_analytics.html`
- Modify: `web/app/p-host/admin/school-settings/page.tsx`, `web/app/p-host/teacher/create-exam/page.tsx`, `web/app/p-host/teacher/exam/[examId]/settings/page.tsx`, `web/app/p-host/teacher/import-exam/page.tsx`, `web/app/p-host/admin/school-analytics/page.tsx`
- Test: `tests/test_v221_subject_catalog.py`

**Interfaces:**
- Consumes: `subjects` / `portal_subjects` and `exams.subject_id` from Task 1.
- Produces:
  - `STANDARD_SCHOOL_SUBJECTS`, `list_subjects(conn, include_inactive=False)`, `resolve_registered_subject(conn, raw_value, allow_archived_id=None)`, `create_subject(conn, name, code="", department="General")`, `update_subject(conn, subject_id, ...)`, `merge_subjects(conn, source_id, target_id)`, `archive_or_delete_subject(conn, subject_id)`, `seed_standard_subjects(conn)` in `cognitara/services/subject_service.py`.
  - Exact TypeScript mirrors in `web/lib/subject-catalog.ts` and REST endpoints `GET/POST/PATCH/DELETE /api/v1/portal/subjects`.

- [ ] **Step 1: Write failing tests in `tests/test_v221_subject_catalog.py`**
  - Test Admin CRUD, `seed_standard_subjects` (20 canonical subjects across departments), case-insensitive/code resolution (`"MTH"` -> `"Mathematics"`), strict `400` rejection of unregistered subject on manual teacher exam create/edit, and **Review Focus #5**: merging `"Maths"` into `"Mathematics"` relinks all exams and soft-deletes `"Maths"`; editing an existing exam whose subject was archived keeps it valid with `allow_archived_id`.
  - Test Department performance rollup & unassessed registered subjects list in school analytics.
- [ ] **Step 2: Run test to verify RED**
  - Run: `COGNITARA_TESTING_BYPASS_LICENSE=1 pytest tests/test_v221_subject_catalog.py -v`
  - Expected: FAIL (`ModuleNotFoundError: No module named 'cognitara.services.subject_service'`).
- [ ] **Step 3: Implement subject service, Admin Registry UI, Teacher dropdown pickers, and Department analytics**
  - Wire Offline + Online admin management UI (Add, Rename, Department, Toggle Active, Merge Aliases, Seed Standard Catalog) and replace all teacher free-text subject inputs with registered catalog selectors.
- [ ] **Step 4: Run tests to verify GREEN**
  - Run: `COGNITARA_TESTING_BYPASS_LICENSE=1 pytest tests/test_v221_subject_catalog.py -v`
  - Expected: PASS.
- [ ] **Step 5: Commit**
  - Commit message: `feat(subjects): add Admin course/subject catalog registry and structured teacher pickers`

---

### Task 4: Common Entrance Teacher Delegation & Exam Handover / Co-Teacher Access

**Files:**
- Modify: `cognitara/security/permissions.py`
- Modify: `web/lib/portal-auth.ts`
- Modify: `cognitara/routes/admin/common_entrance.py`, `cognitara/routes/admin/exams.py`, `cognitara/routes/admin/users.py`, `cognitara/routes/teacher.py`
- Create: `templates/teacher_common_entrance.html`
- Modify: `templates/_ct_shell.html`, `templates/admin_common_entrance.html`, `templates/admin_exams_management.html`, `templates/admin_teachers.html`, `templates/teacher_dashboard.html`, `templates/teacher_exams_management.html`
- Modify: `web/app/api/v1/portal/common-entrance/route.ts`, `web/app/api/v1/portal/exams/route.ts`, `web/app/api/v1/portal/exams/[examId]/route.ts`, `web/app/api/v1/portal/exams/[examId]/questions/route.ts`, `web/app/api/v1/portal/exams/[examId]/questions/bulk/route.ts`, `web/app/api/v1/portal/results/route.ts`, `web/app/api/v1/portal/control/route.ts`
- Create: `web/app/p-host/teacher/common-entrance/page.tsx`
- Modify: `web/components/portal/OfflineShell.tsx`, `web/app/p-host/admin/common-entrance/page.tsx`, `web/app/p-host/admin/exams-management/page.tsx`, `web/app/p-host/admin/teachers/page.tsx`, `web/app/p-host/teacher/page.tsx`, `web/app/p-host/teacher/exams-management/page.tsx`
- Test: `tests/test_v221_ce_delegation_and_handover.py`

**Interfaces:**
- Consumes: `ce_teacher_permissions`, `exam_collaborators` (and Postgres `portal_*` equivalents) from Task 1.
- Produces:
  - Python (`cognitara/security/permissions.py`): `get_teacher_ce_permission(conn, teacher_id, ce_exam_id=None) -> str | None`, `get_teacher_ce_grants(conn, teacher_id) -> list[dict]`, `has_ce_access(conn, min_level, exam_id=None, require_global=False) -> bool`, `require_ce_access(min_level, exam_param=None, section_param=None, question_param=None, group_param=None, attempt_param=None, require_global=False)`, `teacher_exam_access(conn, teacher_id, exam_id) -> Literal["owner", "co_teacher", "editor"] | None`, `get_accessible_exam_ids(conn, teacher_id, min_role="editor") -> list[int]`.
  - TypeScript (`web/lib/portal-auth.ts`): `resolvePortalCeAccess(sql, session, minLevel, examLocalId?, requireGlobal?)`, `getTeacherExamAccess(sql, schoolId, teacherLocalId, examLocalId)`.

- [ ] **Step 1: Write failing tests in `tests/test_v221_ce_delegation_and_handover.py`**
  - Test all 3 CE tiers (`questions_only`, `exam_manager`, `full_access`) plus global vs exam-scoped precedence.
  - Test **Review Focus #3:** Teacher with `full_access` scoped to CE Exam #1 succeeds on CE Exam #1 applicant approvals, but receives `403` on CE Exam #2, `/admin/ce_settings/update`, and `/admin/ce_pause_all_exams`. Teacher with `questions_only` can add/edit CE questions but receives `403` on CE exam settings & approvals.
  - Test Admin single-exam transfer, departing-teacher bulk `"Handover All Exams"`, and `exam_collaborators`: `co_teacher` can edit, toggle `active`, monitor live attempts, and view results (blocked on `delete_exam`); `editor` can add/edit questions & non-activation settings (blocked on toggling `active`, live support, results, and delete); unassigned `teacher_id IS NULL` returns `None` for teachers; teachers cannot call transfer/share endpoints (`401`/`403`).
- [ ] **Step 2: Run test to verify RED**
  - Run: `COGNITARA_TESTING_BYPASS_LICENSE=1 pytest tests/test_v221_ce_delegation_and_handover.py -v`
  - Expected: FAIL (`ImportError: cannot import name 'get_teacher_ce_permission'`).
- [ ] **Step 3: Implement centralized RBAC helpers, CE Staff Delegation + Teacher CE Workspace, and Exam Handover / Co-Teacher UI + APIs**
  - Extend Online `/api/v1/portal/common-entrance` with edit question, edit CE exam settings, delete candidate, summary analytics, and CE teacher delegation actions; build `/teacher/common-entrance` & `/p-host/teacher/common-entrance`; wire Admin Transfer/Share & Handover modals across Offline + Online.
- [ ] **Step 4: Run tests to verify GREEN**
  - Run: `COGNITARA_TESTING_BYPASS_LICENSE=1 pytest tests/test_v221_ce_delegation_and_handover.py -v`
  - Expected: PASS.
- [ ] **Step 5: Commit**
  - Commit message: `feat(governance): add tiered CE teacher delegation and exam handover/co-teacher controls`

---

### Task 5: Admin-Controlled Teacher Student Registration Policy (Offline + Online)

**Files:**
- Modify: `cognitara/routes/admin/settings.py`, `cognitara/routes/admin/users.py`, `cognitara/routes/teacher.py`
- Create: `templates/teacher_add_student.html`
- Modify: `templates/_ct_shell.html`, `templates/admin_school_settings.html`, `templates/pending_students.html`, `templates/admin_students.html`, `templates/teacher_dashboard.html`
- Modify: `web/app/api/v1/portal/settings/route.ts`, `web/app/api/v1/portal/roster/route.ts`
- Create: `web/app/api/v1/portal/teacher/students/route.ts`
- Create: `web/app/p-host/teacher/add-student/page.tsx`
- Modify: `web/components/portal/OfflineShell.tsx`, `web/app/p-host/admin/school-settings/page.tsx`, `web/app/p-host/admin/pending-students/page.tsx`, `web/app/p-host/admin/students/page.tsx`, `web/app/p-host/teacher/page.tsx`
- Test: `tests/test_v221_teacher_student_registration.py`

**Interfaces:**
- Consumes: `school_settings.teacher_student_registration_mode` and `registered_by_*` columns from Task 1.
- Produces:
  - `get_teacher_student_reg_mode(conn) -> Literal["disabled", "pending_approval", "direct_approve"]` and `register_student_as_teacher(conn, teacher_row, payload) -> dict` in `cognitara/routes/teacher.py` (or dedicated helper `cognitara/services/teacher_enrollment.py` consumed by both routes and Teacher Copilot in Task 7).
  - Online API `GET/POST /api/v1/portal/teacher/students` enforcing `portal_school_settings.teacher_student_registration_mode`.

- [ ] **Step 1: Write failing tests in `tests/test_v221_teacher_student_registration.py`**
  - Test all 3 modes (`disabled` -> `403`, `pending_approval` -> row in `pending_registrations` with `registered_by_role='teacher'`, `direct_approve` -> row directly in `students` with `status='approved'`).
  - Test **Review Focus #4:** Case-insensitive duplicate username across `students` and `pending_registrations` is rejected cleanly; teacher restricted to assigned classes cannot register into an unassigned class; Admin approving a teacher-submitted pending student preserves `registered_by_*` provenance in `students`.
- [ ] **Step 2: Run test to verify RED**
  - Run: `COGNITARA_TESTING_BYPASS_LICENSE=1 pytest tests/test_v221_teacher_student_registration.py -v`
  - Expected: FAIL (`404` / missing module).
- [ ] **Step 3: Implement 3-mode Admin setting, Teacher Add Student flow, provenance badges, and Online endpoints**
  - Wire conditional Teacher sidebar/dashboard link (`mode != 'disabled'`), live mode banner, recent teacher registrations table, and `"Submitted by Teacher: <Name>"` badges on Pending Approvals & Student List.
- [ ] **Step 4: Run tests to verify GREEN**
  - Run: `COGNITARA_TESTING_BYPASS_LICENSE=1 pytest tests/test_v221_teacher_student_registration.py -v`
  - Expected: PASS.
- [ ] **Step 5: Commit**
  - Commit message: `feat(enrollment): add admin-controlled 3-mode teacher student registration`

---

### Task 6: Automatic Feature Usage Intelligence, School Admin & Developer HQ Dashboards, and Bidirectional Sync

**Files:**
- Create: `cognitara/services/usage_telemetry.py`
- Create: `web/lib/usage-telemetry.ts`
- Modify: `cognitara/__init__.py`
- Modify: `cognitara/routes/admin/dashboard.py`
- Create: `templates/admin_usage_insights.html`
- Modify: `templates/_ct_shell.html`, `templates/admin_school_analytics.html`
- Create: `web/app/api/v1/portal/usage-insights/route.ts`
- Create: `web/app/p-host/admin/usage-insights/page.tsx`
- Create: `web/app/api/v1/telemetry/usage/route.ts`
- Create: `web/app/api/v1/hq/usage-telemetry/route.ts`
- Create: `web/components/hq/HqUsageTelemetryTab.tsx`
- Modify: `web/app/hq/page.tsx`, `web/components/portal/OfflineShell.tsx`, `desktop/src/main/cloud-auth.ts`
- Modify: `web/lib/portal-sync.ts`, `cognitara/routes/internal_desktop.py`
- Instrument non-blocking `void recordPortalFeatureUsage(...)` calls in key Online portal API routes (`exams`, `roster`, `common-entrance`, `settings`, `subjects`, `results`, `analytics`, `support`, `student/exams/[examId]/start`, `copilot/chat`).
- Test: `tests/test_v221_usage_telemetry_and_sync.py`

**Interfaces:**
- Consumes: `usage_feature_daily`, `portal_usage_feature_daily`, and all Task 1 governance/catalog tables.
- Produces:
  - `FEATURE_CATALOG` (28 canonical keys across 6 categories), `classify_request_feature(path, method, role) -> str | None`, `record_feature_usage(conn, feature_key, role, device_class, actor_key, duration_ms=0, is_error=False, surface="offline", source_instance_id="local")`, `build_usage_insights_report(conn, window_days=30) -> dict` in `cognitara/services/usage_telemetry.py`.
  - Exact TypeScript mirrors in `web/lib/usage-telemetry.ts` (`FEATURE_CATALOG`, `recordPortalFeatureUsage`, `buildPortalUsageInsightsReport`, `buildHqUsageTelemetryReport`).
  - Bidirectional sync support for `subjects`, `ce_teacher_permissions`, `exam_collaborators`, `teacher_student_registration_mode`, pending-student bridge, `difficulty` / `difficulty_balance_mode`, and multi-PC `usage_feature_daily` <-> `portal_usage_feature_daily`.

- [ ] **Step 1: Write failing tests in `tests/test_v221_usage_telemetry_and_sync.py`**
  - Test passive Flask middleware records hits for real Admin/Teacher/Student/CE/Copilot requests while ignoring `/static/*`, `/heartbeat`, `/ce_heartbeat`, and `/favicon.ico`, stores only salted 8-char actor hashes (zero usernames/names in DB), and computes accurate `adoption_pct`, `top_features`, `rarely_used_features`, `unused_features`, `role_breakdown`, `device_mix`, `peak_hours`, and `recommendations`.
  - Test multi-PC `source_instance_id` rollup merge sums hits across two independent PCs without double-counting when the same PC syncs twice.
  - Test **Review Focus #1:** `api_internal_portal_merge_online` merges online `subjects` (including rename/merge), `ce_teacher_permissions` with `deleted_at` revocation tombstones (revoked grant stays revoked!), `exam_collaborators` tombstones, LWW `teacher_student_registration_mode`, online pending students bridged into SQLite `pending_registrations`, and `surface='online'` telemetry rows cleanly.
- [ ] **Step 2: Run test to verify RED**
  - Run: `COGNITARA_TESTING_BYPASS_LICENSE=1 pytest tests/test_v221_usage_telemetry_and_sync.py -v`
  - Expected: FAIL (`ModuleNotFoundError: No module named 'cognitara.services.usage_telemetry'`).
- [ ] **Step 3: Implement passive telemetry engines, School Admin Usage Insights UI, Developer HQ `/hq` Telemetry tab, Desktop push, and full Bidirectional Sync**
  - Wire Offline + Online dashboards, HQ tab (`% of Reporting Schools (v2.21+)` + `Reporting / Active Schools`), and `portal-sync.ts` + `internal_desktop.py` delta sync.
- [ ] **Step 4: Run tests to verify GREEN**
  - Run: `COGNITARA_TESTING_BYPASS_LICENSE=1 pytest tests/test_v221_usage_telemetry_and_sync.py -v`
  - Expected: PASS.
- [ ] **Step 5: Commit**
  - Commit message: `feat(telemetry,sync): add automatic usage intelligence, HQ telemetry tab, and v2.21 bidirectional sync`

---

### Task 7: Full Admin & Teacher Copilot Parity Across All 6 Pillars (Offline + Online)

**Files:**
- Modify: `cognitara/services/copilot_admin_v219.py`, `cognitara/services/copilot_tools_v2.py`, `cognitara/services/copilot_schemas.py`, `cognitara/services/copilot_welcome.py`, `cognitara/services/ai_agent_copilot.py`
- Modify: `web/lib/copilot-admin-v219.ts`, `web/lib/copilot-tools-v2.ts`, `web/lib/copilot-schemas.ts`, `web/lib/copilot-welcome.ts`, `web/lib/copilot-agent-prompt.ts`, `web/lib/ai-agent-copilot.ts`
- Test: `tests/test_v221_copilot_governance_and_telemetry.py`

**Interfaces:**
- Consumes: Task 2 (`question_balancer`), Task 3 (`subject_service` / `subject-catalog`), Task 4 (`permissions` / `portal-auth`), Task 5 (`teacher_enrollment` / `teacher_student_registration_mode`), Task 6 (`usage_telemetry` / `usage-telemetry`).
- Produces:
  - **Admin Copilot tools (Python + TS, with 30-min HMAC Undo on writes):**
    - `grant_ce_teacher_access`, `revoke_ce_teacher_access`, `list_ce_teacher_access`
    - `set_teacher_student_registration_mode`
    - `manage_exam_collaborators` (add/remove/list co-teachers/editors) + enhanced `reassign_teacher_exams`
    - `manage_school_subjects` (list/add/update/archive/merge/seed_standard)
    - `get_usage_insights_report` + `/usage-insights`, `/subjects`, `/ce-staff`, `/handover` slash commands
  - **Teacher Copilot tools (Python + TS):**
    - `teacher_register_student` (obeys 3-mode school policy)
    - `analyze_exam_difficulty_balance`, `bulk_update_question_difficulty` + `difficulty` support in `add_questions` / question generator
    - Subject-catalog enforcement in `create_exam` / `update_exam_settings`
    - Tier-gated CE Copilot tools unlocked automatically when `get_teacher_ce_grants(conn, teacher_id)` is non-empty (capped strictly by `permission_level` and `ce_exam_id` scope!).
    - Co-teacher / editor access respected across all Teacher Copilot exam tools via `teacher_exam_access` / `getTeacherExamAccess`.

- [ ] **Step 1: Write failing tests in `tests/test_v221_copilot_governance_and_telemetry.py`**
  - Test Admin Copilot executing and undoing `grant_ce_teacher_access`, `set_teacher_student_registration_mode`, `manage_exam_collaborators`, `manage_school_subjects` (including merge & seed), and reading `get_usage_insights_report` (`/usage-insights`).
  - Test Teacher Copilot: `teacher_register_student` refused under `disabled`, creates pending under `pending_approval`, creates active under `direct_approve`; `analyze_exam_difficulty_balance` + `bulk_update_question_difficulty`; subject catalog enforcement; co-teacher vs editor boundaries; and delegated teacher with `questions_only` CE grant succeeds on CE question tools while blocked from CE applicant approval / global settings (**Review Focus #3**).
  - Verify TypeScript schema & prompt parity checks across `web/lib/copilot-*.ts`.
- [ ] **Step 2: Run test to verify RED**
  - Run: `COGNITARA_TESTING_BYPASS_LICENSE=1 pytest tests/test_v221_copilot_governance_and_telemetry.py -v`
  - Expected: FAIL (unrecognized tool names / RBAC errors).
- [ ] **Step 3: Implement all Admin + Teacher Copilot tools, schemas, slash commands, undo snapshots, and prompts (Python + TypeScript)**
  - Keep strict separation: Admin Copilot only exposes admin slash commands & admin governance/CE/telemetry workflows; Teacher Copilot only exposes teacher workflows (plus dynamic CE capabilities strictly when the teacher holds active CE grants).
- [ ] **Step 4: Run tests to verify GREEN**
  - Run: `COGNITARA_TESTING_BYPASS_LICENSE=1 pytest tests/test_v221_copilot_governance_and_telemetry.py -v`
  - Expected: PASS.
- [ ] **Step 5: Commit**
  - Commit message: `feat(copilot): wire Admin and Teacher Copilot tools for all v2.21 governance, difficulty, subject, and telemetry features`

---

### Task 8: Version Bump (`v2.21.0`), Playwright Visual QA, Full Verification & Windows CI Release

**Files:**
- Modify: `desktop/package.json`, `desktop/package-lock.json`, `desktop/setup/src-tauri/Cargo.toml`, `desktop/setup/src-tauri/Cargo.lock`, `desktop/updater/Cargo.toml`, `desktop/updater/Cargo.lock`, `desktop/setup/ui/index.html`, `desktop/installer/generate_installer_assets.py`, `desktop/src/renderer/index.html`, `desktop/src/renderer/studio-desktop.js`, `cognitara/security/license_guard.py`, `web/lib/releases.ts`, `web/app/api/v1/updates/policy/route.ts`, `web/lib/site-content.ts`, `tests/test_v2103_updater_and_window_controls.py`

- [ ] **Step 1: Bump version to `2.21.0` & add clean `v2.21.0` changelog entry in `web/lib/site-content.ts`**
  - Verify zero banned long dashes (`U+2014`, `U+2013`) and zero AI vendor names across all touched files.
- [ ] **Step 2: Run Playwright Visual QA across Offline Studio, Online Cloud Portal, and Developer HQ (`/hq`)**
  - Capture light, dark, desktop (`1440x900`), and mobile (`390x844`) screenshots of: Admin CE Staff Delegation, Teacher CE Workspace, Admin School Settings (3-mode student registration + Subject Catalog), Teacher Add Student, Question Difficulty Picker & Fairness Preview, Exam Transfer / Handover modal, School Admin Usage & Adoption Dashboard, Developer HQ `/hq` Usage Telemetry tab, and Admin/Teacher Copilot new flows.
  - Visually inspect screenshots via `view_file` and fix any visual defects before release.
- [ ] **Step 3: Run full verification gates**
  - `COGNITARA_TESTING_BYPASS_LICENSE=1 pytest tests/ --ignore=tests/test_concurrent_load_50.py --ignore=tests/test_pilot_concurrency_benchmark.py -q` (reporting any pre-existing failures explicitly).
  - `python3` AST check (`feature_version=(3, 11)`) + banned-dash check across all modified files.
  - `cargo test --manifest-path desktop/updater/Cargo.toml` + `cargo check --target x86_64-pc-windows-msvc`.
  - `npm --prefix desktop run typecheck && npm --prefix desktop run build`.
  - `npm --prefix web run build`.
- [ ] **Step 4: Commit, tag `v2.21.0`, push, watch Windows CI release to green, and sync Neon HQ (`platform_settings = '2.21.0'`)**
  - Verify all 7 GitHub Release assets published, run `update_neon_v221.ts`, create `v221_governance_difficulty_telemetry_showcase.md` + `CogniTara Studio 2.21.0 Windows Release.url.json`.
