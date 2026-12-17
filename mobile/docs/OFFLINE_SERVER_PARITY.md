# Mobile and the school’s offline server

**Scope:** mobile preview at `abb538f41502` plus the offline drafts and recovery upgrade. This is not a device or live-school certification.

The phone talks to the HTTPS school portal. It does **not** host a school database, talk directly to the Windows exam engine, or let a new student sign in and start a paper with no server. Continuing an already loaded attempt during a connection drop is a different capability.

## What the phone can do

| Area | Mobile path and boundary |
| --- | --- |
| Student | School lookup, sign-in, available papers, timed sitting, local pending answers, reconnect and released results. Starting an attempt and confirming submission need server responses. |
| Teacher | Classes, regular/JAMB papers, live support and reporting via the portal. Common Entrance depends on delegated access. |
| Admin | Roster, approvals, school settings, Common Entrance, live support, results and online access controls. The portal switch changes sign-in access, **not** whether Windows is running the local server. Regular/JAMB authoring stays teacher-only. |
| Updated: Admin → Manage access → Desktop import | Reads `GET /api/v1/portal/control`. Shows submissions, exams, questions, teachers and students waiting for the PC, recent paper changes and the last reported sync time. Missing counts are unknown; failed refreshes are flagged. The portal total covers these five counters, not every record in the full delta (for example, Common Entrance). |
| Updated: Admin → Manage access → Cloud backups | Lists recent snapshot metadata. Create a snapshot on the PC under **Backups → Send backup to Cloud**. Refresh on the phone to check the list. The access-control PATCH is not a backup API. |

For a cloud-to-PC import, open **Cloud → Import from Cloud** on the school computer. Desktop applies the changes locally and requests acknowledgement. Refresh the phone afterwards. A zero count or a sync timestamp alone is not proof that an individual result reached the PC.

## Staff → Papers → Offline drafts

- Sign in on this device first. Teachers can write regular paper drafts and administrators can write Common Entrance drafts without a network. Set title, class, subject and duration; add, edit or remove text and maths questions, passages, mandatory flags, explanations and A–D answer keys. A local timed **Test run** grades all questions and reveals explanations; it never starts a real sitting, creates a student record or contacts a grading API.
- Native drafts use device-only secure storage scoped to the portal, school, role, account ID and username. They stay on the device until deleted and **are not a backup**. The web preview uses memory only. Save each question explicitly. Maximum 10 drafts, 200 questions per draft, approximately 210 KiB combined. No diagrams or arbitrary files.
- Teacher **Import desktop JSON** accepts text and maths from a CogniTara Windows exam export under 200 KB. Check the keys after import. Group passages are placed alongside the question. The offline editor copies questions, not the PC's random-draw, licence, invigilation or release settings.
- Teacher **Export for PC** opens the share sheet with a **plain-text answer key**. Use only a trusted transfer method to the correct school. On the PC use Teacher → Import exam with the JSON file. The PC checks class and subject access and creates a new inactive regular paper. Do not import the same file twice. This does not merge changes with an existing paper or import admission exams.
- **Send to portal** is a separate, optional step. Reconnect, select an inactive regular paper (teacher) or Common Entrance paper (admin), choose a section and confirm. All draft questions go to the one reviewed section. The app rechecks the session and destination, rejects matching stems, and saves a pending marker before appending. It does not activate a paper or silently retry. If confirmation is lost, inspect the destination and remove any questions already added before retrying. The portal currently does not provide an atomic version check or a unique receipt for this bulk operation, so avoid concurrent writers.
- Windows file contracts: [teacher import](../../cognitara/routes/teacher.py) and [admin export](../../cognitara/routes/admin/exams.py). Portal contracts: [regular](../../web/app/api/v1/portal/exams/[examId]/questions/route.ts) and [Common Entrance](../../web/app/api/v1/portal/common-entrance/route.ts). Run `npm test -- --runInBand __tests__/offlineDrafts.test.ts` for serialization, key validation, account separation, interrupted saves, receipt and recheck tests.

## What still needs the PC or a separate integration

| Workflow | Next engineering step before exposing it on a phone |
| --- | --- |
| Sign in, start/sync/submit a sitting and invigilate on an isolated school LAN | Build a versioned, authenticated local API with equivalent school/role checks, deadlines, pause rules and duplicate-submit protection. Add trusted device pairing and verified encrypted transport on Android and iOS. Bind each session and attempt to its original school and server. Never forward a cloud credential to a user-entered host. |
| Import online changes to the PC; create or restore a local backup | Keep database files and merge operations on the PC. A future mobile request needs an authenticated desktop command, local approval for sensitive changes, and a status receipt distinguishing backup, merge and acknowledgement. Do not acknowledge imports or download the whole school's delta from mobile just to show counts. |
| Start/stop Windows server, select LAN interface, firewall, licence activation, legacy database migration, repair or updates | These depend on the host OS, local files or licence vault. Keep them desktop-only. If monitoring is needed, design an admin-scoped, read-only health report with a timestamp. Do not expose the internal desktop interface to the network. |

## Verification and references

- In `mobile/`: `npm test -- --runInBand __tests__/desktopSync.test.ts` checks the summary adapter and access acknowledgements using mocked responses.
- Before release, use a test school and two devices: disconnect during a loaded paper, answer, reconnect and verify one submission and the correct score. Import on the test PC twice; check for duplicate records, refresh all five counts and verify another school cannot see them. Test a failed refresh and an unavailable backup service.
- Portal contracts: [control](../../web/app/api/v1/portal/control/route.ts), [delta](../../web/app/api/v1/portal/sync/delta/route.ts). Mobile: [admin adapter](../src/api/admin.ts), [sitting store](../src/stores/sittingStore.ts), [role rules](../src/utils/rbac.ts).
- PC boundary: [Desktop commands](../../desktop/src/main/index.ts), [local sign-in](../../cognitara/routes/auth.py), [loopback-only desktop operations](../../cognitara/routes/internal_desktop.py).
