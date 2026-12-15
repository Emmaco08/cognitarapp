# CogniTara Mobile V11 Feature Parity Matrix (166 Measured States)

Reference: `design-reference/handoff/replication.json` @ `bbcbf8595603aba32a3cc50557bb7303659f7d46`

## Shared Surface (14 States)

| State IDs | Route | Backend Service | Notes |
| --- | --- | --- | --- |
| `shared-intro` .. `shared-intro.5` | `/(auth)/intro` | Local preference (`first_visit_done`) | 6-chapter morphing 3D particle universe + launch Luminary C morph, swipe, theme toggle, Skip |
| `shared-school`, `.help`, `.invalid` | `/(auth)/school` | `GET /api/v1/portal/resolve` | Normalises `CT-XXXXX`, shows school identity, help sheet, invalid alert |
| `shared-login`, `.error`, `.help` | `/(auth)/login` | `POST /api/v1/portal/auth/login` (`role: "auto"`) | Zero role selector; 340ms shake, 310ms alert, preserve username, clear/mask password, focus password, school pause notice after credentials check |
| `shared-register`, `shared-pending` | `/(auth)/register`, `/(auth)/pending` | `GET/POST /api/v1/portal/register` | School class list lookup, validation, pending approval state |

## Student Surface (30 States)

| State IDs | Route | Backend Service | Notes |
| --- | --- | --- | --- |
| `student-home`, `.invite` | `/(student)/(tabs)/home` | `GET /api/v1/portal/student/dashboard` | Greeting, swipeable featured exam banner with `SignatureMotif`, clear-sky state, stats, more exams, latest results, dismissible 7-step tour invite |
| `student-exams`, `.active`, `.done` | `/(student)/(tabs)/exams` | `GET /api/v1/portal/student/dashboard` | Segmented tabs: Available, In progress, Completed |
| `student-brief` | `/(student)/brief` | `POST /api/v1/portal/student/exams/[examId]/start` | Time limit, question count, calculator rules, agreement checkbox |
| `student-sit`, `.jamb`, `.calc`, `.figure`, `.map`, `.passage`, `.paused`, `.submit` | `/(student)/sit` | `POST .../start`, `POST .../sync`, `POST .../submit` | Ordinary & JAMB multi-subject sitting, per-section counts, expandable serif passage, zoomable figure, KaTeX math, no-history calculator, grid map, flag, pause/resume approval, offline queue & reconnect timer reconciliation, server-authoritative clock |
| `student-finished`, `.timeout` | `/(student)/finished` | `POST .../submit` | Submission receipt, automatic timeout handling, pending vs released CTA |
| `student-results`, `student-score`, `student-summary` | `/(student)/(tabs)/results`, `/(student)/score`, `/(student)/summary` | `GET /api/v1/portal/student/dashboard`, `GET .../results/[attemptId]` | Score dial, term average, released scores only; unreleased answer keys never exposed |
| `student-profile`, `student-editMe`, `student-password`, `student-system` | `/(student)/(tabs)/profile` + modals | `GET/PATCH /api/v1/portal/auth/me`, `POST .../logout` | Profile edit, password change, appearance, notifications, replay 7-step tour |
| `student-tour.01` .. `student-tour.07` | Overlay | Local account-scoped preference | 7 spotlight steps, inert practice screens, swipe/keyboard/buttons |

## Teacher Surface (46 States)

| State IDs | Route | Backend Service | Notes |
| --- | --- | --- | --- |
| `teacher-home`, `.invite` | `/(teacher)/(tabs)/home` | `/api/v1/portal/exams`, `/support`, `/results` | Hero create desk, active sittings, recent papers, 8-step tour invite |
| `teacher-papers`, `.methods`, `teacher-create`, `teacher-jamb`, `teacher-import` | `/(teacher)/(tabs)/papers` + sub-routes | `/api/v1/portal/exams`, `/standardized/catalog`, `/standardized/exams`, `/api/v1/ai/parse-questions`, `.../questions/bulk` | Manual, file/AI import, JAMB CBT builder, Copilot creation methods |
| `teacher-paper`, `teacher-paperSettings`, `teacher-organise`, `.section`, `.group`, `teacher-bank`, `teacher-compose`, `.math`, `teacher-preview` | `/(teacher)/paper/*` | `/api/v1/portal/exams/[examId]`, `.../questions` | Sections, shared passage/image groups, inline math/chemistry authoring, explanations, difficulty, draft recovery, preview, launch/stop |
| `teacher-live`, `.session` | `/(teacher)/live` | `GET/POST /api/v1/portal/support` | Pause, resume, pause all, +/- time, reset warnings, approve resume, force submit |
| `teacher-classes`, `teacher-addPerson`, `teacher-person`, `teacher-progression`, `teacher-analytics`, `teacher-reports`, `teacher-report` | `/(teacher)/(tabs)/classes` + sub-routes | `/teacher/students`, `/roster`, `/analytics`, `/results` | Assigned classes, conditional student registration, student profiles, progression, class analytics & grade release (when permitted) |
| `teacher-entrance`, `teacher-entryDesk` | `/(teacher)/entrance` | `GET/POST /api/v1/portal/common-entrance` | Gated strictly by `teacher_has_ce_access` and tier (`questions_only`, `exam_manager`, `full_access`) |
| `teacher-copilot`, `.recommended`, `teacher-toolbox`, `teacher-library`, `teacher-memory`, `teacher-favorites`, `teacher-workspace` | `/(teacher)/(tabs)/copilot` + sub-routes | `/api/v1/ai/copilot-*` | Full Teacher Copilot with 18-topic personalisation, particle morphing, streaming, approval cards |
| `teacher-profile`, `teacher-editMe`, `teacher-password`, `teacher-system`, `teacher-tour.01`..`08` | `/(teacher)/(tabs)/profile` + overlay | `/api/v1/portal/auth/me` | Profile, settings, 8-step spotlight tour |

## Administrator Surface (76 States)

| State IDs | Route | Backend Service | Notes |
| --- | --- | --- | --- |
| `admin-home`, `.invite`, `admin-cloud`, `.pause`, `admin-importStatus` | `/(admin)/(tabs)/home`, `/(admin)/cloud` | `GET/PATCH /api/v1/portal/control`, `/sync/delta` | Live `AdminOrbit` status graphic, server/teacher/student power toggles, pause notice, School ID, desktop import queue |
| `admin-papers`, `admin-paper`, `.start`, `admin-preview`, `admin-testRun`, `admin-sharing`, `admin-rules` | `/(admin)/(tabs)/papers` + sub-routes | `/api/v1/portal/exams`, `/exams/[examId]` | Inspection, preview, test run, start/stop/deactivate/restore/delete, transfer/collaborators. **Regular & JAMB creation/question writes strictly blocked.** |
| `admin-entrance`, `admin-entryForm`, `admin-entryDesk`, `admin-organise`, `admin-compose`, `admin-bank`, `admin-readerExam`, `admin-decisions`, `.applicant`, `admin-merit`, `admin-cutoff`, `admin-entryInsights`, `admin-delegates`, `admin-ceSettings`, `admin-ceLive` | `/(admin)/entrance/*` | `GET/POST /api/v1/portal/common-entrance` | Complete Common Entrance authoring, sections/groups/questions, applicants, walk-in registration, merit list, cutoff simulator, decisions/enrolment, teacher delegation, live support |
| `admin-people`, `.teacher`, `.admin`, `admin-member`, `admin-memberForm`, `.teacher`, `.admin`, `admin-pendingList`, `admin-progression` | `/(admin)/(tabs)/people` + sub-routes | `GET/POST/PATCH/DELETE /api/v1/portal/roster` | Full school roster CRUD, pending student approvals, teacher assignments & exam handovers, promotion/graduation |
| `admin-live`, `.session`, `admin-reports`, `admin-report`, `admin-releases`, `admin-attempts`, `admin-analytics`, `admin-classStats` | `/(admin)/live`, `/reports`, `/analytics` | `/support`, `/results`, `/settings` (`bulk_release_results`), `/analytics` | School-wide live invigilation, script inspection, individual & bulk grade release, attempt resets, school/class analytics |
| `admin-logs`, `admin-warnings`, `admin-usage` | `/(admin)/logs`, `/warnings`, `/usage` | `/logs`, `/usage-insights` | Audit log, proctoring warnings with clear, feature adoption insights |
| `admin-settings`, `admin-identity`, `admin-classSetup`, `admin-subjects`, `admin-grading`, `admin-scheme`, `admin-provider`, `admin-storage`, `admin-billing`, `admin-backups` | `/(admin)/settings/*` | `/settings`, `/subjects`, `/control` | School identity/crest, academic session, class presets, subject catalogue/merge/seed, custom grading bands, teacher policies, AI preferences, licence/cloud backups |
| `admin-copilot`, `.recommended`, `admin-toolbox`, `admin-library`, `admin-memory`, `admin-favorites` | `/(admin)/(tabs)/copilot` + sub-routes | `/api/v1/ai/copilot-*` | Admin Copilot tools; redirects/blocks regular & JAMB authoring |
| `admin-profile`, `admin-editMe`, `admin-password`, `admin-system`, `admin-tour.01`..`09` | `/(admin)/(tabs)/profile` + overlay | `/api/v1/portal/auth/me` | Profile, appearance, 9-step spotlight tour |
