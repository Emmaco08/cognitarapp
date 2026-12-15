# CogniTara Mobile Build Progress

- **Reference repository:** `Emmaco08/cognitarapp`
- **Reference branch & SHA:** `mobile-design` @ `bbcbf8595603aba32a3cc50557bb7303659f7d46`
- **Reference check:** Verified 1,302 files, 166 measured states, 212 catalogue entries (`check_reference.py` passed)
- **Implementation branch & base:** `mobile/android-ios` from `origin/main` @ `5a408bfd7329040dbc87bc35d8114108a06ce8b0`
- **Design reference worktree:** `../cognitara-reference` (read-only detached worktree at `bbcbf8595603aba32a3cc50557bb7303659f7d46`, never bundled into app)
- **Stack:** React Native 0.76 + Expo SDK 52 + Expo Router v4 + Strict TypeScript + `@shopify/react-native-skia@1.5.0` (GPU 60 FPS particles & 3D wireframes) + Reanimated UI-thread worklets + Gesture Handler + React Native SVG + TanStack Query + Zustand + SecureStore
- **Codebase Footprint:** 140+ TypeScript/TSX modules across `mobile/app/`, `mobile/src/`, and `mobile/__tests__/`, plus 3 backwards-compatible mobile auth enhancements in `web/`

## Phase Checklist

- [x] **Phase A: Investigate & Plan**
  - Audited all 30 portal routes (`web/app/api/v1/portal/`) and 13 Copilot routes (`web/app/api/v1/ai/`)
  - Audited `web/lib/portal-auth.ts`, `portal-sync.ts`, `standardized-exam-engine.ts`, and desktop `cognitara/routes/`
  - Authored complete `mobile/docs/` suite (`IMPLEMENTATION_PLAN.md`, `FEATURE_PARITY_MATRIX.md`, `ROLE_PERMISSIONS.md`, `API_CONTRACTS.md`, `SYNC_NOTES.md`, `DESIGN_RULES.md`, `TEST_PLAN.md`, `IOS_COMPATIBILITY.md`)
  - Bundled `PlusJakartaSans` (5 static TTF weights + variable TTF + OFL), `GeistMono` (4 static TTF weights + variable TTF + OFL), monochrome app icons, and all 85 V11 vector symbols (`mobile/src/components/ui/iconPaths.ts`)
- [x] **Phase B: 60 FPS GPU Particle, Launch & 3D Art Engine (V11 1-to-1 Rebuild)**
  - Replaced laggy JS-driven SVG circle loops with `@shopify/react-native-skia@1.5.0` GPU `<Canvas><Picture /></Canvas>` + Reanimated `useFrameCallback` UI-thread worklets on Android/iOS (plus identical HTML5 `<canvas>` 2D `.web.tsx` implementations on Web)
  - Exact V11 `#ct-mark` launch splash overlay (`LaunchOverlay.tsx`): 2,119 sampled CogniTara mark points swirling and flying into the Gate badge or Home avatar (`CT_MARK_POINTS` in `logoPoints.ts`)
  - Exact V11 interactive `ParticleUniverse` onboarding canvas (`1120` GPU particles, 5 interactive chapters: Brand -> Exam -> Timer -> Copilot -> Shield, Pan/Tap scatter physics, swipe chapter navigation, `100ms` spring dots & `Replay` control)
  - Exact V11 `CopilotParticles` (`2000` welcome / `420` working GPU particles morphing smoothly across `robot`, `knot`, `atom`, `book`, `chart`, `page`, `tick`, `lens`)
  - Exact V11 `SignatureWeave` (3D morphing 44-loop wireframe sculptures on Student Home & Teacher Classes, plus static `fixed` thumbnails on Exam cards), `AdminOrbitCanvas` (38-loop 3D torus on Admin Home), `TeacherFolio` (animated 3D stacked papers on Teacher Home), `GateArt` (concentric orbit rings on School/Login/Register gates), `ProfilePrintField` (fingerprint rings), and `PowerDial` (218dp 59-tick radial gauge)
  - Strict lifecycle pause: all Skia worklets and Reanimated loops pause immediately on screen blur (`useIsFocused()`) or app background (`isAppActive`) and honor `ReduceMotion`
- [x] **Phase C: Foundation, Sign-in, Navigation & Tours**
  - Backwards-compatible Bearer token support (`web/lib/portal-auth.ts`), role-less `role: "auto"` sign-in verifying credentials before school pause checks (`web/app/api/v1/portal/auth/login/route.ts`), and self-service profile/password `PATCH` (`web/app/api/v1/portal/auth/me/route.ts`)
  - Complete V11 monochrome Light/Dark token system (`ThemeContext.tsx`, `tokens.ts`), `ReduceMotion` + `AppState` awareness, NetInfo `OfflineGate`, `NotificationSheet`, shared auth gates (`intro`, `school`, `login`, `register`, `pending`), animated `SegmentedTabs`, `BottomNav` with elevated `56dp` circular Copilot medallion, and 3-role walkthrough tour engine (Student 7 / Teacher 8 / Admin 9 steps)
- [x] **Phase D: Student Experience (1-to-1 V11 Verified)**
  - Home, Exams (`Available` / `Active` / `Completed` with `SignatureWeave` thumbnails), Briefing (`brief.tsx`), Exam Sitting room (Regular & JAMB multi-subject tabs, KaTeX/mhchem inline math, passage/figure support, flag toggle, question map, no-history Standard/Scientific DEG calculator, pause/resume, offline answer queue + AsyncStorage crash recovery + server clock reconciliation + single-submit idempotency), Finished/Timeout screens, Results with radial `ScoreDial`, Academic Standing summary, Result Slip (strictly gating unreleased answer keys), and Profile/Edit/Password/System
- [x] **Phase E: Teacher & Copilot Experience (1-to-1 V11 Verified)**
  - Teacher Home (`TeacherFolio`, light bordered `Live support` with pulsing corner dot, `PaperStatePill`, inverted `Blank paper` create sheet), Papers (`All classes` filter sheet, list vs 2-col `paperGrid`, `Exam tools` deck), Paper Detail (`paperCover`, `Structure`/`Preview`, 4-col `quickTools`, mono `qno` rows), Create/JAMB/Import/Organise/Compose (with floating `Correct` badge & 8-template `Formula builder`), Live Support (animated radar `monitorHero`, `Recent submissions`, `Force submit all`), Classes (full-pill switcher, dark `courseHeader` with GPU `SignatureWeave`, track filter), School tools (`workspace.tsx`), Progression, Reports, Analytics, Delegated Common Entrance, and Profile
  - Teacher & Admin Copilot tab (zero student access in UI, navigation, and API guard): transparent `42x42` top bar icons, GPU `CopilotParticles`, 5 time-of-day greeting bands, `6.9s` rotating Georgia italic headlines, spinning refresh, 18-topic local personalisation engine (`0.73` decay, `1.19 - j*0.23` related weights), soft `wash` composer with outlined `+`/`shield` & `Tools`, right-aligned `clock`, solid black upward-arrow send button, step-list plan cards, 3-stage progress, long-press `Message actions`, plus sub-screens (`Chats / Library`, `Tools`, `Saved prompts`, `Memory`)
- [x] **Phase F: Administrator Experience (1-to-1 V11 Verified)**
  - Home (`AdminOrbitCanvas`, `47dp` `adActions`, `Needs review` deck, `43x49` paper thumbnails with `AdminStatePill`, `adStats`), Manage Access (`cloud.tsx` with 59-tick `PowerDial`, role toggles, sign-in notice, `School account` deck), Papers (exact V11 order: search -> `All|Live|Inactive|Deactivated` pills -> inverted black `Common Entrance` strip -> paper rows -> `Exam records` deck, strict CE-only authoring isolation), full Common Entrance suite (`entrance`, `entry-desk`, `ce-compose`, `decisions`), People directory (`Students` / `Teachers` / `Admins`), Pending Approvals, Live Support, Result Releases, School Analytics, Activity Logs, Exam Warnings, Usage Insights, School Settings, and Profile
- [x] **Phase G: Verify & Release**
  - `mobile/` TypeScript check (`npx tsc --noEmit`): **0 errors**
  - Static hygiene check (zero banned dashes `—`/`–` in UI copy, zero secrets, zero demo passwords): **PASSED**
  - Automated Jest suite (`mobile/__tests__/`): **6/6 suites, 24/24 tests PASSED** (including `particles_and_art.test.ts` validating 2,119 `#ct-mark` points, 5 onboarding scenes, 8 Copilot shapes, and 3D `SignatureWeave` meshes)
  - Visual & responsive QA (`Playwright` + `design-reference/compare.py`): **41/41 captures**, **0 horizontal overflows**, **0 page errors** across Light/Dark `390x844` plus responsive `320x640` and `430x932` (pixel diffs `6.69%`–`17.76%` across all 31 compared V11 screens)
  - Local Android Release APK compilation (`expo prebuild --platform android --clean` + Gradle `assembleRelease`) verified with `@shopify/react-native-skia@1.5.0` & `react-native-reanimated@~3.16.7`
  - Published via GitHub Actions (`.github/workflows/build-android-mobile.yml`) to prerelease `mobile-v1.0.0-preview` (`CogniTara-Mobile-v1.0.0-android.apk` + `.aab`) while preserving `CogniTara Studio 2.23.0` as `Latest`
  - iOS Compatibility (reported separately): Single codebase prepared with iOS bundle ID, `Info.plist`, Keychain SecureStore, Skia Metal rendering, Safe Area, KeyboardAvoidingView, and `eas.json` (`mobile/docs/IOS_COMPATIBILITY.md`). Native Xcode / TestFlight builds require macOS or EAS Cloud runners.
