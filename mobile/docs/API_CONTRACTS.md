# CogniTara Mobile API Contracts

Base URL is configured via `EXPO_PUBLIC_API_BASE_URL` (default `https://portal.cognitara.net` for production/preview, `http://10.0.2.2:3000` or loopback for isolated local development).

## Authentication Header & Cookie Interop

- **Native Android / iOS:** Sends `Authorization: Bearer <token>` loaded from `expo-secure-store` (`ct_mobile_session_token`).
- **Web preview:** Supports both `Authorization: Bearer <token>` and the `ct_portal_session` HttpOnly cookie.
- **Server enhancement on `mobile/android-ios`:**
  - `web/lib/portal-auth.ts`: `getPortalSessionFromRequest(req)` checks `Authorization: Bearer <token>` first, then falls back to `ct_portal_session` cookie.
  - `web/app/api/v1/portal/auth/login/route.ts`: Supports `role: "auto"` (auto-resolves across `portal_admins` / `users_hq` / `portal_teachers` / `portal_students`, checks credentials before school access switches, returns uniform 401 copy, returns `token` alongside the cookie, and includes `school_notice` when paused).
  - `web/app/api/v1/portal/auth/me/route.ts`: Supports `PATCH` for authenticated self-service `full_name` and `password` updates (verifying `current_password` before hashing new password with Werkzeug-compatible scrypt/pbkdf2 and updating `updated_at` for desktop sync).

## Portal Endpoints (30 Routes)

| Group | Route | Methods | Purpose |
| --- | --- | --- | --- |
| Discovery & Auth | `/api/v1/portal/resolve` | `GET` | Lookup school by `?code=CT-XXXXX` |
| Discovery & Auth | `/api/v1/portal/recover-school-id` | `POST` | Recover School ID by owner email |
| Discovery & Auth | `/api/v1/portal/auth/login` | `POST` | Authenticate user (`school_code`, `username`, `password`, `role: "auto"`) |
| Discovery & Auth | `/api/v1/portal/auth/me` | `GET`, `PATCH` | Session validation, school gate, CE grants, self-service profile/password update |
| Discovery & Auth | `/api/v1/portal/auth/logout` | `POST` | Clear session cookie |
| Discovery & Auth | `/api/v1/portal/register` | `GET`, `POST` | School classes, username check, student self-registration (`pending`) |
| Student | `/api/v1/portal/student/dashboard` | `GET` | Available, active, completed exams + released results + academic stats |
| Student | `/api/v1/portal/student/exams/[examId]/start` | `POST` | Start or resume attempt (regular & JAMB); returns sanitized questions (no answers) + server deadline |
| Student | `/api/v1/portal/student/attempts/[attemptId]/sync` | `POST` | Heartbeat, save answers, flags, warnings, resume request, receive server time/pause/force-submit state |
| Student | `/api/v1/portal/student/attempts/[attemptId]/submit` | `POST` | Idempotent final submission & server grading |
| Student | `/api/v1/portal/student/results/[attemptId]` | `GET` | Released score & permitted answer review (unreleased keys omitted) |
| Authoring | `/api/v1/portal/exams` | `GET`, `POST`, `PATCH`, `DELETE` | List, create (teacher only), update, delete exams |
| Authoring | `/api/v1/portal/exams/[examId]` | `GET`, `PATCH` | Single exam details, sections, groups, collaborators, transfer, bulk status |
| Authoring | `/api/v1/portal/exams/[examId]/questions` | `GET`, `POST`, `PATCH`, `DELETE` | Question list (teacher/admin read) & CRUD (teacher only) |
| Authoring | `/api/v1/portal/exams/[examId]/questions/bulk` | `POST` | Bulk question import & undo restore (teacher only) |
| JAMB CBT | `/api/v1/portal/standardized/catalog` | `GET` | Subjects, years, modes, question bank availability |
| JAMB CBT | `/api/v1/portal/standardized/exams` | `GET`, `POST`, `PATCH` | List, create (teacher only), toggle JAMB CBT papers |
| Live & Results | `/api/v1/portal/support` | `GET`, `POST` | Active sessions, pause/resume/add/subtract time/reset warnings/approve resume/force submit |
| Live & Results | `/api/v1/portal/results` | `GET`, `POST` | Submissions, script review, toggle release, force submit |
| Live & Results | `/api/v1/portal/analytics` | `GET` | Class and school performance metrics |
| Admin / People | `/api/v1/portal/control` | `GET`, `PATCH` | School ON/OFF switches, notice, sync summary, backups |
| Admin / People | `/api/v1/portal/roster` | `GET`, `POST`, `PATCH`, `DELETE` | Students, teachers, co-admins, pending approvals, promotion, attempt reset |
| Admin / People | `/api/v1/portal/teacher/students` | `GET`, `POST` | Teacher-scoped student list & conditional registration |
| Admin / People | `/api/v1/portal/common-entrance` | `GET`, `POST` | Full Common Entrance exams, sections, questions, applicants, approvals, delegation, settings |
| Admin / People | `/api/v1/portal/settings` | `GET`, `POST` | School profile, logo, classes, presets, grading bands, bulk release, AI config, reg policy |
| Admin / People | `/api/v1/portal/subjects` | `GET`, `POST`, `PATCH`, `DELETE` | Subject catalogue, merge, seed standard subjects |
| Admin / People | `/api/v1/portal/logs` | `GET`, `DELETE` | Audit logs and proctoring warning logs |
| Admin / People | `/api/v1/portal/usage-insights` | `GET`, `POST` | Feature adoption score, telemetry ingestion |
| Desktop Sync | `/api/v1/portal/sync`, `/api/v1/portal/sync/delta` | `GET`, `POST` | Desktop backup push & idempotent cloud-to-desktop delta import |

## Copilot AI Endpoints (13 Routes, Teacher & Admin Only)

`/api/v1/ai/copilot-welcome`, `/copilot-chat`, `/copilot-agent`, `/copilot-execute`, `/copilot-questions`, `/parse-questions`, `/copilot-threads`, `/copilot-threads/[threadId]`, `/copilot-memories`, `/copilot-playbooks`, `/copilot-saved-prompts`, `/copilot-feedback`, `/copilot-feedback/ingest`.

## Error & Retry Semantics

- Every mutation waits for HTTP `2xx` + `ok: true` before confirming success.
- Network timeouts / `5xx` during exam sittings keep pending answers in persistent local state, visibly flag "Pending sync", retry with exponential backoff, and reconcile `remaining_seconds` from the server on reconnect.
- Submission requests include deterministic `attempt_id` + client idempotency key so retries never double-score or duplicate attempts.
