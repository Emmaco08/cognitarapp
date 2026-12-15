# CogniTara Mobile · V11 implementation brief

Read [STRICT_DESIGN.md](STRICT_DESIGN.md) first for exact screen measurements, responsive rules, inspection and visual tests. The copyable task is in [AGENT_PROMPT.md](AGENT_PROMPT.md).

Use the source files already available in this checkout and verify the server contracts against the current implementation branch.

## Ready-to-use task for the implementation agent

> Follow AGENT_PROMPT.md in this package. Keep the release references unchanged.

## How to read the design

1. Open `handoff/index.html` for an offline searchable screen catalogue. Select a role or search a field, button action, topic or screen name. Each card links to the actual image. The controls list includes off-screen items in captured app states. Extra images in handoff/catalogue.json are visual examples. Use the corresponding base screen and its source for the complete controls.
2. Run `python3 -m http.server 8080 --directory public` from the package root and open http://localhost:8080. Use the fictional accounts in `TEST_ACCOUNTS.md`. The device-sized app is the reference. Desktop framing belongs only to the design viewer.
3. Use `handoff/screens.json` to locate a role and screen by ID. For example, `admin-compose` is a Common Entrance question, while `teacher-compose` is a teacher’s regular paper. The `controls` array contains the prototype’s action IDs and field IDs. Suffixes after a dot identify distinct states of the same route. Screen IDs are design identifiers, not public URLs.
4. `handoff/experience.json` records bottom navigation, every tour step with its spotlight selector, role-filtered tool metadata and task relationships. Arrays use student, teacher and admin order. A navigation item is [page, icon, label]. A tour step is [page, selector, title, description]. A topic is [label, icon, related task IDs, matching words].
5. `handoff/product.json` describes permissions, flows and acceptance criteria. `handoff/tokens.json` describes typography, colours, sizing and motion. CSS and the prototype are the detailed visual reference. Where a screenshot shows fictional state, use the role rules and the connected school’s data.
6. `handoff/portal.json` lists server route source locations, methods, observed database tables and example action IDs from the existing project. `COVERAGE.md` compares the admin screens with the online portal and desktop features. Check the target revision before implementation. Service contracts can change.
7. `handoff/tours` contains both themes for each tour. `CogniTara-V11-Tour.mp4` shows real app motion. Use reduced motion on request and never require waiting for decorative animation.

## Product boundaries

This is an online-only, school-scoped mobile app. Resolve School ID, show the school identity, then sign in using the school account synced to the cloud. Read the user’s role, school and permissions from the authenticated server response. The user must never choose a role on the sign-in screen. Reserve the CogniTara mark for launch. School crests and user photos may appear inside the app.

A student should be able to check availability, take a timed paper, get help with a paused sitting, review submission status and see released scores. A teacher should be able to write, import, preview and launch authorised papers, organise classes and use Copilot. An administrator manages school operations and creates **Common Entrance only**. Regular and JAMB authoring are teacher-only even when a tool, assistant, deep link or import is used. A teacher’s Common Entrance rights depend on scope and delegation. Shared pages must respect the active role.

## Implementation order

| Area | Prototype source files | Verification |
| --- | --- | --- |
| Navigation, theme, sign-in and tours | mobile.js, experience.js, personal.js, tour.js, motion.js, actions.js, welcome.css | Wrong and missing inputs, retry, blocked access, sign-out, first visit, replay, theme, small phone |
| Student | student.js, campus.js, room.js, pocket.js, invigilation.js, work.js, student.css | Regular and JAMB, passage and figure, map, timer, pause and resume, submit, pending and released results |
| Teacher | faculty.js, builder.js, visual.js, maths.js, imports.js, faculty.css | Manual, file and Copilot drafts, rendered formula, section, group, review, launch and live support |
| Copilot | conversation.js, mentor.js, assistant.js, particles.js, personal.js, commands.js, v9.css | Tool access, new thread, follow-up, response actions, interrupted work, recommendations, opt out and history deletion |
| Administrator | principal.js, oversight.js, admission.js, directory.js, records.js, school.js, admin.css | Restrictions, CE creation, delegated access, result release, roles, school control and reporting |
| Shared components | prototype.html, style.css, v5.css, studio.js, staff.js, compile.py | Check the actual view dispatcher in mobile.js and action dispatcher in actions.js. Some older functions are retained as fallbacks. |

After editing the source, run `python3 compile.py` to regenerate the public page. Browser test scripts use Node, Playwright and Chromium. Run npm install --no-save playwright and npx playwright install chromium for local checks, or specify a Chromium executable with CHROMIUM_PATH. The packaged tests use the local public build. Run `node v11.cjs light`, `node v11.cjs dark`, `node v11.cjs small`, `node roles.cjs` and `node time.cjs`. The v11 tests write their captures into `screens/`.

## Live implementation and Neon

The existing portal’s authenticated server API is the integration boundary. Keep PostgreSQL and provider credentials on the server. Use the existing school, user and local record identifiers and the server’s change tracking. Keep the existing desktop cloud backup and import semantics. Review the separate Common Entrance records before modelling joins. The manifest is discovery documentation, not a migration script. No database schema changes were made.

Replace the example account checks, sample data arrays, browser-only state, scripted Copilot responses, local timing, desktop simulations and payment illustrations with authorised services. Only the server should resolve access, exam deadlines, replay protection, grade release and final submission. Never ship the fictional accounts or the client-side example password checks. Reconcile retries using server identifiers and acknowledgements. Display a successful save only after settlement. During a connection loss, explain what is pending and reconcile the remaining time after reconnect.

Copilot can use a real recommendation service later. Send permitted activity summaries to it under the active school and user. Return only authorised tool IDs with a short explanation. Recheck permissions before acting. Use the local, role-filtered ranking as a fallback. The current prototype stores up to 18 recent topic IDs when personalisation is enabled. It keeps raw chats in memory. Clearing suggestions or disabling personalisation removes recent topics. Turning it back on begins with the default set.

## Review limits

The files document visual and interaction decisions for a prototype. Screenshots show example data at a specific viewport and do not enumerate every server response. Live school data, authentication, real model requests, cross-device persistence, payments, app-store distribution and desktop synchronisation all require implementation and testing. The reference browser suite does not replace physical iOS and Android accessibility, keyboard, performance and connectivity testing.

