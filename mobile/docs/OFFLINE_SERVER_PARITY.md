# Mobile and the school’s offline server

**Scope:** source comparison against `mobile/android-ios` at `2e7d61e`, plus this mobile upgrade. This is not a device or live-school certification.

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
