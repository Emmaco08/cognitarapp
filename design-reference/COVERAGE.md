# CogniTara Mobile V11 · Administrator review

## Scope

Interactive monochrome mobile design based on the CogniTara source at [5a408bf](https://github.com/Emmaco08/cognitarapp/tree/5a408bf). The reference was the portal implementation and desktop server code. No production school was accessed. The mobile design has its own fictional, in-memory records. The fictional account determines the role after sign-in. Use only fictional information. A refresh restores the example records. Sign-in, appearance, tour status, recent task IDs and onboarding preferences can persist in the browser.

## Feature comparison

Portal page names below are relative to `web/app/p-host/admin`. The associated routes are under `web/app/api/v1/portal`. Desktop modules are in `cognitara/routes/admin`.

| Reference | Mobile location | What can be tried |
| --- | --- | --- |
| Dashboard, `control` API, `dashboard.py` | Home → Manage access | Server, teacher and student access, custom pause notice, school ID, independent confirmation and role checks on the next sign-in. The home status graphic is drawn in real time. |
| `exams-management`, `exam/[examId]/preview`, `exams/[examId]` API, `exams.py` | Papers → Exam details | Search, class and status filters, select visible, bulk or individual start, stop, deactivate with a reason, restore, delete, rule changes, preview, test run, export JSON, print, transfer and collaborators. Live attempts must finish before stopping. |
| `add-exam`, `jamb-cbt`, `common-entrance`, `common_entrance.py` | Papers → Common Entrance | **Only Common Entrance exams and questions can be created by an admin.** The portal’s Add Exam redirect is preserved as a direct entrance workspace. The existing admin JAMB builder is intentionally excluded per the mobile brief. Teachers retain regular and JAMB authoring. |
| `common-entrance` API, `common_entrance.py` | Common Entrance → Entrance paper | Create or edit an entrance paper, set timing, score threshold, question limit, calculator and warning rules. Add sections, groups, passages, images, formulas, questions, explanations, difficulty mix, bank items and Copilot selections. Preview and start or stop. |
| Same references | Common Entrance → Applicants, Merit list, Cutoff, Entrance analytics | Walk-in registration, generated login details, review notes, filters, individual and batch decisions, approvals by score, class placement, resetting records, reviewing warnings, capacity and threshold experiments, CSV, spreadsheet and print. Approval adds a pupil to the local directory. |
| Same references | Common Entrance → Teacher access, Entrance settings, Live | Per-paper and school-wide delegation with three access levels. Registration, title, institution, session, batch, visibility, monitoring and default cutoff controls. Open an unscored applicant for a live paper to try pause, resume, time adjustment, warnings and submission. |
| `teachers`, `students`, `student/[studentId]`, `pending-students`, add and edit pages, `roster` API, `users.py` | People | Find and filter students, teachers and admins. Add, edit, remove, review pending entries, upload a photo, set a temporary password, assign classes and form teachers, hand over papers, promote, retain and graduate. The three primary example accounts stay available. |
| `support`, `LiveSupportConsole.tsx`, `support.py` | Home → Live support | Session filters, heartbeat status, resume requests, time adjustments, warning resets, pause, resume and force submission individually or in bulk. Regular student support also uses a same-origin browser channel between open tabs. |
| `results`, `exam-attempts`, `school-analytics`, `class/[className]/analytics`, `results.py` | Home → Results, Analytics. Profile → Exam attempts | Search and filter, inspect a script, see answer details for submissions made in the current session, release or withhold one or many grades, reset attempts, print, CSV, class and school breakdowns, distributions, rankings and subject averages. |
| `audit-logs`, `warning-logs`, `usage-insights`, `dashboard.py` | Profile → Insights | Role filters, search, grouped warnings and clearing, CSV, date ranges, usage and recommendations. |
| `school-settings`, `subjects` and `settings` APIs, `settings.py` | Profile → School settings | School details and crest, academic session, class presets and custom classes, subject catalogue, merging and archiving, custom grading bands, preview grades, defaults, teacher permissions, registration policy, answer review and AI provider preferences. |
| `cloud`, `AdminCloudViews.tsx`, `settings.py` | Profile → Licence & payments, Cloud backups, School settings → Data | Licence status, voucher interaction, desktop and renewal links, receipt, backup schedule, snapshot list and export, desktop change queue, legacy import and database health. |
| Portal account and Copilot tools | Profile and Copilot | Edit the primary profile, photo, password, notifications, appearance, updates, Copilot preferences, tools, conversations and school-specific follow-ups. Requests to write regular exams are redirected to Common Entrance. |

## Walkthrough

1. From Home, pause teacher access, add a notice and sign out. Try the teacher sign-in, then return as the admin to restore it.
2. In Papers, open Cell biology. Preview, test and start the paper. Use Biology to see how an active sitting is handled.
3. In Common Entrance, create an exam, set its structure, add a question and start it. Register an applicant for that paper, then open the applicant and start a sitting. Use the existing Junior entrance scores to compare cutoffs and try approving a batch.
4. Open People, review student approvals and inspect a teacher’s papers. Try a handover and open the affected paper.
5. In School settings, edit a grade band, apply it and check Results. Use Manage access → Desktop import to view session changes.

## Integration limits

This is a design review build. Sign-in and permissions are local UI behaviour. Only the three supplied accounts can sign in. Added accounts, credentials, decisions, role permissions, schedule changes and monitoring preferences are examples for evaluating the flow. No school records, licensing, payments, backups, AI requests or desktop databases are connected. Copilot uses scripted responses and local examples. Import, licence redemption, update, database and backup operations illustrate the flow. The exported snapshot is a JSON summary. It cannot restore a desktop database. The spreadsheet export uses an Excel-readable HTML table. The two external links open the public CogniTara licence and download pages.

Usage, historical attempts and warning records include fictional fixtures. Historical records may have totals only. Entrance sittings model controls without a separate candidate client or an incoming resume-request feed. The phone does not handle real AI provider keys, database uploads, desktop licence files or hardware activation. Server-side enforcement, authenticated synchronisation, integrity checks, full historical data, real-time events across devices, AI and billing integrations remain production work. The implementation was reviewed against the named source revision. Changes in the deployed portal since that revision could differ.

