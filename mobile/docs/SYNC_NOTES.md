# Desktop & Cloud Bidirectional Synchronisation Notes

## End-to-End Lifecycle

1. **Desktop Backup Push (`POST /api/v1/portal/sync`):** CogniTara Desktop pushes a snapshot of `exam.db` records (`admins`, `teachers`, `students`, `exams`, `sections`, `groups`, `questions`, `attempts`, `ce_*`, `school_settings`, `subjects`) tagged with `local_id` and `sync_uid`.
2. **Mobile Online Mutations:** Every create/edit/submission made from the CogniTara Mobile app writes through the authenticated portal APIs (`web/app/api/v1/portal/*`), which:
   - Assign `local_id >= 100001` (or deterministic `sync_uid` for attempts/permissions) to avoid colliding with desktop SQLite autoincrement IDs.
   - Mark `created_online = TRUE` and `updated_at = NOW()` (and `synced_to_desktop = FALSE`, `origin = 'online'` on `portal_attempts`).
   - Record an entry in `portal_audit_logs`.
3. **Desktop Idempotent Delta Import (`GET/POST /api/v1/portal/sync/delta`):**
   - Desktop fetches unsynced online attempts, newly created exams/questions/sections/groups, new/edited students/teachers, and Common Entrance records since `online_synced_at`.
   - Upserts idempotently by `(sync_uid)` or `(origin_local_id)` so running import twice imports every record **exactly once**.
   - Acknowledges imported `attempt_ids` / `sync_uids`, setting `synced_to_desktop = TRUE` and updating `schools.online_synced_at`.

## Mobile Client Guarantees

- Never fabricate a "Saved" or "Imported" confirmation before server acknowledgement.
- Surface pending unsynced counts accurately from `/api/v1/portal/control` (`counts.unsynced_submissions`, `counts.online_created_exams`, `counts.online_created_questions`, `counts.online_created_students`).
- During active student exam sittings, store pending answer diffs locally under `(schoolCode, username, attemptId)`, mark them `"Pending sync"` while offline, flush in order on reconnect, and reconcile `remaining_seconds`, `is_paused`, and `force_submitted` from the server response.
- Common Entrance records live in separate `portal_ce_*` tables and never mix with regular `portal_exams` / `portal_students` joins until explicit enrolment approval creates a `portal_students` row.
