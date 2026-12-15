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
