# CogniTara v2.21.0 Design Specification: Governance, Balanced Difficulty, Course Catalog & Automatic Usage Intelligence

**Date:** 2026-12-06  
**Target Release:** `v2.21.0`  
**Selected Approach:** Approach 1 (Unified Dual-Stack Core + Single Coordinated Release)  
**Scope:** Offline Desktop Studio (Flask + SQLite + Jinja), Online Cloud Portal (Next.js + Neon Postgres), Bidirectional Sync, Developer HQ (`/hq`), and Admin + Teacher Copilots.

---

## 1. Intent & Why

Schools running CogniTara at scale need stronger operational governance, fairer exam delivery, cleaner academic data, and visibility into which platform capabilities staff actually adopt:

1. **Common Entrance Delegation:** Today only school Admins can touch Common Entrance (`ce_*`), creating a bottleneck when subject teachers need to author entrance questions or help run entrance exams.
2. **Teacher-Assisted Student Enrollment:** Registering students currently requires either student self-registration or manual Admin data entry. Admins need policy control to let teachers add students safely (disabled, queued for approval, or direct active enrollment).
3. **Equitable Exam Difficulty Distribution:** Today `regular.py`, `student.py` (CE), and online `start/route.ts` use plain `random.shuffle` without difficulty metadata. One student can randomly draw mostly hard questions while a classmate draws mostly easy ones.
4. **Teacher Handover & Co-Teaching:** When a teacher leaves or goes on leave, Admins have no direct UI to transfer their exams or delegate a co-teacher to run/edit existing exams (only an Admin Copilot reassignment action exists today).
5. **Structured Course / Subject Catalog:** Today `exams.subject_tag` is free text (`"Maths"`, `"Mathematics"`, `"MATH"`), fragmenting school analytics and weakening Copilot insights.
6. **Automatic Feature Usage Intelligence:** Neither School Admins nor the platform owner in Developer HQ (`/hq`) can see which features staff and students use daily vs. ignore completely, without relying on manual feedback forms.
7. **Full Copilot Operability:** Every new governance, academic, and telemetry workflow must be controllable end-to-end by Admin Copilot and Teacher Copilot (strictly obeying role permissions).

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- Full functional parity across Offline Studio (Flask/SQLite) and Online Cloud Portal (Next.js/Postgres), kept in sync via bidirectional delta sync (`internal_desktop.py` + `portal-sync.ts`).
- Strict role-based access control (RBAC) across every route, API, UI view, and Copilot tool.
- Mathematically equitable, repeatable difficulty balancing across regular exams and Common Entrance exams while preserving passage/sequence question groups and mandatory questions.
- Zero-survey, sub-millisecond passive usage tracking rolling up to both School Admin dashboards (local/portal) and anonymized Developer HQ (`/hq`) cross-school analytics (Option A).
- Zero breaking changes for existing school databases (automatic schema migrations and automatic seeding of existing free-text `subject_tag` values).

### Non-Goals
- No adaptive Computerized Adaptive Testing (IRT / real-time per-question difficulty branching mid-attempt); difficulty balancing operates at exam assembly time so every student receives a balanced fixed paper.
- No per-user keystroke surveillance or PII collection in usage telemetry; telemetry counts feature/module usage, role buckets, device class, and anonymized actor hashes only.
- No changes to `ENGINE_RUNTIME_ABI = "py311-v2"` or the Windows native updater (`cognitara-updater.exe`).

### Anti-Goals (Failure Conditions)
- **Difficulty leakage:** Students must NEVER see question difficulty labels, badges, HTML data attributes, or JSON fields anywhere during an exam or start screen.
- **Orphaned legacy exams:** Upgrading to the Subject Registry must never clear or break existing `exams.subject_tag` values.
- **Uncontrolled teacher privilege escalation:** A teacher with `questions_only` CE access must never approve applicants, edit CE global settings, or delete CE exams; a teacher under `disabled` registration mode must never bypass the setting via direct POST or Copilot.
- **Copilot drift:** Shipping any UI/backend feature that Admin Copilot or Teacher Copilot cannot inspect or operate.

---

## 3. Global Constraints

- **Python compatibility:** All backend Python code must parse cleanly under Python 3.11 (`ast.parse(..., feature_version=(3, 11))`) to match the frozen PyInstaller engine.
- **Runtime ABI:** Preserve `ENGINE_RUNTIME_ABI = "py311-v2"` in `desktop/scripts/after-pack.cjs` so delta patches remain ~5-6 MB.
- **Copy rules:** Zero banned long dashes (`U+2014`, `U+2013`, `&mdash;`, `&ndash;`) and zero external AI vendor names in UI copy, changelogs, Copilot messages, or telemetry reports.
- **Atomic migrations:** All SQLite (`cognitara/database/initialization.py` & `bootstrap.py`) and Postgres (`web/lib/portal-schema.ts` & `web/lib/platform.ts`) schema additions must be 100% idempotent (`CREATE TABLE IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS`).
- **Privacy in HQ telemetry:** Rollups sent from Desktop Studio / Cloud Portal to Developer HQ (`/hq`) aggregate counts by `(school_id, day_bucket, feature_key, role, surface, device_class)` and NEVER include student names, usernames, exam questions, or raw URLs containing PII.

---

## 4. Approaches Considered

- **Approach 1 (Picked): Unified Dual-Stack Core + Single Coordinated Release (`v2.21.0`).** Build shared balancing and telemetry engines, ship all 6 pillars across Offline Studio, Online Portal, Sync, Developer HQ, and Copilots in one coordinated release structured into 6 independently verified milestones. *Tradeoff:* Larger coordinated test pass, but zero schema or Copilot version skew between Desktop and Cloud, and passive telemetry immediately measures adoption of the 5 new features on day one.
- **Approach 2 (Rejected): Phased Two-Release Rollout (`v2.21.0` Governance/Academic + `v2.22.0` Telemetry/HQ).** *Tradeoff:* Smaller first release, but forces two Windows CI release cycles and ships the 5 new features blind without telemetry.

---

## 5. Detailed Design by Pillar

### Pillar 1: Common Entrance Teacher Delegation & Tiered Permissions

#### Data Model
- **SQLite table `ce_teacher_permissions`** (and **Postgres table `portal_ce_teacher_permissions`**):
  - `id` (`INTEGER PRIMARY KEY AUTOINCREMENT` / `BIGSERIAL`), `school_id` (Postgres UUID), `local_id` (Postgres INT)
  - `sync_uid TEXT NOT NULL` (deterministic key `t:<teacher_local_id>:e:<ce_exam_local_id_or_0>` for idempotent LWW bidirectional sync)
  - `teacher_id` (`INTEGER NOT NULL`, references `teachers.id` / `portal_teachers.local_id`)
  - `permission_level` (`TEXT NOT NULL CHECK (permission_level IN ('questions_only', 'exam_manager', 'full_access'))`)
  - `ce_exam_id` (`INTEGER DEFAULT NULL` - `NULL` means global access across all CE exams; non-NULL scopes access to that specific CE exam)
  - `granted_by` (`TEXT DEFAULT 'Admin'`)
  - `deleted_at` (`DATETIME`/`TIMESTAMPTZ DEFAULT NULL` - soft-delete tombstone so revocations sync cleanly without resurrection)
  - `created_at`, `updated_at` (`DATETIME`/`TIMESTAMPTZ`)
  - Unique constraint on `(teacher_id, COALESCE(ce_exam_id, 0))` (in Postgres `(school_id, teacher_local_id, COALESCE(ce_exam_local_id, 0))`).

#### Permission Matrix & Scope Rules
| Capability | `questions_only` | `exam_manager` | `full_access` | School Admin |
| :--- | :---: | :---: | :---: | :---: |
| View assigned CE exam(s) & sections | Yes | Yes | Yes | Yes |
| Add / edit / delete CE questions & groups (incl. Smart Import & Copilot) | Yes | Yes | Yes | Yes |
| Create / edit CE sections & CE exam settings / toggle active | No | Yes | Yes | Yes |
| Monitor active CE exams, view CE analytics & student reviews | No | Yes | Yes | Yes |
| Register / delete / approve / reject applicants & cutoff simulator (for granted exam) | No | No | Yes | Yes |
| Create / delete CE exams, edit global `ce_settings`, cross-exam bulk actions | No | No | Global only (`ce_exam_id IS NULL`) | Yes |
| Grant / revoke teacher CE permissions | No | No | No | Yes |

- **[Spec Call] Precedence & Exam-Scoped `full_access`:** If a teacher has both a global grant (`ce_exam_id IS NULL`) and an exam-specific grant, the higher tier (`full_access > exam_manager > questions_only`) applies for that exam. An exam-scoped `full_access` grant (`ce_exam_id IS NOT NULL`) is strictly confined to that single CE exam; creating/deleting other CE exams, editing global `ce_settings`, and running cross-exam bulk routes (`/admin/ce_pause_all_exams`, `/admin/ce_force_submit_all`, `/admin/ce_approve_all_pending`, `/admin/ce_delete_all_students`) require a global `full_access` grant (`ce_exam_id IS NULL`) or School Admin.

#### Routes, UI & Copilot
- **Shared guard helpers:** `get_teacher_ce_permission(conn, teacher_id, ce_exam_id=None)` + `require_ce_access(min_level, exam_id=None, require_global=False)` in `cognitara/security/permissions.py` (and `resolvePortalCeAccess(sql, session, minLevel, examLocalId, requireGlobal)` in `web/lib/portal-auth.ts`).
- **Admin UI:** New **Staff Access / Delegated Teachers** panel inside `templates/admin_common_entrance.html` and `web/app/p-host/admin/common-entrance/page.tsx` allowing Admin to assign any teacher, choose scope (`All CE Exams` or specific CE exam), choose tier (`Question Author`, `Exam & Review Manager`, `Full CE Admin`), edit tier, or revoke.
- **[Spec Call] Online CE Parity Scope:** Extend Online `/api/v1/portal/common-entrance` + `/p-host/admin/common-entrance` to support editing CE questions (including `difficulty`), editing CE exam settings (`difficulty_balance_mode` / mix / duration / passing score), deleting CE candidates, and viewing per-exam CE summary analytics alongside existing Online CE tabs, then tier-gate every Online CE route and `/p-host/teacher/common-entrance` cleanly via `resolvePortalCeAccess`. (Live real-time CE proctoring remains on Offline LAN where students sit live CE exams.)
- **Teacher UI:** Conditionally display a **Common Entrance** nav link in `_ct_shell.html` and online `PortalShell` ONLY when the logged-in teacher holds >= 1 active (`deleted_at IS NULL`) CE permission grant. Opens `/teacher/common-entrance` (and `/p-host/teacher/common-entrance`) showing only permitted exams and actions matching their tier; permitted offline CE routes accept authorized teachers seamlessly.
- **Admin Copilot:** Tools `grant_ce_teacher_access`, `revoke_ce_teacher_access`, `list_ce_teacher_access` (with 30-min HMAC Undo snapshots).
- **[Spec Call] Teacher Copilot CE Tiered Access:** Refactor CE read/write Copilot guards in `copilot_admin_v219.py` and `copilot-admin-v219.ts` from binary `role == "admin"` checks to `resolve_ce_access(actor, min_level, exam_id, require_global)` so delegated teachers automatically unlock the exact tier-matched subset of CE Copilot tools (`questions_only`: CE exam/section/question lookup + add/edit/generate CE questions; `exam_manager`: + CE sections/exam settings/toggles/analytics; `full_access`: + CE applicant/cutoff/approval/settings tools scoped to their granted `ce_exam_id` or global).

---

### Pillar 2: Admin-Controlled Teacher Student Registration Policy

#### Data Model
- Add column to **SQLite `school_settings`** and **Postgres `portal_school_settings`**:
  - `teacher_student_registration_mode TEXT NOT NULL DEFAULT 'disabled'` (`'disabled'`, `'pending_approval'`, `'direct_approve'`).
- **[Spec Call] Pending Queue Schema Alignment:** Keep Postgres's existing single-table model (`portal_students` with `status = 'pending' | 'approved'`) rather than creating a redundant `portal_pending_registrations` table, and bridge SQLite `pending_registrations` <-> Postgres `portal_students (status = 'pending')` during bidirectional sync. Add provenance columns to **SQLite `pending_registrations` & `students`** and **Postgres `portal_students`**:
  - `registered_by_role TEXT DEFAULT 'admin'` (`'admin'`, `'teacher'`, `'self'`)
  - `registered_by_teacher_id INTEGER DEFAULT NULL`
  - `registered_by_name TEXT DEFAULT ''`
  - `updated_at DATETIME/TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP`

#### Behavioral Rules
- **`disabled` (default):** Teacher nav/UI hides Add Student entry point; POST endpoint and Teacher Copilot refuse with clear message: `"Student registration by teachers is currently disabled by your school administrator."`
- **`pending_approval`:** Teacher can register a student (Full Name, Username, Password, Class, Specialisation, optional Email). Class restricts to the teacher's assigned classes if the teacher has `teacher_class_assignments` (or all active school classes if unassigned). Offline inserts into `pending_registrations` (`status='pending'`); Online inserts into `portal_students` (`status='pending'`), both storing `registered_by_role='teacher'`, `registered_by_teacher_id`, and `registered_by_name`. Admin Pending Students page displays a `"Submitted by Teacher: <Name>"` badge and approves/rejects normally.
- **`direct_approve`:** Teacher submission inserts directly into `students` (`status='approved'`, `approved_at=CURRENT_TIMESTAMP`) offline or `portal_students` (`status='approved'`) online with `registered_by_*` provenance, immediately appearing in the active Student List and usable for exams.
- Duplicate username check spans BOTH `students` and `pending_registrations` offline (and all `portal_students` rows online), case-insensitive, to prevent collisions.

#### UI & Copilot
- **Admin Settings UI:** Dedicated 3-card radio selector in `templates/admin_school_settings.html` and `web/app/p-host/admin/school-settings/page.tsx`: `No Access (Admin Only)` / `Submit for Admin Approval (Pending Queue)` / `Full Direct Access (Active Student List)`.
- **Teacher UI:** `/teacher/add-student` (offline) + `/p-host/teacher/add-student` (online) + quick button on Teacher Dashboard (only visible when mode != `'disabled'`), showing a live status banner indicating whether submissions go to Pending Approvals or directly to the active Student List, plus a compact list of students recently registered by that teacher and their status (`Pending` / `Approved`).
- **Admin Copilot:** Tool `set_teacher_student_registration_mode` (supports Undo snapshot) + surfaced in `/audit-school` & school settings summary.
- **Teacher Copilot:** Tool `teacher_register_student` - checks live `teacher_student_registration_mode` first; refuses politely if `disabled`, or previews & creates a Pending vs. Direct Approved student with explicit confirmation card.

---

### Pillar 3: Balanced Question Difficulty Algorithm (Teacher-Only, Hidden from Students)

#### Data Model
- **SQLite `questions` & `ce_questions`** (and **Postgres `portal_questions` & `portal_ce_questions`**):
  - `difficulty TEXT NOT NULL DEFAULT 'medium'` - constrained/normalized to `'easy'`, `'medium'`, `'hard'`.
- **SQLite `exams` & `ce_exams`** (and **Postgres `portal_exams` & `portal_ce_exams`**):
  - `difficulty_balance_mode TEXT NOT NULL DEFAULT 'balanced_auto'` - `'balanced_auto'` (proportional stratified balance across pool), `'custom_mix'` (teacher-specified percentages), or `'off'` (legacy uniform shuffle).
  - `difficulty_mix_easy INTEGER NOT NULL DEFAULT 30`
  - `difficulty_mix_medium INTEGER NOT NULL DEFAULT 50`
  - `difficulty_mix_hard INTEGER NOT NULL DEFAULT 20`
  *(In `custom_mix`, the 3 percentages are normalized cleanly to sum to 100 if edited.)*

#### Shared Algorithm Specification (`cognitara/services/question_balancer.py` & `web/lib/question-balancer.ts`)
- **[Spec Call] Multi-Section, `randomize = 0` & Mandatory Group Rules:**
  1. **Per-Section Balancing:** On multi-section exams (both regular and CE), difficulty balancing runs **independently inside each section** using that section's `normal_allocation` so every student gets a balanced mix in *every* subject/section rather than all-easy Math and all-hard English.
  2. **`section.randomize = 0` Precedence:** When a section has `randomize = 0`, the teacher's exact `display_order` is strictly preserved (bypassing difficulty shuffling and Step 7 interleaving) so existing ordered exams never unexpectedly reorder on upgrade.
  3. **Atomic Mandatory Groups & Pinning:** Mandatory items stay pinned at the top of the section (matching current CogniTara behavior) and their difficulty counts are subtracted from the section's remaining target quotas. If any question inside a comprehension/sequence group is marked `mandatory = 1`, the entire passage/sequence group is kept atomic as a mandatory block so passages never split across mandatory/normal buckets.

Given a randomized section's pool `items` (atomic units: standalone questions of weight `1`, or comprehension/sequence passage groups of weight `k`), target question count `target_count`, `mandatory_items`, `difficulty_balance_mode`, `(mix_easy, mix_medium, mix_hard)`, and an optional deterministic seed `seed` (or per-attempt RNG):

1. **Mandatory First:** Include all `mandatory_items` first and subtract their difficulty counts from the remaining tier quotas (never drop a mandatory question).
2. **Group Difficulty Classification:** For atomic groups (`comprehension` / `sequence` with `k` questions), compute the group's representative difficulty as the rounded mean score (`easy=1, medium=2, hard=3`; `<1.67 -> easy`, `<=2.33 -> medium`, `>2.33 -> hard`).
3. **Skip When `off` or Homogeneous:** If `difficulty_balance_mode == 'off'` OR all selectable normal items share the exact same difficulty tier, fall back to clean weight-aware Fisher-Yates shuffle (zero overhead, preserves existing behavior for legacy untagged exams).
4. **Target Quota Apportionment (Hamilton / Largest-Remainder Method):**
   - Let `R = target_count - mandatory_question_count`. If `R <= 0`, stop.
   - If `balanced_auto`: compute raw shares `share[t] = R * (pool_weight[t] / total_pool_weight)` for `t in ('easy', 'medium', 'hard')`.
   - If `custom_mix`: compute raw shares `share[t] = R * (mix_pct[t] / sum_mix_pct)` minus already-included mandatory counts (clamped `>= 0`, re-normalized if needed to total `R`).
   - Assign `quota[t] = floor(share[t])`, then distribute remaining `R - sum(quota)` slots to tiers with largest fractional remainders (tie-break: `medium`, `easy`, `hard`).
5. **Deficit Redistribution (Nearest-Tier Fallback):**
   - Cap each `quota[t]` at available weight `avail[t]` in that tier.
   - Any unallocated deficit from `easy` spills first to `medium`, then `hard`; deficit from `hard` spills first to `medium`, then `easy`; deficit from `medium` splits evenly between `easy` and `hard` (favoring the tier with more surplus).
6. **Stratified Sampling Within Each Tier:**
   - Shuffle each tier's pool independently; select items greedily up to `quota[t]` respecting atomic group weights (so passages never split mid-group). If an atomic group slightly overshoots a tier's remaining quota, try smaller items in that tier first, then fill any tiny leftover slots across remaining non-selected items so total count reaches `target_count` whenever mathematically feasible.
7. **Anti-Clustering Interleaving (Smooth Exam Pacing):**
   - Interleave the selected normal units across tiers using weighted Bresenham / deficit pacing starting with an `easy` (or `medium` if no easy) warm-up item so hard questions are evenly spaced throughout the paper.
   - Passage/sequence group internal ordering stays intact (`sequence` preserves `display_order`; `comprehension` shuffles inside the passage).

#### Strict Student Isolation Guarantee
- Student exam templates (`exam_page_new.html`, `ce_exam_page.html`), student JS payloads, and online `/api/v1/portal/student/exams/[examId]/start` responses **NEVER select or serialize the `difficulty` column**. Automated tests assert `difficulty` never appears in student responses or rendered exam HTML.

#### UI, Importers & Copilot
- **Question Forms & Lists (Offline + Online, Regular + CE):** Clean `Easy` / `Medium` / `Hard` segmented selector on add/edit question forms, inline difficulty pill in Teacher/Admin question lists, bulk CSV / Smart Document Importer support for optional `difficulty` column/tag, and a live **Fairness Preview** bar in Exam Settings & Question Management (`"Pool: 12 Easy · 20 Medium · 8 Hard -> Each student gets 6 Easy · 10 Medium · 4 Hard"`).
- **Copilot (Teacher + Admin for CE):**
  - Question generation & `add_questions` accept `difficulty` per question (and generate balanced mixes automatically when asked).
  - New tool `analyze_exam_difficulty_balance` (shows per-section + total pool split, per-student quota simulation, and warns if any tier is missing).
  - New tool `bulk_update_question_difficulty` (lets teachers tag/rebalance questions or auto-classify untagged questions via Copilot with confirmation & undo).

---

### Pillar 4: Exam Ownership Transfer & Co-Teacher Delegation (Teacher Handover)

#### Data Model
- **SQLite table `exam_collaborators`** (and **Postgres table `portal_exam_collaborators`**):
  - `id` / `local_id`, `school_id` (Postgres)
  - `sync_uid TEXT NOT NULL` (`e:<exam_local_id>:t:<teacher_local_id>`)
  - `exam_id` (`INTEGER NOT NULL`, references `exams.id` / `portal_exams.local_id`)
  - `teacher_id` (`INTEGER NOT NULL`, references `teachers.id` / `portal_teachers.local_id`)
  - `access_role` (`TEXT NOT NULL DEFAULT 'co_teacher'` - `'co_teacher'` or `'editor'`)
  - `granted_by` (`TEXT DEFAULT 'Admin'`)
  - `deleted_at` (`DATETIME`/`TIMESTAMPTZ DEFAULT NULL` - soft-delete tombstone for clean sync revocations)
  - `created_at`, `updated_at`
  - Unique constraint on `(exam_id, teacher_id)` (in Postgres `(school_id, exam_local_id, teacher_local_id)`).

#### Access Resolution Helper & Boundaries
- Centralize all teacher exam access checks through ONE helper:
  - Python: `teacher_exam_access(conn, teacher_id, exam_id)` returning `'owner' | 'co_teacher' | 'editor' | None`, plus `get_accessible_exam_ids_sql(...)` used across `cognitara/routes/teacher.py`, `cognitara/services/copilot_tools.py`, and `cognitara/services/copilot_tools_v2.py`.
  - TypeScript: `getTeacherExamAccess(sql, schoolId, teacherLocalId, examLocalId)` used across `web/app/api/v1/portal/exams/**`, `web/app/api/v1/portal/results/**`, `web/app/api/v1/portal/control/**`, and online Copilot tools.
- **[Spec Call] Strict RBAC Boundaries:**
  - **Managing transfers & collaborators:** Strictly **Admin-only** (UI + API + Admin Copilot). Teachers cannot self-assign or transfer exams.
  - **`owner`:** Full control including `delete_exam`, toggling `active`, live support/monitoring, results/analytics, questions, groups, and settings.
  - **`co_teacher`:** Everything except `delete_exam` (can manage questions/groups/settings, toggle `active`, monitor/pause/resume/extend live attempts, view results & analytics).
  - **`editor`:** Can manage questions, passage groups, and non-activation exam settings (`name`, `duration`, `subject_tag`, `calculator_type`, `difficulty_balance_mode`/mix); explicitly **blocked** from toggling `active`, deleting the exam, controlling live attempts, or viewing student results/analytics.
  - **Unassigned legacy exams (`teacher_id IS NULL`):** Centralized helper returns `None` for teachers (fixing the current offline/online mismatch cleanly); Admin sees an `"Unassigned"` badge in Admin Exams Management and can transfer/assign an owner in one click.

#### Admin UI & Copilot
- **Admin Exams Management (`templates/admin_exams_management.html` + `web/app/p-host/admin/exams-management/page.tsx`):**
  - Per-exam **"Transfer / Share"** modal: permanently change owner (`exams.teacher_id`) OR add/remove delegated Co-Teachers (`co_teacher` / `editor`).
- **Admin Teachers Page (`templates/admin_teachers.html` + `web/app/p-host/admin/teachers/page.tsx`):**
  - Per-teacher **"Handover All Exams"** button (built for departing teachers): shows count of owned exams, lets Admin transfer all (or selected) exams to a replacement teacher in one click, with audit logging.
- **Teacher UI:** Shared exams appear naturally on Teacher Dashboard & My Exams with a subtle `"Co-Teacher"` / `"Editor"` pill so teachers immediately distinguish delegated exams from owned ones.
- **Admin Copilot:** Enhance existing `reassign_teacher_exams` AND add `manage_exam_collaborators` (`add` / `remove` / `list` co-teachers, with 30-min HMAC Undo).

---

### Pillar 5: Admin Course / Subject Catalog Registry

#### Data Model
- **SQLite table `subjects`** (and **Postgres table `portal_subjects`**):
  - `id` / `local_id`, `school_id` (Postgres)
  - `sync_uid TEXT NOT NULL` (stable UUID/slug for LWW sync across renames/merges)
  - `name TEXT NOT NULL` (case-insensitive unique among active rows per school, e.g., `"Mathematics"`)
  - `code TEXT DEFAULT ''` (short normalized code e.g. `"MTH"`, auto-generated if omitted)
  - `department TEXT DEFAULT 'General'` (`'STEM'`, `'Languages'`, `'Humanities'`, `'Commercial'`, `'Vocational'`, `'General'`)
  - `active INTEGER NOT NULL DEFAULT 1` (`BOOLEAN DEFAULT TRUE`)
  - `display_order INTEGER NOT NULL DEFAULT 0`
  - `deleted_at` (`DATETIME`/`TIMESTAMPTZ DEFAULT NULL` - soft-delete tombstone)
  - `created_at`, `updated_at`
- Add optional `subject_id INTEGER DEFAULT NULL` column on `exams` / `portal_exams` (while continuing to populate `subject_tag` with the canonical `subjects.name` so 100% of existing queries, charts, templates, and exports stay backward-compatible).

#### Zero-Breakage Migration, Seeding & Enforcement
- During `ensure_core_database_initialized` (SQLite) and `ensurePortalAuthoringSchema` (Postgres):
  - Scan all distinct non-empty `exams.subject_tag` values (trimmed) and `INSERT OR IGNORE` them into `subjects` automatically, then backfill `exams.subject_id` where matched.
  - If `subjects` is completely empty on a brand-new school, seed `"General"` (`GEN`, `General`) so dropdowns are never empty.
- Provide a one-click **"Seed Standard Subjects"** button (and Copilot action) for Nigerian/International secondary & primary curricula (20 canonical subjects across STEM, Languages, Humanities, Commercial, Vocational).
- **[Spec Call] Strict Registry Policy Across Create, Edit, Import & Copilot:**
  - **Manual Exam Create / Edit & Teacher Copilot:** Strictly enforce Admin-registered active subjects (auto-resolving case-insensitive name or short code match like `"MTH"` -> `"Mathematics"`). If an unregistered subject is submitted, reject cleanly (`400`) with the list of registered school subjects and guide the teacher to ask Admin to register it (never silently inventing duplicate spelling variants).
  - **Exam File Imports (JSON/CSV/Smart Import):** On the import preview screen, the teacher selects from the school's registered Subject dropdown (auto-preselected if the file's `subject_tag` matches a registered subject or code; otherwise defaults to `"General"` with a clear inline prompt to choose a registered subject).
  - **Legacy Full DB Import (`legacy_db_import.py`):** Preserves historical school data by running the same auto-backfill into `subjects` immediately after importing a legacy database so zero historical exams fail.

#### UI, Analytics & Copilot
- **Admin School Settings (`templates/admin_school_settings.html` + `web/app/p-host/admin/school-settings/page.tsx`):** New **Courses & Subjects Registry** card (right alongside Classes & Streams): add subject (Name, Code, Department), toggle active/inactive, rename (propagates cleanly to linked exams' `subject_tag`), merge duplicate subject aliases (e.g., merge `"Maths"` into `"Mathematics"`, updating linked exams and soft-deleting the alias), delete unused subject, or one-click seed standard catalog.
- **Teacher Exam Create / Settings / Import UI (Offline + Online):** Replace free-text `<input name="subject_tag">` with a searchable `<select>` dropdown bound strictly to the school's active registered `subjects` (if editing a legacy exam whose subject was later archived, display it as the currently selected option with an `(Archived)` note so saving never breaks).
- **Analytics & AI Context:** Enrich School Analytics & Copilot context snapshots with **Department-level performance rollups** (`STEM`, `Languages`, `Humanities`, `Commercial`) and **Registered Subjects without exams yet** (curriculum coverage gaps).
- **Admin Copilot:** Tools `manage_school_subjects` (`list` / `add` / `update` / `archive` / `merge` / `seed_standard`, with Undo snapshots).
- **Teacher Copilot:** Auto-validates subject choices against the school's registered catalog when creating/editing/importing exams and suggests exact registered subject names.

---

### Pillar 6: Automatic Feature Usage Intelligence (School Admin + Developer HQ `/hq`)

#### Canonical Feature Registry (`cognitara/services/usage_telemetry.py` & `web/lib/usage-telemetry.ts`)
Maintain ONE canonical catalog of 28 tracked CogniTara features across 6 categories so "Never Used" / "Underused" detection is deterministic and accurate:
- **Admin Operations:** `admin_dashboard`, `student_management`, `pending_approvals`, `teacher_management`, `exam_handover_delegation`, `subject_catalog`, `school_settings`, `school_analytics`, `class_analytics`, `results_export`, `live_proctoring_support`, `audit_logs`, `legacy_db_import`, `usage_insights_view`
- **Common Entrance:** `ce_studio_overview`, `ce_exam_authoring`, `ce_teacher_delegation`, `ce_applicant_admissions`, `ce_cutoff_simulator`
- **Teacher Workflows:** `teacher_exam_authoring`, `question_difficulty_balancing`, `smart_document_importer`, `bulk_csv_import`, `teacher_student_registration`, `teacher_live_support`, `teacher_analytics_progression`
- **Student Exam Experience:** `student_exam_taking`, `student_result_review`, `ce_student_exam_taking`
- **AI Copilot:** `admin_copilot`, `teacher_copilot`, `copilot_web_search`, `copilot_diagram_studio`
- **Cloud & Sync:** `cloud_portal_sync`

#### Data Model (Privacy-Safe Daily Rollups, Multi-PC Safe)
- **[Spec Call] Multi-PC Primary Key (`source_instance_id`):** Include `source_instance_id` (`'portal'` for Online Portal; deterministic 12-char machine hash for each Desktop Studio PC) in the PK so schools running multiple exam-lab PCs aggregate accurately with `SUM` across instances and `GREATEST`/idempotent upsert per instance (zero dropped secondary-PC hits and zero double-counting on re-sync).
- **SQLite table `usage_feature_daily`:**
  - `day_bucket TEXT NOT NULL` (`YYYY-MM-DD` UTC)
  - `feature_key TEXT NOT NULL`
  - `role TEXT NOT NULL` (`'admin'`, `'teacher'`, `'student'`, `'ce_student'`, `'system'`)
  - `surface TEXT NOT NULL DEFAULT 'offline'` (`'offline'`, `'online'`)
  - `source_instance_id TEXT NOT NULL DEFAULT 'local'`
  - `device_class TEXT NOT NULL DEFAULT 'desktop'` (`'desktop'`, `'mobile'`, `'tablet'`)
  - `hit_count INTEGER NOT NULL DEFAULT 0`
  - `error_count INTEGER NOT NULL DEFAULT 0`
  - `total_duration_ms INTEGER NOT NULL DEFAULT 0`
  - `unique_actors_json TEXT NOT NULL DEFAULT '[]'` (JSON array of salted 8-char SHA-256 actor hashes for that day, capped at 500 - zero PII)
  - `hourly_hits_json TEXT NOT NULL DEFAULT '{}'` (map `"00".."23"` -> count for peak-hour heatmap)
  - `last_used_at DATETIME DEFAULT CURRENT_TIMESTAMP`
  - `PRIMARY KEY (day_bucket, feature_key, role, surface, source_instance_id, device_class)`
- **Postgres table `portal_usage_feature_daily`:** Same schema + `school_id UUID NOT NULL`, PK `(school_id, day_bucket, feature_key, role, surface, source_instance_id, device_class)`, plus `updated_at TIMESTAMPTZ`. Serves **both**:
  1. Each School Admin's online `/p-host/admin/usage-insights` (filtering `WHERE school_id = $1`, merging all offline PCs + online Portal rollups).
  2. **Developer HQ (`/hq`)** cross-school adoption analytics (aggregating across schools: reporting-school adoption %, active-school count, top used features, zero-adoption features, offline vs. online split, mobile vs. desktop split).

#### Passive Automatic Collection (Zero Surveys, <1ms Overhead)
- **Offline Flask (`cognitara/__init__.py`):** Lightweight `@app.before_request` (record start timer) + `@app.after_request` hook that maps `(request.path, request.method, session role)` via an O(1) prefix/regex table to `feature_key` (ignoring static assets, heartbeats `/heartbeat`, `/ce_heartbeat`, polling endpoints, and healthchecks so high-frequency pings don't skew feature counts), and upserts `usage_feature_daily` safely (never failing a user request if DB is busy).
- **Online Next.js:** Lightweight `recordPortalFeatureUsage(...)` helper invoked asynchronously (`void recordPortalFeatureUsage(...)` - non-blocking) inside portal API handlers and Copilot routes, plus a lightweight page-view beacon `POST /api/v1/portal/usage-insights` for client-navigated pages.
- **Bidirectional Telemetry Sync:**
  - Desktop -> Cloud HQ: `syncSqliteBufferToOnlinePortal` (`web/lib/portal-sync.ts`) AND a dedicated lightweight push `POST /api/v1/telemetry/usage` (called from `desktop/src/main/cloud-auth.ts` authenticated with the school's cloud token) upsert the last 30 days of `surface='offline'` rows keyed by `source_instance_id`.
  - **[Spec Call] Cloud -> Desktop Visibility:** `exportOnlinePortalDelta` also returns the last 30 days of `surface='online'` rows for that school so Offline Desktop `/admin/usage-insights` shows combined Offline + Online school usage once synced.

#### Automated Analysis Engine (No Manual Input Required)
Computes deterministic, actionable findings for any window (`7d`, `30d`, `90d`, `all`):
1. **Adoption Score (%):** `(active_features / total_applicable_features) * 100`.
2. **Top Used Features:** Ranked by total interactions + distinct active actors + share of activity.
3. **Rarely Used Features:** Used 1-3 times in window (signals friction or trial without habit).
4. **Unused / Dormant Features (0 Uses):** Exact list of registered features with zero hits in the period, grouped by role (`Admin`, `Teacher`, `Student`, `Copilot`, `Common Entrance`), with a concise explanation of what each unused feature unlocks.
5. **Role Engagement & Device Mix:** Admin vs. Teacher vs. Student vs. Copilot activity shares; Desktop vs. Mobile vs. Tablet percentages; Peak Hours chart.
6. **Reliability Signals:** Features with elevated `error_count / hit_count` ratios flagged automatically.
7. **Auto-Generated Recommendations:** Deterministic plain-English coaching bullets (e.g., *"Teachers have not used Smart Document Importer or Bulk CSV Import in the last 30 days. Sharing these tools can cut exam typing time significantly."*, *"68% of student exams run on mobile devices."*).

#### UI & Copilot
- **School Admin Dashboard:** New **`Usage & Adoption`** page (`/admin/usage-insights` offline + `/p-host/admin/usage-insights` online), linked from Admin sidebar & School Analytics, with KPI cards (Adoption Rate, Total Actions, Active Staff/Students, Unused Features), interactive timeframe switcher (`7d` / `30d` / `90d`), Top Used horizontal bar chart, Zero-Usage Feature Discovery cards, Role/Device breakdown, Peak Hours strip, and Printable Executive Usage Report.
- **Developer HQ (`/hq`):** New **`Usage telemetry`** tab (`HqUsageTelemetryTab` + `GET /api/v1/hq/usage-telemetry`). **[Spec Call] HQ Denominator Clarity:** Displays `"% of Reporting Schools (v2.21+)"` alongside `"Reporting Schools / Total Active Schools"` so feature adoption stays accurate during gradual school upgrades, plus total hits, offline vs. online split, zero-adoption feature alerts, and per-school adoption leaderboard.
- **Admin Copilot:** New `/usage-insights` slash command + read tool `get_usage_insights_report` so Admins can ask *"How are people using the app?"*, *"Which features are teachers not using?"*, or *"Give me an automatic feedback report on app adoption"* and get visual charts + zero-usage callouts + recommendations instantly.

---

## 6. Bidirectional Sync Contract

All new tables and columns participate cleanly in `syncSqliteBufferToOnlinePortal` (`web/lib/portal-sync.ts`), `exportOnlinePortalDelta` (`web/lib/portal-sync.ts`), and `api_internal_portal_merge_online` (`cognitara/routes/internal_desktop.py`) using **LWW (`updated_at`) + soft-delete (`deleted_at`) tombstones** so revocations, merges, and settings edits never silently resurrect or get overwritten:
- `subjects` <-> `portal_subjects` (keyed by `sync_uid` + `updated_at` / `deleted_at`, propagating renames/merges to linked `exams.subject_id` / `subject_tag`)
- `ce_teacher_permissions` <-> `portal_ce_teacher_permissions` (keyed by `sync_uid` + `updated_at` / `deleted_at`)
- `exam_collaborators` <-> `portal_exam_collaborators` (keyed by `sync_uid` + `updated_at` / `deleted_at`)
- `school_settings.teacher_student_registration_mode` <-> `portal_school_settings.teacher_student_registration_mode` (LWW by `updated_at` in both directions)
- `pending_registrations` (SQLite) <-> `portal_students WHERE status='pending'` (Postgres) including `registered_by_role`, `registered_by_teacher_id`, `registered_by_name`
- `questions.difficulty`, `ce_questions.difficulty`, `exams.difficulty_balance_mode` / `difficulty_mix_*`, `ce_exams.difficulty_balance_mode` / `difficulty_mix_*`
- `usage_feature_daily` <-> `portal_usage_feature_daily` (keyed by `(day_bucket, feature_key, role, surface, source_instance_id, device_class)`: Desktop pushes `surface='offline'`, Portal returns `surface='online'` so both dashboards show combined metrics without double-counting)

---

## 7. Left to the Builder (Implementation Discretion)

- Exact CSS class naming and visual polish details matching the existing CogniTara monochrome/editorial design tokens (`_ct_shell.html` / `ct-ui.css` and Next.js portal styles) in both light and dark modes.
- Internal helper decomposition and file splitting so modules stay focused and clean.
- Exact Playwright QA test fixtures and screenshot verification matrix covering light/dark/mobile/desktop across Offline Studio, Online Portal, and Developer HQ.
