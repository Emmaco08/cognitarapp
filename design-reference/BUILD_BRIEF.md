# Build CogniTara Mobile from the V11 reference

Implement the V11 design faithfully in the target application. Preserve the provided reference folder unchanged. Read STRICT_DESIGN.md and START_HERE.md, then handoff/product.json. Load the relevant screen IDs from handoff/replication.json one flow at a time. Inspect the matching PNG, layout JSON, interactions and source before coding. Use the existing project’s platform and patterns. Preserve typography, art, icons, spacing, labels, gestures, transitions, error states, both themes and role restrictions. Do not redesign, add branding inside the app, flatten screens into images or ship the prototype as the connected product.

Start with shared styles and sign-in, then build vertical flows for each requested role. Use the actual portal contracts in the authorised repository. Keep secrets, permissions, timing and final writes on the server. Students have no Copilot. Administrators can author Common Entrance papers only. Preserve cloud-to-desktop import compatibility. Keep fixture data in tests. If a service is unavailable, document the exact dependency and continue with independent work.

For each flow, return a table of implemented state IDs, source paths, connections, tests, comparison results, intentional differences and unresolved dependencies. Use compare.py and the responsive layer measurements in the package. Check the motion with reduced motion both on and off. Correct visual differences before marking a state complete. Never overwrite the baseline to make a test pass.


# CogniTara Mobile V11 · Reproduction contract

## Use the GitHub reference

This checkout contains the complete reference. Start with [appdesign.md](../appdesign.md) and [design decisions](../DESIGN_DECISIONS.md) in the repository root. Load one role and flow at a time. Use the query commands below to keep context focused.

The interactive visual reference is `public/index.html`. Use `START_HERE.md` for local startup and the source map by feature. `handoff/index.html` lets you browse 212 examples. Open `handoff/inspect.html` in a modern browser to inspect the 166 measured states. Choose a role, screen and theme. Tap the screen, use Parent to move up a layer, or search by action. Copy specs exports JSON. Off-screen content and overlapping overlays are easier to select in the layer list.

## Which reference wins

1. Apply the product owner’s permissions and the server’s access constraints before rendering any feature. Never use a pictured fixture as evidence of real access. Read `handoff/product.json`.
2. For visual structure, use the paired image and measured JSON for the exact state, theme and viewport in `handoff/replication.json`. Use the original CSS cascade, JS and runnable reference to resolve questions about responsive rules, interactions or dynamic values. The separate catalogue includes states captured at other times and with different example data.
3. Use `handoff/tokens.json` for common defaults. A local override in the matched state takes priority. Do not average values across components. Keep the original strings, casing, line breaks and icon geometry for the same fixture. Keep the logo on launch only. Avoid adding role selectors, demo controls or desktop preview chrome to the app.
4. For behaviour, follow `actions.js` and the handlers it calls in order. `handoff/actions.json` maps the 225 observed command names to candidate file and line numbers in the supplied source. It is a search index. Arguments and role guards determine the actual outcome. Use `handoff/experience.json` for the navigation labels, tour targets, tool roles and related topics. `capture.cjs` describes how the reference fixtures were staged. Use the interaction tests to verify real navigation.
5. If evidence is missing, identify the affected state and describe the gap. Seek clarification for material product changes. Keep existing approvals and unrelated screens intact.

## Find exact measurements

Python 3.10 or later is recommended. These queries only read the package.

```sh
python3 design_query.py
python3 design_query.py shared-login.error
python3 design_query.py shared-login.error --action signin --width 320
python3 design_query.py shared-login.error --field pwd --theme dark
python3 design_query.py teacher-copilot --theme dark
python3 design_query.py admin-papers --layer 1 --width 430
```

The index lists relative paths under `handoff/`. There are 139 base and modal states, three Home invitations and 24 tour steps. Each has four measurement files. Both themes at 390 × 844 include a PNG. Light theme also has measurements at 320 × 640 and 430 × 932. Check dark at the other widths in the runnable reference. The 390 screenshots use Chromium at 1×, zero safe insets, device time 08:41 in Africa/Lagos on 14 December 2026, and reduced motion. The app uses real local time when running normally.

Each JSON file is a self-contained layer tree in DOM order.

| Key | Interpretation |
| --- | --- |
| `nodes[i].parent` | Parent index or null. Rebuild the hierarchy with layout containers. |
| `bounds` | Viewport x, y, width and height in logical CSS pixels. Negative or large coordinates can indicate scroll content. Respect ancestor clipping. |
| `styles` | On a node, an integer into this file’s top-level styles list. Read the exact resolved type, padding, borders, shadows, flex or grid properties and transforms. |
| `before` and `after` | Optional style indices for decorative pseudo-elements. |
| `text[].lines` | Text fragment rectangles for verifying line breaks. Use the font metrics and content width to wrap naturally. |
| `contentSize` | Optional scrollable width and height. Keep horizontal tabs and vertical scrolling distinct. |
| `id`, `classes`, `action`, `attributes` | Field identifiers, styling hooks, action arguments and selected semantic properties. Use native accessible controls with equivalent focus and state. |
| `icon` | SVG reference if present. Read the included sprite, inline artwork or drawing function for actual shapes. |

The exporter skips hidden nodes, individual SVG paths and select options. It does not capture the full accessibility tree, keyboard or a timeline. Layer indices are local to each file. Match the action, parent and label across variants. Inspect `measure.cjs` for the exact extraction rules. For canvas, reproduce the original drawing code and timing, including the static reduced-motion endpoint.

### Worked example · rejected sign-in

Open `handoff/inspect.html#shared-login.error`. Search `signin`. The action remains the same while the visible label changes to “Try again”. In this fixture the button has these bounds.

| Viewport | x | y | width | height |
| --- | ---: | ---: | ---: | ---: |
| 320 × 640 | 22.39 | 549.19 | 275.22 | 50 |
| 390 × 844 | 27.30 | 603.91 | 335.41 | 56 |
| 430 × 932 | 30.09 | 620.45 | 369.81 | 56 |

The width follows the parent with approximately 7% side insets. The alert changes vertical flow. Recreate the wrapper’s padding and height rules and allow scrolling when the keyboard opens. Absolute positioning from this table would break on other devices. Look up `personal.js` and `welcome.css` for the form and feedback logic.

## Shared visual system and motion

- Preserve CSS order from `compile.py`. It combines style, v5, student, faculty, v9, admin and welcome stylesheets in that order. Load the supplied variable Plus Jakarta Sans and Geist Mono fonts with the original weights. Resolve italic accent text using the reference serif stack. Preserve negative letter spacing, baselines and tabular numbers where specified. Convert logical pixels to platform logical units once.
- Keep semantic monochrome colours in both themes. Match computed colours, opacity, borders, radii, strokes, shadows and blur at the component level. Use the supplied `assets/icons/cognitara-icons.svg` and `art/`. Follow `mobile.js` for icons and `motion.js` and `particles.js` for procedural art. Keep the original symbol motion, intermediate forms and particle counts where performance permits.
- Respect the safe area once. Keep sticky headers, bottom navigation and action docks clear of scrolling content and keyboards. Test long names, subjects, localised times, landscape and large text. Retain meaningful reading and focus order. Do not make touch targets smaller to resolve overlap.
- Use the video to understand sequencing and the source for durations and easing. Motion tokens are in milliseconds. Keep form feedback immediate. Make reduced motion show the usable endpoint immediately. Stop decorative work on hidden screens. Never delay answer entry or submission for animation.

## Critical behaviour

**Sign-in.** First visit goes from launch through feature onboarding and School ID to sign-in. Returning sessions use the stored school and a validated membership. Empty submission focuses the first missing field. A rejected credential preserves the username, clears and masks the password, marks both fields invalid, focuses the password and announces the inline alert. The field shake lasts 340 ms and the alert enters over 310 ms. Editing clears feedback. Allow another attempt and show the school recovery path. Keep access suspension and connectivity distinct from rejection. Never expose which credential was incorrect.

**Copilot.** Use local hours with these boundaries. Before 05:00 use “Still up”, 05:00–06:59 “Early bird”, 07:00–11:59 “Good morning”, 12:00–16:59 “Good afternoon” and from 17:00 “Good evening”. Include the user’s first name. Rotate the contextual headline every 6.9 seconds with a 620 ms transition. Pause on typing, composer focus, open overlays or a hidden app. Honour reduced motion. Show four permitted suggestions and allow refresh. See `personal.js` for the exact default order, matching, recency decay and related-topic weights. The prototype stores at most 18 topic identifiers per school, account and role. Verify reset, opt-out, sign-out and cross-account separation. A production recommendation service must return permission-filtered tool IDs. Check authorisation again before execution. The prototype uses a local ranking algorithm and scripted responses.

**Tours.** First visits offer a dismissible invitation on Home. Profile offers replay. Follow the 7 student, 8 teacher and 9 administrator steps in `handoff/experience.json`. Each step uses the matching role’s actual layout, a spotlight and a coach card. Keep underlying controls inert. Use `tour.js` for target positioning, scrolling, clipping, resizing and above/below choice. Provide Back, Next, Skip and Finish, keyboard navigation, focus containment and swipe. Restore the original tab, scroll position and focus on exit. Store completion separately per account. No real exam, roster or cloud writes can occur during practice.

**Roles.** Reproduce the tabs and conditional features in `handoff/product.json`. The student sees their own attempts and released results. Teacher authoring respects class and subject assignments. Administrator authoring, including `admin-compose`, is restricted to Common Entrance. Reject regular and JAMB authoring through every entry point, including AI, import and deep links. Review `COVERAGE.md` and the portal route inventory before connecting any real service.

## Verify a build

Save a matching implementation capture at 390 × 844 without OS or browser chrome. Use the same data, fonts, clock, scroll, theme, reduced motion and keyboard state. Wait for fonts and layout to settle. Run from the design-reference directory with Pillow installed. Write results outside the reference folder.

```sh
python3 -m pip install Pillow
python3 compare.py shared-login.error ../actual.png --theme light --output ../review/login
python3 compare.py teacher-copilot ../copilot.png --theme dark --output ../review/copilot
```

`side_by_side.png` shows the reference on the left. `diff.png` highlights changed pixels in pink. `report.json` gives counts and bounds. The command rejects incorrect sizes and exits 1 if more than 1% of evaluated pixels differ by over 16 levels in any RGB channel. These are proposed review thresholds for the same renderer. Aim for matching geometry within 1 logical pixel, allowing up to 2 for platform font metrics. Review all differences manually, including small missing icons, copy, wrapping, alignment and focus. A low pixel count alone cannot approve a design. Document native rendering differences. If a live value cannot be frozen, pass `--ignore X,Y,W,H` for its smallest bounding box and report the reason. Never mask a structural difference.

Use `START_HERE.md` for the interaction test commands. Keep the baseline read-only. The included `capture.cjs` writes into the measured directory and is intended for reference maintenance in a separate working copy. Test the target build independently with real controls. Verify all requested flow states, both themes, small and wide devices, offline recovery, reduced motion and real-device accessibility. Copy `handoff/review.csv` into the target project for a 166-state checklist. Include a report with the following columns.

| State ID and variant | Implementation path | Data source | Visual changes and reason | Behaviour tests | Remaining dependency |
| --- | --- | --- | --- | --- | --- |
| shared-login.error · light-390 | Fill in | Fill in | Attach comparison | Retry, edit, recovery, focus | Fill in |

For a connected build, require server confirmation of every consequential write. Document what was verified with real services separately from the prototype. No production credentials, database dump or migrations are included.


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



# Screen index

Use this brief with the complete V11 reference package. Paths below refer to that package. The brief is also readable in an AI chat without archive support. Supply the corresponding reference assets for implementation and visual checks. Each state ID is an argument to design_query.py. Copy handoff/review.csv to your project to track acceptance.

## Shared

| Screen ID | Reference title | Interactive layers with commands |
| --- | --- | ---: |
| shared-intro | Your exams, anywhere. | 9 |
| shared-intro.1 | Read at your pace. | 9 |
| shared-intro.2 | See your progress. | 9 |
| shared-intro.3 | Plan with Copilot. | 9 |
| shared-intro.4 | Keep work in sync. | 9 |
| shared-intro.5 | One school. One login. | 9 |
| shared-school | Find your school. | 4 |
| shared-school.help | Your School ID | 6 |
| shared-school.invalid | School not found | 6 |
| shared-login | Welcome back. | 6 |
| shared-login.error | Welcome back. | 6 |
| shared-login.help | Trouble signing in? | 9 |
| shared-register | Student registration | 2 |
| shared-pending | Registration | 2 |

## Student

| Screen ID | Reference title | Interactive layers with commands |
| --- | --- | ---: |
| student-home | Good morning, Ada. | 16 |
| student-profile | Profile | 14 |
| student-editMe | Edit profile | 4 |
| student-password | Password | 2 |
| student-system | Connection & updates | 2 |
| student-exams | My exams | 11 |
| student-exams.active | My exams | 9 |
| student-exams.done | My exams | 11 |
| student-brief | Exam briefing | 2 |
| student-sit | Which structure controls what enters and leaves a cell? | 11 |
| student-sit.figure | What is the shape of the molecule shown? | 14 |
| student-sit.passage | Which factor did the class keep constant? | 12 |
| student-sit.jamb | Choose the word closest in meaning to “concise”. | 15 |
| student-sit.paused | Biology | 2 |
| student-sit.map | Question map | 21 |
| student-sit.calc | Calculator | 32 |
| student-sit.submit | Ready to submit? | 16 |
| student-finished | Paper submitted. | 2 |
| student-finished.timeout | Time’s up. | 2 |
| student-results | My results | 15 |
| student-summary | Academic standing | 4 |
| student-score | Result slip | 6 |
| student-home.invite | First visit invitation | 18 |
| student-tour.01 | Your exam desk | 18 |
| student-tour.02 | Find your papers | 14 |
| student-tour.03 | Before you start | 5 |
| student-tour.04 | Watch the clock | 14 |
| student-tour.05 | Move between questions | 14 |
| student-tour.06 | See your progress | 18 |
| student-tour.07 | Make it yours | 16 |

## Teacher

| Screen ID | Reference title | Interactive layers with commands |
| --- | --- | ---: |
| teacher-home | Good morning, Chidi. | 18 |
| teacher-profile | Profile | 19 |
| teacher-editMe | Edit profile | 4 |
| teacher-password | Password | 2 |
| teacher-system | Connection & updates | 2 |
| teacher-papers | Papers | 20 |
| teacher-papers.methods | Create an exam | 26 |
| teacher-paper | Paper details | 13 |
| teacher-paperSettings | Exam settings | 2 |
| teacher-create | New exam | 2 |
| teacher-organise | Structure | 5 |
| teacher-organise.section | New section | 7 |
| teacher-organise.group | New group | 9 |
| teacher-compose | New question | 16 |
| teacher-compose.math | Formula builder | 54 |
| teacher-bank | Question bank | 2 |
| teacher-preview | Answer key | 2 |
| teacher-jamb | JAMB CBT | 3 |
| teacher-import | Import | 4 |
| teacher-live | Live support | 12 |
| teacher-live.session | David John | 21 |
| teacher-classes | Classes | 15 |
| teacher-person | Student profile | 6 |
| teacher-addPerson | Add student | 3 |
| teacher-progression | Progression | 3 |
| teacher-reports | Results & grades | 10 |
| teacher-report | Student result | 7 |
| teacher-analytics | Class analytics | 7 |
| teacher-workspace | School tools | 9 |
| teacher-entrance | Common Entrance | 2 |
| teacher-entryDesk | Entrance paper | 14 |
| teacher-copilot | Copilot | 16 |
| teacher-copilot.recommended | Copilot | 16 |
| teacher-library | Chats | 5 |
| teacher-toolbox | Copilot tools | 20 |
| teacher-favorites | Saved prompts | 1 |
| teacher-memory | Copilot memory | 4 |
| teacher-home.invite | First visit invitation | 20 |
| teacher-tour.01 | Create your first paper | 20 |
| teacher-tour.02 | Find a draft | 23 |
| teacher-tour.03 | Build the question set | 17 |
| teacher-tour.04 | Check before launch | 17 |
| teacher-tour.05 | Plan with Copilot | 19 |
| teacher-tour.06 | Know your class | 18 |
| teacher-tour.07 | Support live exams | 15 |
| teacher-tour.08 | Review results | 21 |

## Admin

| Screen ID | Reference title | Interactive layers with commands |
| --- | --- | ---: |
| admin-home | Good morning, Ife. | 23 |
| admin-profile | Profile | 25 |
| admin-editMe | Edit profile | 4 |
| admin-password | Password | 2 |
| admin-system | Connection & updates | 5 |
| admin-people | People | 16 |
| admin-people.teacher | People | 13 |
| admin-people.admin | People | 10 |
| admin-member | Student | 7 |
| admin-memberForm | Add student | 3 |
| admin-memberForm.teacher | Add teacher | 5 |
| admin-memberForm.admin | Add admin | 3 |
| admin-pendingList | Approvals | 6 |
| admin-progression | Progression | 3 |
| admin-cloud | Manage access | 9 |
| admin-cloud.pause | Pause teacher access? | 12 |
| admin-importStatus | Desktop import | 2 |
| admin-settings | School settings | 12 |
| admin-billing | Licence & payments | 6 |
| admin-logs | Activity log | 5 |
| admin-rules | School policies | 2 |
| admin-grading | Grading systems | 4 |
| admin-scheme | Grade bands | 13 |
| admin-subjects | Subjects | 8 |
| admin-classSetup | Class structure | 7 |
| admin-storage | Database tools | 4 |
| admin-backups | Cloud backups | 4 |
| admin-provider | Question import AI | 4 |
| admin-identity | School details | 4 |
| admin-usage | Usage insights | 10 |
| admin-reports | Results & grades | 15 |
| admin-report | Student result | 9 |
| admin-attempts | Exam attempts | 16 |
| admin-classStats | SS 3 analytics | 5 |
| admin-analytics | School analytics | 11 |
| admin-warnings | Exam warnings | 7 |
| admin-releases | Result release | 4 |
| admin-live | Live support | 12 |
| admin-live.session | David John | 21 |
| admin-papers | Papers | 19 |
| admin-paper | Exam details | 12 |
| admin-paper.start | Start this exam? | 15 |
| admin-sharing | Ownership | 3 |
| admin-readerExam | Preview | 2 |
| admin-testRun | Test run | 6 |
| admin-entrance | Common Entrance | 10 |
| admin-entryForm | New entrance exam | 2 |
| admin-entryDesk | Entrance paper | 18 |
| admin-organise | Structure | 8 |
| admin-bank | Question bank | 2 |
| admin-compose | New question | 16 |
| admin-preview | Answer key | 2 |
| admin-entryInsights | Entrance analytics | 11 |
| admin-delegates | Teacher access | 3 |
| admin-decisions | Applicants | 13 |
| admin-decisions.applicant | Adaeze Eke | 17 |
| admin-cutoff | Cutoff simulator | 5 |
| admin-merit | Merit list | 7 |
| admin-ceLive | Entrance support | 1 |
| admin-ceSettings | Entrance settings | 2 |
| admin-copilot | Copilot | 16 |
| admin-copilot.recommended | Copilot | 16 |
| admin-library | Chats | 5 |
| admin-toolbox | Copilot tools | 33 |
| admin-favorites | Saved prompts | 1 |
| admin-memory | Copilot memory | 6 |
| admin-home.invite | First visit invitation | 25 |
| admin-tour.01 | Your school at a glance | 25 |
| admin-tour.02 | Control access | 12 |
| admin-tour.03 | Manage papers | 22 |
| admin-tour.04 | Common Entrance | 13 |
| admin-tour.05 | Manage your directory | 19 |
| admin-tour.06 | Support active sittings | 15 |
| admin-tour.07 | Release results | 18 |
| admin-tour.08 | Ask about your school | 19 |
| admin-tour.09 | Set school policies | 27 |

# Tour content

## Student

1. **Your exam desk** (`home`, `.generic,.clearSky`) Home shows the next paper you can take. If you’ve finished everything, you’ll see your latest results instead.
2. **Find your papers** (`exams`, `.tabs`) Switch between available, in progress and completed exams. Open an unfinished paper to continue where you left off.
3. **Before you start** (`brief`, `.briefHero`) Check the time limit, question count and calculator rules. The timer starts when you accept the instructions and start the exam.
4. **Watch the clock** (`sit`, `.examHead`) This is a practice view. During a real exam the timer counts down, and the paper submits automatically at zero.
5. **Move between questions** (`sit`, `.examDock`) Use the grid to jump to a question. The calculator appears here when allowed. Flag tricky questions and review them before submitting.
6. **See your progress** (`results`, `.performance`) Results shows your term average. Only released scores count. Open a paper to review answers when your school allows it.
7. **Make it yours** (`profile`, `.profileTop`) Edit your name and photo here. Scroll down to change your password, choose dark mode or take this tour again.

## Teacher

1. **Create your first paper** (`home`, `.teachHero`) Start with a blank paper, import questions, build a JAMB mock or work with Copilot. New papers stay in drafts until you start them.
2. **Find a draft** (`papers`, `.libraryBar`) Filter by class or search for the paper. Open an inactive paper to edit it. Stop a live exam before changing its content.
3. **Build the question set** (`paper`, `.quickTools`) Use the question bank or import a file. In Structure, group questions around a shared passage and set the order for each section.
4. **Check before launch** (`paper`, `.foot`) Add a question, mark the correct choice and preview the answer key. Start exam makes the paper available to eligible students.
5. **Plan with Copilot** (`copilot`, `.askBox`) Describe the subject, class and number of questions. Use Tools for a guided request. Review the draft and answers before approving.
6. **Know your class** (`classes`, `.courseHeader`) Switch classes along the top. Check the roster, track progress and add students when your school allows it.
7. **Support live exams** (`live`, `.monitorHero`) Open Live support from Home. Select a student to adjust time or resume a paused attempt. Pause all affects every active sitting.
8. **Review results** (`profile`, `[data-a="go:reports"]`) Open Results & grades to inspect submissions. Your school decides who can release scores. Replay the tour from Profile.

## Administrator

1. **Your school at a glance** (`home`, `.accessHero`) See how many exams are live and how many students are writing. Manage access controls who can sign in.
2. **Control access** (`cloud`, `.powerFace`) The power button pauses or restores school access. Use the separate switches below for teachers and students. Admins retain access.
3. **Manage papers** (`papers`, `.adPills`) Teachers write regular and JAMB papers. Filter by status, open an inactive paper to preview and start it, or use Select for bulk actions.
4. **Common Entrance** (`entrance`, `[data-a="newEntry"]`) This is where admins can create exams and add questions. Set the cutoff, manage applicants and grant teachers access.
5. **Manage your directory** (`people`, `.tabs`) Choose Students, Teachers or Admins before tapping +. Open a teacher to manage assignments and hand over papers.
6. **Support active sittings** (`live`, `.pulseBanner`) Open Live support from Home to review requests, pause a sitting or adjust time. Check the scope before using a school-wide control.
7. **Release results** (`reports`, `[data-a="go:releases"]`) Check individual scripts and choose which scores to share. Bulk release changes visibility for everyone on the selected papers.
8. **Ask about your school** (`copilot`, `.askBox`) Try a daily briefing, review admissions or check pending approvals. Tools and recommendations follow your admin permissions.
9. **Set school policies** (`profile`, `[data-a="go:settings"]`) Manage classes, subjects, grading and registration in School settings. Return to Profile for backups, audit logs or another tour.

# Visual tokens

```json
{
 "units":"CSS px at 1x, map to platform logical units",
 "semanticColors":{
  "light":{"paper":"#ffffff","ink":"#121212","muted":"#646464","wash":"#f5f5f5","rule":"#e6e6e6","shade":"#eaeaea"},
  "dark":{"paper":"#141414","ink":"#f8f8f8","muted":"#acacac","wash":"#202020","rule":"#343434","shade":"#333333"}
 },
 "type":{"body":{"family":"Plus Jakarta Sans","weight":500,"size":14,"lineHeight":1.5,"trackingEm":-0.018},"display":{"family":"Plus Jakarta Sans","weight":730,"trackingEm":-0.061},"accent":"Georgia italic or system serif italic","numbers":"Geist Mono","input":16},
 "layout":{"reference":[390,844],"defaultInset":22,"gaps":[6,8,12,16,20,24],"safeArea":"Apply top and bottom device insets once. Keep bottom actions outside scroll content."},
 "components":{
  "field":{"minHeight":54,"radius":15,"border":1,"loginRadius":17},
  "primary":{"minHeight":54,"radius":17,"fontWeight":685,"foreground":"paper","background":"ink"},
  "answer":{"minHeight":56,"radius":16,"selected":"invert background and text"},
  "suggestion":{"columns":2,"gap":8,"radius":17,"minHeight":54},
  "coach":{"radius":24,"widthPercent":90.8,"titleSize":[20,25],"bodySize":14,"spotRadius":23},
  "sheet":{"maxHeightPercent":90,"baseRadius":29}
 },
 "motionMs":{"easing":[0.2,0.85,0.23,1],"page":375,"loginFeedback":310,"fieldShake":340,"tourSpot":520,"tourText":370,"copilotPromptInterval":6900,"copilotPromptIn":620,"largeParticleMorph":1180,"smallParticleMorph":435,"reducedMotion":"Static visible endpoints without shake, text rotation or particle movement"},
 "sourceOrder":["style.css","v5.css","student.css","faculty.css","v9.css","admin.css","welcome.css"]
}

```

# Role and flow contract

```json
{
 "product":"CogniTara Mobile",
 "version":"V11",
 "purpose":"Online school sessions interoperable with CogniTara Desktop cloud backup and import",
 "prototype":"../public/index.html",
 "signIn":["launch","intro if first device visit","school if no school selected","login if no valid membership","home"],
 "roles":{
  "student":{"tabs":["home","exams","results","profile"],"actions":["own available papers","own attempts","own released results","permitted answer review","own profile"],"copilot":false,"tourSteps":7},
  "teacher":{"tabs":["home","papers","copilot","classes","profile"],"actions":["author regular and JAMB papers within assignments","import and plan drafts","manage authorised classes","support sittings","review submissions","own profile"],"conditional":["register students","release grades","Common Entrance by explicit scope"],"copilot":true,"tourSteps":8},
  "admin":{"tabs":["home","papers","copilot","people","profile"],"actions":["manage school access and roster","preview and test all papers","start and stop prepared papers","transfer and share","Common Entrance authoring and admissions","support live exams","manage releases, settings, records and reporting"],"forbidden":["regular paper creation or duplication","JAMB creation","regular and JAMB question writes, including through Copilot, import and deep links"],"copilot":true,"tourSteps":9}
 },
 "flows":{
  "login":{"missing":"Mark first missing field and move focus","rejected":"Keep username, clear and mask password, show persistent inline alert, retry or contact school. Give the same message for an unknown account.","paused":"Show school access notice after checking credentials","success":"Restore account preferences and show home"},
  "tour":{"entry":["home invitation","profile replay"],"navigation":["next","back","skip","finish","swipe","keyboard arrows","Escape"],"state":"Store dismissal and completion by school and account. Preserve tab, scroll and page. Block interactions with highlighted screens. Never create, publish, start or submit anything."},
  "studentExam":["home or exams","brief and agree","start or resume","sit","review flags and blanks","confirm submit or automatic timeout","receipt","pending or released result"],
  "teacherExam":["papers","creation method","paper details","sections and groups","question editor and inline maths","preview","start","live support","results"],
  "adminExam":["papers","status and class filter","inspect or test","review launch settings","confirm","live support","result release"],
  "adminEntrance":["entrance","entryForm","entryDesk","structure and questions","preview","start","applicants","cutoff or merit","decision","enrolment"],
  "copilot":{"greetingHoursLocal":{"00-04":"Still up","05-06":"Early bird","07-11":"Good morning","12-16":"Good afternoon","17-23":"Good evening"},"recommendations":"Only permitted tasks. Rank by matching words and selected intent, recent frequency, related tools and role defaults. Rotate four choices on demand.","history":{"limit":18,"decay":0.73,"stored":"topic IDs","scope":"device, school, role and account","clearOn":["disable personalisation","reset suggestions"],"chatDeletion":"Remove the deleted thread’s linked topic events."},"task":["request","staged progress","reply or plan","review","explicit approval for changes","outcome and follow-up"]}
 },
 "acceptance":[
  "Check light and dark at 320x640, 390x844 and 430x932. Respect safe areas and reduced motion.",
  "Verify wrong and missing passwords, reveal, retry, school change, blocked role and sign out.",
  "Walk all three tours. Test replay, Skip, Back, rotation and interrupted connection. Confirm live data is unchanged.",
  "Switch accounts and schools. Check recommendation separation, opt-out, refresh, and role permissions.",
  "Keep timers server authoritative. Support paused and offline states, extensions, resume approval and one final submission.",
  "Check question figures, passages, shared groups, formula rendering, per-section counts and calculator policy.",
  "Verify Common Entrance isolation across all admin creation and AI paths.",
  "Confirm presence of a cloud change record and idempotent desktop import for a real production write."
 ]
}

```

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


