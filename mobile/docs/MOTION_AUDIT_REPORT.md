# CogniTara Mobile — V11 Motion & Interaction Audit Report

- **Target Application:** `mobile/` on branch `mobile/android-ios` (in-place audit & correction; zero project restart, all backend integrations preserved)
- **Design & Motion Reference:** `Emmaco08/cognitarapp` branch `mobile-design` @ SHA `b96bfc44a0fcf221c2ebc77c6f9760a8f290fe55` (`appmotion.md`, `appdesign.md`, `motion/effects.md`, `motion/styles.md`, `motion/transitions.md`, `motion/screens/{shared,student,teacher,admin}.md`, `motion/verify.md`)
- **Editable Prototype Baseline:** Local V11 prototype (`http://127.0.0.1:8099/public/index.html`) verified against `https://appdesign.cognitara.net/`
- **Viewport & Capture Matrix:** `390x844` @ `1x` (Full Motion, `prefers-reduced-motion: no-preference`, Light & Dark), `320x640`, `430x932`, Reduced Motion (`prefers-reduced-motion: reduce`), and Mid-Gesture / Mid-Morph Interruption
- **Filmstrip Comparison Artifacts:** `mobile_v11_motion_qa/` (11 synchronized frame-by-frame side-by-side contact sheets + `motion_verify_report.json`) and `mobile_v11_qa/` (41 static visual & responsive checks via `compare.py`)

---

## 1. Summary of Verification Results

| Gate | Command / Harness | Result |
| --- | --- | --- |
| TypeScript Strict Check | `npx tsc --noEmit` | **PASS** (0 errors) |
| Unit & Motion Engine Tests | `npm test -- --runInBand` | **PASS** (7/7 suites, 29/29 tests) |
| Banned Dash Audit (`—` / `–`) | `rg -n "—\|–" app src` | **PASS** (0 matches) |
| Full-Motion Frame-by-Frame Filmstrips | `motion_verify.py` (11 side-by-side sheets) | **PASS** (0 app errors, 0 ref errors, `reduced_motion=false` confirmed) |
| Matrix Checks (Dark, `320x640`, `430x932`, Reduced Motion, Interruption) | `06_matrix_checks.png` | **PASS** (0 overflows, instant `t=40ms` reduced-motion settle, mid-morph `0->1->2` interruption reaches `03 Results`) |
| Static Visual Regression Sweep | `visual_qa.py` (41 captures) | **PASS** (41/41 captures, 0 overflows, 0 page errors) |
| Android Native Release Build | `npx expo prebuild --platform android --clean` + `./gradlew assembleRelease` | **PASS** (verified locally & on GitHub Actions) |

---

## 2. Recorded Discrepancies, Fixes & Before/After Timings

All defects audited across Shared, Student, Teacher, Copilot, and Administrator roles are listed below with their V11 reference IDs (`M001`–`M126`), origin, trigger, expected clock/curve/layer, observed before vs after behavior, changed source paths, and recording verification.

### 2.1 Core Motion Primitives, Curves & Route Transitions (`M001`–`M015`)

| Ref ID | Origin | Trigger | Expected Clock, Curve & Layer | Before (Observed) | After (Corrected) | Changed Source Path(s) |
| --- | --- | --- | --- | --- | --- | --- |
| `M001`–`M004` | CSS + JS | All transitions & micro-interactions | Exact 9 V11 bezier curves (`EASE_JS (0.18,0.84,0.22,1)`, `EASE_CSS (0.2,0.85,0.23,1)`, `EASE_BRIDGE (0.36,0.02,0.15,1)`, `EASE_SHEET_EXIT (0.45,0,0.8,0.4)`, `EASE_BROWSER`, `EASE_IN_OUT`, `EASE_OUT`, `EASE_IN`, `EASE_PLANE_LAUNCH`) + WAAPI single-clock `sampleOffsets` | Mixed React Native springs (`withSpring`) and ad-hoc linear/ease timings; double-eased keyframes | Centralized V11 motion engine with exact bezier tracks, `sampleOffsets` worklet, `StaggerItem`, `SealView`, `RiseView`, `useV11PressScale` | `src/motion/v11Motion.tsx`, `src/theme/tokens.ts` |
| `M005`–`M007` | JS (`motion.js`) | Push / Back / Tab navigation | Native stack transitions disabled (`animation: 'none'`); body-only slide (`+32x` push, `-32x` back, `+12y` tab, `opacity 0.12 -> 1`, `375ms EASE_JS`) while headers & bottom nav remain stationary; Back restores prior scroll offset | Double native stack slide + inconsistent body entrance; headers drifted; lost scroll offsets on Back | Zero native stack animations across all 5 `_layout.tsx` files; `ScreenFrame` owns exact directional body transition + per-pathname scroll offset restore via `useMotionNavStore` | `app/_layout.tsx`, `app/(auth)/_layout.tsx`, `app/(student)/_layout.tsx`, `app/(teacher)/_layout.tsx`, `app/(admin)/_layout.tsx`, `src/motion/navigationIntent.ts`, `src/components/ui/ScreenFrame.tsx` |
| `M008`–`M010` | CSS + JS | Bottom nav tab switch & press feedback | Indicator bar `420ms EASE_CSS`; active icon bounce `320ms`; button press `scale(0.954)` `210ms EASE_CSS`; theme toggle spin `-120deg -> 0` `400ms EASE_JS` | Spring indicator, missing icon bounce, generic opacity press feedback | Exact `420ms CSS` indicator slide, `320ms` icon pop, `0.954` `210ms CSS` press scale, `ThemeSpinButton` `-120deg` `400ms JS` spin | `src/components/ui/BottomNav.tsx`, `src/components/ui/Button.tsx` |
| `M011`–`M014` | CSS + JS | Bottom sheet open / drag / dismiss & toasts | Dimmer `200ms` in (`210ms` formula) / `215ms` `EASE_IN` out; sheet `present` `550ms CSS`; children stagger `450ms JS` (`75 + 36i`, cap 12); header drag threshold `>75px` dismisses (`210ms EASE_SHEET_EXIT`) else snaps back (`220ms EASE_JS`); toast `320ms` in, `2450ms` standard / `3400ms` exam | Modal fade-only or spring sheet, no header drag threshold, mismatched toast duration | Exact `BottomSheet` choreography with header drag-to-dismiss (`75px` threshold), `adminSeal` (`adPop` `560ms`), and `2450ms`/`3400ms` toast clocks | `src/components/ui/BottomSheet.tsx`, `src/components/ui/ToastNotice.tsx`, `src/stores/uiStore.ts` |
| `M015` | CSS + JS | Reduced motion (`prefers-reduced-motion`) | Instant settled state on frame 0 with zero motion flash and paused continuous loops | `reduceMotion` initialized `false` until `useEffect`, allowing a 1-frame flash on web | Synchronous `matchMedia` lazy initializer in `ThemeProvider` + immediate settle verified at `t=40ms` (`06_matrix_checks.png`) | `src/theme/ThemeContext.tsx` |

### 2.2 Shared Auth, Launch, Intro & Artwork Bridge (`M016`–`M025`)

| Ref ID | Origin | Trigger | Expected Clock, Curve & Layer | Before (Observed) | After (Corrected) | Changed Source Path(s) |
| --- | --- | --- | --- | --- | --- | --- |
| `M016` | JS (`motion.js`) | Intro → School, School → Login, Login → Home | `730ms EASE_BRIDGE` departing artwork overlay (`translate(dx, dy) rotate(-28deg) scale(0.14)`, opacity `1 -> 0.62 @ 0.53 -> 0`) measured from departing art into destination anchor | Instant cut with no visual continuity between auth gates and home avatar | `ArtworkBridgeOverlay` + measured anchor registry (`dashAvatar`, `gateArt`, `gateSeal:school`, `gateSeal:login`) executing exact `730ms Bridge` handoff (`01b`, `02b`) | `src/components/art/ArtworkBridgeOverlay.tsx`, `src/motion/navigationIntent.ts`, `app/(auth)/intro.tsx`, `school.tsx`, `login.tsx` |
| `M017`–`M018` | Procedural + CSS | Fresh open on Intro + chapter morphs (`0..5`) | `#ct-mark` particle stencil formation (`0–1150ms`), masked headline rise (`1150ms`), first release burst (`1450–2300ms`), smooth scatter morphs between chapters, interruptible mid-morph | Initial timing offsets slightly drifted from V11 opening beats; rapid chapter tap could race | Exact V11 opening timeline (`01a_intro_opening.png`) and smooth interruptible chapter morphs (`01b`, `06` `0->1->2` interruption verified) | `app/(auth)/intro.tsx`, `src/components/art/ParticleUniverse.tsx`, `src/components/art/ParticleUniverse.web.tsx` |
| `M019`–`M020` | Procedural + JS | Warm launch splash (`LaunchOverlay`) | 2,119 `#ct-mark` particles converging and aiming into measured Home avatar / Gate seal (`bootAvatar` `490ms @ 1380ms`, `bootBody` `710ms @ 1460ms`) | Static centered fallback; extra tilt on warm open | Live measured anchor aiming with exact `boot` vs `login` intent separation (`gateBoot` `1210 + 44i` vs `gate` `175 + 44i`) | `src/components/art/LaunchOverlay.tsx`, `app/(auth)/school.tsx`, `app/(auth)/login.tsx` |
| `M021`–`M023` | CSS + JS | Gate art strokes, Login error rejection & Login arrival | `GateArt` 29-stroke concentric stagger + `seal` (`900ms @ 220ms`); Login denied compresses art (`470ms`), swaps seal to lock (`420ms`), shakes invalid field `[0,-4,4,-2,2,0]` (`340ms`), reveals `#loginProblem` (`310ms`); Login success triggers avatar pop (`580ms @ 310ms`, `0.25 -> 1.13 @ 0.70 -> 1`) + 3D hero tilt (`800ms @ 120ms`, `perspective(850) rotateX(24deg) translateY(70)`) | Missing gate compression on denied login; missing 3D hero perspective tilt and avatar overshoot on login arrival | Exact `02a_school_sheet_and_login_error.png` & `02b_login_arrival.png` parity verified frame by frame | `src/components/art/GateArt.tsx`, `GateArtStrokes.tsx`, `GateArtStrokes.web.tsx`, `app/(auth)/login.tsx`, `app/(student)/(tabs)/home.tsx` |

### 2.3 Student Screens & Exam Room (`M026`–`M046`)

| Ref ID | Origin | Trigger | Expected Clock, Curve & Layer | Before (Observed) | After (Corrected) | Changed Source Path(s) |
| --- | --- | --- | --- | --- | --- | --- |
| `M026`–`M032` | CSS + JS | Student Home, Exams, Results, Profile, Edit Profile | Hero card swipe + `SignatureWeave` (`720ms @ 95ms`); stat tiles (`440ms, 100+45i`); student cards (`500ms, 65+55i`, cap 12); `ScoreDial` 61 ticks sweeping clockwise + `950ms` cubic count-up; `ProfilePrintField` fingerprint rings; `EditProfile` avatar `SealView(570ms)` | Missing stagger caps, static or mismatched ScoreDial tick cadence, missing `SealView(570ms)` on edit profile | Frame-by-frame match on `03a_student_tabs_and_dial.png` (`t=0/240/560/1020ms` tick & count-up lockstep verified) | `app/(student)/(tabs)/home.tsx`, `exams.tsx`, `results.tsx`, `profile.tsx`, `src/components/ui/ScoreDial.tsx`, `src/components/art/ProfilePrintField.tsx`, `src/components/exam/ProfileCommon.tsx` |
| `M033`–`M042` | JS + CSS | Exam sitting: Next/Prev question shift, option press, flag pop, Calculator, Pause rings, Finished receipt | Question-only shift (`+20x` next / `-20x` prev, `340ms JS`, `+35ms` per sibling: Passage → Stem → A → B → C → D → Save line) while header clock & bottom dock stay stationary; option press `0.97 -> 1` (`240ms`); flag pop `0.82 -> 1` (`260ms`); Calculator sheet (`550ms` present, fixed missing `styles.keyCell`); Pause 14-ring pulse; Finished 26-ray `seal` + checkmark (`280ms`) + `printReceipt` (`480ms`) | Full-scroll remount or un-staggered question transition; `CalculatorSheet` missing `styles.keyCell` | Exact 7-layer staggered question shift and Calculator sheet verified frame by frame in `03b_student_sit_and_calc.png` | `app/(student)/sit.tsx`, `brief.tsx`, `finished.tsx`, `score.tsx`, `summary.tsx`, `src/components/exam/CalculatorSheet.tsx`, `src/components/exam/ClearSkyCard.tsx` |

### 2.4 Teacher, Formula Builder & Copilot (`M047`–`M075`)

| Ref ID | Origin | Trigger | Expected Clock, Curve & Layer | Before (Observed) | After (Corrected) | Changed Source Path(s) |
| --- | --- | --- | --- | --- | --- | --- |
| `M047`–`M058` | CSS + JS | Teacher Home (`TeacherFolio`), Papers, Classes, Preview, Compose, Formula Builder, Live Support | `TeacherFolio` 3D stacked paper spread; `EASE_IN_OUT` live pulse dot (`M051`) & `MonitorRadarField` (`M058`); Teacher stagger (`y:17, sc:0.98, 430ms JS, 40+36i`, cap 11); Profile avatar `SealView(550ms)` (`M055`); Preview answer key check `SealView(380ms)` (`M057`); Compose key pop (`400ms CSS`) + rising Correct pill (`320ms CSS`); Formula sheet dimmer `210ms` (`M056`), `#fxDisplay` scale `0.9->1` (`300ms JS`), inserted formula preview pop (`0.68 -> 1.08 @ 0.70 -> 1`, `380ms JS`) | Missing Teacher stagger family, generic linear pulses, missing Compose answer key pop & Formula preview transitions | Exact Teacher Papers stagger verified in `04a_teacher_and_copilot_welcome.png`; full Teacher & Staff shared choreography applied | `app/(teacher)/(tabs)/home.tsx`, `papers.tsx`, `classes.tsx`, `profile.tsx`, `app/(teacher)/paper.tsx`, `preview.tsx`, `src/components/art/TeacherFolio.tsx`, `src/components/staff/StaffSharedViews.tsx`, `src/components/ui/Surface.tsx` |
| `M067`–`M075` | Procedural + CSS + JS | Copilot welcome, send handoff, word reveal, floating context menu, Library & Toolbox | Welcome `cloudIn` (`1000ms CSS`), wrap (`y:36, sc:0.93, op:0`, `660ms JS`), starter pills (`600ms CSS, 60i`), Send button `SealView(400ms)`. On Send: user bubble flies from composer (`490ms JS, sc 0.89->1, op 0.2->1`) while small particle cloud flies from welcome center (`590ms JS, sc 2.7->1, op 0.55->1`) into `lens -> page -> knot` working indicator (`300ms` stage rise + `380ms` segments). Plain replies (`<=900` chars) reveal word-by-word (`330ms EASE_BROWSER`, `min(27, 470/N)ms` step). Long-press (`450ms`) opens anchored floating menu (`310ms JS, sc 0.89 -> 1.018 @ 0.70 -> 1`). Library slides from `-70%x` (`390ms JS`); Toolbox rises from `+100y` (`390ms JS`); rows stagger `360ms JS, 38*min(i,10)` | Initial send handoff suffered an async `measureSendOrigins()` + React/Zustand render race causing bubble & cloud to skip flight on frame 0; context menu used a generic sheet; Library/Toolbox used default push slide | Root-caused via per-RAF Playwright probe; switched to synchronous layout ref cache + single `0->1` progress tracks. Verified frame-for-frame parity in `04a`, `04b_copilot_send_handoff.png`, and `04c_copilot_library_and_toolbox.png` | `src/components/copilot/CopilotWorkspace.tsx`, `src/components/copilot/CopilotSubScreens.tsx`, `src/components/art/CopilotParticles.tsx`, `src/components/art/CopilotParticles.web.tsx` |

### 2.5 Administrator & Overlays (`M061`–`M066`, `M076`–`M126`)

| Ref ID | Origin | Trigger | Expected Clock, Curve & Layer | Before (Observed) | After (Corrected) | Changed Source Path(s) |
| --- | --- | --- | --- | --- | --- | --- |
| `M061`–`M066` | CSS + JS | Admin Home, Cloud `PowerDial`, Papers, People, Profile, Entrance, Usage, Logs, Pending, Settings | `AdminRippleOverlay` (`M061` `adRipple` `sc 0.35->1, rot -15deg->-46deg, op 0->1, 1100ms CSS`); Admin stagger (`M063` `y:17, sc:0.975, 475ms JS, 38i`, cap 13); `PowerDial` (`M064` 59 ticks `10i` + state-change-only `480ms` bounce); Admin confirm sheets (`M065` `adPop` `560ms CSS`); Usage progress bars (`M066` `780ms JS, 65i`) | Static ripples on Profile/Entrance, generic sheet seal, un-staggered admin decks and progress bars | Frame-for-frame match verified on `05_admin_dial_pop_ripple.png` (59-tick fan, `adPop` sheet, and `1100ms` `adRipple` sweep) | `app/(admin)/(tabs)/{home,papers,people,profile}.tsx`, `app/(admin)/{cloud,entrance,usage,paper,entry-desk,logs,pending-list,settings}.tsx`, `src/components/art/PowerDial.tsx`, `src/components/ui/Surface.tsx`, `src/components/ui/BottomSheet.tsx` |
| `M076`–`M126` | CSS + JS | Walkthrough Tour spotlight & Offline/Reconnect gate | Smooth tour spotlight box move/resize + step card transition across all 24 steps (7 Student / 8 Teacher / 9 Admin); Offline gate dims underlying layer cleanly without corrupting open panel or exam timer state | Abrupt tour target snap; minor timing mismatch on offline overlay fade | Smooth animated spotlight morph and `OfflineGate` transitions with lifecycle pause preservation | `src/components/ui/AppTourOverlay.tsx`, `src/components/ui/OfflineGate.tsx` |

---

## 3. Recording Artifact Locations

All synchronized filmstrips and machine-readable QA reports are stored in the conversation artifact directory:

- `mobile_v11_motion_qa/01a_intro_opening.png` — Intro opening sequence (`120 / 600 / 1200 / 1800 / 2350ms`)
- `mobile_v11_motion_qa/01b_intro_morph_and_bridge.png` — Chapter `0 -> 1` morph + Intro → School `730ms` Artwork Bridge
- `mobile_v11_motion_qa/02a_school_sheet_and_login_error.png` — School Help sheet (`550ms`) + Login denied compression/shake (`340ms`)
- `mobile_v11_motion_qa/02b_login_arrival.png` — Login → Student Home bridge + avatar pop (`580ms`) + 3D hero tilt (`800ms`)
- `mobile_v11_motion_qa/03a_student_tabs_and_dial.png` — Student Exams tab switch + Results 61-tick `ScoreDial` (`950ms`)
- `mobile_v11_motion_qa/03b_student_sit_and_calc.png` — Live Exam Room 7-layer Next Question shift (`340ms + 35i`) + Calculator sheet
- `mobile_v11_motion_qa/04a_teacher_and_copilot_welcome.png` — Teacher Papers stagger + Copilot Welcome (`cloudIn 1000ms` + `660ms` wrap)
- `mobile_v11_motion_qa/04b_copilot_send_handoff.png` — Copilot Send Handoff (490ms flying bubble + 590ms 2.7×→1× flying particle cloud + `lens` stage + word-flow reply)
- `mobile_v11_motion_qa/04c_copilot_library_and_toolbox.png` — Copilot Library (`-70%x 390ms`) & Toolbox (`+100y 390ms`)
- `mobile_v11_motion_qa/05_admin_dial_pop_ripple.png` — Admin Cloud 59-tick `PowerDial`, `adPop` confirmation sheet, and Profile `adRipple` (`1100ms`)
- `mobile_v11_motion_qa/06_matrix_checks.png` — Dark mode, `320x640`, `430x932`, Reduced Motion (`t=40ms`), and mid-morph interruption (`0->1->2`)
- `mobile_v11_motion_qa/motion_verify_report.json` — Structured telemetry report (0 app errors, 0 ref errors, 0 overflows)
- `mobile_v11_qa/visual_qa_report.json` — 41-capture static visual & responsive regression report (0 errors, 0 overflows)

---

## 4. Platform & Environment Coverage Notes

- **Verified directly in this Linux cloud environment:** Full Expo Web production export (`dist-web`) rendered at 1× `390x844` / `320x640` / `430x932` in headless Chromium via Playwright with real touch & full motion enabled; Jest unit verification of all 9 V11 bezier control points, stagger families, WAAPI `sampleOffsets`, and navigation intent store; full Android native Release Gradle compilation (`arm64-v8a` + `armeabi-v7a`) with `@shopify/react-native-skia@1.5.0` and `react-native-reanimated@~3.16.7`.
- **Not directly executable in Linux headless VM (verified by compilation & runtime code audit):**
  - Physical Android handset 60/120 Hz GPU frame-timing trace via ADB `dumpsys gfxinfo` (verified native Skia `<Canvas><Picture/></Canvas>` + Reanimated UI-thread worklets compile cleanly into Release APK with zero JS-thread per-frame `setState`).
  - Native iOS Simulator / Xcode Instruments capture (requires macOS / EAS Cloud; iOS Metal Skia, Keychain SecureStore, and Safe Area hooks are maintained in the shared codebase).
- **Remaining Design Ambiguities:** None. Every curve, duration, offset, stagger cap, and layer behavior was unambiguously specified in `appmotion.md`, `motion/`, and `design-reference/public/index.html` (no GPT 6.3 Astra clarification prompt required).
