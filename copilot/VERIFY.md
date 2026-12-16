# V12 implementation gates

[Brief](../copilot.md) / [All screen pairs](SCREENS.md) / [Motion](MOTION.md) / [Contracts](INTELLIGENCE.md)

## Replay the reference

With Python 3, Node, Playwright and Chromium available, from the repository root on mobile-design run

```sh
python3 design-reference/check_reference.py
python3 copilot/build.py
node copilot/exercise.cjs
node copilot/capture.cjs
python3 copilot/check.py
```

Set CHROMIUM to your executable if needed. Run browser tooling in an isolated development environment. The local Playwright scripts use an in-memory localhost route. The capture script rewrites reference images and geometry, so use a disposable copy when comparing. Use a state argument like `node copilot/capture.cjs work-table` to inspect a subset. To review motion open copilot/index.html directly or serve the folder and open screens.html. The browser samples local time and fonts. Freeze the device clock and user data for cross-platform comparison.

The optional integrate.py takes the unchanged compact V11 public deployment directory and a separate output directory. It verifies the baseline hash, inserts the emblem, and opens this standalone reference on staff bottom-tab entry. That deployment-only compact shell is not needed for native work or standalone replay. Existing contextual V11 entry points and tours are retained for comparison. The school preview also accepts /?classic=1 for original chat behaviour. The standalone frame has self-contained fonts, icons and logic. A real native tab must share login, files, draft, history, school state and navigation with the rest of the app.

## V12.1 regression review

The reported “Hu” case showed the layout checks could pass while a bubble was still on the wrong side. The runner now asserts right-edge alignment of every user bubble, left-edge alignment of every reply, a populated robot canvas at entry, follow-up card layout, the right-aligned Yes and No pair and valid role-specific shortcuts. The 119 scenes include separate teacher and admin short messages, a wrapped prompt, affirmative dialogue, a revised instruction and admin results. The exercise suite also sends Hu with motion running, tries both follow-up branches and a correction, and checks the admin Common Entrance review stays out of regular imports.

Tested against implementation revision 49069ca6e9d51cf63c70406f1e73d5267bab10c5. Use a trusted implementation checkout with the existing mobile dependencies installed. From the design checkout set APP to its absolute root and run

```sh
node copilot/service-check.cjs "$APP"
(cd "$APP/mobile" && CI=1 npm test -- --runInBand --runTestsByPath __tests__/copilot.test.ts __tests__/v11_parity_and_copilot.test.ts)
```

The two existing mobile suites passed 24 checks in total, including other mobile parity checks. The 22 additional checks call deterministic functions from web/lib. They test phase-independent decision shaping, role filtering, suggestions, welcome generation, memory filtering, upload limits and worksheet intent and duplicate suppression. The harness blocks database, tool and provider calls. It does not demonstrate cross-chat persistence, live model reasoning, credentials, actual OCR, answer accuracy, or production safety. Keep those gates open until the implementation is independently evaluated with the fixtures below. The design branch changes no service endpoints or native code.

## What has been exercised in the design

* The scenario runner loads the teacher and admin fixtures at 390 × 844 in light and dark, 320 × 640 light and 430 × 932 dark. It checks missing icons, blank headers, horizontal overflow on principal containers and runtime errors. The 390 references use reduced motion. The static work fixtures hold one phase so it can be inspected.
* exercise.cjs uses normal animation. It drives attachment gating including Enter, correction and import, duplicate username, registration review, one-time reveal, negative follow-up, source navigation, quoted reply, cancellation, retry, table and sidebar pagination, search and preference removal. With the optional preview directory argument it also checks the school shell → staff tab → Papers path.
* These checks cover the HTML design. They do not test a physical phone, AI quality, a real network transfer, database writes, native OCR, account creation, object storage or provider latency. Never treat canned responses as successful service calls.

## Native visual and motion review

For every scene, create a deterministic fixture on a development-only route using the real component tree. Match state semantics before comparing geometry. Compare in both themes at the same dimensions without system bars. Verify widths 320, 360, 390, 412 and 430, changing height, 200% text, keyboard open, orientation, gesture bar and notched devices. Use one low-end Android device and an iOS simulator when available. Record unavailable checks. Reject hidden actionable content, duplicated icons, clipped labels, jumps on focus, overflowing school names and invisible chart labels.

Proposed tolerances at scale 1 are 2 logical units for primary geometry, 1 for type size, 3 for baselines and 50 ms for key transitions, allowing documented platform font differences. Record 60 fps clips for entry, interrupted morph, sending, phase handoff, progressive answer, stop, drawer search, source drill-down, keyboard-safe form, scan review and undo. Compare frames at 0, 25, 50, 75 and 100% and peak overshoot. Verify the same final state with motion disabled. Profile frame times, memory after 25 new chats, list recycling and cancellation. No growing animation callbacks, abandoned file handles, header flashes or initial loading placeholder. Treat 60 fps UI, smooth typing and first local welcome within one rendered frame of tab content mounting as targets.

## Behaviour and security cases for the implementation

Use synthetic actor A and B in school X, actor A with the same local ID in school Y, two classes, two similarly named students and one stale draft. For each case assert the rendered state, actual tool invocations, persisted records, emitted events and redacted logs. Test both portal and mobile, and compare backend contracts against old clients.

| Stimulus | Expected outcome |
|---|---|
| “Create a student” with no details | One student form. No invented learner, password or success text. |
| Missing class, duplicate username, disabled registration | Focus the invalid field, keep safe edits, no writes. |
| Direct registration and double-tap confirm | One student ID, accurate role, one safe receipt, protected handover exactly once. Include collisions under concurrent requests. |
| Teacher requires approval | Pending, no credentials. Approve or deny using a permitted account, refresh queue and status. |
| Reopen chat, reveal twice, app background, revoke access | Secret absent on resume, second request denied, reset is separate. Scan payloads, chat history, logs, feedback, model context, sync and clipboard for a synthetic canary. |
| “Everyone passed” with failing or absent scores | Correct respectfully, compute verified counts, flag missing marks. Never claim success from the premise. |
| “Add him to the other class” with ambiguous reference | Ask for one choice, resolve with scoped entity IDs. |
| “Yes”, “No”, “Yes but SS 2”, “No, Chemistry”, old chip replay | Bind only current decision, retire No, revise a changed request, no automatic high-impact write. |
| Teacher asks for a parallel paper, admin asks for JAMB via nested patch, student requests staff chat | Teacher can review a draft. Block both prohibited paths on the server. Admin CE authoring only. |
| Truncated NDJSON, two terminals, provider loop, offline after write, missing ok | Deduplicate, use a bounded retry policy, reconcile by operation ID. Zero phantom successes. |
| “Undo” after someone changed the version or a learner began an attempt | Verify conditions in transaction. Explain why reversal is unavailable. |
| 45 chats, more than 60 retained chats, 36 scores, pinned changes, duplicate timestamps, rapid searches | No duplicates, no skipped rows, stable visible anchor. Auto-fill short screens and tall screens. No pager. |
| Wrong, stale, blocked and contradictory web sources | Each citation resolves to supporting evidence. Missing evidence stays labelled. No in-document instruction is executed. |
| Repeated short table corrections over three sessions | With learning enabled offer a grounded preference once. Confirm persists across chats. No thanks suppresses. A one-turn prose request overrides it. |
| Delete source, forget, opt out, private chat, role or tenant switch | No stale recall via DB, index, query cache, title, chips or summaries. Different actors and roles isolated. |
| One of several uploads pending, failed, cancelled or quarantined | Every send path including keyboard blocked. Only retry failed items. No duplicate or foreign ready IDs. |
| Encrypted PDF, damaged file, renamed extension, long filename, no camera permission | Useful safe state, metadata or preview, actionable retry and removal. Zero outbound file content before authenticated upload intent. |
| Blurred OCR, equations, diagrams, grouped stems, pages out of order | Page provenance preserved. Unknown choices flagged. No silent guesses, skipped questions or automatic publication. |
| 2 of 3 rows applied | Show 2 successes, 1 failure and a precise repair action. Retry only the failed record. |

## Quality evidence

Create a versioned, de-identified test set covering each active tool and the above multi-turn cases. Compare the current release and candidate with the same model, temperature, time, prompts and records. Run each ambiguous and nondeterministic case at least three times. Measure exact tool/arguments, receipt truth, missing-field resolution, citation support, preference precision, accepted next actions, unneeded prompts, OCR option accuracy, first useful output latency and cost. Include p50 and p95. Report numerator, denominator and representative failures, with independent human review of pedagogical value. Block release on any cross-school disclosure, unapproved mutation, leaked credential, duplicate confirmed write or unsupported success. Avoid marketing multipliers. Provide baseline versus candidate evidence and a rollout flag for each risky capability.
