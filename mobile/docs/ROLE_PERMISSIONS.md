# Role Permissions & Security Matrix

Every permission below is enforced **both on the server (`web/app/api/v1/`) and in the mobile client UI & route guards**. Never trust client state alone.

## Role Matrix

| Capability | Student | Teacher | Administrator |
| --- | --- | --- | --- |
| Tabs | Home, Exams, Results, Profile | Home, Papers, Copilot, Classes, Profile | Home, Papers, Copilot, People, Profile |
| Copilot access | Forbidden (403 server + tab absent) | Permitted (teacher tools only) | Permitted (admin tools only) |
| Take timed exams (Regular + JAMB) | Own eligible papers only | Preview only | Preview / Test run only |
| Unreleased answer keys | **Never returned by server** | Own/collaborated papers | Read-only inspection |
| Create/edit Regular papers & questions | Forbidden | Own/assigned classes & collaborator editors | **Forbidden (403 server + UI blocked)** |
| Create JAMB CBT papers | Forbidden | Permitted (`standardized/exams` POST) | **Forbidden (403 server + UI blocked)** |
| Start/stop/transfer/share Regular & JAMB papers | Forbidden | Own / co-teacher papers | Permitted (oversight & launch) |
| Author Common Entrance exams & questions | Forbidden | Only if explicitly delegated (`questions_only` / `exam_manager` / `full_access`) | Permitted (`admin-compose` is CE-only) |
| Manage Common Entrance applicants, cutoff, decisions, delegation | Forbidden | Per CE delegation tier | Permitted |
| Live support (pause, resume, +/- time, reset warnings, force submit) | Request resume only | Assigned exams | School-wide |
| Register students | Self-registration (`pending`) if school allows | Only per `teacher_student_registration_mode` (`disabled`, `pending_approval`, `direct_approved`) | Permitted (students, teachers, co-admins) |
| Release / withhold results | Forbidden | Per school policy (`teachers_can_release_results`) | Permitted (individual & bulk) |
| School cloud switches, settings, subjects, grading, audit logs, backups | Forbidden | Forbidden | Permitted |

## Non-Negotiable Security Rules

1. **Zero Role Selector on Sign-In:** The mobile app sends `school_code`, `username`, and `password` with `role: "auto"`. The server resolves the authenticated role and school gate.
2. **Credential Privacy:** Unknown accounts and wrong passwords return the exact same error (`Invalid username or password.`). School pause/access notices are displayed only after verifying credentials.
3. **Strict School Isolation:** Every query is scoped to `session.schoolId` on the server; client preferences (theme, tour completion, Copilot topic log) are keyed by `(schoolCode, role, username)`.
4. **No Embedded Secrets:** No Neon connection strings, AI provider keys, or signing secrets exist in `mobile/`. Session tokens are stored in `expo-secure-store` (Android Keystore / iOS Keychain).
5. **Common Entrance Isolation for Admin:** `admin-compose`, admin imports, admin Copilot tools, and deep links to regular/JAMB editors are blocked for admins both on the client router and on server endpoints.
6. **Student Exam Integrity:** Timer expiry, scoring, and final single submission are authoritative on the server. Students cannot receive unreleased answer keys or explanations.
