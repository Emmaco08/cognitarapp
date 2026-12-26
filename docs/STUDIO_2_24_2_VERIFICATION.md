# CogniTara Studio 2.24.2

[Windows release](https://github.com/Emmaco08/cognitarapp/releases/tag/v2.24.2) · [Windows build and test run](https://github.com/Emmaco08/cognitarapp/actions/runs/51916965557)

## Upgrading a school PC

1. Finish or submit open attempts, including paused and Common Entrance attempts. Schedule the installation outside an exam session.
2. Open **Backups** and save a local backup. Keep a separate copy on another drive. On an older Studio release, do this manually before starting the upgrade.
3. Use **Settings → Updates** or download the **Setup** installer from the release. For a manual download, compare the file against the published SHA256SUMS.txt. The Windows build is unsigned. Checksums help detect damaged files but do not authenticate a publisher.
4. After restart, confirm the version in Settings. Confirm the selected school, server address and class list. Test with a practice paper on a second computer before using a live paper.

## What changed

- The updater coordinates overlapping checks and installs, checks staged files again, and verifies the release version against the package. Before installation, it checks the database for unfinished attempts, stops LAN access, checks again and verifies a backup. If preparation fails, Studio tries to restore the previous server state.
- Backups are searchable by file name, date and type. Studio checks SQLite integrity and school tables. A failed copy cannot be selected for restore. A successful check does not guarantee that a user picked the right school or date.
- The dashboard shows network requests and distinct client addresses over 60 seconds. Multiple students behind one address can count as one network client. Use Live exams to count attempts.
- Exam pages send their active session key during navigation and timeout saves. Refreshing the browser leaves the attempt active. A lost heartbeat becomes eligible for a pause after 90 seconds. A proctor transfer invalidates the previous computer's session.

## Release verification

- The [Windows job](https://github.com/Emmaco08/cognitarapp/actions/runs/51916965557) for commit `86ce235` passed. It checked 201 baseline routes, tested the frozen engine and native updater, and exercised silent installation in Program Files, a custom path with spaces and a per-user location.
- The local regression suite passed 115 tests plus a separate Chromium exam test covering answer revision, refresh, pause, resume and transfer. The JAMB checks used the synced bank of 33,484 published questions.
- The downloaded installer, updater, manifest and patch matched the release checksums. The update feed SHA-512 and all 187 patch entries passed verification. The Python archive passed its integrity check. Both exam templates carried the session key in the final save.
- In a local harness with Electron and the Windows platform simulated, the published 2.24.0 and 2.24.1 updater code accepted the 2.24.2 patch, staged it and respected cancellation. This check stopped before running the Windows installer.
- The SHA-256 of `CogniTara-Studio-Setup-2.24.2-x64.exe` is `2b724624669e9a015b3f3e18116d07201e0d595e53c52f9e17381d237d683fc3`.

## Load test findings

These are local measurements from a Linux test environment with a two-CPU quota, 24 Waitress threads, a disposable SQLite database and simulated students using loopback. Each student signed in, saved ten answers, sent two heartbeats and checked for a pause twice. The client, server and other checks shared the machine.

| Scenario | Request success | Median sign-in | Answers stored |
| --- | ---: | ---: | ---: |
| Initial stepped test, 50 students | 750 of 750 | Not measured separately | Checked after the final stage |
| Initial stepped test, 100 students, other tests running | 71.3% | Not measured separately | 800 of 1,000 distinct pairs across the stepped run |
| 100 simultaneous sign-ins on an isolated rerun | 1,500 of 1,500 | 19.9 s | 1,000 of 1,000 |
| 100 students, up to 20 signing in at once, all writing together | 1,500 of 1,500 | 3.4 s | 1,000 of 1,000 |

Both isolated runs passed SQLite integrity checks with no duplicate answer pairs. The staggered test measured sign-in after admission to the batch. The reported times exclude waiting for a batch. Test results vary with CPU load and machine configuration.

**Rollout guidance** — Start with the existing [supervised pilot guidance](PHASE_4_6_PILOT_SAFETY_AND_ACCEPTANCE.md) of 10–25 students per host. Stagger sign-ins and test the intended class size on the actual school network. These stress tests do not establish capacity for 100 students on a school PC.

## Repeating the checks

Use an isolated test checkout with Python dependencies, Requests, Playwright Chromium and a disposable initialized school database. The benchmark copies the school database to its test directory. Keep the test data local.

```sh
python -m pytest -q tests/test_studio_maintenance.py tests/test_browser_phase4_3.py
python tests/test_concurrent_load_50.py --students 100
python tests/test_concurrent_load_50.py --students 100 --login-batch 20
npm --prefix desktop run build
node desktop/scripts/test-release-integrity.cjs
cargo test --locked --manifest-path desktop/updater/Cargo.toml
```

The benchmark now checks every requested stage, reports each type of request separately and fails if expected answers are missing. Earlier versions could pass on a successful 50-student stage despite failures in the 100-student stage.

## Remaining physical checks

Use a spare Windows PC and a disposable school to test the interactive installer, cancel a Windows elevation prompt, disconnect Wi-Fi during a practice exam and restore a backup to the test PC. The automated installation checks and simulated failures do not cover the exact device, antivirus or network configuration in a school.
