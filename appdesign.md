# CogniTara Mobile · Build instructions for Antigravity

**Staff Copilot V12** — Start with [copilot.md](copilot.md) for the existing mobile app and online agent. It supersedes V11 for staff Copilot and its navigation emblem only. [Open the screen atlas](copilot/SCREENS.md).

**If the app is already built**, use [appmotion.md](appmotion.md) and [the screen motion index](motion/index.md) to audit and repair it in place. Preserve working code and service integrations. Skip initialisation and completed phases.

**For a new implementation.** Build the Android app using React Native, Expo development builds and strict TypeScript. Maintain one codebase ready for iOS. Implement the approved V11 experience against the existing CogniTara school services. Work through the phases below in order, verify each and continue. A plan alone does not complete this task.

**Repository** [Emmaco08/cognitarapp](https://github.com/Emmaco08/cognitarapp) · **Design branch** [mobile-design](https://github.com/Emmaco08/cognitarapp/tree/mobile-design) · **Reference version** V11 · [Design decisions and clarification procedure](DESIGN_DECISIONS.md)

All reference assets are checked into this branch as ordinary files. There is no ZIP to request, separate design account to connect or manual upload for the owner. The [hosted prototype](https://appdesign.cognitara.net/?v=11) is convenient for testing. The GitHub snapshot controls reproduction if the live site changes.

## 1. Start or resume safely

1. Fetch `mobile-design` and record its full commit SHA. If you only have a repository browser, use the branch selector on each file. For a full checkout, use the command below in a free directory. Keep any existing user changes intact.
2. Use the design checkout for reference. Work in a separate local implementation branch based on the current application source, preferably `mobile/android-ios` from `origin/main` with code in `mobile/`. Resume existing mobile work when present. Keep the reference available in a sibling worktree. Do not merge the reference branch into production or bundle its test fixtures with the app.
3. Read [DESIGN_DECISIONS.md](DESIGN_DECISIONS.md), [strict reproduction rules](design-reference/STRICT_DESIGN.md), [source map](design-reference/START_HERE.md), [role and workflow contract](design-reference/handoff/product.json), [tokens](design-reference/handoff/tokens.json) and [portal coverage](design-reference/COVERAGE.md). [BUILD_BRIEF.md](design-reference/BUILD_BRIEF.md) combines the original brief and screen index. This file and recorded amendments govern the mobile build.
4. Keep `mobile/PROGRESS.md` in the implementation checkout. Record the reference SHA, implementation base, completed screen IDs, changes, test evidence, genuine blockers and next unfinished step. On every resume, inspect existing changes, reread progress, fetch design amendments and continue from verified work. Update a project-local `mobile/GEMINI.md` with the link to this file and the progress file for future sessions.
5. Work locally with isolated development data. Do not commit, push, deploy, publish, change production records or apply production migrations without explicit owner approval. The owner can separately authorise a reference amendment via the process below.

```sh
git clone --single-branch --branch mobile-design https://github.com/Emmaco08/cognitarapp.git cognitara-reference
cd cognitara-reference
git rev-parse HEAD
python3 design-reference/check_reference.py
```

If you already have the repository, use `git fetch origin mobile-design` followed by `git worktree add --detach ../cognitara-reference FETCH_HEAD` from the implementation checkout. Reuse an existing reference worktree when available.

## 2. Inspect the design before coding a screen

Run from the reference checkout. Use Python 3.10+ or your platform’s equivalent command. Serve only the reference directory on loopback.

```sh
cd design-reference
python3 -m http.server 8099 --bind 127.0.0.1
```

| Open locally | What it provides |
| --- | --- |
| [Interactive app](http://127.0.0.1:8099/public/index.html) | Complete V11 prototype, with [fictional test accounts](design-reference/TEST_ACCOUNTS.md) |
| [Screen catalogue](http://127.0.0.1:8099/handoff/index.html) | Search 212 references by role, control or name |
| [Layer inspector](http://127.0.0.1:8099/handoff/inspect.html#shared-login.error) | Select a screen, theme and layer to view dimensions, style and parent hierarchy or copy JSON |
| [Motion walkthrough](design-reference/CogniTara-V11-Tour.mp4) | Playback of animated interactions. Source files contain the detailed motion logic |

To work through GitHub without running the viewer, use the links below. Read only the relevant flow per context window.

| Resource | How to use it |
| --- | --- |
| [Replication index](design-reference/handoff/replication.json) | 166 states. Resolve file paths relative to `design-reference/handoff/`. Light and dark at 390 × 844 pair measurements with PNGs. Light at 320 × 640 and 430 × 932 provides responsive measurements. |
| [Screen controls](design-reference/handoff/screens.json) and [action handlers](design-reference/handoff/actions.json) | Trace actions through [actions.js](design-reference/actions.js). Arguments, current state and role decide the outcome. |
| [Experience](design-reference/handoff/experience.json) | Navigation, tours, tools, related tasks and recommendation topics. |
| [Review sheet](design-reference/handoff/review.csv) | Copy into the implementation workspace and track every measured state. Include additional catalogue examples in flow testing. |
| [Assets](design-reference/assets/) and [artwork](design-reference/art/) | SVG sprite, typography, licences, equations and artwork. Native TTFs are included alongside the original WOFF2 fonts. |
| [API inventory](design-reference/handoff/portal.json) | Source discovery for 30 portal routes at `5a408bf`. Recheck the current backend revision. Copilot APIs live separately under [web/app/api/v1/ai](web/app/api/v1/ai). |

Example from the repository root in another terminal.

```sh
python3 design-reference/design_query.py
python3 design-reference/design_query.py shared-login.error --action signin --width 320
python3 design-reference/design_query.py teacher-copilot --theme dark
python3 design-reference/design_query.py admin-papers --width 430
```

### Representative states

| Sign-in feedback | Student exam | Teacher Copilot | Administrator |
| --- | --- | --- | --- |
| ![Sign-in feedback](design-reference/handoff/measured/light-390/shared-login.error.png) | ![Student exam](design-reference/handoff/measured/dark-390/student-sit.jamb.png) | ![Teacher Copilot](design-reference/handoff/measured/light-390/teacher-copilot.png) | ![Administrator](design-reference/handoff/measured/dark-390/admin-home.png) |

For each state, inspect the PNG, layout tree, source and real interaction. Recreate native components. Use measured bounds for checking results. Derive adaptive layouts from each container and the three viewports. Never flatten an entire screen into a bitmap or ship the HTML prototype in a WebView.

## 3. Rules that apply throughout

- Match the monochrome design, lettering, text wraps, spacing, controls, gesture areas, layers, shadows and transitions. Use Plus Jakarta Sans and Geist Mono with the original weights. Verify variable font support on each platform. If required, instantiate static weights from the supplied TTFs and preserve the licences. Keep accent serif italics where specified.
- Reserve the CogniTara logo for launch. Exclude demo navigation, role selectors and preview chrome. Retain the school identity where the reference shows it. Use the supplied icon geometry.
- Implement real native navigation with Expo Router, Reanimated and Gesture Handler. Use Skia for particle rendering where appropriate. Review [motion.js](design-reference/motion.js), [particles.js](design-reference/particles.js), [personal.js](design-reference/personal.js), [tour.js](design-reference/tour.js), CSS and the walkthrough for timing, transitions and interruptions. Aim for smooth 60 FPS on representative Android hardware. Stop hidden animations. Reduced motion must always show usable content.
- Respect safe areas once, the Android back action, iOS gestures, keyboard movement, screen readers, large type and focus return. Test long school names, long subjects, images and formulas. Keep essential controls reachable on small screens.
- Use compatible stable Expo dependencies. Use TanStack Query for remote state, Zustand or equivalent for local UI state and SecureStore for appropriate session material. Isolate platform-specific work. Use config plugins where necessary. Prepare development, preview and production profiles for both platforms. Keep provisional identifiers documented.
- This is an online school app. Never embed Neon credentials, AI keys or server secrets in the client. Use authenticated server APIs. Enforce school isolation, server permissions and approved release rules. Keep fixture accounts and local simulated responses in the reference and isolated tests only.
- Use the existing identifiers, sync records and desktop import semantics. Confirm saves with server acknowledgements. Test retries, duplicated requests, interrupted connections and reconnects. Clearly label pending work. Never display an invented successful action.

## 4. Implement in order

### A. Investigate and plan

Read the current [portal UI](web/app/p-host/), [portal API](web/app/api/v1/portal/), [desktop routes](cognitara/routes/), [services](cognitara/services/), [existing tests](tests/) and [cloud handoff](CLOUD_HANDOFF.md). Trace school backup → cloud authentication → role actions → desktop import. Use authorised GitHub, Vercel and Neon connections to confirm configuration and schema when needed. Inspect schema without exposing personal data. Use isolated development services for test writes.

Create an implementation plan, feature parity matrix, role permissions, API contracts, sync notes, design rules, test plan and iOS compatibility notes under `mobile/docs/`. Record file paths and unresolved differences. Never invent an endpoint or bypass an absent permission check. Continue into implementation once the dependencies are understood.

### B. Foundation, sign-in and tours

Build shared primitives, theming, navigation, error handling, connectivity, update states, menus, sheets and motion first. Replay launch into onboarding on the first visit and the appropriate account screen on later visits. Reproduce all six feature chapters and the light and dark variants.

Resolve the existing School ID, display school identity and authenticate existing backup-synced users. Handle expiry, blocked roles, registration, approvals, sign-out, password and profile updates. On rejected sign-in, preserve the username, clear and mask the password, show inline feedback, move focus and offer retry and recovery. Keep network errors separate.

Offer Home invitations and Profile replay for student, teacher and administrator tours with 7, 8 and 9 steps respectively. Anchor the spotlight to actual components. Support swipe, Back, Next, Skip and Finish. Keep practice views inert and restore focus, position and tab. Scope preferences by school and account.

### C. Student

Implement Home, animated subject-independent artwork, available and completed states, exam tabs, briefing, profile, notifications, results and accessible answer review. Match [student.js](design-reference/student.js), [room.js](design-reference/room.js), [campus.js](design-reference/campus.js), [pocket.js](design-reference/pocket.js) and [invigilation.js](design-reference/invigilation.js).

Implement ordinary and JAMB sittings with per-section counts, figures, passages, groups, equations, flags, timer, question map and permitted calculator without history. Match the bottom controls. Implement pause, extensions, resume approval, connection loss, process recovery, review, confirmation, timeout, submission receipt and pending or released results. Enforce deadlines, scoring and final submission on the server. Never send unreleased answer keys to the student.

### D. Teacher

Use [faculty.js](design-reference/faculty.js), [builder.js](design-reference/builder.js), [visual.js](design-reference/visual.js), [maths.js](design-reference/maths.js) and [imports.js](design-reference/imports.js). Cover assigned classes, students, progression, settings, papers, manual and import creation, JAMB, bank, sections, groups, question types, diagrams, passages, explanations, difficulty, selection rules, drafts, ordering, preview, launch, monitoring, support, reports and results.

Render mathematics and chemistry inline during authoring. Preserve insertion point and selection. Avoid exposing markup in normal editing. Test draft recovery, validation and real authoring through to a student result. Enforce assignments and delegated Common Entrance scope.

### E. Copilot

Trace [desktop Copilot](cognitara/routes/copilot.py), [online AI services](web/app/api/v1/ai/), [mobile conversation](design-reference/conversation.js), [commands](design-reference/commands.js), [assistant](design-reference/assistant.js) and [personalisation](design-reference/personal.js). Give Copilot its own tab for teachers and administrators. Students have no access.

Reproduce contextual greetings, rotating headlines, four personalised suggestions, history, search, attachments, message actions, formatted streaming, task particles, tools, interactive forms, plans, approvals, cancellation, retry and follow-ups where supported. Use real execution events for progress. Connect genuine recommendations to permitted previous requests with opt-out, reset and account separation. Preserve the local 18-topic ranking as fallback. Recheck tool permissions and request confirmation before consequential writes.

### F. Administrator

Use [COVERAGE.md](design-reference/COVERAGE.md), [principal.js](design-reference/principal.js), [oversight.js](design-reference/oversight.js), [directory.js](design-reference/directory.js), [admission.js](design-reference/admission.js), [records.js](design-reference/records.js) and [school.js](design-reference/school.js). Cover dashboards, access controls, people, settings, academic configuration, papers, test runs, starting and stopping, support, attempts, reporting, releases, logs, cloud status, licensing, backups, school identity and profiles. Implement supported Common Entrance creation, questions, delegation, applicants, monitoring, merit lists, cutoff, decisions and enrolment.

**Administrator authoring is restricted to Common Entrance.** `admin-compose` belongs to Common Entrance. Block regular and JAMB creation, duplication and question writes on the server and in the UI, including through Copilot, imports and deep links. Preserve authorised inspection, sharing, launch and monitoring.

### G. Verify and deliver

Compare implementation captures with the same dimensions, theme, fixture, clock, font, scroll and motion settings. Respect Android display density. Use an opaque 390 × 844 logical capture free of operating system chrome. Run with Pillow installed from the reference checkout.

```sh
python3 design-reference/compare.py shared-login.error ../actual.png --theme light --output ../review/login
```

Inspect the difference map, report and side-by-side image. Aim for 1 logical pixel agreement and investigate differences over 2 pixels. Check small icons, wrapping, gestures and motion manually. Keep baselines intact. Test 320 × 640, 390 × 844 and 430 × 932, both themes, accessibility, reduced motion, offline recovery and lower-powered Android hardware. Record device and renderer differences.

Run lint, type checks, unit, component and end-to-end tests. Verify backup → existing login → teacher authors → authorised launch → student submits → results release → desktop imports exactly once. Check cross-role restrictions and failure recovery in isolated data. Report what was actually tested.

Produce an installable Android preview APK when authorised build resources are available. Prepare production AAB and future iOS build profiles. Include setup instructions, a Mac/Xcode and TestFlight guide, test evidence, visual comparisons, outstanding dependencies and release notes. Report iOS testing separately. Leave store releases and production deployment for explicit owner approval.

## 5. When a design is unclear

**Do not guess or ask the owner to locate files.** Check the inspector, matching state, handler, amendments and live interaction first. If ambiguity remains, follow [the clarification procedure](DESIGN_DECISIONS.md). Give the owner one fully populated prompt addressed to **GPT 6.3 Astra** to paste back into ChatGPT. Keep working on unaffected features. After the reply, fetch the updated design branch, inspect its changes, implement the decision and rerun the relevant tests.
