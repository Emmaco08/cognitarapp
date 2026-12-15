# CogniTara Mobile Verification & Test Plan

## 1. Static & Type Safety
- `npx tsc --noEmit` (strict TypeScript, zero errors) in `mobile/` and `web/`
- ESLint / lint check with zero errors

## 2. Unit & Domain Logic Tests (`mobile/__tests__/`)
- **Auth & School Resolution:** School code normalisation (`4829A` -> `CT-4829A`), empty field validation, rejected sign-in state machine (username preserved, password cleared & masked, invalid flags set, editing clears alert), school access pause notice after credential check, network error separation.
- **Role Permissions & Admin CE Isolation:** Verify student has no Copilot access, teacher respects class assignments & CE grants, admin is strictly blocked from regular & JAMB creation/duplication/question writes across UI, Copilot, import, and deep links.
- **Copilot Personalisation Engine:** Greeting hour boundaries (`00-04`, `05-06`, `07-11`, `12-16`, `17-23`), 18-topic cap, `0.73` recency decay, related-topic weights, role filtering, account/school isolation, opt-out, reset, and chat-deletion topic forgetting.
- **Student Exam Sitting State Machine:** Regular & JAMB multi-subject navigation, per-section counts, flag toggling, calculator arithmetic (no history persisted), offline answer queue + retry + server time reconciliation, pause/resume approval, single idempotent submission on timeout or confirmation.
- **Tours Engine:** 7 student, 8 teacher, 9 admin steps, per-(school, account) persistence, swipe/next/back/skip/finish, inert background, zero mutations during tour.

## 3. Server & Desktop Interop End-to-End Test
- Isolated test harness verifying:
  1. School backup state -> existing synced user signs in via `role: "auto"` + Bearer token.
  2. Teacher authors exam & questions -> launches exam.
  3. Admin attempts regular/JAMB creation -> receives HTTP 403; Admin authors Common Entrance -> succeeds.
  4. Student starts sitting -> syncs answers -> submits once (duplicate submit rejected/idempotent) -> unreleased key hidden -> Admin/Teacher releases results -> student reads released score.
  5. Desktop delta sync imports the online exam & attempt **exactly once** (second import is a no-op).

## 4. Visual Comparison (`design-reference/compare.py`)
- Render key states across Shared, Student, Teacher, Copilot, and Admin at `390 x 844` (Light & Dark) without OS chrome, with deterministic clock (`08:41 Africa/Lagos, 14 Dec 2026`), Plus Jakarta Sans + Geist Mono, and reduced motion.
- Run `python3 design-reference/compare.py <stateId> <actual.png> --theme <light|dark> --output <dir>` and inspect `side_by_side.png`, `diff.png`, and `report.json`.
- Also verify responsive geometry at `320 x 640` and `430 x 932`, dark theme contrast, keyboard avoidance, reduced motion, and offline reconnection overlay.

## 5. Native Android Build Verification
- Run `npx expo prebuild --platform android` cleanly.
- Build installable Android preview APK (`./gradlew assembleDebug` / `assembleRelease`) and production Android App Bundle (`./gradlew bundleRelease`).
- Verify APK manifest permissions, bundle ID, signing profile configuration, and zero bundled `design-reference` fixtures or secrets.
